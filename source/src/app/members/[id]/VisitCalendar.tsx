"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import CalendarTrainingDetail from "./CalendarTrainingDetail";

const supabase = createSupabaseBrowserClient();

const WEEKDAY_LABELS = ["日", "月", "火", "水", "木", "金", "土"];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatDateKey(year: number, month: number, day: number): string {
  return `${year}-${pad2(month + 1)}-${pad2(day)}`;
}

function todayKey(): string {
  const now = new Date();
  return formatDateKey(now.getFullYear(), now.getMonth(), now.getDate());
}

// "2026-09-04" のようなdateKeyを「2026年9月4日」の表示に変換する
function formatJapaneseDateFromKey(dateKey: string): string {
  const [year, month, day] = dateKey.split("-");
  return `${year}年${Number(month)}月${Number(day)}日`;
}

// カレンダーの日付マス上だけで使う、トレーニング部位名の1文字略称。
// DB上のbody_part名・詳細モーダルの表示（正式名称）には影響しない、表示専用の変換。
const BODY_PART_ABBREVIATIONS: Record<string, string> = {
  胸: "胸",
  背中: "背",
  脚: "脚",
  肩: "肩",
  二頭: "二",
  三頭: "三",
  前腕: "前",
  腹: "腹",
  尻: "尻",
  ストレッチ: "ス",
  会話: "話",
};

function abbreviateBodyPart(bodyPart: string): string {
  return BODY_PART_ABBREVIATIONS[bodyPart] ?? bodyPart;
}

// large表示（会員詳細トップ画面）の大きさ。画面の横幅（vw）に合わせて大きさが変わり、
// clamp(最小, 横幅に比例, 最大)で上限・下限を決めている。
// ・iPad縦画面（横幅約770〜830px）：マスの高さ約80px・日付約23px・「来」/部位約15px
// ・スマートフォン（横幅約390px）：最小値で止まり、7列が画面からはみ出さない
// 見た目が崩れないよう、CSSクラスではなくインラインスタイルで指定する。
// 大きさだけの指定で、来店記録の保存・削除・表示の動作には関係しない
const LARGE_TITLE_STYLE = { fontSize: "clamp(16px, 2.6vw, 22px)" } as const;
const LARGE_COUNT_STYLE = { fontSize: "clamp(12px, 1.9vw, 15px)" } as const;
const LARGE_WEEKDAY_STYLE = { fontSize: "clamp(12px, 2.2vw, 18px)" } as const;
const LARGE_GRID_STYLE = { gap: "clamp(2px, 0.7vw, 8px)" } as const;
const LARGE_CELL_STYLE = {
  minHeight: "clamp(46px, 10vw, 88px)",
  fontSize: "clamp(15px, 2.9vw, 26px)",
  borderRadius: "clamp(8px, 1.4vw, 14px)",
  paddingTop: "clamp(2px, 0.6vw, 6px)",
  paddingBottom: "clamp(2px, 0.6vw, 6px)",
} as const;
const LARGE_MARK_STYLE = {
  fontSize: "clamp(10px, 1.9vw, 16px)",
  lineHeight: 1.2,
} as const;

// 会員ごとの来店日をカレンダーで管理する。
// 日付をクリックすると来店の記録／取り消しを切り替える（トグル方式）ため、
// 誤って登録してしまっても、もう一度同じ日をクリックするだけで簡単に直せる。
export default function VisitCalendar({
  memberId,
  initialVisitDates,
  trainingBodyPartsByDate,
  trainingDates,
  canManage,
  large = false,
}: {
  memberId: string;
  initialVisitDates: string[];
  // その日にトレーニングした部位名（表示用に集計済み・重複なし）。記録が無い日付は含まれない。
  trainingBodyPartsByDate: Record<string, string[]>;
  // 保存済みのトレーニング記録がある日付（ウォームアップだけの日も含む）。
  // この日をタップすると、詳細ポップアップにその日のトレーニング内容（参照専用）を出す
  trainingDates: string[];
  canManage: boolean;
  // trueのとき、日付の数字と各日のマスを大きく表示する（会員詳細トップ画面。トレーナー用・会員用とも）。
  // 見た目の大きさだけを変え、記録・取り消し・詳細表示などの動作は変えない。
  // 確実に反映されるよう、大きさはインラインスタイルで指定する
  large?: boolean;
}) {
  const [visitDates, setVisitDates] = useState<Set<string>>(
    () => new Set(initialVisitDates)
  );
  const [viewYear, setViewYear] = useState(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(() => new Date().getMonth());
  const [togglingDate, setTogglingDate] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  // 来店記録がある日をクリックしたときに開く詳細モーダルで表示中の日付
  // （nullなら非表示）。ここに値が入っている間は、即削除は行わない。
  const [detailDate, setDetailDate] = useState<string | null>(null);
  const trainingDateSet = new Set(trainingDates);

  // このカレンダーはnew Date()（今日判定・表示中の年月の初期値）を使うため、
  // サーバー描画とクライアント描画で日時が食い違うとHydration Errorになる。
  // マウント前（サーバー描画時、およびクライアントの最初の描画）は必ずnullを
  // 描画し、マウント後（クライアントでのみ実行されるuseEffect）にのみ実際の
  // カレンダーを描画することで、サーバー/クライアントの出力を常に一致させる。
  // next/dynamic(ssr:false)による別チャンク読み込みは行わないため、
  // 読み込みタイミングに起因するイベント紐付けの不安定さも避けられる。
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    // クライアントでマウントされた後にだけtrueにする、意図的な「マウント検知」用の
    // setState。サーバー描画・クライアント初回描画を必ずnullで一致させるための
    // 標準的なパターンであり、外部システムとの同期ではないためこのルールの
    // 警告は意図的に無視する。
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
  }, []);

  function goToPreviousMonth() {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function goToNextMonth() {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  async function toggleVisit(dateKey: string) {
    if (!canManage || togglingDate) {
      return;
    }

    setTogglingDate(dateKey);
    setMessage("");
    const alreadyVisited = visitDates.has(dateKey);

    try {
      if (alreadyVisited) {
        const { error } = await supabase
          .from("visit_records")
          .delete()
          .eq("member_id", memberId)
          .eq("visit_date", dateKey);

        if (error) {
          throw error;
        }

        setVisitDates((prev) => {
          const next = new Set(prev);
          next.delete(dateKey);
          return next;
        });
      } else {
        const { error } = await supabase
          .from("visit_records")
          .insert({ member_id: memberId, visit_date: dateKey });

        if (error) {
          throw error;
        }

        setVisitDates((prev) => new Set(prev).add(dateKey));
      }
    } catch (err) {
      console.error(err);
      setMessage("来店記録の更新に失敗しました。もう一度お試しください。");
    } finally {
      setTogglingDate(null);
    }
  }

  if (!mounted) {
    return null;
  }

  const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }

  const today = todayKey();

  // 表示中の月に含まれる来店日（visit_records）の数をそのまま数える。
  // 自動登録・手動登録の区別なく、同じ会員・同じ日付は1件としてカウントされる
  // （visit_recordsがmember_id+visit_dateで一意のため、重複自体が発生しない）。
  const monthPrefix = `${viewYear}-${pad2(viewMonth + 1)}-`;
  const visitCountThisMonth = Array.from(visitDates).filter((date) =>
    date.startsWith(monthPrefix)
  ).length;

  return (
    <div className="mt-2 rounded-2xl border border-gray-200 px-3 pt-2 pb-3 lg:px-5 lg:pt-5 lg:pb-6">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={goToPreviousMonth}
          aria-label="前の月"
          className="flex h-11 items-center justify-center rounded-lg border border-gray-200 bg-white px-3 text-base text-gray-700 hover:bg-gray-50"
        >
          ＜
        </button>

        <div className="min-w-0 flex-1 px-2 text-center">
          <div
            className="text-base font-bold text-gray-900 lg:text-lg"
            style={large ? LARGE_TITLE_STYLE : undefined}
          >
            {viewYear}年{viewMonth + 1}月　来店記録
          </div>
          <div
            className="mt-0.5 text-xs text-gray-500"
            style={large ? LARGE_COUNT_STYLE : undefined}
          >
            今月の来店回数：{visitCountThisMonth}回
          </div>
        </div>

        <button
          type="button"
          onClick={goToNextMonth}
          aria-label="次の月"
          className="flex h-11 items-center justify-center rounded-lg border border-gray-200 bg-white px-3 text-base text-gray-700 hover:bg-gray-50"
        >
          ＞
        </button>
      </div>

      <div
        className="mt-2 grid grid-cols-7 text-center text-xs text-gray-500 lg:mt-3 lg:text-sm"
        style={large ? LARGE_WEEKDAY_STYLE : undefined}
      >
        {WEEKDAY_LABELS.map((label) => (
          <div key={label}>{label}</div>
        ))}
      </div>

      <div
        className="mt-1 grid grid-cols-7 gap-0.5 lg:mt-1.5 lg:gap-1"
        style={large ? LARGE_GRID_STYLE : undefined}
      >
        {cells.map((day, index) => {
          if (day === null) {
            return <div key={`blank-${index}`} />;
          }

          const dateKey = formatDateKey(viewYear, viewMonth, day);
          const visited = visitDates.has(dateKey);
          const isToday = dateKey === today;
          const bodyParts = trainingBodyPartsByDate[dateKey] ?? [];
          const hasTraining = trainingDateSet.has(dateKey);
          // 会員本人は、トレーニング記録がある日だけ内容の確認のために押せる（来店記録の操作はできない）
          const canOpen = canManage || hasTraining;
          const isDisabled = !canOpen || togglingDate === dateKey;

          return (
            <button
              key={dateKey}
              type="button"
              onClick={() => {
                if (!canOpen) {
                  return;
                }
                // 来店記録またはトレーニング記録がある日は、その場で削除・作成せずまず詳細を表示する。
                // どちらも無い日は、従来通りクリックでそのまま来店記録を作成する（トレーナーのみ）。
                if (visited || hasTraining) {
                  setDetailDate(dateKey);
                } else {
                  toggleVisit(dateKey);
                }
              }}
              disabled={isDisabled}
              className={`box-border flex min-h-[34px] flex-col items-center rounded-lg bg-white px-0.5 py-0.5 text-xs text-gray-800 lg:min-h-[46px] lg:rounded-xl lg:text-sm ${
                isToday ? "border-2 border-[#2563eb]" : "border border-gray-100"
              } ${canOpen ? "cursor-pointer" : "cursor-default"}`}
              style={large ? LARGE_CELL_STYLE : undefined}
            >
              <span>{day}</span>
              {visited && (
                <span
                  className="mt-0.5 whitespace-normal break-words text-center text-[9px] font-bold leading-tight lg:text-[10px]"
                  style={large ? LARGE_MARK_STYLE : undefined}
                >
                  <span className="text-[#2563eb]">来</span>
                  {bodyParts.length > 0 && (
                    <span className="text-red-600">
                      {" "}
                      {bodyParts.map(abbreviateBodyPart).join("・")}
                    </span>
                  )}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {canManage && (
        <p className="mt-3 text-xs text-gray-500 lg:mt-4">
          記録の無い日をクリックすると来店記録を作成します。記録のある日をクリックすると詳細（その日のトレーニング内容を含む）が表示され、取り消しはそこから行えます。
        </p>
      )}

      {message && (
        <div className="mt-2 text-sm font-medium text-red-700">{message}</div>
      )}

      {/* 来店記録・トレーニング記録の詳細モーダル：どちらかの記録がある日をクリックしたときだけ表示する。
          ここでは削除せず、確認してから「来店記録を取り消す」ボタンでのみ削除する。
          トレーニング内容は参照専用で、ここから記録を変更することはできない。
          document.bodyへポータル描画することで、カレンダーのDOM構造・高さに一切影響せず、
          常に画面中央に固定表示されるようにしている。内容が長い日は、ボタンを残したまま中身だけスクロールする。 */}
      {detailDate &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
            onClick={() => setDetailDate(null)}
          >
            <div
              className={`flex max-h-[90vh] w-full flex-col rounded-2xl bg-white p-6 shadow-2xl ${
                trainingDateSet.has(detailDate) ? "max-w-2xl" : "max-w-md"
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="min-h-0 flex-1 overflow-y-auto">
                <div className="text-xl font-bold text-gray-900">
                  {formatJapaneseDateFromKey(detailDate)}
                </div>
                {visitDates.has(detailDate) && (
                  <div className="mt-2 text-base font-bold text-red-600">
                    来店済みです
                  </div>
                )}
                {(trainingBodyPartsByDate[detailDate] ?? []).length > 0 && (
                  <div className="mt-3 text-base text-gray-700">
                    {`トレーニング部位：${(trainingBodyPartsByDate[detailDate] ?? []).join("・")}`}
                  </div>
                )}
                {trainingDateSet.has(detailDate) ? (
                  <div className="mt-4">
                    <CalendarTrainingDetail
                      key={detailDate}
                      memberId={memberId}
                      date={detailDate}
                    />
                  </div>
                ) : (
                  <div className="mt-3 text-base text-gray-700">
                    この日のトレーニング記録はありません。
                  </div>
                )}
              </div>

              <div className="mt-5 flex shrink-0 flex-wrap justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setDetailDate(null)}
                  className="flex h-11 items-center justify-center rounded-lg border border-gray-200 px-5 text-sm font-bold text-gray-600 hover:bg-gray-50"
                >
                  閉じる
                </button>
                {/* 来店記録の操作はトレーナーだけ。来店記録がある日は取り消し、
                    トレーニング記録だけがある日は来店記録の作成ができる */}
                {canManage && visitDates.has(detailDate) && (
                  <button
                    type="button"
                    disabled={togglingDate === detailDate}
                    onClick={async () => {
                      const confirmed = window.confirm(
                        `${formatJapaneseDateFromKey(detailDate)}の来店記録を取り消しますか？`
                      );
                      if (!confirmed) {
                        return;
                      }
                      await toggleVisit(detailDate);
                      setDetailDate(null);
                    }}
                    className="flex h-11 items-center justify-center rounded-lg border border-red-200 bg-white px-5 text-sm font-bold text-red-700 hover:bg-red-50 disabled:cursor-default disabled:opacity-60"
                  >
                    来店記録を取り消す
                  </button>
                )}
                {canManage && !visitDates.has(detailDate) && (
                  <button
                    type="button"
                    disabled={togglingDate === detailDate}
                    onClick={async () => {
                      await toggleVisit(detailDate);
                      setDetailDate(null);
                    }}
                    className="flex h-11 items-center justify-center rounded-lg border border-[#2563eb] bg-white px-5 text-sm font-bold text-[#2563eb] hover:bg-[#eaf1ff] disabled:cursor-default disabled:opacity-60"
                  >
                    来店記録を作成する
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
