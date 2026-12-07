"use client";

import { useState } from "react";
import { parseDF870QrText } from "@/lib/parseDF870Qr";

// iPad標準のコードスキャナーで読んだDF870のQRコードの内容（文字）を貼り付けて、
// 身体測定の各項目に反映する（写真の解析とは別の方法）。
// - http の接続ではブラウザの決まりでクリップボードを自動で読めないため、
//   入力欄を長押しして「ペースト」してもらう方式にしている
// - 項目分けは写真から読んだときと同じ処理（onDetected＝NewMeasurementForm の handleQrDetected）を使う
// - 自動では保存しない（トレーナーが値を確認してから保存する）
export default function QrTextPasteInput({
  onDetected,
}: {
  onDetected: (text: string) => boolean;
}) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<"success" | "invalid" | "empty" | null>(null);

  function apply() {
    // コピーした文字の前後に付くことがある空白・改行・見えない文字を取り除く
    const cleaned = text.replace(/[​-‍﻿]/g, "").trim();
    if (!cleaned) {
      setResult("empty");
      return;
    }
    // DF870の形式でなければ、フォームには渡さずにここで案内する
    if (!parseDF870QrText(cleaned)) {
      setResult("invalid");
      return;
    }
    setResult(onDetected(cleaned) ? "success" : "invalid");
  }

  return (
    <div
      style={{
        marginTop: "12px",
        padding: "12px",
        borderRadius: "10px",
        border: "1px solid #ddd",
        background: "#fafafa",
      }}
    >
      <label
        htmlFor="df870-qr-text"
        style={{ display: "block", fontSize: "14px", fontWeight: "bold", color: "#333" }}
      >
        QRコードの内容を貼り付けて入力
      </label>
      <div style={{ marginTop: "4px", fontSize: "13px", color: "#555" }}>
        iPadのコードスキャナーで読んだQRコードの内容をコピーし、下の欄を長押しして「ペースト」してください。
      </div>
      <textarea
        id="df870-qr-text"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setResult(null);
        }}
        rows={3}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        placeholder="DF870&WT=…"
        style={{
          marginTop: "8px",
          width: "100%",
          boxSizing: "border-box",
          padding: "8px",
          fontSize: "16px",
          borderRadius: "8px",
          border: "1px solid #ccc",
          background: "#ffffff",
          color: "#111827",
          wordBreak: "break-all",
        }}
      />
      <div style={{ marginTop: "8px", display: "flex", flexWrap: "wrap", gap: "8px" }}>
        <button
          type="button"
          onClick={apply}
          style={{
            padding: "10px 16px",
            fontSize: "15px",
            borderRadius: "8px",
            border: "1px solid #2563eb",
            background: "#2563eb",
            color: "#ffffff",
            fontWeight: "bold",
            cursor: "pointer",
          }}
        >
          貼り付けた内容を入力欄に反映
        </button>
        {text && (
          <button
            type="button"
            onClick={() => {
              setText("");
              setResult(null);
            }}
            style={{
              padding: "10px 16px",
              fontSize: "15px",
              borderRadius: "8px",
              border: "1px solid #ddd",
              background: "#ffffff",
              color: "#333",
              cursor: "pointer",
            }}
          >
            欄を空にする
          </button>
        )}
      </div>
      {result === "success" && (
        <div style={{ marginTop: "8px", fontSize: "14px", fontWeight: "bold", color: "#15803d" }}>
          ✓ 各項目に入力しました。値を確認してから保存してください。
        </div>
      )}
      {result === "invalid" && (
        <div style={{ marginTop: "8px", fontSize: "14px", fontWeight: "bold", color: "#b00020" }}>
          DF870のQRコードの内容ではありませんでした。コピーした内容を確かめてください。
        </div>
      )}
      {result === "empty" && (
        <div style={{ marginTop: "8px", fontSize: "14px", fontWeight: "bold", color: "#b00020" }}>
          QRコードの内容を貼り付けてから押してください。
        </div>
      )}
    </div>
  );
}
