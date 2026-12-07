-- アシストチンニングのスタック重量と、計算に使った体重をセットごとに残す列を追加する（PROJECT_STATUS.md 97章）
-- 挙上重量（体重 − スタック重量）は今までどおり training_sets.weight に保存する
-- 体重を控えとして残すため、後日 body_measurements の体重が変わっても過去の記録は変わらない
-- 既存の記録・会員・体組成は変更しない（列を足すだけ。既存のセットは空欄のまま）
-- アシストチンニング以外の種目では、新しい列は空欄のまま使わない
-- DROP・DELETE・UPDATE・TRUNCATE は使っていない。RLS（読み書きの規則）も変更しない
--   （training_sets の今の規則が新しい列にもそのまま効く）
-- 全体を1つのまとまりで実行し、途中で失敗した場合はすべて取り消される

begin;

alter table public.training_sets
  add column if not exists assist_stack_weight numeric
    check (assist_stack_weight >= 0),
  add column if not exists assist_body_weight numeric
    check (assist_body_weight > 0);

comment on column public.training_sets.assist_stack_weight is 'アシストチンニングのスタック重量（kg）。ほかの種目は空欄';
comment on column public.training_sets.assist_body_weight is 'アシストチンニングの計算に使った体重（kg）。保存時の値を残す。ほかの種目は空欄';

commit;

-- アプリから新しい列がすぐ使えるよう、Supabaseの窓口（API）に列の一覧を読み直させる
notify pgrst, 'reload schema';

-- 実行後の確認（読み取りのみ）：2行（assist_body_weight・assist_stack_weight が numeric・空欄可YES）が出ればOK
select column_name::text as "項目", data_type::text as "型", is_nullable::text as "空欄可"
from information_schema.columns
where table_schema = 'public' and table_name = 'training_sets'
  and column_name in ('assist_stack_weight', 'assist_body_weight')
order by column_name;
