// バックアップを「別のテスト用プロジェクト」にだけ戻す復元用プログラム（アプリ本体からは使わない）
// 本番には絶対に書き戻さない：復元先が本番と同じプロジェクトなら、何もせずに止まる
//
// 使い方（プロジェクトのフォルダで）：
//   node scripts/backup/restore-to-test.mjs C:\TSG-Backup\db\2026-10-26_2100
//       → 確認だけ（復元先の点検と計画の表示。何も書き込まない）
//   node scripts/backup/restore-to-test.mjs C:\TSG-Backup\db\2026-10-26_2100 --execute
//       → テスト用プロジェクトへ実際に復元する（プロジェクトIDの入力で最終確認）
//
// 復元先の設定は %USERPROFILE%\TSG-Restore\restore-target.env に置く（手順書を参照。--target-env で変更可）
// テスト用の鍵が入るため、バックアップの保存先・アプリ本体のフォルダの中には置けない
//   RESTORE_TARGET_SUPABASE_URL=https://<テスト用プロジェクトのID>.supabase.co
//   RESTORE_TARGET_SERVICE_ROLE_KEY=<テスト用プロジェクトの管理者用の鍵>
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { createClient } from "@supabase/supabase-js";
import {
  DEFAULT_RESTORE_TARGET_ENV,
  PROJECT_DIR,
  RESTORE_ORDER,
  getArg,
  hasFlag,
  isInside,
  loadProductionEnv,
  makeMasker,
  projectRefFromUrl,
  readEnvFile,
  safeJoin,
} from "./common.mjs";

const CHUNK_SIZE = 500;
const MAX_PASSES = 5;

// 本番との照合には必ず本物の .env.local を使う（模擬テスト用の切り替えは復元では使わない）
delete process.env.TSG_BACKUP_ENV_FILE;
const prod = loadProductionEnv();
const backupDir = process.argv[2] && !process.argv[2].startsWith("--") ? path.resolve(process.argv[2]) : null;
const execute = hasFlag("--execute");
const includeProfiles = hasFlag("--include-profiles");

let mask = makeMasker([prod.serviceKey, prod.anonKey]);
const log = (msg) => console.log(mask(msg));

async function main() {
  log("=== Tom's Smile Gym Record 復元（テスト用プロジェクトへ） ===");
  if (!backupDir) throw new Error("復元するバックアップのフォルダを指定してください（手順書を参照）");
  if (backupDir.endsWith(".partial")) throw new Error("途中で止まったバックアップ（.partial）は使えません");

  const manifest = JSON.parse(fs.readFileSync(path.join(backupDir, "manifest.json"), "utf8"));
  const backupRoot = path.resolve(backupDir, "..", "..");
  if (manifest.complete !== true) {
    throw new Error("完成していないバックアップです（manifest.json に完成の印がありません）");
  }
  const targetEnvFile = path.resolve(getArg("--target-env") ?? DEFAULT_RESTORE_TARGET_ENV);
  if (isInside(backupRoot, targetEnvFile) || isInside(PROJECT_DIR, targetEnvFile)) {
    throw new Error(
      `復元先の設定ファイル（テスト用の鍵入り）を、バックアップの保存先やアプリのフォルダの中に置かないでください：${targetEnvFile}`
    );
  }
  const targetEnv = readEnvFile(targetEnvFile);
  const targetUrl = targetEnv.RESTORE_TARGET_SUPABASE_URL;
  const targetKey = targetEnv.RESTORE_TARGET_SERVICE_ROLE_KEY;
  if (!targetUrl || !targetKey) {
    throw new Error(`${targetEnvFile} に RESTORE_TARGET_SUPABASE_URL と RESTORE_TARGET_SERVICE_ROLE_KEY を書いてください`);
  }
  mask = makeMasker([prod.serviceKey, prod.anonKey, targetKey]);

  // 本番への書き戻しを防ぐ（どれか1つでも当てはまれば止める）
  const prodRef = projectRefFromUrl(prod.url);
  const targetRef = projectRefFromUrl(targetUrl);
  if (
    targetRef === prodRef ||
    targetRef === manifest.projectRef ||
    targetKey === prod.serviceKey ||
    new URL(targetUrl).host === new URL(prod.url).host
  ) {
    throw new Error("復元先が本番のプロジェクトです。本番には書き戻せません。テスト用プロジェクトを指定してください");
  }

  log(`バックアップ：${backupDir}（${manifest.createdAt}・本番 ${manifest.projectRef}）`);
  log(`復元先（テスト用）：${targetRef}`);

  const target = createClient(targetUrl, targetKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 復元先の点検：表があること・空であること
  const tables = Object.keys(manifest.tables);
  const plan = [];
  const problems = [];
  for (const table of tables) {
    const { count, error } = await target.from(table).select("*", { count: "exact", head: true });
    if (error) {
      problems.push(`${table}：表がありません（先に schema_rls.sql をテスト用プロジェクトで実行）`);
      continue;
    }
    if ((count ?? 0) > 0) {
      problems.push(`${table}：すでに ${count} 行あります（空のテスト用プロジェクトを使ってください）`);
      continue;
    }
    const skip = table === "profiles" && !includeProfiles;
    plan.push({ table, rows: manifest.tables[table].rows, skip });
  }

  log("\n復元の計画：");
  for (const p of plan) {
    log(`  ${p.table}：${p.rows}行${p.skip ? "（入れない：ログインアカウントが無いため。手順書を参照）" : ""}`);
  }
  log(`  Storage：${manifest.storage?.files ?? 0}ファイル`);
  if (problems.length > 0) {
    log("\n復元先に問題があるため、止めました：");
    for (const p of problems) log(`  ✖ ${p}`);
    process.exitCode = 1;
    return;
  }

  if (!execute) {
    log("\n確認だけで終了しました（何も書き込んでいません）。復元するには --execute を付けて実行してください");
    return;
  }

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question(`\n最終確認：復元先のテスト用プロジェクトID（${targetRef}）を入力してください：`)).trim();
  rl.close();
  if (answer !== targetRef) {
    log("入力が一致しないため、止めました（何も書き込んでいません）");
    process.exitCode = 1;
    return;
  }

  // 表のデータ：親の表から順に入れ、外部キーで入らなかった表は次の周回でやり直す
  const pending = [...RESTORE_ORDER.filter((t) => tables.includes(t)), ...tables.filter((t) => !RESTORE_ORDER.includes(t))]
    .filter((t) => !(t === "profiles" && !includeProfiles));
  for (let pass = 1; pending.length > 0 && pass <= MAX_PASSES; pass++) {
    log(`\n表のデータ（${pass}周目）`);
    for (const table of [...pending]) {
      const rows = JSON.parse(fs.readFileSync(path.join(backupDir, "tables", `${table}.json`), "utf8"));
      const error = await insertRows(target, table, rows);
      if (!error) {
        pending.splice(pending.indexOf(table), 1);
        log(`  ✔ ${table}：${rows.length}行`);
      } else if (error.code === "23503") {
        log(`  … ${table}：親の表がまだのため、次の周回でやり直します`);
      } else {
        throw new Error(`${table} を入れられませんでした：${error.message}`);
      }
    }
  }
  if (pending.length > 0) {
    throw new Error(`入れられなかった表があります：${pending.join(", ")}`);
  }

  // Storage のファイル
  log("\nStorage のファイル");
  const buckets = JSON.parse(fs.readFileSync(path.join(backupDir, "storage", "buckets.json"), "utf8"));
  const objects = JSON.parse(fs.readFileSync(path.join(backupDir, "storage", "objects.json"), "utf8"));
  for (const b of buckets) {
    const { error: getError } = await target.storage.getBucket(b.id);
    if (getError) {
      const { error: createError } = await target.storage.createBucket(b.id, {
        public: b.public,
        fileSizeLimit: b.file_size_limit ?? undefined,
        allowedMimeTypes: b.allowed_mime_types ?? undefined,
      });
      if (createError) throw new Error(`バケット ${b.id} を作れませんでした：${createError.message}`);
    }
  }
  let uploaded = 0;
  for (const o of objects) {
    const file = safeJoin(path.join(backupRoot, "storage", o.bucket), o.path);
    const { error } = await target.storage
      .from(o.bucket)
      .upload(o.path, fs.readFileSync(file), { contentType: o.mimetype ?? undefined, upsert: false });
    if (error) throw new Error(`ファイルを入れられませんでした（${o.bucket}/${o.path}）：${error.message}`);
    uploaded++;
  }
  log(`  ✔ ${uploaded}ファイル`);

  // 件数の照合
  log("\n件数の照合（バックアップ ／ テスト用プロジェクト）");
  let mismatch = 0;
  for (const p of plan) {
    if (p.skip) continue;
    const { count } = await target.from(p.table).select("*", { count: "exact", head: true });
    const ok = count === p.rows;
    if (!ok) mismatch++;
    log(`  ${ok ? "✔" : "✖"} ${p.table}：${p.rows} ／ ${count}`);
  }
  log(mismatch === 0 ? "\n=== 復元完了：件数はすべて一致 ===" : `\n=== 復元完了：${mismatch}表で件数が違います ===`);
}

async function insertRows(client, table, rows) {
  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    const { error } = await client.from(table).upsert(rows.slice(i, i + CHUNK_SIZE));
    if (error) return error;
  }
  return null;
}

main().catch((e) => {
  console.error(mask(`\n✖ 復元を中止しました：${e?.message ?? e}`));
  process.exitCode = 1;
});
