// トレーナー用の会員一覧：現在年齢で10歳ごとの年代に分ける（PROJECT_STATUS.md 116章）
// - 年代は若い順（10歳未満 → 10代 → 20代 …）。年齢を計算できない会員は最後の「年齢未設定」
// - 年代の中は現在年齢の若い順、同じ年齢は会員番号の昇順
// - 会員のいない年代は作らない
// 年齢そのものは共通の計算（memberAge.ts の calculateCurrentAge）の結果を受け取る。
// ※ テスト（node --test）から直接読み込めるよう、他のファイルを import しない

export type AgeGroupMember = { member_number: string; age: number | null };

export type AgeGroup<T extends AgeGroupMember> = {
  key: string;
  label: string;
  members: T[];
};

export const UNKNOWN_AGE_GROUP_LABEL = "年齢未設定";

function ageGroupLabel(decade: number): string {
  return decade < 10 ? "10歳未満" : `${decade}代`;
}

function compareMemberNumber(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function groupMembersByAge<T extends AgeGroupMember>(members: T[]): AgeGroup<T>[] {
  const known = members
    .filter((m) => m.age !== null)
    .sort(
      (a, b) =>
        (a.age as number) - (b.age as number) ||
        compareMemberNumber(a.member_number, b.member_number)
    );
  const unknown = members
    .filter((m) => m.age === null)
    .sort((a, b) => compareMemberNumber(a.member_number, b.member_number));

  const groups: AgeGroup<T>[] = [];
  for (const member of known) {
    const decade = Math.floor((member.age as number) / 10) * 10;
    const key = `age-${decade}`;
    const last = groups[groups.length - 1];
    if (last && last.key === key) {
      last.members.push(member);
    } else {
      groups.push({ key, label: ageGroupLabel(decade), members: [member] });
    }
  }
  if (unknown.length > 0) {
    groups.push({ key: "age-unknown", label: UNKNOWN_AGE_GROUP_LABEL, members: unknown });
  }
  return groups;
}
