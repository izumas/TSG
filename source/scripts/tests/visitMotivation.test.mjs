// ご来店カードの来店動機・来店目的（設定データから動く処理）のテスト
// 実行：node --test "scripts/tests/*.test.mjs"

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  VISIT_MOTIVATION_CONFIG,
  VISIT_PURPOSE_CONFIG,
  getUnlistedVisitMotivations,
  getVisitMotivationItems,
  groupVisitMotivation,
  isGroupSelected,
  toggleGroup,
  toggleGroupOption,
} from "../../src/lib/visitMotivation.ts";

const motivationGroup = (label) => VISIT_MOTIVATION_CONFIG.find((e) => e.type === "group" && e.label === label);

test("1段目は親項目と通常の選択肢だけ（設定の順）", () => {
  assert.deepEqual(getVisitMotivationItems(VISIT_MOTIVATION_CONFIG).map((e) => e.label), [
    "体型変化", "筋トレ効果向上", "スポーツパフォーマンス向上", "運動不足解消", "未病対策", "その他",
  ]);
  assert.deepEqual(getVisitMotivationItems(VISIT_PURPOSE_CONFIG).map((e) => e.label), [
    "脂肪減少", "筋肥大", "健康維持・増進", "未病対策", "その他",
  ]);
});

test("親項目を選ぶ・中を選ぶ・親項目を外すと中も外れる", () => {
  const g = motivationGroup("体型変化");
  let s = toggleGroup(g, ["運動不足解消"]);
  assert.deepEqual(s, ["運動不足解消", "体型変化"]);
  assert.equal(isGroupSelected(g, s), true);
  s = toggleGroupOption(g, "体形変化（痩身）", s);
  s = toggleGroupOption(g, "体形変化（肥身）", s);
  assert.deepEqual(s, ["運動不足解消", "体型変化", "体形変化（痩身）", "体形変化（肥身）"]);
  s = toggleGroupOption(g, "体形変化（肥身）", s);
  assert.deepEqual(s, ["運動不足解消", "体型変化", "体形変化（痩身）"]);
  assert.deepEqual(toggleGroup(g, s), ["運動不足解消"]);
});

test("83〜87章の保存データ（親項目の id が無く中だけ）でも親項目が選ばれた状態になる", () => {
  const g = motivationGroup("未病対策");
  assert.equal(isGroupSelected(g, ["未病対策（健康維持）"]), true);
  assert.deepEqual(toggleGroupOption(g, "未病対策（認知症予防）", ["未病対策（健康維持）"]), [
    "未病対策（健康維持）", "未病対策", "未病対策（認知症予防）",
  ]);
});

test("以前の形（親項目全体の回答）：親項目が選ばれた状態で、以前の回答としても残り、中を選ぶと置き換わる", () => {
  const g = motivationGroup("体型変化");
  const saved = ["体形変化（痩身・肥身）", "筋トレ効果向上", "運動不足解消"];
  assert.equal(isGroupSelected(g, saved), true);
  assert.deepEqual(getUnlistedVisitMotivations(saved, VISIT_MOTIVATION_CONFIG), ["体形変化（痩身・肥身）"]);
  assert.deepEqual(groupVisitMotivation(saved), saved);
  assert.deepEqual(toggleGroupOption(g, "体形変化（痩身）", saved), [
    "筋トレ効果向上", "運動不足解消", "体型変化", "体形変化（痩身）",
  ]);
  assert.deepEqual(toggleGroup(g, saved), ["筋トレ効果向上", "運動不足解消"]);
});

test("表示：親項目と中をまとめる。中が無ければ親項目だけ", () => {
  assert.deepEqual(
    groupVisitMotivation(["体型変化", "体形変化（肥身）", "運動不足解消", "体形変化（痩身）", "未病対策"]),
    ["体型変化（痩身・肥身）", "運動不足解消", "未病対策"]
  );
  assert.deepEqual(groupVisitMotivation(["未病対策（健康維持）", "未病対策（認知症予防）"]), ["未病対策（認知症予防・健康維持）"]);
  assert.deepEqual(groupVisitMotivation(null), []);
});

test("来店目的：以前の「未病対策」だけの回答は、そのまま親項目を選んだ状態", () => {
  const g = VISIT_PURPOSE_CONFIG.find((e) => e.type === "group");
  assert.equal(isGroupSelected(g, ["未病対策", "筋肥大"]), true);
  assert.deepEqual(getUnlistedVisitMotivations(["未病対策", "筋肥大"], VISIT_PURPOSE_CONFIG), []);
  assert.deepEqual(groupVisitMotivation(["未病対策", "未病対策（健康維持）"], VISIT_PURPOSE_CONFIG), ["未病対策（健康維持）"]);
});

test("名称変更・削除（retired）・追加は設定だけで反映", () => {
  const renamed = VISIT_MOTIVATION_CONFIG.map((e) =>
    e.type === "option" && e.id === "運動不足解消" ? { ...e, label: "運動不足の解消" } : e
  );
  assert.deepEqual(groupVisitMotivation(["運動不足解消"], renamed), ["運動不足の解消"]);

  const retired = VISIT_MOTIVATION_CONFIG.map((e) => (e.type === "option" && e.id === "筋トレ効果向上" ? { ...e, retired: true } : e));
  assert.equal(getVisitMotivationItems(retired).some((e) => e.id === "筋トレ効果向上"), false);
  assert.deepEqual(groupVisitMotivation(["筋トレ効果向上"], retired), ["筋トレ効果向上"]);
  assert.deepEqual(getUnlistedVisitMotivations(["筋トレ効果向上"], retired), ["筋トレ効果向上"]);

  const added = [...VISIT_MOTIVATION_CONFIG.slice(0, -1), { type: "option", id: "姿勢改善", label: "姿勢改善" }, VISIT_MOTIVATION_CONFIG.at(-1)];
  assert.deepEqual(getVisitMotivationItems(added).slice(-2).map((e) => e.id), ["姿勢改善", "その他"]);
});
