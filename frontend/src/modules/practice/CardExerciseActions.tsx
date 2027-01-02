import { useState, useRef } from "react";
import { ListChecks, Sparkles } from "lucide-react";
import { useAppData } from "../../app/DataProvider";
import { Recovery } from "../../components/Recovery";
import type { CurriculumUnit } from "../../domain/types";
import { useAIConnection } from "../ai/connection";
import { configureAIMessage } from "../ai/models";
import { useStudyTarget } from "../guidance/StudyGuide";
import { createExercise, type GenerationMode } from "../teaching/localTextbooks";
import { useCardGeneration } from "../teaching/useCardActivity";
import { selectExercise } from "./selection";

type Batch = { mode: GenerationMode; id: string; code?: string };

export function CardExerciseActions({ unit, more }: { unit: CurriculumUnit; more: boolean }) {
  const { refreshLocal } = useAppData();
  const { status, available } = useAIConnection();
  const generation = useCardGeneration(unit.id, "exercise.create");
  const batch = useRef<Batch | null>(null);
  const createButton = useStudyTarget<HTMLButtonElement>("practice");
  const [notice, setNotice] = useState("");

  function generate(mode: GenerationMode) {
    const job = batch.current?.mode === mode ? batch.current : { mode, id: crypto.randomUUID() };
    batch.current = job;
    setNotice("");
    generation.run(
      async (signal) => {
        // A saved exercise only needs the catalog to be refreshed after a read error.
        job.code ??= await createExercise(unit.id, mode, job.id, signal);
        signal.throwIfAborted();
        selectExercise(unit.id, job.code);
        await refreshLocal();
      },
      () => {
        batch.current = null;
      },
      mode,
    );
  }
  function cancel() {
    generation.cancel();
    setNotice("已停止等待。已生成的习题会保留在题库中。");
  }

  const local = !!unit.textbookSource;
  const showAI = status?.configured || !unit.method;
  const saved = !!batch.current?.code;

  return (
    <div className="question-actions">
      <div className="study-controls" aria-busy={generation.busy}>
        {generation.busy ? (
          <>
            <span role="status">正在创建习题…</span>
            <button type="button" className="btn" onClick={cancel}>
              停止等待
            </button>
          </>
        ) : (
          <>
            {local && (
              <button
                ref={createButton}
                type="button"
                className={more ? "btn" : "btn primary"}
                disabled={generation.disabled}
                onClick={() => generate("local")}
              >
                <ListChecks size={15} />
                {more ? "再出一道本地题" : "本地出题"}
              </button>
            )}
            {showAI && (
              <button
                type="button"
                className={local ? "btn" : "btn primary"}
                disabled={generation.disabled || !status?.configured}
                onClick={() => generate("ai")}
              >
                <Sparkles size={15} />
                {more ? "+ AI 再出一道题" : "AI 生成本卡配套练习题"}
              </button>
            )}
          </>
        )}
      </div>
      {showAI && available !== null && !status?.configured && <p className="muted">{configureAIMessage}</p>}
      {notice && <p role="status">{notice}</p>}
      {generation.error && (
        <Recovery
          title={saved ? "习题已保存，加载失败" : "出题未完成"}
          message={generation.error}
          retryLabel={saved ? "重试加载习题" : "重试出题"}
          retry={() => generate(batch.current!.mode)}
          dismiss={generation.cancel}
        >
          {local && !saved && batch.current?.mode === "ai" && (
            <button type="button" className="btn" onClick={() => generate("local")}>
              改用本地出题
            </button>
          )}
        </Recovery>
      )}
    </div>
  );
}
