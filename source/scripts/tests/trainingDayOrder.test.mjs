// 種目の並び順（一覧の並び替え・カレンダーの部位）のテスト
// もとは repsAutoFocus.test.mjs の後半。2026-11-12 にトレーニング記録の自動カーソル移動を廃止したため分けた
// 実行：node --test "scripts/tests/*.test.mjs"

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildBodyPartsByDate,
  buildDayOrderUpdates,
  orderExercisesForDate,
} from "../../src/lib/trainingDayOrder.ts";

// 更新を当てて、一覧と同じルールで並べ直した種目名の順を返す
function applyMove(sessions, name, direction) {
  const ordered = orderExercisesForDate(sessions).map((item) => item.exercise);
  const updates = buildDayOrderUpdates(ordered, name, direction);
  for (const update of updates) {
    ordered.find((ex) => ex.id === update.id).day_order = update.day_order;
  }
  return { updates, names: orderExercisesForDate(sessions).map((item) => item.exercise.exercise_name) };
}

const makeSessions = () => [
  {
    id: "s1",
    training_session_exercises: [
      { id: "a", exercise_name: "A", order_index: 0, day_order: null },
      { id: "b", exercise_name: "B", order_index: 1, day_order: null },
    ],
  },
  {
    id: "s2",
    training_session_exercises: [
      { id: "c", exercise_name: "C", order_index: 0, day_order: null },
    ],
  },
];

test("一覧の並び替え：記録をまたいで上下に動かせる", () => {
  const sessions = makeSessions();
  assert.deepEqual(applyMove(sessions, "C", "up").names, ["A", "C", "B"]);
  assert.deepEqual(applyMove(sessions, "C", "up").names, ["C", "A", "B"]);
  assert.deepEqual(applyMove(sessions, "C", "down").names, ["A", "C", "B"]);
});

test("一覧の並び替え：端の種目はそれ以上動かさない", () => {
  const sessions = makeSessions();
  assert.deepEqual(applyMove(sessions, "A", "up").updates, []);
  assert.deepEqual(applyMove(sessions, "C", "down").updates, []);
  assert.deepEqual(applyMove(sessions, "無い種目", "up").updates, []);
});

test("一覧の並び替え：同じ名前の種目はまとめて動く", () => {
  const sessions = [
    {
      id: "s1",
      training_session_exercises: [
        { id: "a1", exercise_name: "A", order_index: 0, day_order: null },
        { id: "b", exercise_name: "B", order_index: 1, day_order: null },
      ],
    },
    {
      id: "s2",
      training_session_exercises: [
        { id: "a2", exercise_name: "A", order_index: 0, day_order: null },
      ],
    },
  ];
  assert.deepEqual(applyMove(sessions, "B", "up").names, ["B", "A", "A"]);
});

test("一覧の並び替え：更新するのは順番だけ。変わらない種目は書き込まない", () => {
  const sessions = makeSessions();
  applyMove(sessions, "B", "down");
  const { updates } = applyMove(sessions, "C", "down");
  for (const update of updates) {
    assert.deepEqual(Object.keys(update).sort(), ["day_order", "id"]);
  }
  assert.deepEqual(updates.map((u) => u.id).sort(), ["b", "c"]);
});

const PARTS = {
  懸垂: ["背中"],
  ラットプル: ["背中"],
  スクワット: ["脚"],
  ベンチプレス: ["胸"],
  クランチ: ["腹"],
  ストレッチ: ["ストレッチ"],
};
const partsOf = (name) => PARTS[name] ?? [];
const session = (id, date, exercises) => ({
  id,
  training_date: date,
  training_session_exercises: exercises.map(([exercise_name, order_index, day_order = null]) => ({
    exercise_name,
    order_index,
    day_order,
  })),
});

test("カレンダーの部位：保存した種目の順番（背中→脚→胸→腹）", () => {
  const result = buildBodyPartsByDate(
    [session("s1", "2026-11-03", [["懸垂", 0], ["スクワット", 1], ["ベンチプレス", 2], ["クランチ", 3]])],
    partsOf
  );
  assert.deepEqual(result["2026-11-03"], ["背中", "脚", "胸", "腹"]);
});

test("カレンダーの部位：並び替え（day_order）を反映し、order_indexより優先する", () => {
  const result = buildBodyPartsByDate(
    [session("s1", "2026-11-03", [["ベンチプレス", 0, 2], ["懸垂", 1, 0], ["スクワット", 2, 1], ["クランチ", 3, 3]])],
    partsOf
  );
  assert.deepEqual(result["2026-11-03"], ["背中", "脚", "胸", "腹"]);
});

test("カレンダーの部位：同じ部位は最初に登場した位置で1回だけ", () => {
  const result = buildBodyPartsByDate(
    [session("s1", "2026-11-03", [["懸垂", 0], ["ベンチプレス", 1], ["ラットプル", 2]])],
    partsOf
  );
  assert.deepEqual(result["2026-11-03"], ["背中", "胸"]);
});

test("カレンダーの部位：同じ日の複数の記録をまたいで並べ、ほかの日には影響しない", () => {
  const result = buildBodyPartsByDate(
    [
      session("s1", "2026-11-03", [["スクワット", 0, 1]]),
      session("s2", "2026-11-03", [["懸垂", 0, 0]]),
      session("s3", "2026-11-04", [["クランチ", 0], ["ベンチプレス", 1]]),
    ],
    partsOf
  );
  assert.deepEqual(result["2026-11-03"], ["背中", "脚"]);
  assert.deepEqual(result["2026-11-04"], ["腹", "胸"]);
});

test("カレンダーの部位：部位が分からない種目は飛ばし、部位が無い日は作らない", () => {
  const result = buildBodyPartsByDate(
    [
      session("s1", "2026-11-03", [["未登録の種目", 0], ["ストレッチ", 1], ["クランチ", 2]]),
      session("s2", "2026-11-04", [["未登録の種目", 0]]),
    ],
    partsOf
  );
  assert.deepEqual(result["2026-11-03"], ["ストレッチ", "腹"]);
  assert.equal(result["2026-11-04"], undefined);
});

test("並び順：新規記録は保存した順（order_index）", () => {
  const sessions = [
    {
      id: "s1",
      training_session_exercises: [
        { id: "c", order_index: 2, day_order: null },
        { id: "a", order_index: 0, day_order: null },
        { id: "b", order_index: 1, day_order: null },
      ],
    },
  ];
  assert.deepEqual(orderExercisesForDate(sessions).map((e) => e.exercise.id), ["a", "b", "c"]);
});

test("並び順：まとめて編集で並べた順（day_order）が記録をまたいで優先される", () => {
  const sessions = [
    { id: "s1", training_session_exercises: [{ id: "x", order_index: 0, day_order: 1 }, { id: "y", order_index: 1, day_order: 2 }] },
    { id: "s2", training_session_exercises: [{ id: "z", order_index: 0, day_order: 0 }] },
    { id: "s3", training_session_exercises: [{ id: "new", order_index: 0, day_order: null }] },
  ];
  assert.deepEqual(orderExercisesForDate(sessions).map((e) => e.exercise.id), ["z", "x", "y", "new"]);
});
