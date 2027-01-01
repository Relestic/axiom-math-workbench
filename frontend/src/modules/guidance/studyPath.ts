import type { Attempt, CurriculumUnit, Exercise, LocalBook } from "../../domain/types";
import type { Board } from "../visualization/cardVisual";
import { assessment, currentSubmission } from "../practice/submission";

export const steps = [
  ["upload", "上传教材"],
  ["analyze", "分析教材"],
  ["visual", "创建图像"],
  ["practice", "创建习题"],
  ["grade", "作答批改"],
] as const;

export type Step = (typeof steps)[number][0];

type Material = {
  books: LocalBook[];
  units: CurriculumUnit[];
  exercises: Exercise[];
  attempts: Attempt[];
  preferredBookId?: string;
  selectedCardId?: string;
  selectedExerciseId?: string;
  editedBoard?: Board;
  draft?: string | null;
};

export function studyMaterial(
  input: Pick<Material, "books" | "units" | "preferredBookId" | "selectedCardId">,
) {
  const { books, units, preferredBookId, selectedCardId } = input;
  const selectedBook = units.find((item) => item.id === selectedCardId)?.textbookSource?.textbookId;
  const book =
    books.find((item) => item.id === preferredBookId) ??
    books.find((item) => item.id === selectedBook) ??
    books.at(-1);
  const cards = book ? units.filter((item) => item.textbookSource?.textbookId === book.id) : [];
  const card = cards.find((item) => item.id === selectedCardId) ?? cards.at(-1);
  return { book, card };
}

// Derive progress from the actual book, card and exercise rather than a stored
// step number. Removing a book or switching questions cannot carry a score over.
export function studyPath(input: Material) {
  const { book, card } = studyMaterial(input);
  const board = card && (input.editedBoard ?? card.visual?.board);
  const choices = card ? input.exercises.filter((item) => item.topicId === card.id) : [];
  const exercise = choices.find((item) => item.id === input.selectedExerciseId) ?? choices[0];
  const submitted = exercise && currentSubmission(input.attempts, exercise.id, input.draft);
  const graded = submitted && assessment(submitted) !== "pending" ? submitted : undefined;
  const done: Record<Step, boolean> = {
    upload: !!book,
    analyze: !!card,
    visual: !!board,
    practice: !!exercise,
    grade: !!graded,
  };
  const next = steps.find(([key]) => !done[key])?.[0] ?? "grade";
  const available: Record<Step, boolean> = {
    upload: true,
    analyze: !!book,
    visual: !!card,
    practice: !!card,
    grade: !!exercise,
  };
  return {
    book,
    card,
    board,
    exercise,
    submitted,
    graded,
    done,
    available,
    next,
    complete: steps.every(([key]) => done[key]),
  };
}

export type StudyPath = ReturnType<typeof studyPath>;
