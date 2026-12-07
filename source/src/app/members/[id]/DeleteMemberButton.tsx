"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { deleteMemberAction } from "./delete-actions";

// トレーナー用：会員と関連記録の完全削除（PROJECT_STATUS.md 59章）
// - 確認画面で「削除する」を押したときだけ、サーバー側の処理（delete-actions.ts）を呼ぶ
// - 「キャンセル」・画面の外・Escキーでは何もせずに閉じる
// - トレーナーかどうかの確認はサーバー側で毎回行う（このボタンを隠すだけに頼らない）
// - 通常の退会（記録を残す）とは別の機能。退会は編集画面の「状態＝退会」で行う
export default function DeleteMemberButton({
  memberId,
  memberName,
}: {
  memberId: string;
  memberName: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState("");
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    // 誤操作を防ぐため、最初に選ばれているボタンは「キャンセル」にする
    cancelRef.current?.focus();
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !deleting) setOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, deleting]);

  function openDialog() {
    setMessage("");
    setOpen(true);
  }

  function cancel() {
    if (deleting) return;
    setOpen(false);
  }

  async function confirmDelete() {
    setDeleting(true);
    setMessage("");
    try {
      const result = await deleteMemberAction(memberId);
      if (!result.ok) {
        setMessage(result.error ?? "削除できませんでした。時間をおいて再度お試しください。");
        return;
      }
      setOpen(false);
      router.push("/");
      router.refresh();
    } catch (err) {
      // 英語のエラー内容は画面に出さずconsoleにだけ残す
      console.error(err);
      setMessage("削除できませんでした。時間をおいて再度お試しください。");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={openDialog}
        className="flex h-10 items-center justify-center rounded-xl px-4 text-sm font-bold"
        style={{
          border: "1px solid #fca5a5",
          backgroundColor: "#ffffff",
          color: "#b91c1c",
        }}
      >
        🗑 会員を削除
      </button>

      {message && !open && (
        <div className="mt-2 text-sm font-medium" style={{ color: "#b91c1c" }}>
          {message}
        </div>
      )}

      {open && (
        <div
          onClick={cancel}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 50,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            backgroundColor: "rgba(0, 0, 0, 0.45)",
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-member-title"
            onClick={(e) => e.stopPropagation()}
            className="p-5 shadow-xl sm:p-6"
            style={{
              width: "100%",
              maxWidth: "448px",
              borderRadius: "16px",
              backgroundColor: "#ffffff",
            }}
          >
            <div
              id="delete-member-title"
              className="text-lg font-extrabold sm:text-xl"
              style={{ overflowWrap: "anywhere", color: "#111827" }}
            >
              {memberName}
            </div>
            <p
              className="mt-3 text-sm font-medium sm:text-base"
              style={{ color: "#1f2937" }}
            >
              この会員と関連記録を完全に削除します。よろしいですか？
            </p>

            {message && (
              <p
                className="mt-3 text-sm font-medium sm:text-base"
                style={{ color: "#b91c1c" }}
              >
                {message}
              </p>
            )}

            {/* 2つのボタンの色・大きさ・並びはインラインスタイルの色の番号で指定する
                （Tailwind の赤は新しい色の書き方 oklch で、古い iPad の Safari では背景が透明になり、
                白い文字の「削除する」が見えなくなるため） */}
            <div
              style={{
                marginTop: "20px",
                display: "grid",
                gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                gap: "12px",
              }}
            >
              <button
                ref={cancelRef}
                type="button"
                onClick={cancel}
                disabled={deleting}
                style={{
                  height: "48px",
                  borderRadius: "12px",
                  border: "1px solid #9ca3af",
                  backgroundColor: "#ffffff",
                  color: "#1f2937",
                  fontSize: "16px",
                  fontWeight: "bold",
                  cursor: deleting ? "default" : "pointer",
                  opacity: deleting ? 0.6 : 1,
                }}
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={deleting}
                style={{
                  height: "48px",
                  borderRadius: "12px",
                  border: "1px solid #b91c1c",
                  backgroundColor: "#dc2626",
                  color: "#ffffff",
                  fontSize: "16px",
                  fontWeight: "bold",
                  cursor: deleting ? "default" : "pointer",
                  opacity: deleting ? 0.6 : 1,
                }}
              >
                {deleting ? "削除中..." : "削除する"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
