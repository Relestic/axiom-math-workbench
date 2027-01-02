import { useEffect, useState } from "react";
import { Recovery } from "../../../components/Recovery";
import { withDeadline } from "../../../lib/operation";
import { useOperation } from "../../../lib/useOperation";
import { Undo2 } from "lucide-react";
import { useWorkspaceEndpoint } from "../../../app/useWorkspaceEndpoint";
import { apiFetch } from "../../../lib/api";
import { useAIConnection } from "../../ai/connection";
import { configureAIMessage } from "../../ai/models";
import { useCardBoard } from "../cardBoardContext";
import { applyDiagramActions } from "./actions";
import { DiagramFigure } from "./DiagramFigure";
import { diagramPresets, dirichlet } from "./presets";
import { diagramSceneSchema, type DiagramScene } from "./schema";
import "./diagram.css";

const storageKey = "axiom-diagram-scene";
export default function DiagramWorkspace() {
  const card = useCardBoard();
  const { status } = useAIConnection();
  const [scene, setScene] = useState<DiagramScene>(() => {
    if (card) return diagramSceneSchema.parse(card.scenes.diagramScene ?? dirichlet);
    try { return diagramSceneSchema.parse(JSON.parse(localStorage.getItem(storageKey) ?? "null")); }
    catch { return dirichlet; }
  });
  const [history, setHistory] = useState<DiagramScene[]>([]);
  const [message, setMessage] = useState("");
  const [storageError, setStorageError] = useState("");
  const request = useOperation("visual.edit");
  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(scene)); setStorageError(""); }
    catch { setStorageError("浏览器无法保存图解。当前会话仍可使用。"); }
  }, [scene]);

  function display(next: DiagramScene) {
    request.cancel();
    setScene(next);
    card?.remember({board:"diagram", diagramScene:next});
  }
  function commit(value: unknown) {
    const next = diagramSceneSchema.parse(value);
    if (JSON.stringify(next) === JSON.stringify(scene)) return;
    setHistory(previous => [...previous.slice(-14), scene]);
    display(next);
  }
  function undo() {
    const previous = history.at(-1);
    if (!previous) return;
    setHistory(items => items.slice(0,-1));
    display(previous);
  }
  useWorkspaceEndpoint("diagram", JSON.stringify(scene), {
    query: () => ({ diagram_scene: JSON.stringify(scene).length < 14000 ? scene : {
      title:scene.title, caption:scene.caption, viewBox:scene.viewBox,
      nodes:scene.nodes.map(({id, kind, tone}) => ({id, kind, tone})),
    } }),
    command: actions => applyDiagramActions(scene, actions, commit),
  });
  function generate() {
    if (!message.trim() || !status?.configured) return;
    void request.run(async signal => {
      const result = await apiFetch<{scene: unknown}>("/api/v1/ai/local-diagram", {
        method:"POST", body:JSON.stringify({message:message.trim()}), signal:withDeadline(signal, 180_000),
      }, {auth:false});
      const parsed = diagramSceneSchema.safeParse(result?.scene);
      if (!parsed.success) throw new Error("返回的图解不完整或无法显示。");
      return parsed.data;
    }, next => {
      commit(next);
      setMessage("");
    });
  }
  return <section className="diagram-workspace">
    <div className="diagram-toolbar"><span className="badge">概念教学示意图 · 非精确数值函数采样</span>
      <button type="button" className="btn" onClick={undo} disabled={!history.length}><Undo2 size={14}/>撤销修改</button>
    </div>
    <DiagramFigure scene={scene}/>
    <div className="diagram-presets" role="group" aria-label="经典图解预设">
      {diagramPresets.map(preset => <button type="button" key={preset.title} className="btn"
        onClick={() => commit(preset)}>{preset.title}</button>)}
    </div>
    <form className="diagram-prompt" onSubmit={e => { e.preventDefault(); void generate(); }}>
      <label htmlFor="diagram-message">用一句话描述图解</label>
      <input id="diagram-message" value={message} readOnly={request.busy}
        onChange={e => {setMessage(e.target.value); request.setError("");}} maxLength={2000}
        placeholder="例如：画出割线与它平行的切线" required/>
      {request.busy ? <button type="button" className="btn" onClick={request.cancel}>取消生成</button>
        : <button className="btn primary" disabled={!message.trim() || !status?.configured}>生成图解</button>}
      {request.busy && <small role="status">正在创建图解，取消后将保留原图。</small>}
      {status && !status.configured && <small className="muted">{configureAIMessage}</small>}
    </form>
    {request.error && <Recovery title="图解生成失败，已保留原图" message={request.error + " 也可以选用上方的本地图解预设。"}
      retryLabel="重试图解" retry={generate} dismiss={request.cancel}/>}
    {storageError && <small role="alert">{storageError}</small>}
  </section>;
}
