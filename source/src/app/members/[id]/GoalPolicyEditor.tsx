"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const supabase = createSupabaseBrowserClient();

// 会員詳細「目的・目標・方針」タブの入力欄（トレーナー専用・PROJECT_STATUS.md 81章）。
// 保存先は会員情報の編集画面と同じ：目的・目標は members.goal、
// 現在の方針・スタッフ共有は member_staff_notes（トレーナー専用の表）。DBの構造・RLSは変えていない。
// 会員本人の閲覧時は、親（MemberProfileTabs）がこの部品自体を描画しない
const textareaClass =
  "mt-1.5 block w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-base text-gray-900 placeholder:text-gray-500 focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20";

export default function GoalPolicyEditor({
  memberId,
  initialGoal,
  initialStaffNotes,
}: {
  memberId: string;
  initialGoal: string | null;
  initialStaffNotes: string | null;
}) {
  const router = useRouter();
  const [goal, setGoal] = useState(initialGoal ?? "");
  const [staffNotes, setStaffNotes] = useState(initialStaffNotes ?? "");
  // 最後に保存した内容（変更があるかの判定に使う）
  const [saved, setSaved] = useState({
    goal: initialGoal ?? "",
    staffNotes: initialStaffNotes ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);

  const isDirty = goal !== saved.goal || staffNotes !== saved.staffNotes;

  async function handleSave() {
    setSaving(true);
    setMessage(null);
    try {
      if (goal !== saved.goal) {
        const { error } = await supabase
          .from("members")
          .update({ goal: goal || null })
          .eq("id", memberId);
        if (error) {
          throw error;
        }
      }
      if (staffNotes !== saved.staffNotes) {
        const { error } = await supabase.from("member_staff_notes").upsert(
          {
            member_id: memberId,
            notes: staffNotes || null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "member_id" }
        );
        if (error) {
          throw error;
        }
      }
      setSaved({ goal, staffNotes });
      setMessage({ text: "保存しました。", isError: false });
      // 他の画面（会員情報の編集など）で最新の内容を使うため、サーバーの表示も更新する
      router.refresh();
    } catch (err) {
      // 英語のエラー内容は画面に出さずconsoleにだけ残す
      console.error(err);
      setMessage({
        text: "保存できませんでした。時間をおいて再度お試しください。",
        isError: true,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <label>
        <span className="text-xs font-bold text-gray-500 sm:text-sm">
          目的・目標（会員本人にも表示されます）
        </span>
        <textarea
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          rows={4}
          placeholder="例：半年で体重を5kg減らす、腰痛を予防する"
          className={textareaClass}
        />
      </label>

      <div className="mt-4 border-t border-gray-100 pt-3">
        <label>
          <span className="text-xs font-bold text-gray-500 sm:text-sm">
            現在の方針・スタッフ共有
          </span>
          <span className="mt-1 block text-xs sm:text-sm" style={{ color: "#b91c1c" }}>
            ※この内容は会員本人には表示されません（スタッフ専用）。
          </span>
          <textarea
            value={staffNotes}
            onChange={(e) => setStaffNotes(e.target.value)}
            rows={6}
            placeholder="スタッフ間の申し送り、注意事項、今後のトレーニング方針など"
            className={textareaClass}
          />
        </label>
      </div>

      {message && (
        <div
          className="mt-3 text-sm font-medium"
          style={{ color: message.isError ? "#b91c1c" : "#15803d" }}
        >
          {message.text}
        </div>
      )}

      <button
        type="button"
        onClick={handleSave}
        disabled={saving || !isDirty}
        className="mt-3 flex h-12 w-full items-center justify-center rounded-xl text-base font-bold text-white disabled:cursor-default"
        // 古いiPadのSafariでも色が出るよう、色は番号で直接指定する（59章）
        style={{
          backgroundColor: saving || !isDirty ? "#93b4f5" : "#2563eb",
        }}
      >
        {saving ? "保存中..." : "保存"}
      </button>
    </div>
  );
}
