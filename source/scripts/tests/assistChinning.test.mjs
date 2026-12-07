// アシストチンニングの挙上重量の計算のテスト
// 実行：node --test "scripts/tests/*.test.mjs"

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyMeasuredBodyWeight,
  assistSetColumns,
  calculateAssistedWeight,
  getAssistSetProblem,
  isAssistChinning,
  recalculateAssistSets,
  savedAssistBodyWeight,
} from "../../src/lib/assistChinning.ts";

const exercise = (overrides = {}) => ({
  exerciseName: "アシストチンニング",
  assistBodyWeight: "",
  assistBodyWeightSource: "auto",
  sets: [{ weight: "", stackWeight: "25" }],
  ...overrides,
});

test("対象はアシストチンニングだけ", () => {
  assert.equal(isAssistChinning("アシストチンニング"), true);
  assert.equal(isAssistChinning("ｱｼｽﾄﾁﾝﾆﾝｸﾞ"), true);
  assert.equal(isAssistChinning("アシスト チンニング"), true);
  assert.equal(isAssistChinning("チンニング"), false);
  assert.equal(isAssistChinning("アシストディップス"), false);
  assert.equal(isAssistChinning(""), false);
});

test("重量＝体重−スタック重量。小数にも対応し、誤差を残さない", () => {
  assert.equal(calculateAssistedWeight("70", "25"), "45");
  assert.equal(calculateAssistedWeight("65.5", "22.5"), "43");
  assert.equal(calculateAssistedWeight("60.3", "10.1"), "50.2");
  assert.equal(calculateAssistedWeight("72.35", "10"), "62.35");
  assert.equal(calculateAssistedWeight("70", "0"), "70");
  assert.equal(calculateAssistedWeight("70", "70"), "0");
});

test("計算できないときは重量を空欄にする", () => {
  assert.equal(calculateAssistedWeight("", "25"), "");
  assert.equal(calculateAssistedWeight("70", ""), "");
  assert.equal(calculateAssistedWeight("70", "80"), "");
  assert.equal(calculateAssistedWeight("70", "-1"), "");
  assert.equal(calculateAssistedWeight("0", "0"), "");
});

test("保存前の確認：DBの制限と同じ内容で止める", () => {
  assert.equal(getAssistSetProblem("", ""), null);
  assert.equal(getAssistSetProblem("70", "25"), null);
  assert.equal(getAssistSetProblem("70", "70"), null);
  assert.equal(getAssistSetProblem("", "25"), "bodyMissing");
  assert.equal(getAssistSetProblem("0", "25"), "bodyInvalid");
  assert.equal(getAssistSetProblem("-60", "25"), "bodyInvalid");
  assert.equal(getAssistSetProblem("70", "-1"), "stackInvalid");
  assert.equal(getAssistSetProblem("70", "abc"), "stackInvalid");
  assert.equal(getAssistSetProblem("70", "71"), "stackTooLarge");
});

test("体重の変更：スタック重量のないセットの重量は変えない", () => {
  const sets = recalculateAssistSets(
    [
      { weight: "45", stackWeight: "25" },
      { weight: "50", stackWeight: "" },
    ],
    "72"
  );
  assert.equal(sets[0].weight, "47");
  assert.equal(sets[1].weight, "50");
});

test("測定値の反映：測定値に追従する種目だけ", () => {
  const auto = exercise();
  const manual = exercise({ assistBodyWeight: "80", assistBodyWeightSource: "manual" });
  const saved = exercise({ assistBodyWeight: "68", assistBodyWeightSource: "saved" });
  const other = { ...exercise({ exerciseName: "ベンチプレス" }) };

  const result = applyMeasuredBodyWeight([auto, manual, saved, other], "70");

  assert.equal(result[0].assistBodyWeight, "70");
  assert.equal(result[0].sets[0].weight, "45");
  assert.equal(result[1], manual);
  assert.equal(result[2], saved);
  assert.equal(result[3], other);
});

test("測定値の反映：変更がなければ同じ配列を返す（繰り返し更新しない）", () => {
  const list = [exercise({ assistBodyWeight: "70" })];
  assert.equal(applyMeasuredBodyWeight(list, "70"), list);
});

test("保存する列：ほかの種目や列が無いときは何も足さない", () => {
  assert.deepEqual(assistSetColumns(false, "70", "25"), {});
  assert.deepEqual(assistSetColumns(true, "70", "25"), {
    assist_stack_weight: 25,
    assist_body_weight: 70,
  });
  // スタック重量のないセットには、体重の根拠も残さない
  assert.deepEqual(assistSetColumns(true, "70", ""), {
    assist_stack_weight: null,
    assist_body_weight: null,
  });
  assert.deepEqual(assistSetColumns(true, "65.5", "22.5"), {
    assist_stack_weight: 22.5,
    assist_body_weight: 65.5,
  });
});

test("再表示：保存された体重を取り出す", () => {
  assert.equal(
    savedAssistBodyWeight([{ assist_body_weight: null }, { assist_body_weight: 68.5 }]),
    "68.5"
  );
  assert.equal(savedAssistBodyWeight([{ assist_body_weight: null }]), "");
  // SQLの実行前は列が無い
  assert.equal(savedAssistBodyWeight([{}]), "");
});
