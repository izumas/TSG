"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import BackToMemberListLink from "@/components/BackToMemberListLink";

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

export default function EditTrainingForm({
  memberId,
  record,
}: {
  memberId: string;
  record: TrainingRecord;
}) {
  const router = useRouter();

  const [trainingDate, setTrainingDate] = useState(record.training_date);
  const [exerciseName, setExerciseName] = useState(record.exercise_name);
  const [weight, setWeight] = useState(
    record.weight !== null ? String(record.weight) : ""
  );
  const [reps, setReps] = useState(String(record.reps));
  const [sets, setSets] = useState(String(record.sets));
  const [notes, setNotes] = useState(record.notes ?? "");

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!trainingDate || !exerciseName || !reps || !sets) {
      setMessage("日付・種目名・回数・セット数を入力してください。");
      return;
    }

    if (weight !== "" && Number.isNaN(Number(weight))) {
      setMessage("重量は数値で入力してください。");
      return;
    }
    if (Number.isNaN(Number(reps))) {
      setMessage("回数は数値で入力してください。");
      return;
    }
    if (Number.isNaN(Number(sets))) {
      setMessage("セット数は数値で入力してください。");
      return;
    }

    setSaving(true);
    setMessage("");

    try {
      const { error } = await supabase
        .from("training_records")
        .update({
          training_date: trainingDate,
          exercise_name: exerciseName,
          weight: weight ? Number(weight) : null,
          reps: Number(reps),
          sets: Number(sets),
          notes: notes || null,
        })
        .eq("id", record.id);

      if (error) {
        console.error(error);
        setMessage("保存できませんでした。時間をおいて再度お試しください。");
        return;
      }

      router.push(`/members/${memberId}/training`);
      router.refresh();
    } catch (err) {
      console.error(err);
      setMessage("保存できませんでした：予期しないエラーが発生しました。");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main
      style={{
        minHeight: "100vh",
        padding: "40px 20px",
        backgroundColor: "#f2efe9",
        fontFamily: "var(--font-app-sans)",
      }}
    >
      <div
        style={{
          maxWidth: "800px",
          margin: "0 auto",
          backgroundColor: "white",
          padding: "32px",
          borderRadius: "16px",
          boxShadow: "0 4px 20px rgba(0,0,0,0.08)",
        }}
      >
        <a
          href={`/members/${memberId}/training`}
          style={{ textDecoration: "none" }}
        >
          ← トレーニング記録へ戻る
        </a>
        {/* この画面はトレーナー専用（edit/page.tsxでリダイレクト済み） */}
        <BackToMemberListLink />

        <h1 style={{ marginTop: "24px" }}>トレーニング記録の編集</h1>

        <form
          onSubmit={handleSubmit}
          style={{
            display: "grid",
            gap: "16px",
            marginTop: "24px",
          }}
        >
          <label>
            日付
            <input
              type="date"
              value={trainingDate}
              onChange={(e) => setTrainingDate(e.target.value)}
              style={{
                display: "block",
                width: "100%",
                marginTop: "6px",
                padding: "10px",
                fontSize: "16px",
              }}
            />
          </label>

          <label>
            種目名
            <input
              type="text"
              value={exerciseName}
              onChange={(e) => setExerciseName(e.target.value)}
              placeholder="例：ベンチプレス"
              style={{
                display: "block",
                width: "100%",
                marginTop: "6px",
                padding: "10px",
                fontSize: "16px",
              }}
            />
          </label>

          <label>
            重量（kg）
            <input
              type="number"
              step="0.1"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              placeholder="例：40"
              style={{
                display: "block",
                width: "100%",
                marginTop: "6px",
                padding: "10px",
                fontSize: "16px",
              }}
            />
          </label>

          <label>
            回数
            <input
              type="number"
              value={reps}
              onChange={(e) => setReps(e.target.value)}
              placeholder="例：10"
              style={{
                display: "block",
                width: "100%",
                marginTop: "6px",
                padding: "10px",
                fontSize: "16px",
              }}
            />
          </label>

          <label>
            セット数
            <input
              type="number"
              value={sets}
              onChange={(e) => setSets(e.target.value)}
              placeholder="例：3"
              style={{
                display: "block",
                width: "100%",
                marginTop: "6px",
                padding: "10px",
                fontSize: "16px",
              }}
            />
          </label>

          <label>
            メモ
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="必要があれば入力してください"
              rows={4}
              style={{
                display: "block",
                width: "100%",
                marginTop: "6px",
                padding: "10px",
                fontSize: "16px",
              }}
            />
          </label>

          {message && <div style={{ color: "#b00020" }}>{message}</div>}

          <button
            type="submit"
            disabled={saving}
            style={{
              marginTop: "10px",
              padding: "14px",
              fontSize: "17px",
              borderRadius: "10px",
              border: "1px solid #ddd",
              cursor: saving ? "default" : "pointer",
            }}
          >
            {saving ? "保存中..." : "保存"}
          </button>
        </form>
      </div>
    </main>
  );
}
