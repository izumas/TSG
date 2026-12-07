// 新規記録画面の「同じ部位の過去3回」早見表の選び方のテスト
// 実行：node --test "scripts/tests/*.test.mjs"

import { test } from "node:test";
import assert from "node:assert/strict";
import { buildPastBodyPartMenus } from "../../src/lib/trainingDayOrder.ts";

const ex = (exercise_name, order_index, day_order = null) => ({
  exercise_name,
  order_index,
  day_order,
});
const session = (id, training_date, exercises) => ({
  id,
  training_date,
  training_session_exercises: exercises,
});
const PARTS = {
  ベンチプレス: ["胸"],
  ダンベルフライ: ["胸"],
  ディップス: ["胸", "三頭"],
  スクワット: ["脚"],
  ラットプルダウン: ["背中"],
};
const getParts = (name) => PARTS[name] ?? [];

test("その部位を行った日だけを、新しい順に最大3日分", () => {
  const menus = buildPastBodyPartMenus(
    [
      session("a", "2026-10-01", [ex("ベンチプレス", 0)]),
      session("b", "2026-10-05", [ex("スクワット", 0)]),
      session("c", "2026-10-10", [ex("ダンベルフライ", 0)]),
      session("d", "2026-10-15", [ex("ラットプルダウン", 0)]),
      session("e", "2026-10-20", [ex("ディップス", 0)]),
      session("f", "2026-10-25", [ex("ベンチプレス", 0)]),
    ],
    "胸",
    getParts,
    "2026-11-01"
  );
  assert.deepEqual(
    menus.map((m) => m.trainingDate),
    ["2026-10-25", "2026-10-20", "2026-10-10"]
  );
});

test("その部位の種目だけを、記録一覧と同じ順番で（同じ名前は1回）", () => {
  const menus = buildPastBodyPartMenus(
    [
      session("a", "2026-10-20", [ex("スクワット", 0), ex("ダンベルフライ", 2), ex("ベンチプレス", 1)]),
      session("b", "2026-10-20", [ex("ベンチプレス", 0), ex("ディップス", 1)]),
    ],
    "胸",
    getParts,
    "2026-11-01"
  );
  assert.deepEqual(menus, [
    {
      trainingDate: "2026-10-20",
      exerciseNames: ["ベンチプレス", "ダンベルフライ", "ディップス"],
    },
  ]);

  const reordered = buildPastBodyPartMenus(
    [session("a", "2026-10-20", [ex("ベンチプレス", 0, 1), ex("ダンベルフライ", 1, 0)])],
    "胸",
    getParts,
    "2026-11-01"
  );
  assert.deepEqual(reordered[0].exerciseNames, ["ダンベルフライ", "ベンチプレス"]);
});

test("記録日の当日以降の記録は含めない", () => {
  const menus = buildPastBodyPartMenus(
    [
      session("a", "2026-10-20", [ex("ベンチプレス", 0)]),
      session("b", "2026-11-01", [ex("ダンベルフライ", 0)]),
      session("c", "2026-11-03", [ex("ディップス", 0)]),
    ],
    "胸",
    getParts,
    "2026-11-01"
  );
  assert.deepEqual(menus.map((m) => m.trainingDate), ["2026-10-20"]);
});

test("部位が違えば別の履歴、3回未満ならある分だけ、無ければ空", () => {
  const sessions = [
    session("a", "2026-10-20", [ex("ディップス", 0), ex("スクワット", 1)]),
  ];
  assert.deepEqual(
    buildPastBodyPartMenus(sessions, "三頭", getParts, "2026-11-01"),
    [{ trainingDate: "2026-10-20", exerciseNames: ["ディップス"] }]
  );
  assert.deepEqual(
    buildPastBodyPartMenus(sessions, "脚", getParts, "2026-11-01"),
    [{ trainingDate: "2026-10-20", exerciseNames: ["スクワット"] }]
  );
  assert.deepEqual(buildPastBodyPartMenus(sessions, "肩", getParts, "2026-11-01"), []);
  assert.deepEqual(buildPastBodyPartMenus([], "胸", getParts, "2026-11-01"), []);
});

test("部位が分からない種目は数えない", () => {
  const menus = buildPastBodyPartMenus(
    [session("a", "2026-10-20", [ex("未登録の種目", 0)])],
    "胸",
    getParts,
    "2026-11-01"
  );
  assert.deepEqual(menus, []);
});
