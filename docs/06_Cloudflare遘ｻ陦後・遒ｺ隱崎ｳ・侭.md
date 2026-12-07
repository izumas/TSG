# 06 Cloudflare（Pages / Workers）への移行の確認資料

作成日：2026-11-19

> 所有者は公開先として Cloudflare を検討しています。
> この資料は、**アプリ側の事実**（コードから確認できること）と、**確認していただきたい質問**をまとめたものです。
> Cloudflare 側の最新の対応状況（Next.js 16 への対応など）は作成者が確認できていないため、判断をお願いします。

## 1. 移行に関わるアプリ側の事実
| 項目 | 内容 | 根拠 |
|---|---|---|
| フレームワーク | Next.js **16.3.0**（App Router・Turbopack） | `package.json` |
| 静的書き出しでは動かない | サーバー処理がある：Server Components（ページごとに Supabase をサーバーで読む）、Server Actions 4ファイル、全リクエストの入口処理 `src/proxy.ts` | `src/app/**/actions.ts`、`delete-actions.ts`、`proxy.ts` |
| 入口処理の実行環境 | Next.js 16 の Proxy は **Node.js ランタイム固定**（`runtime` の指定は不可） | Next.js 16 の公式ドキュメント（`node_modules/next/dist/docs/` の proxy.md） |
| API Route | なし（`route.ts` は0件） | |
| Node.js 専用の機能の利用 | アプリ本体（`src`）では `fs`・`path`・`crypto` などを直接使っていない。`next.config.ts` で `fs` を空モジュールに置き換えている（OpenCV.js のブラウザ向けの対処） | `next.config.ts`、`src/lib/emptyNodeModule.ts` |
| サーバー専用の秘密値 | `SUPABASE_SERVICE_ROLE_KEY` の1つだけ（`server-only` で守っている） | `src/lib/supabase/admin.ts` |
| 公開値 | `NEXT_PUBLIC_SUPABASE_URL`・`NEXT_PUBLIC_SUPABASE_ANON_KEY`（**ビルド時に埋め込まれる**） | |
| Cookie セッション | `@supabase/ssr` が Cookie を読み書きする（Proxy・Server Components・Server Actions） | `src/lib/supabase/server.ts`、`proxy.ts` |
| 動画 | ブラウザから Supabase Storage へ直接アップロードし、署名付き URL で再生する。**動画データはアプリのサーバーを通らない** | `src/lib/memberVideos.ts` |
| 動画の自動削除 | Supabase の Edge Function＋pg_cron。**アプリの配置先に依存しない** | 01 の 7章 |
| QR読み取り（WASM・OpenCV） | ブラウザ内だけで動く。サーバー側の処理は無い。ただしクライアント向けの資産は大きめ | `src/lib/df870*.ts`、`QrScanButton.tsx` |
| フォント | 同梱の woff2（外部の CDN は使わない） | `src/app/fonts/` |
| 画像最適化 | `next/image` は使っていない（ロゴは SVG）。画像最適化のサービスは不要の見込み | `src` 内の検索 |
| 店内専用の設定 | `allowedDevOrigins: ["192.168.0.91"]`（開発サーバー専用。公開時には影響しない）。HTTPS 入口・自動起動のスクリプトは店内 PC 専用で、移行の対象外 | `next.config.ts`、`scripts/` |

## 2. 確認していただきたい質問
1. Next.js 16.3（Proxy・Server Actions・Server Components）を Cloudflare で動かす場合、推奨される方法は何ですか（Pages か Workers か、使う変換ツールとその Next.js 16 への対応状況）
2. Node.js ランタイム固定の `proxy.ts` は、Cloudflare 上でそのまま動きますか。書き換えが必要な場合、どの範囲ですか
3. `@supabase/ssr` の Cookie の読み書き（セッションの更新）は、Cloudflare 上で問題なく動きますか
4. `SUPABASE_SERVICE_ROLE_KEY` を秘密の値として安全に置く方法と、本番・プレビュー環境で鍵を分ける方法は何ですか
5. QR 読み取り用の WASM・OpenCV.js（ブラウザ側の資産）のサイズは、配信の制限に掛かりますか
6. 無料枠の範囲で運用できますか（リクエスト数・CPU 時間・ビルド時間）。利用者はトレーナー1名と、将来は会員数十名の見込みです
7. Vercel と比べて、このアプリで注意すべき違いはありますか（セキュリティヘッダーの付け方、ログに個人情報が残らない設定など）
8. Supabase Auth の Site URL・Redirect URLs、2段階認証（04 A4）の導入と、移行の作業順序に関する推奨はありますか

## 3. 所有者の前提・制約
- 会員データ・Supabase の設定は、所有者の許可なく変更しない（検証は別プロジェクトで行う）
- 費用はできるだけ無料枠の範囲に収めたい
- 現在の店内での運用（PC の開発サーバー＋iPad）は、移行が終わるまで続ける
