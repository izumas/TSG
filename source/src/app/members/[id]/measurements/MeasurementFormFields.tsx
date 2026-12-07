import { useEffect, useRef, useState, type ReactNode } from "react";
import { getJudgmentStyle } from "@/lib/bodyMetrics";
import {
  appendDecimalPoint,
  createDelayedFocus,
  normalizeDecimalInput,
} from "@/lib/delayedFocus";
import JoinedDateSelect from "@/components/JoinedDateSelect";

// 身体測定の新規入力画面・編集画面で共通の入力欄レイアウト。
// 両画面が同じ見た目・同じ並び順になるよう、この部品だけで配置を決める。
// 保存処理・計算処理・判定ロジックは各画面側（bodyMetrics.tsの関数）のまま。

export type MeasurementField = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  // その入力値から計算・判定した結果（入力欄の右横に表示する）
  result?: ReactNode;
  // 入力が止まってから次の欄へ移るまでの待ち時間（ミリ秒）。省略時は1.5秒（111章）
  autoAdvanceDelayMs?: number;
  // true のとき、入力欄の右に小数点「.」ボタンを出す（iPadのキーボードに「.」が出ないため・112章）
  showDecimalButton?: boolean;
};

const INPUT_BASE_CLASS =
  "block h-11 min-h-0 appearance-none rounded-xl border border-gray-200 bg-white px-3 py-0 text-base leading-none text-gray-900 focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20";
const LABEL_CLASS = "block text-xs font-bold text-gray-500 sm:text-sm";

// 3列配置・入力欄の幅・判定の位置は、見た目が崩れると使えなくなる部分のため、
// CSSクラスではなくインラインスタイルで直接指定する
// （iPadが古いCSSを使い続けても、この部分は必ず反映される）。
const THREE_COLUMN_GRID_STYLE = {
  display: "grid",
  gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
  columnGap: "16px",
  rowGap: "12px",
} as const;
// 数値の入力欄は、6桁程度（例：1500.5）が入る幅に固定し、横に伸ばさない
const NUMBER_INPUT_STYLE = { width: "6rem", flex: "0 0 auto" } as const;
// 測定日の年・月・日のプルダウン3つ（横一列）の幅
const DATE_SELECT_STYLE = { width: "17rem", maxWidth: "100%" } as const;
// 小数点ボタン：iPadで押しやすい44px角（入力欄と同じ高さ）
const DECIMAL_BUTTON_STYLE = {
  width: "44px",
  height: "44px",
  flex: "0 0 auto",
  borderRadius: "12px",
  border: "1px solid #9ca3af",
  backgroundColor: "#f3f4f6",
  color: "#111827",
  fontSize: "24px",
  fontWeight: "bold",
  lineHeight: 1,
  touchAction: "manipulation",
} as const;
// 判定は入力欄のすぐ右（約8px空けて）に置く
const INPUT_WITH_RESULT_ROW_STYLE = {
  display: "flex",
  alignItems: "center",
  gap: "8px",
} as const;

// 計算値と判定（例：「BMI 22.1」＋「普通体重」）を、入力欄の横に2行程度で表示する
export function JudgmentResult({
  label,
  value,
  category,
}: {
  label?: string;
  value?: string | number;
  category: string | null;
}) {
  return (
    <>
      {label && (
        <span className="block" style={{ whiteSpace: "nowrap" }}>
          {label} {value}
        </span>
      )}
      {category && (
        <span className="block" style={getJudgmentStyle(category)}>
          {category}
        </span>
      )}
    </>
  );
}

export default function MeasurementFormFields({
  measurementDate,
  onMeasurementDateChange,
  ageAtJoin,
  fields,
  notes,
  onNotesChange,
}: {
  measurementDate: string;
  onMeasurementDateChange: (value: string) => void;
  ageAtJoin: number | null;
  fields: MeasurementField[];
  notes: string;
  onNotesChange: (value: string) => void;
}) {
  // 手入力の自動移動：fields の並び順どおりに次の欄へ、最後はメモへ（メモから保存ボタンへは移らない）。
  // QRコードからの自動入力は onChange を通らないので、カーソルは動かない
  const fieldInputsRef = useRef<(HTMLInputElement | null)[]>([]);
  const notesRef = useRef<HTMLTextAreaElement | null>(null);
  const [delayedFocus] = useState(() =>
    createDelayedFocus({ getActiveElement: () => document.activeElement })
  );

  // 画面を離れたら、待っている移動を取り消す
  useEffect(() => () => delayedFocus.cancel(), [delayedFocus]);

  return (
    <>
      {/* 上部：測定日と入会時年齢を横並び */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "flex-end",
          columnGap: "24px",
          rowGap: "8px",
        }}
      >
        {/* 測定日：年・月・日の3つのプルダウン（入会日と同じ部品・79章）。
            QRコードから測定日が入ったときも、プルダウンの表示が追従する */}
        <div style={DATE_SELECT_STYLE}>
          <span className={LABEL_CLASS}>測定日</span>
          <JoinedDateSelect
            value={measurementDate}
            onChange={onMeasurementDateChange}
            selectClassName={INPUT_BASE_CLASS}
            ariaLabel="測定日"
          />
        </div>

        <div className="text-sm text-gray-600" style={{ paddingBottom: "10px" }}>
          入会時年齢：{ageAtJoin !== null ? `${ageAtJoin}歳` : "-"}
          <span className="ml-1 text-xs text-gray-500">
            （会員情報に登録された入会時の年齢です）
          </span>
        </div>
      </div>

      {/* 数値の入力欄：画面幅に関わらず常に1行3項目の3列（THREE_COLUMN_GRID_STYLE）。
          入力欄は固定幅で、判定はそのすぐ右に置く。
          未入力欄が完全な空欄に見えるよう、プレースホルダー（薄い例示文字）は付けない */}
      <div style={THREE_COLUMN_GRID_STYLE}>
        {fields.map((field, index) => (
          <label key={field.label} style={{ minWidth: 0 }}>
            <span className={LABEL_CLASS}>{field.label}</span>
            <div className="mt-1" style={INPUT_WITH_RESULT_ROW_STYLE}>
              <input
                ref={(input) => {
                  fieldInputsRef.current[index] = input;
                }}
                // iPadのSafariで最初から数字と小数点のキーボードを出すため、
                // 数値型の欄ではなく文字欄＋inputMode="decimal"にする（入力途中の「50.」もそのまま扱える）
                type="text"
                inputMode="decimal"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                value={field.value}
                onChange={(e) => {
                  const value = normalizeDecimalInput(e.target.value);
                  field.onChange(value);
                  // 入力のたびに待ち時間を数え直す。自動で移るだけで、保存はしない
                  delayedFocus.schedule(
                    e.currentTarget,
                    value,
                    () => fieldInputsRef.current[index + 1] ?? notesRef.current,
                    field.autoAdvanceDelayMs
                  );
                }}
                onBlur={delayedFocus.cancel}
                className={INPUT_BASE_CLASS}
                style={NUMBER_INPUT_STYLE}
              />
              {field.showDecimalButton && (
                <button
                  type="button"
                  aria-label={`${field.label}に小数点を入力`}
                  // 押しても入力欄からカーソル（キーボード）が離れないよう、押した瞬間の既定の動きを止める
                  onPointerDown={(e) => e.preventDefault()}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    const input = fieldInputsRef.current[index];
                    const value = appendDecimalPoint(field.value);
                    if (value !== field.value) {
                      field.onChange(value);
                    }
                    if (input) {
                      // 万一カーソルが離れていたら戻し、末尾から続けて数字を入れられるようにする
                      if (document.activeElement !== input) {
                        input.focus();
                      }
                      requestAnimationFrame(() =>
                        input.setSelectionRange(value.length, value.length)
                      );
                    }
                    // 待ち時間を最初から数え直す（末尾が「.」の間は移動しない）
                    delayedFocus.schedule(
                      input,
                      value,
                      () => fieldInputsRef.current[index + 1] ?? notesRef.current,
                      field.autoAdvanceDelayMs
                    );
                  }}
                  style={DECIMAL_BUTTON_STYLE}
                >
                  .
                </button>
              )}
              {field.result && (
                <div
                  className="text-xs text-gray-600 sm:text-sm"
                  style={{ minWidth: 0, lineHeight: 1.25 }}
                >
                  {field.result}
                </div>
              )}
            </div>
          </label>
        ))}
      </div>

      <label>
        <span className={LABEL_CLASS}>メモ</span>
        <textarea
          ref={notesRef}
          value={notes}
          onChange={(e) => onNotesChange(e.target.value)}
          rows={2}
          className="mt-1 block w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-base text-gray-900 focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20"
        />
      </label>
    </>
  );
}
