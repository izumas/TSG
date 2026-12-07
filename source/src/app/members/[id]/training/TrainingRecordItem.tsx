"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const supabase = createSupabaseBrowserClient();

type TrainingRecord = {
  id: string;
  training_date: string;
  exercise_name: string;
  weight: number | null;
  reps: number;
  sets: number;
  notes: string | null;
};

export default function TrainingRecordItem({
  record,
  memberId,
  canManage,
}: {
  record: TrainingRecord;
  memberId: string;
  canManage: boolean;
}) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState("");

  async function handleDelete() {
    const confirmed = window.confirm(
      "この記録を削除しますか？この操作は元に戻せません。"
    );
    if (!confirmed) return;

    setDeleting(true);
    setMessage("");

    try {
      const { error } = await supabase
        .from("training_records")
        .delete()
        .eq("id", record.id);

      if (error) {
        console.error(error);
        setMessage("削除できませんでした。時間をおいて再度お試しください。");
        return;
      }

      router.refresh();
    } catch (err) {
      console.error(err);
      setMessage("削除できませんでした：予期しないエラーが発生しました。");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div
      style={{
        border: "1px solid #ddd",
        borderRadius: "10px",
        padding: "16px",
        marginBottom: "12px",
      }}
    >
      <div>
        <strong>{record.training_date}</strong>
      </div>
      <div style={{ marginTop: "8px" }}>種目：{record.exercise_name}</div>
      <div>重量：{record.weight ?? "-"} kg</div>
      <div>回数：{record.reps} 回</div>
      <div>セット数：{record.sets} セット</div>

      {record.notes && <div style={{ marginTop: "8px" }}>メモ：{record.notes}</div>}

      {canManage && (
        <div style={{ marginTop: "12px", display: "flex", gap: "8px" }}>
          <a
            href={`/members/${memberId}/training/${record.id}/edit`}
            style={{
              padding: "8px 16px",
              fontSize: "14px",
              borderRadius: "8px",
              border: "1px solid #ddd",
              color: "black",
              textDecoration: "none",
            }}
          >
            編集
          </a>

          <button
            type="button"
            onClick={handleDelete}
            disabled={deleting}
            style={{
              padding: "8px 16px",
              fontSize: "14px",
              borderRadius: "8px",
              border: "1px solid #e0a0a0",
              color: "#b00020",
              background: "white",
              cursor: deleting ? "default" : "pointer",
            }}
          >
            {deleting ? "削除中..." : "削除"}
          </button>
        </div>
      )}

      {message && (
        <div style={{ color: "#b00020", marginTop: "8px" }}>{message}</div>
      )}
    </div>
  );
}
