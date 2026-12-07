"use client";

import { useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { getLatestTrainingMenu } from "@/lib/trainingSessionHistory";
import { exerciseDisplayName } from "@/lib/warmup";

const supabase = createSupabaseBrowserClient();

type LoadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "done"; menu: { trainingDate: string; exerciseNames: string[] } | null };

// 新規記録画面の「前回メニュー早見表」（118章）。
// 開いたときに、会員の直近の保存済みトレーニング日と、その日の種目名を実施順で表示する。
// 参照専用で、今日の入力欄には何もコピーしない
export default function PreviousMenuQuickView({ memberId }: { memberId: string }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<LoadState>({ status: "loading" });

  function handleToggle() {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (!nextOpen) {
      return;
    }
    // 開くたびに読み直す（この画面で保存した直後でも、保存済みの最新の内容を出すため）
    setState({ status: "loading" });
    getLatestTrainingMenu(supabase, memberId)
      .then((menu) => setState({ status: "done", menu }))
      .catch((error) => {
        console.error("前回メニューの取得に失敗しました：", error?.message ?? error);
        setState({ status: "error" });
      });
  }

  return (
    <div style={{ marginTop: "10px" }}>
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
          border: "2px solid #d9a441",
          color: "#8a6d1a",
          background: open ? "#fff8e6" : "white",
          cursor: "pointer",
        }}
      >
        {open ? "▲ 前回メニューを閉じる" : "▼ 前回メニューを見る"}
      </button>

      {open && (
        <div
          style={{
            marginTop: "6px",
            padding: "8px 12px",
            backgroundColor: "#fff8e6",
            border: "1px solid #f0d999",
            borderRadius: "8px",
            fontSize: "15px",
            color: "#5c4a12",
          }}
        >
          {state.status === "loading" ? (
            <span style={{ color: "#666" }}>前回メニューを読み込み中…</span>
          ) : state.status === "error" ? (
            <span style={{ color: "#dc2626" }}>
              前回メニューを読み込めませんでした。もう一度開き直してください。
            </span>
          ) : !state.menu ? (
            <span style={{ color: "#666" }}>過去のトレーニング記録はありません</span>
          ) : (
            <>
              <div style={{ fontWeight: "bold" }}>前回 {state.menu.trainingDate}</div>
              <ol
                style={{
                  margin: "4px 0 0",
                  paddingLeft: "1.6em",
                  display: "grid",
                  gap: "2px",
                  overflowWrap: "anywhere",
                }}
              >
                {state.menu.exerciseNames.map((name) => (
                  <li key={name}>{exerciseDisplayName(name)}</li>
                ))}
              </ol>
            </>
          )}
        </div>
      )}
    </div>
  );
}
