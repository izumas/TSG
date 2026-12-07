import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type SupabaseBrowserClient = ReturnType<typeof createSupabaseBrowserClient>;
// createSupabaseServerClient()の戻り値（Promiseの中身）とも互換性があるよう、
// .from()を持つ最小限の形で受け取る（サーバー・クライアントどちらのクライアントからも呼べる）
type SupabaseLikeClient = {
  from: SupabaseBrowserClient["from"];
};

// ご来店カードの複数選択項目の選択肢（紙のご来店カードの内容に合わせた固定リスト）
// 2026-11-04（86章）：名前を変えた選択肢の以前の保存値は visitCardAnswers.ts の別名で読み替える。
// 外した選択肢（上腕・ボディメイクセット）の過去の回答は消さず、編集画面に「以前の回答」として出る
// 来店目的の選択肢は 2026-11-04（87章）から visitMotivation.ts の VISIT_PURPOSE_CONFIG で管理する
export const DESIRED_BODY_PART_OPTIONS = [
  "全身",
  "胸部",
  "背中",
  "上肢",
  "下肢",
  "腹部",
  "腰部",
  "肩部",
  "腕部",
  "臀部",
  "その他",
] as const;

// 希望プランには「その他」の選択肢は無い
export const DESIRED_PLAN_OPTIONS = [
  "フリートレーニング",
  "パーソナルトレーニング",
  "低酸素トレーニング",
] as const;

export const REFERRAL_SOURCE_OPTIONS = [
  "ホームページ",
  "Googleマップ",
  "建物前の案内／看板",
  "チラシ等",
  "知人からの紹介",
  "その他",
] as const;

// トレーナーとの連絡方法（89章・任意・複数選択）。選択肢の追加・削除はこの配列だけを直す。
// 外した選択肢の過去の回答は消えず、編集画面に「以前の回答」として出る。「その他」は自由入力欄の目印なのでこの文字のまま
export const TRAINER_CONTACT_METHOD_OPTIONS = [
  "LINE",
  "メール",
  "SMS",
  "電話",
  "その他",
] as const;

export type VisitCard = {
  id: string;
  member_id: string;
  visit_date: string | null;
  occupation: string | null;
  visit_motivation: string[] | null;
  visit_motivation_other: string | null;
  visit_purpose: string[] | null;
  visit_purpose_other: string | null;
  desired_body_parts: string[] | null;
  desired_body_parts_other: string | null;
  desired_plan: string[] | null;
  referral_source: string[] | null;
  referral_source_other: string | null;
  // 紹介者（86章で追加した列）。SQLの実行前は列が無いため undefined になる
  referrer_relation?: string | null;
  referrer_relation_other?: string | null;
  // トレーナーとの連絡方法（89章で追加した列）。SQLの実行前は列が無いため undefined になる
  trainer_contact_methods?: string[] | null;
  trainer_contact_method_other?: string | null;
  created_at: string;
  updated_at: string;
};

export type VisitCardInput = {
  visit_date: string | null;
  occupation: string | null;
  visit_motivation: string[];
  visit_motivation_other: string | null;
  visit_purpose: string[];
  visit_purpose_other: string | null;
  desired_body_parts: string[];
  desired_body_parts_other: string | null;
  desired_plan: string[];
  referral_source: string[];
  referral_source_other: string | null;
  // 紹介者（86章）。保存しないとき（未選択で、以前も未選択）は項目ごと送らない
  referrer_relation?: string | null;
  referrer_relation_other?: string | null;
  // トレーナーとの連絡方法（89章）。保存しないとき（未選択で、以前も未選択）は項目ごと送らない
  trainer_contact_methods?: string[];
  trainer_contact_method_other?: string | null;
};

// 会員のご来店カードを取得する（まだ1件も入力されていない会員はnullを返す＝正常な状態）
export async function getVisitCard(
  supabase: SupabaseLikeClient,
  memberId: string
): Promise<VisitCard | null> {
  const { data, error } = await supabase
    .from("visit_cards")
    .select("*")
    .eq("member_id", memberId)
    .maybeSingle();

  if (error) {
    console.error("ご来店カードの取得に失敗しました：", error);
    return null;
  }

  return (data as VisitCard | null) ?? null;
}

// ご来店カードを保存する（1会員1件のため、member_idでupsertする＝新規作成と更新を1つの処理で行う）
export async function upsertVisitCard(
  supabase: SupabaseLikeClient,
  memberId: string,
  input: VisitCardInput
): Promise<void> {
  const { error } = await supabase.from("visit_cards").upsert(
    {
      member_id: memberId,
      ...input,
    },
    { onConflict: "member_id" }
  );

  if (error) {
    throw error;
  }
}

// 複数選択の配列と「その他」自由入力を、画面表示用の1つの文字列にまとめる
// 例：["体形変化（痩身・肥身）","その他"] + "ペット同伴可否"
//   → "体形変化（痩身・肥身）・その他（ペット同伴可否）"
export function formatVisitCardList(
  selected: string[] | null,
  other: string | null
): string | null {
  const items = [...(selected ?? [])];
  if (items.length === 0 && !other) {
    return null;
  }

  const otherIndex = items.indexOf("その他");
  if (otherIndex !== -1 && other) {
    items[otherIndex] = `その他（${other}）`;
  } else if (other && otherIndex === -1) {
    items.push(`その他（${other}）`);
  }

  return items.length > 0 ? items.join("・") : null;
}
