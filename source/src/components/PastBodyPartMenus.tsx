"use client";

import { useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { getBodyPartHistorySource } from "@/lib/trainingSessionHistory";
import { buildBodyPartsByExerciseName } from "@/lib/exerciseBodyParts";
import { buildPastBodyPartMenus } from "@/lib/trainingDayOrder";

const supabase = createSupabaseBrowserClient();

type Source = Awaited<ReturnType<typeof getBodyPartHistorySource>>;

type LoadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "done"; source: Source };

// 新規記録画面の種目ごとの「同じ部位の過去3回」早見表。
// 開いたときに会員の保存済みの記録を読み、選択中の部位の種目を行った直近3日分を、
// 日付と種目名（記録一覧と同じ順番）だけで表示する。重量・回数は出さない。
// 部位・記録日での絞り込みは表示のたびに行うため、部位や記録日を変えるとその場で切り替わる。
// 保存済みのデータだけを読み、入力中の内容は含めない。参照専用で、入力欄には何もコピーしない
export default function PastBodyPartMenus({
  memberId,
  bodyPart,
  trainingDate,
}: {
  memberId: string;
  bodyPart: string;
  // 今回の記録日。この日以降の記録は過去の履歴に含めない
  trainingDate: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<LoadState>({ status: "loading" });

  function handleToggle() {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (!nextOpen) {
      return;
    }
    // 開くたびに読み直す（この画面を開いたあとに保存された記録も反映するため）
    setState({ status: "loading" });
    getBodyPartHistorySource(supabase, memberId)
      .then((source) => setState({ status: "done", source }))
      .catch((error) => {
        console.error("同じ部位の過去の記録の取得に失敗しました：", error?.message ?? error);
        setState({ status: "error" });
      });
  }

  const menus =
    state.status === "done" && trainingDate
      ? buildPastBodyPartMenus(
          state.source.sessions,
          bodyPart,
          (() => {
            const partsByName = buildBodyPartsByExerciseName(state.source.catalogRows);
            return (name: string) => partsByName[name] ?? [];
          })(),
          trainingDate
        )
      : [];

  return (
    <div style={{ marginTop: "6px" }}>
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={open}
        style={{
          minHeight: "40px",
          padding: "0 14px",
          fontSize: "15px",
          fontWeight: "bold",
          borderRadius: "8px",
          border: "2px solid #7c9a5a",
          color: "#3f5a22",
          background: open ? "#f1f7e9" : "white",
          cursor: "pointer",
        }}
      >
        {open ? `▲ ${bodyPart}の過去3回を閉じる` : `▼ ${bodyPart}の過去3回を見る`}
      </button>

      {open && (
        <div
          style={{
            marginTop: "6px",
            padding: "8px 12px",
            backgroundColor: "#f1f7e9",
            border: "1px solid #c9dcb1",
            borderRadius: "8px",
            fontSize: "15px",
            color: "#2f4419",
          }}
        >
          {state.status === "loading" ? (
            <span style={{ color: "#666" }}>過去の記録を読み込み中…</span>
          ) : state.status === "error" ? (
            <span style={{ color: "#dc2626" }}>
              過去の記録を読み込めませんでした。もう一度開き直してください。
            </span>
          ) : !trainingDate ? (
            <span style={{ color: "#666" }}>記録日を選ぶと表示します</span>
          ) : menus.length === 0 ? (
            <span style={{ color: "#666" }}>過去の記録はありません</span>
          ) : (
            <div style={{ display: "grid", gap: "6px" }}>
              {menus.map((menu) => (
                <div key={menu.trainingDate} style={{ overflowWrap: "anywhere" }}>
                  <span style={{ fontWeight: "bold" }}>{menu.trainingDate}</span>
                  <span>　{menu.exerciseNames.join("、")}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
