"use server";

import { revalidatePath } from "next/cache";
import {
  createMemberLoginAccount,
  resetMemberPassword,
  type AccountActionResult,
} from "@/lib/auth/memberLoginAccounts";

// トレーナーかどうか・対象の会員の確認は、呼び出し先（memberLoginAccounts.ts）で毎回行う

export async function createAccountAction(
  memberId: string,
  _prevState: AccountActionResult,
  formData: FormData
): Promise<AccountActionResult> {
  const result = await createMemberLoginAccount(
    memberId,
    String(formData.get("password") ?? ""),
    String(formData.get("passwordConfirm") ?? "")
  );
  if (result?.success) {
    revalidatePath(`/members/${memberId}/login-account`);
  }
  return result;
}

export async function resetPasswordAction(
  memberId: string,
  _prevState: AccountActionResult,
  formData: FormData
): Promise<AccountActionResult> {
  return resetMemberPassword(
    memberId,
    String(formData.get("password") ?? ""),
    String(formData.get("passwordConfirm") ?? "")
  );
}
