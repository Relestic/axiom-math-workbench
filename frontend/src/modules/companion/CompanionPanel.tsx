import { localGraphReply } from "./localGraph";
import { describeError, journal } from "../diagnostics/journal";
import { personal } from "../../data/personal";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { useAppData } from "../../app/DataProvider";
import { Recovery } from "../../components/Recovery";
import { withDeadline } from "../../lib/operation";
import { MathText, SymbolBar, MathPreview } from "../../components/Math";
import { useAIConnection } from "../ai/connection";
import { companionErrorMessage, formatActionNotice, localReply, requestReply, type Message } from "./reply";
import { queryDeskWorkspace, queryWorkspace, type DeskPanes } from "./workspace";
import "./panel.css";

function BubbleText({text}: {text:string}) {
  // Only the supported Markdown constructs produce elements. All other text is escaped by React.
  return <>{text.split(/\n\s*\n/).map((para, i) =>
    <div className="companion-paragraph" key={i}>{para.split(/(\*\*[^*]+\*\*)/g).map((part,k) =>
      part.startsWith("**") && part.endsWith("**")
        ? <strong key={k}><MathText>{part.slice(2,-2)}</MathText></strong>
        : <MathText key={k}>{part.replace(/^#{1,4}\s+/gm,"").replace(/^\s*[-*]\s+/gm,"• ")}</MathText>
    )}</div>)}</>;
}

type Turn = Message & { scope: string; actionNotice?: string };
type FailedQuestion = {question:string; message:string; allowLocal:boolean};
const quickQuestions: Record<string, string[]> = {
  textbook: ["解释当前定义", "梳理条件"],
  proof: ["解释这一步", "这一步的依据"],
  exercises: ["给点提示", "检查作答思路"],
  review: ["梳理易错条件", "给个复习提示"],
  explore: ["解释当前图像", "怎样观察参数"],
  surface: ["解释当前曲面", "怎样观察曲面"],
  diagram: ["解释当前图解", "标出关键构造"],
  pdf: ["回顾当前定义", "梳理条件"],
};
function object(value: unknown): Record<string,unknown> {
  return value && typeof value === "object" ? value as Record<string,unknown> : {};
}
function string(value: unknown): string | undefined { return typeof value === "string" ? value : undefined; }

export function CompanionPanel({page, desk}: {
  page:string; desk?: DeskPanes;
}) {
  const {data, selectedConceptId} = useAppData();
  const {status} = useAIConnection();
  const unit = data.units.find(item => item.id === selectedConceptId) ?? data.units[0];
  const [turns,setTurns] = useState<Turn[]>([]);
  const [input,setInput] = useState("");
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState("");
  const [failure, setFailure] = useState<FailedQuestion | null>(null);
  const inFlight = useRef("");
  const [symbolsOpen,setSymbolsOpen] = useState(false);
  const request = useRef<AbortController | null>(null);
  const sequence = useRef(0);
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const editLegend = () => {
      setInput(current => current || "把第一条曲线改成红色虚线，图例放在右上角");
      requestAnimationFrame(() => field.current?.focus());
    };
    window.addEventListener("axiom:edit-legend", editLegend);
    return () => window.removeEventListener("axiom:edit-legend", editLegend);
  }, []);
  const transcript = useRef<HTMLDivElement>(null);
  const scope = (desk ? "desk" : page) + "/" + selectedConceptId;
  const previousScope = useRef(scope);
  const requestedScope = useRef<string | null>(null);

  function cancelQuestion(restore = false) {
    const question = inFlight.current;
    if (restore && question) setInput(value => value || question);
    inFlight.current = "";
    setFailure(null);
    sequence.current++;
    request.current?.abort();
    request.current = null;
    requestedScope.current = null;
    setBusy(false);
  }
  useLayoutEffect(() => {
    if (previousScope.current === scope) return;
    previousScope.current = scope;
    if (requestedScope.current === scope) {
      requestedScope.current = null;
      return;
    }
    cancelQuestion();
    setNotice("");
  }, [scope]);
  useLayoutEffect(() => () => {
    sequence.current++;
    request.current?.abort();
  }, []);

  useEffect(() => {
    const box = transcript.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [turns,busy,notice,failure]);

  useEffect(() => {
    const explain = (event: Event) => {
      const item = (event as CustomEvent<{content:string;reviewed:boolean;title:string}>).detail;
      if (!item || typeof item.content !== "string" || !item.content) return;
      cancelQuestion();
      setNotice("");
      setTurns(current => [...current.slice(-28),
        {role:"user", content:"讲讲这份作答：" + item.title, scope},
        {role:"assistant", content:item.content, local:!item.reviewed, scope}]);
    };
    window.addEventListener("axiom:explain-attempt", explain);
    return () => window.removeEventListener("axiom:explain-attempt", explain);
  }, [scope]);

  async function ask(raw:string, forceLocal = false) {
    const question = raw.trim();
    if (!question || request.current || !unit) return;
    const local = forceLocal || !status?.configured;
    const mode = local ? "local" : "ai";
    function recover(message:string, allowLocal = !local) {
      setFailure({question, message, allowLocal});
      setInput(value => value || question);
    }
    let workspace: ReturnType<typeof queryWorkspace>;
    try {
      workspace = desk ? queryDeskWorkspace(desk.study, desk.board, desk.collapsed) : queryWorkspace(page);
    } catch (cause) {
      journal.record("companion.reply", "error", { mode, ...describeError(cause) });
      recover(companionErrorMessage(cause), false);
      return;
    }
    if ((desk || ["textbook", "proof", "exercises", "explore", "surface", "diagram"].includes(page)) && !workspace.ready) {
      journal.record("companion.reply", "error", { mode, errorType: "WorkspaceChanged" });
      recover("正在加载当前学习内容，请稍后重试。", false);
      return;
    }
    const id = ++sequence.current;
    requestedScope.current = null;
    const controller = new AbortController();
    const signal = withDeadline(controller.signal, 120_000);
    inFlight.current = question;
    request.current = controller;
    setBusy(true);
    setFailure(null);
    setNotice("");
    setInput(value => value.trim() === question ? "" : value);
    setSymbolsOpen(false);
    // A retry should not send the unanswered question twice in model history.
    const history = turns.filter(turn => turn.scope === scope);
    if (history.at(-1)?.role === "user") history.pop();
    setTurns(items => {
      const last = items.at(-1);
      if (last?.scope === scope && last.role === "user" && last.content === question) return items;
      return [...items.slice(-29), {role:"user", content:question, scope}];
    });
    try {
      const details = workspace.context;
      const proof = object(details.proof), exercise = object(details.exercise);
      const graphQuestion = /图例|图像|图形|图解|曲线|曲面|参数|黑板|切线/.test(question)
        || (["explore","surface","diagram"].includes(page) && !/定义|条件|证明/.test(question));
      const expression = graphQuestion ? string(object(details.function_scene).active_expression)
        ?? string(object(details.surface_scene).expression) : undefined;
      const reply = local
        ? localGraphReply(question, details.function_scene) ?? localReply(question, unit, data.classics.find(c => c.id === unit.id), {
          step: graphQuestion ? undefined : string(object(proof.current_step).text), hint:string(exercise.hint),
          answer:string(exercise.draft_answer), expression,
          diagram:graphQuestion ? string(object(details.diagram_scene).caption) : undefined,
        })
        : await requestReply(question, {
          page, concept_id:unit.id, title:unit.title, definition:unit.definition, formula:unit.formula, ...details,
        }, history, signal);
      if (id !== sequence.current) return;
      signal.throwIfAborted();
      if (!workspace.isCurrent()) {
        journal.record("companion.reply", "cancelled", { mode, errorType: "WorkspaceChanged" });
        recover("学习内容已更新，未应用过期回复。可按当前步骤重新提问。");
        return;
      }
      let failedBatch: {count: number; reason: string} | undefined;
      if (reply.actions.length) {
        const applied = await workspace.dispatchActions(reply.actions, signal, () => {
          if (!desk) requestedScope.current = "desk/" + selectedConceptId;
        });
        if (id !== sequence.current) return;
        if (applied !== true) {
          failedBatch = applied || {count: reply.actions.length, reason: "目标页面已变化或尚未就绪。"};
        }
      }
      const actionNotice = formatActionNotice(reply.dropped, failedBatch);
      journal.record("companion.reply", "ok", { mode });
      if (reply.actions.length || actionNotice) {
        journal.record("visual.edit", actionNotice ? "error" : "ok", {
          mode, errorType: actionNotice ? "ActionRejected" : undefined,
        });
      }
      if (actionNotice) {
        const applied = reply.actions.length - (failedBatch?.count ?? 0);
        if (!applied) recover("黑板未更改。请检查指令，或换一种方式重试。");
        else setNotice("部分修改已生效。如需恢复，可以在对应黑板上撤销修改。");
      } else if (forceLocal && !reply.actions.length) {
        setNotice("本地模式只识别部分绘图指令，已提供讲义提示，黑板未更改。");
      }
      setTurns(items => [...items.slice(-29), {role:"assistant",content:reply.display_markdown,
        local, scope, actionNotice}]);
    } catch (cause) {
      if (id === sequence.current && !controller.signal.aborted) {
        journal.record("companion.reply", "error", { mode, ...describeError(signal.aborted ? signal.reason : cause) });
        recover(signal.aborted ? "等待讲解超时，原问题已保留。" : companionErrorMessage(cause));
      }
    } finally {
      if (id === sequence.current) { setBusy(false); request.current = null; inFlight.current = ""; }
    }
  }

  return <section className="companion-panel" aria-label="伴学对话">
    <header className="companion-stage-region">
      <div className="companion-stage" aria-label="小刻舞台" />
      <div className="companion-stage-tools">
        <span className="companion-status" role="status" data-state={busy ? "busy" : "idle"}>
          {busy ? "思考中" : "待命"}
        </span>
      </div>
      <div className="companion-topic"><strong>小刻</strong><span>{unit?.short ?? (personal ? "我的空间" : "数学分析")}</span></div>
    </header>
    <div className="companion-transcript" role="log" aria-label="伴学对话记录" aria-live="polite" ref={transcript}>
      {!turns.length && <p className="companion-intro">{status?.configured
        ? "可以问我当前的证明、图像或作答。" : "选一个问题，从当前知识点的本地讲义开始。"}</p>}
      {turns.map((m,i) => <article key={i} className={"companion-bubble " + m.role}>
        <small>{m.role === "user" ? "你" : m.local ? "小刻 · 本地讲义" : "小刻 · AI"}</small>
        <BubbleText text={m.content}/>
        {m.actionNotice && <p className="companion-notice" role="status">{m.actionNotice}</p>}
      </article>)}
      {busy && <p role="status" className="companion-intro">正在准备讲解…</p>}
      {notice && <p className="companion-intro" role="status">{notice}</p>}
      {failure && <Recovery title="本次提问未完成" message={failure.message}
        retryLabel="重试提问" retry={() => void ask(failure.question)}
        dismiss={() => setFailure(null)}>
        {failure.allowLocal && <button type="button" className="btn" onClick={() => void ask(failure.question,true)}>
          改用本地处理
        </button>}
      </Recovery>}
    </div>
    <div className="companion-compose"
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setSymbolsOpen(false); }}>
      <div className="companion-quick">{(quickQuestions[page] ?? quickQuestions.textbook).map(q =>
        <button className="btn" type="button" key={q} disabled={busy} onClick={() => void ask(q)}>{q}</button>)}</div>
      <form onSubmit={e => { e.preventDefault(); void ask(input); }}>
        <textarea ref={field} rows={2} maxLength={2000} value={input} aria-label="向小刻提问"
          placeholder="问问当前的步骤或公式…" onFocus={() => setSymbolsOpen(true)}
          onChange={e => {setInput(e.target.value); setFailure(null);}} />
        {symbolsOpen && <SymbolBar inputRef={field} value={input} onChange={setInput} />}
        <MathPreview value={input} />
        <div className="companion-send">
          <button className="btn companion-symbol-toggle" type="button" aria-label="数学符号" title="数学符号"
            aria-expanded={symbolsOpen} onClick={() => setSymbolsOpen(value => !value)}>∑</button>
          {busy ? <button type="button" className="btn" onClick={() => cancelQuestion(true)}>取消提问</button>
            : <button className="btn primary" type="submit" disabled={!input.trim()}><Send size={13}/>发送</button>}
        </div>
      </form>
    </div>
  </section>;
}
