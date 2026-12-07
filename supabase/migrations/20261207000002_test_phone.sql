-- Phase 4h: 휴대폰 010-0000-0000 은 시험 접수다.
-- 공개 접수 목록 · 통계 · 알림 · 메일 · 시트에서 빠진다(앱 코드). 여기서는 DB 쪽 두 가지만 한다.
--
-- 1) 이미 있는 이 번호의 줄을 공개 목록에서 내린다(이 번호의 줄만 고친다. 지우지 않는다)
update public.quote_requests
set visible_on_board = false
where regexp_replace(phone, '[^0-9]', '', 'g') = '01000000000'
  and visible_on_board;

-- 2) 공개 목록 뷰가 이 번호를 늘 뺀다(관리자에서 '노출'로 바꿔도 공개 목록에 보이지 않게).
--    열은 그대로다(가린 이름 · 시/구 · 서비스 · 상태 · 시각).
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
  and regexp_replace(r.phone, '[^0-9]', '', 'g') <> '01000000000';

revoke all on table public.quote_request_board from public, anon, authenticated;
grant select on table public.quote_request_board to anon, authenticated;
