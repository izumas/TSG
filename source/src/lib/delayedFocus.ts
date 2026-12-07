// 入力が止まったら次の入力欄へカーソルを移す処理（身体測定の手入力用）。値は書き換えない。保存もしない。
// 入力するたびに待ち時間を数え直すので、小数点や複数桁の入力の途中では移動しない。
// QRコードからの自動入力では onChange を通らないため動かない

// 待ち時間（2026-11-08 ユーザー指定・111章・112章・113章）
// - 短め（1.5秒）：整数や桁の決まった値（身長・腹囲・基礎代謝量・内臓脂肪指数）
// - 長め（2秒）：小数点以下まで入れる値（体重・体脂肪率・骨格筋量）
export const SHORT_FIELD_DELAY_MS = 1500;
export const LONG_FIELD_DELAY_MS = 2000;
export const NEXT_FIELD_DELAY_MS = SHORT_FIELD_DELAY_MS;

type FocusTarget = { value: string; focus: () => void };

export function createDelayedFocus({
  getActiveElement,
  delayMs = NEXT_FIELD_DELAY_MS,
}: {
  getActiveElement: () => unknown;
  delayMs?: number;
}) {
  let timer: ReturnType<typeof setTimeout> | null = null;

  function cancel() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  // 入力欄の値が変わるたびに呼ぶ。空欄や小数点で終わる入力（「50.」）は途中とみなして待たない。
  // 待っている間に別の欄へ移っていたら動かさない。
  // 次の欄に入力済みなら移らない（戻って直しているときや、QRの値を直しているときに
  // 先へ進んで数字が付け足されないように）。
  // fieldDelayMs で欄ごとの待ち時間を指定できる（省略時は createDelayedFocus の delayMs）
  function schedule(
    input: unknown,
    value: string,
    getTarget: () => FocusTarget | null,
    fieldDelayMs: number = delayMs
  ) {
    cancel();
    const trimmed = value.trim();
    if (!trimmed || trimmed.endsWith(".")) {
      return;
    }
    timer = setTimeout(() => {
      timer = null;
      if (getActiveElement() !== input) {
        return;
      }
      const target = getTarget();
      if (target && !target.value.trim()) {
        target.focus();
      }
    }, fieldDelayMs);
  }

  return { schedule, cancel };
}

// 小数点ボタン（112章）を押したときの値：末尾に「.」を付ける。すでに「.」があれば変えない（二重入力の防止）
export function appendDecimalPoint(value: string): string {
  return value.includes(".") ? value : `${value}.`;
}

// 数値の入力欄（inputMode="decimal" の文字欄）に入った文字を、数字と小数点だけにそろえる。
// 全角の数字・小数点（「１２３．５」）や日本語の句点「。」は半角に直し、それ以外の文字は取り除く
export function normalizeDecimalInput(value: string): string {
  return value
    .normalize("NFKC")
    .replace(/。/g, ".")
    .replace(/[^0-9.]/g, "");
}
