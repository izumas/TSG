"use server";

import { revalidatePath } from "next/cache";
import { deleteMemberAsTrainer } from "@/lib/members/deleteMemberAsTrainer";

// トレーナーかどうかの確認と削除の処理は、呼び出し先（deleteMemberAsTrainer.ts）で毎回行う
// 画面へ返すのは、成功したかどうかと日本語のメッセージだけ
export async function deleteMemberAction(
  memberId: string
): Promise<{ ok: boolean; error?: string }> {
  const result = await deleteMemberAsTrainer(memberId);
  if (!result.ok) {
    return { ok: false, error: result.error };
  }
  revalidatePath("/");
  return { ok: true };
}
