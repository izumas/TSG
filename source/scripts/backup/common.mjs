// バックアップ・復元用プログラムの共通部品（アプリ本体からは使わない）
// 鍵の値は画面・ファイルに出さない。表示するメッセージは maskSecrets() を通す
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

export const PROJECT_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  ".."
);

// 保存先の初期値（アプリ本体とは別のフォルダ）。環境変数 TSG_BACKUP_DIR か --out で変えられる
export const DEFAULT_BACKUP_ROOT = "C:\\TSG-Backup";

// 2026-10-22 時点の表（PROJECT_STATUS.md 53章）＋2026-10-25 に追加した削除の記録の表（66章）。
// 足りない表があれば失敗、増えた表があれば警告する
export const EXPECTED_TABLES = [
  "members",
  "profiles",
  "body_measurements",
  "exercise_catalog",
  "gym_exercise_catalog",
  "member_staff_notes",
  "member_videos",
  "member_video_deletion_logs",
  "reservations",
  "training_records",
  "training_sessions",
  "training_session_exercises",
  "training_session_staff_notes",
  "training_sets",
  "visit_cards",
  "visit_records",
];

// 復元時に入れる順番（親の表が先）。外部キーで失敗した表は次の周回でやり直す
export const RESTORE_ORDER = [
  "members",
  "gym_exercise_catalog",
  "exercise_catalog",
  "body_measurements",
  "member_staff_notes",
  "member_videos",
  "member_video_deletion_logs", // 外部キーなし（動画・会員の削除後も残すため）
  "reservations",
  "training_records",
  "training_sessions",
  "visit_cards",
  "visit_records",
  "training_session_exercises",
  "training_session_staff_notes",
  "training_sets",
  "profiles",
];

// KEY=VALUE 形式の設定ファイルを読む（値は返すだけで表示しない）
export function readEnvFile(file) {
  if (!fs.existsSync(file)) {
    throw new Error(`設定ファイルが見つかりません：${file}`);
  }
  const result = {};
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let value = m[2];
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    result[m[1]] = value;
  }
  return result;
}

// 復元の練習用の設定ファイルの置き場所の初期値（バックアップの保存先とは別のフォルダ）
export const DEFAULT_RESTORE_TARGET_ENV = path.join(
  process.env.USERPROFILE ?? "C:\\",
  "TSG-Restore",
  "restore-target.env"
);

// dir の中（dir 自身を含む）にあるか
export function isInside(dir, target) {
  const rel = path.relative(path.resolve(dir), path.resolve(target));
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

// 本番の接続先と管理者用の鍵を .env.local から読む
// （模擬テストのときだけ、環境変数 TSG_BACKUP_ENV_FILE で別の設定ファイルを指定できる）
export function loadProductionEnv() {
  const env = readEnvFile(
    process.env.TSG_BACKUP_ENV_FILE ?? path.join(PROJECT_DIR, ".env.local")
  );
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      ".env.local に NEXT_PUBLIC_SUPABASE_URL または SUPABASE_SERVICE_ROLE_KEY がありません"
    );
  }
  return { url, serviceKey, anonKey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "" };
}

// https://<ref>.supabase.co → <ref>（プロジェクトID。秘密の値ではない）
export function projectRefFromUrl(url) {
  return new URL(url).hostname.split(".")[0];
}

// メッセージの中に鍵の値が混ざっていたら伏せ字にする
export function makeMasker(secrets) {
  const list = secrets.filter((s) => typeof s === "string" && s.length >= 8);
  return (text) => {
    let out = String(text);
    for (const s of list) {
      out = out.split(s).join("[伏せ字]");
    }
    // 念のため、鍵の形をした文字も伏せる
    out = out.replace(/sb_(secret|publishable)_[A-Za-z0-9_-]+/g, "sb_$1_[伏せ字]");
    out = out.replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[伏せ字]");
    return out;
  };
}

// 保存先がアプリ本体のフォルダの中なら止める
export function assertOutsideProject(dir) {
  const resolved = path.resolve(dir);
  if (isInside(PROJECT_DIR, resolved)) {
    throw new Error(
      `保存先がアプリ本体のフォルダの中です。別のフォルダを指定してください：${resolved}`
    );
  }
  return resolved;
}

// 2026-10-23_1530 の形の日時（このパソコンの時刻）
export function timestamp(date = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}_${p(
    date.getHours()
  )}${p(date.getMinutes())}`;
}

export function sha256Buffer(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

export function sha256File(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    fs.createReadStream(file)
      .on("data", (chunk) => hash.update(chunk))
      .on("end", () => resolve(hash.digest("hex")))
      .on("error", reject);
  });
}

// 決められたフォルダの中だけに書き込む（../ などで外へ出ないようにする）
export function safeJoin(base, relativePath) {
  const resolvedBase = path.resolve(base);
  const dest = path.resolve(resolvedBase, ...relativePath.split("/"));
  if (!dest.startsWith(resolvedBase + path.sep)) {
    throw new Error(`保存先の外を指すファイル名のため止めました：${relativePath}`);
  }
  return dest;
}

// SupabaseのAPIの説明書（OpenAPI）を取る。表の一覧・列・主キーが分かる
export async function fetchOpenApi(url, key) {
  const res = await fetch(`${url}/rest/v1/`, {
    headers: { apikey: key, Accept: "application/openapi+json" },
  });
  if (!res.ok) {
    throw new Error(`表の一覧を取得できませんでした（HTTP ${res.status}）`);
  }
  return res.json();
}

// OpenAPI の説明から「表ごとの主キーの列」を取り出す
export function primaryKeysFromOpenApi(spec) {
  const result = {};
  for (const [table, def] of Object.entries(spec?.definitions ?? {})) {
    const pks = Object.entries(def?.properties ?? {})
      .filter(([, prop]) => String(prop?.description ?? "").includes("<pk/>"))
      .map(([col]) => col);
    result[table] = pks;
  }
  return result;
}

// CSV（SQL Editor の書き出し）を読む。値の中の改行・"" に対応
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  const s = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQuotes) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0] === ""));
}

// ---- 表の構造・RLSを、今ある鍵だけで作るための部品 ------------------------------

// 文字コードが崩れたCSV（Excelで保存し直したもの等）でも、英数字の部分は読めるように1バイトずつ読む
export function readTextLoose(file) {
  return fs.readFileSync(file).toString("latin1");
}

// CSVの1つの値を、位置 i から読む（"..." の中の改行・"" に対応）。読み終わりの位置も返す
function readCsvField(s, i) {
  if (s[i] === '"') {
    let value = "";
    for (let j = i + 1; j < s.length; j++) {
      if (s[j] === '"') {
        if (s[j + 1] === '"') {
          value += '"';
          j++;
        } else {
          return { value, end: j + 1 };
        }
      } else {
        value += s[j];
      }
    }
    return { value, end: s.length };
  }
  let j = i;
  while (j < s.length && s[j] !== "," && s[j] !== "\n" && s[j] !== "\r") j++;
  return { value: s.slice(i, j), end: j };
}

// 2026-10-21 に書き出した RLS の点検用CSV（rls_full.csv の形）から、規則を取り出す
// 日本語の列は文字化けしていても使わない。「場所,表,規則名,操作,種類,{対象者},条件,条件」の並びを探す
export function parseRlsReferenceCsv(text) {
  const policies = [];
  const re =
    /(?:^|[^a-z_])(public|storage),([a-z_]+),([^,\r\n"]+),(SELECT|INSERT|UPDATE|DELETE|ALL),(PERMISSIVE|RESTRICTIVE),(\{[a-z_,]*\}),/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const qual = readCsvField(text, re.lastIndex);
    if (text[qual.end] !== ",") continue;
    const withCheck = readCsvField(text, qual.end + 1);
    const norm = (v) => (v === "null" || v === "" ? null : v);
    policies.push({
      schema: m[1],
      table: m[2],
      name: m[3],
      cmd: m[4],
      permissive: m[5],
      roles: m[6].slice(1, -1).split(",").filter(Boolean),
      qual: norm(qual.value),
      withCheck: norm(withCheck.value),
    });
    re.lastIndex = withCheck.end;
  }
  return policies;
}

const quoteIdent = (name) => (/^[a-z_][a-z0-9_]*$/.test(name) ? name : `"${name.replace(/"/g, '""')}"`);

export function policySql(p) {
  return (
    `CREATE POLICY ${quoteIdent(p.name)} ON ${p.schema}.${quoteIdent(p.table)}` +
    ` AS ${p.permissive} FOR ${p.cmd} TO ${p.roles.join(", ")}` +
    (p.qual !== null ? `\n  USING (${p.qual})` : "") +
    (p.withCheck !== null ? `\n  WITH CHECK (${p.withCheck})` : "") +
    ";"
  );
}

// API の説明書（OpenAPI）から、表・列・主キー・外部キーを作るSQLを組み立てる（推定）
// 列の型・初期値・NOT NULL は説明書に出る範囲。索引・チェック制約・関数・自動処理は含まれない
export function ddlFromOpenApi(spec, tables) {
  const defs = spec?.definitions ?? {};
  const creates = [];
  const foreignKeys = [];
  for (const table of tables) {
    const def = defs[table];
    if (!def) continue;
    const required = new Set(def.required ?? []);
    const cols = [];
    const pks = [];
    for (const [col, prop] of Object.entries(def.properties ?? {})) {
      const desc = String(prop?.description ?? "");
      let type = prop?.format ?? { string: "text", integer: "integer", number: "numeric", boolean: "boolean" }[prop?.type] ?? "text";
      let note = "";
      if (type === "character varying" && typeof prop?.maxLength === "number") type = `character varying(${prop.maxLength})`;
      if (Array.isArray(prop?.enum) && !/^(text|character varying)/.test(type)) {
        note = ` /* 元は列挙型 ${type} */`;
        type = "text";
      }
      let line = `  ${quoteIdent(col)} ${type}`;
      if (prop?.default !== undefined) {
        const d = prop.default;
        if (typeof d === "number" || typeof d === "boolean") line += ` DEFAULT ${d}`;
        else if (/^[A-Za-z_][\w.]*\(.*\)$/.test(String(d))) line += ` DEFAULT ${d}`;
        else line += ` DEFAULT '${String(d).replace(/'/g, "''")}'`;
      }
      if (required.has(col)) line += " NOT NULL";
      cols.push(line + note);
      if (desc.includes("<pk/>")) pks.push(quoteIdent(col));
      const fk = desc.match(/<fk table='([^']+)' column='([^']+)'\/>/);
      if (fk) {
        foreignKeys.push(
          `ALTER TABLE public.${quoteIdent(table)} ADD FOREIGN KEY (${quoteIdent(col)}) REFERENCES public.${quoteIdent(fk[1])} (${quoteIdent(fk[2])});`
        );
      }
    }
    if (pks.length > 0) cols.push(`  PRIMARY KEY (${pks.join(", ")})`);
    creates.push(`CREATE TABLE IF NOT EXISTS public.${quoteIdent(table)} (\n${cols.join(",\n")}\n);`);
  }
  const rls = tables
    .filter((t) => defs[t])
    .map((t) => `ALTER TABLE public.${quoteIdent(t)} ENABLE ROW LEVEL SECURITY;`);
  return { creates, foreignKeys, rls };
}

export function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + "\n", "utf8");
}

export function getArg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

export function hasFlag(name) {
  return process.argv.includes(name);
}
