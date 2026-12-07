// ご来店カードの来店動機・来店目的の選択肢（PROJECT_STATUS.md 83・84・87・88章）
// ※ テスト（node --test）から直接読み込めるよう、他のファイルを import しない
//
// ■ 選択肢の追加・削除・名称変更は、下の VISIT_MOTIVATION_CONFIG・VISIT_PURPOSE_CONFIG だけを直す
//   画面（EditVisitCardForm.tsx）と会員詳細の表示（MemberProfileTabs.tsx）は、この設定から自動で作られる
//   - id    ：DBに保存する文字（visit_cards.visit_motivation / visit_purpose の配列の1つ）。
//              **一度使った id は変えない・使い回さない**（過去の回答の意味が変わらないようにするため）
//   - label ：画面に出す名前。自由に変えてよい（過去の回答も新しい名前で表示される）
//   - retired: true ：選択肢から外す（新しく選べなくなる）。過去に選んだ会員の回答は消えずに表示される
//              → 選択肢を「削除」するときは、行を消さずにこれを付ける
//   - 親項目（type: "group"）：ボタンを押すと、下に中の選択肢（options）が出る（88章・紹介者の「家族」と同じ方式）。
//     親項目にも id があり、選ぶと親項目の id も保存する（中を選ばなくても「体型変化」を選んだことが残る）。
//     親項目を外すと、中の選択肢も外れる
//     legacyIds：以前、親項目全体を1つの回答として保存していたときの文字（例：「体形変化（痩身・肥身）」）。
//     これがあれば親項目を選んだ状態で表示し、「以前の回答」としても残す
// ■ 設定に無い文字がDBに残っていても（行を消してしまった場合など）、画面ではそのまま表示し、保存時も消さない
// ■ 「その他」の id は "その他" のまま（自由入力欄の表示に使う共通の処理が、この文字を目印にしているため）

export type VisitMotivationOption = {
  id: string;
  label: string;
  retired?: boolean;
};

export type VisitMotivationGroup = {
  type: "group";
  id: string;
  label: string;
  retired?: boolean;
  options: readonly VisitMotivationOption[];
  legacyIds?: readonly string[];
};

export type VisitMotivationEntry = ({ type: "option" } & VisitMotivationOption) | VisitMotivationGroup;

// 画面の並び順＝この配列の順
export const VISIT_MOTIVATION_CONFIG: readonly VisitMotivationEntry[] = [
  {
    type: "group",
    id: "体型変化",
    label: "体型変化",
    options: [
      { id: "体形変化（痩身）", label: "痩身" },
      { id: "体形変化（肥身）", label: "肥身" },
    ],
    legacyIds: ["体形変化（痩身・肥身）"],
  },
  { type: "option", id: "筋トレ効果向上", label: "筋トレ効果向上" },
  { type: "option", id: "スポーツパフォーマンス向上", label: "スポーツパフォーマンス向上" },
  { type: "option", id: "運動不足解消", label: "運動不足解消" },
  {
    type: "group",
    id: "未病対策",
    label: "未病対策",
    options: [
      { id: "未病対策（認知症予防）", label: "認知症予防" },
      { id: "未病対策（成人病予防）", label: "成人病予防" },
      { id: "未病対策（健康維持）", label: "健康維持" },
    ],
    legacyIds: ["未病対策（認知症予防・成人病予防・健康維持）"],
  },
  { type: "option", id: "その他", label: "その他" },
];

// 来店目的（87・88章）：来店動機と同じ仕組み・同じ書き方。保存先は visit_cards.visit_purpose
// 「未病対策」の親項目の id は、以前の選択肢「未病対策」と同じ文字（以前の回答はそのまま「未病対策を選んだ」状態になる）
export const VISIT_PURPOSE_CONFIG: readonly VisitMotivationEntry[] = [
  { type: "option", id: "脂肪減少", label: "脂肪減少" },
  { type: "option", id: "筋肥大", label: "筋肥大" },
  { type: "option", id: "健康維持・増進", label: "健康維持・増進" },
  {
    type: "group",
    id: "未病対策",
    label: "未病対策",
    options: [
      { id: "未病対策（認知症予防）", label: "認知症予防" },
      { id: "未病対策（成人病予防）", label: "成人病予防" },
      { id: "未病対策（健康維持）", label: "健康維持" },
    ],
  },
  { type: "option", id: "その他", label: "その他" },
];

// ---- ここから下は設定から自動で動く処理（選択肢を変えるときは触らなくてよい） ----

// 画面の1段目に出す項目（retired は出さない。親項目の中の retired も外す）
export function getVisitMotivationItems(
  config: readonly VisitMotivationEntry[]
): VisitMotivationEntry[] {
  return config
    .filter((entry) => !entry.retired)
    .map((entry) =>
      entry.type === "group"
        ? { ...entry, options: entry.options.filter((o) => !o.retired) }
        : entry
    );
}

// 親項目が選ばれている状態か（親項目の id、中の選択肢、以前の形のどれかがあれば選ばれている）
export function isGroupSelected(group: VisitMotivationGroup, selected: string[]): boolean {
  return (
    selected.includes(group.id) ||
    group.options.some((o) => selected.includes(o.id)) ||
    (group.legacyIds ?? []).some((id) => selected.includes(id))
  );
}

// 親項目のボタンを押したとき：選ぶ → 親項目の id を足す／外す → 親項目・中の選択肢・以前の形をすべて外す
export function toggleGroup(group: VisitMotivationGroup, selected: string[]): string[] {
  if (isGroupSelected(group, selected)) {
    const ids = new Set([group.id, ...group.options.map((o) => o.id), ...(group.legacyIds ?? [])]);
    return selected.filter((v) => !ids.has(v));
  }
  return [...selected, group.id];
}

// 中の選択肢のボタンを押したとき（複数選択）。親項目の id も付けておき、以前の形は置き換える
export function toggleGroupOption(
  group: VisitMotivationGroup,
  optionId: string,
  selected: string[]
): string[] {
  const legacy = new Set(group.legacyIds ?? []);
  const next = selected.filter((v) => !legacy.has(v));
  if (next.includes(optionId)) {
    return next.filter((v) => v !== optionId);
  }
  return [...(next.includes(group.id) ? next : [...next, group.id]), optionId];
}

// 今の画面で選べる id（retired を除く。親項目の id を含む）
function selectableIds(config: readonly VisitMotivationEntry[]): Set<string> {
  const ids = new Set<string>();
  for (const entry of getVisitMotivationItems(config)) {
    ids.add(entry.id);
    if (entry.type === "group") {
      for (const o of entry.options) ids.add(o.id);
    }
  }
  return ids;
}

// 保存済みの回答のうち、今の画面のボタンでは表せないもの（以前の形・retired・設定に無い文字）。
// 編集画面ではこれを「以前の回答」として表示し、外さない限りそのまま保存する
export function getUnlistedVisitMotivations(
  selected: string[],
  config: readonly VisitMotivationEntry[]
): string[] {
  const ids = selectableIds(config);
  return selected.filter((value) => !ids.has(value));
}

// 会員詳細などの表示用：保存した id を今の名前にし、親項目と中の回答は「体型変化（痩身・肥身）」のようにまとめる。
// 中を選んでいない親項目は「体型変化」だけ。設定に無い文字（以前の形など）はそのまま表示する
export function groupVisitMotivation(
  selected: string[] | null,
  config: readonly VisitMotivationEntry[] = VISIT_MOTIVATION_CONFIG
): string[] {
  const items = selected ?? [];
  const result: string[] = [];
  const doneGroups = new Set<string>();
  for (const value of items) {
    const group = config.find(
      (e): e is VisitMotivationGroup =>
        e.type === "group" && (e.id === value || e.options.some((o) => o.id === value))
    );
    if (group) {
      if (doneGroups.has(group.id)) continue;
      doneGroups.add(group.id);
      // 選ばれた中の選択肢を設定の順で並べる（retired でも過去の回答なので表示する）
      const labels = group.options.filter((o) => items.includes(o.id)).map((o) => o.label);
      result.push(labels.length > 0 ? `${group.label}（${labels.join("・")}）` : group.label);
      continue;
    }
    const option = config.find(
      (e): e is Extract<VisitMotivationEntry, { type: "option" }> =>
        e.type === "option" && e.id === value
    );
    result.push(option ? option.label : value);
  }
  return result;
}
