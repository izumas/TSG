-- 会員の誕生月日（月・日のみ）の列を追加する（PROJECT_STATUS.md 71章）
-- 生まれた年は保存しない。現在の年齢は、入会日・入会時年齢・誕生月日からアプリで計算する
-- 既存の会員・記録は変更しない（列を足すだけ。既存の会員は空欄＝「未設定」になる）
-- DROP・DELETE・UPDATE・TRUNCATE は使っていない。RLS（読み書きの規則）も変更しない
-- 全体を1つのまとまりで実行し、途中で失敗した場合はすべて取り消される

begin;

alter table public.members
  add column if not exists birth_month smallint,
  add column if not exists birth_day smallint;

-- 月・日は両方空欄か、両方入力で正しい組み合わせ（2月は29日まで・4/6/9/11月は30日まで）
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'members_birth_month_day_check'
      and conrelid = 'public.members'::regclass
  ) then
    alter table public.members
      add constraint members_birth_month_day_check check (
        (birth_month is null and birth_day is null)
        or (
          -- 片方だけ空欄の場合、下の比較が「不明（null）」になって通ってしまうため、両方あることを明記する
          birth_month is not null
          and birth_day is not null
          and birth_month between 1 and 12
          and birth_day between 1 and
            case
              when birth_month = 2 then 29
              when birth_month in (4, 6, 9, 11) then 30
              else 31
            end
        )
      );
  end if;
end $$;

comment on column public.members.birth_month is '誕生月（1〜12。生まれた年は保存しない）';
comment on column public.members.birth_day is '誕生日の日（1〜31。生まれた年は保存しない）';

commit;

-- アプリから新しい列がすぐ使えるよう、Supabaseの窓口（API）に列の一覧を読み直させる
notify pgrst, 'reload schema';

-- 実行後の確認（読み取りのみ）：3行（birth_month・birth_day が smallint・空欄可YES、制約1件）が出ればOK
select column_name::text as "項目", data_type::text as "型", is_nullable::text as "空欄可"
from information_schema.columns
where table_schema = 'public' and table_name = 'members'
  and column_name in ('birth_month', 'birth_day')
union all
select conname::text, 'check（制約）', '-'
from pg_constraint
where conname = 'members_birth_month_day_check'
  and conrelid = 'public.members'::regclass;
