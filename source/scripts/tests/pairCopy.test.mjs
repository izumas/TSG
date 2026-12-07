// ペア記録・1種目コピー（受け取り箱）のテスト
// 実行：node --test "scripts/tests/*.test.mjs"

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addToPairCopyInbox,
  buildPairCopyItem,
  clearPairPartner,
  getPairCopyInboxKey,
  getPairPartner,
  PAIR_PARTNERS_KEY,
  setPairPartner,
  loadPairCopyInbox,
  PAIR_COPY_MAX_AGE_MS,
  removeFromPairCopyInbox,
} from "../../src/lib/pairCopy.ts";

const A = "aaaaaaaa-0000-0000-0000-000000000001";
const B = "bbbbbbbb-0000-0000-0000-000000000002";
const C = "cccccccc-0000-0000-0000-000000000003";
const NOW = 1_800_000_000_000;

function memoryStorage() {
  const map = new Map();
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

const set = (weight, reps, memo = "", stackWeight = "") => ({ weight, reps, memo, stackWeight });

function item(overrides = {}) {
  return buildPairCopyItem({
    id: "item-1",
    sourceMemberId: A,
    sourceMemberName: "ご主人",
    targetMemberId: B,
    kind: "sets",
    bodyPart: "胸",
    exerciseName: "ベンチプレス",
    sets: [set("40", "10", "楽"), set("42.5", "8"), set("", ""), set("", "")],
    now: NOW,
    ...overrides,
  });
}

test("コピーするのは部位・種目名・セット数・回数だけ（重量・メモ・スタック重量は入らない）", () => {
  const copied = item();
  assert.deepEqual(copied.reps, ["10", "8"]);
  assert.equal(copied.bodyPart, "胸");
  assert.equal(copied.exerciseName, "ベンチプレス");
  const text = JSON.stringify(copied);
  for (const word of ["40", "42.5", "楽"]) {
    assert.ok(!text.includes(`"${word}"`), word);
  }
  assert.deepEqual(
    Object.keys(copied).sort(),
    ["bodyPart", "createdAt", "exerciseName", "id", "kind", "reps", "sourceMemberId", "sourceMemberName", "targetMemberId"]
  );
});

test("自重・アシストチンニング：重量（自重）・スタック重量は持っていかず、セット数と回数だけ", () => {
  const bodyweight = item({ exerciseName: "懸垂", sets: [set("自重", "8"), set("自重", "6")] });
  assert.deepEqual(bodyweight.reps, ["8", "6"]);
  assert.ok(!JSON.stringify(bodyweight).includes("自重"));
  const assist = item({ exerciseName: "アシストチンニング", sets: [set("35.5", "10", "", "30")] });
  assert.deepEqual(assist.reps, ["10"]);
  assert.ok(!JSON.stringify(assist).includes("30"));
});

test("ウォームアップは5種目の回数を番号順に、ストレッチ・会話は回数なし", () => {
  const warmup = item({
    kind: "warmup",
    bodyPart: "ウォームアップ",
    exerciseName: "ウォームアップ",
    sets: ["10", "10", "", "5", "20"].map((r) => set("", r)),
  });
  assert.deepEqual(warmup.reps, ["10", "10", "", "5", "20"]);
  const stretch = item({ kind: "nonSet", bodyPart: "ストレッチ", exerciseName: "ストレッチ", sets: [] });
  assert.deepEqual(stretch.reps, []);
});

test("同じ会員あて・種目名なし・入力したセットなしはコピーしない", () => {
  assert.equal(item({ targetMemberId: A }), null);
  assert.equal(item({ targetMemberId: "" }), null);
  assert.equal(item({ exerciseName: " " }), null);
  assert.equal(item({ sets: [set("", ""), set("", "")] }), null);
});

test("受け取り箱はコピー先の会員ごと。ほかの会員の画面には出ない", () => {
  const storage = memoryStorage();
  assert.equal(addToPairCopyInbox(storage, item(), NOW), true);
  assert.equal(loadPairCopyInbox(storage, B, NOW).length, 1);
  assert.deepEqual(loadPairCopyInbox(storage, A, NOW), []);
  assert.deepEqual(loadPairCopyInbox(storage, C, NOW), []);
  assert.ok(storage.map.has(getPairCopyInboxKey(B)));
});

test("会員Bの箱に、別の会員あて・コピー元が会員B自身のものが紛れていても使わない", () => {
  const storage = memoryStorage();
  const good = item();
  storage.setItem(
    getPairCopyInboxKey(B),
    JSON.stringify([
      { ...good, id: "wrong-target", targetMemberId: C },
      { ...good, id: "self", sourceMemberId: B },
      { ...good, id: "broken", reps: [10] },
      good,
    ])
  );
  assert.deepEqual(loadPairCopyInbox(storage, B, NOW).map((i) => i.id), ["item-1"]);
});

test("古いコピー（12時間を過ぎたもの）・壊れたデータは使わない", () => {
  const storage = memoryStorage();
  addToPairCopyInbox(storage, item(), NOW);
  assert.deepEqual(loadPairCopyInbox(storage, B, NOW + PAIR_COPY_MAX_AGE_MS + 1), []);
  storage.setItem(getPairCopyInboxKey(B), "{壊れた");
  assert.deepEqual(loadPairCopyInbox(storage, B, NOW), []);
});

test("受け取った1件だけを消し、あとから届いたコピーは残す", () => {
  const storage = memoryStorage();
  addToPairCopyInbox(storage, item({ id: "first" }), NOW);
  addToPairCopyInbox(storage, item({ id: "second", exerciseName: "スクワット" }), NOW + 1);
  removeFromPairCopyInbox(storage, B, "first", NOW + 2);
  assert.deepEqual(loadPairCopyInbox(storage, B, NOW + 2).map((i) => i.id), ["second"]);
  removeFromPairCopyInbox(storage, B, "second", NOW + 3);
  assert.equal(storage.map.has(getPairCopyInboxKey(B)), false);
});

test("固定ペア：登録すると両方向で相手が分かる", () => {
  const storage = memoryStorage();
  assert.equal(getPairPartner(storage, A), null);
  assert.equal(setPairPartner(storage, A, B), true);
  assert.equal(getPairPartner(storage, A), B);
  assert.equal(getPairPartner(storage, B), A);
  assert.equal(getPairPartner(storage, C), null);
});

test("固定ペア：複数のペアをそれぞれ正しく覚える", () => {
  const storage = memoryStorage();
  const D = "dddddddd-0000-0000-0000-000000000004";
  setPairPartner(storage, A, B);
  setPairPartner(storage, C, D);
  assert.equal(getPairPartner(storage, A), B);
  assert.equal(getPairPartner(storage, B), A);
  assert.equal(getPairPartner(storage, C), D);
  assert.equal(getPairPartner(storage, D), C);
});

test("固定ペア：相手を変えると、前の相手からのペアも外れる", () => {
  const storage = memoryStorage();
  setPairPartner(storage, A, B);
  setPairPartner(storage, A, C);
  assert.equal(getPairPartner(storage, A), C);
  assert.equal(getPairPartner(storage, C), A);
  assert.equal(getPairPartner(storage, B), null);
});

test("固定ペア：解除すると両方向とも外れ、ほかのペアは残る", () => {
  const storage = memoryStorage();
  const D = "dddddddd-0000-0000-0000-000000000004";
  setPairPartner(storage, A, B);
  setPairPartner(storage, C, D);
  clearPairPartner(storage, B);
  assert.equal(getPairPartner(storage, A), null);
  assert.equal(getPairPartner(storage, B), null);
  assert.equal(getPairPartner(storage, C), D);
});

test("固定ペア：自分自身・空・片方向だけ・壊れたデータは使わない", () => {
  const storage = memoryStorage();
  assert.equal(setPairPartner(storage, A, A), false);
  assert.equal(setPairPartner(storage, A, ""), false);
  assert.equal(getPairPartner(storage, A), null);
  storage.setItem(PAIR_PARTNERS_KEY, JSON.stringify({ [A]: B, [C]: C }));
  assert.equal(getPairPartner(storage, A), null);
  assert.equal(getPairPartner(storage, C), null);
  storage.setItem(PAIR_PARTNERS_KEY, "{壊れた");
  assert.equal(getPairPartner(storage, A), null);
  assert.equal(setPairPartner(storage, A, B), true);
  assert.equal(getPairPartner(storage, B), A);
});

test("保存できない環境でも例外を出さない", () => {
  const broken = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
    removeItem: () => {
      throw new Error("blocked");
    },
  };
  assert.deepEqual(loadPairCopyInbox(broken, B, NOW), []);
  assert.equal(addToPairCopyInbox(broken, item(), NOW), false);
  assert.equal(getPairPartner(broken, A), null);
  assert.equal(setPairPartner(broken, A, B), false);
});
