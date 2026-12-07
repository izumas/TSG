// ご来店カードの回答の読み替えと、紹介者の選択肢（PROJECT_STATUS.md 86章）
// ※ テスト（node --test）から直接読み込めるよう、他のファイルを import しない

// 名前を変えた選択肢の、以前の保存値 → 今の選択肢（意味は同じ）。
// 編集画面で読み込むときと、会員詳細で表示するときに読み替える（保存し直すと今の名前で保存される）
export const VISIT_PURPOSE_ALIASES: Readonly<Record<string, string>> = {
  "脂肪減少（痩身）": "脂肪減少",
  "筋肥大（肥身）": "筋肥大",
};

export const DESIRED_BODY_PART_ALIASES: Readonly<Record<string, string>> = {
  尻部: "臀部",
};

// 別名を今の名前に読み替え、重なったものは1つにする（順番は保つ）
export function normalizeVisitCardList(
  values: string[] | null,
  aliases: Readonly<Record<string, string>>
): string[] {
  const result: string[] = [];
  for (const value of values ?? []) {
    const current = aliases[value] ?? value;
    if (!result.includes(current)) {
      result.push(current);
    }
  }
  return result;
}

// 保存済みの回答のうち、今の選択肢に無いもの（外した選択肢など）。編集画面で「以前の回答」として出す
export function getUnlistedAnswers(selected: string[], options: readonly string[]): string[] {
  return selected.filter((value) => !options.includes(value));
}

// ---- 紹介者（visit_cards.referrer_relation・1つだけ選ぶ・任意・86・87章） ----
// ■ 選択肢の追加・削除・名称変更は、この REFERRER_RELATION_OPTIONS だけを直す
//   - id：DBに保存する文字。一度使った id は変えない・使い回さない
//   - label：画面の名前。自由に変えてよい
//   - retired: true：選択肢から外す（過去の回答は消えずに表示される）。削除するときは行を消さずにこれを付ける
//   - detail：選んだときに出す詳細（保存先は visit_cards.referrer_relation_other）
//       { type: "choice", options: [...] }：さらに1つ選ぶ（例：家族 → 父親）。options も id・label・retired
//       { type: "text", placeholder, inline? }：自由入力（例：親戚 → 叔父〔ボタンの横〕、その他 → 同僚〔下〕）
export type ReferrerChoice = { id: string; label: string; retired?: boolean };

export type ReferrerRelationOption = ReferrerChoice & {
  detail?:
    | { type: "choice"; options: readonly ReferrerChoice[] }
    // inline: true ならボタンのすぐ横に小さな欄、無ければ紹介者のすぐ下に欄を出す（88章）
    | { type: "text"; placeholder: string; inline?: boolean };
};

export const REFERRER_RELATION_OPTIONS: readonly ReferrerRelationOption[] = [
  {
    id: "家族",
    label: "家族",
    detail: {
      type: "choice",
      options: [
        { id: "父親", label: "父親" },
        { id: "母親", label: "母親" },
        { id: "兄弟姉妹", label: "兄弟姉妹" },
        { id: "息子", label: "息子" },
        { id: "娘", label: "娘" },
      ],
    },
  },
  { id: "親戚", label: "親戚", detail: { type: "text", placeholder: "例：叔父、叔母、いとこ、甥、姪", inline: true } },
  { id: "婚約者", label: "婚約者" },
  { id: "彼氏", label: "彼氏" },
  { id: "彼女", label: "彼女" },
  { id: "同居人", label: "同居人" },
  { id: "友人", label: "友人" },
  { id: "その他", label: "その他", detail: { type: "text", placeholder: "例：同僚" } },
];

export function findReferrerRelation(id: string | null | undefined) {
  return REFERRER_RELATION_OPTIONS.find((o) => o.id === id);
}

// 保存する詳細：選んだ紹介者に詳細が無ければ null（前に選んでいた紹介者の詳細を残さない）
export function referrerDetailToSave(relation: string, detail: string): string | null {
  const option = findReferrerRelation(relation);
  if (!option?.detail) {
    return null;
  }
  return detail.trim() || null;
}

// 表示用：「友人」「家族（父親）」「親戚（叔父）」「その他（同僚）」。未選択なら null。
// 設定に無い保存値はそのまま表示する
export function formatReferrerRelation(
  relation: string | null | undefined,
  detail: string | null | undefined
): string | null {
  if (!relation) {
    return null;
  }
  const option = findReferrerRelation(relation);
  const label = option ? option.label : relation;
  const detailText = detail?.trim();
  if (!detailText) {
    return label;
  }
  const detailLabel =
    option?.detail?.type === "choice"
      ? (option.detail.options.find((o) => o.id === detailText)?.label ?? detailText)
      : detailText;
  return `${label}（${detailLabel}）`;
}

