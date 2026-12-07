// ご来店カードの回答の読み替え・紹介者の表示のテスト
// 実行：node --test "scripts/tests/*.test.mjs"

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DESIRED_BODY_PART_ALIASES,
  REFERRER_RELATION_OPTIONS,
  VISIT_PURPOSE_ALIASES,
  formatReferrerRelation,
  referrerDetailToSave,
  getUnlistedAnswers,
  normalizeVisitCardList,
} from "../../src/lib/visitCardAnswers.ts";

test("名前を変えた選択肢の以前の保存値を読み替える", () => {
  assert.deepEqual(
    normalizeVisitCardList(["脂肪減少（痩身）", "健康維持・増進"], VISIT_PURPOSE_ALIASES),
    ["脂肪減少", "健康維持・増進"]
  );
  assert.deepEqual(normalizeVisitCardList(["筋肥大（肥身）", "筋肥大"], VISIT_PURPOSE_ALIASES), ["筋肥大"]);
  assert.deepEqual(normalizeVisitCardList(["尻部", "上腕"], DESIRED_BODY_PART_ALIASES), ["臀部", "上腕"]);
  assert.deepEqual(normalizeVisitCardList(null, VISIT_PURPOSE_ALIASES), []);
});

test("外した選択肢の過去の回答は「以前の回答」になる", () => {
  assert.deepEqual(getUnlistedAnswers(["腹部", "上腕"], ["全身", "腹部"]), ["上腕"]);
});

test("紹介者の表示", () => {
  assert.equal(formatReferrerRelation(null, null), null);
  assert.equal(formatReferrerRelation("友人", null), "友人");
  assert.equal(formatReferrerRelation("家族", "父親"), "家族（父親）");
  assert.equal(formatReferrerRelation("家族", null), "家族");
  assert.equal(formatReferrerRelation("親戚", " 叔父 "), "親戚（叔父）");
  assert.equal(formatReferrerRelation("その他", " 同僚 "), "その他（同僚）");
  assert.equal(formatReferrerRelation("その他", ""), "その他");
  assert.equal(formatReferrerRelation("昔の選択肢", null), "昔の選択肢");
});

test("紹介者の詳細の保存：詳細の無い紹介者では残さない", () => {
  assert.equal(referrerDetailToSave("家族", "母親"), "母親");
  assert.equal(referrerDetailToSave("親戚", " いとこ "), "いとこ");
  assert.equal(referrerDetailToSave("友人", "父親"), null);  assert.equal(referrerDetailToSave("親戚", "  "), null);
});

test("紹介者の並び順", () => {
  assert.deepEqual(REFERRER_RELATION_OPTIONS.map((o) => o.label), ["家族", "親戚", "婚約者", "彼氏", "彼女", "同居人", "友人", "その他"]);
});
