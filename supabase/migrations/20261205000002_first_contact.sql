-- Phase 4c 2단계: 바로 답하기 — 접수 후 첫 연락 시각
-- 관리자가 [전화 걸기] · [문자 보내기]를 누르거나 상태를 '견적접수' 밖으로 바꿀 때, 비어 있을 때만 한 번 적는다.
alter table public.quote_requests
  add column if not exists first_contact_at timestamptz;

-- 연락 전(견적접수) 문의를 오래된 것부터 찾는다
create index if not exists quote_requests_pending_created_idx
  on public.quote_requests (created_at)
  where status = 'pending';
