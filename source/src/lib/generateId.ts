// crypto.randomUUID()は「セキュアコンテキスト」（https、またはlocalhost）でのみ
// 使える仕様のため、http://192.168.x.x のようなLAN内IPアドレス経由でアクセスした
// iPad Safari等では「crypto.randomUUID is not a function」となってしまう。
// crypto.getRandomValues（セキュアでなくても広く使える）があればそれでUUID形式の
// 文字列を組み立て、無い場合はMath.randomベースの値にフォールバックする。
// ReactのkeyやStorage上の一時的なファイル名に使う分には十分な一意性を持つ。
export function generateId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }

  if (
    typeof crypto !== "undefined" &&
    typeof crypto.getRandomValues === "function"
  ) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40; // UUID version 4
    bytes[8] = (bytes[8] & 0x3f) | 0x80; // UUID variant
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
      ""
    );
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
