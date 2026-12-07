"use client";

import { useEffect, useState } from "react";
import { getTodayInJapan } from "@/lib/todayInJapan";

// 日本時間の今日（"YYYY-MM-DD"）。画面を開いたまま日付が変わっても、1分以内に新しい日付になる
// （在籍年数などの表示を最新にするため・76章）
export function useTodayInJapan(): string {
  const [today, setToday] = useState(() => getTodayInJapan());

  useEffect(() => {
    const timer = setInterval(() => setToday(getTodayInJapan()), 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  return today;
}
