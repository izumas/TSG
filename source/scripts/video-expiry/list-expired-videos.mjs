// 動画の14日自動削除：テストモード（削除の対象を一覧にするだけ・何も消さない）
//
// 使い方（プロジェクトのフォルダで）：
//   node scripts/video-expiry/list-expired-videos.mjs
//   node scripts/video-expiry/list-expired-videos.mjs --now 2026-11-08T12:00:00+09:00  → その日時だったらの一覧
//
// 本番に対しては読み取り（select・ファイル一覧）しか行わない。削除・更新・ダウンロードはしない。
// PCの控え（C:\TSG-Backup\storage）も一覧にするだけで、ファイルには触れない。
// 画面には会員IDや動画IDの先頭8文字・日時・大きさだけを出す（ファイル名・氏名・鍵は出さない）。
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import {
  DEFAULT_BACKUP_ROOT,
  getArg,
  loadProductionEnv,
  makeMasker,
  projectRefFromUrl,
} from "../backup/common.mjs";

const BUCKET = "member-videos";
// アプリ（src/lib/memberVideos.ts の VIDEO_RETENTION_DAYS）と同じ日数
const RETENTION_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

const { url, serviceKey, anonKey } = loadProductionEnv();
const mask = makeMasker([serviceKey, anonKey]);
const log = (msg = "") => console.log(mask(msg));

const nowArg = getArg("--now");
const now = nowArg ? new Date(nowArg) : new Date();
if (Number.isNaN(now.getTime())) {
  throw new Error(`--now の日時が読めません：${nowArg}`);
}

const supabase = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const short = (id) => String(id).slice(0, 8);
const jst = (d) =>
  new Date(d).toLocaleString("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
const mb = (bytes) => (bytes === null ? "大きさ不明" : `${(bytes / 1048576).toFixed(1)}MB`);
const shortPath = (p) => p.split("/").map(short).join("/");

export function deletionDate(createdAt) {
  return new Date(new Date(createdAt).getTime() + RETENTION_DAYS * DAY_MS);
}

// 削除の対象を決める（本番の自動削除でも同じ決め方にする）
// - 保存日時から14日を過ぎた登録だけが対象
// - 保存場所が「会員ID/」フォルダの外を指す登録は、対象にせず「要確認」にする
export function selectExpired(rows, at) {
  const expired = [];
  const suspicious = [];
  for (const row of rows) {
    if (deletionDate(row.created_at).getTime() > at.getTime()) continue;
    const insideMemberFolder =
      typeof row.storage_path === "string" &&
      row.storage_path.startsWith(`${row.member_id}/`) &&
      !row.storage_path.includes("..");
    (insideMemberFolder ? expired : suspicious).push(row);
  }
  return { expired, suspicious };
}

async function fetchVideoRows() {
  const rows = [];
  for (let from = 0; ; ) {
    const { data, error } = await supabase
      .from("member_videos")
      .select("id, member_id, storage_path, is_public, created_at")
      .order("created_at", { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(`動画の登録情報を読めませんでした：${error.message}`);
    rows.push(...data);
    if (data.length === 0) break;
    from += data.length;
  }
  return rows;
}

async function listStorageFiles(prefix = "") {
  const result = [];
  for (let offset = 0; ; ) {
    const { data, error } = await supabase.storage.from(BUCKET).list(prefix, {
      limit: 1000,
      offset,
      sortBy: { column: "name", order: "asc" },
    });
    if (error) throw new Error(`Storage のファイル一覧を読めませんでした：${error.message}`);
    for (const item of data) {
      const itemPath = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id === null) {
        result.push(...(await listStorageFiles(itemPath)));
      } else if (item.name !== ".emptyFolderPlaceholder") {
        result.push({
          path: itemPath,
          size: typeof item.metadata?.size === "number" ? item.metadata.size : null,
        });
      }
    }
    if (data.length === 0) break;
    offset += data.length;
  }
  return result;
}

function listLocalMirror(dir, rel = "") {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const childRel = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) return listLocalMirror(path.join(dir, e.name), childRel);
    return [{ path: childRel, size: fs.statSync(path.join(dir, e.name)).size }];
  });
}

async function main() {
  log("=== 動画の自動削除：テストモード（一覧を出すだけ・何も消さない） ===");
  log(`本番のプロジェクトID：${projectRefFromUrl(url)}`);
  log(`基準の日時：${jst(now)}${nowArg ? "（--now で指定）" : "（今）"}`);
  log(`保存期間：保存日時から${RETENTION_DAYS}日`);

  const rows = await fetchVideoRows();
  const files = await listStorageFiles();
  const fileByPath = new Map(files.map((f) => [f.path, f]));
  const registered = new Set(rows.map((r) => r.storage_path));

  log(`\n■ アプリ（Supabase）：登録 ${rows.length}件・ファイル ${files.length}個`);
  for (const r of rows) {
    const del = deletionDate(r.created_at);
    const state = del.getTime() <= now.getTime() ? "★期限切れ" : "期限内";
    const file = fileByPath.get(r.storage_path);
    log(
      `  動画 ${short(r.id)}（会員 ${short(r.member_id)}・${r.is_public ? "公開" : "非公開"}）` +
        ` 保存 ${jst(r.created_at)} → 削除予定 ${jst(del)}　${state}` +
        `　ファイル：${file ? mb(file.size) : "無し"}`
    );
  }

  const { expired, suspicious } = selectExpired(rows, now);
  log(`\n■ 自動削除で消す予定のもの（${expired.length}件）`);
  if (expired.length === 0) log("  なし");
  for (const r of expired) {
    const file = fileByPath.get(r.storage_path);
    log(
      `  動画 ${short(r.id)}：${file ? `① ファイル本体（${mb(file.size)}）を消す → ` : "① ファイルは既に無い → "}` +
        "② 登録情報を消す"
    );
  }

  log(`\n■ 要確認（自動では消さない）`);
  const orphans = files.filter((f) => !registered.has(f.path));
  if (suspicious.length === 0 && orphans.length === 0) log("  なし");
  for (const r of suspicious) {
    log(`  動画 ${short(r.id)}：保存場所が会員のフォルダの外を指している`);
  }
  for (const f of orphans) {
    log(`  ファイル ${shortPath(f.path)}（${mb(f.size)}）：登録情報の無いファイル`);
  }

  // PCの控え：Supabase側から消えたことを確かめてから消す設計（今は一覧だけ）
  const mirrorDir = path.join(DEFAULT_BACKUP_ROOT, "storage", BUCKET);
  const local = listLocalMirror(mirrorDir);
  const rowByPath = new Map(rows.map((r) => [r.storage_path, r]));
  log(`\n■ PCの控え（${mirrorDir}）：${local.length}個`);
  if (local.length === 0) log("  なし");
  for (const f of local) {
    const row = rowByPath.get(f.path);
    let state;
    if (fileByPath.has(f.path)) {
      const expiredInApp = row && deletionDate(row.created_at).getTime() <= now.getTime();
      state = expiredInApp
        ? "アプリ側にまだある（期限切れ。アプリ側の削除が済んだあとに、PCの控えの削除対象になる）"
        : "アプリ側にある（期限内。残す）";
    } else {
      state = "アプリ側には無い → PCの控えの削除対象（今は消さない）";
    }
    log(`  ${shortPath(f.path)}（${mb(f.size)}）：${state}`);
  }

  log("\n何も削除・変更していません。");
}

main().catch((err) => {
  console.error(mask(`✖ 止まりました：${err?.message ?? err}`));
  process.exit(1);
});
