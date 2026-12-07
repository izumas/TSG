// 会員一覧の年代別の並び替えのテスト
// 実行：node --test "scripts/tests/*.test.mjs"

import { test } from "node:test";
import assert from "node:assert/strict";
import { groupMembersByAge } from "../../src/lib/memberAgeGroups.ts";
import { calculateCurrentAge } from "../../src/lib/memberAge.ts";

const m = (member_number, age) => ({ member_number, age });
const summary = (groups) =>
  groups.map((g) => `${g.label}（${g.members.length}名）:${g.members.map((x) => x.member_number).join(",")}`);

test("年代は若い順、年代の中は年齢の若い順、同じ年齢は会員番号の昇順", () => {
  const groups = groupMembersByAge([
    m("260101-03", 55),
    m("260101-01", 32),
    m("260101-05", 59),
    m("260101-04", 50),
    m("260101-02", 32),
    m("251201-01", 50),
    m("260101-06", 71),
  ]);
  assert.deepEqual(summary(groups), [
    "30代（2名）:260101-01,260101-02",
    "50代（4名）:251201-01,260101-04,260101-03,260101-05",
    "70代（1名）:260101-06",
  ]);
});

test("会員のいない年代は出さない。年齢未設定は最後", () => {
  const groups = groupMembersByAge([m("C", null), m("B", 80), m("A", null), m("D", 20)]);
  assert.deepEqual(summary(groups), ["20代（1名）:D", "80代（1名）:B", "年齢未設定（2名）:A,C"]);
});

test("年代の境目（29歳と30歳、9歳と10歳）", () => {
  const groups = groupMembersByAge([m("A", 30), m("B", 29), m("C", 9), m("D", 10)]);
  assert.deepEqual(summary(groups), ["10歳未満（1名）:C", "10代（1名）:D", "20代（1名）:B", "30代（1名）:A"]);
});

test("空の一覧", () => {
  assert.deepEqual(groupMembersByAge([]), []);
});

test("誕生日を迎えると現在年齢と年代が変わる（共通の年齢計算と組み合わせ）", () => {
  // 2025-04-01 入会・39歳・誕生日 6月15日
  const member = { joined_date: "2025-04-01", age_at_join: 39, birth_month: 6, birth_day: 15 };
  const before = groupMembersByAge([m("A", calculateCurrentAge(member, "2025-06-14"))]);
  const after = groupMembersByAge([m("A", calculateCurrentAge(member, "2025-06-15"))]);
  assert.equal(before[0].label, "30代");
  assert.equal(after[0].label, "40代");
  // 誕生月日が未登録なら年齢未設定
  const unknown = { ...member, birth_month: null, birth_day: null };
  assert.equal(groupMembersByAge([m("A", calculateCurrentAge(unknown, "2025-06-15"))])[0].label, "年齢未設定");
});
