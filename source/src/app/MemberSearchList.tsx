"use client";

import { useState } from "react";
import Link from "next/link";
import { MEMBER_NUMBER_FONT_STYLE } from "@/lib/memberNumber";
import { groupMembersByAge } from "@/lib/memberAgeGroups";
import {
  measurementMarkLabel,
  MeasurementScheduleStatus,
} from "@/lib/measurementSchedule";

type Member = {
  id: string;
  member_number: string;
  name: string;
  name_kana: string | null;
  status: string;
  // 現在年齢（page.tsxで計算済み）。計算できない場合は null
  age: number | null;
  // 体組成測定の時期（page.tsxで判定済み・トレーナーの場合だけ）。会員本人・読み込み失敗時は null
  measurementStatus: MeasurementScheduleStatus | null;
};

// 名前の横の測定時期マーク（今月測定＝オレンジ、測定遅れ＝赤、初回未測定＝控えめな灰色）
const MEASUREMENT_MARK_STYLE: Record<MeasurementScheduleStatus, string> = {
  due: "border-orange-300 bg-orange-50 text-orange-700",
  overdue: "border-red-300 bg-red-50 text-red-700",
  none: "border-gray-200 bg-gray-50 text-gray-500",
  upcoming: "",
};

function MeasurementMark({ status }: { status: MeasurementScheduleStatus | null }) {
  const label = status ? measurementMarkLabel(status) : null;
  if (!status || !label) {
    return null;
  }
  return (
    <span
      className={`ml-2 inline-block whitespace-nowrap rounded-full border px-2 py-0.5 align-middle text-xs font-bold ${MEASUREMENT_MARK_STYLE[status]}`}
    >
      {label}
    </span>
  );
}

// 会員番号・会員名の一部一致で、その場で（サーバーへ問い合わせず）絞り込む。
// 大文字・小文字は区別しない。
// 表示は現在年齢の10歳ごとの年代に分け、若い順に並べる（116章）。人数は絞り込み後の人数
export default function MemberSearchList({ members }: { members: Member[] }) {
  const [query, setQuery] = useState("");

  const normalizedQuery = query.trim().toLowerCase();
  const filteredMembers = normalizedQuery
    ? members.filter(
        (member) =>
          member.name.toLowerCase().includes(normalizedQuery) ||
          member.member_number.toLowerCase().includes(normalizedQuery)
      )
    : members;

  return (
    <div>
      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="会員番号または会員名で検索"
        className="block w-full rounded-xl border border-gray-200 px-4 py-3 text-base text-gray-900 placeholder:text-gray-500 focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20"
      />

      {filteredMembers.length === 0 ? (
        <div className="mt-4 rounded-xl bg-gray-50 p-5 text-sm text-gray-500">
          該当する会員が見つかりません。
        </div>
      ) : (
        groupMembersByAge(filteredMembers).map((group) => (
          <section key={group.key} className="mt-5">
            <h3 className="border-b-2 border-[#7a2330]/30 pb-1 text-base font-bold text-[#7a2330] sm:text-lg">
              {group.label}（{group.members.length}名）
            </h3>
            <div className="mt-2 grid gap-3">
              {group.members.map((member) => (
                <Link key={member.id} href={`/members/${member.id}`} className="block no-underline">
                  <div className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-inherit shadow-sm transition-colors hover:bg-[#f5f8ff] active:bg-[#eaf1ff]">
                    <div className="text-base font-bold text-gray-900 sm:text-lg">
                      {member.name}
                      <MeasurementMark status={member.measurementStatus} />
                    </div>

                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-gray-500">
                      <span>
                        会員番号：
                        <span style={MEMBER_NUMBER_FONT_STYLE}>{member.member_number}</span>
                      </span>
                      {member.name_kana && <span>フリガナ：{member.name_kana}</span>}
                      <span>状態：{member.status}</span>
                      <span>現在年齢：{member.age !== null ? `${member.age}歳` : "未設定"}</span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
