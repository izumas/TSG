-- 共通種目マスター 事前確認（読み取り専用・SELECTのみ）
-- 1-1〜1-4 の結果を1つの表にまとめて表示します
select 番号, 種類, 名前, 内容
from (
  -- 1-1 今の種目マスターの決まり（制約）
  select '1-1' as 番号, 1 as 並び, '制約' as 種類,
         conname::text as 名前,
         pg_get_constraintdef(oid) as 内容
  from pg_constraint
  where conrelid = 'public.exercise_catalog'::regclass

  union all
  -- 1-1 権限設定（RLS）
  select '1-1', 2, '権限',
         policyname::text,
         cmd || ' ／ 条件: ' || coalesce(qual, 'なし')
             || ' ／ 書込条件: ' || coalesce(with_check, 'なし')
  from pg_policies
  where schemaname = 'public' and tablename = 'exercise_catalog'

  union all
  -- 1-1 ログイン利用者のロールの種類と人数
  select '1-1', 3, 'ロール',
         coalesce(role::text, '空欄'),
         count(*)::text || '人'
  from public.profiles
  group by role

  union all
  -- 1-2 部位ごとの件数（★が付いた部位は許可リスト外）
  select '1-2', 4, '部位',
         body_part::text,
         case when body_part in ('胸','背中','脚','肩','二頭','三頭','前腕','腹','尻')
              then '許可リスト内' else '★許可リスト外' end
         || ' ／ 行数 ' || count(*)
         || ' ／ 種目名 ' || count(distinct trim(exercise_name))
         || ' ／ 非表示 ' || count(*) filter (where is_hidden is true)
         || ' ／ 会員 ' || count(distinct member_id) || '人'
  from public.exercise_catalog
  group by body_part

  union all
  -- 1-3 同じ種目名が複数の部位にあるもの
  select '1-3', 5, '複数の部位',
         trim(exercise_name),
         string_agg(distinct body_part::text, '・')
  from public.exercise_catalog
  group by trim(exercise_name)
  having count(distinct body_part) > 1

  union all
  -- 1-3 表記ゆれの似た名前（空白・全角半角・大文字小文字の違いだけのもの）
  select '1-3', 6, '似た名前',
         body_part::text,
         string_agg(distinct exercise_name, ' ／ ')
  from public.exercise_catalog
  group by body_part,
           lower(replace(replace(normalize(trim(exercise_name), NFKC), ' ', ''), '　', ''))
  having count(distinct exercise_name) > 1

  union all
  -- 1-4 作業前の件数（作業後に同じ数か比べます）
  select '1-4', 7, '作業前の件数', '種目マスター行数',
         (select count(*) from public.exercise_catalog)::text
  union all
  select '1-4', 7, '作業前の件数', '記録数',
         (select count(*) from public.training_sessions)::text
  union all
  select '1-4', 7, '作業前の件数', '記録の種目数',
         (select count(*) from public.training_session_exercises)::text
  union all
  select '1-4', 7, '作業前の件数', 'セット数',
         (select count(*) from public.training_sets)::text
  union all
  select '1-4', 7, '作業前の件数', '新しい表',
         coalesce(to_regclass('public.gym_exercise_catalog')::text, '未作成')
) as 確認結果
order by 並び, 名前;
