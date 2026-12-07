"use client";

import { useEffect, useRef, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  BODY_PARTS,
  addCatalogExerciseToEnd,
  getPastExerciseNamesByBodyPart,
  isFixedNameActivity,
} from "@/lib/trainingSessionHistory";
import ExerciseNameField from "@/components/ExerciseNameField";
import { exerciseDisplayName } from "@/lib/warmup";

const supabase = createSupabaseBrowserClient();

export default function ExerciseEntryFields({
  exerciseName,
  bodyPart,
  onExerciseNameChange,
  onBodyPartChange,
  onExerciseAdded,
  compact = false,
}: {
  exerciseName: string;
  bodyPart: string;
  onExerciseNameChange: (value: string) => void;
  onBodyPartChange: (value: string) => void;
  // 「＋ 新しい種目を追加」で種目を追加できたときに、その種目名で呼ばれる。
  // 入力途中のセットを消さないよう、種目ボタンを押したとき（onExerciseNameChange）とは分けている
  onExerciseAdded: (value: string) => void;
  // trueのとき、部位ボタン・種目ボタン・文字・余白を小さくする（日付まとめ編集画面用。
  // 新規作成画面は従来の大きさのまま）。選べる部位・種目と動作は同じ
  compact?: boolean;
}) {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  // 種目候補の読み込みに失敗したか（「まだ種目が登録されていません」と誤って案内しないため）
  const [loadFailed, setLoadFailed] = useState(false);
  // 直近にリクエストした「部位」の取得だけを反映するための通し番号。
  // 同じ画面に複数の種目カードが並ぶ場合でも、古い取得結果が
  // 後から届いて新しい選択結果を上書きしてしまわないようにする。
  const latestRequestIdRef = useRef(0);

  // 「＋ 新しい種目を追加」の入力欄。トレーナー専用の画面でだけ使う部品で、
  // 書き込みはDBの規則（RLS）でもトレーナーだけに制限されている
  const [addFormOpen, setAddFormOpen] = useState(false);
  const [newExerciseName, setNewExerciseName] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState("");

  useEffect(() => {
    // 「ストレッチ」「会話」「ウォームアップ」は種目候補の選択自体を行わないため、取得しない
    if (!bodyPart || isFixedNameActivity(bodyPart)) {
      return;
    }

    const requestId = ++latestRequestIdRef.current;

    getPastExerciseNamesByBodyPart(supabase, bodyPart).then(
      (names) => {
        if (latestRequestIdRef.current === requestId) {
          setSuggestions(names ?? []);
          setLoadFailed(names === null);
        }
      }
    );
  }, [bodyPart]);

  // 「ストレッチ」「会話」「ウォームアップ」は、部位名＝種目名として固定表示する特別枠
  const isSpecialActivity =
    isFixedNameActivity(bodyPart) || isFixedNameActivity(exerciseName);

  // 部位が選ばれるまでは一覧を出さない（部位ボタンを押すことが一覧表示のきっかけ）
  const visibleSuggestions = bodyPart && !isSpecialActivity ? suggestions : [];

  function closeAddForm() {
    setAddFormOpen(false);
    setNewExerciseName("");
    setAddError("");
  }

  // 種目を追加した後などに、選択中の部位の種目一覧を読み直す。
  // 読み直しに失敗した場合は、今の一覧に追加した種目名を足して表示する
  async function refreshSuggestions(addedName: string) {
    const requestId = ++latestRequestIdRef.current;
    const names = await getPastExerciseNamesByBodyPart(supabase, bodyPart);
    if (latestRequestIdRef.current === requestId) {
      setSuggestions((prev) =>
        names ?? (prev.includes(addedName) ? prev : [...prev, addedName])
      );
      setLoadFailed(false);
    }
  }

  async function handleAddExercise() {
    if (adding) {
      return;
    }

    const name = newExerciseName.trim();
    if (!name) {
      setAddError("種目名を入力してください。");
      return;
    }
    // 「ストレッチ」「会話」「ウォームアップ」は部位のボタンから選ぶ特別枠のため、通常の種目としては登録しない
    if (isFixedNameActivity(name)) {
      setAddError(`「${name}」は部位のボタンから選んでください。`);
      return;
    }

    setAdding(true);
    setAddError("");

    try {
      const result = await addCatalogExerciseToEnd(supabase, bodyPart, name);
      await refreshSuggestions(result.exerciseName);

      if (result.status === "duplicate") {
        setAddError(
          `「${result.exerciseName}」は${bodyPart}の種目に登録済みです。一覧から選んでください。`
        );
        return;
      }

      closeAddForm();
      onExerciseAdded(result.exerciseName);
    } catch (err) {
      // 英語のエラー内容は画面に出さずconsoleにだけ残す
      console.error(err);
      setAddError("追加できませんでした。時間をおいて再度お試しください。");
    } finally {
      setAdding(false);
    }
  }

  return (
    <div>
      <div
        style={{
          fontSize: compact ? "12px" : "14px",
          color: "#555",
          marginBottom: compact ? "4px" : "6px",
        }}
      >
        部位
      </div>

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: compact ? "6px" : "8px",
          marginBottom: compact ? "6px" : "12px",
        }}
      >
        {BODY_PARTS.map((part) => {
          const selected = part === bodyPart;

          return (
            <button
              key={part}
              type="button"
              // 追加の処理中に部位を変えると、別の部位の種目を選んだ状態になるため押せなくする
              disabled={adding}
              onClick={() => {
                closeAddForm();
                onBodyPartChange(selected ? "" : part);
              }}
              style={{
                padding: compact ? "4px 10px" : "12px 18px",
                fontSize: compact ? "14px" : "16px",
                minHeight: compact ? "34px" : "44px",
                borderRadius: compact ? "8px" : "10px",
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

      <div style={{ fontSize: compact ? "12px" : "14px", color: "#555" }}>
        種目名
      </div>
      {isSpecialActivity ? (
        <div
          style={{
            display: "block",
            width: "100%",
            marginTop: compact ? "4px" : "6px",
            padding: compact ? "6px 10px" : "14px",
            fontSize: compact ? "16px" : "18px",
            fontWeight: "bold",
            color: "#2563eb",
            border: "2px solid #2563eb",
            borderRadius: "10px",
            backgroundColor: "#eaf1ff",
            boxSizing: "border-box",
          }}
        >
          {exerciseDisplayName(exerciseName || bodyPart)}
        </div>
      ) : (
        <ExerciseNameField
          value={exerciseName}
          onChange={onExerciseNameChange}
          suggestions={visibleSuggestions}
          compact={compact}
          // 部位を選ぶ前は「この部位には種目が無い」という誤解を招く案内を出さない
          emptyMessage={
            !bodyPart
              ? "部位を選ぶと、登録済みの種目が表示されます。"
              : loadFailed
                ? "種目を読み込めませんでした。時間をおいて部位を選び直してください。"
                : undefined
          }
        />
      )}

      {/* 記録の入力フォームの中にあるため、form要素は使わない（入れ子にできず、記録の保存と混ざるため） */}
      {bodyPart && !isSpecialActivity && !addFormOpen && (
        <button
          type="button"
          onClick={() => setAddFormOpen(true)}
          style={{
            marginTop: compact ? "6px" : "12px",
            padding: compact ? "6px 12px" : "12px 18px",
            fontSize: compact ? "15px" : "16px",
            minHeight: compact ? "38px" : "44px",
            borderRadius: compact ? "8px" : "10px",
            border: "1px dashed #2563eb",
            backgroundColor: "white",
            color: "#2563eb",
            fontWeight: "bold",
            cursor: "pointer",
          }}
        >
          ＋ 新しい種目を追加
        </button>
      )}

      {bodyPart && !isSpecialActivity && addFormOpen && (
        <div
          style={{
            marginTop: compact ? "6px" : "12px",
            padding: compact ? "8px" : "12px",
            borderRadius: "8px",
            border: "1px solid #bfdbfe",
            backgroundColor: "#f5f9ff",
          }}
        >
          <label style={{ fontSize: compact ? "12px" : "14px", color: "#555" }}>
            {bodyPart}に追加する種目名
            <input
              type="text"
              value={newExerciseName}
              onChange={(e) => setNewExerciseName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") {
                  return;
                }
                // Enterで記録全体が保存されないようにする。
                // 日本語の変換を確定するEnter（Safariでは keyCode 229）では追加しない
                e.preventDefault();
                if (!e.nativeEvent.isComposing && e.keyCode !== 229) {
                  handleAddExercise();
                }
              }}
              placeholder="例：ケーブルフライ"
              autoFocus
              style={{
                display: "block",
                width: "100%",
                height: "40px",
                marginTop: "4px",
                padding: "0 10px",
                fontSize: "16px",
                color: "black",
                borderRadius: "8px",
                border: "1px solid #ddd",
                backgroundColor: "white",
                boxSizing: "border-box",
              }}
            />
          </label>

          {addError && (
            <p
              role="alert"
              style={{
                margin: "6px 0 0",
                color: "#b00020",
                fontSize: "14px",
              }}
            >
              {addError}
            </p>
          )}

          <div style={{ display: "flex", gap: "8px", marginTop: "8px" }}>
            <button
              type="button"
              onClick={handleAddExercise}
              disabled={adding}
              style={{
                minWidth: "88px",
                minHeight: "40px",
                padding: "0 14px",
                fontSize: "15px",
                fontWeight: "bold",
                borderRadius: "8px",
                border: "1px solid #2563eb",
                backgroundColor: "#2563eb",
                color: "white",
                cursor: adding ? "default" : "pointer",
                opacity: adding ? 0.6 : 1,
              }}
            >
              {adding ? "追加中..." : "追加"}
            </button>
            <button
              type="button"
              onClick={closeAddForm}
              disabled={adding}
              style={{
                minWidth: "88px",
                minHeight: "40px",
                padding: "0 14px",
                fontSize: "15px",
                borderRadius: "8px",
                border: "1px solid #ddd",
                backgroundColor: "white",
                color: "black",
                cursor: adding ? "default" : "pointer",
              }}
            >
              キャンセル
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
