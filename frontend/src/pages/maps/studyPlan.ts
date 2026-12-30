import type { AppData, Attempt } from "../../domain/types";

export function completed(a: Attempt) {
  return (
    !!a.answer?.trim() &&
    !["draft", "in_progress", "cancelled"].includes(a.status ?? "")
  );
}
export function studyPlan({
  units,
  exercises,
  attempts,
}: Pick<AppData, "units" | "exercises" | "attempts">) {
  const history = attempts.filter(completed);
  if (!history.length) return null;
  const done = new Set(history.map((a) => a.exerciseId));
  const latest = history[0];
  const current = units.findIndex((u) => u.id === latest.topicId);
  const options = units
    .flatMap((unit, index) => {
      const choices = exercises.filter((e) => e.topicId === unit.id);
      const records = history.filter((a) => a.topicId === unit.id);
      const last = records[0];
      const weak =
        last &&
        (last.selfRating === "revisit" ||
          last.feedback?.correct === false ||
          (last.score ?? last.feedback?.score ?? 100) < 70);
      const fresh = choices.find((e) => !done.has(e.id));
      const exercise =
        fresh || choices.find((e) => e.id === last?.exerciseId) || choices[0];
      if (!exercise) return [];
      const related =
        current >= 0 &&
        unit.textbookSource?.textbookId ===
          units[current].textbookSource?.textbookId;
      const priority = weak
        ? 0
        : fresh && index === current
          ? 1
          : fresh && related && index > current
            ? 2
            : fresh
              ? 3
              : 4;
      return [
        {
          unit,
          exercise,
          priority,
          summary: {
            chapter: unit.chapter.slice(0, 70),
            title: unit.title.slice(0, 80),
            submissions: records.length,
            untried: !!fresh,
            review: !!weak,
            lastScore: last?.score ?? last?.feedback?.score,
            lastRating: last?.selfRating,
          },
          reason: weak
            ? "最近一次作答提示这个知识点还需要巩固，建议再练一次。"
            : fresh
              ? "这个知识点还有未做的题目，可以继续练习。"
              : "已有练习都做过了，建议不看答案再做一次，检查掌握情况。",
        },
      ];
    })
    .sort((a, b) => a.priority - b.priority);
  const context = {
    total: history.length,
    recent: history.slice(0, 8).map((a) => ({
      chapter: units.find((u) => u.id === a.topicId)?.chapter.slice(0, 70),
      exercise: a.title.slice(0, 100),
      score: a.score ?? a.feedback?.score,
      rating: a.selfRating,
      hints: a.hints,
      solutionSeen: a.solutionSeen,
      correct: a.feedback?.correct,
    })),
    candidates: options
      .slice(0, 28)
      .map((o, i) => ({ number: i + 1, ...o.summary })),
  };
  return { options, context };
}

export function parseChoice(value: string, count: number) {
  const parsed = /^\s*(\d+)\s*[|｜]\s*([\s\S]+)$/.exec(value);
  if (!parsed || +parsed[1] < 1 || +parsed[1] > count || !parsed[2].trim())
    throw Error("推荐无效");
  return { index: +parsed[1] - 1, reason: parsed[2].trim().slice(0, 300) };
}
