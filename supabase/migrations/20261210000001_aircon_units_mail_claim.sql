-- Phase 4i: 에어컨청소의 종류 · 대수, 메일을 두 번 보내지 않기 위한 '보내는 중' 표시, 연결 전 견적의 메일 건너뜀 표시.
-- 예전 줄은 세 칸 모두 비어 있다(null). 공개 키는 이 표를 읽지 못한다(init 에서 revoke).
alter table public.quote_requests
  add column if not exists aircon_units jsonb,
  add column if not exists mail_claimed_at timestamptz,
  add column if not exists mail_skipped_at timestamptz;

comment on column public.quote_requests.aircon_units is '에어컨청소: [{type,count,other?}]. 예전 견적 · 다른 서비스는 null';
comment on column public.quote_requests.mail_claimed_at is '메일 보내는 중으로 잡은 시각(오래되면 다시 잡을 수 있다)';
comment on column public.quote_requests.mail_skipped_at is '메일 연결 전에 들어와 메일을 건너뛴 시각';
