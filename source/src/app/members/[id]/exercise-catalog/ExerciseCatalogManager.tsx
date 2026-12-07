"use client";

import { useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  BODY_PARTS,
  CatalogExercise,
  addCatalogExerciseAtPosition,
  getCatalogExercisesForBodyPart,
  hideCatalogExercise,
  swapCatalogExerciseOrder,
} from "@/lib/trainingSessionHistory";
import { isWarmupActivity } from "@/lib/warmup";

const supabase = createSupabaseBrowserClient();

// 【調査用】console.error(err)のままだとNext.jsのIssuesパネルでオブジェクトの
// 中身が「{}」としか表示されない事象があるため、object引数を使わず
// 各値をString()で明示的に文字列化してから1本のテキストとしてログに出す。
function describeError(err: unknown): string {
  const e = err as {
    message?: unknown;
    details?: unknown;
    hint?: unknown;
    code?: unknown;
    status?: unknown;
    statusText?: unknown;
    name?: unknown;
    constructor?: { name?: unknown };
  };
  return [
    `errorType=${typeof err}`,
    `isErrorInstance=${String(err instanceof Error)}`,
    `name=${String(e?.name)}`,
    `constructorName=${String(e?.constructor?.name)}`,
    `message=${String(e?.message)}`,
    `details=${String(e?.details)}`,
    `hint=${String(e?.hint)}`,
    `code=${String(e?.code)}`,
    `status=${String(e?.status)}`,
    `statusText=${String(e?.statusText)}`,
  ].join(" / ");
}

// ジム共通の種目一覧（全会員で共通）の管理。どの会員の画面から開いても同じ一覧を編集する
export default function ExerciseCatalogManager() {
  const [bodyPart, setBodyPart] = useState("");
  const [exercises, setExercises] = useState<CatalogExercise[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  const [newExerciseName, setNewExerciseName] = useState("");
  const [insertAfterId, setInsertAfterId] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function reload(part: string) {
    setLoading(true);
    setMessage("");
    try {
      const list = await getCatalogExercisesForBodyPart(supabase, part);
      setExercises(list);
    } catch (err) {
      // 英語のエラー内容は画面に出さずconsoleにだけ残す
      console.error("ExerciseCatalogManager.reload: " + describeError(err));
      setMessage("種目一覧を読み込めませんでした。時間をおいて再度お試しください。");
      setExercises([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!bodyPart) {
      return;
    }

    let cancelled = false;

    getCatalogExercisesForBodyPart(supabase, bodyPart)
      .then((list) => {
        if (!cancelled) {
          setExercises(list);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          console.error(
            "ExerciseCatalogManager.useEffect: " + describeError(err)
          );
          setMessage(
            "種目一覧を読み込めませんでした。時間をおいて再度お試しください。"
          );
          setExercises([]);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [bodyPart]);

  async function handleAddExercise(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!bodyPart) {
      setMessage("先に部位を選んでください。");
      return;
    }

    if (!newExerciseName.trim()) {
      setMessage("種目名を入力してください。");
      return;
    }

    setSaving(true);
    setMessage("");

    try {
      await addCatalogExerciseAtPosition(
        supabase,
        bodyPart,
        newExerciseName.trim(),
        insertAfterId === "" ? null : insertAfterId
      );

      setNewExerciseName("");
      setInsertAfterId("");
      await reload(bodyPart);
    } catch (err) {
      console.error(err);
      setMessage("追加できませんでした。時間をおいて再度お試しください。");
    } finally {
      setSaving(false);
    }
  }

  async function handleMove(index: number, direction: "up" | "down") {
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= exercises.length) {
      return;
    }

    setMessage("");

    try {
      await swapCatalogExerciseOrder(
        supabase,
        exercises[index],
        exercises[targetIndex]
      );
      await reload(bodyPart);
    } catch (err) {
      console.error(err);
      setMessage("順番を変更できませんでした。時間をおいて再度お試しください。");
    }
  }

  async function handleDelete(exercise: CatalogExercise) {
    const confirmed = window.confirm(
      `「${exercise.exercise_name}」を種目一覧から削除しますか？\n過去のトレーニング記録には影響しません。`
    );
    if (!confirmed) return;

    setDeletingId(exercise.id);
    setMessage("");

    try {
      await hideCatalogExercise(supabase, exercise.id);
      await reload(bodyPart);
    } catch (err) {
      console.error(err);
      setMessage("削除できませんでした。時間をおいて再度お試しください。");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div style={{ marginTop: "24px" }}>
      <div style={{ fontSize: "14px", color: "#555", marginBottom: "6px" }}>
        部位を選択
      </div>

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "8px",
          marginBottom: "20px",
        }}
      >
        {/* 「ウォームアップ」は5種目が決まっている専用の入力のため、種目一覧では管理しない（124章） */}
        {BODY_PARTS.filter((part) => !isWarmupActivity(part)).map((part) => {
          const selected = part === bodyPart;

          return (
            <button
              key={part}
              type="button"
              onClick={() => setBodyPart(selected ? "" : part)}
              style={{
                padding: "12px 18px",
                fontSize: "16px",
                minHeight: "44px",
                borderRadius: "10px",
                border: selected ? "2px solid #2563eb" : "1px solid #ddd",
                backgroundColor: selected ? "#eaf1ff" : "white",
                color: selected ? "#2563eb" : "black",
                fontWeight: selected ? "bold" : "normal",
                cursor: "pointer",
              }}
            >
              {part}
            </button>
          );
        })}
      </div>

      {message && (
        <div style={{ color: "#b00020", marginBottom: "16px" }}>
          {message}
        </div>
      )}

      {bodyPart && (
        <>
          <h2 style={{ fontSize: "18px" }}>{bodyPart}の種目一覧</h2>

          {loading && <p>読み込み中...</p>}

          {!loading && exercises.length === 0 && (
            <p style={{ color: "#666" }}>まだ種目が登録されていません。</p>
          )}

          {!loading && exercises.length > 0 && (
            <div style={{ display: "grid", gap: "8px", marginTop: "12px" }}>
              {exercises.map((exercise, index) => (
                <div
                  key={exercise.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    border: "1px solid #ddd",
                    borderRadius: "10px",
                    padding: "10px 14px",
                  }}
                >
                  <span>{exercise.exercise_name}</span>

                  <div style={{ display: "flex", gap: "6px" }}>
                    <button
                      type="button"
                      onClick={() => handleMove(index, "up")}
                      disabled={index === 0}
                      style={{
                        padding: "8px 12px",
                        borderRadius: "8px",
                        border: "1px solid #ddd",
                        background: "white",
                        cursor: index === 0 ? "default" : "pointer",
                        opacity: index === 0 ? 0.4 : 1,
                      }}
                    >
                      ▲
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMove(index, "down")}
                      disabled={index === exercises.length - 1}
                      style={{
                        padding: "8px 12px",
                        borderRadius: "8px",
                        border: "1px solid #ddd",
                        background: "white",
                        cursor:
                          index === exercises.length - 1
                            ? "default"
                            : "pointer",
                        opacity: index === exercises.length - 1 ? 0.4 : 1,
                      }}
                    >
                      ▼
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(exercise)}
                      disabled={deletingId === exercise.id}
                      style={{
                        padding: "8px 12px",
                        borderRadius: "8px",
                        border: "1px solid #e0a0a0",
                        color: "#b00020",
                        background: "white",
                        cursor:
                          deletingId === exercise.id ? "default" : "pointer",
                      }}
                    >
                      {deletingId === exercise.id ? "削除中..." : "削除"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <form
            onSubmit={handleAddExercise}
            style={{
              marginTop: "24px",
              display: "grid",
              gap: "12px",
              borderTop: "1px solid #eee",
              paddingTop: "20px",
            }}
          >
            <h3 style={{ fontSize: "16px", margin: 0 }}>新しい種目を追加</h3>

            <label>
              種目名
              <input
                type="text"
                value={newExerciseName}
                onChange={(e) => setNewExerciseName(e.target.value)}
                placeholder="例：ケーブルフライ"
                style={{
                  display: "block",
                  width: "100%",
                  marginTop: "6px",
                  padding: "10px",
                  fontSize: "16px",
                  boxSizing: "border-box",
                }}
              />
            </label>

            <label>
              挿入位置
              <select
                value={insertAfterId}
                onChange={(e) => setInsertAfterId(e.target.value)}
                style={{
                  display: "block",
                  width: "100%",
                  marginTop: "6px",
                  padding: "10px",
                  fontSize: "16px",
                }}
              >
                <option value="">先頭に追加</option>
                {exercises.map((exercise) => (
                  <option key={exercise.id} value={exercise.id}>
                    {exercise.exercise_name} の後
                  </option>
                ))}
              </select>
            </label>

            <button
              type="submit"
              disabled={saving}
              style={{
                padding: "12px",
                fontSize: "16px",
                borderRadius: "10px",
                border: "1px solid #ddd",
                cursor: saving ? "default" : "pointer",
              }}
            >
              {saving ? "追加中..." : "この位置に追加"}
            </button>
          </form>
        </>
      )}
    </div>
  );
}
