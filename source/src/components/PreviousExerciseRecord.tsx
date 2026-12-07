"use client";

import { useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  getPreviousExerciseRecord,
  PreviousExerciseRecord as PreviousExerciseRecordData,
  PreviousExerciseSet,
} from "@/lib/trainingSessionHistory";
import { formatPreviousWeight } from "@/lib/bodyweightConversion";

const supabase = createSupabaseBrowserClient();

export default function PreviousExerciseRecord({
  memberId,
  exerciseName,
  excludeSessionId,
  onCopy,
  compact = false,
  table = false,
}: {
  memberId: string;
  exerciseName: string;
  excludeSessionId?: string;
  onCopy?: (sets: PreviousExerciseSet[]) => void;
  // trueのとき、前回の記録を1〜2行にまとめ、「前回をコピー」ボタンも小さく表示する
  // （日付まとめ編集画面用。新規作成画面は従来の表示のまま）
  compact?: boolean;
  // trueのとき、前回の日付と各セットの重量・回数・備考を小さな表で表示する（新規作成画面・117章）
  table?: boolean;
}) {
  // どの種目名で取得した結果かも覚えておき、種目を切り替えた直後に前の種目の記録が出ないようにする
  const [loaded, setLoaded] = useState<{
    exerciseName: string;
    record: PreviousExerciseRecordData | null;
  } | null>(null);
  const isLoading = loaded?.exerciseName !== exerciseName;
  const record = loaded && !isLoading ? loaded.record : null;
  const [copiedForExerciseName, setCopiedForExerciseName] = useState<
    string | null
  >(null);

  useEffect(() => {
    let cancelled = false;

    if (!exerciseName.trim()) {
      return;
    }

    getPreviousExerciseRecord(
      supabase,
      memberId,
      exerciseName,
      excludeSessionId
    ).then((result) => {
      if (!cancelled) {
        setLoaded({ exerciseName, record: result });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [memberId, exerciseName, excludeSessionId]);

  if (!exerciseName.trim()) {
    return null;
  }

  // 種目を切り替えたら「コピーしました」表示は自動的に消える
  // （クリック時にどの種目名でコピーしたかを覚えておき、今の種目名と比較するだけ）
  const justCopied = copiedForExerciseName === exerciseName;

  function handleCopy() {
    if (!record || !onCopy) {
      return;
    }
    onCopy(record.sets);
    setCopiedForExerciseName(exerciseName);
  }

  const copyButton = (small: boolean) =>
    onCopy && (
      <button
        type="button"
        onClick={handleCopy}
        style={{
          marginLeft: small ? "auto" : undefined,
          height: small ? "34px" : "40px",
          padding: "0 12px",
          fontSize: small ? "13px" : "14px",
          borderRadius: "8px",
          border: justCopied ? "2px solid #16a34a" : "2px solid #d9a441",
          color: justCopied ? "white" : "#8a6d1a",
          background: justCopied ? "#16a34a" : "white",
          fontWeight: "bold",
          cursor: "pointer",
          whiteSpace: "nowrap",
        }}
      >
        {justCopied ? "✓ コピーしました" : "前回をコピー"}
      </button>
    );

  if (table) {
    const cellStyle = {
      padding: "3px 10px 3px 0",
      whiteSpace: "nowrap" as const,
      verticalAlign: "top" as const,
    };
    return (
      <div
        style={{
          marginTop: "6px",
          marginBottom: "4px",
          padding: "6px 10px",
          backgroundColor: "#fff8e6",
          border: "1px solid #f0d999",
          borderRadius: "8px",
          fontSize: "14px",
          color: "#5c4a12",
        }}
      >
        {isLoading ? (
          <span style={{ color: "#666" }}>前回の記録を読み込み中…</span>
        ) : !record ? (
          <span style={{ color: "#666" }}>過去の記録はありません</span>
        ) : (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <span style={{ fontWeight: "bold" }}>前回 {record.trainingDate}</span>
              {copyButton(true)}
            </div>
            <table style={{ marginTop: "4px", borderCollapse: "collapse", width: "100%" }}>
              <thead>
                <tr style={{ color: "#8a6d1a", fontSize: "12px", textAlign: "left" }}>
                  <th style={{ ...cellStyle, fontWeight: "normal" }}>セット</th>
                  <th style={{ ...cellStyle, fontWeight: "normal" }}>重量</th>
                  <th style={{ ...cellStyle, fontWeight: "normal" }}>回数</th>
                  <th style={{ ...cellStyle, fontWeight: "normal", width: "100%" }}>備考</th>
                </tr>
              </thead>
              <tbody>
                {record.sets.map((set) => (
                  <tr key={set.setNumber} style={{ borderTop: "1px solid #f0d999" }}>
                    <td style={cellStyle}>{set.setNumber}</td>
                    <td style={{ ...cellStyle, fontWeight: "bold" }}>
                      {formatPreviousWeight(set)}
                      {/* アシストチンニングは、保存されたスタック重量も小さく添える */}
                      {set.stackWeight !== null && (
                        <span style={{ marginLeft: "4px", fontSize: "12px", fontWeight: "normal" }}>
                          （スタック{set.stackWeight}kg）
                        </span>
                      )}
                    </td>
                    <td style={{ ...cellStyle, fontWeight: "bold" }}>{set.reps}回</td>
                    <td style={{ ...cellStyle, whiteSpace: "normal", overflowWrap: "anywhere" }}>
                      {set.memo ?? ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    );
  }

  if (compact) {
    return (
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          columnGap: "10px",
          rowGap: "4px",
          marginTop: "6px",
          marginBottom: "4px",
          padding: "6px 10px",
          backgroundColor: "#fff8e6",
          border: "1px solid #f0d999",
          borderRadius: "8px",
          fontSize: "13px",
          color: "#8a6d1a",
        }}
      >
        {!record ? (
          <span style={{ color: "#666" }}>前回記録なし</span>
        ) : (
          <>
            <span style={{ color: "#666" }}>前回（{record.trainingDate}）</span>
            <span style={{ fontWeight: "bold" }}>
              {record.sets
                .map((set) => `${formatPreviousWeight(set)}×${set.reps}`)
                .join("　")}
            </span>
            {onCopy && (
              <button
                type="button"
                onClick={handleCopy}
                style={{
                  marginLeft: "auto",
                  height: "34px",
                  padding: "0 12px",
                  fontSize: "13px",
                  borderRadius: "8px",
                  border: justCopied
                    ? "2px solid #16a34a"
                    : "2px solid #d9a441",
                  color: justCopied ? "white" : "#8a6d1a",
                  background: justCopied ? "#16a34a" : "white",
                  fontWeight: "bold",
                  cursor: "pointer",
                }}
              >
                {justCopied ? "✓ コピーしました" : "前回をコピー"}
              </button>
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <div
      style={{
        marginTop: "12px",
        marginBottom: "12px",
        padding: "12px 14px",
        backgroundColor: "#fff8e6",
        border: "1px solid #f0d999",
        borderRadius: "10px",
      }}
    >
      {!record ? (
        <div style={{ color: "#666", fontSize: "15px" }}>前回記録なし</div>
      ) : (
        <div>
          <div style={{ fontSize: "12px", color: "#666" }}>
            前回（{record.trainingDate}）
          </div>
          <div style={{ marginTop: "4px", display: "grid", gap: "3px" }}>
            {record.sets.map((set) => (
              <div
                key={set.setNumber}
                style={{
                  fontSize: "17px",
                  fontWeight: "bold",
                  color: "#8a6d1a",
                }}
              >
                {set.setNumber}セット目：{formatPreviousWeight(set)} × {set.reps}回
              </div>
            ))}
          </div>

          {onCopy && (
            <button
              type="button"
              onClick={handleCopy}
              style={{
                marginTop: "10px",
                padding: "12px 20px",
                fontSize: "16px",
                minHeight: "48px",
                borderRadius: "10px",
                border: justCopied
                  ? "2px solid #16a34a"
                  : "2px solid #d9a441",
                color: justCopied ? "white" : "#8a6d1a",
                background: justCopied ? "#16a34a" : "white",
                fontWeight: "bold",
                cursor: "pointer",
              }}
            >
              {justCopied ? "✓ コピーしました" : "前回をコピー"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
