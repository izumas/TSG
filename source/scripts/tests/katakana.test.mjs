// ひらがな→カタカナ変換のテスト
// 実行：node --test "scripts/tests/*.test.mjs"

import { test } from "node:test";
import assert from "node:assert/strict";
import { hiraganaToKatakana } from "../../src/lib/katakana.ts";

test("ひらがなをカタカナに", () => {
  assert.equal(hiraganaToKatakana("さとうはなこ"), "サトウハナコ");
  assert.equal(hiraganaToKatakana("すずきいちろう"), "スズキイチロウ");
  assert.equal(hiraganaToKatakana("ぁゃっゔー"), "ァャッヴー");
});

test("カタカナ・英数字・漢字はそのまま", () => {
  assert.equal(hiraganaToKatakana("サトウハナコ"), "サトウハナコ");
  assert.equal(hiraganaToKatakana("ヤマダT"), "ヤマダT");
  assert.equal(hiraganaToKatakana("やまだT"), "ヤマダT");
  assert.equal(hiraganaToKatakana("山田たろう"), "山田タロウ");
  assert.equal(hiraganaToKatakana(""), "");
});
