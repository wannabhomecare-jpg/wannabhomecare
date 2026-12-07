/**
 * 촬영용 보기(2026-12-07 팀장님 요청) — 광고 영상을 찍는 동안만 쓰는 잠깐 기능이다.
 *
 * 관리자 › 실시간 현황판에서 켠 그 브라우저에서만, 메인 접수 목록의 '예시' 표시 세 가지
 * (줄의 '예시' · 머리의 '예시' 칩 · 아래 안내 한 줄)를 숨긴다.
 * - 방문자가 보는 화면은 바뀌지 않는다. 서버가 내보내는 화면에는 '예시' 표시가 그대로 있고, 켠 브라우저가 CSS 로 숨길 뿐이다.
 * - 값은 그 브라우저의 localStorage 에만 둔다(끝나는 시각 하나). 서버 · DB · 쿠키에는 아무것도 쓰지 않는다.
 * - 켠 때부터 24시간 뒤에 저절로 꺼진다(되돌리는 일을 잊지 않게). 24시간보다 먼 값은 읽지 않는다.
 * - 숨기는 것은 '예시' 글자뿐이다. 예시 줄에 시각 · NEW · '방금' 을 넣지 않고 상태도 바꾸지 않는다.
 * 촬영이 끝나면 이 파일과 쓰는 곳(HeroV2 · LiveStatusTableClient · globals.css · 관리자 BoardShootToggle)을 지운다.
 */

/** localStorage 키 — 값은 끝나는 시각(ms) */
export const SHOOT_KEY = "wb-board-shoot";
/** 켜져 있는 동안 <html> 에 붙는 속성(globals.css 가 이 속성으로 '예시' 표시를 숨긴다) */
export const SHOOT_ATTR = "data-board-shoot";
/** 켠 때부터 꺼질 때까지 */
export const SHOOT_MS = 24 * 60 * 60 * 1000;
const SHOOT_EVENT = "wb-board-shoot";

/** 저장된 값이 지금보다 뒤이고 24시간 안이면 그 시각, 아니면 null */
export function shootUntil(raw: string | null | undefined, now: number): number | null {
  const until = Number(raw ?? 0);
  return until > now && until - now <= SHOOT_MS ? until : null;
}

/**
 * 목록 바로 앞에 넣는 짧은 스크립트: 켜져 있으면 목록을 그리기 전에 <html> 에 속성을 붙인다
 * (처음 불러올 때 '예시' 가 잠깐 보였다 사라지지 않게). 규칙은 shootUntil 과 같다.
 */
export const SHOOT_SCRIPT = `(function(){try{var t=Number(localStorage.getItem(${JSON.stringify(SHOOT_KEY)})),n=Date.now();if(t>n&&t-n<=${SHOOT_MS})document.documentElement.setAttribute(${JSON.stringify(SHOOT_ATTR)},"")}catch(e){}})();`;

/** 이 브라우저에서 켜져 있으면 끝나는 시각(브라우저에서만 부른다) */
export function readShoot(now = Date.now()): number | null {
  try {
    return shootUntil(window.localStorage.getItem(SHOOT_KEY), now);
  } catch {
    // 저장소를 못 쓰면 꺼진 것으로 본다
    return null;
  }
}

/** 지금 상태를 <html> 속성에 맞춘다 */
export function applyShoot(now = Date.now()): number | null {
  const until = readShoot(now);
  if (until) document.documentElement.setAttribute(SHOOT_ATTR, "");
  else document.documentElement.removeAttribute(SHOOT_ATTR);
  return until;
}

/** 켜고 끈다 — 관리자 실시간 현황판만 부른다. 켜지면 끝나는 시각, 꺼졌거나 저장소를 못 쓰면 null */
export function writeShoot(on: boolean, now = Date.now()): number | null {
  try {
    if (on) window.localStorage.setItem(SHOOT_KEY, String(now + SHOOT_MS));
    else window.localStorage.removeItem(SHOOT_KEY);
  } catch {
    // 저장소를 못 쓰면 켜지지 않는다
  }
  const until = applyShoot(now);
  window.dispatchEvent(new Event(SHOOT_EVENT));
  return until;
}

/** 값이 바뀔 때(다른 탭에서 켜고 끔 · 이 탭에서 켜고 끔) 알려 준다 */
export function subscribeShoot(onChange: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === SHOOT_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(SHOOT_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(SHOOT_EVENT, onChange);
  };
}

/**
 * 목록이 화면에 있는 동안 <html> 속성을 맞춰 둔다: 화면 사이를 옮겨 다닐 때(목록 앞 스크립트가 다시 돌지 않는다),
 * 다른 탭에서 켜고 끌 때, 끝나는 시각이 됐을 때.
 */
export function watchShoot(): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const apply = () => {
    if (timer) clearTimeout(timer);
    const until = applyShoot();
    timer = until ? setTimeout(apply, until - Date.now() + 50) : null;
  };
  apply();
  const off = subscribeShoot(apply);
  return () => {
    if (timer) clearTimeout(timer);
    off();
  };
}
