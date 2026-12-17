-- Phase 7c: 견적 현황을 실제 숫자로 (2026-12-17)
--
-- 1) not_real: 관리자의 '실제 문의 아님' 표시(기본 false). 켜면 홈페이지 견적 수 · 공개 목록 · 관리자 대시보드 숫자 ·
--    '어디서 오셨나' · '견적 문의 어디까지 가나'에서 빠진다. 시트 · 메일 · 알림에 이미 나간 것은 그대로 둔다.
-- 2) stat_day: 이 접수를 '어디서 오셨나'(source_stats 의 submit)에 센 날(한국 날짜). 세지 않은 접수(시험 번호 · 관리자 기기 · 봇 등)는 비운다.
--    들어온 곳(묶음 이름)은 견적 줄에 남기지 않는다(Phase 4c 그대로) — 센 날만 둔다. '실제 문의 아님'을 켜면 그 날의 접수 수에서 뺀다.
-- 3) 공개 목록 뷰: '실제 문의 아님'과 격리 시험 번호(010-0000-0001)도 뺀다. 열은 그대로 6개.
-- 4) 홈페이지 견적 수 뷰(공개 키로 숫자 하나만): 시험 번호 2개 · '실제 문의 아님'을 뺀 홈페이지 견적 폼 접수 수.
--    직접 넣은 줄(board_manual_entries)은 다른 표라 세지 않는다.
-- 5) 직접 넣은 줄의 공개 뷰는 이제 공개 화면이 읽지 않는다. 공개 키로 읽을 수 없게 한다(표 · 줄 · 뷰는 그대로 둔다).

alter table public.quote_requests add column if not exists not_real boolean not null default false;
alter table public.quote_requests add column if not exists stat_day date;

comment on column public.quote_requests.not_real is '관리자의 실제 문의 아님 표시(Phase 7c). 켜면 공개 숫자 · 목록 · 대시보드 숫자에서 빠진다';
comment on column public.quote_requests.stat_day is '들어온 곳 숫자(source_stats submit)에 센 날(한국 날짜, Phase 7c). 세지 않았으면 비움. 들어온 곳 자체는 두지 않는다';

-- 지금까지의 접수: 들어온 곳 숫자는 2026-12-05 부터 셌다. 그 뒤 홈페이지 접수는 센 것으로 본다.
-- (12/12 · 12/13 · 12/14 의 4건은 관리자 기기 · 봇 등이라 세지 않았지만 어느 줄인지는 알 수 없다. 센 것으로 보면 빼더라도 부풀지 않는다)
update public.quote_requests
set stat_day = (created_at at time zone 'Asia/Seoul')::date
where stat_day is null
  and created_at >= timestamptz '2026-12-05 00:00:00+09'
  and regexp_replace(phone, '[^0-9]', '', 'g') not in ('01000000000', '01000000001');

create or replace view public.quote_request_board
with (security_invoker = false)
as
select
  r.id,
  r.masked_name,
  r.sido || ' ' || r.sigungu as region,
  case
    when r.service = 'clean' and r.clean_type is not null then r.clean_type
    when r.service = 'clean' then '청소'
    when r.service = 'aircon' then '에어컨청소'
    when r.service = 'grout' then '줄눈'
    when r.service = 'coating' then '탄성코트'
    when r.service = 'newhome' then '새집증후군'
    else '기타'
  end as service_label,
  r.status,
  r.created_at
from public.quote_requests r
where r.visible_on_board
  and not r.not_real
  and regexp_replace(r.phone, '[^0-9]', '', 'g') not in ('01000000000', '01000000001');

revoke all on table public.quote_request_board from public, anon, authenticated;
grant select on table public.quote_request_board to anon, authenticated;

-- 홈페이지 견적 수: 줄 하나 · 열 하나(total). 이름 · 연락처 · 지역 · 시각은 나가지 않는다
create or replace view public.quote_request_count
with (security_invoker = false)
as
select count(*)::integer as total
from public.quote_requests r
where not r.not_real
  and regexp_replace(r.phone, '[^0-9]', '', 'g') not in ('01000000000', '01000000001');

revoke all on table public.quote_request_count from public, anon, authenticated;
grant select on table public.quote_request_count to anon, authenticated;

-- 직접 넣은 줄: 공개 화면에 보이지 않는다(Phase 7c). 공개 키 읽기 권한만 거둔다
revoke all on table public.board_manual_board from public, anon, authenticated;
