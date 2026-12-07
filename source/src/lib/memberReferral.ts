// 紹介元の会員・紹介実績（PROJECT_STATUS.md 93章）
// 関連付けはトレーナー専用の表 member_staff_notes.referrer_member_id（members.id）。人数は関連付けから数える（手入力しない）
// ※ テスト（node --test）から直接読み込めるよう、他のファイルを import しない

export type ReferralMember = { id: string; name: string; member_number: string };

// 紹介実績の表示：「2人（ヤマダT・スズキ）」／いなければ「0人」
export function formatReferralRecord(referred: readonly ReferralMember[]): string {
  if (referred.length === 0) {
    return "0人";
  }
  return `${referred.length}人（${referred.map((m) => m.name).join("・")}）`;
}

// 紹介元の会員を選ぶプルダウンの候補：自分自身を除き、会員番号の順
export function referrerCandidates(
  members: readonly ReferralMember[],
  selfId: string
): ReferralMember[] {
  return members
    .filter((m) => m.id !== selfId)
    .sort((a, b) => a.member_number.localeCompare(b.member_number));
}
