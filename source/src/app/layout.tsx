import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";
import { Suspense } from "react";
import AuthHeader from "@/components/AuthHeader";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// 数字の0〜9だけに使うフォント（IBM Plex Sans・OFLライセンス。fonts/IBM-Plex-Sans-LICENSE.txt）。
// 「1」に土台の横線があり、細く見えにくい。全数字が同じ幅（tabular-nums と同じ幅）。
// アプリに同梱するので、iPadにフォントが無くても同じ字形で表示される。
// unicode-range で数字だけに限るので、日本語・英字のフォントは変わらない。
// 代替フォントの自動生成は切る（範囲の指定が効かず、英字まで変わってしまうため）
const digitsFont = localFont({
  src: [
    { path: "./fonts/ibm-plex-sans-latin-400.woff2", weight: "400" },
    { path: "./fonts/ibm-plex-sans-latin-500.woff2", weight: "500" },
    { path: "./fonts/ibm-plex-sans-latin-600.woff2", weight: "600" },
    { path: "./fonts/ibm-plex-sans-latin-700.woff2", weight: "700" },
  ],
  variable: "--font-digits",
  declarations: [{ prop: "unicode-range", value: "U+0030-0039" }],
  adjustFontFallback: false,
});

export const metadata: Metadata = {
  // ブラウザのタブ・ホーム画面に追加したときの名前（利用者向けのため日本語。
  // 「Tom's Smile Gym」はジム名のため、会員一覧の見出しと同じ表記のまま使う）
  title: "Tom's Smile Gym 会員記録",
  description: "Tom's Smile Gymの会員・トレーニング・身体測定の記録",
  // iOS Safari等が電話番号らしき文字列を検出して自動的に<a href="tel:...">へ
  // 書き換えてしまい、Reactのhydration時にサーバー側の見た目（プレーンテキスト）と
  // 食い違ってhydration errorになるのを防ぐ（会員情報の電話番号表示で発生）
  other: {
    "format-detection": "telephone=no",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // data-scroll-behavior="smooth"：globals.cssのなめらかスクロール（scroll-behavior: smooth）は
    // 画面内の移動ではそのまま使い、画面を切り替えたときだけNext.jsが一時的に止めて
    // 先頭へすぐ移動させる（Next.js 16の指定方法。これが無いと開発中に黄色い警告が出る）
    <html
      lang="ja"
      data-scroll-behavior="smooth"
      className={`${geistSans.variable} ${geistMono.variable} ${digitsFont.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <Suspense fallback={null}>
          <AuthHeader />
        </Suspense>
        {children}
      </body>
    </html>
  );
}
