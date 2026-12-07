"use client";

import { useActionState, useState } from "react";
import {
  login,
  requestPasswordReset,
  verifyResetCode,
  updatePassword,
  type LoginState,
  type RequestResetState,
  type VerifyResetState,
  type UpdatePasswordState,
} from "./actions";

const initialLoginState: LoginState = null;
const initialRequestState: RequestResetState = null;
const initialVerifyState: VerifyResetState = null;
const initialUpdatePasswordState: UpdatePasswordState = null;

type View = "login" | "forgotRequest" | "forgotVerify" | "reset";

const cardStyle: React.CSSProperties = {
  width: "100%",
  maxWidth: "360px",
  backgroundColor: "white",
  borderRadius: "16px",
  padding: "32px",
  boxShadow: "0 4px 20px rgba(0,0,0,0.08)",
};

const labelStyle: React.CSSProperties = {
  display: "block",
  marginBottom: "6px",
  fontSize: "14px",
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "10px 12px",
  fontSize: "16px",
  borderRadius: "8px",
  border: "1px solid #ccc",
  boxSizing: "border-box",
};

const errorBoxStyle: React.CSSProperties = {
  padding: "12px",
  backgroundColor: "#fff0f0",
  borderRadius: "8px",
  color: "#c00",
  fontSize: "14px",
};

const successBoxStyle: React.CSSProperties = {
  ...errorBoxStyle,
  backgroundColor: "#f0fff4",
  color: "#15803d",
};

const linkButtonStyle: React.CSSProperties = {
  background: "none",
  border: "none",
  color: "#2563eb",
  fontSize: "14px",
  cursor: "pointer",
  padding: 0,
  textAlign: "center",
};

export default function LoginPage() {
  const [state, formAction, pending] = useActionState(
    login,
    initialLoginState
  );
  const [requestState, requestFormAction, requestPending] = useActionState(
    requestPasswordReset,
    initialRequestState
  );
  const [verifyState, verifyFormAction, verifyPending] = useActionState(
    verifyResetCode,
    initialVerifyState
  );
  const [resetState, resetFormAction, resetPending] = useActionState(
    updatePassword,
    initialUpdatePasswordState
  );

  const [view, setView] = useState<View>("login");
  const [resetEmail, setResetEmail] = useState("");

  // 送信結果に応じた画面切り替えは、useEffectではなく描画中に行う
  // （条件付きなので、切り替え後は条件が偽になり再実行されない）
  if (requestState?.success && view === "forgotRequest") {
    setResetEmail(requestState.email ?? "");
    setView("forgotVerify");
  }

  if (verifyState?.success && view === "forgotVerify") {
    setView("reset");
  }

  const effectiveView = resetState?.success ? "resetSuccess" : view;

  return (
    <main
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#f2efe9",
        padding: "20px",
        fontFamily: "var(--font-app-sans)",
      }}
    >
      <div style={cardStyle}>
        <h1 style={{ marginTop: 0, fontSize: "24px", textAlign: "center" }}>
          Tom&apos;s Smile Gym
        </h1>

        {effectiveView === "login" && (
          <>
            <p
              style={{
                color: "#666",
                textAlign: "center",
                marginBottom: "24px",
              }}
            >
              ログイン
            </p>

            <form action={formAction} style={{ display: "grid", gap: "16px" }}>
              <div>
                <label htmlFor="loginId" style={labelStyle}>
                  会員番号またはメールアドレス
                </label>
                <input
                  id="loginId"
                  name="loginId"
                  type="text"
                  required
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  style={inputStyle}
                />
                <p style={{ margin: "6px 0 0", fontSize: "12px", color: "#666" }}>
                  会員の方は会員番号を入力してください
                </p>
              </div>

              <div>
                <label htmlFor="password" style={labelStyle}>
                  パスワード
                </label>
                <input
                  id="password"
                  name="password"
                  type="password"
                  required
                  autoComplete="current-password"
                  style={inputStyle}
                />
              </div>

              {state?.error && <div style={errorBoxStyle}>{state.error}</div>}

              <button
                type="submit"
                disabled={pending}
                style={{
                  padding: "12px",
                  fontSize: "16px",
                  borderRadius: "8px",
                  border: "none",
                  backgroundColor: pending ? "#99b3d9" : "#2563eb",
                  color: "white",
                  cursor: pending ? "default" : "pointer",
                }}
              >
                {pending ? "ログイン中…" : "ログイン"}
              </button>

              <button
                type="button"
                onClick={() => setView("forgotRequest")}
                style={linkButtonStyle}
              >
                パスワードをお忘れですか？
              </button>
            </form>
          </>
        )}

        {effectiveView === "forgotRequest" && (
          <>
            <p
              style={{
                color: "#666",
                textAlign: "center",
                marginBottom: "24px",
              }}
            >
              登録済みのメールアドレスに確認コードをお送りします
            </p>
            <p
              style={{
                color: "#666",
                fontSize: "13px",
                textAlign: "center",
                marginTop: "-12px",
                marginBottom: "20px",
              }}
            >
              会員の方は、トレーナーにパスワードの再設定をご依頼ください
            </p>

            <form
              action={requestFormAction}
              style={{ display: "grid", gap: "16px" }}
            >
              <div>
                <label htmlFor="forgot-email" style={labelStyle}>
                  メールアドレス
                </label>
                <input
                  id="forgot-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  style={inputStyle}
                />
              </div>

              {requestState?.error && (
                <div style={errorBoxStyle}>{requestState.error}</div>
              )}

              <button
                type="submit"
                disabled={requestPending}
                style={{
                  padding: "12px",
                  fontSize: "16px",
                  borderRadius: "8px",
                  border: "none",
                  backgroundColor: requestPending ? "#99b3d9" : "#2563eb",
                  color: "white",
                  cursor: requestPending ? "default" : "pointer",
                }}
              >
                {requestPending ? "送信中…" : "確認コードを送信"}
              </button>

              <button
                type="button"
                onClick={() => setView("login")}
                style={linkButtonStyle}
              >
                ログイン画面に戻る
              </button>
            </form>
          </>
        )}

        {effectiveView === "forgotVerify" && (
          <>
            <p
              style={{
                color: "#666",
                textAlign: "center",
                marginBottom: "24px",
              }}
            >
              メールに届いた6桁の確認コードを入力してください
            </p>

            <form
              action={verifyFormAction}
              style={{ display: "grid", gap: "16px" }}
            >
              <input type="hidden" name="email" value={resetEmail} />
              {/* 「コードを再送する」から送った場合の目印。ReactではformActionを持つボタンに
                  name/valueを付けられないため、フォーム側の隠し項目で渡す
                  （確認コードの照合処理はこの項目を使わない） */}
              <input type="hidden" name="resend" value="1" />

              <div>
                <label htmlFor="reset-email-display" style={labelStyle}>
                  メールアドレス
                </label>
                <input
                  id="reset-email-display"
                  type="email"
                  value={resetEmail}
                  onChange={(event) => setResetEmail(event.target.value)}
                  required
                  autoComplete="email"
                  style={inputStyle}
                />
              </div>

              <div>
                <label htmlFor="code" style={labelStyle}>
                  確認コード（6桁）
                </label>
                <input
                  id="code"
                  name="code"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  required
                  autoComplete="one-time-code"
                  style={inputStyle}
                />
              </div>

              {requestState?.resent && (
                <div style={successBoxStyle}>確認コードを再送しました</div>
              )}

              {verifyState?.error && (
                <div style={errorBoxStyle}>{verifyState.error}</div>
              )}

              <button
                type="submit"
                disabled={verifyPending}
                style={{
                  padding: "12px",
                  fontSize: "16px",
                  borderRadius: "8px",
                  border: "none",
                  backgroundColor: verifyPending ? "#99b3d9" : "#2563eb",
                  color: "white",
                  cursor: verifyPending ? "default" : "pointer",
                }}
              >
                {verifyPending ? "確認中…" : "確認する"}
              </button>

              {/* 再送は送信画面に戻さず、この画面のメールアドレスで
                  requestPasswordReset（resetPasswordForEmail）をもう一度呼ぶ。
                  確認コード欄が未入力でも送れるよう formNoValidate を付けている */}
              <button
                type="submit"
                formAction={requestFormAction}
                formNoValidate
                disabled={requestPending}
                style={linkButtonStyle}
              >
                {requestPending ? "再送中…" : "コードを再送する"}
              </button>
            </form>
          </>
        )}

        {effectiveView === "reset" && (
          <>
            <p
              style={{
                color: "#666",
                textAlign: "center",
                marginBottom: "24px",
              }}
            >
              新しいパスワードを設定してください
            </p>

            <form
              action={resetFormAction}
              style={{ display: "grid", gap: "16px" }}
            >
              <div>
                <label htmlFor="new-password" style={labelStyle}>
                  新しいパスワード
                </label>
                <input
                  id="new-password"
                  name="password"
                  type="password"
                  required
                  autoComplete="new-password"
                  style={inputStyle}
                />
              </div>

              <div>
                <label htmlFor="new-password-confirm" style={labelStyle}>
                  新しいパスワード（確認）
                </label>
                <input
                  id="new-password-confirm"
                  name="passwordConfirm"
                  type="password"
                  required
                  autoComplete="new-password"
                  style={inputStyle}
                />
              </div>

              {resetState?.error && (
                <div style={errorBoxStyle}>{resetState.error}</div>
              )}

              <button
                type="submit"
                disabled={resetPending}
                style={{
                  padding: "12px",
                  fontSize: "16px",
                  borderRadius: "8px",
                  border: "none",
                  backgroundColor: resetPending ? "#99b3d9" : "#2563eb",
                  color: "white",
                  cursor: resetPending ? "default" : "pointer",
                }}
              >
                {resetPending ? "変更中…" : "パスワードを変更"}
              </button>
            </form>
          </>
        )}

        {effectiveView === "resetSuccess" && (
          <>
            <p
              style={{
                color: "#333",
                textAlign: "center",
                marginBottom: "24px",
              }}
            >
              パスワードを変更しました
            </p>

            <a
              href="/login"
              style={{
                display: "block",
                textAlign: "center",
                padding: "12px",
                fontSize: "16px",
                borderRadius: "8px",
                backgroundColor: "#2563eb",
                color: "white",
                textDecoration: "none",
              }}
            >
              ログイン画面へ
            </a>
          </>
        )}
      </div>
    </main>
  );
}
