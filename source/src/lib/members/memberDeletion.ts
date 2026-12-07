import type { SupabaseClient } from "@supabase/supabase-js";

// 会員と関連記録の完全削除の中心の処理（PROJECT_STATUS.md 58章・59章）
// トレーナーかどうかの確認は呼び出し側（deleteMemberAsTrainer.ts）で行い、ここでは行わない
//
// 削除の順番：会員の行を最後に消す。途中で失敗しても会員の行が残るため、
// 画面から同じ操作をやり直せば残りを消して完了できる
//   1. 動画ファイル本体（Storage の「会員ID/」フォルダの中）
//   2. ログインアカウント（ログイン権限 profiles は一緒に消える）
//   3. トレーニング記録（種目・セット・記録ごとのスタッフ専用メモは一緒に消える）
//      ※ トレーニング記録は「記録があると会員を削除できない」設定のため、会員より先に消す
//   4. 会員の行（身体測定・来店記録・ご来店カード・スタッフ専用メモ・動画の登録情報など、
//      会員IDでつながっている表は一緒に消える）
//   5. 消え残りの確認
//
// 他の会員への影響を防ぐ決まり
// - すべての削除をその会員IDに絞る。ファイルは「会員ID/」のフォルダの中だけを消す
// - ログインアカウントは、ログイン権限が「会員」でその会員IDとつながっているものだけを消す
//   （トレーナーのアカウントがつながっていれば、何も消さずに止める）
// - ジム共通の種目一覧（gym_exercise_catalog）など、会員とつながっていない表には触れない

export const MEMBER_VIDEO_BUCKET = "member-videos";

// 会員IDで直接つながり、会員の行を消すと一緒に消える表（58章の調査結果）
export const MEMBER_LINKED_TABLES = [
  "body_measurements",
  "visit_records",
  "visit_cards",
  "member_staff_notes",
  "member_videos",
  "exercise_catalog",
  "training_records",
  "reservations",
] as const;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type MemberDeletionSummary = {
  trainingSessions: number;
  linkedRows: Record<string, number>;
  files: number;
  loginAccounts: number;
};

export type MemberDeletionResult =
  | { ok: true; summary: MemberDeletionSummary }
  | { ok: false; error: string };

type Clients = {
  // ログイン中のトレーナーの権限で動く接続（RLSでもトレーナーかどうかが確かめられる）
  db: SupabaseClient;
  // 管理者用の鍵の接続（ログイン権限の確認とログインアカウントの削除だけに使う）
  admin: SupabaseClient;
};

const RETRY_MESSAGE =
  "途中で止まりました。会員の情報はまだ残っているので、もう一度「会員を削除」を押すと残りを削除します。";

class DeletionStop extends Error {}

function stop(userMessage: string, detail: string): never {
  console.error(`[memberDeletion] ${detail}`);
  throw new DeletionStop(userMessage);
}

async function countRows(
  db: SupabaseClient,
  table: string,
  column: string,
  value: string
): Promise<number> {
  const { count, error } = await db
    .from(table)
    .select("*", { count: "exact", head: true })
    .eq(column, value);
  if (error || typeof count !== "number") {
    stop(RETRY_MESSAGE, `count ${table}: ${error?.message ?? "no count"}`);
  }
  return count;
}

// 「会員ID/」フォルダの中のファイルの一覧（フォルダの中にフォルダがあればたどる）
async function listMemberFiles(
  db: SupabaseClient,
  prefix: string
): Promise<string[]> {
  const paths: string[] = [];
  for (let offset = 0; ; ) {
    const { data, error } = await db.storage
      .from(MEMBER_VIDEO_BUCKET)
      .list(prefix, { limit: 1000, offset, sortBy: { column: "name", order: "asc" } });
    if (error || !Array.isArray(data)) {
      stop(RETRY_MESSAGE, `storage list ${prefix}: ${error?.message ?? "no data"}`);
    }
    for (const item of data) {
      const itemPath = `${prefix}/${item.name}`;
      if (item.id === null) {
        paths.push(...(await listMemberFiles(db, itemPath)));
      } else {
        paths.push(itemPath);
      }
    }
    if (data.length === 0) break;
    offset += data.length;
  }
  return paths;
}

async function listLoginAccounts(
  admin: SupabaseClient,
  memberId: string
): Promise<{ id: string; role: string }[]> {
  const { data, error } = await admin
    .from("profiles")
    .select("id, role")
    .eq("member_id", memberId);
  if (error || !Array.isArray(data)) {
    stop(RETRY_MESSAGE, `profiles: ${error?.message ?? "no data"}`);
  }
  return data as { id: string; role: string }[];
}

export async function deleteMemberCompletely(
  { db, admin }: Clients,
  memberId: string
): Promise<MemberDeletionResult> {
  try {
    if (!UUID_PATTERN.test(memberId)) {
      stop("会員を特定できませんでした。", `invalid member id`);
    }

    // 0. 対象の会員が存在するか
    const { data: member, error: memberError } = await db
      .from("members")
      .select("id")
      .eq("id", memberId)
      .maybeSingle();
    if (memberError) stop(RETRY_MESSAGE, `members: ${memberError.message}`);
    if (!member) {
      stop("この会員は見つかりませんでした（すでに削除されている可能性があります）。", "member not found");
    }

    // 消す前の件数（結果の表示と、消え残りの確認に使う）
    const trainingSessions = await countRows(db, "training_sessions", "member_id", memberId);
    const linkedRows: Record<string, number> = {};
    for (const table of MEMBER_LINKED_TABLES) {
      linkedRows[table] = await countRows(db, table, "member_id", memberId);
    }

    // 消すファイル：「会員ID/」フォルダの中と、動画の登録情報にあるファイル
    const prefix = memberId;
    const folderFiles = await listMemberFiles(db, prefix);
    const { data: videoRows, error: videoError } = await db
      .from("member_videos")
      .select("storage_path")
      .eq("member_id", memberId);
    if (videoError || !Array.isArray(videoRows)) {
      stop(RETRY_MESSAGE, `member_videos: ${videoError?.message ?? "no data"}`);
    }
    const registered = videoRows.map((row) => String(row.storage_path));
    const outside = registered.filter((p) => !p.startsWith(`${prefix}/`));
    if (outside.length > 0) {
      stop(
        "この会員の動画の保存場所が想定と違うため、何も削除せずに止めました。",
        `video path outside member folder: ${outside.length}`
      );
    }
    const files = [...new Set([...folderFiles, ...registered])];

    // 消すログインアカウント：ログイン権限が「会員」のものだけ
    const accounts = await listLoginAccounts(admin, memberId);
    if (accounts.some((a) => a.role !== "member")) {
      stop(
        "この会員に会員以外のログインアカウントがつながっているため、何も削除せずに止めました。",
        "non-member profile linked"
      );
    }

    // 1. 動画ファイル本体
    for (let i = 0; i < files.length; i += 100) {
      const { error } = await db.storage
        .from(MEMBER_VIDEO_BUCKET)
        .remove(files.slice(i, i + 100));
      if (error) stop(RETRY_MESSAGE, `storage remove: ${error.message}`);
    }

    // 2. ログインアカウント（ログイン権限は一緒に消える）
    for (const account of accounts) {
      const { error } = await admin.auth.admin.deleteUser(account.id);
      if (error && error.status !== 404) {
        stop(RETRY_MESSAGE, `auth deleteUser: ${error.message}`);
      }
    }

    // 3. トレーニング記録（種目・セット・記録ごとのスタッフ専用メモは一緒に消える）
    const { error: sessionsError } = await db
      .from("training_sessions")
      .delete()
      .eq("member_id", memberId);
    if (sessionsError) stop(RETRY_MESSAGE, `training_sessions delete: ${sessionsError.message}`);

    // 4. 会員の行（会員IDでつながっている表は一緒に消える）
    const { data: deletedMembers, error: deleteError } = await db
      .from("members")
      .delete()
      .eq("id", memberId)
      .select("id");
    if (deleteError) stop(RETRY_MESSAGE, `members delete: ${deleteError.message}`);
    if (!Array.isArray(deletedMembers) || deletedMembers.length !== 1) {
      stop(RETRY_MESSAGE, `members delete: ${deletedMembers?.length ?? 0} rows`);
    }

    // 5. 消え残りの確認
    const leftovers: string[] = [];
    if ((await countRows(db, "members", "id", memberId)) !== 0) leftovers.push("members");
    if ((await countRows(db, "training_sessions", "member_id", memberId)) !== 0) {
      leftovers.push("training_sessions");
    }
    for (const table of MEMBER_LINKED_TABLES) {
      if ((await countRows(db, table, "member_id", memberId)) !== 0) leftovers.push(table);
    }
    if ((await listMemberFiles(db, prefix)).length !== 0) leftovers.push("storage");
    if ((await listLoginAccounts(admin, memberId)).length !== 0) leftovers.push("profiles");
    for (const account of accounts) {
      const { data, error } = await admin.auth.admin.getUserById(account.id);
      if (!error && data?.user) leftovers.push("auth");
    }
    if (leftovers.length > 0) {
      stop(
        "会員は削除しましたが、一部の記録が残っている可能性があります。管理者に確認してください。",
        `leftovers: ${leftovers.join(", ")}`
      );
    }

    return {
      ok: true,
      summary: { trainingSessions, linkedRows, files: files.length, loginAccounts: accounts.length },
    };
  } catch (e) {
    if (e instanceof DeletionStop) return { ok: false, error: e.message };
    console.error("[memberDeletion] unexpected", e);
    return { ok: false, error: RETRY_MESSAGE };
  }
}
