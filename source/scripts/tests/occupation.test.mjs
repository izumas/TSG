// ご来店カードの職業の保存・読み込みのテスト
// 実行：node --test "scripts/tests/*.test.mjs"

import { test } from "node:test";
import assert from "node:assert/strict";
import { formatOccupation, parseOccupation, needsFreeText } from "../../src/lib/occupation.ts";

const sel = (category, detail = "", freeText = "") => ({ category, detail, freeText });

test("保存する文字の作り方", () => {
  assert.equal(formatOccupation(sel("")), null);
  assert.equal(formatOccupation(sel("大学生")), "大学生");
  assert.equal(formatOccupation(sel("会社員", "事務職")), "会社員（事務職）");
  assert.equal(formatOccupation(sel("会社員")), "会社員");
  assert.equal(formatOccupation(sel("医療関係", "その他", " 薬剤師 ")), "医療関係（薬剤師）");
  assert.equal(formatOccupation(sel("医療関係", "その他", "")), "医療関係");
  assert.equal(formatOccupation(sel("その他", "", "農業")), "その他（農業）");
  assert.equal(formatOccupation(sel("その他")), "その他");
});

test("保存済みの文字の読み込み（作った文字が元に戻る）", () => {
  for (const s of [sel("大学生"), sel("会社員", "事務職"), sel("医療関係", "その他", "薬剤師"), sel("その他", "", "農業"), sel("主婦・主夫"), sel("会社役員"), sel("公務員")]) {
    assert.deepEqual(parseOccupation(formatOccupation(s)), s);
  }
  assert.deepEqual(parseOccupation(null), sel(""));
});

test("以前の保存データは「その他」の自由入力として残す", () => {
  assert.deepEqual(parseOccupation("エンジニア"), sel("その他", "", "エンジニア"));
  assert.deepEqual(parseOccupation("大学生（3年）"), sel("その他", "", "大学生（3年）"));
});

test("自由入力欄を出す条件", () => {
  assert.equal(needsFreeText(sel("その他")), true);
  assert.equal(needsFreeText(sel("会社員", "その他")), true);
  assert.equal(needsFreeText(sel("会社員", "事務職")), false);
  assert.equal(needsFreeText(sel("大学生")), false);
});
