"use client";

import { useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const supabase = createSupabaseBrowserClient();

// トレーニング記録（セッション）1件ごとのスタッフ専用メモ。
// 親（TrainingDateGroup）がトレーナーの場合だけ描画し、データも
// トレーナーの場合だけpage.tsxで取得する。training_session_staff_notesは
// RLSでもトレーナー専用のため、会員からは取得自体ができない。
export default function TrainingSessionStaffNote({
  sessionId,
  initialNotes,
  loadFailed,
  label,
}: {
  sessionId: string;
  initialNotes: string | null;
  // 既存メモの読み込みに失敗した場合は、空欄で上書き保存してしまわないよう編集させない
  loadFailed: boolean;
  label: string;
}) {
  const [notes, setNotes] = useState(initialNotes ?? "");
  const [savedNotes, setSavedNotes] = useState(initialNotes ?? "");
  const [saving, setSaving] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  async function handleSave() {
    setSaving(true);
    setSuccessMessage("");
    setErrorMessage("");

    try {
      // member_staff_notesと同じく、無ければINSERT・あればUPDATE（session_idで1件に限定）。
      // 空欄にした場合も行は残し、notesをnullにする
      const { error } = await supabase
        .from("training_session_staff_notes")
        .upsert(
          {
            session_id: sessionId,
            notes: notes || null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "session_id" }
        );

      if (error) {
        throw error;
      }

      setSavedNotes(notes);
      setSuccessMessage("スタッフ専用メモを保存しました。");
    } catch (err) {
      // 英語のエラー内容は画面に出さずconsoleにだけ残す
      console.error(err);
      setErrorMessage(
        "スタッフ専用メモを保存できませんでした。時間をおいて再度お試しください。"
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-3 rounded-xl border border-red-100 bg-red-50/40 p-3">
      <div className="text-sm font-bold text-gray-700">{label}</div>
      <p className="mt-1 text-xs text-red-700 sm:text-sm">
        ※この内容は会員本人には表示されません（スタッフ専用）。
      </p>

      {loadFailed ? (
        <p className="mt-2 text-sm text-red-700">
          スタッフ専用メモを読み込めませんでした。時間をおいて再度お試しください。
        </p>
      ) : (
        <>
          <textarea
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              setSuccessMessage("");
            }}
            rows={2}
            className="mt-2 block w-full rounded-lg border border-gray-300 bg-white text-base"
            // 高さは約1.5〜2行分（以前の3行の半分程度）。長文は入力欄の中でスクロールして読み書きする。
            // iPadで古いCSSが残っても効くよう、高さ・余白はインラインで指定する
            style={{
              height: "56px",
              padding: "6px 8px",
              lineHeight: 1.5,
              overflowY: "auto",
              resize: "none",
              boxSizing: "border-box",
            }}
          />

          <div className="mt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || notes === savedNotes}
              className="flex h-10 items-center justify-center rounded-xl border border-[#2563eb] bg-white px-4 text-sm font-bold text-[#2563eb] transition-colors hover:bg-[#eaf1ff] disabled:cursor-default disabled:opacity-60"
            >
              {saving ? "保存中..." : "スタッフ専用メモを保存"}
            </button>

            {successMessage && (
              <span className="text-sm font-medium text-green-700">
                {successMessage}
              </span>
            )}
          </div>

          {errorMessage && (
            <div className="mt-2 text-sm font-medium text-red-700">
              {errorMessage}
            </div>
          )}
        </>
      )}
    </div>
  );
}
