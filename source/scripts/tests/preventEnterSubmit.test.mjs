// トレーニング記録の入力フォームで、Enterで記録全体が保存されないことのテスト
// 実行：node --test "scripts/tests/*.test.mjs"

import { test } from "node:test";
import assert from "node:assert/strict";
import { preventEnterSubmit } from "../../src/lib/preventEnterSubmit.ts";

function keyEvent({ key = "Enter", keyCode = 13, composing = false, target, defaultPrevented = false }) {
  const event = {
    key,
    keyCode,
    defaultPrevented,
    target,
    nativeEvent: { isComposing: composing },
    prevented: 0,
    preventDefault() {
      this.prevented += 1;
    },
  };
  return event;
}
const input = (type = "number") => ({ tagName: "INPUT", type, blurred: 0, blur() { this.blurred += 1; } });

test("重量・回数・備考の欄でEnter：保存を止め、キーボードを閉じるだけ（次の欄へ移らない）", () => {
  for (const type of ["number", "text", "date"]) {
    const target = input(type);
    const e = keyEvent({ target });
    preventEnterSubmit(e);
    assert.equal(e.prevented, 1, type);
    assert.equal(target.blurred, 1, type);
  }
});

test("Enter以外のキー・日本語の変換確定のEnterには触れない", () => {
  for (const e of [
    keyEvent({ key: "5", keyCode: 53, target: input() }),
    keyEvent({ key: ".", keyCode: 190, target: input() }),
    keyEvent({ target: input("text"), composing: true }),
    keyEvent({ target: input("text"), keyCode: 229 }),
  ]) {
    preventEnterSubmit(e);
    assert.equal(e.prevented, 0, e.key);
    assert.equal(e.target.blurred, 0, e.key);
  }
});

test("ほかの部品が処理済みのEnter・複数行の欄・ボタンには触れない", () => {
  const handled = keyEvent({ target: input("text"), defaultPrevented: true });
  const textarea = keyEvent({ target: { tagName: "TEXTAREA", blur() {} } });
  const button = keyEvent({ target: { tagName: "BUTTON", type: "submit", blur() {} } });
  const submitInput = keyEvent({ target: input("submit") });
  for (const e of [handled, textarea, button, submitInput]) {
    preventEnterSubmit(e);
    assert.equal(e.prevented, 0);
  }
});
