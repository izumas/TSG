import { createSupabaseServerClient } from "@/lib/supabase/server";

export type CurrentProfile = {
  role: "trainer" | "member";
  memberId: string | null;
} | null;

export async function getCurrentProfile(): Promise<CurrentProfile> {
  const supabase = await createSupabaseServerClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return null;
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, member_id")
    .eq("id", user.id)
    .single();

  if (!profile) {
    return null;
  }

  return {
    role: profile.role,
    memberId: profile.member_id,
  };
}
