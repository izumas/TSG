// 会員番号ログイン用の変換処理のテスト
// 実行：node --test "scripts/tests/*.test.mjs"
// （Node.js 24 は TypeScript の型を取り除いて直接読み込めるため、追加の道具は不要）

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MEMBER_LOGIN_EMAIL_DOMAIN,
  normalizeMemberLoginId,
  memberLoginEmail,
  isMemberLoginEmail,
  resolveLoginIdentifier,
} from "../../src/lib/auth/memberLoginId.ts";

test("ドメインは実在しない .invalid", () => {
  assert.ok(MEMBER_LOGIN_EMAIL_DOMAIN.endsWith(".invalid"));
});

test("会員番号を小文字・半角・前後の空白なしにそろえる", () => {
  assert.equal(normalizeMemberLoginId("M0001"), "m0001");
  assert.equal(normalizeMemberLoginId("  m0001 "), "m0001");
  assert.equal(normalizeMemberLoginId("Ｍ０００１"), "m0001"); // iPadの全角入力
  assert.equal(normalizeMemberLoginId("A-12_b"), "a-12_b");
});

test("使えない会員番号は null", () => {
  assert.equal(normalizeMemberLoginId(""), null);
  assert.equal(normalizeMemberLoginId("   "), null);
  assert.equal(normalizeMemberLoginId("M 0001"), null); // 途中の空白
  assert.equal(normalizeMemberLoginId("会員1"), null); // 日本語
  assert.equal(normalizeMemberLoginId("m0001@x"), null);
  assert.equal(normalizeMemberLoginId("-m0001"), null); // 記号から始まる
  assert.equal(normalizeMemberLoginId("m.0001"), null); // ドット
  assert.equal(normalizeMemberLoginId("a".repeat(33)), null); // 長すぎる
  assert.equal(normalizeMemberLoginId("a".repeat(32)), "a".repeat(32));
});

test("会員番号から架空メールアドレスを作る", () => {
  assert.equal(memberLoginEmail("M0001"), `m0001@${MEMBER_LOGIN_EMAIL_DOMAIN}`);
  assert.equal(memberLoginEmail("ｍ０００１"), memberLoginEmail("M0001"));
  assert.equal(memberLoginEmail("会員1"), null);
});

test("架空メールアドレスの判定", () => {
  assert.ok(isMemberLoginEmail(`m0001@${MEMBER_LOGIN_EMAIL_DOMAIN}`));
  assert.ok(isMemberLoginEmail(` M0001@${MEMBER_LOGIN_EMAIL_DOMAIN.toUpperCase()} `));
  assert.ok(!isMemberLoginEmail("info@example.com"));
  // 似たドメインを会員扱いしない
  assert.ok(!isMemberLoginEmail(`m0001@x${MEMBER_LOGIN_EMAIL_DOMAIN}`));
});

test("ログイン入力の振り分け：@を含めばトレーナー", () => {
  assert.deepEqual(resolveLoginIdentifier("Trainer@Example.com "), {
    kind: "trainer",
    email: "trainer@example.com",
  });
});

test("ログイン入力の振り分け：会員番号は会員", () => {
  assert.deepEqual(resolveLoginIdentifier(" M0001 "), {
    kind: "member",
    email: `m0001@${MEMBER_LOGIN_EMAIL_DOMAIN}`,
  });
  assert.deepEqual(resolveLoginIdentifier(`m0001@${MEMBER_LOGIN_EMAIL_DOMAIN}`), {
    kind: "member",
    email: `m0001@${MEMBER_LOGIN_EMAIL_DOMAIN}`,
  });
});

test("ログイン入力の振り分け：空・使えない文字は invalid", () => {
  assert.deepEqual(resolveLoginIdentifier(""), { kind: "invalid" });
  assert.deepEqual(resolveLoginIdentifier("会員1"), { kind: "invalid" });
});
