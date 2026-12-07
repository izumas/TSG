// 会員のパスワードの決まりのテスト
// 実行：node --test "scripts/tests/*.test.mjs"

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PASSWORD_MIN_LENGTH,
  PASSWORD_MAX_LENGTH,
  validateNewPassword,
} from "../../src/lib/auth/passwordPolicy.ts";

test("8文字以上で、確認欄と一致すればOK", () => {
  assert.equal(validateNewPassword("abcd1234", "abcd1234"), null);
  assert.equal(validateNewPassword("a".repeat(PASSWORD_MAX_LENGTH), "a".repeat(PASSWORD_MAX_LENGTH)), null);
});

test("空欄・不一致・短すぎ・長すぎはエラー", () => {
  assert.match(validateNewPassword("", ""), /入力/);
  assert.match(validateNewPassword("abcd1234", "abcd1235"), /一致しません/);
  assert.match(validateNewPassword("abc1234", "abc1234"), new RegExp(`${PASSWORD_MIN_LENGTH}文字以上`));
  const tooLong = "a".repeat(PASSWORD_MAX_LENGTH + 1);
  assert.match(validateNewPassword(tooLong, tooLong), /以内/);
});

test("会員番号と同じパスワードは不可（大文字・全角でも）", () => {
  assert.match(validateNewPassword("m0001234", "m0001234", "m0001234"), /会員番号/);
  assert.match(validateNewPassword("M0001234", "M0001234", "m0001234"), /会員番号/);
  assert.match(validateNewPassword("Ｍ０００１２３４", "Ｍ０００１２３４", "m0001234"), /会員番号/);
  assert.equal(validateNewPassword("m0001234x", "m0001234x", "m0001234"), null);
  // 会員番号の指定が無ければ判定しない（トレーナー）
  assert.equal(validateNewPassword("m0001234", "m0001234"), null);
});
