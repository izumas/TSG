"use client";

import dynamic from "next/dynamic";

// VisitCalendar内部はnew Date()（今日判定・表示中の年月の初期値）を描画時に使っており、
// サーバー（Next.jsのSSR時）とクライアント（実際に開いた端末）の時刻・タイムゾーンが
// 食い違うと、日付ボタンのclassNameがサーバー描画とクライアント描画で一致せず
// Hydration Errorになる（実機のiPad Safariで確認済み）。
// ssr: false でクライアントのみの描画にすることで、サーバー側の描画結果と
// 比較（ハイドレーション）されること自体をなくし、この不一致を根本的に避ける。
// VisitCalendar.tsx自体のロジック・見た目・クリック処理は一切変更していない。
const VisitCalendar = dynamic(() => import("./VisitCalendar"), {
  ssr: false,
});

export default VisitCalendar;
