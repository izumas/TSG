// 紹介元の会員・紹介実績のテスト
// 実行：node --test "scripts/tests/*.test.mjs"

import { test } from "node:test";
import assert from "node:assert/strict";
import { formatReferralRecord, referrerCandidates } from "../../src/lib/memberReferral.ts";

const a = { id: "a", name: "サトウH", member_number: "990105-01" };
const b = { id: "b", name: "スズキI", member_number: "990103-01" };
const c = { id: "c", name: "ヤマダT", member_number: "990102-01" };

test("紹介実績の表示：人数と略名", () => {
  assert.equal(formatReferralRecord([]), "0人");
  assert.equal(formatReferralRecord([a, b]), "2人（サトウH・スズキI）");
});

test("紹介元の候補：自分を除き会員番号の順", () => {
  assert.deepEqual(referrerCandidates([b, a, c], "a").map((m) => m.id), ["c", "b"]);
});
