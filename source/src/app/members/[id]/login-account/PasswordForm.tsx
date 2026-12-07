"use client";

import { useActionState } from "react";
import type { AccountActionResult } from "@/lib/auth/memberLoginAccounts";
import { PASSWORD_RULE_TEXT } from "@/lib/auth/passwordPolicy";

type Props = {
  action: (
    prevState: AccountActionResult,
    formData: FormData
  ) => Promise<AccountActionResult>;
  submitLabel: string;
  pendingLabel: string;
  successMessage: string;
};

// トレーナー用：会員のパスワードを入力して送信するフォーム（作成・再設定で共通）
export default function PasswordForm({
  action,
  submitLabel,
  pendingLabel,
  successMessage,
}: Props) {
  const [state, formAction, pending] = useActionState(action, null);

  return (
    <form action={formAction} className="mt-3 grid gap-3">
      <div>
        <label className="mb-1 block text-sm font-bold text-gray-700">
          パスワード（{PASSWORD_RULE_TEXT}）
        </label>
        <input
          name="password"
          type="password"
          required
          autoComplete="new-password"
          className="h-11 w-full rounded-xl border border-gray-300 px-3 text-base"
        />
      </div>

      <div>
        <label className="mb-1 block text-sm font-bold text-gray-700">
          パスワード（確認）
        </label>
        <input
          name="passwordConfirm"
          type="password"
          required
          autoComplete="new-password"
          className="h-11 w-full rounded-xl border border-gray-300 px-3 text-base"
        />
      </div>

      {state?.error && (
        <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
          {state.error}
        </div>
      )}
      {state?.success && (
        <div className="rounded-xl bg-green-50 p-3 text-sm text-green-700">
          {successMessage}
        </div>
      )}

      <button
        type="submit"
        disabled={pending}
        className="h-11 rounded-xl bg-[#2563eb] px-5 text-sm font-bold text-white disabled:bg-[#99b3d9]"
      >
        {pending ? pendingLabel : submitLabel}
      </button>
    </form>
  );
}
