"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import BackToMemberListLink from "@/components/BackToMemberListLink";
import { classifyVisceralFatIndex } from "@/lib/bodyMetrics";
import { LONG_FIELD_DELAY_MS, SHORT_FIELD_DELAY_MS } from "@/lib/delayedFocus";
import MeasurementFormFields, {
  JudgmentResult,
  type MeasurementField,
} from "../../MeasurementFormFields";

const supabase = createSupabaseBrowserClient();

type BodyMeasurement = {
  id: string;
  measurement_date: string;
  height: number | null;
  waist_circumference: number | null;
  weight: number | null;
  body_fat_mass: number | null;
  body_fat_percentage: number | null;
  skeletal_muscle_mass: number | null;
  lean_body_mass: number | null;
  basal_metabolic_rate: number | null;
  visceral_fat_index: number | null;
  notes: string | null;
};

export default function EditMeasurementForm({
  memberId,
  record,
  ageAtJoin,
}: {
  memberId: string;
  record: BodyMeasurement;
  // 会員情報に登録された入会時年齢（生年月日は保存しないため、測定日時点の年齢は計算しない）
  ageAtJoin: number | null;
}) {
  const router = useRouter();

  const [measurementDate, setMeasurementDate] = useState(
    record.measurement_date
  );
  const [height, setHeight] = useState(
    record.height !== null ? String(record.height) : ""
  );
  const [waistCircumference, setWaistCircumference] = useState(
    record.waist_circumference !== null
      ? String(record.waist_circumference)
      : ""
  );
  const [weight, setWeight] = useState(
    record.weight !== null ? String(record.weight) : ""
  );
  const [bodyFatPercentage, setBodyFatPercentage] = useState(
    record.body_fat_percentage !== null
      ? String(record.body_fat_percentage)
      : ""
  );
  const [skeletalMuscleMass, setSkeletalMuscleMass] = useState(
    record.skeletal_muscle_mass !== null
      ? String(record.skeletal_muscle_mass)
      : ""
  );
  const [basalMetabolicRate, setBasalMetabolicRate] = useState(
    record.basal_metabolic_rate !== null
      ? String(record.basal_metabolic_rate)
      : ""
  );
  const [visceralFatIndex, setVisceralFatIndex] = useState(
    record.visceral_fat_index !== null
      ? String(record.visceral_fat_index)
      : ""
  );
  const [notes, setNotes] = useState(record.notes ?? "");

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const visceralFatCategory = classifyVisceralFatIndex(
    visceralFatIndex ? Number(visceralFatIndex) : null
  );
  // 性別は保存しないため、性別ごとの基準による体脂肪率の判定は行わない（2026-11-01・70章）。
  // 体組成の数値は DF870 の測定結果をそのまま記録する

  // 保存は「保存」ボタンを押したときだけ行う（handleSave）
  async function handleSave() {
    if (!measurementDate) {
      setMessage("測定日を入力してください。");
      return;
    }

    const numericFields: { label: string; value: string }[] = [
      { label: "身長", value: height },
      { label: "腹囲", value: waistCircumference },
      { label: "体重", value: weight },
      { label: "体脂肪率", value: bodyFatPercentage },
      { label: "骨格筋量", value: skeletalMuscleMass },
      { label: "基礎代謝量", value: basalMetabolicRate },
      { label: "内臓脂肪指数", value: visceralFatIndex },
    ];
    const invalidField = numericFields.find(
      (field) => field.value !== "" && Number.isNaN(Number(field.value))
    );
    if (invalidField) {
      setMessage(`${invalidField.label}は数値で入力してください。`);
      return;
    }

    setSaving(true);
    setMessage("");

    try {
      const { error } = await supabase
        .from("body_measurements")
        // 体脂肪量・除脂肪量は画面に出さないため、ここでは送らない（保存済みの値はそのまま残る）
        .update({
          measurement_date: measurementDate,
          height: height ? Number(height) : null,
          waist_circumference: waistCircumference
            ? Number(waistCircumference)
            : null,
          weight: weight ? Number(weight) : null,
          body_fat_percentage: bodyFatPercentage
            ? Number(bodyFatPercentage)
            : null,
          skeletal_muscle_mass: skeletalMuscleMass
            ? Number(skeletalMuscleMass)
            : null,
          basal_metabolic_rate: basalMetabolicRate
            ? Number(basalMetabolicRate)
            : null,
          visceral_fat_index: visceralFatIndex
            ? Number(visceralFatIndex)
            : null,
          notes: notes || null,
        })
        .eq("id", record.id);

      if (error) {
        console.error(error);
        setMessage("保存できませんでした。時間をおいて再度お試しください。");
        return;
      }

      router.push(`/members/${memberId}/measurements`);
      router.refresh();
    } catch (err) {
      console.error(err);
      setMessage("保存できませんでした：予期しないエラーが発生しました。");
    } finally {
      setSaving(false);
    }
  }

  // 入力欄の並び順は新規・編集で共通（身長・腹囲・体重／体脂肪率・骨格筋量・基礎代謝量／内臓脂肪指数）。
  // BMI・体脂肪量・除脂肪量・骨格筋率は2026-10-24から表示しない（必要な測定項目だけにするため）。
  // 判定は、元になる入力欄の右横に表示する（判定の内容は上の変数のまま）
  const fields: MeasurementField[] = [
    { label: "身長（cm）", value: height, onChange: setHeight, autoAdvanceDelayMs: SHORT_FIELD_DELAY_MS },
    { label: "腹囲（cm）", value: waistCircumference, onChange: setWaistCircumference, autoAdvanceDelayMs: SHORT_FIELD_DELAY_MS },
    { label: "体重（kg）", value: weight, onChange: setWeight, autoAdvanceDelayMs: LONG_FIELD_DELAY_MS, showDecimalButton: true },
    { label: "体脂肪率（%）", value: bodyFatPercentage, onChange: setBodyFatPercentage, autoAdvanceDelayMs: LONG_FIELD_DELAY_MS, showDecimalButton: true },
    { label: "骨格筋量（kg）", value: skeletalMuscleMass, onChange: setSkeletalMuscleMass, autoAdvanceDelayMs: LONG_FIELD_DELAY_MS, showDecimalButton: true },
    { label: "基礎代謝量（kcal）", value: basalMetabolicRate, onChange: setBasalMetabolicRate, autoAdvanceDelayMs: SHORT_FIELD_DELAY_MS },
    {
      label: "内臓脂肪指数",
      value: visceralFatIndex,
      onChange: setVisceralFatIndex,
      autoAdvanceDelayMs: SHORT_FIELD_DELAY_MS,
      result: visceralFatCategory ? <JudgmentResult category={visceralFatCategory} /> : null,
    },
  ];

  return (
    <main className="min-h-screen bg-[#f2efe9] px-4 py-4 font-sans sm:px-5 sm:py-6">
      <div className="mx-auto max-w-3xl rounded-2xl bg-white p-4 shadow-[0_4px_20px_rgba(0,0,0,0.08)] sm:p-5">
        <a
          href={`/members/${memberId}/measurements`}
          className="inline-block text-sm text-[#2563eb] no-underline hover:underline"
        >
          ← 身体測定記録へ戻る
        </a>
        {/* この画面はトレーナー専用（edit/page.tsxでリダイレクト済み） */}
        <BackToMemberListLink />

        <h1 className="mt-2 text-xl font-extrabold text-gray-900 sm:text-2xl">
          測定記録の編集
        </h1>

        {/* フォームの送信では保存しない。送信ボタンがあると、入力欄でのEnter（iPadの確定・次へ）が
            「保存を押した」扱いになり、自動移動の直後などに勝手に保存されるため（110章） */}
        <form
          onSubmit={(e: FormEvent<HTMLFormElement>) => e.preventDefault()}
          className="mt-3 grid gap-3"
        >
          <MeasurementFormFields
            measurementDate={measurementDate}
            onMeasurementDateChange={setMeasurementDate}
            ageAtJoin={ageAtJoin}
            fields={fields}
            notes={notes}
            onNotesChange={setNotes}
          />

          {message && (
            <div className="text-sm font-medium text-[#b00020]">{message}</div>
          )}

          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="flex h-12 w-full items-center justify-center rounded-xl bg-[#2563eb] text-base font-bold text-white transition-colors hover:bg-[#1d4ed8] disabled:cursor-default disabled:opacity-60"
          >
            {saving ? "保存中..." : "保存"}
          </button>
        </form>
      </div>
    </main>
  );
}
