"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const supabase = createSupabaseBrowserClient();

// 「/members/<会員ID>/...」の画面のときだけ会員IDを返す（会員一覧・新規登録などはnull）
function memberIdFromPath(pathname: string | null): string | null {
  const match = pathname?.match(/^\/members\/([0-9a-f-]{36})(?:\/|$)/i);
  return match ? match[1] : null;
}

// ヘッダー右上（パスワード変更・ログアウトの横）に、今開いている会員の略名を出す（119章）。
// 各タブの画面のURLの会員IDから毎回読むため、別々のタブで別の会員を開いても混ざらない
// （最後に選んだ会員などをブラウザ全体で共有する仕組みは使わない）。
// 読むのは既存の略名（members.name）だけで、権限はこれまでどおりRLSに従う
export default function CurrentMemberBadge() {
  const pathname = usePathname();
  const memberId = memberIdFromPath(pathname);
  // どの会員IDで読んだ結果かも覚え、会員を切り替えた直後に前の会員の名前を出さない
  const [loaded, setLoaded] = useState<{ memberId: string; name: string | null } | null>(
    null
  );

  useEffect(() => {
    if (!memberId) {
      return;
    }
    let cancelled = false;
    supabase
      .from("members")
      .select("name")
      .eq("id", memberId)
      .maybeSingle<{ name: string | null }>()
      .then(({ data }) => {
        if (!cancelled) {
          setLoaded({ memberId, name: data?.name?.trim() || null });
        }
      });
    return () => {
      cancelled = true;
    };
    // 画面を移るたびに読み直す（会員情報の編集で略名を変えた後も、新しい略名を出すため）
  }, [memberId, pathname]);

  const name = memberId && loaded?.memberId === memberId ? loaded.name : null;
  if (!name) {
    return null;
  }

  return (
    <span
      title={name}
      style={{
        minWidth: 0,
        maxWidth: "50%",
        marginRight: "12px",
        padding: "3px 10px",
        borderRadius: "999px",
        backgroundColor: "#2563eb",
        color: "white",
        fontSize: "14px",
        fontWeight: "bold",
        whiteSpace: "nowrap",
        overflow: "hidden",
        textOverflow: "ellipsis",
      }}
    >
      {name} 様
    </span>
  );
}
