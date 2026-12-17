#!/usr/bin/env bash
# Codespace 깨어 있기 — Claude Code 가 작업하는 동안만 Codespace 가 '쉼'으로 꺼지지 않게 한다.
#
#   scripts/dev/keepawake.sh start    지금부터 6시간 동안 4분마다 깨운다. 이미 돌고 있으면 끝 시각만 늘린다.
#                                     KEEPAWAKE_HOURS=2 처럼 시간을 바꿀 수 있다(0 보다 크고 24 이하).
#   scripts/dev/keepawake.sh stop     끈다.
#   scripts/dev/keepawake.sh status   돌고 있는지, 끝 시각, 마지막으로 쓴 시각을 보여 준다.
#
# 어떻게: Codespaces 는 터미널 입력 · 출력이 있으면 쉬는 시간(기본 30분)을 처음부터 다시 센다.
# 이 스크립트를 부른 프로세스에서 부모를 거슬러 올라가 처음 나오는 터미널 장치(/dev/pts/N) 하나에만
# 터미널 제목 제어 문자(ESC ] 0 ; … BEL)를 쓴다. 화면 글자는 바뀌지 않는다. 다른 터미널에는 쓰지 않는다.
# 스스로 끝나는 때: 끝 시각이 지남 · on 표시가 없어짐 · 그 터미널을 쓰던 프로세스가 끝남 · 장치에 쓸 수 없음.
# 상태는 ~/.keepawake/ 에 둔다(on · end · target · log · 잠금 파일). 비밀값 · 개인정보는 다루지 않는다.
set -euo pipefail

SCRIPT="$(readlink -f "${BASH_SOURCE[0]}")"
DIR="$HOME/.keepawake"
ON="$DIR/on"
END="$DIR/end"
TARGET="$DIR/target"
LOG="$DIR/log"
RUN_LOCK="$DIR/run.lock"     # 백그라운드 프로세스가 하나만 돌게
STATE_LOCK="$DIR/state.lock" # start · stop 과 '끝낼까' 판단이 겹치지 않게
INTERVAL=240                 # 4분마다
MAX_SECS=$((24 * 3600))      # 끝 시각 위쪽 한도
TITLE="Claude Code"          # 터미널 제목(탭 이름)으로만 쓰인다
SLEEP_PID=

say() { printf 'keepawake: %s\n' "$*"; }
die() {
  printf 'keepawake: %s\n' "$*" >&2
  exit 1
}
log() { printf '%s %s\n' "$(TZ=Asia/Seoul date '+%Y-%m-%dT%H:%M:%S%z')" "$*" >>"$LOG"; }
when() { TZ=Asia/Seoul date -d "@$1" '+%Y-%m-%d %H:%M:%S %Z'; }

read_end() {
  local v
  v=$(cat "$END" 2>/dev/null) || v=0
  [[ $v =~ ^[0-9]+$ ]] || v=0
  printf '%s\n' "$v"
}

# 프로세스가 시작된 시각(부팅 뒤 클록 틱). PID 가 다시 쓰여도 같은 프로세스인지 가린다.
start_ticks() {
  local s f
  s=$(cat "/proc/$1/stat" 2>/dev/null) || return 1
  read -ra f <<<"${s##*) }"
  printf '%s\n' "${f[19]}"
}

# 부른 쪽(PPID)부터 부모를 거슬러 올라가 처음 나오는 터미널 장치와 그 프로세스를 찾는다.
find_target() {
  local pid=$PPID tty ticks
  while [ "$pid" -gt 1 ]; do
    tty=$(ps -o tty= -p "$pid" | tr -d ' ') || return 1
    if [ -n "$tty" ] && [ "$tty" != "?" ]; then
      ticks=$(start_ticks "$pid") || return 1
      printf '/dev/%s %s %s\n' "$tty" "$pid" "$ticks"
      return 0
    fi
    pid=$(ps -o ppid= -p "$pid" | tr -d ' ') || return 1
    [ -n "$pid" ] || return 1
  done
  return 1
}

valid_tty() { [[ $1 =~ ^/dev/pts/[0-9]+$ ]] && [ -c "$1" ] && [ -w "$1" ]; }

# 지금 돌고 있는 이 스크립트의 백그라운드 프로세스(인자가 정확히 bash <이 파일> _loop 인 것).
loop_pids() {
  local d args
  for d in /proc/[0-9]*; do
    [ -O "$d" ] || continue
    args=()
    mapfile -d '' -t args 2>/dev/null <"$d/cmdline" || continue
    if [ "${#args[@]}" -ge 3 ] && [ "${args[1]}" = "$SCRIPT" ] && [ "${args[2]}" = _loop ]; then
      printf '%s\n' "${d#/proc/}"
    fi
  done
}

hours_to_secs() {
  [[ $1 =~ ^([0-9]+([.][0-9]*)?|[.][0-9]+)$ ]] || return 1
  awk -v h="$1" -v max="$MAX_SECS" 'BEGIN { s = int(h * 3600 + 0.5); if (s < 1 || s > max) exit 1; print s }'
}

trim_log() {
  if [ -f "$LOG" ] && [ "$(wc -l <"$LOG")" -gt 1000 ]; then
    tail -n 500 "$LOG" >"$LOG.tmp" && mv -f "$LOG.tmp" "$LOG"
  fi
}

cmd_start() {
  local target tty apid aticks secs end old pids _
  if [ "${CODESPACES:-}" != true ]; then
    say "Codespace 밖이라 깨울 것이 없습니다. 시작하지 않습니다."
    return 0
  fi
  target=$(find_target) || die "터미널 장치를 찾지 못해 시작하지 않습니다(부모 프로세스 중에 터미널이 붙은 것이 없음)."
  read -r tty apid aticks <<<"$target"
  valid_tty "$tty" || die "터미널 장치($tty)가 /dev/pts/N 이 아니거나 쓸 수 없어 시작하지 않습니다."
  secs=$(hours_to_secs "${KEEPAWAKE_HOURS:-6}") || die "KEEPAWAKE_HOURS 는 0 보다 크고 24 이하인 숫자여야 합니다."

  mkdir -p "$DIR"
  chmod 700 "$DIR"
  exec 8>"$STATE_LOCK"
  flock -w 10 8 || die "상태 잠금을 얻지 못했습니다. 잠시 뒤 다시 실행해 주세요."
  end=$(($(date +%s) + secs))
  pids=$(loop_pids)
  if [ -n "$pids" ]; then
    old=$(read_end)
    if [ "$old" -gt "$end" ]; then end=$old; fi
  fi
  printf '%s\n' "$end" >"$END.tmp" && mv -f "$END.tmp" "$END"
  printf '%s %s %s\n' "$tty" "$apid" "$aticks" >"$TARGET.tmp" && mv -f "$TARGET.tmp" "$TARGET"
  : >"$ON"
  if [ -n "$pids" ]; then
    log "start: 이미 돌고 있음. 끝 시각 $(when "$end"), $tty"
    flock -u 8
    say "이미 돌고 있습니다. 끝 시각을 늘렸습니다."
  else
    trim_log
    log "start: 끝 시각 $(when "$end"), $tty"
    # 새 세션으로 떼어 낸다. Claude Code 의 명령이 끝나도 살아 있고, 잠금 파일은 물려주지 않는다.
    setsid -f bash "$SCRIPT" _loop </dev/null >/dev/null 2>&1 8>&- 9>&-
    for _ in $(seq 1 30); do
      if [ -n "$(loop_pids)" ]; then break; fi
      sleep 0.1
    done
    flock -u 8
    [ -n "$(loop_pids)" ] || die "백그라운드 프로세스가 시작되지 않았습니다. 로그: $LOG"
    sleep 1 # 첫 쓰기를 기다린다
    say "시작했습니다."
  fi
  exec 8>&-
  cmd_status
}

cmd_stop() {
  local pids p _
  mkdir -p "$DIR"
  exec 8>"$STATE_LOCK"
  flock -w 10 8 || true
  rm -f "$ON"
  pids=$(loop_pids)
  flock -u 8 || true
  exec 8>&-
  if [ -z "$pids" ]; then
    say "이미 꺼져 있습니다."
    return 0
  fi
  for p in $pids; do
    # setsid 로 떼어 낸 프로세스는 자기 묶음의 대장이다. 묶음째 끝내 기다리던 sleep 도 함께 끝낸다.
    if [ "$(ps -o pgid= -p "$p" | tr -d ' ' || true)" = "$p" ]; then
      kill -TERM -- "-$p" 2>/dev/null || true
    else
      kill -TERM "$p" 2>/dev/null || true
    fi
  done
  for _ in $(seq 1 50); do
    if [ -z "$(loop_pids)" ]; then break; fi
    sleep 0.1
  done
  for p in $(loop_pids); do kill -KILL "$p" 2>/dev/null || true; done
  log "stop"
  say "껐습니다."
}

cmd_status() {
  local pids end now tty last
  pids=$(loop_pids | paste -sd' ' -)
  if [ -n "$pids" ]; then say "돌고 있음 (PID $pids)"; else say "꺼져 있음"; fi
  if [ -f "$ON" ]; then say "on 표시: 있음"; else say "on 표시: 없음"; fi
  end=$(read_end)
  now=$(date +%s)
  if [ "$end" -eq 0 ]; then
    say "끝 시각: 없음"
  elif [ -z "$pids" ]; then
    say "끝 시각: $(when "$end") (꺼져 있어 쓰지 않음)"
  elif [ "$end" -gt "$now" ]; then
    say "끝 시각: $(when "$end") (약 $(((end - now + 59) / 60))분 남음)"
  else
    say "끝 시각: $(when "$end") (지남)"
  fi
  if [ -f "$TARGET" ]; then
    read -r tty _ <"$TARGET" || true
    say "터미널 장치: ${tty:-없음}"
  fi
  last=$({ grep ' tick ' "$LOG" 2>/dev/null || true; } | tail -n 1 | cut -d' ' -f1)
  say "마지막으로 쓴 시각: ${last:-없음}"
}

cmd_loop() {
  local now end tty apid aticks reason wait_s
  exec 9>"$RUN_LOCK"
  flock -w 5 9 || exit 0 # 이미 하나가 돌고 있다
  trap 'if [ -n "$SLEEP_PID" ]; then kill "$SLEEP_PID" 2>/dev/null || true; fi' EXIT
  trap 'exit 0' TERM INT HUP
  exec 8>"$STATE_LOCK"
  log "loop: 시작 (PID $$)"
  while :; do
    flock 8
    reason="" tty="" apid="" aticks=""
    now=$(date +%s)
    end=$(read_end)
    if [ -f "$TARGET" ]; then read -r tty apid aticks <"$TARGET" || true; fi
    if [ ! -f "$ON" ]; then
      reason="on 표시 없음"
    elif [ "$now" -ge "$end" ]; then
      reason="끝 시각 지남"
    elif [ -z "$apid" ] || [ "$(start_ticks "$apid" || true)" != "$aticks" ]; then
      reason="그 터미널을 쓰던 프로세스가 끝남"
    elif ! valid_tty "$tty"; then
      reason="터미널 장치에 쓸 수 없음"
    fi
    if [ -n "$reason" ]; then
      rm -f "$ON"
      log "loop: 끝 — $reason"
      exit 0
    fi
    flock -u 8
    # 화면 글자를 바꾸지 않는 제목 제어 문자 한 번. 터미널이 멈춰 있어도 5초 안에 포기한다.
    # shellcheck disable=SC2016 # 작은따옴표 안의 $1 · $2 는 안쪽 bash 가 푼다
    if timeout 5 bash -c 'printf "\033]0;%s\007" "$1" >"$2"' _ "$TITLE" "$tty" 2>/dev/null; then
      log "tick $tty"
    else
      rm -f "$ON"
      log "loop: 끝 — $tty 에 쓰지 못함"
      exit 0
    fi
    wait_s=$((end - $(date +%s)))
    if [ "$wait_s" -gt "$INTERVAL" ]; then wait_s=$INTERVAL; fi
    if [ "$wait_s" -lt 1 ]; then wait_s=1; fi
    sleep "$wait_s" &
    SLEEP_PID=$!
    wait "$SLEEP_PID" || true
    SLEEP_PID=
  done
}

case "${1:-}" in
  start) cmd_start ;;
  stop) cmd_stop ;;
  status) cmd_status ;;
  _loop) cmd_loop ;;
  *)
    printf '쓰는 법: %s start|stop|status\n' "$0" >&2
    exit 2
    ;;
esac
