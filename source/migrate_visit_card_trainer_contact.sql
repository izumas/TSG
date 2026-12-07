-- ご来店カードに「トレーナーとの連絡方法」の列を追加する（PROJECT_STATUS.md 89章）
-- 既存のご来店カード・会員・記録は変更しない（列を足すだけ。既存のカードは空欄＝未選択になる）
-- DROP・DELETE・UPDATE・TRUNCATE は使っていない。RLS（読み書きの規則）も変更しない
--   （visit_cards はもともとトレーナー専用。新しい列にも同じ規則がそのまま効く）
-- 選択肢はアプリの設定（src/lib/visitCard.ts の TRAINER_CONTACT_METHOD_OPTIONS）で管理するため、DBでは選択肢を制限しない
-- 全体を1つのまとまりで実行し、途中で失敗した場合はすべて取り消される

begin;

alter table public.visit_cards
  add column if not exists trainer_contact_methods text[],
  add column if not exists trainer_contact_method_other text;

comment on column public.visit_cards.trainer_contact_methods is 'トレーナーとの連絡方法（LINE・メールなど。複数選択。空欄＝未選択）';
comment on column public.visit_cards.trainer_contact_method_other is 'トレーナーとの連絡方法で「その他」を選んだときの自由入力';

commit;

-- アプリから新しい列がすぐ使えるよう、Supabaseの窓口（API）に列の一覧を読み直させる
notify pgrst, 'reload schema';

-- 実行後の確認（読み取りのみ）：2行（trainer_contact_methods が ARRAY、trainer_contact_method_other が text、どちらも空欄可YES）が出ればOK
select column_name::text as "項目", data_type::text as "型", is_nullable::text as "空欄可"
from information_schema.columns
where table_schema = 'public' and table_name = 'visit_cards'
  and column_name in ('trainer_contact_methods', 'trainer_contact_method_other')
order by column_name;
