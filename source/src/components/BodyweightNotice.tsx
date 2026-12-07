import {
  BodyweightLookupStatus,
  BodyweightStatus,
} from "@/lib/bodyweightConversion";

// 「自重」が使えないとき・換算重量が決まらないときに、理由を案内する
export default function BodyweightNotice({
  status,
  lookupStatus,
  needsConversion,
}: {
  status: BodyweightStatus;
  lookupStatus: BodyweightLookupStatus;
  // 換算重量が決まっていない自重のセットがあるか
  needsConversion: boolean;
}) {
  let message = "";

  if (status === "missing") {
    message =
      "重量の「自重」ボタンは、データベースの更新（SQLの実行）の後に表示されます。";
  } else if (status === "failed") {
    message = "「自重」の準備を確認できませんでした。画面を再読み込みしてください。";
  } else if (status === "ready" && needsConversion) {
    if (lookupStatus === "none") {
      message =
        "この日以前の体重記録がありません。体組成記録に体重を登録するまで、自重のセットは総重量に含まれず、保存もできません。";
    } else if (lookupStatus === "failed") {
      message = "体重記録を読み込めませんでした。画面を再読み込みしてください。";
    }
  }

  if (!message) {
    return null;
  }

  return (
    <p
      role="alert"
      style={{
        flex: "1 1 100%",
        margin: 0,
        padding: "6px 12px",
        borderRadius: "8px",
        backgroundColor: "#fffbeb",
        border: "1px solid #fcd34d",
        color: "#92400e",
        fontSize: "13px",
      }}
    >
      {message}
    </p>
  );
}
