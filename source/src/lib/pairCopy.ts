// ペア記録・1種目コピー（ご夫妻など2人を同時に指導するとき用）。
// 会員Aの新規記録画面の1種目（部位・種目名・セット数・回数）を、会員Bの「受け取り箱」に入れる。
// 会員Bの新規記録画面では、受け取り箱の中身を案内し、トレーナーが「追加」を押したときだけ入力欄に足す。
//
// 安全のための決まり：
// ・受け取り箱はブラウザ内（localStorage）だけ。Supabaseへは何も保存しない（保存は会員Bの画面の「保存」ボタンだけ）
// ・受け取り箱は会員ごとに分ける（キーにコピー先の会員IDを入れる）。読み出すときもコピー先の会員IDを確かめ、
//   コピー元とコピー先が同じ会員のもの・形の崩れたもの・古いものは使わない
// ・重量・備考（セットメモ）・種目メモ・スタッフ専用メモ・自重・スタック重量・体重はそもそも入れない
//
// テストから直接読み込むため、このファイルは他のファイルを読み込まない

const INBOX_PREFIX = "tsg:pair-copy:";
// 受け取らずに残ったものは、この時間が過ぎたら使わない（翌日以降に古いコピーが出ないように）
export const PAIR_COPY_MAX_AGE_MS = 12 * 60 * 60 * 1000;

export type PairCopyKind = "sets" | "warmup" | "nonSet";

export type PairCopyItem = {
  id: string;
  sourceMemberId: string;
  sourceMemberName: string;
  targetMemberId: string;
  kind: PairCopyKind;
  bodyPart: string;
  exerciseName: string;
  // セットごとの回数（"sets"：入力のあったセットの回数を順に。"warmup"：5種目の回数を番号順に。"nonSet"：空）
  reps: string[];
  createdAt: number;
};

// localStorageと同じ形の最小限の入れ物（テストで差し替えられるように）
export type PairCopyStorage = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
};

export function getPairCopyInboxKey(targetMemberId: string): string {
  return `${INBOX_PREFIX}${targetMemberId}`;
}

// 入力画面の1種目から、コピーする内容を作る。コピーできない場合は null
export function buildPairCopyItem(params: {
  id: string;
  sourceMemberId: string;
  sourceMemberName: string;
  targetMemberId: string;
  kind: PairCopyKind;
  bodyPart: string;
  exerciseName: string;
  sets: { weight: string; reps: string; memo: string; stackWeight: string }[];
  now: number;
}): PairCopyItem | null {
  const sourceMemberId = params.sourceMemberId.trim();
  const targetMemberId = params.targetMemberId.trim();
  const exerciseName = params.exerciseName.trim();
  if (!sourceMemberId || !targetMemberId || sourceMemberId === targetMemberId || !exerciseName) {
    return null;
  }
  const reps =
    params.kind === "warmup"
      ? params.sets.map((s) => s.reps.trim())
      : params.kind === "nonSet"
        ? []
        : // 何か入力のあったセットだけを数える（使わなかった空欄のセットは数えない）。回数だけを持っていく
          params.sets
            .filter((s) => s.weight.trim() || s.reps.trim() || s.memo.trim() || s.stackWeight.trim())
            .map((s) => s.reps.trim());
  if (params.kind === "sets" && reps.length === 0) {
    return null;
  }
  return {
    id: params.id,
    sourceMemberId,
    sourceMemberName: params.sourceMemberName.trim(),
    targetMemberId,
    kind: params.kind,
    bodyPart: params.bodyPart.trim(),
    exerciseName,
    reps,
    createdAt: params.now,
  };
}

function isValidItem(value: unknown, targetMemberId: string, now: number): value is PairCopyItem {
  if (!value || typeof value !== "object") {
    return false;
  }
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === "string" &&
    typeof item.sourceMemberId === "string" &&
    typeof item.sourceMemberName === "string" &&
    item.targetMemberId === targetMemberId &&
    item.sourceMemberId !== targetMemberId &&
    (item.kind === "sets" || item.kind === "warmup" || item.kind === "nonSet") &&
    typeof item.bodyPart === "string" &&
    typeof item.exerciseName === "string" &&
    item.exerciseName.trim() !== "" &&
    Array.isArray(item.reps) &&
    item.reps.every((r) => typeof r === "string") &&
    typeof item.createdAt === "number" &&
    now - item.createdAt <= PAIR_COPY_MAX_AGE_MS &&
    item.createdAt - now <= PAIR_COPY_MAX_AGE_MS
  );
}

// この会員あての、使ってよいコピーだけを古い順に返す
export function loadPairCopyInbox(
  storage: PairCopyStorage,
  targetMemberId: string,
  now: number
): PairCopyItem[] {
  if (!targetMemberId) {
    return [];
  }
  try {
    const raw = storage.getItem(getPairCopyInboxKey(targetMemberId));
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .filter((item) => isValidItem(item, targetMemberId, now))
      .sort((a, b) => a.createdAt - b.createdAt);
  } catch {
    return [];
  }
}

function writeInbox(storage: PairCopyStorage, targetMemberId: string, items: PairCopyItem[]): boolean {
  try {
    const key = getPairCopyInboxKey(targetMemberId);
    if (items.length === 0) {
      storage.removeItem(key);
    } else {
      storage.setItem(key, JSON.stringify(items));
    }
    return true;
  } catch {
    return false;
  }
}

// コピー先の会員の受け取り箱に1件足す（古いもの・壊れたものはこのとき片付ける）。書き込めたら true
export function addToPairCopyInbox(storage: PairCopyStorage, item: PairCopyItem, now: number): boolean {
  if (item.sourceMemberId === item.targetMemberId) {
    return false;
  }
  const items = loadPairCopyInbox(storage, item.targetMemberId, now);
  return writeInbox(storage, item.targetMemberId, [...items, item]);
}

// ---- 固定ペアの記憶（ご夫妻など、毎回同じ相手にコピーする場合） ----
// このiPadのブラウザ内（localStorage）に「会員ID → 相手の会員ID」を両方向で覚える。
// アプリを閉じても残る。Supabaseへは保存しない（ほかの端末には引き継がれない）。
// 1人の会員の相手は1人だけ。登録し直すと、その2人の古いペアは解除される。
// 片方向だけ残った記録・自分自身を指す記録は使わない

export const PAIR_PARTNERS_KEY = "tsg:pair-partners";

function loadPairPartners(storage: PairCopyStorage): Record<string, string> {
  try {
    const raw = storage.getItem(PAIR_PARTNERS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const result: Record<string, string> = {};
    for (const [memberId, partnerId] of Object.entries(parsed)) {
      if (typeof partnerId === "string" && partnerId && partnerId !== memberId) {
        result[memberId] = partnerId;
      }
    }
    return result;
  } catch {
    return {};
  }
}

function writePairPartners(storage: PairCopyStorage, map: Record<string, string>): boolean {
  try {
    if (Object.keys(map).length === 0) {
      storage.removeItem(PAIR_PARTNERS_KEY);
    } else {
      storage.setItem(PAIR_PARTNERS_KEY, JSON.stringify(map));
    }
    return true;
  } catch {
    return false;
  }
}

// この会員の固定ペアの相手（両方向そろっているときだけ）。無ければ null
export function getPairPartner(storage: PairCopyStorage, memberId: string): string | null {
  if (!memberId) {
    return null;
  }
  const map = loadPairPartners(storage);
  const partnerId = map[memberId];
  return partnerId && partnerId !== memberId && map[partnerId] === memberId ? partnerId : null;
}

// 1人の会員を、今のペアから外す（相手側の記録も消す）
function detach(map: Record<string, string>, memberId: string): void {
  const partnerId = map[memberId];
  delete map[memberId];
  if (partnerId && map[partnerId] === memberId) {
    delete map[partnerId];
  }
}

// 2人を固定ペアとして登録する（両方向）。書き込めたら true
export function setPairPartner(storage: PairCopyStorage, memberId: string, partnerId: string): boolean {
  if (!memberId || !partnerId || memberId === partnerId) {
    return false;
  }
  const map = loadPairPartners(storage);
  detach(map, memberId);
  detach(map, partnerId);
  map[memberId] = partnerId;
  map[partnerId] = memberId;
  return writePairPartners(storage, map);
}

// この会員の固定ペアを解除する（相手側からも解除される）
export function clearPairPartner(storage: PairCopyStorage, memberId: string): boolean {
  const map = loadPairPartners(storage);
  detach(map, memberId);
  return writePairPartners(storage, map);
}

// 受け取った（または破棄した）コピーを受け取り箱から消す。直前に読み直してから消すので、
// その間にほかのタブから届いたコピーは消さない
export function removeFromPairCopyInbox(
  storage: PairCopyStorage,
  targetMemberId: string,
  itemId: string,
  now: number
): void {
  const items = loadPairCopyInbox(storage, targetMemberId, now);
  writeInbox(
    storage,
    targetMemberId,
    items.filter((item) => item.id !== itemId)
  );
}
