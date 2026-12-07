"use client";

import { useEffect, useState } from "react";
import { exerciseDisplayName } from "@/lib/warmup";
import {
  getPairCopyInboxKey,
  loadPairCopyInbox,
  PairCopyItem,
  removeFromPairCopyInbox,
} from "@/lib/pairCopy";

// 今の時刻（古いコピーの判定に使う）
const currentTime = () => Date.now();

function readInbox(memberId: string): PairCopyItem[] {
  try {
    return loadPairCopyInbox(window.localStorage, memberId, currentTime());
  } catch {
    return [];
  }
}

// 新規記録画面の上に出す「ペアからのコピー」の受け取り箱。
// この画面の会員（URLの会員ID）あてのコピーだけを読み、「追加」を押したときだけ入力欄に足す
// （今の入力内容には触れない）。保存はこれまでどおり「保存」ボタンだけ。
// 別のタブでコピーしたものも、届いた時点（ほかのタブでの書き込み・この画面に戻ったとき）で表示する
export default function PairCopyInbox({
  memberId,
  onAccept,
}: {
  memberId: string;
  onAccept: (item: PairCopyItem) => void;
}) {
  const [items, setItems] = useState<PairCopyItem[]>([]);

  useEffect(() => {
    const refresh = () => setItems(readInbox(memberId));
    // マウント後に読む（サーバーの描画と食い違わないように）
    Promise.resolve().then(refresh);
    const handleStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === getPairCopyInboxKey(memberId)) {
        refresh();
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        refresh();
      }
    };
    window.addEventListener("storage", handleStorage);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [memberId]);

  function remove(itemId: string) {
    try {
      removeFromPairCopyInbox(window.localStorage, memberId, itemId, currentTime());
    } catch {
      // 消せなくても入力は続けられる（次に読んだときにもう一度出るだけ）
    }
    setItems(readInbox(memberId));
  }

  function handleAccept(item: PairCopyItem) {
    // 念のため、この画面の会員あてかをもう一度確かめる
    if (item.targetMemberId !== memberId || item.sourceMemberId === memberId) {
      remove(item.id);
      return;
    }
    onAccept(item);
    remove(item.id);
  }

  function handleDiscard(item: PairCopyItem) {
    if (window.confirm("このコピーを破棄しますか？（入力欄・保存済みの記録には影響しません）")) {
      remove(item.id);
    }
  }

  if (items.length === 0) {
    return null;
  }

  const buttonStyle = {
    minHeight: "40px",
    padding: "0 14px",
    fontSize: "15px",
    borderRadius: "8px",
    border: "1px solid #ddd",
    background: "white",
    cursor: "pointer",
  } as const;

  return (
    <div
      style={{
        marginTop: "10px",
        padding: "8px 12px",
        borderRadius: "8px",
        backgroundColor: "#fdf4ff",
        border: "2px solid #c084fc",
        color: "#3b0764",
        fontSize: "15px",
      }}
    >
      <div style={{ fontWeight: "bold" }}>
        ペアからのコピー（{items.length}件）
      </div>
      <div style={{ fontSize: "13px", color: "#6b21a8" }}>
        「追加」を押すと、下の入力欄の最後に種目が加わります（重量は空欄）。まだ保存はされません。
      </div>
      <div style={{ display: "grid", gap: "6px", marginTop: "6px" }}>
        {items.map((item) => (
          <div
            key={item.id}
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: "8px",
              padding: "6px 8px",
              borderRadius: "8px",
              backgroundColor: "white",
              border: "1px solid #e9c6f5",
            }}
          >
            <span style={{ marginRight: "auto", overflowWrap: "anywhere" }}>
              <span style={{ fontWeight: "bold" }}>
                {item.sourceMemberName ? `${item.sourceMemberName} 様から` : "ペアから"}
              </span>
              ：{item.bodyPart && item.bodyPart !== item.exerciseName ? `${item.bodyPart}・` : ""}
              {exerciseDisplayName(item.exerciseName)}
              {item.kind === "sets" &&
                `　${item.reps.length}セット（${item.reps.map((r) => r || "－").join("・")}回）`}
              {item.kind === "warmup" &&
                `　回数 ${item.reps.map((r) => r || "－").join("・")}`}
            </span>
            <button
              type="button"
              onClick={() => handleAccept(item)}
              style={{
                ...buttonStyle,
                fontWeight: "bold",
                border: "1px solid #7e22ce",
                background: "#7e22ce",
                color: "white",
              }}
            >
              追加
            </button>
            <button type="button" onClick={() => handleDiscard(item)} style={buttonStyle}>
              破棄
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
