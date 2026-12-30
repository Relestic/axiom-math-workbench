import { useEffect, useMemo, useState } from "react";
import { useAppData } from "../../app/DataProvider";
import { useAIConnection } from "../../modules/ai/connection";
import { requestReply } from "../../modules/companion/reply";
import {
  selectExercise,
  exerciseSelectionValue,
} from "../../modules/practice/selection";
import { MathText } from "../../components/Math";
import { studyPlan, parseChoice } from "./studyPlan";
import type { MapProps } from "./shared";
import "./study.css";

export function PracticeMap({ onNavigate }: MapProps) {
  const app = useAppData();
  const { units, exercises, attempts } = app.data;
  const plan = useMemo(
    () => studyPlan({ units, exercises, attempts }),
    [units, exercises, attempts],
  );
  const { status } = useAIConnection();
  const configured = !!status?.configured;
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    index: number;
    reason?: string;
  }>();
  const context = plan?.options.length ? JSON.stringify(plan.context) : "";
  const key = retry + ":" + context;
  useEffect(() => {
    if (!configured || !context) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      requestReply(
        "根据 recent 中已提交的练习、成绩和自评，从 candidates 选择下次应练的一个章节知识点。优先补弱，再循序进阶。缺少分数不代表答错。display_markdown 只写候选编号、竖线、简短中文理由和练习方法，如 2|上次使用了提示，建议先独立写出定义。actions 为空。",
        JSON.parse(context),
        [],
        controller.signal,
      )
        .then((reply) =>
          parseChoice(
            reply.display_markdown,
            JSON.parse(context).candidates.length,
          ),
        )
        .then((choice) => {
          if (!controller.signal.aborted) setResult({ key, ...choice });
        })
        .catch(() => {
          if (!controller.signal.aborted) setResult({ key, index: 0 });
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, configured, context]);
  const answer = configured && result?.key === key ? result : undefined;
  const choice = plan?.options[answer?.index ?? 0];
  return (
    <section className="atlas-study">
      <h1>接下来的学习建议</h1>
      <article className="card" aria-live="polite">
        {!plan ? (
          <p>目前尚没有推荐</p>
        ) : !choice ? (
          <p>当前教材暂无可用练习。</p>
        ) : configured && !answer ? (
          <p>小刻正在分析已提交的练习…</p>
        ) : (
          <>
            <div className="muted">
              {answer?.reason ? "小刻的建议" : "本地建议"} · 已提交{" "}
              {plan.context.total} 次练习
            </div>
            <h2>
              {choice.unit.chapter} · <MathText>{choice.unit.title}</MathText>
            </h2>
            <p>
              <MathText>{answer?.reason || choice.reason}</MathText>
            </p>
            <p className="study-task">
              <MathText>
                {choice.exercise.shortTitle || choice.exercise.title}
              </MathText>
            </p>
            <div className="button-row">
              <button
                className="btn primary"
                onClick={() => {
                  app.selectConcept(choice.unit.id);
                  selectExercise(
                    choice.unit.id,
                    exerciseSelectionValue(choice.exercise),
                  );
                  onNavigate("exercises");
                }}
              >
                开始练习
              </button>
              {configured && (
                <button className="btn" onClick={() => setRetry((n) => n + 1)}>
                  重新推荐
                </button>
              )}
            </div>
            {!answer?.reason && (
              <small className="muted">
                {configured
                  ? "AI 暂未返回有效建议，已按作答记录推荐。"
                  : "配置 AI 后，可由小刻分析作答记录。"}
              </small>
            )}
          </>
        )}
      </article>
    </section>
  );
}
