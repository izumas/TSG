import { useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  BodyweightLookupStatus,
  BodyweightStatus,
  bodyweightConversionKgFromWeight,
} from "@/lib/bodyweightConversion";

type SupabaseBrowserClient = ReturnType<typeof createSupabaseBrowserClient>;

// 記録の入力画面で、自重のセットに使う換算重量を自動で決める。
// ・トレーニング日以前で最も新しい体重の測定値を読み、5段階で換算する（未来の測定値は使わない）
// ・SQLの実行前は列が無いので、「自重」を出さず新しい列にも書き込まないよう status を返す
export function useBodyweightConversion(
  supabase: SupabaseBrowserClient,
  memberId: string,
  trainingDate: string
): {
  status: BodyweightStatus;
  lookupStatus: BodyweightLookupStatus;
  autoBodyweightKg: string;
} {
  const [status, setStatus] = useState<BodyweightStatus>("loading");

  useEffect(() => {
    let cancelled = false;

    supabase
      .from("training_sets")
      .select("bodyweight_conversion_kg")
      .limit(1)
      .then(({ error }) => {
        if (cancelled) {
          return;
        }
        if (!error) {
          setStatus("ready");
        } else if (error.code === "42703") {
          setStatus("missing");
        } else {
          console.error("自重の列の確認に失敗しました：", error.message);
          setStatus("failed");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [supabase]);

  const [lookup, setLookup] = useState<{
    memberId: string;
    trainingDate: string;
    status: BodyweightLookupStatus;
    kg: string;
  } | null>(null);

  useEffect(() => {
    if (!trainingDate) {
      return;
    }

    let cancelled = false;

    supabase
      .from("body_measurements")
      .select("weight")
      .eq("member_id", memberId)
      .lte("measurement_date", trainingDate)
      .not("weight", "is", null)
      .order("measurement_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1)
      .returns<{ weight: number }[]>()
      .then(({ data, error }) => {
        if (cancelled) {
          return;
        }
        if (error) {
          console.error("体重の測定値の取得に失敗しました：", error.message);
          setLookup({ memberId, trainingDate, status: "failed", kg: "" });
          return;
        }
        const kg = data?.[0]
          ? bodyweightConversionKgFromWeight(Number(data[0].weight))
          : null;
        setLookup({
          memberId,
          trainingDate,
          status: kg === null ? "none" : "found",
          kg: kg === null ? "" : String(kg),
        });
      });

    return () => {
      cancelled = true;
    };
  }, [supabase, memberId, trainingDate]);

  // 日付を変えた直後は、前の日付の結果を使わない（読み込み中として扱う）
  const isCurrent =
    lookup?.memberId === memberId && lookup.trainingDate === trainingDate;

  return {
    status,
    lookupStatus: !trainingDate
      ? "none"
      : isCurrent && lookup
        ? lookup.status
        : "loading",
    autoBodyweightKg: isCurrent && lookup ? lookup.kg : "",
  };
}
