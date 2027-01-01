import { useState } from "react";
import { ArrowRight, BookOpen, ListChecks, Sparkles } from "lucide-react";
import { MathText } from "../../components/Math";
import type { Exercise, CurriculumUnit } from "../../domain/types";

export function ExerciseSidebar({
  exercise,
  unit,
  onNavigate,
  checkTitle,
}: {
  exercise: Exercise;
  unit: CurriculumUnit;
  onNavigate: (route: string) => void;
  checkTitle: string;
}) {
  const [selfChecks, setSelfChecks] = useState<number[]>([]);
  return (
    <aside className="exercise-sidebar">
      <section className="card">
        <div className="section-title">
          <ListChecks size={17} />
          <h3>{checkTitle}</h3>
        </div>
        <p className="muted">对照下面的要点，检查自己的作答。</p>
        {exercise.checks.map((c, i) => (
          <label className="self-check" key={c}>
            <input
              type="checkbox"
              checked={selfChecks.includes(i)}
              onChange={() =>
                setSelfChecks(
                  selfChecks.includes(i) ? selfChecks.filter((x) => x !== i) : [...selfChecks, i],
                )
              }
            />
            <span>
              <MathText>{c}</MathText>
            </span>
          </label>
        ))}
        <div className="check-progress">
          <div style={{ width: `${(selfChecks.length / (exercise.checks.length || 1)) * 100}%` }} />
        </div>
        <small className="muted">
          已检查 {selfChecks.length} / {exercise.checks.length} 项
        </small>
      </section>
      <section className="card">
        <div className="section-title">
          <BookOpen size={17} />
          <h3>需要回顾？</h3>
        </div>
        <button className="review-link" onClick={() => onNavigate("textbook")}>
          <div>
            <b>定义与条件</b>
            <small>{unit.title}</small>
          </div>
          <ArrowRight size={16} />
        </button>
        <button className="review-link" onClick={() => onNavigate("proof")}>
          <div>
            <b>证明思路</b>
            <small>关键构造与引用依据</small>
          </div>
          <ArrowRight size={16} />
        </button>
      </section>
      <section className="exercise-tip">
        <Sparkles size={22} />
        <h3>把“看懂”再往前推一步</h3>
        <p>完整解答可以随时查看。读完后换一道变式，不借助解答再写一次，才能获得更有用的学习证据。</p>
      </section>
    </aside>
  );
}
