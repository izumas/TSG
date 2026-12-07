-- ご来店カードに「紹介者」の列を追加する（PROJECT_STATUS.md 86章）
-- 既存のご来店カード・会員・記録は変更しない（列を足すだけ。既存のカードは空欄＝未選択になる）
-- DROP・DELETE・UPDATE・TRUNCATE は使っていない。RLS（読み書きの規則）も変更しない
--   （visit_cards はもともとトレーナー専用。新しい列にも同じ規則がそのまま効く）
-- 選択肢はアプリの設定（src/lib/visitCardAnswers.ts）で管理するため、DBでは選択肢を制限しない
-- 全体を1つのまとまりで実行し、途中で失敗した場合はすべて取り消される

begin;

alter table public.visit_cards
  add column if not exists referrer_relation text,
  add column if not exists referrer_relation_other text;

comment on column public.visit_cards.referrer_relation is '紹介者（家族・友人など。選択肢の id。空欄＝未選択）';
comment on column public.visit_cards.referrer_relation_other is '紹介者で「その他」を選んだときの自由入力';

commit;

-- アプリから新しい列がすぐ使えるよう、Supabaseの窓口（API）に列の一覧を読み直させる
notify pgrst, 'reload schema';

-- 実行後の確認（読み取りのみ）：2行（referrer_relation・referrer_relation_other が text・空欄可YES）が出ればOK
select column_name::text as "項目", data_type::text as "型", is_nullable::text as "空欄可"
from information_schema.columns
where table_schema = 'public' and table_name = 'visit_cards'
  and column_name in ('referrer_relation', 'referrer_relation_other')
order by column_name;
