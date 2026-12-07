// 同じ日付のトレーニング記録（複数件ありうる）に含まれる種目の、表示・編集の並び順を決める。
// 一覧画面（トレーナー・会員共通）と日付まとめ編集画面で、必ずこの1つのルールを使う。
//
// ・day_order（その日の全記録をまたいだ順番。日付まとめ編集画面で保存したときに書き込む）が
//   入っている種目は、その順に並べる
// ・day_order が空欄の種目は、その後ろに従来の順番（記録の作成順→記録の中のorder_index順）で並べる
//   → 過去の記録（全種目が空欄）は従来どおりの順番のまま。推測による並べ替えはしない
//   → まとめ編集で並べた後に新しい記録を追加しても、並べた順番は崩れず、新しい種目は後ろに付く
//
// sessions は記録の作成順（古い順）で渡すこと（page.tsxの問い合わせで created_at 昇順に並べている）
type DayOrderedExercise = { order_index: number; day_order: number | null };

export function orderExercisesForDate<
  S extends { id: string; training_session_exercises: DayOrderedExercise[] },
>(
  sessions: S[]
): { sessionId: string; exercise: S["training_session_exercises"][number] }[] {
  const items = sessions.flatMap((session, sessionIndex) =>
    [...session.training_session_exercises]
      .sort((a, b) => a.order_index - b.order_index)
      .map((exercise) => ({ sessionId: session.id, sessionIndex, exercise }))
  );

  const dayOrderKey = (value: number | null) =>
    value === null || value === undefined ? Number.POSITIVE_INFINITY : value;

  items.sort(
    (a, b) =>
      dayOrderKey(a.exercise.day_order) - dayOrderKey(b.exercise.day_order) ||
      a.sessionIndex - b.sessionIndex ||
      a.exercise.order_index - b.exercise.order_index
  );

  return items.map(({ sessionId, exercise }) => ({ sessionId, exercise }));
}

// 来店カレンダー用：日付ごとの部位を、保存済みの種目の順番どおりに並べる。
// 同じ部位は、最初に登場した位置で1回だけ残す。部位が分からない種目は飛ばす（推測しない）。
// sessions は記録の作成順（古い順）で渡すこと
export function buildBodyPartsByDate<
  E extends DayOrderedExercise & { exercise_name: string },
>(
  sessions: {
    id: string;
    training_date: string;
    training_session_exercises: E[];
  }[],
  getBodyParts: (exerciseName: string) => string[]
): Record<string, string[]> {
  const sessionsByDate = new Map<string, typeof sessions>();
  for (const session of sessions) {
    sessionsByDate.set(session.training_date, [
      ...(sessionsByDate.get(session.training_date) ?? []),
      session,
    ]);
  }

  const result: Record<string, string[]> = {};
  for (const [date, sessionsOnDate] of sessionsByDate) {
    const parts = new Set<string>();
    for (const { exercise } of orderExercisesForDate(sessionsOnDate)) {
      for (const part of getBodyParts(exercise.exercise_name)) {
        parts.add(part);
      }
    }
    if (parts.size > 0) {
      result[date] = Array.from(parts);
    }
  }
  return result;
}

// 新規記録画面の「前回メニュー早見表」用：最も新しいトレーニング日と、その日の種目名を
// 記録一覧と同じ順番で返す。一覧と同じく、同じ名前の種目は最初の位置で1回だけ出す。
// sessions は記録の作成順（古い順）で渡すこと。記録が無ければ null
export function buildLatestTrainingMenu<
  E extends DayOrderedExercise & { exercise_name: string },
>(
  sessions: {
    id: string;
    training_date: string;
    training_session_exercises: E[];
  }[]
): { trainingDate: string; exerciseNames: string[] } | null {
  const withExercises = sessions.filter(
    (session) => session.training_session_exercises.length > 0
  );
  if (withExercises.length === 0) {
    return null;
  }
  const trainingDate = withExercises
    .map((session) => session.training_date)
    .reduce((latest, date) => (date > latest ? date : latest));
  const exerciseNames = Array.from(
    new Set(
      orderExercisesForDate(
        withExercises.filter((session) => session.training_date === trainingDate)
      ).map(({ exercise }) => exercise.exercise_name)
    )
  );
  return { trainingDate, exerciseNames };
}

// 新規記録画面の「同じ部位の過去3回」早見表用：記録日（beforeDate）より前に、指定した部位の種目を
// 行った日を新しい順に最大 limit 日分選び、その日の該当部位の種目名を記録一覧と同じ順番で返す。
// その部位を行っていない日は数えない。同じ名前の種目は最初の位置で1回だけ出す。
// 部位が分からない種目は飛ばす（推測しない）。sessions は記録の作成順（古い順）で渡すこと
export function buildPastBodyPartMenus<
  E extends DayOrderedExercise & { exercise_name: string },
>(
  sessions: {
    id: string;
    training_date: string;
    training_session_exercises: E[];
  }[],
  bodyPart: string,
  getBodyParts: (exerciseName: string) => string[],
  beforeDate: string,
  limit = 3
): { trainingDate: string; exerciseNames: string[] }[] {
  const sessionsByDate = new Map<string, typeof sessions>();
  for (const session of sessions) {
    if (session.training_date >= beforeDate) {
      continue;
    }
    sessionsByDate.set(session.training_date, [
      ...(sessionsByDate.get(session.training_date) ?? []),
      session,
    ]);
  }

  return Array.from(sessionsByDate.keys())
    .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))
    .map((trainingDate) => ({
      trainingDate,
      exerciseNames: Array.from(
        new Set(
          orderExercisesForDate(sessionsByDate.get(trainingDate)!)
            .map(({ exercise }) => exercise.exercise_name)
            .filter((name) => getBodyParts(name).includes(bodyPart))
        )
      ),
    }))
    .filter((menu) => menu.exerciseNames.length > 0)
    .slice(0, limit);
}

// 記録一覧で種目を1つ上下に動かしたときの、新しいday_orderを計算する。
// 一覧では同じ名前の種目を1つにまとめて表示するため、同じ名前の種目はまとめて動かす。
// exercises は今の並び順（orderExercisesForDate の順）で渡す。
// 値が変わる種目だけを返す（端の種目をさらに動かすときなど、変更が無ければ空）
export function buildDayOrderUpdates(
  exercises: { id: string; exercise_name: string; day_order: number | null }[],
  exerciseName: string,
  direction: "up" | "down"
): { id: string; day_order: number }[] {
  const names = Array.from(new Set(exercises.map((ex) => ex.exercise_name)));
  const index = names.indexOf(exerciseName);
  const targetIndex = direction === "up" ? index - 1 : index + 1;

  if (index === -1 || targetIndex < 0 || targetIndex >= names.length) {
    return [];
  }

  [names[index], names[targetIndex]] = [names[targetIndex], names[index]];

  return names
    .flatMap((name) => exercises.filter((ex) => ex.exercise_name === name))
    .map((ex, dayOrder) => ({ ex, dayOrder }))
    .filter(({ ex, dayOrder }) => ex.day_order !== dayOrder)
    .map(({ ex, dayOrder }) => ({ id: ex.id, day_order: dayOrder }));
}
