// ご来店カードの職業の選択肢と、保存する文字の作り方・読み方（PROJECT_STATUS.md 82章）。
// 保存先は今までどおり visit_cards.occupation（文字1つ）。DBの形は変えない。
//   大分類だけ          → 「大学生」
//   大分類＋詳細        → 「会社員（事務職）」
//   大分類＋自由入力    → 「会社員（自由入力の文字）」
//   その他＋自由入力    → 「その他（自由入力の文字）」
// 選択肢に当てはまらない以前の保存データ（例：「エンジニア」）は「その他」の自由入力として読み込む
// ※ テスト（node --test）から直接読み込めるよう、他のファイルを import しない

export const OTHER_DETAIL = "その他";

// 大分類と、その詳細の選択肢（空の配列＝詳細なし。null＝「その他」の大分類で自由入力だけ）
export const OCCUPATION_CATEGORIES: readonly {
  category: string;
  details: readonly string[] | null;
}[] = [
  { category: "自営業", details: ["飲食業", "小売業", "建設業", OTHER_DETAIL] },
  { category: "会社員", details: ["事務職", "営業職", "技術職", "管理職", OTHER_DETAIL] },
  // 会社役員・公務員（92章）：詳細なし
  { category: "会社役員", details: [] },
  { category: "公務員", details: [] },
  {
    category: "医療関係",
    details: ["医師", "歯科医師", "看護師", "介護職", "医療技師", OTHER_DETAIL],
  },
  {
    category: "士業",
    details: ["弁護士", "公認会計士", "税理士", "司法書士", "行政書士", OTHER_DETAIL],
  },
  {
    category: "美容系",
    details: ["美容師", "理容師", "ネイリスト", "エステティシャン", OTHER_DETAIL],
  },
  { category: "主婦・主夫", details: [] },
  { category: "パート・アルバイト", details: ["販売", "飲食", "事務", OTHER_DETAIL] },
  { category: "大学生", details: [] },
  { category: "高校生", details: [] },
  { category: "無職", details: [] },
  { category: "その他", details: null },
];

export type OccupationSelection = {
  category: string; // "" ＝未選択
  detail: string; // "" ＝未選択。OTHER_DETAIL ＝自由入力
  freeText: string;
};

export const EMPTY_OCCUPATION: OccupationSelection = { category: "", detail: "", freeText: "" };

function findCategory(category: string) {
  return OCCUPATION_CATEGORIES.find((c) => c.category === category);
}

// 大分類「その他」、または詳細で「その他」を選んだときに自由入力欄を出す
export function needsFreeText(selection: OccupationSelection): boolean {
  const found = findCategory(selection.category);
  if (!found) return false;
  return found.details === null || selection.detail === OTHER_DETAIL;
}

// 選択内容 → 保存する文字（未選択なら null）
export function formatOccupation(selection: OccupationSelection): string | null {
  const found = findCategory(selection.category);
  if (!found) {
    return null;
  }
  const freeText = selection.freeText.trim();
  if (needsFreeText(selection)) {
    return freeText ? `${found.category}（${freeText}）` : found.category;
  }
  if (found.details && found.details.length > 0 && selection.detail) {
    return `${found.category}（${selection.detail}）`;
  }
  return found.category;
}

// 保存されている文字 → 選択内容（編集画面で保存済みの職業を正しく表示するため）
export function parseOccupation(value: string | null | undefined): OccupationSelection {
  const text = (value ?? "").trim();
  if (!text) {
    return EMPTY_OCCUPATION;
  }

  // 大分類だけ（例：「大学生」「会社員」）
  if (findCategory(text)) {
    return { category: text, detail: "", freeText: "" };
  }

  // 大分類（中身）
  const match = /^(.+?)（(.*)）$/.exec(text);
  const found = match ? findCategory(match[1]) : undefined;
  if (match && found) {
    const inner = match[2];
    if (found.details === null) {
      return { category: found.category, detail: "", freeText: inner };
    }
    if (found.details.includes(inner) && inner !== OTHER_DETAIL) {
      return { category: found.category, detail: inner, freeText: "" };
    }
    if (found.details.length > 0) {
      return { category: found.category, detail: OTHER_DETAIL, freeText: inner };
    }
  }

  // 選択肢に当てはまらない以前の保存データは、消さずに「その他」の自由入力として残す
  return { category: "その他", detail: "", freeText: text };
}
