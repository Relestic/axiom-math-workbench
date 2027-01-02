import { useState } from "react";
import { ArrowRight, ChartSpline, ClipboardCheck, Sparkles } from "lucide-react";
import { useAppData } from "../../app/DataProvider";
import { Recovery } from "../../components/Recovery";
import { useAIConnection } from "../ai/connection";
import { createVisual, type GenerationMode } from "../teaching/localTextbooks";
import { useCardGeneration } from "../teaching/useCardActivity";
import type { Board, CardVisual } from "../visualization/cardVisual";
import { StudySteps, useStudyGuide, useCurrentPath, useStudyTarget } from "./StudyGuide";
import type { Step } from "./studyPath";

type VisualProps = { id: string; accept: (visual: CardVisual) => void };

function VisualCreation({ id, accept }: VisualProps) {
  const { refreshLocal } = useAppData();
  const { status } = useAIConnection();
  const task = useCardGeneration(id, "visual.create");
  const [mode, setMode] = useState<GenerationMode>("local");
  const createButton = useStudyTarget<HTMLButtonElement>("visual");

  function generate(next: GenerationMode) {
    setMode(next);
    task.run(
      (signal) => createVisual(id, next, signal),
      (visual) => {
        accept(visual);
        void refreshLocal().catch(() => undefined);
      },
      next,
    );
  }

  return (
    <>
      <div className="study-controls" aria-busy={task.busy}>
        {task.busy ? (
          <>
            <span role="status">正在{mode === "ai" ? "请求 AI 配图" : "整理教材图像"}…</span>
            <button type="button" className="btn" onClick={task.cancel}>
              取消生成
            </button>
          </>
        ) : (
          <>
            <button
              ref={createButton}
              type="button"
              className="btn primary"
              disabled={task.disabled}
              onClick={() => generate("local")}
            >
              <ChartSpline size={15} />
              本地创建图像
            </button>
            {status?.configured && (
              <button type="button" className="btn" disabled={task.disabled} onClick={() => generate("ai")}>
                <Sparkles size={15} />
                AI 生成本卡配套图像
              </button>
            )}
          </>
        )}
      </div>
      {task.error && (
        <Recovery
          title="配图未完成"
          message={task.error + " 可以使用本地配图，或直接在黑板上绘制。"}
          retryLabel="重试配图"
          retry={() => generate(mode)}
          dismiss={task.cancel}
        />
      )}
    </>
  );
}

export function DeskGuide({
  id,
  board,
  accept,
  selectPane,
  study,
}: VisualProps & {
  board?: Board;
  selectPane: (pane: string) => void;
  study: string;
}) {
  const { go } = useStudyGuide();
  const path = useCurrentPath({ board });
  const practicing = study === "exercises";

  function open(step: Step) {
    if (step === "visual" && board) return selectPane(board);
    go(step, selectPane);
  }
  function showVisual(visual: CardVisual) {
    accept(visual);
    selectPane(visual.board);
  }

  return (
    <div className="study-compact">
      <StudySteps path={path} go={open} />
      <div className="study-guide-detail">
        {!board ? (
          <>
            <div>
              <strong>为当前卡片配图</strong>
              <p>能识别函数时绘制曲线，其他内容整理成要点图。</p>
            </div>
            <VisualCreation id={id} accept={showVisual} />
          </>
        ) : !path.exercise ? (
          <>
            <div>
              <strong>图像已就绪</strong>
              <p>
                {practicing
                  ? "选择出题方式，从一道题开始练习。"
                  : "对照图像读一遍卡片，再用一道题检验理解。"}
              </p>
            </div>
            <button type="button" className="btn primary" onClick={() => open("practice")}>
              {practicing ? "选择出题方式" : "去创建习题"}
              <ArrowRight size={15} />
            </button>
          </>
        ) : (
          <>
            <div>
              <strong className={path.complete ? "study-complete" : ""}>
                {path.complete ? "本轮已完成" : path.submitted ? "作答已保存，待核对" : "习题已就绪"}
              </strong>
              <p>
                {path.complete
                  ? "回看批改结果，订正答案或再练一道。"
                  : path.submitted
                    ? "暂时无法自动判分，请对照解答自行核对。"
                    : "写下答案后提交批改，草稿会保存在本机。"}
              </p>
            </div>
            <button type="button" className="btn primary" onClick={() => open("grade")}>
              <ClipboardCheck size={15} />
              {path.complete ? "查看批改" : path.submitted ? "核对答案" : "去作答"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
