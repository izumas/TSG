-- Tom's Smile Gym Record：表の構造・RLS（推定・今ある鍵だけで作成）
-- 作成：2026-11-05T04:43:49.873Z
-- 表・列・主キー・外部キー：SupabaseのAPIの説明書から組み立て（索引・チェック制約・関数・自動処理は含まれない）
-- RLSの規則：rls_full_2026-10-27.csv（2026-10-27T02:39:03.058Z の点検用CSV）から 52件
-- 復元はテスト用プロジェクトの SQL Editor でだけ実行する（本番では実行しない）

CREATE TABLE IF NOT EXISTS public.members (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  member_number text NOT NULL,
  name text NOT NULL,
  name_kana text,
  birth_date date,
  gender text,
  phone text,
  email text,
  joined_date date NOT NULL,
  status text DEFAULT '在籍' NOT NULL,
  withdrawn_date date,
  notes text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  occupation text,
  postal_code text,
  address text,
  emergency_contact_name text,
  emergency_contact_relationship text,
  emergency_contact_phone text,
  referred_by text,
  preferred_contact_method text,
  special_notes text,
  goal text,
  age_at_join integer,
  birth_month smallint,
  birth_day smallint,
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid NOT NULL,
  role text NOT NULL,
  member_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.body_measurements (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  member_id uuid NOT NULL,
  measurement_date date NOT NULL,
  weight numeric,
  body_fat_percentage numeric,
  skeletal_muscle_mass numeric,
  notes text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  basal_metabolic_rate numeric,
  height numeric,
  waist_circumference numeric,
  body_fat_mass numeric,
  lean_body_mass numeric,
  visceral_fat_index numeric,
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.exercise_catalog (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  member_id uuid NOT NULL,
  exercise_name text NOT NULL,
  body_part text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  sort_order integer,
  is_hidden boolean DEFAULT false,
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.gym_exercise_catalog (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  body_part text NOT NULL,
  exercise_name text NOT NULL,
  sort_order integer NOT NULL,
  is_hidden boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.member_staff_notes (
  member_id uuid NOT NULL,
  notes text,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  referrer_member_id uuid,
  PRIMARY KEY (member_id)
);

CREATE TABLE IF NOT EXISTS public.member_videos (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  member_id uuid NOT NULL,
  storage_path text NOT NULL,
  original_filename text,
  is_public boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.member_video_deletion_logs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  run_id uuid NOT NULL,
  mode text NOT NULL,
  video_id uuid NOT NULL,
  member_id uuid NOT NULL,
  storage_path text NOT NULL,
  video_created_at timestamp with time zone NOT NULL,
  step text NOT NULL,
  status text NOT NULL,
  error_message text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.reservations (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  member_id uuid NOT NULL,
  reservation_date date NOT NULL,
  start_time time without time zone NOT NULL,
  end_time time without time zone,
  memo text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.training_records (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  member_id uuid NOT NULL,
  training_date date NOT NULL,
  exercise_name text NOT NULL,
  weight numeric,
  reps integer,
  sets integer,
  notes text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.training_sessions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  member_id uuid NOT NULL,
  training_date date NOT NULL,
  notes text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.training_session_exercises (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  session_id uuid NOT NULL,
  exercise_name text NOT NULL,
  order_index integer DEFAULT 0 NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  note text,
  day_order integer,
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.training_session_staff_notes (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  session_id uuid NOT NULL,
  notes text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.training_sets (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  exercise_id uuid NOT NULL,
  set_number integer NOT NULL,
  weight numeric,
  reps integer NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  memo text,
  assist_stack_weight numeric,
  assist_body_weight numeric,
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.visit_cards (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  member_id uuid NOT NULL,
  visit_date date,
  occupation text,
  visit_motivation text[],
  visit_motivation_other text,
  visit_purpose text[],
  visit_purpose_other text,
  desired_body_parts text[],
  desired_body_parts_other text,
  desired_plan text[],
  referral_source text[],
  referral_source_other text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  referrer_relation text,
  referrer_relation_other text,
  trainer_contact_methods text[],
  trainer_contact_method_other text,
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.visit_records (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  member_id uuid NOT NULL,
  visit_date date NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);

ALTER TABLE public.profiles ADD FOREIGN KEY (member_id) REFERENCES public.members (id);

ALTER TABLE public.body_measurements ADD FOREIGN KEY (member_id) REFERENCES public.members (id);

ALTER TABLE public.exercise_catalog ADD FOREIGN KEY (member_id) REFERENCES public.members (id);

ALTER TABLE public.member_staff_notes ADD FOREIGN KEY (member_id) REFERENCES public.members (id);

ALTER TABLE public.member_staff_notes ADD FOREIGN KEY (referrer_member_id) REFERENCES public.members (id);

ALTER TABLE public.member_videos ADD FOREIGN KEY (member_id) REFERENCES public.members (id);

ALTER TABLE public.reservations ADD FOREIGN KEY (member_id) REFERENCES public.members (id);

ALTER TABLE public.training_records ADD FOREIGN KEY (member_id) REFERENCES public.members (id);

ALTER TABLE public.training_sessions ADD FOREIGN KEY (member_id) REFERENCES public.members (id);

ALTER TABLE public.training_session_exercises ADD FOREIGN KEY (session_id) REFERENCES public.training_sessions (id);

ALTER TABLE public.training_session_staff_notes ADD FOREIGN KEY (session_id) REFERENCES public.training_sessions (id);

ALTER TABLE public.training_sets ADD FOREIGN KEY (exercise_id) REFERENCES public.training_session_exercises (id);

ALTER TABLE public.visit_cards ADD FOREIGN KEY (member_id) REFERENCES public.members (id);

ALTER TABLE public.visit_records ADD FOREIGN KEY (member_id) REFERENCES public.members (id);

ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.body_measurements ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.exercise_catalog ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.gym_exercise_catalog ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.member_staff_notes ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.member_videos ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.member_video_deletion_logs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.reservations ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.training_records ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.training_sessions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.training_session_exercises ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.training_session_staff_notes ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.training_sets ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.visit_cards ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.visit_records ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members can read own body measurements" ON public.body_measurements AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.member_id = body_measurements.member_id)))));

CREATE POLICY "Trainers can delete body measurements" ON public.body_measurements AS PERMISSIVE FOR DELETE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "Trainers can insert body measurements" ON public.body_measurements AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "Trainers can read body measurements" ON public.body_measurements AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "Trainers can update body measurements" ON public.body_measurements AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "Members can read own exercise catalog" ON public.exercise_catalog AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'member'::text) AND (p.member_id = exercise_catalog.member_id)))));

CREATE POLICY "Trainers can insert exercise catalog" ON public.exercise_catalog AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "Trainers can read exercise catalog" ON public.exercise_catalog AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "Trainers can update exercise catalog" ON public.exercise_catalog AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "gym exercise catalog readable by signed-in users" ON public.gym_exercise_catalog AS PERMISSIVE FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "trainers insert gym exercise catalog" ON public.gym_exercise_catalog AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'trainer'::text)))));

CREATE POLICY "trainers update gym exercise catalog" ON public.gym_exercise_catalog AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'trainer'::text)))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'trainer'::text)))));

CREATE POLICY "trainers manage staff notes" ON public.member_staff_notes AS PERMISSIVE FOR ALL TO public
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY trainer_select_member_video_deletion_logs ON public.member_video_deletion_logs AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'trainer'::text)))));

CREATE POLICY member_videos_member_select_own_public ON public.member_videos AS PERMISSIVE FOR SELECT TO authenticated
  USING (((is_public = true) AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'member'::text) AND (p.member_id = member_videos.member_id))))));

CREATE POLICY trainer_full_access_member_videos ON public.member_videos AS PERMISSIVE FOR ALL TO public
  USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'trainer'::text)))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'trainer'::text)))));

CREATE POLICY "Members can read own member record" ON public.members AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.member_id = members.id)))));

CREATE POLICY "Trainers can delete members" ON public.members AS PERMISSIVE FOR DELETE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "Trainers can insert members" ON public.members AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "Trainers can read all members" ON public.members AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "Trainers can update members" ON public.members AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "Members can read own profile" ON public.profiles AS PERMISSIVE FOR SELECT TO authenticated
  USING ((auth.uid() = id));

CREATE POLICY "members view own reservations" ON public.reservations AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'member'::text) AND (profiles.member_id = reservations.member_id)))));

CREATE POLICY "trainers manage reservations" ON public.reservations AS PERMISSIVE FOR ALL TO public
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "Enable delete for training records" ON public.training_records AS PERMISSIVE FOR DELETE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "Enable insert for training records" ON public.training_records AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "Enable read access for training records" ON public.training_records AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND ((profiles.role = 'trainer'::text) OR (profiles.member_id = training_records.member_id))))));

CREATE POLICY "Enable update for training records" ON public.training_records AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "Allow all delete" ON public.training_session_exercises AS PERMISSIVE FOR DELETE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "Allow all insert" ON public.training_session_exercises AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "Allow all select" ON public.training_session_exercises AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "Allow all update" ON public.training_session_exercises AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY training_session_exercises_member_select_own ON public.training_session_exercises AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM (training_sessions s
     JOIN profiles p ON ((p.member_id = s.member_id)))
  WHERE ((s.id = training_session_exercises.session_id) AND (p.id = auth.uid()) AND (p.role = 'member'::text)))));

CREATE POLICY "trainers manage training session staff notes" ON public.training_session_staff_notes AS PERMISSIVE FOR ALL TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "Allow all delete" ON public.training_sessions AS PERMISSIVE FOR DELETE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "Allow all insert" ON public.training_sessions AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "Allow all select" ON public.training_sessions AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "Allow all update" ON public.training_sessions AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY training_sessions_member_select_own ON public.training_sessions AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'member'::text) AND (p.member_id = training_sessions.member_id)))));

CREATE POLICY "Allow all delete" ON public.training_sets AS PERMISSIVE FOR DELETE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "Allow all insert" ON public.training_sets AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "Allow all select" ON public.training_sets AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "Allow all update" ON public.training_sets AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY training_sets_member_select_own ON public.training_sets AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM ((training_session_exercises e
     JOIN training_sessions s ON ((s.id = e.session_id)))
     JOIN profiles p ON ((p.member_id = s.member_id)))
  WHERE ((e.id = training_sets.exercise_id) AND (p.id = auth.uid()) AND (p.role = 'member'::text)))));

CREATE POLICY "trainers can delete visit_cards" ON public.visit_cards AS PERMISSIVE FOR DELETE TO public
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "trainers can insert visit_cards" ON public.visit_cards AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "trainers can select visit_cards" ON public.visit_cards AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "trainers can update visit_cards" ON public.visit_cards AS PERMISSIVE FOR UPDATE TO public
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY "members view own visit records" ON public.visit_records AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'member'::text) AND (profiles.member_id = visit_records.member_id)))));

CREATE POLICY "trainers manage visit records" ON public.visit_records AS PERMISSIVE FOR ALL TO public
  USING ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'trainer'::text)))));

CREATE POLICY member_videos_storage_member_select_own_public ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated
  USING (((bucket_id = 'member-videos'::text) AND (EXISTS ( SELECT 1
   FROM (member_videos v
     JOIN profiles p ON ((p.member_id = v.member_id)))
  WHERE ((v.storage_path = objects.name) AND (v.is_public = true) AND (p.id = auth.uid()) AND (p.role = 'member'::text))))));

CREATE POLICY trainer_full_access_member_video_files ON storage.objects AS PERMISSIVE FOR ALL TO public
  USING (((bucket_id = 'member-videos'::text) AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'trainer'::text))))))
  WITH CHECK (((bucket_id = 'member-videos'::text) AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'trainer'::text))))));
