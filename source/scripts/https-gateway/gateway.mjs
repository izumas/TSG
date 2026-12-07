// Tom's Smile Gym Record - HTTPS入口（3443番）
// https://192.168.0.91:3443 で受けた通信を、そのまま http://127.0.0.1:3000（今の開発サーバー）へ渡す。
// iPadのSafariでカメラを使うには「安全な接続（https）」が必要なため、そのための入口だけを足す。
//
// 安全のための決まり:
// - 3000番のサーバー・package.json・next.config には一切手を加えない（このファイルは別のプログラム）
// - 証明書は 2026-08-18 に mkcert で作った certs/192.168.0.91+2.pem をそのまま使う（作り直さない）
// - 秘密鍵の中身は画面にもログにも出さない。通信の中身（クッキー・入力内容・URL）も記録しない
// - Node.js に最初から入っている機能だけを使う（新しい部品は入れない）
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const LISTEN_PORT = 3443;
const TARGET_HOST = "127.0.0.1";
const TARGET_PORT = 3000;
const CERT_FILE = path.join(projectDir, "certs", "192.168.0.91+2.pem");
const KEY_FILE = path.join(projectDir, "certs", "192.168.0.91+2-key.pem");

function log(message) {
  const time = new Date().toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" });
  console.log(`[${time}] ${message}`);
}

let tlsOptions;
try {
  tlsOptions = { cert: fs.readFileSync(CERT_FILE), key: fs.readFileSync(KEY_FILE) };
} catch {
  log(`証明書のファイルを読み込めませんでした（${path.relative(projectDir, CERT_FILE)} と鍵のファイル）。起動を中止します。`);
  process.exit(1);
}

// 3000番へ渡すときの通信の情報（宛先の Host はそのまま渡す。Next.js の安全確認のため）
function forwardedHeaders(req) {
  const headers = { ...req.headers };
  headers["x-forwarded-proto"] = "https";
  headers["x-forwarded-port"] = String(LISTEN_PORT);
  const remote = req.socket.remoteAddress ?? "";
  headers["x-forwarded-for"] = headers["x-forwarded-for"]
    ? `${headers["x-forwarded-for"]}, ${remote}`
    : remote;
  return headers;
}

const UNAVAILABLE_PAGE = `<!doctype html><html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>サーバーに接続できません</title></head>
<body style="font-family:sans-serif;padding:24px;line-height:1.7;background:#ffffff;color:#111827">
<h1 style="font-size:20px">アプリのサーバーに接続できませんでした</h1>
<p>パソコンで「サーバー起動」を実行してから、このページを読み込み直してください。</p>
</body></html>`;

const server = https.createServer(tlsOptions, (req, res) => {
  const upstream = http.request(
    {
      host: TARGET_HOST,
      port: TARGET_PORT,
      method: req.method,
      path: req.url,
      headers: forwardedHeaders(req),
    },
    (upstreamRes) => {
      res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.statusMessage, upstreamRes.rawHeaders);
      upstreamRes.pipe(res);
    }
  );
  upstream.on("error", (err) => {
    log(`3000番のサーバーに接続できませんでした（${err.code ?? "不明"}）`);
    if (!res.headersSent) {
      res.writeHead(502, { "content-type": "text/html; charset=utf-8" });
      res.end(UNAVAILABLE_PAGE);
    } else {
      res.destroy();
    }
  });
  req.on("aborted", () => upstream.destroy());
  req.pipe(upstream);
});

// 画面の自動更新（開発サーバーの WebSocket）も、そのまま3000番へつなぐ
server.on("upgrade", (req, socket, head) => {
  const upstream = net.connect(TARGET_PORT, TARGET_HOST, () => {
    const headers = forwardedHeaders(req);
    let raw = `${req.method} ${req.url} HTTP/${req.httpVersion}\r\n`;
    for (const [name, value] of Object.entries(headers)) {
      for (const v of Array.isArray(value) ? value : [value]) raw += `${name}: ${v}\r\n`;
    }
    upstream.write(raw + "\r\n");
    if (head && head.length) upstream.write(head);
    upstream.pipe(socket);
    socket.pipe(upstream);
  });
  upstream.on("error", () => socket.destroy());
  socket.on("error", () => upstream.destroy());
});

// 証明書を信頼していない端末からの接続失敗などは、よくあることなので一行だけ記録する
server.on("tlsClientError", (err) => {
  log(`暗号化の接続に失敗した端末がありました（${err.code ?? "不明"}）`);
});

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    log(`${LISTEN_PORT} 番はすでに使われています（HTTPS入口がすでに動いている可能性があります）。起動を中止します。`);
  } else {
    log(`HTTPS入口でエラーが起きました（${err.code ?? err.message}）`);
  }
  process.exit(1);
});

server.listen(LISTEN_PORT, () => {
  log(`HTTPS入口を起動しました：https://192.168.0.91:${LISTEN_PORT} → http://localhost:${TARGET_PORT}`);
});
