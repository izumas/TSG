-- =====================================================================
-- 共通種目マスターへの移行SQL（ジム全体で共通の種目一覧を「追加」する）
-- ・新しい表 public.gym_exercise_catalog を作り、既存の種目をコピーするだけ
-- ・既存の exercise_catalog・トレーニング記録・会員情報は読むだけで、変更・削除しない
-- ・DROP / TRUNCATE / DELETE / UPDATE は使っていない
-- ・途中で1つでも失敗した場合は、すべて取り消されて何も変わらない
-- ・最後に結果の確認表（読み取りのみ）が表示される
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 安全確認：条件に合わない場合はここで中止（何も作られない）
-- ---------------------------------------------------------------------
do $$
begin
  -- すでに新しい表がある場合（2回目の実行など）は中止
  if to_regclass('public.gym_exercise_catalog') is not null then
    raise exception '中止：gym_exercise_catalog は既に作成済みです。この SQL をもう一度実行する必要はありません。';
  end if;

  -- 既存の種目に、許可リスト（9部位）以外の部位があれば中止（コピー漏れを防ぐため）
  if exists (
    select 1 from public.exercise_catalog
    where body_part not in ('胸','背中','脚','肩','二頭','三頭','前腕','腹','尻')
  ) then
    raise exception '中止：許可リスト外の部位を持つ種目があります。事前確認SQLの 1-2 の結果を Claude に送ってください。';
  end if;
end
$$;

-- ---------------------------------------------------------------------
-- ② ジム共通の種目一覧の表を追加
-- ---------------------------------------------------------------------
create table public.gym_exercise_catalog (
  id uuid primary key default gen_random_uuid(),
  body_part text not null
    check (body_part in ('胸','背中','脚','肩','二頭','三頭','前腕','腹','尻')),
  exercise_name text not null check (length(trim(exercise_name)) > 0),
  sort_order integer not null,
  is_hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (body_part, exercise_name)
);

comment on table public.gym_exercise_catalog is
  'ジム共通の種目一覧（部位ごとの種目名と表示順）。会員別の exercise_catalog からコピーして作成（2026-10）';

alter table public.gym_exercise_catalog enable row level security;

-- 読み取り：ログイン中の全員（種目名だけで個人情報は無い。会員の部位ラベル表示にも使う）
create policy "gym exercise catalog readable by signed-in users"
  on public.gym_exercise_catalog for select to authenticated
  using (true);

-- 追加：トレーナーのみ
create policy "trainers insert gym exercise catalog"
  on public.gym_exercise_catalog for insert to authenticated
  with check (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'trainer'
  ));

-- 変更（並べ替え・非表示）：トレーナーのみ
create policy "trainers update gym exercise catalog"
  on public.gym_exercise_catalog for update to authenticated
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'trainer'
  ))
  with check (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'trainer'
  ));

-- 削除用の決まりは作らない（削除は「非表示」で行うため、行は誰も消せない）

-- ---------------------------------------------------------------------
-- ③ 既存の会員別の種目をコピー（exercise_catalog は読むだけ）
--   ・同じ部位・同じ種目名（前後の空白を除く）は1つにまとめる
--   ・部位が違えば別の種目として残す
--   ・表示順：各会員の「表示中の種目」の並び順の平均で決める（10刻み）
--   ・どの会員でも非表示だった種目は、非表示のまま一番後ろへ
-- ---------------------------------------------------------------------
with src as (
  select body_part,
         trim(exercise_name) as name,
         member_id,
         coalesce(is_hidden, false) as hidden,
         row_number() over (
           partition by member_id, body_part
           order by coalesce(is_hidden, false), sort_order nulls last, exercise_name
         ) as pos
  from public.exercise_catalog
  where trim(exercise_name) <> ''
), agg as (
  select body_part, name,
         bool_and(hidden) as all_hidden,
         avg(pos) as avg_pos,
         count(distinct member_id) as member_count
  from src
  group by body_part, name
)
insert into public.gym_exercise_catalog (body_part, exercise_name, sort_order, is_hidden)
select body_part, name,
       10 * row_number() over (
         partition by body_part
         order by all_hidden, avg_pos, member_count desc, name
       ),
       all_hidden
from agg;

commit;

-- ---------------------------------------------------------------------
-- ④ 結果の確認（読み取りのみ）
--   作業前の件数：種目マスター65・記録18・記録の種目22・セット29
-- ---------------------------------------------------------------------
select 番号, 種類, 名前, 内容
from (
  select '4-1' as 番号, 1 as 並び, '件数' as 種類, '種目マスター行数（作業前65）' as 名前,
         (select count(*) from public.exercise_catalog)::text as 内容
  union all
  select '4-1', 1, '件数', '記録数（作業前18）',
         (select count(*) from public.training_sessions)::text
  union all
  select '4-1', 1, '件数', '記録の種目数（作業前22）',
         (select count(*) from public.training_session_exercises)::text
  union all
  select '4-1', 1, '件数', 'セット数（作業前29）',
         (select count(*) from public.training_sets)::text
  union all
  select '4-2', 2, '共通表', '共通表の種目数',
         (select count(*) from public.gym_exercise_catalog)::text
  union all
  select '4-2', 2, '共通表', 'コピー元の種目数（同じになるはず）',
         (select count(*) from (
            select distinct body_part, trim(exercise_name)
            from public.exercise_catalog
            where trim(exercise_name) <> ''
          ) t)::text
  union all
  select '4-3', 3, '権限', policyname::text, cmd
  from pg_policies
  where schemaname = 'public' and tablename = 'gym_exercise_catalog'
  union all
  select '4-4', 4, '部位別の並び', body_part,
         string_agg(
           exercise_name || case when is_hidden then '（非表示）' else '' end,
           ' → ' order by sort_order
         )
  from public.gym_exercise_catalog
  group by body_part
) as 確認結果
order by 並び, 名前;
