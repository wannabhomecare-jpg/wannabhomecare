-- Phase 4c 5단계 · 작업 사례
-- 대표님이 휴대폰에서 실제 작업 사진 몇 장을 올리면 글 하나가 된다.
-- 공개 키로는 공개된 사례만 읽을 수 있고, 쓰기는 서버(서버 키)만 한다(site_content 와 같은 방식).
-- 실제 배포의 모든 조회는 is_test = false 만 본다(격리된 로컬 e2e 서버는 is_test = true 만).
-- 사진은 site-media 버킷의 cases/<id>/ 에 둔다(브라우저에서 긴 변 1600px WebP 로 줄이고 메타데이터를 지운 것).

create table if not exists public.cases (
  no integer generated always as identity unique,
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published boolean not null default false,
  published_at timestamptz,
  service text not null check (service in ('clean', 'aircon', 'kirby', 'grout', 'coating', 'newhome')),
  sido text not null check (char_length(sido) between 1 and 10),
  sigungu text not null check (char_length(sigungu) between 1 and 20),
  area_label text check (area_label is null or char_length(area_label) between 1 and 20),
  building text check (building is null or char_length(building) between 1 and 20),
  work_month text check (work_month is null or work_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  title text not null check (char_length(title) between 1 and 60),
  body text check (body is null or char_length(body) <= 800),
  photos jsonb not null default '[]'::jsonb
    check (jsonb_typeof(photos) = 'array' and jsonb_array_length(photos) <= 12),
  is_test boolean not null default false,
  constraint cases_published_at check (not published or published_at is not null)
);

create index if not exists cases_list_idx on public.cases (is_test, published, service, published_at desc);

create trigger cases_updated_at
  before update on public.cases
  for each row execute function public.set_updated_at();

alter table public.cases enable row level security;
revoke all on table public.cases from anon, authenticated;
grant select on table public.cases to anon, authenticated;
create policy "published cases are readable" on public.cases
  for select to anon, authenticated using (published);
