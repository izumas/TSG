-- 会員番号ログインへの移行前の確認（読み取り専用・PROJECT_STATUS.md 44章 段階1）
-- すべて SELECT のみ。データ・設定・認証情報は一切変更しない。
-- Supabase SQL Editor で ①〜⑦ を1つずつ選択して実行し、結果を確認する。
-- メールアドレス・パスワード・トークン類は表示しない（メールは「本物／架空」の区別だけ、IDは先頭8桁だけ）。
-- 架空メールアドレスのドメイン： member.tsmilegym.invalid（src/lib/auth/memberLoginId.ts と同じ）

-- ① 会員番号がログインIDとして使えるか／そろえた後に重複しないか
--    「使えない文字あり」または「重複あり」が1件でもあれば、移行前に相談する
with ids as (
  select
    m.id,
    m.member_number,
    lower(btrim(normalize(m.member_number, NFKC))) as login_id
  from public.members m
)
select
  member_number as "会員番号",
  login_id as "ログインID",
  case when login_id ~ '^[a-z0-9][a-z0-9_-]{0,31}$' then 'OK' else '使えない文字あり' end as "形式",
  case when count(*) over (partition by login_id) > 1 then '重複あり' else '' end as "重複"
from ids
order by member_number;

-- ② ログインアカウント（profiles）の一覧と紐付けの確認
--    メールアドレスは表示せず、架空メール方式かどうかだけを表示する
select
  p.role as "種類",
  m.member_number as "会員番号",
  case
    when p.role = 'member' and p.member_id is null then '会員なのにmember_idが空'
    when p.role = 'member' and m.id is null then 'member_idの会員が存在しない'
    else 'OK'
  end as "紐付け",
  case
    when u.id is null then 'auth.usersに無い'
    when u.email like '%@member.tsmilegym.invalid' then '架空メール（移行済み）'
    else '本物のメール'
  end as "メールの種類",
  u.email_confirmed_at is not null as "メール確認済み",
  u.last_sign_in_at as "最終ログイン"
from public.profiles p
left join public.members m on m.id = p.member_id
left join auth.users u on u.id = p.id
order by p.role, m.member_number;

-- ③ 1人の会員に複数のログインアカウントが紐付いていないか（0件なら問題なし）
select p.member_id, count(*) as "アカウント数"
from public.profiles p
where p.role = 'member'
group by p.member_id
having count(*) > 1;

-- ④ profiles が無いログインアカウント（権限が決まっていないアカウント。0件が望ましい）
select left(u.id::text, 8) as "ID（先頭8桁）", u.created_at, u.last_sign_in_at
from auth.users u
left join public.profiles p on p.id = u.id
where p.id is null;

-- ⑤ auth.users を参照している public の表（profiles 以外にあれば移行計画を見直す）
select
  con.conrelid::regclass as "参照している表",
  con.conname as "制約名",
  pg_get_constraintdef(con.oid) as "定義"
from pg_constraint con
where con.contype = 'f'
  and con.confrelid = 'auth.users'::regclass;

-- ⑥ 会員アカウントごとのログイン中の端末数（ログアウト設計の参考）
select
  m.member_number as "会員番号",
  count(s.id) as "ログイン中の端末数"
from public.profiles p
join public.members m on m.id = p.member_id
left join auth.sessions s on s.user_id = p.id
where p.role = 'member'
group by m.member_number
order by m.member_number;

-- ⑦ profiles の列（アカウント作成時に id・role・member_id 以外の必須列が無いかの確認）
select
  column_name as "列名",
  data_type as "型",
  is_nullable as "空欄可",
  column_default as "初期値"
from information_schema.columns
where table_schema = 'public' and table_name = 'profiles'
order by ordinal_position;
