import { useCallback, useRef, useState } from "react";

/**
 * 서버 저장 함수를 부르는 동안만 true 인 표시와, 그 함수를 부르는 run.
 *
 * 관리자 화면에서 useTransition 대신 쓴다(견적 상세 · Phase 4c 의 알림 · 답장 문구 · 안내 띠 · 채널 화면).
 * 저장 함수가 함께 보낸 새 화면을 브라우저가 적용하지 않고 기다리기만 하는 때가 있다(Next 16.2.6.
 * 2026-12-05 격리 서버에서 상태 칸 바꾸기 16번 중 7–8번. 서버 응답에는 새 값이 있었다).
 * useTransition 의 pending 은 그 새 화면이 적용될 때까지 풀리지 않아 칸 · 단추가 계속 꺼져 있었다
 * (상태 칸, 안내 띠의 '그래도 저장', 알림의 '시험 알림 보내기' · '지우기').
 * 이 표시는 저장 함수가 답하면 바로 풀린다. 그래서 결과는 저장 함수가 돌려준 값으로 그 화면 안에서 보여 줘야 한다.
 */
export function useSaving() {
  const [saving, setSaving] = useState(false);
  const [, setThrown] = useState<null>(null);
  const running = useRef(0);
  const run = useCallback(async (fn: () => Promise<void>) => {
    running.current += 1;
    setSaving(true);
    try {
      await fn();
    } catch (e) {
      // useTransition 과 같이 가까운 오류 화면으로 보낸다(그냥 삼키지 않는다)
      setThrown(() => {
        throw e;
      });
    } finally {
      running.current -= 1;
      if (running.current === 0) setSaving(false);
    }
  }, []);
  return [saving, run] as const;
}
