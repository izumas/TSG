"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import BackToMemberListLink from "@/components/BackToMemberListLink";
import {
  DESIRED_BODY_PART_OPTIONS,
  DESIRED_PLAN_OPTIONS,
  REFERRAL_SOURCE_OPTIONS,
  TRAINER_CONTACT_METHOD_OPTIONS,
  upsertVisitCard,
  type VisitCard,
} from "@/lib/visitCard";
import {
  DESIRED_BODY_PART_ALIASES,
  REFERRER_RELATION_OPTIONS,
  VISIT_PURPOSE_ALIASES,
  findReferrerRelation,
  referrerDetailToSave,
  getUnlistedAnswers,
  normalizeVisitCardList,
} from "@/lib/visitCardAnswers";
import {
  getUnlistedVisitMotivations,
  getVisitMotivationItems,
  isGroupSelected,
  toggleGroup,
  toggleGroupOption,
  VISIT_MOTIVATION_CONFIG,
  VISIT_PURPOSE_CONFIG,
  type VisitMotivationEntry,
  type VisitMotivationGroup,
} from "@/lib/visitMotivation";
import {
  OCCUPATION_CATEGORIES,
  OTHER_DETAIL,
  formatOccupation,
  needsFreeText,
  parseOccupation,
  type OccupationSelection,
} from "@/lib/occupation";
import JoinedDateSelect from "@/components/JoinedDateSelect";
import type { ReferralMember } from "@/lib/memberReferral";

const supabase = createSupabaseBrowserClient();

// ご来店日・職業・紹介者名・各「その他」自由入力欄すべてが共有する、
// 高さ44px（h-11）に固定した通常テキスト入力欄のスタイル。
// min-h-0とpy-0で、Safari/iPadのdate入力が内部の初期値により
// 縦に膨らむのを防ぎ、appearance-noneと合わせて確実に44px前後に固定する。
const inputClass =
  "mt-1.5 block h-11 min-h-0 w-full appearance-none rounded-xl border border-gray-200 bg-white px-4 py-0 text-base leading-none text-gray-900 placeholder:text-gray-500 focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20";
const labelClass = "block text-xs font-bold text-gray-500 sm:text-sm";
// プルダウン用（82章）。上の inputClass は appearance-none のためプルダウンの印（▼）が消えるので、別に用意する
const selectClass =
  "mt-1.5 block h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-base text-gray-900 focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20";

// 「その他」の選択肢（各項目で共通の文字）
const OTHER_ANSWER = "その他";

// 以前の保存データで、自由入力だけが入っていて「その他」が選ばれていない場合は「その他」を選んだ状態にする
// （自由入力欄を「その他」を選んだときだけ表示するようにしたため・88章。会員詳細の表示と同じ扱い）
function withOtherIfText(selected: string[], other: string | null | undefined): string[] {
  return other?.trim() && !selected.includes(OTHER_ANSWER)
    ? [...selected, OTHER_ANSWER]
    : selected;
}

// 保存する自由入力：「その他」を外したときは保存しない
function otherToSave(selected: string[], other: string): string | null {
  return selected.includes(OTHER_ANSWER) ? other.trim() || null : null;
}

function toggle(list: string[], value: string): string[] {
  return list.includes(value)
    ? list.filter((v) => v !== value)
    : [...list, value];
}

// 今の選択肢に無い保存済みの回答（以前の形・外した選択肢）。［外す］を押さない限り、そのまま保存される
function UnlistedAnswers({
  values,
  onRemove,
}: {
  values: string[];
  onRemove: (value: string) => void;
}) {
  if (values.length === 0) {
    return null;
  }
  return (
    <div className="mt-2 rounded-xl bg-gray-50 px-3 py-2 text-xs text-gray-600 sm:text-sm">
      以前の回答（今の選択肢に無い形で保存されています。外さない限りそのまま残ります）
      <div className="mt-1 flex flex-wrap gap-2">
        {values.map((value) => (
          <span key={value} className="inline-flex items-center gap-2">
            「{value}」
            <button
              type="button"
              onClick={() => onRemove(value)}
              className="text-[#2563eb] underline"
            >
              外す
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}

// 選択肢ボタン1つ分（ご来店カードの選択肢すべてで共通の見た目）
function OptionButton({
  label,
  isSelected,
  onClick,
}: {
  label: string;
  isSelected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={isSelected}
      className={`flex h-11 items-center justify-center rounded-xl border px-3 text-sm font-bold transition-colors ${
        isSelected
          ? "border-[#2563eb] bg-[#2563eb] text-white"
          : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
      }`}
    >
      {label}
    </button>
  );
}

// 親項目を選んだときに下に出す、中の選択肢の段（紹介者の「家族」と同じ見た目・88章）
//   家族：［父親］［母親］…
function SubOptionRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <span className="text-sm font-bold text-gray-700" style={{ marginRight: "6px" }}>
        {label}：
      </span>
      {children}
    </div>
  );
}

// 「その他」を選んだときだけ、その項目のすぐ下に出す自由入力欄（88章）
function OtherInput({
  value,
  onChange,
  placeholder = "その他の内容を入力",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <input
      type="text"
      aria-label="その他の自由入力"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className={inputClass}
    />
  );
}

// 複数選択項目用の、iPadでタップしやすいボタン式の選択肢グループ（希望部位・希望プラン・何で知ったか）
function ToggleGroup({
  label,
  options,
  selected,
  onChange,
  otherValue,
  onOtherChange,
  belowOptions,
}: {
  label: string;
  options: readonly string[];
  selected: string[];
  onChange: (next: string[]) => void;
  // 「その他」の自由入力欄。undefinedならその項目には「その他」欄を出さない（希望プラン用）
  otherValue?: string;
  onOtherChange?: (value: string) => void;
  // 選択肢のボタンのすぐ下に出す追加の欄（何で知ったか → 知人からの紹介の紹介者・91章）
  belowOptions?: React.ReactNode;
}) {
  return (
    <div>
      <span className={labelClass}>{label}（複数選択可）</span>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {options.map((option) => (
          <OptionButton
            key={option}
            label={option}
            isSelected={selected.includes(option)}
            onClick={() => onChange(toggle(selected, option))}
          />
        ))}
      </div>
      {belowOptions}
      {/* 自由入力欄は「その他」を選んだときだけ（88章） */}
      {onOtherChange && selected.includes(OTHER_ANSWER) && (
        <OtherInput value={otherValue ?? ""} onChange={onOtherChange} />
      )}
      {/* 選択肢から外した過去の回答（例：上腕・ボディメイクセット）は消さずに表示（86章） */}
      <UnlistedAnswers
        values={getUnlistedAnswers(selected, options)}
        onRemove={(value) => onChange(selected.filter((v) => v !== value))}
      />
    </div>
  );
}

// 来店動機・来店目的（83〜88章）：選択肢は src/lib/visitMotivation.ts の設定データから作る（ここに選択肢名は書かない）。
// 1段目に親項目と通常の選択肢を並べ、親項目を選ぶと下に中の選択肢の段が出る（複数選択可）。
// 親項目を外すと中の選択肢も外れる。「その他」を選ぶと下に自由入力欄が出る
function GroupedOptionSelector({
  label,
  config,
  selected,
  onChange,
  otherValue,
  onOtherChange,
}: {
  label: string;
  config: readonly VisitMotivationEntry[];
  selected: string[];
  onChange: (next: string[]) => void;
  otherValue: string;
  onOtherChange: (value: string) => void;
}) {
  const items = getVisitMotivationItems(config);
  const openGroups = items.filter(
    (item): item is VisitMotivationGroup =>
      item.type === "group" && isGroupSelected(item, selected)
  );
  // 今のボタンでは表せない保存済みの回答（以前の形・選択肢から外したもの）。外さない限りそのまま保存される
  const unlisted = getUnlistedVisitMotivations(selected, config);

  return (
    <div>
      <span className={labelClass}>{label}（複数選択可）</span>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {items.map((item) =>
          item.type === "group" ? (
            <OptionButton
              key={item.id}
              label={item.label}
              isSelected={isGroupSelected(item, selected)}
              onClick={() => onChange(toggleGroup(item, selected))}
            />
          ) : (
            <OptionButton
              key={item.id}
              label={item.label}
              isSelected={selected.includes(item.id)}
              onClick={() => onChange(toggle(selected, item.id))}
            />
          )
        )}
      </div>
      {openGroups.map((group) => (
        <SubOptionRow key={group.id} label={group.label}>
          {group.options.map((option) => (
            <OptionButton
              key={option.id}
              label={option.label}
              isSelected={selected.includes(option.id)}
              onClick={() => onChange(toggleGroupOption(group, option.id, selected))}
            />
          ))}
        </SubOptionRow>
      ))}
      {selected.includes(OTHER_ANSWER) && (
        <OtherInput value={otherValue} onChange={onOtherChange} />
      )}
      <UnlistedAnswers
        values={unlisted}
        onRemove={(value) => onChange(selected.filter((v) => v !== value))}
      />
    </div>
  );
}

// ご来店カードの新規入力・編集フォーム。
// 1会員1枚のため、保存は常にupsertVisitCard（member_idでのupsert）で行う。
export default function EditVisitCardForm({
  memberId,
  visitCard,
  referrerMember,
}: {
  memberId: string;
  visitCard: VisitCard | null;
  // 紹介元会員（93・94章）。保存先はトレーナー専用の member_staff_notes.referrer_member_id（members.id）。
  // available が false（列を追加するSQLの実行前）なら欄を出さず、保存もしない
  referrerMember?: { available: boolean; initialId: string; candidates: ReferralMember[] };
}) {
  const router = useRouter();

  const [visitDate, setVisitDate] = useState(visitCard?.visit_date ?? "");
  // 職業は大分類・詳細・自由入力から選ぶ（82章）。保存済みの文字から選択状態を復元する
  const [occupation, setOccupation] = useState<OccupationSelection>(() =>
    parseOccupation(visitCard?.occupation)
  );
  const occupationCategory = OCCUPATION_CATEGORIES.find(
    (c) => c.category === occupation.category
  );
  const occupationDetails =
    occupationCategory?.details && occupationCategory.details.length > 0
      ? occupationCategory.details
      : null;
  const [visitMotivation, setVisitMotivation] = useState<string[]>(() =>
    withOtherIfText(visitCard?.visit_motivation ?? [], visitCard?.visit_motivation_other)
  );
  const [visitMotivationOther, setVisitMotivationOther] = useState(
    visitCard?.visit_motivation_other ?? ""
  );
  // 名前を変えた選択肢の以前の保存値は、今の名前に読み替えて選択状態にする（86章）
  const [visitPurpose, setVisitPurpose] = useState<string[]>(() =>
    withOtherIfText(
      normalizeVisitCardList(visitCard?.visit_purpose ?? null, VISIT_PURPOSE_ALIASES),
      visitCard?.visit_purpose_other
    )
  );
  const [visitPurposeOther, setVisitPurposeOther] = useState(
    visitCard?.visit_purpose_other ?? ""
  );
  const [desiredBodyParts, setDesiredBodyParts] = useState<string[]>(() =>
    withOtherIfText(
      normalizeVisitCardList(visitCard?.desired_body_parts ?? null, DESIRED_BODY_PART_ALIASES),
      visitCard?.desired_body_parts_other
    )
  );
  const [desiredBodyPartsOther, setDesiredBodyPartsOther] = useState(
    visitCard?.desired_body_parts_other ?? ""
  );
  const [desiredPlan, setDesiredPlan] = useState<string[]>(
    visitCard?.desired_plan ?? []
  );
  const [referralSource, setReferralSource] = useState<string[]>(() =>
    withOtherIfText(visitCard?.referral_source ?? [], visitCard?.referral_source_other)
  );
  const [referralSourceOther, setReferralSourceOther] = useState(
    visitCard?.referral_source_other ?? ""
  );
  // 「知人からの紹介」を選んだときだけ紹介者の欄を出す。
  // 紹介者名（members.referred_by）の入力欄は93章で廃止（保存済みの値は消さず、会員詳細に表示したまま）。
  // 紹介元が会員なら、紹介者の欄の下の「紹介元会員」で指定する（94章）
  const showReferrer = referralSource.includes("知人からの紹介");
  // 紹介元会員（94章・任意・1名）。"" ＝指定なし。内部IDで関連付けるため、略名を変えても切れない
  const canEditReferrerMember = referrerMember?.available === true;
  const initialReferrerMemberId = referrerMember?.initialId ?? "";
  const [referrerMemberId, setReferrerMemberId] = useState(initialReferrerMemberId);
  // 紹介者（86章・任意・1つだけ選ぶ）。選択肢は visitCardAnswers.ts の設定から作る。
  // 91章から「何で知ったか」の「知人からの紹介」を選んだときだけ、その下に出す（独立した欄は廃止）
  const [referrerRelation, setReferrerRelation] = useState(
    visitCard?.referrer_relation ?? ""
  );
  // 紹介者の詳細（家族→父親などの選択の id、親戚・その他の自由入力）。保存先は referrer_relation_other（87章）
  const [referrerDetail, setReferrerDetail] = useState(
    visitCard?.referrer_relation_other ?? ""
  );
  const selectedReferrer = findReferrerRelation(referrerRelation);
  // トレーナーとの連絡方法（89章・任意・複数選択）
  const [trainerContactMethods, setTrainerContactMethods] = useState<string[]>(() =>
    withOtherIfText(
      visitCard?.trainer_contact_methods ?? [],
      visitCard?.trainer_contact_method_other
    )
  );
  const [trainerContactMethodOther, setTrainerContactMethodOther] = useState(
    visitCard?.trainer_contact_method_other ?? ""
  );

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    setSaving(true);
    setMessage("");

    try {
      await upsertVisitCard(supabase, memberId, {
        visit_date: visitDate || null,
        occupation: formatOccupation(occupation),
        visit_motivation: visitMotivation,
        visit_motivation_other: otherToSave(visitMotivation, visitMotivationOther),
        visit_purpose: visitPurpose,
        visit_purpose_other: otherToSave(visitPurpose, visitPurposeOther),
        desired_body_parts: desiredBodyParts,
        desired_body_parts_other: otherToSave(desiredBodyParts, desiredBodyPartsOther),
        desired_plan: desiredPlan,
        referral_source: referralSource,
        referral_source_other: otherToSave(referralSource, referralSourceOther),
        // 紹介者：未選択で以前も未選択なら項目ごと送らない（列を追加するSQLの実行前でも、
        // 紹介者を選ばなければ今までどおり保存できるようにするため）。
        // 「知人からの紹介」を選んでいないときは一切触れない（保存済みの紹介者を消さない・91章）
        ...(showReferrer && (referrerRelation || visitCard?.referrer_relation)
          ? {
              referrer_relation: referrerRelation || null,
              // 設定に無い以前の紹介者なら、詳細もそのまま残す
              referrer_relation_other: !referrerRelation
                ? null
                : selectedReferrer
                  ? referrerDetailToSave(referrerRelation, referrerDetail)
                  : referrerDetail.trim() || null,
            }
          : {}),
        // トレーナーとの連絡方法：紹介者と同じく、未選択で以前も未選択なら項目ごと送らない（列を追加するSQLの実行前のため）
        ...(trainerContactMethods.length > 0 ||
        (visitCard?.trainer_contact_methods?.length ?? 0) > 0 ||
        visitCard?.trainer_contact_method_other
          ? {
              trainer_contact_methods: trainerContactMethods,
              trainer_contact_method_other: otherToSave(
                trainerContactMethods,
                trainerContactMethodOther
              ),
            }
          : {}),
      });

      // 紹介者名（members.referred_by）は93章から、この画面では書き換えない（保存済みの値はそのまま残る）

      // 紹介元会員（94章）：紹介実績は会員からの紹介だけに付けるため、「知人からの紹介」を外したときは指定を外す。
      // 変わったときだけ保存する（行が無ければ作る。メモ（notes）など他の項目には触れない）
      if (canEditReferrerMember) {
        const nextReferrerMemberId = showReferrer ? referrerMemberId : "";
        if (nextReferrerMemberId !== initialReferrerMemberId) {
          const { error: referrerMemberError } = await supabase
            .from("member_staff_notes")
            .upsert(
              {
                member_id: memberId,
                referrer_member_id: nextReferrerMemberId || null,
                updated_at: new Date().toISOString(),
              },
              { onConflict: "member_id" }
            );
          if (referrerMemberError) {
            throw referrerMemberError;
          }
        }
      }

      router.push(`/members/${memberId}`);
      router.refresh();
    } catch (err) {
      // 英語のエラー内容は画面に出さずconsoleにだけ残す
      console.error(err);
      setMessage("保存できませんでした。時間をおいて再度お試しください。");
    } finally {
      setSaving(false);
    }
  }

  // 紹介者（86・87・91章・任意・1つだけ）。「知人からの紹介」を選んだときだけ、そのすぐ下に出す。
  // 選んだボタンをもう一度押すと未選択に戻る。
  // 選択肢と詳細（家族→父親などの選択／親戚・その他→自由入力）は visitCardAnswers.ts の設定から作る
  const referrerFields = (
    <div role="group" aria-label="紹介者" style={{ marginTop: "12px" }}>
      <span className={labelClass}>紹介者（任意・1つ選択）</span>
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        {REFERRER_RELATION_OPTIONS.filter(
          (o) => !o.retired || o.id === referrerRelation
        ).map((option) => [
          <OptionButton
            key={option.id}
            label={option.label}
            isSelected={referrerRelation === option.id}
            onClick={() => {
              // 紹介者を変えたら、前の詳細は消す
              setReferrerRelation(referrerRelation === option.id ? "" : option.id);
              setReferrerDetail("");
            }}
          />,
          // 自由入力の詳細で inline のもの（親戚）は、そのボタンのすぐ横に小さな入力欄を出す（例：親戚 → 叔父）
          referrerRelation === option.id && option.detail?.type === "text" && option.detail.inline && (
            <input
              key={`${option.id}-detail`}
              type="text"
              aria-label={`${option.label}の詳細`}
              value={referrerDetail}
              onChange={(e) => setReferrerDetail(e.target.value)}
              placeholder={option.detail.placeholder}
              className="h-11 rounded-xl border border-gray-200 bg-white px-3 text-base text-gray-900 placeholder:text-gray-500 focus:border-[#2563eb] focus:outline-none"
              style={{ width: "12rem", maxWidth: "100%" }}
            />
          ),
        ])}
      </div>
      {/* 選択式の詳細は、紹介者の下に1つ選ぶボタンを並べる（例：家族 → 父親・母親…） */}
      {selectedReferrer?.detail?.type === "choice" && (
        <SubOptionRow label={selectedReferrer.label}>
          {selectedReferrer.detail.options
            .filter((o) => !o.retired || o.id === referrerDetail)
            .map((choice) => (
              <OptionButton
                key={choice.id}
                label={choice.label}
                isSelected={referrerDetail === choice.id}
                onClick={() =>
                  setReferrerDetail(referrerDetail === choice.id ? "" : choice.id)
                }
              />
            ))}
        </SubOptionRow>
      )}
      {/* inline でない自由入力（その他）は、紹介者のすぐ下に出す（88章・他の項目の「その他」と同じ） */}
      {selectedReferrer?.detail?.type === "text" && !selectedReferrer.detail.inline && (
        <OtherInput
          value={referrerDetail}
          onChange={setReferrerDetail}
          placeholder={selectedReferrer.detail.placeholder}
        />
      )}
      <UnlistedAnswers
        values={[
          // 設定に無い紹介者・詳細（以前の選択肢など）は消さずに表示
          ...getUnlistedAnswers(
            referrerRelation ? [referrerRelation] : [],
            REFERRER_RELATION_OPTIONS.map((o) => o.id)
          ),
          ...(selectedReferrer?.detail?.type === "choice" && referrerDetail
            ? getUnlistedAnswers(
                [referrerDetail],
                selectedReferrer.detail.options.map((o) => o.id)
              )
            : []),
        ]}
        onRemove={(value) =>
          value === referrerRelation ? setReferrerRelation("") : setReferrerDetail("")
        }
      />
      {/* 紹介元会員（94章・任意・1名）。紹介した人が既存の会員のときだけ選ぶ。本人は候補に出ない。
          選ぶと、その会員の基本情報の「紹介実績」に自動で数えられる */}
      {canEditReferrerMember && (
        <label className="block" style={{ marginTop: "12px" }}>
          <span className={labelClass}>紹介元会員（任意・会員からの紹介のときだけ）</span>
          <select
            value={referrerMemberId}
            onChange={(e) => setReferrerMemberId(e.target.value)}
            className={selectClass}
          >
            <option value="">選択しない</option>
            {referrerMember?.candidates.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}（{m.member_number}）
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );

  return (
    <main className="visit-card-form min-h-screen bg-[#f2efe9] px-4 py-6 font-sans sm:px-5 sm:py-10">
      {/* この画面（ご来店カード編集）だけに効くスコープ付きCSS。
          TailwindのユーティリティクラスだけではiPad Safariのネイティブ
          date入力・一部text入力の高さが縮まらなかったため、!importantで
          明示的に44pxへ固定する。.visit-card-formの外側（他画面）には一切影響しない。 */}
      <style>{`
        .visit-card-form .vc-fixed-height {
          height: 44px !important;
          min-height: 44px !important;
          max-height: 44px !important;
          box-sizing: border-box !important;
          padding-top: 0 !important;
          padding-bottom: 0 !important;
          -webkit-appearance: none !important;
          appearance: none !important;
        }
        .visit-card-form input[type="date"].vc-fixed-height::-webkit-date-and-time-value {
          height: 44px !important;
          min-height: 44px !important;
          max-height: 44px !important;
          text-align: left;
        }
      `}</style>
      <div className="mx-auto max-w-3xl rounded-2xl bg-white p-5 shadow-[0_4px_20px_rgba(0,0,0,0.08)] sm:p-6">
        <a
          href={`/members/${memberId}`}
          className="inline-block text-sm text-[#2563eb] no-underline hover:underline"
        >
          ← 会員詳細へ戻る
        </a>
        {/* この画面はトレーナー専用（edit/page.tsxでリダイレクト済み） */}
        <BackToMemberListLink />

        <h1 className="mt-3 text-xl font-extrabold text-gray-900 sm:text-2xl">
          ご来店カードの編集
        </h1>

        <p className="mt-2 text-xs text-gray-500 sm:text-sm">
          希望連絡方法は会員情報編集画面（既存の項目）で管理しています。紹介した人が既存の会員の場合は、「知人からの紹介」の下の「紹介元会員」で選んでください。
        </p>

        <form onSubmit={handleSubmit} className="mt-5 grid gap-5">
          {/* お試し・体験で初めて来た日。入会日と同じ年・月・日のプルダウン（79章の部品・82章） */}
          <div role="group" aria-label="ご来店日">
            <span className={labelClass}>ご来店日（お試し・体験で初めて来られた日）</span>
            <JoinedDateSelect
              value={visitDate}
              onChange={setVisitDate}
              selectClassName={selectClass}
              allowEmpty
              ariaLabel="ご来店日"
            />
          </div>

          {/* 職業：大分類を選び、必要なときだけ詳細と自由入力を出す（82章） */}
          <div role="group" aria-label="職業">
            <span className={labelClass}>職業</span>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: occupationDetails
                  ? "minmax(0, 1fr) minmax(0, 1fr)"
                  : "minmax(0, 1fr)",
                columnGap: "8px",
              }}
            >
              <select
                aria-label="職業の大分類"
                value={occupation.category}
                // 大分類を変えたら、詳細と自由入力は選び直してもらう
                onChange={(e) =>
                  setOccupation({ category: e.target.value, detail: "", freeText: "" })
                }
                className={selectClass}
              >
                <option value="">選択してください</option>
                {OCCUPATION_CATEGORIES.map((c) => (
                  <option key={c.category} value={c.category}>
                    {c.category}
                  </option>
                ))}
              </select>
              {occupationDetails && (
                <select
                  aria-label="職業の詳細"
                  value={occupation.detail}
                  onChange={(e) =>
                    setOccupation({ ...occupation, detail: e.target.value, freeText: "" })
                  }
                  className={selectClass}
                >
                  <option value="">詳細（任意）</option>
                  {occupationDetails.map((d) => (
                    <option key={d} value={d}>
                      {d === OTHER_DETAIL ? "その他（自由入力）" : d}
                    </option>
                  ))}
                </select>
              )}
            </div>
            {needsFreeText(occupation) && (
              <input
                type="text"
                aria-label="職業の自由入力"
                value={occupation.freeText}
                onChange={(e) => setOccupation({ ...occupation, freeText: e.target.value })}
                placeholder="職業を自由に入力"
                className={inputClass}
              />
            )}
          </div>

          <GroupedOptionSelector
            label="来店動機"
            config={VISIT_MOTIVATION_CONFIG}
            selected={visitMotivation}
            onChange={setVisitMotivation}
            otherValue={visitMotivationOther}
            onOtherChange={setVisitMotivationOther}
          />

          {/* 来店目的（87・88章）：「未病対策」を選ぶと下に中の3つが出る */}
          <GroupedOptionSelector
            label="来店目的"
            config={VISIT_PURPOSE_CONFIG}
            selected={visitPurpose}
            onChange={setVisitPurpose}
            otherValue={visitPurposeOther}
            onOtherChange={setVisitPurposeOther}
          />

          <ToggleGroup
            label="希望部位"
            options={DESIRED_BODY_PART_OPTIONS}
            selected={desiredBodyParts}
            onChange={setDesiredBodyParts}
            otherValue={desiredBodyPartsOther}
            onOtherChange={setDesiredBodyPartsOther}
          />

          <ToggleGroup
            label="希望プラン"
            options={DESIRED_PLAN_OPTIONS}
            selected={desiredPlan}
            onChange={setDesiredPlan}
          />

          <ToggleGroup
            label="Tom's Smile Gymを何で知ったか"
            options={REFERRAL_SOURCE_OPTIONS}
            selected={referralSource}
            onChange={setReferralSource}
            otherValue={referralSourceOther}
            onOtherChange={setReferralSourceOther}
            belowOptions={showReferrer && referrerFields}
          />

          {/* トレーナーとの連絡方法（89章・任意）。何で知ったか（紹介者）の下・保存ボタンの上。
              選択肢は visitCard.ts の TRAINER_CONTACT_METHOD_OPTIONS から作る */}
          <ToggleGroup
            label="トレーナーとの連絡方法"
            options={TRAINER_CONTACT_METHOD_OPTIONS}
            selected={trainerContactMethods}
            onChange={setTrainerContactMethods}
            otherValue={trainerContactMethodOther}
            onOtherChange={setTrainerContactMethodOther}
          />

          {message && (
            <div className="text-sm font-medium text-red-700">{message}</div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="mt-1 flex h-12 w-full items-center justify-center rounded-xl bg-[#2563eb] text-base font-bold text-white transition-colors hover:bg-[#1d4ed8] disabled:cursor-default disabled:opacity-60"
          >
            {saving ? "保存中..." : "保存"}
          </button>
        </form>
      </div>
    </main>
  );
}
