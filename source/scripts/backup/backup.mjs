// 本番のSupabaseから、データベースのデータ・表の構造とRLS・Storageのファイルを
// 「読み取りだけ」で書き出すバックアップ用プログラム（アプリ本体からは使わない）
//
// 使い方（プロジェクトのフォルダで）：
//   node scripts/backup/backup.mjs                 → C:\TSG-Backup に保存
//   node scripts/backup/backup.mjs --out D:\別の場所  → 保存先を変える
//
// 本番に対しては読み取り（select・一覧・ダウンロード）しか行わない。
// 鍵の値は画面にもバックアップファイルにも書き出さない。
// 1つでも取りこぼしの疑いがあれば、バックアップ全体を「失敗」として扱い、
// 途中までのファイルは「.partial」の名前のまま残す（完成品として扱わない）。
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import {
  DEFAULT_BACKUP_ROOT,
  EXPECTED_TABLES,
  assertOutsideProject,
  ddlFromOpenApi,
  fetchOpenApi,
  getArg,
  loadProductionEnv,
  makeMasker,
  parseCsv,
  parseRlsReferenceCsv,
  policySql,
  primaryKeysFromOpenApi,
  projectRefFromUrl,
  safeJoin,
  sha256Buffer,
  readTextLoose,
  sha256File,
  timestamp,
  writeJson,
} from "./common.mjs";

// 1回に頼む行数。Supabase側の上限がこれより少なくても、実際に返ってきた行数だけ進めるので抜けない
const PAGE_SIZE = 1000;
const SCHEMA_MAX_AGE_DAYS = 31;

const { url, serviceKey, anonKey } = loadProductionEnv();
const mask = makeMasker([serviceKey, anonKey]);
const log = (msg) => console.log(mask(msg));
// 完成品には影響しない注意（古い構造のCSV・予定に無い表など）
const notices = [];
const notice = (msg) => {
  notices.push(msg);
  console.log(mask(`  ⚠ ${msg}`));
};
// 取りこぼしの疑い → バックアップ全体を失敗にする
class BackupFailure extends Error {}
const fail = (msg) => {
  throw new BackupFailure(msg);
};

const backupRoot = assertOutsideProject(
  getArg("--out") ?? process.env.TSG_BACKUP_DIR ?? DEFAULT_BACKUP_ROOT
);
const stamp = timestamp();
const finalDir = path.join(backupRoot, "db", stamp);
const workDir = `${finalDir}.partial`;
const storageMirror = path.join(backupRoot, "storage");
const schemaInbox = path.join(backupRoot, "schema-inbox");

const supabase = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function main() {
  const projectRef = projectRefFromUrl(url);
  log("=== Tom's Smile Gym Record バックアップ（読み取りのみ） ===");
  log(`本番のプロジェクトID：${projectRef}`);
  log(`保存先：${finalDir}`);

  if (fs.existsSync(finalDir) || fs.existsSync(workDir)) {
    fail("同じ時刻のバックアップが既にあります。1分ほど待ってからやり直してください");
  }
  fs.mkdirSync(workDir, { recursive: true });
  fs.mkdirSync(schemaInbox, { recursive: true });

  // 1. 表の一覧と列の情報（構造の控え）。取れなければ失敗（主キーが分からないと正しく読めないため）
  log("\n[1/5] 表の一覧と列の情報");
  let spec;
  try {
    spec = await fetchOpenApi(url, serviceKey);
  } catch (e) {
    fail(e.message);
  }
  const found = Object.keys(spec?.definitions ?? {});
  if (found.length === 0) fail("表の一覧が空でした");
  writeJson(path.join(workDir, "structure", "openapi.json"), spec);
  const primaryKeys = primaryKeysFromOpenApi(spec);
  const missing = EXPECTED_TABLES.filter((t) => !found.includes(t));
  if (missing.length > 0) {
    fail(`予定の表が見つかりません：${missing.join(", ")}（表を消した場合は common.mjs の EXPECTED_TABLES を直す）`);
  }
  const extra = found.filter((t) => !EXPECTED_TABLES.includes(t));
  for (const t of extra) notice(`予定に無い表（ビューを含む）も保存します：${t}`);
  const tables = [...EXPECTED_TABLES, ...extra];
  log(`  表：${tables.length}個`);

  // 2. 各表のデータ
  log("\n[2/5] 各表のデータ");
  const tableSummary = {};
  for (const table of tables) {
    const rows = await fetchAllRows(table, primaryKeys[table] ?? []);
    const file = path.join(workDir, "tables", `${table}.json`);
    const body = JSON.stringify(rows, null, 2) + "\n";
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, body, "utf8");
    tableSummary[table] = {
      rows: rows.length,
      primaryKey: primaryKeys[table] ?? [],
      sha256: sha256Buffer(Buffer.from(body, "utf8")),
    };
    log(`  ${table}：${rows.length}行`);
  }

  // 3. ログインアカウントの一覧（復元時の結び付け直しに使う最小限：ID・ログインID・作成日時）
  log("\n[3/5] ログインアカウントの一覧（ID・ログインID・作成日時のみ。パスワードは取得できない）");
  const users = await fetchAuthUsers();
  writeJson(path.join(workDir, "auth", "users.json"), users);
  log(`  アカウント：${users.length}件`);

  // 4. Storage のファイル（増えた分・変わった分だけダウンロード）
  log("\n[4/5] Storage のファイル");
  const storageSummary = await backupStorage();

  // 5. 表の構造・RLS
  //   完全な構造のファイル（pg_dump のSQL・書き出し用SQLのCSV）が schema-inbox にあれば取り込む。
  //   無ければ、APIの説明書から表・列・主キー・外部キーを組み立て、RLSの規則は点検用CSV（rls_full.csv）から組み立てる
  //   置かれたファイルが壊れている・表が足りない場合は失敗
  log("\n[5/5] 表の構造・RLS");
  const schemaSummary = importStructure(spec, tables);

  const manifest = {
    tool: "TSG backup v2",
    createdAt: new Date().toISOString(),
    complete: true,
    projectRef,
    supabaseUrl: url,
    tables: tableSummary,
    authUsers: users.length,
    storage: storageSummary,
    schema: schemaSummary,
    notices,
    personalData:
      "会員情報・記録・動画・ログインID（トレーナーの実際のメールアドレスを含む）を含む。鍵・パスワードは含まない。暗号化された場所に保管し、他人やチャットに送らないこと",
  };
  writeJson(path.join(workDir, "manifest.json"), manifest);
  fs.renameSync(workDir, finalDir);

  log("\n==============================================");
  log("  ✔ 成功：データとファイルのバックアップは完全です");
  log("==============================================");
  log(`保存先：${finalDir}`);
  log(`Storage のファイルの保存先：${storageMirror}`);
  log(`表の構造・RLS：${schemaSummary.label}`);
  log(`注意：${notices.length === 0 ? "なし" : `${notices.length}件（上の ⚠ を確認。控え自体は完全）`}`);
  log("※ 会員の個人情報を含みます。暗号化された場所に保管し、他人やチャットに送らないでください");
}

// 1つの表を全部読む（読み取りのみ）
// - 実際に返ってきた行数だけ進めるので、Supabase側の上限が1000より少なくても抜けない
// - 主キーの順に並べて読み、読んだ後に件数・主キーの重複を確かめる
async function fetchAllRows(table, pk) {
  const count = await countRows(table);
  const rows = [];
  while (rows.length < count) {
    if (pk.length === 0 && rows.length > 0) {
      fail(`${table}：主キーが分からないため、2回以上に分けて正しく読めません`);
    }
    let query = supabase.from(table).select("*");
    for (const col of pk) query = query.order(col, { ascending: true });
    const { data, error } = await query.range(rows.length, rows.length + PAGE_SIZE - 1);
    if (error) fail(`${table} を読めませんでした：${error.message}`);
    if (!Array.isArray(data) || data.length === 0) {
      fail(`${table}：件数は${count}行なのに、${rows.length + 1}行目以降を読めませんでした`);
    }
    rows.push(...data);
  }
  if (rows.length !== count) {
    fail(`${table}：件数（${count}）と読み取った行数（${rows.length}）が違います`);
  }
  // 読み終わった後にもう一度数えて、途中でデータが変わっていないか確かめる
  const countAfter = await countRows(table);
  if (countAfter !== count) {
    fail(`${table}：バックアップ中に行数が変わりました（${count} → ${countAfter}）。誰も入力していない時間にやり直してください`);
  }
  if (pk.length > 0) {
    const keys = new Set(rows.map((r) => JSON.stringify(pk.map((c) => r[c]))));
    if (keys.size !== rows.length) fail(`${table}：同じ行を重ねて読んだ疑いがあります`);
  }
  return rows;
}

async function countRows(table) {
  const { count, error } = await supabase
    .from(table)
    .select("*", { count: "exact", head: true });
  if (error) fail(`${table} の件数を取得できませんでした：${error.message}`);
  if (typeof count !== "number") fail(`${table} の件数が分かりませんでした`);
  return count;
}

// ログインアカウントの一覧（ID・ログインID・作成日時だけ）
async function fetchAuthUsers() {
  const users = [];
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) fail(`ログインアカウントの一覧を取得できませんでした：${error.message}`);
    if (!Array.isArray(data?.users)) fail("ログインアカウントの一覧の形が想定と違います");
    for (const u of data.users) {
      users.push({ id: u.id, email: u.email ?? null, created_at: u.created_at ?? null });
    }
    if (data.users.length < 1000) break;
  }
  return users;
}

// Storage の全バケットのファイルを、保存先の storage フォルダへ写す
// 同じ大きさのファイルが既にあれば、ダウンロードしない
async function backupStorage() {
  const { data: buckets, error } = await supabase.storage.listBuckets();
  if (error) fail(`Storage のバケット一覧を取得できませんでした：${error.message}`);
  if (!Array.isArray(buckets)) fail("Storage のバケット一覧の形が想定と違います");
  writeJson(path.join(workDir, "storage", "buckets.json"), buckets);

  const summary = { buckets: buckets.length, files: 0, downloaded: 0, skipped: 0, bytes: 0 };
  const objects = [];
  for (const bucket of buckets) {
    const files = await listAllFiles(bucket.id, "");
    const bucketDir = path.join(storageMirror, bucket.id);
    for (const f of files) {
      const dest = safeJoin(bucketDir, f.path);
      let downloaded = false;
      if (!(fs.existsSync(dest) && f.size !== null && fs.statSync(dest).size === f.size)) {
        const { data, error: dlError } = await supabase.storage.from(bucket.id).download(f.path);
        if (dlError || !data) {
          fail(`ファイルをダウンロードできませんでした（${bucket.id}/${f.path}）：${dlError?.message ?? "中身が空"}`);
        }
        const buf = Buffer.from(await data.arrayBuffer());
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(`${dest}.download`, buf);
        fs.renameSync(`${dest}.download`, dest);
        downloaded = true;
      }
      const actualSize = fs.statSync(dest).size;
      if (f.size !== null && actualSize !== f.size) {
        fail(`ファイルの大きさが一致しません：${bucket.id}/${f.path}（${f.size} ／ ${actualSize}）`);
      }
      objects.push({
        bucket: bucket.id,
        path: f.path,
        size: actualSize,
        mimetype: f.mimetype,
        updated_at: f.updated_at,
        sha256: await sha256File(dest),
        downloadedThisTime: downloaded,
      });
      summary.files++;
      summary.bytes += actualSize;
      if (downloaded) summary.downloaded++;
      else summary.skipped++;
    }
    log(`  ${bucket.id}（${bucket.public ? "公開" : "非公開"}）：${files.length}ファイル`);
  }
  writeJson(path.join(workDir, "storage", "objects.json"), objects);
  log(`  合計：${summary.files}ファイル（今回ダウンロード ${summary.downloaded}・前回と同じ ${summary.skipped}）`);
  return summary;
}

// フォルダをたどって、バケット内の全ファイルを一覧にする
async function listAllFiles(bucketId, prefix) {
  const result = [];
  for (let offset = 0; ; ) {
    const { data, error } = await supabase.storage.from(bucketId).list(prefix, {
      limit: 1000,
      offset,
      sortBy: { column: "name", order: "asc" },
    });
    if (error) fail(`ファイルの一覧を取得できませんでした（${bucketId}/${prefix}）：${error.message}`);
    if (!Array.isArray(data)) fail(`ファイルの一覧の形が想定と違います（${bucketId}/${prefix}）`);
    for (const item of data) {
      const itemPath = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id === null) {
        result.push(...(await listAllFiles(bucketId, itemPath)));
      } else if (item.name !== ".emptyFolderPlaceholder") {
        result.push({
          path: itemPath,
          size: typeof item.metadata?.size === "number" ? item.metadata.size : null,
          mimetype: item.metadata?.mimetype ?? null,
          updated_at: item.updated_at ?? null,
        });
      }
    }
    if (data.length === 0) break;
    offset += data.length;
  }
  return result;
}

// 表の構造・RLSを structure\schema_rls.sql に保存する（テスト用プロジェクトで表を作り直すためのSQL）
// schema-inbox に置けるもの：
//   *.sql            … pg_dump などで書き出した完全な構造（あれば最優先）
//   *.csv（ddl 列あり）… export_schema_rls.sql を SQL Editor で実行して保存したもの（完全な構造）
//   *.csv（上以外）    … RLSの点検用CSV（rls_full.csv の形）。規則の控えとして使う
// 完全な構造が無ければ、APIの説明書から表・列・主キー・外部キーを組み立てる（推定）
function importStructure(spec, tables) {
  const structureDir = path.join(workDir, "structure");
  fs.mkdirSync(structureDir, { recursive: true });
  const entries = fs
    .readdirSync(schemaInbox)
    .filter((f) => /\.(sql|csv)$/i.test(f))
    .map((f) => ({ f, full: path.join(schemaInbox, f), mtime: fs.statSync(path.join(schemaInbox, f)).mtime }))
    .sort((a, b) => b.mtime - a.mtime);

  const sqlFiles = entries.filter((e) => /\.sql$/i.test(e.f));
  const ddlCsvs = [];
  const rlsCsvs = [];
  for (const e of entries.filter((x) => /\.csv$/i.test(x.f))) {
    const rows = parseCsv(fs.readFileSync(e.full, "utf8"));
    const header = rows[0] ?? [];
    if (header.includes("ddl")) {
      ddlCsvs.push({ ...e, rows, header });
      continue;
    }
    const policies = parseRlsReferenceCsv(readTextLoose(e.full));
    if (policies.length === 0) {
      fail(`schema-inbox に用途の分からないCSVがあります：${e.f}（不要なら別の場所へ移してください）`);
    }
    rlsCsvs.push({ ...e, policies });
  }

  const checkAge = (e, what) => {
    const ageDays = (Date.now() - e.mtime.getTime()) / 86400000;
    if (ageDays > SCHEMA_MAX_AGE_DAYS) {
      notice(`${what}（${e.f}）が${Math.floor(ageDays)}日前のものです。表や規則を変えた場合は書き出し直してください`);
    }
  };
  const tablesIn = (sql) =>
    [...sql.matchAll(/^CREATE TABLE (?:IF NOT EXISTS )?public\.("?)([^\s"(]+)\1 \(/gm)].map((m) => m[2]);
  const policiesIn = (sql) => (sql.match(/^CREATE POLICY /gm) ?? []).length;
  const requireTables = (sql, source) => {
    const lacking = tables.filter((t) => !tablesIn(sql).includes(t));
    if (lacking.length > 0) fail(`${source} に無い表があります：${lacking.join(", ")}（書き出し直してください）`);
    if (policiesIn(sql) === 0) fail(`${source} にRLSの規則がありません`);
  };

  // A. 完全な構造（pg_dump のSQL）
  if (sqlFiles.length > 0) {
    const e = sqlFiles[0];
    const sql = fs.readFileSync(e.full, "utf8");
    requireTables(sql, e.f);
    fs.copyFileSync(e.full, path.join(structureDir, "schema_rls.sql"));
    checkAge(e, "表の構造のSQL");
    const summary = { mode: "full", source: e.f, exportedAt: e.mtime.toISOString(), tables: tablesIn(sql).length, policies: policiesIn(sql) };
    log(`  取り込み：${e.f}（完全な構造・表 ${summary.tables}・RLSの規則 ${summary.policies}）`);
    return { ...summary, label: `完全（${e.f}）` };
  }

  // B. 完全な構造（export_schema_rls.sql の結果のCSV）
  if (ddlCsvs.length > 0) {
    const e = ddlCsvs[0];
    const ddlIndex = e.header.indexOf("ddl");
    const ddl = e.rows[1]?.[ddlIndex];
    if (!ddl) fail(`表の構造・RLSのCSVの形が想定と違います：${e.f}（Excelで開いて保存し直していないか確認）`);
    requireTables(ddl, e.f);
    fs.writeFileSync(path.join(structureDir, "schema_rls.sql"), ddl + "\n", "utf8");
    fs.copyFileSync(e.full, path.join(structureDir, e.f));
    checkAge(e, "表の構造・RLSのCSV");
    const summary = { mode: "full", source: e.f, exportedAt: e.mtime.toISOString(), tables: tablesIn(ddl).length, policies: policiesIn(ddl) };
    log(`  取り込み：${e.f}（完全な構造・表 ${summary.tables}・RLSの規則 ${summary.policies}）`);
    return { ...summary, label: `完全（${e.f}）` };
  }

  // C. 今ある鍵だけで作る（推定）：表・列・主キー・外部キーはAPIの説明書から、RLSの規則は点検用CSVから
  const { creates, foreignKeys, rls } = ddlFromOpenApi(spec, tables);
  const rlsSource = rlsCsvs[0] ?? null;
  const policies = rlsSource ? rlsSource.policies : [];
  const header = [
    "-- Tom's Smile Gym Record：表の構造・RLS（推定・今ある鍵だけで作成）",
    `-- 作成：${new Date().toISOString()}`,
    "-- 表・列・主キー・外部キー：SupabaseのAPIの説明書から組み立て（索引・チェック制約・関数・自動処理は含まれない）",
    rlsSource
      ? `-- RLSの規則：${rlsSource.f}（${rlsSource.mtime.toISOString()} の点検用CSV）から ${policies.length}件`
      : "-- RLSの規則：含まれていない（点検用CSV rls_full.csv を schema-inbox に置くと含まれる）",
    "-- 復元はテスト用プロジェクトの SQL Editor でだけ実行する（本番では実行しない）",
  ].join("\n");
  const sql = [header, ...creates, ...foreignKeys, ...rls, ...policies.map(policySql)].join("\n\n") + "\n";
  const lacking = tables.filter((t) => !tablesIn(sql).includes(t));
  if (lacking.length > 0) fail(`APIの説明書から作れなかった表があります：${lacking.join(", ")}`);
  fs.writeFileSync(path.join(structureDir, "schema_rls.sql"), sql, "utf8");
  if (rlsSource) {
    fs.copyFileSync(rlsSource.full, path.join(structureDir, rlsSource.f));
    checkAge(rlsSource, "RLSの点検用CSV");
  } else {
    notice(`RLSの規則の控えがありません。rls_full.csv を ${schemaInbox} に置くと、次回から含まれます`);
  }
  log(`  作成：表 ${creates.length}・外部キー ${foreignKeys.length}・RLSの規則 ${policies.length}（推定。索引・チェック制約・関数・自動処理は含まれない）`);
  return {
    mode: "estimated",
    source: "openapi",
    rlsSource: rlsSource ? rlsSource.f : null,
    rlsExportedAt: rlsSource ? rlsSource.mtime.toISOString() : null,
    tables: creates.length,
    foreignKeys: foreignKeys.length,
    policies: policies.length,
    label: `推定（表 ${creates.length}・RLSの規則 ${policies.length}。索引・チェック制約・関数・自動処理は含まれない）`,
  };
}

main().catch((e) => {
  console.error(mask("\n=============================================="));
  console.error(mask("  ✖ 失敗：バックアップは完成していません"));
  console.error(mask("=============================================="));
  console.error(mask(`理由：${e?.message ?? e}`));
  console.error(mask(`途中までのファイル：${workDir}（完成品ではないので使わない。確認後に削除してよい）`));
  process.exitCode = 1;
});
