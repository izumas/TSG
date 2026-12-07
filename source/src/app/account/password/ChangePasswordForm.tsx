"use client";

import { useActionState } from "react";
import { changeOwnPassword } from "./actions";
import { PASSWORD_RULE_TEXT } from "@/lib/auth/passwordPolicy";

const inputClass = "h-11 w-full rounded-xl border border-gray-300 px-3 text-base";
const labelClass = "mb-1 block text-sm font-bold text-gray-700";

export default function ChangePasswordForm() {
  const [state, formAction, pending] = useActionState(changeOwnPassword, null);

  if (state?.success) {
    return (
      <div className="mt-4 rounded-xl bg-green-50 p-4 text-sm text-green-700">
        パスワードを変更しました。この端末以外でのログインは終了しました。
      </div>
    );
  }

  return (
    <form action={formAction} className="mt-4 grid gap-3">
      <div>
        <label htmlFor="currentPassword" className={labelClass}>
          現在のパスワード
        </label>
        <input
          id="currentPassword"
          name="currentPassword"
          type="password"
          required
          autoComplete="current-password"
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor="password" className={labelClass}>
          新しいパスワード（{PASSWORD_RULE_TEXT}）
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          autoComplete="new-password"
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor="passwordConfirm" className={labelClass}>
          新しいパスワード（確認）
        </label>
        <input
          id="passwordConfirm"
          name="passwordConfirm"
          type="password"
          required
          autoComplete="new-password"
          className={inputClass}
        />
      </div>

      {state?.error && (
        <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
          {state.error}
        </div>
      )}

      <button
        type="submit"
        disabled={pending}
        className="h-11 rounded-xl bg-[#2563eb] px-5 text-sm font-bold text-white disabled:bg-[#99b3d9]"
      >
        {pending ? "変更中…" : "パスワードを変更"}
      </button>
    </form>
  );
}
