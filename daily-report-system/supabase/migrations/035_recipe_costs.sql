-- 원가계산기 (오너 전용).
--   매입가·판매가는 민감한 정보라 점장도 읽는 recipes 테이블에 넣지 않고 따로 둔다.
--   두 테이블 모두 읽기·쓰기를 is_owner() 로만 연다.

-- 재료 단가표. 레시피의 재료 이름과 name 으로 연결된다.
create table if not exists public.cost_items (
  name           text primary key,
  kind           text not null default 'buy' check (kind in ('buy', 'batch', 'alias')),
  pack_price     numeric check (pack_price >= 0),          -- 사 오는 가격 (null = 미입력)
  pack_qty       numeric check (pack_qty > 0),             -- 그 가격에 들어 있는 양
  pack_unit      text not null default 'g' check (pack_unit in ('g', 'ml', 'ea', 'pk', 'box')),
  unit_g         jsonb not null default '{}'::jsonb,       -- 1개·1T 등이 몇 g인지 {"ea": 20}
  default_amount text not null default '',                 -- 레시피에 수량이 없을 때 쓰는 1회 사용량
  batch          jsonb not null default '[]'::jsonb,       -- 직접 만드는 재료의 배합 [{name, amount}]
  batch_yield    numeric check (batch_yield > 0),          -- 완성량 g (null = 배합 합계)
  alias_of       text not null default '',                 -- 같은 재료의 대표 이름
  updated_at     timestamptz not null default now()
);

-- 메뉴별 판매가와 원가용 수량 보정
create table if not exists public.cost_menus (
  recipe_id  uuid primary key references public.recipes(id) on delete cascade,
  sale_price numeric check (sale_price >= 0),
  overrides  jsonb not null default '{}'::jsonb,           -- 줄 key → 원가 계산에 쓸 수량
  extras     jsonb not null default '[]'::jsonb,           -- 레시피에 없는 추가 재료 [{name, amount}]
  updated_at timestamptz not null default now()
);

alter table public.cost_items enable row level security;
alter table public.cost_menus enable row level security;

drop policy if exists cost_items_owner on public.cost_items;
create policy cost_items_owner on public.cost_items for all to authenticated
  using (is_owner()) with check (is_owner());
drop policy if exists cost_menus_owner on public.cost_menus;
create policy cost_menus_owner on public.cost_menus for all to authenticated
  using (is_owner()) with check (is_owner());

drop trigger if exists cost_items_touch on public.cost_items;
create trigger cost_items_touch before update on public.cost_items
  for each row execute function public.touch_updated_at();
drop trigger if exists cost_menus_touch on public.cost_menus;
create trigger cost_menus_touch before update on public.cost_menus
  for each row execute function public.touch_updated_at();

-- 레시피 "전처리"에 적힌 배합을 옮겨둔다 (가격은 넣지 않는다)
insert into public.cost_items (name, kind, batch) values
  ('소금양념', 'batch', '[{"name":"설탕","amount":"300g"},{"name":"미원","amount":"120g"},{"name":"맛소금","amount":"120g"}]'),
  ('고추장양념', 'batch', '[{"name":"불닭소스","amount":"400g"},{"name":"냉면비빔장","amount":"1400g"}]'),
  ('김치나베육수', 'batch', '[{"name":"쯔유","amount":"180g"},{"name":"우동육수","amount":"270g"},{"name":"물","amount":"5400g"}]'),
  ('나베육수', 'batch', '[{"name":"나베원액","amount":"1000g"},{"name":"물","amount":"4000g"}]'),
  ('대창소스', 'batch', '[{"name":"대창소스(원액)","amount":"1000g"},{"name":"물","amount":"500g"}]'),
  ('미소소스', 'batch', '[{"name":"미소된장","amount":"150g"},{"name":"마요네즈","amount":"100g"},{"name":"땅콩버터","amount":"90g"},{"name":"물","amount":"225g"}]'),
  ('반죽', 'batch', '[{"name":"반죽가루","amount":"1000g"},{"name":"물","amount":"1350g"}]'),
  ('순두부육수', 'batch', '[{"name":"순두부소스","amount":"130g"},{"name":"물","amount":"300g"}]'),
  ('청양간장', 'batch', '[{"name":"간장","amount":"240g"},{"name":"참깨","amount":"20g"},{"name":"설탕","amount":"50g"},{"name":"식초","amount":"60g"},{"name":"물","amount":"60g"},{"name":"청양고추","amount":"60g"}]'),
  ('치킨스톡', 'batch', '[{"name":"치킨스톡(원액)","amount":"70g"},{"name":"물","amount":"4000g"}]'),
  ('칼빔면소스', 'batch', '[{"name":"칼빔면소스(원액)","amount":"2000g"},{"name":"참깨","amount":"50g"}]'),
  ('크림소스', 'batch', '[{"name":"휘핑","amount":"1000g"},{"name":"우유","amount":"1000g"}]'),
  ('특별한 시즈닝', 'batch', '[{"name":"쯔란","amount":"30g"},{"name":"미분고춧가루","amount":"18g"},{"name":"맛소금","amount":"18g"},{"name":"파마산","amount":"9g"},{"name":"설탕","amount":"18g"}]')
on conflict (name) do nothing;

-- 물은 0원
insert into public.cost_items (name, pack_price, pack_qty, pack_unit) values ('물', 0, 1000, 'g')
on conflict (name) do nothing;

-- 같은 재료인데 표기만 다른 것
insert into public.cost_items (name, kind, alias_of) values
  ('치킨스탁', 'alias', '치킨스톡'),
  ('스탁', 'alias', '치킨스톡'),
  ('삐딱대창소스', 'alias', '대창소스'),
  ('반죽물', 'alias', '반죽'),
  ('청양간장소스', 'alias', '청양간장'),
  ('그라노파다노치즈', 'alias', '그라나파다노'),
  ('깨', 'alias', '참깨'),
  ('참깨소스', 'alias', '참깨드레싱')
on conflict (name) do nothing;
