import { useCallback, useRef, useState } from "react";

/**
 * 서버 저장 함수를 부르는 동안만 true 인 표시와, 그 함수를 부르는 run.
 *
 * 관리자 화면에서 useTransition 대신 쓴다(견적 상세 · Phase 4c 의 알림 · 답장 문구 · 안내 띠 · 채널 화면,
 * 4c 보완 1 의 약속 · 메뉴(ContentEditor) · 대시보드 [시험 보내기](SyncTestButton) · 고객 후기(ReviewManager)).
 * 저장 함수가 함께 보낸 새 화면을 브라우저가 적용하지 않고 기다리기만 하는 때가 있다(Next 16.2.6.
 * 2026-12-05 격리 서버에서 상태 칸 바꾸기 16번 중 7–8번. 서버 응답에는 새 값이 있었다).
 * useTransition 의 pending 은 그 새 화면이 적용될 때까지 풀리지 않아 칸 · 단추가 계속 꺼져 있었다
 * (상태 칸, 안내 띠의 '그래도 저장', 알림의 '시험 알림 보내기' · '지우기').
 * 4c 보완 1(2026-12-06): 화면마다 4번 연달아 저장하는 시험을 3번 돌려 보니 메뉴 저장 · 시험 보내기 · 후기 올리기 · 후기 이름 저장에서도
 * 20초 넘게 꺼진 채 남았다. 시험 보내기는 화면을 다시 그리지 않는 저장 함수인데도 그랬다.
 * React 19 는 비동기 transition 들을 한 묶음으로 본다. 묶음 안의 일이 다 끝나야 pending 이 풀리고, 그 안에서 바꾼 값도 그때 적용된다.
 * 라우터 쪽 일이 끝나지 않으면 이 부품의 저장이 끝났어도 pending 이 남는다(react-dom 19.3 의 entangled action 처리로 확인).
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
