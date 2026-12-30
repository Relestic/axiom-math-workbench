import { useState } from "react";
import { ListFilter, MessageCircle } from "lucide-react";
import {
  legendPosition,
  lineDash,
  type Scene,
  type Curve,
} from "../../../lib/plotScene";
import type { FunctionWorkspaceState } from "../hooks/useFunctionWorkspace";
import { usePlotTheme } from "../../../styles/usePlotTheme";

const positions = {
  bottom: "图外下方",
  top: "图外上方",
  "top-left": "图内左上",
  "top-right": "图内右上",
  "bottom-left": "图内左下",
  "bottom-right": "图内右下",
};
const strokes = { solid: "实线", dash: "虚线", dot: "点线", dashdot: "点划线" };

export function LegendEditor({ state }: { state: FunctionWorkspaceState }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="fw-legend-editor">
      <button
        type="button"
        className="btn"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <ListFilter size={14} />
        编辑图例
      </button>
      {open && (
        <LegendForm
          key={JSON.stringify(state.scene)}
          state={state}
          close={() => setOpen(false)}
        />
      )}
    </div>
  );
}

function LegendForm({
  state,
  close,
}: {
  state: FunctionWorkspaceState;
  close: () => void;
}) {
  const [value, setValue] = useState<Scene>(state.scene);
  usePlotTheme();
  const style = getComputedStyle(document.documentElement);
  const update = (index: number, patch: Partial<Curve>) =>
    setValue((current) => ({
      ...current,
      curves: current.curves.map((c, i) =>
        i === index ? { ...c, ...patch } : c,
      ),
    }));
  const changed = JSON.stringify(value) !== JSON.stringify(state.scene);
  return (
    <form
      className="fw-legend-panel"
      onSubmit={(event) => {
        event.preventDefault();
        if (changed && !state.dirty && state.commit(value, "图例已更新"))
          close();
      }}
    >
      <div className="fw-legend-bar">
        <label>
          <input
            type="checkbox"
            checked={value.showLegend ?? true}
            onChange={(e) =>
              setValue({ ...value, showLegend: e.target.checked })
            }
          />
          显示图例
        </label>
        <label>
          位置
          <select
            aria-label="图例位置"
            value={value.legendPosition ?? "bottom"}
            onChange={(e) =>
              setValue({
                ...value,
                legendPosition: legendPosition.parse(e.target.value),
              })
            }
          >
            {legendPosition.options.map((key) => (
              <option key={key} value={key}>
                {positions[key]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {value.curves.map((curve, i) => {
        const name = "第" + (i + 1) + "条曲线";
        const fallback = style
          .getPropertyValue("--plot-" + ["purple", "teal", "rose", "amber"][i])
          .trim();
        return (
          <div className="fw-legend-row" key={curve.id}>
            <label className="fw-legend-name">
              <span>
                {i + 1} · {curve.label} = {curve.expression}
              </span>
              <input
                aria-label={name + "图例名称"}
                type="text"
                placeholder="留空显示原公式"
                maxLength={60}
                pattern="[^<>]*"
                value={curve.legendName ?? ""}
                onChange={(e) => update(i, { legendName: e.target.value })}
              />
            </label>
            <div className="fw-legend-bar">
              <input
                type="color"
                aria-label={name + "颜色"}
                value={curve.color ?? fallback}
                onChange={(e) => update(i, { color: e.target.value })}
              />
              <select
                aria-label={name + "线型"}
                value={curve.dash ?? "solid"}
                onChange={(e) =>
                  update(i, { dash: lineDash.parse(e.target.value) })
                }
              >
                {lineDash.options.map((key) => (
                  <option key={key} value={key}>
                    {strokes[key]}
                  </option>
                ))}
              </select>
              <label>
                <input
                  type="checkbox"
                  aria-label={name + "显示图例项"}
                  checked={curve.showInLegend ?? true}
                  onChange={(e) =>
                    update(i, { showInLegend: e.target.checked })
                  }
                />
                图例项
              </label>
              <label>
                <input
                  type="checkbox"
                  aria-label={name + "显示曲线"}
                  checked={curve.visible}
                  onChange={(e) => update(i, { visible: e.target.checked })}
                />
                曲线
              </label>
              <button
                type="button"
                className="btn"
                aria-label={"重置" + name}
                onClick={() =>
                  update(i, {
                    legendName: "",
                    color: undefined,
                    dash: "solid",
                    visible: true,
                    showInLegend: true,
                  })
                }
              >
                重置
              </button>
            </div>
          </div>
        );
      })}
      <div className="fw-legend-bar">
        <button
          type="button"
          className="btn"
          disabled={state.dirty || changed}
          onClick={() => {
            window.dispatchEvent(new CustomEvent("axiom:edit-legend"));
          }}
        >
          <MessageCircle size={14} />
          让小刻修改
        </button>
        <button type="button" className="btn" onClick={close}>
          取消
        </button>
        <button className="btn primary" disabled={!changed || state.dirty}>
          应用图例
        </button>
      </div>
      <small>
        {state.dirty
          ? "请先应用左侧正在编辑的公式或范围。"
          : changed
            ? "应用或取消当前修改后，可请小刻继续编辑。"
            : "试着说“把第一条曲线改成红色虚线，图例放在右上角”。"}
      </small>
    </form>
  );
}
