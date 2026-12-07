-- 共通種目マスター 移行後の追加確認（読み取り専用・SELECTのみ）
-- 「判定」の列がすべて OK なら、移行は正常です
select 確認項目, 結果, 判定
from (
  select 1 as 並び, '会員別の種目マスター行数（作業前65）' as 確認項目,
         (select count(*) from public.exercise_catalog)::text as 結果,
         case when (select count(*) from public.exercise_catalog) = 65
              then 'OK' else '★要確認' end as 判定
  union all
  select 2, 'コピー元の種目数（部位＋種目名の重複を除いた数）',
         (select count(*) from (select distinct body_part, trim(exercise_name)
                                from public.exercise_catalog
                                where trim(exercise_name) <> '') t)::text,
         '参考'
  union all
  select 3, '共通種目マスターの種目数',
         (select count(*) from public.gym_exercise_catalog)::text,
         case when (select count(*) from public.gym_exercise_catalog)
                 = (select count(*) from (select distinct body_part, trim(exercise_name)
                                          from public.exercise_catalog
                                          where trim(exercise_name) <> '') t)
              then 'OK（コピー元と同数）' else '★要確認' end
  union all
  select 4, 'コピー漏れの種目（0なら漏れなし）',
         (select count(*) from (
            select distinct c.body_part, trim(c.exercise_name) as name
            from public.exercise_catalog c
            where trim(c.exercise_name) <> ''
              and not exists (select 1 from public.gym_exercise_catalog g
                              where g.body_part = c.body_part
                                and g.exercise_name = trim(c.exercise_name))
          ) t)::text,
         case when exists (
            select 1 from public.exercise_catalog c
            where trim(c.exercise_name) <> ''
              and not exists (select 1 from public.gym_exercise_catalog g
                              where g.body_part = c.body_part
                                and g.exercise_name = trim(c.exercise_name)))
              then '★要確認' else 'OK' end
  union all
  select 5, '同じ部位に同じ表示順の種目（0なら並び順に重なりなし）',
         (select count(*) from (select body_part, sort_order
                                from public.gym_exercise_catalog
                                group by body_part, sort_order
                                having count(*) > 1) t)::text,
         case when exists (select 1 from public.gym_exercise_catalog
                           group by body_part, sort_order having count(*) > 1)
              then '★要確認' else 'OK' end
  union all
  select 6, '記録数（作業前18）',
         (select count(*) from public.training_sessions)::text,
         case when (select count(*) from public.training_sessions) = 18
              then 'OK' else '★要確認' end
  union all
  select 7, '記録の種目数（作業前22）',
         (select count(*) from public.training_session_exercises)::text,
         case when (select count(*) from public.training_session_exercises) = 22
              then 'OK' else '★要確認' end
  union all
  select 8, 'セット数（作業前29）',
         (select count(*) from public.training_sets)::text,
         case when (select count(*) from public.training_sets) = 29
              then 'OK' else '★要確認' end
  union all
  select 9, '共通種目マスターの権限（SELECT・INSERT・UPDATEの3つ）',
         (select string_agg(cmd, '・' order by cmd) from pg_policies
          where schemaname = 'public' and tablename = 'gym_exercise_catalog'),
         case when (select count(*) from pg_policies
                    where schemaname = 'public' and tablename = 'gym_exercise_catalog') = 3
              then 'OK' else '★要確認' end
) as 確認結果
order by 並び;
