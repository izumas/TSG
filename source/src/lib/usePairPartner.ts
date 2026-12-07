"use client";

import { useCallback, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  clearPairPartner,
  getPairPartner,
  PAIR_PARTNERS_KEY,
  setPairPartner,
} from "@/lib/pairCopy";

type SupabaseBrowserClient = ReturnType<typeof createSupabaseBrowserClient>;

export type PairPartner = { id: string; name: string };

// 同じ画面の別の「ペアにコピー」ボタンにも、登録・解除をすぐ知らせるための合図
const PAIR_CHANGE_EVENT = "tsg-pair-partner-change";

// 退会した会員はコピー先にしない
export function isSelectableCopyTarget(status: string | null | undefined): boolean {
  return status !== "退会";
}

// この会員の固定ペアの相手（このiPadのブラウザ内に記憶したもの）を、略名つきで返す。
// 相手が見つからない（削除済み）・退会している場合は、記憶を消して「未登録」として扱う。
// 読み込みに失敗した場合は記憶を残したまま「未登録」として扱う（コピー先の選択画面を使う）
export function usePairPartner(supabase: SupabaseBrowserClient, memberId: string) {
  const [partner, setPartner] = useState<PairPartner | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let partnerId: string | null = null;
    try {
      partnerId = getPairPartner(window.localStorage, memberId);
    } catch {
      partnerId = null;
    }
    if (!partnerId) {
      Promise.resolve().then(() => {
        if (!cancelled) {
          setPartner(null);
        }
      });
      return () => {
        cancelled = true;
      };
    }
    const id = partnerId;
    supabase
      .from("members")
      .select("id, name, status")
      .eq("id", id)
      .maybeSingle<{ id: string; name: string | null; status: string | null }>()
      .then(({ data, error }) => {
        if (cancelled) {
          return;
        }
        if (error) {
          setPartner(null);
          return;
        }
        if (!data || !isSelectableCopyTarget(data.status)) {
          try {
            clearPairPartner(window.localStorage, memberId);
          } catch {
            // 消せなくても、コピー先にはしない
          }
          setPartner(null);
          return;
        }
        setPartner({ id: data.id, name: data.name?.trim() || "（略名なし）" });
      });
    return () => {
      cancelled = true;
    };
  }, [supabase, memberId, version]);

  // 別のタブでの登録・解除や、同じ画面のほかのボタンでの変更を反映する
  useEffect(() => {
    const reload = () => setVersion((v) => v + 1);
    const handleStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === PAIR_PARTNERS_KEY) {
        reload();
      }
    };
    window.addEventListener("storage", handleStorage);
    window.addEventListener(PAIR_CHANGE_EVENT, reload);
    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener(PAIR_CHANGE_EVENT, reload);
    };
  }, []);

  const register = useCallback(
    (target: PairPartner) => {
      try {
        setPairPartner(window.localStorage, memberId, target.id);
      } catch {
        // 記憶できなくてもコピーはできる（次回は選択画面になるだけ）
      }
      window.dispatchEvent(new Event(PAIR_CHANGE_EVENT));
    },
    [memberId]
  );

  const clear = useCallback(() => {
    try {
      clearPairPartner(window.localStorage, memberId);
    } catch {
      // 消せなかった場合も画面の表示は読み直しで正しくなる
    }
    window.dispatchEvent(new Event(PAIR_CHANGE_EVENT));
  }, [memberId]);

  return { partner, register, clear };
}
