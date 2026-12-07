"use client";

import { ChangeEvent, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import BackToMemberListLink from "@/components/BackToMemberListLink";
import {
  MemberVideo,
  VIDEO_RETENTION_DAYS,
  deleteMemberVideo,
  getMemberVideoDownloadUrl,
  getMemberVideoSignedUrl,
  getVideoDeletionDate,
  getMemberVideos,
  setMemberVideoPublic,
  uploadMemberVideo,
} from "@/lib/memberVideos";

const supabase = createSupabaseBrowserClient();

// Supabase Storage（Freeプラン）の1ファイルあたりのアップロード上限。
// 表示用の目安であり、この値でアップロード自体を止めることはしない。
const MAX_UPLOAD_SIZE_BYTES = 50 * 1024 * 1024;

function formatDateTime(iso: string | Date): string {
  const d = new Date(iso);
  return d.toLocaleString("ja-JP", {
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function MemberVideoManager({
  memberId,
  canManage,
}: {
  memberId: string;
  canManage: boolean;
}) {
  const [videos, setVideos] = useState<MemberVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [playingUrl, setPlayingUrl] = useState<string | null>(null);
  const [loadingPlaybackId, setLoadingPlaybackId] = useState<string | null>(
    null
  );
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  // 「予定日を過ぎています」の判定に使う、一覧を読み込んだ時刻
  const [listLoadedAt, setListLoadedAt] = useState<number | null>(null);

  async function reload() {
    setLoading(true);
    setMessage("");
    try {
      const list = await getMemberVideos(supabase, memberId);
      setVideos(list);
      setListLoadedAt(Date.now());
    } catch (err) {
      // 会員も見る画面のため、英語のエラー内容は画面に出さずconsoleにだけ残す
      console.error(err);
      setMessage("動画一覧を読み込めませんでした。時間をおいて再度お試しください。");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;

    getMemberVideos(supabase, memberId)
      .then((list) => {
        if (!cancelled) {
          setVideos(list);
          setListLoadedAt(Date.now());
        }
      })
      .catch((err) => {
        if (!cancelled) {
          console.error(err);
          setMessage(
            "動画一覧を読み込めませんでした。時間をおいて再度お試しください。"
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [memberId]);

  // 選択中のプレビュー用URLは、画面を離れる・選び直すタイミングで解放する
  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }

    setSelectedFile(file);
    setPreviewUrl(file ? URL.createObjectURL(file) : null);
    setMessage("");
  }

  async function handleSave() {
    if (!selectedFile) {
      setMessage("保存する動画を選択してください。");
      return;
    }

    setSaving(true);
    setMessage("");

    try {
      await uploadMemberVideo(supabase, memberId, selectedFile);

      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
      setSelectedFile(null);
      setPreviewUrl(null);

      await reload();
    } catch (err) {
      console.error(err);
      setMessage("保存できませんでした。時間をおいて再度お試しください。");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(video: MemberVideo) {
    const confirmed = window.confirm(
      "この動画を削除しますか？この操作は元に戻せません。"
    );
    if (!confirmed) return;

    setDeletingId(video.id);
    setMessage("");

    try {
      await deleteMemberVideo(supabase, video);
      if (playingId === video.id) {
        setPlayingId(null);
        setPlayingUrl(null);
      }
      await reload();
    } catch (err) {
      console.error(err);
      setMessage("削除できませんでした。時間をおいて再度お試しください。");
    } finally {
      setDeletingId(null);
    }
  }

  async function handleTogglePublic(video: MemberVideo) {
    setTogglingId(video.id);
    setMessage("");

    try {
      await setMemberVideoPublic(supabase, video.id, !video.is_public);
      await reload();
    } catch (err) {
      console.error(err);
      setMessage("切り替えできませんでした。時間をおいて再度お試しください。");
    } finally {
      setTogglingId(null);
    }
  }

  async function handlePlay(video: MemberVideo) {
    if (playingId === video.id) {
      setPlayingId(null);
      setPlayingUrl(null);
      return;
    }

    setLoadingPlaybackId(video.id);
    setMessage("");

    try {
      const url = await getMemberVideoSignedUrl(supabase, video.storage_path);
      setPlayingId(video.id);
      setPlayingUrl(url);
    } catch (err) {
      console.error(err);
      setMessage("動画を再生できませんでした。時間をおいて再度お試しください。");
    } finally {
      setLoadingPlaybackId(null);
    }
  }

  // 端末への保存。アプリ内の動画やiPadの写真アプリの動画には何もしない（読み取りだけ）
  async function handleDownload(video: MemberVideo) {
    setDownloadingId(video.id);
    setMessage("");

    try {
      const url = await getMemberVideoDownloadUrl(supabase, video);
      // Storage側が「保存するファイル」として返すため、ページは移動せずに保存が始まる
      const link = document.createElement("a");
      link.href = url;
      link.rel = "noopener";
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      console.error(err);
      setMessage("動画を保存できませんでした。時間をおいて再度お試しください。");
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <main className="min-h-screen bg-[#f2efe9] px-4 py-6 font-sans sm:px-5 sm:py-10">
      <div className="mx-auto max-w-3xl rounded-2xl bg-white p-5 shadow-[0_4px_20px_rgba(0,0,0,0.08)] sm:p-6">
        <a
          href={`/members/${memberId}`}
          className="inline-block text-sm text-[#2563eb] no-underline hover:underline"
        >
          ← 会員詳細へ戻る
        </a>
        {canManage && <BackToMemberListLink />}

        <h1 className="mt-3 text-xl font-extrabold text-gray-900 sm:text-2xl">
          フォーム確認動画
        </h1>
        <p className="mt-2 text-xs text-gray-500 sm:text-sm">
          {canManage
            ? "動画を撮影・選択して保存できます。公開に設定した動画のみ、会員本人が閲覧できます。"
            : "トレーナーが共有したフォーム確認動画を見ることができます。"}
        </p>
        <p className="mt-1 text-xs text-gray-500 sm:text-sm">
          動画は保存日時から{VIDEO_RETENTION_DAYS}
          日後にアプリから自動で削除されます。残したい場合は「動画を保存」でお使いの端末に保存してください。
        </p>

        {canManage && (
          <div className="mt-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="text-sm font-bold text-gray-900 sm:text-base">
              新しい動画を保存
            </div>

            <p className="mt-3 text-sm text-gray-600">
              iPadに保存されている動画を選択してください
            </p>

            {/* 標準のファイル選択欄は分かりにくいため、見た目はlabelのボタンで表示する。
                input自体は残し（sr-onlyで視覚的に隠すだけ）、選択の仕組みは変えない。
                capture属性を付けるとiOS Safariでは選択肢が出ずカメラが直接起動してしまうため、
                「フォトライブラリから選択」「ビデオを撮影」の両方を選べるよう、あえて付けない */}
            <label
              htmlFor="member-video-file"
              className="mt-2 flex min-h-14 w-full cursor-pointer items-center justify-center rounded-xl border-2 border-[#2563eb] bg-[#eaf1ff] px-6 py-3 text-base font-bold text-[#2563eb] transition-colors hover:bg-[#dbe7ff] active:bg-[#dbe7ff]"
            >
              ここから動画を選ぶ
            </label>
            <input
              id="member-video-file"
              type="file"
              accept="video/*"
              onChange={handleFileChange}
              className="sr-only"
            />

            {selectedFile && (
              <div style={{ marginTop: "10px", fontSize: "14px" }}>
                {selectedFile.name}
                　実際のアップロードサイズ：
                {(selectedFile.size / (1024 * 1024)).toFixed(1)}MB
                {selectedFile.size > MAX_UPLOAD_SIZE_BYTES && (
                  <div style={{ color: "#b00020", marginTop: "4px" }}>
                    Supabase Freeプランの50MB上限を超えています
                  </div>
                )}
              </div>
            )}

            {previewUrl && (
              <div style={{ marginTop: "14px" }}>
                <video
                  src={previewUrl}
                  controls
                  style={{ width: "100%", maxHeight: "320px", borderRadius: "8px" }}
                />
              </div>
            )}

            <button
              type="button"
              onClick={handleSave}
              disabled={!selectedFile || saving}
              className="mt-3 flex h-11 items-center justify-center rounded-xl bg-[#2563eb] px-6 text-sm font-bold text-white transition-colors hover:bg-[#1d4ed8] disabled:cursor-default disabled:opacity-60"
            >
              {saving ? "保存中..." : "保存"}
            </button>
          </div>
        )}

        {message && (
          <div className="mt-4 text-sm font-medium text-red-700">
            {message}
          </div>
        )}

        <div className="mt-5">
          {loading && <p className="text-sm text-gray-500">読み込み中...</p>}

          {!loading && videos.length === 0 && (
            <p className="rounded-xl bg-gray-50 p-5 text-sm text-gray-500">
              {canManage
                ? "まだ動画が保存されていません。"
                : "公開されている動画はまだありません。"}
            </p>
          )}

          {!loading &&
            videos.map((video) => (
              <div
                key={video.id}
                className="mb-3 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm"
              >
                <div className="text-base font-bold text-gray-900 sm:text-lg">
                  {video.original_filename ?? "（ファイル名なし）"}
                </div>
                <div className="mt-1 text-xs text-gray-500">
                  保存日時：{formatDateTime(video.created_at)}
                </div>
                <div className="mt-1 text-sm text-gray-600">
                  削除予定：
                  {formatDateTime(getVideoDeletionDate(video.created_at))}ごろ
                  {/* 自動削除の開始前は、予定日を過ぎた動画も残っている */}
                  {listLoadedAt !== null &&
                    getVideoDeletionDate(video.created_at).getTime() <=
                      listLoadedAt && (
                    <span className="ml-1 font-bold text-[#b45309]">
                      （予定日を過ぎています）
                    </span>
                  )}
                </div>
                {/* 会員には公開動画しか表示されず常に「公開」になるため、状態表示はトレーナーのみ */}
                {canManage && (
                  <div className="mt-1.5 text-sm text-gray-600">
                    状態：
                    <span
                      className={`font-bold ${
                        video.is_public ? "text-green-600" : "text-gray-500"
                      }`}
                    >
                      {video.is_public ? "公開" : "非公開"}
                    </span>
                  </div>
                )}

                <div className="mt-3 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => handlePlay(video)}
                    disabled={loadingPlaybackId === video.id}
                    className="flex h-10 items-center justify-center rounded-xl border border-gray-200 bg-white px-4 text-sm font-bold text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-default disabled:opacity-60"
                  >
                    {loadingPlaybackId === video.id
                      ? "読み込み中..."
                      : playingId === video.id
                        ? "閉じる"
                        : "再生"}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownload(video)}
                    disabled={downloadingId === video.id}
                    className="flex h-10 items-center justify-center rounded-xl border border-gray-200 bg-white px-4 text-sm font-bold text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-default disabled:opacity-60"
                  >
                    {downloadingId === video.id ? "準備中..." : "動画を保存"}
                  </button>

                  {canManage && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleTogglePublic(video)}
                        disabled={togglingId === video.id}
                        className="flex h-10 items-center justify-center rounded-xl border border-[#2563eb] bg-white px-4 text-sm font-bold text-[#2563eb] transition-colors hover:bg-[#eaf1ff] disabled:cursor-default disabled:opacity-60"
                      >
                        {togglingId === video.id
                          ? "変更中..."
                          : video.is_public
                            ? "非公開にする"
                            : "公開する"}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDelete(video)}
                        disabled={deletingId === video.id}
                        className="flex h-10 items-center justify-center rounded-xl border border-red-200 bg-white px-4 text-sm font-bold text-red-700 transition-colors hover:bg-red-50 disabled:cursor-default disabled:opacity-60"
                      >
                        {deletingId === video.id ? "削除中..." : "削除"}
                      </button>
                    </>
                  )}
                </div>

                {playingId === video.id && playingUrl && (
                  <div style={{ marginTop: "12px" }}>
                    <video
                      src={playingUrl}
                      controls
                      style={{
                        width: "100%",
                        maxHeight: "360px",
                        borderRadius: "8px",
                      }}
                    />
                  </div>
                )}
              </div>
            ))}
        </div>
      </div>
    </main>
  );
}
