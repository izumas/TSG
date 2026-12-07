// 種目ごとの前回の記録の選び方のテスト
// 実行：node --test "scripts/tests/*.test.mjs"

import { test } from "node:test";
import assert from "node:assert/strict";
import { pickPreviousExerciseRecord } from "../../src/lib/previousExerciseRecord.ts";
import { formatPreviousWeight } from "../../src/lib/bodyweightConversion.ts";

const MEMBER = "member-a";
const row = (session_id, training_date, sets, member_id = MEMBER) => ({
  session_id,
  training_sessions: { member_id, training_date },
  training_sets: sets,
});
const set = (set_number, weight, reps, extra = {}) => ({ set_number, weight, reps, ...extra });

test("その種目を最後に行った日を前回とし、セットは保存された番号順", () => {
  const record = pickPreviousExerciseRecord(
    [
      row("s1", "2026-10-01", [set(1, 40, 10)]),
      row("s3", "2026-11-05", [set(3, 60, 6), set(1, 50, 10, { memo: "フォーム良し" }), set(2, 55, 8)]),
      row("s2", "2026-10-20", [set(1, 45, 10)]),
    ],
    MEMBER
  );
  assert.equal(record.trainingDate, "2026-11-05");
  assert.deepEqual(
    record.sets.map((s) => [s.setNumber, s.weight, s.reps, s.memo]),
    [
      [1, 50, 10, "フォーム良し"],
      [2, 55, 8, null],
      [3, 60, 6, null],
    ]
  );
});

test("過去の記録が無ければ null", () => {
  assert.equal(pickPreviousExerciseRecord([], MEMBER), null);
});

test("他の会員の行は使わない", () => {
  const record = pickPreviousExerciseRecord(
    [row("x", "2026-11-07", [set(1, 100, 5)], "member-b"), row("s1", "2026-10-01", [set(1, 40, 10)])],
    MEMBER
  );
  assert.equal(record.trainingDate, "2026-10-01");
  assert.equal(pickPreviousExerciseRecord([row("x", "2026-11-07", [set(1, 100, 5)], "member-b")], MEMBER), null);
});

test("編集中のセッション自身は前回にしない", () => {
  const record = pickPreviousExerciseRecord(
    [row("editing", "2026-11-07", [set(1, 70, 5)]), row("s1", "2026-10-01", [set(1, 40, 10)])],
    MEMBER,
    "editing"
  );
  assert.equal(record.trainingDate, "2026-10-01");
});

test("アシストチンニング・自重：保存された値どおり（スタック重量・自重の表示）", () => {
  const record = pickPreviousExerciseRecord(
    [
      row("s1", "2026-11-01", [
        set(1, 40, 8, { assist_stack_weight: 25, bodyweight_conversion_kg: null }),
        set(2, null, 12, { assist_stack_weight: null, bodyweight_conversion_kg: 52.5 }),
        set(3, 20, 10),
      ]),
    ],
    MEMBER
  );
  const [assist, bodyweight, normal] = record.sets;
  assert.equal(assist.stackWeight, 25);
  assert.equal(formatPreviousWeight(assist), "40kg");
  assert.equal(bodyweight.isBodyweight, true);
  assert.equal(formatPreviousWeight(bodyweight), "自重");
  assert.equal(normal.stackWeight, null);
  assert.equal(normal.isBodyweight, false);
  assert.equal(formatPreviousWeight(normal), "20kg");
});

test("空白だけの備考は無しとして扱う", () => {
  const record = pickPreviousExerciseRecord([row("s1", "2026-11-01", [set(1, 40, 8, { memo: "  " })])], MEMBER);
  assert.equal(record.sets[0].memo, null);
});
