// 新規記録画面の「前回メニュー早見表」の選び方のテスト（118章）
// 実行：node --test "scripts/tests/*.test.mjs"

import { test } from "node:test";
import assert from "node:assert/strict";
import { buildLatestTrainingMenu } from "../../src/lib/trainingDayOrder.ts";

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

test("最も新しい日の種目を、保存された順番（order_index）で返す", () => {
  const menu = buildLatestTrainingMenu([
    session("a", "2026-11-01", [ex("スクワット", 0)]),
    session("b", "2026-11-05", [ex("ダンベルカール", 2), ex("ベンチプレス", 0), ex("インクラインダンベルプレス", 1)]),
    session("c", "2026-10-20", [ex("デッドリフト", 0)]),
  ]);
  assert.deepEqual(menu, {
    trainingDate: "2026-11-05",
    exerciseNames: ["ベンチプレス", "インクラインダンベルプレス", "ダンベルカール"],
  });
});

test("同じ日に記録が複数あれば、作成順→day_orderの記録一覧と同じ順番", () => {
  const plain = buildLatestTrainingMenu([
    session("a", "2026-11-05", [ex("ベンチプレス", 0)]),
    session("b", "2026-11-05", [ex("ストレッチ", 0)]),
  ]);
  assert.deepEqual(plain.exerciseNames, ["ベンチプレス", "ストレッチ"]);

  const reordered = buildLatestTrainingMenu([
    session("a", "2026-11-05", [ex("ベンチプレス", 0, 1)]),
    session("b", "2026-11-05", [ex("ストレッチ", 0, 0)]),
  ]);
  assert.deepEqual(reordered.exerciseNames, ["ストレッチ", "ベンチプレス"]);
});

test("同じ名前の種目は1回だけ、長い種目名もそのまま", () => {
  const longName = "スミスマシン・インクライン・ベンチプレス（ナロー）";
  const menu = buildLatestTrainingMenu([
    session("a", "2026-11-05", [ex(longName, 0), ex("会話", 1)]),
    session("b", "2026-11-05", [ex(longName, 0)]),
  ]);
  assert.deepEqual(menu.exerciseNames, [longName, "会話"]);
});

test("記録が無い・種目が空の記録だけなら null", () => {
  assert.equal(buildLatestTrainingMenu([]), null);
  assert.equal(buildLatestTrainingMenu([session("a", "2026-11-05", [])]), null);
});

test("種目が空の新しい記録は飛ばし、種目のある日を前回にする", () => {
  const menu = buildLatestTrainingMenu([
    session("a", "2026-11-01", [ex("スクワット", 0)]),
    session("b", "2026-11-07", []),
  ]);
  assert.equal(menu.trainingDate, "2026-11-01");
});
