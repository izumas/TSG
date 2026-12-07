"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  classifyVisceralFatIndex,
  getJudgmentStyle,
  roundToOneDecimal,
} from "@/lib/bodyMetrics";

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

// 1項目分の表示（上に項目名、下に数値と単位）。数値と単位は途中で折り返さない
function MetricCell({
  label,
  value,
  unit,
  extra,
}: {
  label: string;
  value: string | number | null;
  unit?: string;
  extra?: ReactNode;
}) {
  return (
    <div style={{ minWidth: 0 }}>
      <div className="text-xs text-gray-500 sm:text-sm" style={{ whiteSpace: "nowrap" }}>
        {label}
      </div>
      <div
        className="text-base font-bold text-gray-900"
        style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: "6px" }}
      >
        <span style={{ whiteSpace: "nowrap" }}>
          {value ?? "-"}
          {value !== null && unit && (
            <span className="ml-0.5 text-sm font-normal text-gray-600">{unit}</span>
          )}
        </span>
        {extra}
      </div>
    </div>
  );
}

// 身体測定記録の一覧の1回分（2026-11-08・114章）：原則2行にまとめる。
//   iPad（幅640px以上）：5列
//     1行目：測定日／身長／腹囲／体重／体脂肪率
//     2行目：骨格筋量／基礎代謝量／内臓脂肪指数／編集・削除（2列分）
//   スマホなど狭い画面：3列（測定日は1行目に単独、ボタンは最後に）
// メモがあるときだけ、その下に1行足す
export default function BodyMeasurementItem({
  record,
  memberId,
  canManage,
}: {
  record: BodyMeasurement;
  memberId: string;
  canManage: boolean;
}) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState("");

  const visceralFatCategory = classifyVisceralFatIndex(
    record.visceral_fat_index
  );
  // 性別は保存しないため、性別ごとの基準による体脂肪率の判定は表示しない（2026-11-01・70章）

  // 一覧表示用に小数点以下1桁へ丸める（保存されている元の数値は変更しない）。
  // BMI・体脂肪量・除脂肪量・骨格筋率は2026-10-24から表示しない（保存済みの値は残っている）
  const displayWeight = roundToOneDecimal(record.weight);
  const displaySkeletalMuscleMass = roundToOneDecimal(
    record.skeletal_muscle_mass
  );

  async function handleDelete() {
    const confirmed = window.confirm(
      "この記録を削除しますか？この操作は元に戻せません。"
    );
    if (!confirmed) return;

    setDeleting(true);
    setMessage("");

    try {
      const { error } = await supabase
        .from("body_measurements")
        .delete()
        .eq("id", record.id);

      if (error) {
        console.error(error);
        setMessage("削除できませんでした。時間をおいて再度お試しください。");
        return;
      }

      router.refresh();
    } catch (err) {
      console.error(err);
      setMessage("削除できませんでした：予期しないエラーが発生しました。");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="mb-2 rounded-xl border border-gray-300 bg-white px-3 py-2.5 shadow-sm sm:px-4">
      <div className="grid grid-cols-3 gap-x-3 gap-y-2 sm:grid-cols-5">
        <div className="col-span-3 sm:col-span-1" style={{ minWidth: 0 }}>
          <div className="text-xs text-gray-500 sm:text-sm">測定日</div>
          <div className="text-base font-bold text-[#7a2330]" style={{ whiteSpace: "nowrap" }}>
            {record.measurement_date}
          </div>
        </div>
        <MetricCell label="身長" value={record.height} unit="cm" />
        <MetricCell label="腹囲" value={record.waist_circumference} unit="cm" />
        <MetricCell label="体重" value={displayWeight} unit="kg" />
        <MetricCell label="体脂肪率" value={record.body_fat_percentage} unit="%" />

        <MetricCell label="骨格筋量" value={displaySkeletalMuscleMass} unit="kg" />
        <MetricCell label="基礎代謝量" value={record.basal_metabolic_rate} unit="kcal" />
        <MetricCell
          label="内臓脂肪指数"
          value={record.visceral_fat_index}
          extra={
            visceralFatCategory && (
              <span
                className="text-sm"
                style={{ ...getJudgmentStyle(visceralFatCategory), whiteSpace: "nowrap" }}
              >
                {visceralFatCategory}
              </span>
            )
          }
        />

        {canManage && (
          <div
            className="col-span-2"
            style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "8px" }}
          >
            <a
              href={`/members/${memberId}/measurements/${record.id}/edit`}
              className="flex h-10 items-center justify-center rounded-xl border border-[#2563eb] px-4 text-sm font-bold text-[#2563eb] no-underline transition-colors hover:bg-[#eaf1ff]"
              style={{ whiteSpace: "nowrap" }}
            >
              編集
            </a>

            <button
              type="button"
              onClick={handleDelete}
              disabled={deleting}
              className="flex h-10 items-center justify-center rounded-xl border border-red-200 bg-white px-4 text-sm font-bold text-red-700 transition-colors hover:bg-red-50 disabled:cursor-default disabled:opacity-60"
              style={{ whiteSpace: "nowrap" }}
            >
              {deleting ? "削除中..." : "削除"}
            </button>
          </div>
        )}
      </div>

      {record.notes && (
        <div className="mt-1.5 text-sm text-gray-700" style={{ overflowWrap: "anywhere" }}>
          メモ：{record.notes}
        </div>
      )}

      {message && (
        <div className="mt-2 text-sm font-medium text-red-700">{message}</div>
      )}
    </div>
  );
}
