// 「ウォームアップ」専用入力のテスト（124章）
// 実行：node --test "scripts/tests/*.test.mjs"

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  WARMUP_DISPLAY_NAME,
  WARMUP_ITEMS,
  defaultWarmupReps,
  exerciseDisplayName,
  getWarmupSaveProblem,
  isWarmupActivity,
  warmupItemName,
  warmupRepsFromSavedSets,
  warmupSetsToSave,
} from "../../src/lib/warmup.ts";
import {
  calculateDailyStats,
  toVolumeInputExercises,
} from "../../src/lib/bodyweightConversion.ts";
import { calculateSessionVolume, toVolumeSets } from "../../src/lib/trainingVolume.ts";
import { buildBodyPartsByDate } from "../../src/lib/trainingDayOrder.ts";

const isNonSetActivity = (name) => name === "ストレッチ" || name === "会話";
const set = (weight, reps) => ({ weight, reps, memo: "", stackWeight: "" });

test("5種目と初期回数（縦に5行・この順番）", () => {
  assert.deepEqual(
    WARMUP_ITEMS.map((item) => item.name),
    ["尻前後", "尻左右", "尻左回転", "尻右回転", "尻ジャンプ"]
  );
  assert.deepEqual(defaultWarmupReps(), ["10", "10", "5", "5", "20"]);
  assert.equal(isWarmupActivity("ウォームアップ"), true);
  assert.equal(isWarmupActivity("ストレッチ"), false);
});

test("保存：変更した回数を種目の番号のまま保存。空欄の種目は保存しない。重量は空欄", () => {
  assert.deepEqual(warmupSetsToSave(["12", "10", "", "5", "25"]), [
    { set_number: 1, reps: 12, weight: null, memo: null },
    { set_number: 2, reps: 10, weight: null, memo: null },
    { set_number: 4, reps: 5, weight: null, memo: null },
    { set_number: 5, reps: 25, weight: null, memo: null },
  ]);
});

test("保存済みの記録から5行の回数に戻す・種目名を引く", () => {
  const saved = [
    { set_number: 5, reps: 25 },
    { set_number: 1, reps: 12 },
    { set_number: 4, reps: 5 },
  ];
  assert.deepEqual(warmupRepsFromSavedSets(saved), ["12", "", "", "5", "25"]);
  assert.equal(warmupItemName(1), "尻前後");
  assert.equal(warmupItemName(5), "尻ジャンプ");
  assert.equal(warmupItemName(6), null);
});

test("入力チェック", () => {
  assert.equal(getWarmupSaveProblem(defaultWarmupReps()), null);
  assert.match(getWarmupSaveProblem(["", "", "", "", ""]), /1つ以上/);
  assert.match(getWarmupSaveProblem(["10", "abc", "", "", ""]), /整数/);
  assert.match(getWarmupSaveProblem(["1.5", "", "", "", ""]), /整数/);
});

test("総重量に加算しない（入力中・保存済みとも0kg）。通常の種目・自重はこれまでどおり", () => {
  const exercises = [
    { exerciseName: "ウォームアップ", sets: defaultWarmupReps().map((r) => set("", r)) },
    { exerciseName: "ベンチプレス", sets: [set("60", "10")] },
    { exerciseName: "腕立て伏せ", sets: [set("自重", "10")] },
  ];
  assert.equal(calculateSessionVolume(toVolumeInputExercises(exercises, "15")), 600 + 150);
  const saved = warmupSetsToSave(defaultWarmupReps()).map((s) => ({ ...s, bodyweight_conversion_kg: null }));
  assert.equal(calculateSessionVolume([{ sets: toVolumeSets(saved) }]), 0);
  // 実施種目数・セット数には含める（ウォームアップ1種目・5セット）
  assert.deepEqual(calculateDailyStats(exercises, isNonSetActivity), { exerciseCount: 3, setCount: 7 });
});

test("表示名：ウォームアップだけ「バランスボールウォームアップ」。保存する名前・ほかの種目はそのまま", () => {
  assert.equal(WARMUP_DISPLAY_NAME, "バランスボールウォームアップ");
  assert.equal(exerciseDisplayName("ウォームアップ"), "バランスボールウォームアップ");
  assert.equal(exerciseDisplayName("ベンチプレス"), "ベンチプレス");
  assert.equal(exerciseDisplayName("ストレッチ"), "ストレッチ");
  assert.equal(exerciseDisplayName(""), "");
  assert.equal(isWarmupActivity("ウォームアップ"), true);
});

test("カレンダー：ウォームアップは部位に出さない（members/[id]/page.tsx と同じ部位の決め方）", () => {
  const sessions = [
    {
      id: "a",
      training_date: "2026-11-10",
      training_session_exercises: [
        { exercise_name: "ウォームアップ", order_index: 0, day_order: null },
        { exercise_name: "ベンチプレス", order_index: 1, day_order: null },
        { exercise_name: "ストレッチ", order_index: 2, day_order: null },
      ],
    },
    {
      id: "b",
      training_date: "2026-11-11",
      training_session_exercises: [{ exercise_name: "ウォームアップ", order_index: 0, day_order: null }],
    },
  ];
  const parts = buildBodyPartsByDate(sessions, (name) =>
    isWarmupActivity(name) ? [] : isNonSetActivity(name) ? [name] : name === "ベンチプレス" ? ["胸"] : []
  );
  assert.deepEqual(parts["2026-11-10"], ["胸", "ストレッチ"]);
  // ウォームアップだけの日は部位なし（来店マークは来店記録から出るため消えない）
  assert.equal(parts["2026-11-11"], undefined);
});
