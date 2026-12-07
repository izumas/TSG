"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  calculateExerciseVolume,
  calculateSessionVolume,
  formatVolume,
  toVolumeSets,
} from "@/lib/trainingVolume";
import {
  BODYWEIGHT_WEIGHT_LABEL,
  calculateDailyStats,
  findBodyWeightOnOrBefore,
  formatBodyweightBasis,
} from "@/lib/bodyweightConversion";
import { isNonSetActivity } from "@/lib/trainingSessionHistory";
import {
  exerciseDisplayName,
  isWarmupActivity,
  warmupItemName,
} from "@/lib/warmup";
import DailyTrainingSummary from "@/components/DailyTrainingSummary";
import {
  buildDayOrderUpdates,
  orderExercisesForDate,
} from "@/lib/trainingDayOrder";
import type { BodyPartsByExerciseName } from "@/lib/exerciseBodyParts";
import BodyPartLabel from "@/components/BodyPartLabel";
import TrainingSessionCard from "./TrainingSessionCard";
import TrainingSessionStaffNote from "./TrainingSessionStaffNote";

const supabase = createSupabaseBrowserClient();

type TrainingSet = {
  id: string;
  set_number: number;
  weight: number | null;
  reps: number;
  memo: string | null;
  // アシストチンニングの計算の根拠（ほかの種目は空欄。SQLの実行前は列が無い）
  assist_stack_weight?: number | null;
  assist_body_weight?: number | null;
  // 自重のセットで使った換算重量（通常のセットは空欄。SQLの実行前は列が無い）
  bodyweight_conversion_kg?: number | null;
};

type TrainingSessionExercise = {
  id: string;
  exercise_name: string;
  order_index: number;
  day_order: number | null;
  note: string | null;
  training_sets: TrainingSet[];
};

type TrainingSession = {
  id: string;
  training_date: string;
  notes: string | null;
  training_session_exercises: TrainingSessionExercise[];
};

type MergedSet = {
  key: string;
  // 保存されたセット番号（「ウォームアップ」では種目の番号）
  setNumber: number;
  weight: number | null;
  reps: number;
  memo: string | null;
  stackWeight: number | null;
  bodyWeight: number | null;
  bodyweight_conversion_kg: number | null;
};

type MergedExercise = {
  exerciseName: string;
  sets: MergedSet[];
  notes: string[];
};

// 同じ日付内で「種目名」が同じ記録をひとまとめにする（表示専用。元データは結合・削除しない）。
// 種目の並び順はorderExercisesForDate（日付まとめ編集画面と共通）、セットの並び順はset_numberを尊重する。
function mergeExercisesByName(sessions: TrainingSession[]): MergedExercise[] {
  const merged = new Map<string, MergedExercise>();
  const nameOrder: string[] = [];

  // 種目の並び順は、日付まとめ編集画面と共通のルール（day_order優先、無ければ記録の作成順→order_index）
  for (const { exercise } of orderExercisesForDate(sessions)) {
    let entry = merged.get(exercise.exercise_name);
    if (!entry) {
      entry = { exerciseName: exercise.exercise_name, sets: [], notes: [] };
      merged.set(exercise.exercise_name, entry);
      nameOrder.push(exercise.exercise_name);
    }

    const sortedSets = [...exercise.training_sets].sort(
      (a, b) => a.set_number - b.set_number
    );

    for (const set of sortedSets) {
      entry.sets.push({
        key: set.id,
        setNumber: set.set_number,
        weight: set.weight,
        reps: set.reps,
        memo: set.memo,
        stackWeight: set.assist_stack_weight ?? null,
        bodyWeight: set.assist_body_weight ?? null,
        bodyweight_conversion_kg: set.bodyweight_conversion_kg ?? null,
      });
    }

    if (exercise.note && exercise.note.trim()) {
      entry.notes.push(exercise.note);
    }
  }

  return nameOrder.map((name) => merged.get(name)!);
}

// 種目名の行。部位ラベルの幅をそろえ、ラベルの有無や文字数によらず種目名の開始位置を統一する
function ExerciseHeading({
  parts,
  name,
  actions,
}: {
  parts: string[];
  name: string;
  // 種目名の横に置く操作（トレーナーだけ親から渡される）
  actions?: React.ReactNode;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", fontWeight: "bold" }}>
      <span style={{ flexShrink: 0, minWidth: "60px" }}>
        <BodyPartLabel parts={parts} />
      </span>
      <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{name}</span>
      {actions}
    </div>
  );
}

// 種目を上下に動かすボタン（iPadで押しやすいよう44px四方。入力画面の「↑」「↓」と同じ表記）
function MoveExerciseButtons({
  name,
  isFirst,
  isLast,
  disabled,
  onMove,
}: {
  name: string;
  isFirst: boolean;
  isLast: boolean;
  disabled: boolean;
  onMove: (direction: "up" | "down") => void;
}) {
  const buttons = [
    { direction: "up", symbol: "↑", label: "上", atEdge: isFirst },
    { direction: "down", symbol: "↓", label: "下", atEdge: isLast },
  ] as const;

  return (
    <span
      style={{
        display: "inline-flex",
        flexShrink: 0,
        gap: "6px",
        marginLeft: "auto",
        paddingLeft: "8px",
      }}
    >
      {buttons.map(({ direction, symbol, label, atEdge }) => (
        <button
          key={direction}
          type="button"
          onClick={() => onMove(direction)}
          disabled={disabled || atEdge}
          aria-label={`${name}を1つ${label}へ移動`}
          style={{
            width: "44px",
            height: "44px",
            padding: 0,
            fontSize: "18px",
            borderRadius: "8px",
            border: "1px solid #ddd",
            background: "white",
            cursor: disabled || atEdge ? "default" : "pointer",
            opacity: atEdge ? 0.35 : disabled ? 0.6 : 1,
          }}
        >
          {symbol}
        </button>
      ))}
    </span>
  );
}

// セットの1行の列幅（通常・自重・アシストチンニングで共通）。
// 列の幅を固定して頭の位置をそろえ、説明は残りの幅に置く（幅が足りなければ説明だけ次の行へ）
const SET_ROW_COLUMN = {
  number: { width: "6.5em", flexShrink: 0, whiteSpace: "nowrap" },
  weight: { width: "5.5em", flexShrink: 0, whiteSpace: "nowrap" },
  reps: { width: "4.5em", flexShrink: 0, whiteSpace: "nowrap" },
} as const;

// 同じ日付のトレーニング記録（複数件ありうる）をまとめて、
// 日付・「本日の総トレーニング重量」・同名種目を1回ずつ表示するための枠。
// 編集・削除もこの日付単位で1組だけ、一番下に表示する。
export default function TrainingDateGroup({
  date,
  sessions,
  memberId,
  canManage,
  staffNotesBySessionId,
  bodyPartsByExerciseName,
  bodyWeightHistory,
}: {
  date: string;
  // 体重の測定値（新しい順）。自重のセットの計算説明にだけ使う
  bodyWeightHistory: { measurement_date: string; weight: number }[];
  sessions: TrainingSession[];
  memberId: string;
  canManage: boolean;
  // 種目名 → 種目マスターに登録されている部位（種目名の横のラベル用。未登録の種目は含まれない）
  bodyPartsByExerciseName: BodyPartsByExerciseName;
  // 記録ごとのスタッフ専用メモ（トレーナーの場合だけpage.tsxで取得）。
  // 読み込みに失敗した場合はnull
  staffNotesBySessionId: Record<string, string | null> | null;
}) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState("");

  const groupVolume = calculateSessionVolume(
    sessions.flatMap((session) =>
      session.training_session_exercises.map((exercise) => ({
        sets: toVolumeSets(exercise.training_sets),
      }))
    )
  );

  const mergedExercises = mergeExercisesByName(sessions);

  const groupStats = calculateDailyStats(
    mergedExercises.map((exercise) => ({
      exerciseName: exercise.exerciseName,
      sets: toVolumeSets(exercise.sets),
    })),
    isNonSetActivity
  );

  const bodyWeightOnDate = findBodyWeightOnOrBefore(bodyWeightHistory, date);

  const [moving, setMoving] = useState(false);
  const [isRefreshing, startRefresh] = useTransition();

  // 種目の順番（day_order）だけを更新する。重量・回数・備考などのセットの内容には触れない。
  // 書き込みはDBの規則（RLS）でもトレーナーだけに制限されている
  async function handleMoveExercise(
    exerciseName: string,
    direction: "up" | "down"
  ) {
    const updates = buildDayOrderUpdates(
      orderExercisesForDate(sessions).map(({ exercise }) => exercise),
      exerciseName,
      direction
    );
    if (updates.length === 0) {
      return;
    }

    setMoving(true);
    setMessage("");

    try {
      for (const update of updates) {
        const { data, error } = await supabase
          .from("training_session_exercises")
          .update({ day_order: update.day_order })
          .eq("id", update.id)
          .select("id");

        // 権限が無いと、エラーにならず0件の更新になる
        if (error || !data || data.length === 0) {
          throw error ?? new Error("並び替えを保存できませんでした。");
        }
      }
    } catch (err) {
      // 英語のエラー内容は画面に出さずconsoleにだけ残す
      console.error(err);
      setMessage("並び替えを保存できませんでした。時間をおいて再度お試しください。");
    } finally {
      setMoving(false);
      // 途中で失敗した場合も、DBの今の順番を表示し直す
      startRefresh(() => router.refresh());
    }
  }

  async function handleDeleteAll() {
    const confirmed = window.confirm(
      `${date}のトレーニング記録（${sessions.length}件）をすべて削除しますか？種目・セットもすべて削除され、元に戻せません。`
    );
    if (!confirmed) return;

    setDeleting(true);
    setMessage("");

    try {
      const { error } = await supabase
        .from("training_sessions")
        .delete()
        .in(
          "id",
          sessions.map((session) => session.id)
        );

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
    <div className="mb-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="text-base font-bold text-gray-900 sm:text-lg">
        {date}
      </div>

      {(groupVolume > 0 || groupStats.setCount > 0) && (
        <div className="mt-2">
          <DailyTrainingSummary volume={groupVolume} stats={groupStats} />
        </div>
      )}

      {mergedExercises.length === 0 && (
        <div className="mt-2 text-sm text-gray-500">
          種目の記録がありません。
        </div>
      )}

      {mergedExercises.map((exercise, exerciseIndex) => {
        // 「↑」「↓」はトレーナーの場合だけ描画する（会員にはこのボタン自体が出力されない）。
        // 種目が1つだけの日は動かす先が無いので出さない
        const moveButtons =
          canManage && mergedExercises.length > 1 ? (
            <MoveExerciseButtons
              name={exercise.exerciseName}
              isFirst={exerciseIndex === 0}
              isLast={exerciseIndex === mergedExercises.length - 1}
              disabled={moving || isRefreshing}
              onMove={(direction) =>
                handleMoveExercise(exercise.exerciseName, direction)
              }
            />
          ) : undefined;

        // 「ストレッチ」「会話」は筋トレ種目ではないため、セット・重量・回数・
        // 種目総重量は表示せず、種目名とメモだけを表示する。
        // メモは同名種目がまとめられた際に重複しないよう、内容が同じものはまとめる。
        if (isNonSetActivity(exercise.exerciseName)) {
          const uniqueNotes = Array.from(new Set(exercise.notes));
          return (
            <div key={exercise.exerciseName} style={{ marginTop: "12px" }}>
              <ExerciseHeading
                parts={[]}
                name={exercise.exerciseName}
                actions={moveButtons}
              />
              {uniqueNotes.map((note, index) => (
                <div key={index} style={{ marginTop: "4px", color: "#555" }}>
                  メモ：{note}
                </div>
              ))}
            </div>
          );
        }

        // 「ウォームアップ」は5種目の名前と回数を縦に並べる（重量・種目総重量は出さない。124章）
        if (isWarmupActivity(exercise.exerciseName)) {
          return (
            <div key={exercise.exerciseName} style={{ marginTop: "12px" }}>
              {/* 保存されている種目名は「ウォームアップ」のまま、表示名だけ変える（125章） */}
              <ExerciseHeading
                parts={[]}
                name={exerciseDisplayName(exercise.exerciseName)}
                actions={moveButtons}
              />
              <ul style={{ marginTop: "4px", padding: 0, listStyle: "none" }}>
                {exercise.sets.map((set) => (
                  <li key={set.key} style={{ display: "flex", columnGap: "8px", marginTop: "2px" }}>
                    <span style={{ width: "6.5em", flexShrink: 0 }}>
                      {warmupItemName(set.setNumber) ?? `${set.setNumber}番目`}
                    </span>
                    <span>{set.reps}回</span>
                  </li>
                ))}
              </ul>
              {exercise.notes.map((note, index) => (
                <div key={index} style={{ marginTop: "4px", color: "#555" }}>
                  メモ：{note}
                </div>
              ))}
            </div>
          );
        }

        return (
          <div key={exercise.exerciseName} style={{ marginTop: "12px" }}>
            {/* 部位ラベルは種目名の左側（例：［胸］ベンチプレス） */}
            <ExerciseHeading
              parts={bodyPartsByExerciseName[exercise.exerciseName] ?? []}
              name={exercise.exerciseName}
              actions={moveButtons}
            />
            <ul style={{ marginTop: "4px", padding: 0, listStyle: "none" }}>
              {exercise.sets.map((set, index) => (
                <li
                  key={set.key}
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    columnGap: "8px",
                    marginTop: "2px",
                  }}
                >
                  <span style={SET_ROW_COLUMN.number}>{index + 1}セット目：</span>
                  {/* 自重のセットは「自重」とだけ表示し、換算用の数値は出さない */}
                  <span style={SET_ROW_COLUMN.weight}>
                    {set.bodyweight_conversion_kg !== null
                      ? BODYWEIGHT_WEIGHT_LABEL
                      : `${set.weight ?? "-"} kg`}
                  </span>
                  <span style={SET_ROW_COLUMN.reps}>× {set.reps}回</span>
                  {/* 計算の説明と備考。入力があるものだけ、残りの幅に並べる */}
                  <span
                    style={{
                      flex: "1 1 14em",
                      minWidth: 0,
                      display: "flex",
                      flexWrap: "wrap",
                      columnGap: "8px",
                      color: "#555",
                    }}
                  >
                    {/* アシストチンニングの計算の根拠（スタック重量を入力したセットだけ） */}
                    {set.stackWeight !== null && set.bodyWeight !== null && (
                      <span>
                        （体重 {set.bodyWeight} kg − スタック {set.stackWeight} kg）
                      </span>
                    )}
                    {/* 自重の計算の根拠。換算重量は保存値を出し、再計算しない */}
                    {set.bodyweight_conversion_kg !== null && (
                      <span>
                        {formatBodyweightBasis(
                          set.bodyweight_conversion_kg,
                          bodyWeightOnDate
                        )}
                      </span>
                    )}
                    {/* セットごとのメモ（入力があるセットだけ。トレーナー・会員とも表示） */}
                    {set.memo && (
                      <span style={{ overflowWrap: "anywhere" }}>（{set.memo}）</span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            <div
              style={{ marginTop: "4px", fontWeight: "bold", color: "#333" }}
            >
              種目総重量：
              {formatVolume(
                calculateExerciseVolume(toVolumeSets(exercise.sets))
              )}{" "}
              kg
            </div>
            {exercise.notes.map((note, index) => (
              <div key={index} style={{ marginTop: "4px", color: "#555" }}>
                メモ：{note}
              </div>
            ))}
          </div>
        );
      })}

      {sessions.map((session) => (
        <TrainingSessionCard
          key={session.id}
          session={session}
          memberId={memberId}
        />
      ))}

      {/* スタッフ専用メモはトレーナーの場合だけ描画する（会員にはこのJSX自体が出力されない）。
          同じ日に記録が複数あっても入力欄は1つにまとめ、いちばん古い記録（記録1）に保存する。
          記録2以降の既存メモは削除せずDBに残し、ここでは読むだけで表示する */}
      {canManage && sessions.length > 0 && (
        <>
          <TrainingSessionStaffNote
            key={sessions[0].id}
            sessionId={sessions[0].id}
            initialNotes={staffNotesBySessionId?.[sessions[0].id] ?? null}
            loadFailed={staffNotesBySessionId === null}
            label="スタッフ専用メモ"
          />
          {staffNotesBySessionId !== null &&
            sessions.slice(1).map((session, index) => {
              const note = staffNotesBySessionId[session.id];
              if (!note || !note.trim()) {
                return null;
              }
              return (
                <div
                  key={session.id}
                  className="mt-2 rounded-xl border border-red-100 bg-red-50/20 p-3 text-sm text-gray-700"
                >
                  <div className="text-xs font-bold text-gray-500">
                    以前のスタッフ専用メモ（記録{index + 2}・読むだけ）
                  </div>
                  <div className="mt-1 whitespace-pre-wrap">{note}</div>
                </div>
              );
            })}
        </>
      )}

      {canManage && (
        <div className="mt-4 flex gap-3 border-t border-gray-100 pt-4">
          <a
            href={`/members/${memberId}/training-sessions/date/${encodeURIComponent(
              date
            )}/edit`}
            className="flex h-10 items-center justify-center rounded-xl border border-[#2563eb] px-4 text-sm font-bold text-[#2563eb] no-underline transition-colors hover:bg-[#eaf1ff]"
          >
            編集
          </a>

          <button
            type="button"
            onClick={handleDeleteAll}
            disabled={deleting}
            className="flex h-10 items-center justify-center rounded-xl border border-red-200 bg-white px-4 text-sm font-bold text-red-700 transition-colors hover:bg-red-50 disabled:cursor-default disabled:opacity-60"
          >
            {deleting ? "削除中..." : "削除"}
          </button>
        </div>
      )}

      {message && (
        <div className="mt-2 text-sm font-medium text-red-700">{message}</div>
      )}
    </div>
  );
}
