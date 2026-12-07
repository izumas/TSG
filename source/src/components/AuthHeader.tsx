import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/getCurrentProfile";
import { logout } from "@/app/login/actions";
import CurrentMemberBadge from "@/components/CurrentMemberBadge";

export default async function AuthHeader() {
  const profile = await getCurrentProfile();

  if (!profile) {
    return null;
  }

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "flex-end",
        padding: "5px 20px",
        backgroundColor: "#f2efe9",
        borderBottom: "1px solid #eee",
      }}
    >
      {/* 会員の画面のときだけ、その会員の略名を出す（119章） */}
      <CurrentMemberBadge />

      <Link
        href="/account/password"
        style={{
          flexShrink: 0,
          whiteSpace: "nowrap",
          marginRight: "12px",
          fontSize: "14px",
          color: "#2563eb",
          textDecoration: "none",
        }}
      >
        パスワード変更
      </Link>

      <form action={logout} style={{ flexShrink: 0 }}>
        <button
          type="submit"
          style={{
            whiteSpace: "nowrap",
            padding: "6px 14px",
            fontSize: "14px",
            borderRadius: "8px",
            border: "1px solid #ddd",
            backgroundColor: "white",
            cursor: "pointer",
          }}
        >
          ログアウト
        </button>
      </form>
    </div>
  );
}
