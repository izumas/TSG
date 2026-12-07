-- 自重トレーニングの重量換算のための列を追加する（PROJECT_STATUS.md 99章）
-- ・member_staff_notes.bodyweight_conversion_kg：会員ごとの自重換算重量（トレーナー専用の表。会員本人は読めない）
-- ・training_sets.bodyweight_conversion_kg：そのセットの計算に使った換算重量。値があるセットが「自重」のセット
--   保存時の値を残すため、後から会員の換算重量を変えても過去の総重量は変わらない
-- 既存の会員・記録・体組成は変更しない（列を足すだけ。既存の行は空欄のまま＝未設定／通常のセット）
-- DROP・DELETE・UPDATE・TRUNCATE は使っていない。RLS（読み書きの規則）も変更しない
--   （どちらの表も、書き込めるのは今の規則どおりトレーナーだけ）
-- 全体を1つのまとまりで実行し、途中で失敗した場合はすべて取り消される

begin;

alter table public.member_staff_notes
  add column if not exists bodyweight_conversion_kg numeric
    check (bodyweight_conversion_kg > 0);

alter table public.training_sets
  add column if not exists bodyweight_conversion_kg numeric
    check (bodyweight_conversion_kg > 0);

comment on column public.member_staff_notes.bodyweight_conversion_kg is '自重換算重量（kg）。空欄＝未設定';
comment on column public.training_sets.bodyweight_conversion_kg is '自重のセットの計算に使った換算重量（kg）。保存時の値を残す。通常のセットは空欄';

commit;

-- アプリから新しい列がすぐ使えるよう、Supabaseの窓口（API）に列の一覧を読み直させる
notify pgrst, 'reload schema';

-- 実行後の確認（読み取りのみ）：2行（member_staff_notes・training_sets の bodyweight_conversion_kg が numeric・空欄可YES）が出ればOK
select table_name::text as "表", column_name::text as "項目", data_type::text as "型", is_nullable::text as "空欄可"
from information_schema.columns
where table_schema = 'public'
  and table_name in ('member_staff_notes', 'training_sets')
  and column_name = 'bodyweight_conversion_kg'
order by table_name;
