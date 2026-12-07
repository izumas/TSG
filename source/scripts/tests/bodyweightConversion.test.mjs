// 自重トレーニングの重量換算のテスト
// 実行：node --test "scripts/tests/*.test.mjs"

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bodyweightConversionKgFromWeight,
  bodyweightSetColumns,
  calculateDailyStats,
  findBodyWeightOnOrBefore,
  formatBodyweightBasis,
  formatPreviousWeight,
  getBodyweightSaveProblem,
  isBodyweightSet,
  needsBodyweightConversion,
  toVolumeInputExercises,
  toVolumeInputSets,
} from "../../src/lib/bodyweightConversion.ts";
import {
  calculateExerciseVolume,
  calculateSessionVolume,
  toVolumeSets,
} from "../../src/lib/trainingVolume.ts";

const bw = (reps, saved) => ({
  weight: "自重",
  reps,
  ...(saved ? { savedBodyweightKg: saved } : {}),
});
const isNonSet = (name) => name === "ストレッチ" || name === "会話";

test("体重から換算重量：5段階と境界の値", () => {
  const cases = [
    [40, 10],
    [54.9, 10],
    [54.99, 10],
    [55, 15],
    [69.9, 15],
    [70, 20],
    [84.9, 20],
    [85, 25],
    [99.9, 25],
    [100, 30],
    [130, 30],
  ];
  for (const [weight, kg] of cases) {
    assert.equal(bodyweightConversionKgFromWeight(weight), kg, `体重${weight}kg`);
  }
});

test("体重から換算重量：0以下・数値でないときは決めない", () => {
  assert.equal(bodyweightConversionKgFromWeight(0), null);
  assert.equal(bodyweightConversionKgFromWeight(-60), null);
  assert.equal(bodyweightConversionKgFromWeight(Number.NaN), null);
});

test("総重量：自重10回×3セットは 換算重量×30", () => {
  const sets = [bw("10"), bw("10"), bw("10")];
  for (const [weight, total] of [
    [54.9, 300],
    [55, 450],
    [70, 600],
    [85, 750],
    [100, 900],
  ]) {
    const kg = String(bodyweightConversionKgFromWeight(weight));
    assert.equal(calculateExerciseVolume(toVolumeInputSets(sets, kg)), total, `体重${weight}kg`);
  }
});

test("総重量：通常のセットは今までどおり", () => {
  const sets = [{ weight: "40", reps: "10" }, { weight: "", reps: "5" }];
  assert.equal(calculateExerciseVolume(toVolumeInputSets(sets, "15")), 400);
});

test("総重量：換算重量が決まらなければ勝手に当てはめない", () => {
  assert.equal(calculateExerciseVolume(toVolumeInputSets([bw("10")], "")), 0);
  assert.equal(needsBodyweightConversion([{ exerciseName: "懸垂", sets: [bw("10")] }], ""), true);
  assert.equal(needsBodyweightConversion([{ exerciseName: "懸垂", sets: [bw("10")] }], "15"), false);
});

test("過去の記録：保存時の換算重量を使い、体重が変わっても再計算しない", () => {
  assert.equal(calculateExerciseVolume(toVolumeInputSets([bw("10", "10")], "30")), 100);
  assert.equal(calculateExerciseVolume(toVolumeInputSets([bw("10", "10")], "")), 100);
  assert.equal(needsBodyweightConversion([{ exerciseName: "懸垂", sets: [bw("10", "10")] }], ""), false);
  // 保存済みの行から読むとき
  const saved = [
    { weight: null, reps: 10, bodyweight_conversion_kg: 10 },
    { weight: 40, reps: 10, bodyweight_conversion_kg: null },
    { weight: 40, reps: 5 },
  ];
  assert.equal(calculateExerciseVolume(toVolumeSets(saved)), 100 + 400 + 200);
});

test("1日の総重量：自重と通常を合わせる", () => {
  const exercises = [
    { exerciseName: "懸垂", sets: [bw("10"), bw("8")] },
    { exerciseName: "ベンチプレス", sets: [{ weight: "40", reps: "10" }] },
  ];
  assert.equal(calculateSessionVolume(toVolumeInputExercises(exercises, "10")), 180 + 400);
});

test("保存する列：通常のセットには足さない。保存済みの値はそのまま", () => {
  assert.deepEqual(bodyweightSetColumns({ weight: "40" }, "10"), {});
  assert.deepEqual(bodyweightSetColumns({ weight: "" }, "10"), {});
  assert.deepEqual(bodyweightSetColumns({ weight: "自重" }, "15"), { bodyweight_conversion_kg: 15 });
  assert.deepEqual(
    bodyweightSetColumns({ weight: "自重", savedBodyweightKg: "10" }, "30"),
    { bodyweight_conversion_kg: 10 }
  );
});

test("保存の確認：自重が無ければ止めない", () => {
  const normal = [{ exerciseName: "ベンチプレス", sets: [{ weight: "40", reps: "10" }] }];
  for (const status of ["missing", "failed", "loading", "ready"]) {
    assert.equal(getBodyweightSaveProblem(normal, "", status, "none"), null);
  }
});

test("保存の確認：換算重量が決まらない自重のセットは保存できない", () => {
  const ex = [{ exerciseName: "懸垂", sets: [bw("10")] }];
  assert.match(getBodyweightSaveProblem(ex, "", "ready", "none"), /この日以前の体重記録がありません/);
  assert.match(getBodyweightSaveProblem(ex, "", "ready", "loading"), /確認しています/);
  assert.match(getBodyweightSaveProblem(ex, "", "ready", "failed"), /読み込めません/);
  assert.match(getBodyweightSaveProblem(ex, "15", "failed", "found"), /準備/);
  assert.match(getBodyweightSaveProblem(ex, "15", "loading", "found"), /準備/);
  assert.equal(getBodyweightSaveProblem(ex, "15", "ready", "found"), null);
});

test("保存の確認：保存済みの自重のセットは、体重記録が無くても保存し直せる", () => {
  const ex = [{ exerciseName: "懸垂", sets: [bw("10", "15")] }];
  assert.equal(getBodyweightSaveProblem(ex, "", "ready", "none"), null);
});

test("表示：自重には換算用の数値を出さない", () => {
  assert.equal(isBodyweightSet("自重"), true);
  assert.equal(isBodyweightSet("10"), false);
  assert.equal(formatPreviousWeight({ weight: null, isBodyweight: true }), "自重");
  assert.equal(formatPreviousWeight({ weight: 40, isBodyweight: false }), "40kg");
  assert.equal(formatPreviousWeight({ weight: null, isBodyweight: false }), "-kg");
});

test("計算説明の体重：その日以前で最新。未来の測定値は使わない", () => {
  const history = [
    { measurement_date: "2026-11-05", weight: 90 },
    { measurement_date: "2026-10-01", weight: 87.7 },
    { measurement_date: "2026-09-01", weight: 60 },
  ];
  assert.equal(findBodyWeightOnOrBefore(history, "2026-11-05"), 90);
  assert.equal(findBodyWeightOnOrBefore(history, "2026-11-04"), 87.7);
  assert.equal(findBodyWeightOnOrBefore(history, "2026-10-01"), 87.7);
  assert.equal(findBodyWeightOnOrBefore(history, "2026-08-31"), null);
  assert.equal(findBodyWeightOnOrBefore([], "2026-11-05"), null);
});

test("計算説明：体重と保存した換算重量が一致するときだけ体重を出す", () => {
  assert.equal(formatBodyweightBasis(25, 87.7), "（体重87.7kg → 換算25kg）");
  assert.equal(formatBodyweightBasis(15, 55), "（体重55kg → 換算15kg）");
  assert.equal(formatBodyweightBasis(25, 87.66), "（体重87.7kg → 換算25kg）");
});

test("計算説明：保存値を優先し、復元できない体重は推測しない", () => {
  // 手動設定の時代の値や、後から測定値が変わった場合
  assert.equal(formatBodyweightBasis(15, 87.7), "（換算15kg）");
  assert.equal(formatBodyweightBasis(25, null), "（換算25kg）");
});

test("種目数・セット数：空の入力行は数えない", () => {
  const empty = { weight: "", reps: "", memo: "" };
  const stats = calculateDailyStats(
    [
      { exerciseName: "懸垂", sets: [bw("10"), bw("8"), empty, empty] },
      { exerciseName: "ベンチプレス", sets: [{ weight: "40", reps: "10", memo: "" }, empty] },
      { exerciseName: "スクワット", sets: [empty, empty] },
      { exerciseName: "", sets: [{ weight: "40", reps: "10", memo: "" }] },
    ],
    isNonSet
  );
  assert.deepEqual(stats, { exerciseCount: 2, setCount: 3 });
});

test("種目数・セット数：同じ種目は1種目、ストレッチ・会話は数えない", () => {
  const stats = calculateDailyStats(
    [
      { exerciseName: "懸垂", sets: [{ weight: "自重", reps: "10" }] },
      { exerciseName: "懸垂", sets: [{ weight: "自重", reps: "8" }] },
      { exerciseName: "ストレッチ", sets: [{ weight: "", reps: "0" }] },
      { exerciseName: "会話", sets: [{ weight: "", reps: "0" }] },
    ],
    isNonSet
  );
  assert.deepEqual(stats, { exerciseCount: 1, setCount: 2 });
});

test("種目数・セット数：何も入力していなければ0", () => {
  assert.deepEqual(calculateDailyStats([], isNonSet), { exerciseCount: 0, setCount: 0 });
});
