-- 紹介元の会員を関連付ける列を追加する（PROJECT_STATUS.md 93章）
-- 保存先はトレーナー専用の表 member_staff_notes（会員本人は読めない・RLSは変更しない）。
--   members に列を足すと、会員本人が自分の行のすべての列を読めてしまうため（PROJECT_STATUS 53章の注意）
-- 紹介元は会員の内部ID（members.id）で関連付ける。略名や会員番号を変えても関連付けは切れない
-- 紹介元の会員を削除した場合は、関連付けだけが空欄になる（紹介された会員の情報は消えない）
-- 既存の会員・メモ・記録は変更しない（列を足すだけ。既存の行は空欄＝紹介元の会員の指定なし）
-- DROP・DELETE・UPDATE・TRUNCATE は使っていない
-- 全体を1つのまとまりで実行し、途中で失敗した場合はすべて取り消される

begin;

alter table public.member_staff_notes
  add column if not exists referrer_member_id uuid
    references public.members(id) on delete set null;

-- 自分自身を紹介元にはできない
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'member_staff_notes_referrer_not_self'
  ) then
    alter table public.member_staff_notes
      add constraint member_staff_notes_referrer_not_self
      check (referrer_member_id is null or referrer_member_id <> member_id);
  end if;
end $$;

-- 紹介実績（ある会員が紹介した会員の一覧）を速く探すため
create index if not exists member_staff_notes_referrer_member_id_idx
  on public.member_staff_notes (referrer_member_id);

comment on column public.member_staff_notes.referrer_member_id is '紹介元の会員（members.id）。紹介元が会員でない場合は空欄';

commit;

-- アプリから新しい列がすぐ使えるよう、Supabaseの窓口（API）に列の一覧を読み直させる
notify pgrst, 'reload schema';

-- 実行後の確認（読み取りのみ）：1行（referrer_member_id が uuid・空欄可YES）が出ればOK
select column_name::text as "項目", data_type::text as "型", is_nullable::text as "空欄可"
from information_schema.columns
where table_schema = 'public' and table_name = 'member_staff_notes'
  and column_name = 'referrer_member_id';
