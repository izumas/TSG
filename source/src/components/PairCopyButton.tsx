"use client";

import { useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { generateId } from "@/lib/generateId";
import { exerciseDisplayName } from "@/lib/warmup";
import {
  addToPairCopyInbox,
  buildPairCopyItem,
  PairCopyKind,
} from "@/lib/pairCopy";
import { isSelectableCopyTarget, PairPartner } from "@/lib/usePairPartner";

const supabase = createSupabaseBrowserClient();

// 今の時刻（コピーを入れた時刻・古いコピーの判定に使う。画面の描画では使わない）
const currentTime = () => Date.now();

type MemberOption = { id: string; name: string; member_number: string; status: string | null };

type Step =
  | { step: "closed" }
  | { step: "loading" }
  | { step: "error" }
  | { step: "choose"; members: MemberOption[]; sourceName: string }
  | { step: "confirm"; members: MemberOption[]; sourceName: string; target: MemberOption }
  | { step: "done"; targetName: string };

// 新規記録画面の種目ごとの「ペアにコピー」。コピー先の会員を選び、内容を確かめてから、
// その会員の受け取り箱（ブラウザ内）に部位・種目名・セット数・回数だけを入れる。
// Supabaseへは何も保存しない。コピー先の会員の新規記録画面で「追加」を押すと入力欄に入る。
// 固定ペア（このiPadに記憶した相手）がいれば、ボタンに相手の略名を出し、押すとその相手で確認画面を開く。
// 選択画面で選んでコピーした相手は、固定ペアとして記憶する（相手の画面からも逆向きに使える）
export default function PairCopyButton({
  sourceMemberId,
  kind,
  bodyPart,
  exerciseName,
  sets,
  partner,
  onRegisterPartner,
  onClearPartner,
}: {
  sourceMemberId: string;
  partner: PairPartner | null;
  onRegisterPartner: (target: PairPartner) => void;
  onClearPartner: () => void;
  kind: PairCopyKind;
  bodyPart: string;
  exerciseName: string;
  sets: { weight: string; reps: string; memo: string; stackWeight: string }[];
}) {
  const [state, setState] = useState<Step>({ step: "closed" });
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");

  // 今の入力内容から、コピーする内容を作る（確認の表示と実行の両方で使う）
  function buildItem(targetMemberId: string, sourceName: string, now: number) {
    return buildPairCopyItem({
      id: generateId(),
      sourceMemberId,
      sourceMemberName: sourceName,
      targetMemberId,
      kind,
      bodyPart,
      exerciseName,
      sets,
      now,
    });
  }

  function handleOpen() {
    if (state.step !== "closed" && state.step !== "done") {
      setState({ step: "closed" });
      return;
    }
    setQuery("");
    setMessage("");
    // 回数のある（または何か入力した）セットが無ければ、会員を選ぶ前に知らせる
    if (!buildItem(`${sourceMemberId}-check`, "", currentTime())) {
      setMessage("コピーできるセットがありません。回数を入力してからコピーしてください。");
      return;
    }
    setState({ step: "loading" });
    supabase
      .from("members")
      .select("id, name, member_number, status")
      .order("member_number", { ascending: true })
      .then(({ data, error }) => {
        if (error || !data) {
          setState({ step: "error" });
          return;
        }
        const rows = data as MemberOption[];
        const sourceName = rows.find((m) => m.id === sourceMemberId)?.name ?? "";
        // コピー元の会員自身・退会した会員は選べないようにする
        const members = rows.filter(
          (m) => m.id !== sourceMemberId && isSelectableCopyTarget(m.status)
        );
        // 固定ペアの相手が選べる会員の中にいれば、その相手で確認画面を開く（略名は今読んだもの）
        const pairTarget = partner ? members.find((m) => m.id === partner.id) : undefined;
        setState(
          pairTarget
            ? { step: "confirm", sourceName, members, target: pairTarget }
            : { step: "choose", sourceName, members }
        );
      });
  }

  function handleConfirm() {
    if (state.step !== "confirm") {
      return;
    }
    const item = buildItem(state.target.id, state.sourceName, currentTime());
    if (!item) {
      setMessage("コピーできるセットがありません。回数を入力してからコピーしてください。");
      setState({ step: "closed" });
      return;
    }
    let ok = false;
    try {
      ok = addToPairCopyInbox(window.localStorage, item, currentTime());
    } catch {
      ok = false;
    }
    if (!ok) {
      setMessage("コピーできませんでした。もう一度お試しください。");
      setState({ step: "closed" });
      return;
    }
    // コピーできた相手を固定ペアとして記憶する（すでに同じ相手なら何もしない）
    if (partner?.id !== state.target.id) {
      onRegisterPartner({ id: state.target.id, name: state.target.name });
    }
    setState({ step: "done", targetName: state.target.name });
  }

  const preview =
    state.step === "confirm" ? buildItem(state.target.id, state.sourceName, 0) : null;
  const normalizedQuery = query.trim().toLowerCase();

  const panelStyle = {
    marginTop: "6px",
    padding: "8px 12px",
    backgroundColor: "#fdf4ff",
    border: "1px solid #e9c6f5",
    borderRadius: "8px",
    fontSize: "15px",
    color: "#3b0764",
  } as const;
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
    <div style={{ marginTop: "6px" }}>
      <button
        type="button"
        onClick={handleOpen}
        aria-expanded={state.step !== "closed" && state.step !== "done"}
        style={{
          ...buttonStyle,
          fontWeight: "bold",
          border: "2px solid #a855f7",
          color: "#7e22ce",
        }}
      >
        {partner ? `${partner.name}にコピー` : "ペアにコピー"}
      </button>

      {message && (
        <div style={{ ...panelStyle, color: "#dc2626" }}>{message}</div>
      )}

      {state.step === "loading" && (
        <div style={panelStyle}>会員一覧を読み込み中…</div>
      )}

      {state.step === "error" && (
        <div style={{ ...panelStyle, color: "#dc2626" }}>
          会員一覧を読み込めませんでした。もう一度押してください。
        </div>
      )}

      {state.step === "choose" && (
        <div style={panelStyle}>
          <div style={{ fontWeight: "bold" }}>コピー先の会員を選んでください</div>
          <div style={{ fontSize: "13px", color: "#6b21a8" }}>
            コピーした相手は固定ペアとして記憶し、次回からは自動で選ばれます（相手の画面からも逆向きにコピーできます）。
          </div>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="会員番号または会員名で絞り込み"
            aria-label="コピー先の会員を絞り込み"
            style={{
              display: "block",
              width: "100%",
              marginTop: "6px",
              height: "36px",
              padding: "0 8px",
              fontSize: "16px",
              borderRadius: "8px",
              border: "1px solid #ddd",
              boxSizing: "border-box",
            }}
          />
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "6px",
              marginTop: "6px",
              maxHeight: "40vh",
              overflowY: "auto",
            }}
          >
            {state.members
              .filter(
                (m) =>
                  !normalizedQuery ||
                  m.name.toLowerCase().includes(normalizedQuery) ||
                  m.member_number.toLowerCase().includes(normalizedQuery)
              )
              .map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setState({ ...state, step: "confirm", target: m })}
                  style={buttonStyle}
                >
                  {m.name} 様
                </button>
              ))}
          </div>
          <button
            type="button"
            onClick={() => setState({ step: "closed" })}
            style={{ ...buttonStyle, marginTop: "8px" }}
          >
            やめる
          </button>
        </div>
      )}

      {state.step === "confirm" && (
        <div style={panelStyle}>
          <div style={{ fontWeight: "bold" }}>この内容でコピーしますか？</div>
          <div style={{ marginTop: "4px" }}>
            コピー先：<span style={{ fontWeight: "bold", fontSize: "17px" }}>{state.target.name} 様</span>
          </div>
          <div>
            種目：{bodyPart && bodyPart !== exerciseName ? `${bodyPart}・` : ""}
            {exerciseDisplayName(exerciseName)}
          </div>
          {preview && preview.kind !== "nonSet" && (
            <div>
              {preview.kind === "warmup" ? "回数" : `${preview.reps.length}セット・回数`}：
              {preview.reps.map((r) => r || "－").join("・")}
            </div>
          )}
          <div style={{ marginTop: "4px", fontSize: "13px", color: "#6b21a8" }}>
            重量・備考・種目メモ・スタッフ専用メモ・自重・スタック重量はコピーしません。
            まだ保存はされません。{state.target.name} 様の新規記録画面で「追加」を押し、重量を入れてから保存してください。
          </div>
          <div style={{ display: "flex", gap: "8px", marginTop: "8px" }}>
            <button
              type="button"
              onClick={handleConfirm}
              style={{
                ...buttonStyle,
                fontWeight: "bold",
                border: "1px solid #7e22ce",
                background: "#7e22ce",
                color: "white",
              }}
            >
              {state.target.name} 様にコピーする
            </button>
            <button
              type="button"
              onClick={() => setState({ ...state, step: "choose" })}
              style={buttonStyle}
            >
              {partner ? "ペアを変更" : "選び直す"}
            </button>
            {partner && (
              <button
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      `${partner.name} 様とのペアを解除しますか？（コピー済みの内容・記録には影響しません）`
                    )
                  ) {
                    onClearPartner();
                    setState({ step: "closed" });
                  }
                }}
                style={{ ...buttonStyle, color: "#b00020", border: "1px solid #e0a0a0" }}
              >
                ペアを解除
              </button>
            )}
            <button type="button" onClick={() => setState({ step: "closed" })} style={buttonStyle}>
              やめる
            </button>
          </div>
        </div>
      )}

      {state.step === "done" && (
        <div style={{ ...panelStyle, color: "#15803d", fontWeight: "bold" }}>
          ✓ {state.targetName} 様の受け取り箱に入れました（まだ保存されていません）。
          {state.targetName} 様の新規記録画面で「追加」を押してください。
        </div>
      )}
    </div>
  );
}
