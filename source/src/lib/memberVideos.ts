import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { generateId } from "@/lib/generateId";

type SupabaseBrowserClient = ReturnType<typeof createSupabaseBrowserClient>;

const BUCKET = "member-videos";
// 再生用の署名付きURLの有効期限（この秒数だけ、そのURLで動画を見られる）
const SIGNED_URL_EXPIRES_IN_SECONDS = 60 * 10;
// ダウンロード用の署名付きURLの有効期限。期限は保存の途中の再要求（iPadの途中再開など）にも
// かかり、60秒ではiPadで「ダウンロードのタスクを実行できませんでした」になったため、再生用と同じ10分にする
const DOWNLOAD_URL_EXPIRES_IN_SECONDS = SIGNED_URL_EXPIRES_IN_SECONDS;
// アプリに保存した動画は、保存日時からこの日数で自動削除する（自動削除そのものはサーバー側の定期処理）
export const VIDEO_RETENTION_DAYS = 14;

export function getVideoDeletionDate(createdAt: string): Date {
  return new Date(
    new Date(createdAt).getTime() + VIDEO_RETENTION_DAYS * 24 * 60 * 60 * 1000
  );
}

export type MemberVideo = {
  id: string;
  member_id: string;
  storage_path: string;
  original_filename: string | null;
  is_public: boolean;
  created_at: string;
};

export async function getMemberVideos(
  supabase: SupabaseBrowserClient,
  memberId: string
): Promise<MemberVideo[]> {
  const { data, error } = await supabase
    .from("member_videos")
    .select(
      "id, member_id, storage_path, original_filename, is_public, created_at"
    )
    .eq("member_id", memberId)
    .order("created_at", { ascending: false });

  // 会員アカウントの場合、RLSにより非公開の動画はそもそもここに含まれない
  // （アプリ側で絞り込まなくても、DB側のアクセス制御で保護されている）
  if (error) {
    console.error("フォーム確認動画の取得に失敗しました：", error.message);
    throw error;
  }

  return data ?? [];
}

function buildStoragePath(memberId: string, file: File): string {
  const extMatch = file.name.match(/\.[^.]+$/);
  const ext = extMatch ? extMatch[0] : "";
  return `${memberId}/${generateId()}${ext}`;
}

export async function uploadMemberVideo(
  supabase: SupabaseBrowserClient,
  memberId: string,
  file: File
): Promise<void> {
  const storagePath = buildStoragePath(memberId, file);

  const { error: uploadError } = await supabase.storage
    .from(BUCKET)
    .upload(storagePath, file, {
      contentType: file.type || undefined,
    });

  if (uploadError) {
    throw uploadError;
  }

  const { error: insertError } = await supabase.from("member_videos").insert({
    member_id: memberId,
    storage_path: storagePath,
    original_filename: file.name || null,
    is_public: false,
  });

  if (insertError) {
    // DBへの登録に失敗した場合、アップロード済みの動画ファイルだけが
    // 孤立して残らないよう、Storage側も削除しておく
    await supabase.storage.from(BUCKET).remove([storagePath]);
    throw insertError;
  }
}

export async function deleteMemberVideo(
  supabase: SupabaseBrowserClient,
  video: { id: string; storage_path: string }
): Promise<void> {
  const { error: storageError } = await supabase.storage
    .from(BUCKET)
    .remove([video.storage_path]);

  if (storageError) {
    throw storageError;
  }

  const { error: deleteError } = await supabase
    .from("member_videos")
    .delete()
    .eq("id", video.id);

  if (deleteError) {
    throw deleteError;
  }
}

export async function setMemberVideoPublic(
  supabase: SupabaseBrowserClient,
  videoId: string,
  isPublic: boolean
): Promise<void> {
  const { error } = await supabase
    .from("member_videos")
    .update({ is_public: isPublic })
    .eq("id", videoId);

  if (error) {
    throw error;
  }
}

export async function getMemberVideoSignedUrl(
  supabase: SupabaseBrowserClient,
  storagePath: string
): Promise<string> {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(storagePath, SIGNED_URL_EXPIRES_IN_SECONDS);

  if (error || !data) {
    throw error ?? new Error("再生用URLの取得に失敗しました。");
  }

  return data.signedUrl;
}

// 端末に保存するときのファイル名。iPadで扱いやすいよう英数字だけにする
// （例：TSG_video_20261008_1430.mov）
function buildDownloadFilename(video: MemberVideo): string {
  const extMatch = video.storage_path.match(/\.[A-Za-z0-9]+$/);
  const ext = extMatch ? extMatch[0].toLowerCase() : "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(video.created_at));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `TSG_video_${get("year")}${get("month")}${get("day")}_${get("hour")}${get("minute")}${ext}`;
}

// ダウンロード用の署名付きURL。Storage側が「保存するファイル」として返すので、
// iPadではファイルアプリの「ダウンロード」に保存される。
// 閲覧と同じ規則（RLS）で判定されるため、会員は本人の公開動画しか発行できない
export async function getMemberVideoDownloadUrl(
  supabase: SupabaseBrowserClient,
  video: MemberVideo
): Promise<string> {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(video.storage_path, DOWNLOAD_URL_EXPIRES_IN_SECONDS, {
      download: buildDownloadFilename(video),
    });

  if (error || !data) {
    throw error ?? new Error("ダウンロード用URLの取得に失敗しました。");
  }

  return data.signedUrl;
}
