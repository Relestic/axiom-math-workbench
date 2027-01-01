import type { ReactNode } from "react";
import { Check, Clock, FileText, Send } from "lucide-react";
import { useAppData } from "../../app/DataProvider";
import { useWorkspaceEndpoint } from "../../app/useWorkspaceEndpoint";
import { MathPreview, MathText, SymbolBar } from "../../components/Math";
import { Recovery } from "../../components/Recovery";
import type { Exercise } from "../../domain/types";
import { useStudyTarget } from "../../modules/guidance/StudyGuide";
import { AttemptInsights } from "../../modules/practice/AttemptInsights";
import { CardExerciseActions } from "../../modules/practice/CardExerciseActions";
import { ExerciseHelp } from "../../modules/practice/ExerciseHelp";
import { ExercisePicker, ExerciseSwitch, groupExercises } from "../../modules/practice/ExerciseNavigation";
import { ExerciseSidebar } from "../../modules/practice/ExerciseSidebar";
import { GradingResult } from "../../modules/practice/GradingResult";
import { useAnswerSubmission } from "../../modules/practice/hooks/useAnswerSubmission";
import { assessment } from "../../modules/practice/submission";
import {
  exerciseSelectionValue,
  isGeneratedExercise,
  useExerciseSelection,
} from "../../modules/practice/selection";
import { Heading, useUnit, type Props } from "./shared";
import "../grading.css";

export function Exercises(props: Props) {
  const { data } = useAppData();
  const { unit } = useUnit();
  const selection = useExerciseSelection(unit.id);
  const choices = data.exercises.filter((item) => item.topicId === unit.id);
  const exercise = choices.find((item) => exerciseSelectionValue(item) === selection) ?? choices[0];
  const generateButton = data.source === "offline" && (
    <CardExerciseActions key={unit.id} unit={unit} more={!!exercise} />
  );
  if (!exercise) {
    return (
      <section className="card exercise-empty">
        <h2>
          <MathText>{unit.title}</MathText>
        </h2>
        <p>当前知识点还没有练习题。</p>
        {unit.textbookSource && (
          <p className="muted">本地出题会优先使用卡片里的函数生成求值题，其他内容生成原文填空题。</p>
        )}
        {generateButton}
        <button className="text-button" onClick={() => props.onNavigate("textbook")}>
          阅读这张知识卡片
        </button>
      </section>
    );
  }
  return (
    <ExerciseWorkspace
      {...props}
      key={exercise.id}
      exercise={exercise}
      choices={choices}
      generateButton={generateButton}
    />
  );
}

type WorkspaceProps = Props & { exercise: Exercise; choices: Exercise[]; generateButton: ReactNode };

function ExerciseWorkspace({
  onNavigate,
  onSaveNote,
  notify,
  exercise,
  choices,
  generateButton,
}: WorkspaceProps) {
  const app = useAppData();
  const { unit } = useUnit();
  const coefficient = exercise.coefficient;
  const generated = isGeneratedExercise(exercise);
  const groups = groupExercises(choices);
  const calculation = exercise.type === "calculation" || exercise.type === "computation";
  const recall = exercise.type === "recall";
  const local = exercise.provenance?.model === "local";
  const tools = exercise.allowedRefs?.length ? exercise.allowedRefs : unit.tools;
  const submission = useAnswerSubmission(exercise.id, notify);
  const { answer, updateAnswer, saving, lastAttempt } = submission;
  const saved = !!lastAttempt;
  const answerInput = useStudyTarget<HTMLTextAreaElement>(saved ? undefined : "grade");
  const pending = lastAttempt && assessment(lastAttempt) === "pending";
  useWorkspaceEndpoint(
    "exercises",
    JSON.stringify([unit.id, exercise.id, exercise.title, exercise.type, exercise.hint, answer]),
    {
      query: () => ({
        exercise: {
          id: exercise.id,
          unit_id: unit.id,
          title: exercise.title,
          type: exercise.type,
          draft_answer: answer.slice(0, 6000),
          hint: exercise.hint,
        },
      }),
    },
  );
  return (
    <div className={"learning-page exercises-page" + (unit.textbookSource ? " guided-exercise" : "")}>
      {!unit.textbookSource && (
        <>
          <Heading
            step="第 3 步 / 共 3 步"
            title="练习题库 · 从理解到独立证明"
            description="围绕当前知识点练习。每道题都有提示、思路和完整解答。"
          >
            <button className="btn" onClick={() => onNavigate("review")}>
              <Clock size={15} />
              作答记录
            </button>
          </Heading>
          <div className="exercise-settings card">
            <div className="exercise-mode">
              <span className="badge purple">
                {recall ? "原文填空" : calculation ? "计算练习" : "基础证明与条件辨析"}
              </span>
              <small>
                {app.data.source === "server"
                  ? "已审核模板 · 作答写入学习记录"
                  : local
                    ? "本地出题 · 本机批改"
                    : "本地题库 · 可独立作答"}
              </small>
            </div>
            <ExerciseSwitch exercise={exercise} groups={groups} notify={notify} />
          </div>
        </>
      )}
      <div className="exercise-layout">
        <section className="card exercise-main">
          <div className="section-title">
            <span className="badge purple">
              {exercise.source === "textbook-exercise"
                ? "本卡配套练习"
                : exercise.source === "ai-variant"
                  ? "错因变式"
                  : `练习 ${coefficient - 1} / 4`}
            </span>
            {local && <span className="badge green">{recall ? "原文填空" : "函数求值"} · 本机批改</span>}
            <h3>{unit.title}</h3>
            {!generated && <span className="badge">模板 {exercise.id}</span>}
          </div>
          <div className="button-row exercise-picker">
            <ExercisePicker exercise={exercise} groups={groups} />
            {generateButton}
          </div>
          {exercise.provenance?.target_error && (
            <p className="info-strip">
              本题针对你在上题中的「{exercise.provenance.target_error}」薄弱点生成。
            </p>
          )}
          <h2 className="exercise-question">
            <MathText>{exercise.title}</MathText>
          </h2>
          {!!tools.length && (
            <div className="allowed-tools">
              <span>可使用</span>
              {tools.map((tool) => (
                <span className="badge green" key={tool}>
                  {tool}
                </span>
              ))}
            </div>
          )}
          <label className="answer-label" htmlFor="exercise-answer">
            <FileText size={15} />
            {recall ? "我的填空答案" : calculation ? "我的解答与最终答案" : "我的证明与思路"}
            <span>
              {app.data.source === "server" ? "提交后自动批改并写入学习记录" : "本地保存草稿与作答记录"}
            </span>
          </label>
          <textarea
            ref={answerInput}
            id="exercise-answer"
            value={answer}
            readOnly={saving}
            onChange={(event) => updateAnswer(event.target.value)}
            placeholder={
              recall
                ? "只填写空缺部分，不需要抄写整段原文。"
                : calculation
                  ? "可写下计算步骤，最后一行单独写最终答案。"
                  : "从定义和条件出发，写下你的证明……\n例如：任给 ε > 0，我们选择……"
            }
            rows={recall ? 3 : local ? 4 : 9}
          />
          {!recall && (
            <>
              <SymbolBar inputRef={answerInput} value={answer} onChange={updateAnswer} />
              <MathPreview value={answer} />
            </>
          )}
          <div className="answer-footer">
            <span className="muted">
              {answer.length} 字 ·{" "}
              {saved ? "已提交保存" : submission.persisted ? "草稿自动保存" : "仅保存在本次会话，请勿刷新"}
            </span>
            <button
              type="button"
              className="btn primary"
              disabled={saved || saving || !answer.trim()}
              onClick={submission.submit}
            >
              <Send size={15} />
              {saved ? (pending ? "已保存，待核对" : "已完成") : saving ? "正在批改…" : "提交批改"}
            </button>
            {saving && (
              <button type="button" className="btn" onClick={submission.cancel}>
                停止等待
              </button>
            )}
          </div>
          {submission.error && (
            <Recovery
              title="批改未完成"
              message={submission.error + " 你的答案已保留。"}
              retryLabel="重试批改"
              retry={submission.submit}
              dismiss={submission.cancel}
            />
          )}
          <div className="grading-guide">
            <Check size={13} />
            {recall
              ? "本机核对原文，忽略空白。请只填写缺失的文字或符号。"
              : calculation
                ? "请在最后一行写出最终答案，提交后对照参考解答核对计算步骤。"
                : "证明题按关键步骤给结构分，还需要核对推理是否严谨。"}
          </div>
          {lastAttempt && <GradingResult attempt={lastAttempt} solution={exercise.solution} />}
          <ExerciseHelp
            exercise={exercise}
            answer={answer}
            record={submission.recordAssistance}
            saveNote={(text) => {
              onSaveNote(text, unit.id);
              notify("练习已保存到我的笔记");
            }}
          />
          {lastAttempt && app.data.source === "offline" && (
            <AttemptInsights key={lastAttempt.id} attempt={lastAttempt} navigate={onNavigate} />
          )}
        </section>
        <ExerciseSidebar
          exercise={exercise}
          unit={unit}
          onNavigate={onNavigate}
          checkTitle={recall ? "填空自查" : calculation ? "计算自查" : "证明自查"}
        />
      </div>
    </div>
  );
}
