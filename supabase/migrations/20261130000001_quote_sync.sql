-- Phase 3: 견적 문의 → 구글 시트 · 알림 메일 동기화 상태
-- 오류 칸에는 오류 종류만 적는다(개인정보·키를 넣지 않는다).
alter table public.quote_requests
  add column if not exists sheet_synced_at timestamptz,
  add column if not exists notified_at timestamptz,
  add column if not exists sync_attempts smallint not null default 0,
  add column if not exists last_sync_error text check (last_sync_error is null or char_length(last_sync_error) <= 200);

-- 아직 끝나지 않은 것을 오래된 것부터 찾는다
create index if not exists quote_requests_sync_pending_idx
  on public.quote_requests (created_at)
  where sheet_synced_at is null or notified_at is null;
