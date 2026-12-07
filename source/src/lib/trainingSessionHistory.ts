import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  pickPreviousExerciseRecord,
  type PreviousExerciseRecord,
  type PreviousExerciseRow,
} from "@/lib/previousExerciseRecord";
import { buildLatestTrainingMenu } from "@/lib/trainingDayOrder";
import { isWarmupActivity } from "@/lib/warmup";

type SupabaseBrowserClient = ReturnType<typeof createSupabaseBrowserClient>;

export const BODY_PARTS = [
  "胸",
  "背中",
  "脚",
  "肩",
  "二頭",
  "三頭",
  "前腕",
  "腹",
  "尻",
  // 5種目をまとめて回数だけ入力する専用の枠（124章・warmup.ts）。部位名＝種目名で、種目一覧には登録しない
  "ウォームアップ",
  "ストレッチ",
  "会話",
] as const;
export type BodyPart = (typeof BODY_PARTS)[number];

// 「ストレッチ」「会話」は筋トレ種目ではないため、重量・回数・セット入力の対象外として
// 扱う特別枠。カテゴリ名をそのまま種目名として保存する（種目候補からの選択は行わない）。
export const NON_SET_EXERCISE_NAMES = ["ストレッチ", "会話"] as const;
export function isNonSetActivity(name: string): boolean {
  return (NON_SET_EXERCISE_NAMES as readonly string[]).includes(name.trim());
}

// 部位名をそのまま種目名にする特別枠（「ストレッチ」「会話」「ウォームアップ」）。
// 種目一覧から選ばず、部位ボタンを押すと種目名が決まる。カレンダーでも種目名＝部位として扱う
export function isFixedNameActivity(name: string): boolean {
  return isNonSetActivity(name) || isWarmupActivity(name);
}

// 前回の記録の型と選び方は previousExerciseRecord.ts（テストのため分けた・117章）
export type {
  PreviousExerciseSet,
  PreviousExerciseRecord,
} from "@/lib/previousExerciseRecord";

// 会員がこの種目を最後に行ったとき（直近1回分）の記録を取得する。
// excludeSessionIdを指定すると、そのセッション自身は「前回」として扱わない
// （編集画面で、自分自身を前回記録として表示してしまうのを防ぐため）。
export async function getPreviousExerciseRecord(
  supabase: SupabaseBrowserClient,
  memberId: string,
  exerciseName: string,
  excludeSessionId?: string
): Promise<PreviousExerciseRecord | null> {
  const { data, error } = await supabase
    .from("training_session_exercises")
    .select(
      // training_setsは「*」で読む（列名を指定すると、SQLの実行前に全種目の読み込みが失敗するため）
      "session_id, training_sessions!inner(member_id, training_date), training_sets(*)"
    )
    .eq("exercise_name", exerciseName)
    .eq("training_sessions.member_id", memberId)
    .returns<PreviousExerciseRow[]>();

  if (error || !data) {
    return null;
  }

  return pickPreviousExerciseRecord(data, memberId, excludeSessionId);
}

// 新規記録画面の「前回メニュー早見表」用：会員の直近の保存済みトレーニング日と、その日の種目名を
// 記録一覧と同じ順番で取得する。保存済みのデータだけを読み、何も書き込まない。
// 記録が無い場合は null、取得に失敗した場合は例外を投げる
export async function getLatestTrainingMenu(
  supabase: SupabaseBrowserClient,
  memberId: string
): Promise<{ trainingDate: string; exerciseNames: string[] } | null> {
  // 種目が1つ以上ある記録のうち、最も新しい日付を探す
  const { data: latest, error: latestError } = await supabase
    .from("training_sessions")
    .select("training_date, training_session_exercises!inner(id)")
    .eq("member_id", memberId)
    .order("training_date", { ascending: false })
    .limit(1)
    .returns<{ training_date: string }[]>();

  if (latestError) {
    throw latestError;
  }
  if (!latest || latest.length === 0) {
    return null;
  }

  // その日の記録を、記録一覧と同じく作成した順（古い順）で読む
  const { data: sessions, error } = await supabase
    .from("training_sessions")
    .select(
      "id, training_date, training_session_exercises(exercise_name, order_index, day_order)"
    )
    .eq("member_id", memberId)
    .eq("training_date", latest[0].training_date)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .returns<
      {
        id: string;
        training_date: string;
        training_session_exercises: {
          exercise_name: string;
          order_index: number;
          day_order: number | null;
        }[];
      }[]
    >();

  if (error) {
    throw error;
  }

  return buildLatestTrainingMenu(sessions ?? []);
}

// 新規記録画面の「同じ部位の過去3回」早見表用：会員の保存済みトレーニング記録（種目名と順番だけ）と、
// 種目名→部位の対応（ジム共通の種目一覧。過去の記録にも付けるため非表示の種目も含める）を読む。
// 部位・記録日での絞り込みは画面側（buildPastBodyPartMenus）で行う。何も書き込まない。
// 取得に失敗した場合は例外を投げる
export async function getBodyPartHistorySource(
  supabase: SupabaseBrowserClient,
  memberId: string
): Promise<{
  sessions: {
    id: string;
    training_date: string;
    training_session_exercises: {
      exercise_name: string;
      order_index: number;
      day_order: number | null;
    }[];
  }[];
  catalogRows: { exercise_name: string; body_part: string }[];
}> {
  // 記録一覧と同じく、同じ日付の記録は作成した順（古い順）で読む
  const { data: sessions, error } = await supabase
    .from("training_sessions")
    .select(
      "id, training_date, training_session_exercises(exercise_name, order_index, day_order)"
    )
    .eq("member_id", memberId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .returns<
      {
        id: string;
        training_date: string;
        training_session_exercises: {
          exercise_name: string;
          order_index: number;
          day_order: number | null;
        }[];
      }[]
    >();

  if (error) {
    throw error;
  }

  const { data: catalogRows, error: catalogError } = await supabase
    .from(GYM_EXERCISE_CATALOG_TABLE)
    .select("exercise_name, body_part")
    .returns<{ exercise_name: string; body_part: string }[]>();

  if (catalogError) {
    throw catalogError;
  }

  return { sessions: sessions ?? [], catalogRows: catalogRows ?? [] };
}

// ジム共通の種目一覧（gym_exercise_catalog）。部位ごとの種目名と表示順を、全会員で共通に管理する。
// 2026-10-11に会員別の種目マスター（exercise_catalog）からコピーして作成した。
// 会員別のexercise_catalogは削除せず残しているが、アプリからは読み書きしない（戻すときの元として保管）
export const GYM_EXERCISE_CATALOG_TABLE = "gym_exercise_catalog";

// トレーニング記録の新規作成・編集画面で、部位ボタンを押したときに出す種目の候補。
// どの会員でも、同じ部位には同じ種目を、種目一覧管理の並び順（sort_order）どおりに返す。
// 非表示（削除）にした種目は出さない。取得に失敗した場合はnullを返す
export async function getPastExerciseNamesByBodyPart(
  supabase: SupabaseBrowserClient,
  bodyPart: string
): Promise<string[] | null> {
  const { data, error } = await supabase
    .from(GYM_EXERCISE_CATALOG_TABLE)
    .select("exercise_name")
    .eq("body_part", bodyPart)
    .eq("is_hidden", false)
    .order("sort_order", { ascending: true })
    .order("exercise_name", { ascending: true })
    .returns<{ exercise_name: string }[]>();

  if (error || !data) {
    console.error(
      "部位別の種目候補の取得に失敗しました：",
      error?.message ?? "データなし"
    );
    return null;
  }

  return Array.from(
    new Set(
      data
        .map((row) => row.exercise_name.trim())
        .filter((name) => name.length > 0)
    )
  );
}

export type CatalogExercise = {
  id: string;
  exercise_name: string;
  sort_order: number;
};

// 種目管理画面用：部位ごとの種目（非表示を除く）を、表示順（sort_order）通りに取得する。
// 取得に失敗した場合は、「まだ種目が登録されていません」と区別できるようにエラーを投げる
export async function getCatalogExercisesForBodyPart(
  supabase: SupabaseBrowserClient,
  bodyPart: string
): Promise<CatalogExercise[]> {
  const { data, error } = await supabase
    .from(GYM_EXERCISE_CATALOG_TABLE)
    .select("id, exercise_name, sort_order")
    .eq("body_part", bodyPart)
    .eq("is_hidden", false)
    .order("sort_order", { ascending: true })
    .order("exercise_name", { ascending: true })
    .returns<CatalogExercise[]>();

  if (error) {
    console.error(
      `種目一覧の取得に失敗しました / bodyPart=${bodyPart} / message=${error.message}`
    );
    throw error;
  }

  return data ?? [];
}

// 指定した種目の直後（afterExerciseIdがnullなら先頭）に新しい種目を挿入する。
// sort_orderは10刻みで管理しており、間の値（例：15）を割り当てることで
// 他の種目の番号を振り直さずに挿入できる。隙間が無くなった場合のみ振り直す。
export async function addCatalogExerciseAtPosition(
  supabase: SupabaseBrowserClient,
  bodyPart: string,
  exerciseName: string,
  afterExerciseId: string | null
): Promise<void> {
  const list = await getCatalogExercisesForBodyPart(supabase, bodyPart);

  let newOrder: number;

  if (list.length === 0) {
    newOrder = 10;
  } else if (afterExerciseId === null) {
    const firstOrder = list[0].sort_order;
    if (firstOrder > 1) {
      newOrder = Math.floor(firstOrder / 2);
    } else {
      await renumberCatalogExercises(supabase, bodyPart);
      return addCatalogExerciseAtPosition(
        supabase,
        bodyPart,
        exerciseName,
        afterExerciseId
      );
    }
  } else {
    const index = list.findIndex((item) => item.id === afterExerciseId);
    if (index === -1) {
      throw new Error("指定した種目が見つかりませんでした。");
    }

    const currentOrder = list[index].sort_order;
    const nextItem = list[index + 1];

    if (!nextItem) {
      newOrder = currentOrder + 10;
    } else {
      const gap = nextItem.sort_order - currentOrder;

      if (gap <= 1) {
        await renumberCatalogExercises(supabase, bodyPart);
        return addCatalogExerciseAtPosition(
          supabase,
          bodyPart,
          exerciseName,
          afterExerciseId
        );
      }

      newOrder = currentOrder + Math.floor(gap / 2);
    }
  }

  const { error } = await supabase.from(GYM_EXERCISE_CATALOG_TABLE).upsert(
    {
      exercise_name: exerciseName,
      body_part: bodyPart,
      sort_order: newOrder,
      // 既に削除（非表示化）済みの種目名を同じ部位でもう一度追加した場合は、指定した位置に再表示する
      is_hidden: false,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "body_part,exercise_name" }
  );

  if (error) {
    throw error;
  }
}

// 同じ種目かどうかの比較用。全角・半角、英字の大文字・小文字、空白の有無の違いは同じ名前として扱う
function toExerciseNameComparisonKey(name: string): string {
  return name.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
}

export type AddCatalogExerciseResult = {
  status: "added" | "duplicate";
  // 追加した（または既に登録されていた）種目の、種目一覧上の名前
  exerciseName: string;
};

// トレーニング記録の入力画面用：同じ部位に同名の種目が無いことを確かめてから、一覧の末尾に追加する。
// 表示中の同名の種目があれば何も書き込まない（既存の種目の並び順なども変えない）。
// 非表示（削除）にした同名の種目があれば、種目一覧管理画面と同じく末尾に再表示する
export async function addCatalogExerciseToEnd(
  supabase: SupabaseBrowserClient,
  bodyPart: string,
  exerciseName: string
): Promise<AddCatalogExerciseResult> {
  const { data, error } = await supabase
    .from(GYM_EXERCISE_CATALOG_TABLE)
    .select("exercise_name, is_hidden")
    .eq("body_part", bodyPart)
    .returns<{ exercise_name: string; is_hidden: boolean }[]>();

  if (error) {
    throw error;
  }

  const comparisonKey = toExerciseNameComparisonKey(exerciseName);
  const sameNameRows = (data ?? []).filter(
    (row) => toExerciseNameComparisonKey(row.exercise_name) === comparisonKey
  );

  const visibleRow = sameNameRows.find((row) => !row.is_hidden);
  if (visibleRow) {
    return { status: "duplicate", exerciseName: visibleRow.exercise_name };
  }

  // 非表示の同名の種目は、書き方が少し違っていても新しい行を作らず、その行を再表示する
  const nameToSave = sameNameRows[0]?.exercise_name ?? exerciseName;
  const list = await getCatalogExercisesForBodyPart(supabase, bodyPart);
  const lastExercise = list[list.length - 1];

  await addCatalogExerciseAtPosition(
    supabase,
    bodyPart,
    nameToSave,
    lastExercise ? lastExercise.id : null
  );

  return { status: "added", exerciseName: nameToSave };
}

// sort_orderの隙間が無くなったときに、表示順を保ったまま10刻みで振り直す
async function renumberCatalogExercises(
  supabase: SupabaseBrowserClient,
  bodyPart: string
): Promise<void> {
  const list = await getCatalogExercisesForBodyPart(supabase, bodyPart);

  for (let i = 0; i < list.length; i++) {
    const desired = (i + 1) * 10;
    if (list[i].sort_order !== desired) {
      const { error } = await supabase
        .from(GYM_EXERCISE_CATALOG_TABLE)
        .update({ sort_order: desired, updated_at: new Date().toISOString() })
        .eq("id", list[i].id);

      if (error) {
        throw error;
      }
    }
  }
}

// 種目管理画面の▲▼操作用：2つの種目の表示順を入れ替える
export async function swapCatalogExerciseOrder(
  supabase: SupabaseBrowserClient,
  exerciseA: { id: string; sort_order: number },
  exerciseB: { id: string; sort_order: number }
): Promise<void> {
  const updatedAt = new Date().toISOString();

  const { error: errorA } = await supabase
    .from(GYM_EXERCISE_CATALOG_TABLE)
    .update({ sort_order: exerciseB.sort_order, updated_at: updatedAt })
    .eq("id", exerciseA.id);

  if (errorA) {
    throw errorA;
  }

  const { error: errorB } = await supabase
    .from(GYM_EXERCISE_CATALOG_TABLE)
    .update({ sort_order: exerciseA.sort_order, updated_at: updatedAt })
    .eq("id", exerciseB.id);

  if (errorB) {
    throw errorB;
  }
}

// 種目管理画面の「削除」用：種目を物理削除せず、非表示フラグを立てるだけにする
// （gym_exercise_catalogには削除の権限自体を設定していない）。
// 過去のトレーニング記録（training_session_exercises）は種目名を文字列としてそのまま保持しており、
// 種目一覧への参照を持たないため、これらの記録には一切影響しない。
export async function hideCatalogExercise(
  supabase: SupabaseBrowserClient,
  exerciseId: string
): Promise<void> {
  const { error } = await supabase
    .from(GYM_EXERCISE_CATALOG_TABLE)
    .update({ is_hidden: true, updated_at: new Date().toISOString() })
    .eq("id", exerciseId);

  if (error) {
    throw error;
  }
}

// トレーニング記録を保存した日に、その会員の来店記録（visit_records）が
// まだ無ければ自動的に作成する。すでにある場合は何もしない
// （onConflict + ignoreDuplicatesにより、重複登録・上書きの両方を防ぐ）。
// 来店記録の自動登録に失敗しても、トレーニング記録自体の保存は成功させたいため、
// エラーはconsoleに出すだけで呼び出し元には投げない。
export async function ensureVisitRecordForDate(
  supabase: SupabaseBrowserClient,
  memberId: string,
  visitDate: string
): Promise<void> {
  const { error } = await supabase.from("visit_records").upsert(
    { member_id: memberId, visit_date: visitDate },
    { onConflict: "member_id,visit_date", ignoreDuplicates: true }
  );

  if (error) {
    console.error("来店記録の自動登録に失敗しました：", error);
  }
}

export async function getPastExerciseNames(
  supabase: SupabaseBrowserClient,
  memberId: string
): Promise<string[]> {
  const { data, error } = await supabase
    .from("training_session_exercises")
    .select("exercise_name, training_sessions!inner(member_id)")
    .eq("training_sessions.member_id", memberId)
    .returns<{ exercise_name: string }[]>();

  if (error || !data) {
    return [];
  }

  const uniqueNames = Array.from(
    new Set(
      data
        .map((row) => row.exercise_name.trim())
        .filter((name) => name.length > 0)
    )
  );

  return uniqueNames.sort((a, b) => a.localeCompare(b, "ja"));
}
