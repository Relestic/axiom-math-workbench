import { z } from "zod";
import { actionSchema, type Reply } from "./reply";

const board = z.object({
  activeId: z.string(),
  curves: z.array(z.object({ id: z.string() })),
});
const colors: Record<string, string> = {
  红: "#dc2626",
  蓝: "#2563eb",
  绿: "#16a34a",
  紫: "#9333ea",
  橙: "#ea580c",
  黑: "#000000",
};
const strokes: Record<string, string> = {
  实线: "solid",
  虚线: "dash",
  点线: "dot",
  点划线: "dashdot",
};
const positions: Record<string, string> = {
  右上: "top-right",
  左上: "top-left",
  右下: "bottom-right",
  左下: "bottom-left",
  上方: "top",
  下方: "bottom",
};

// Offline mode accepts only complete commands and never applies a partial match.
export function localGraphReply(
  question: string,
  context: unknown,
): Reply | undefined {
  const scene = board.safeParse(context);
  if (!scene.success) return;
  const ids = scene.data.curves.map((c) => c.id);
  let id = scene.data.activeId;
  const actions: unknown[] = [];
  const parts = question
    .trim()
    .replace(/^请(?:帮我)?/, "")
    .replace(/。$/, "")
    .split(/[，,；;]/);
  if (parts.length > 6) return;
  for (const part of parts) {
    const text = part.trim();
    const move =
      /^图例(?:放在|移到|放到|放|在)(左上|左下|右上|右下|上方|下方)角?$/.exec(
        text,
      );
    const range =
      /^([xy])轴?范围(?:改为|设为|为)?\s*(-?\d+(?:\.\d+)?)\s*(?:到|至|~)\s*(-?\d+(?:\.\d+)?)$/i.exec(
        text,
      );
    const add =
      /^(?:添加|增加|新增)(?:一条)?(?:曲线|函数)?\s*([a-zA-Z0-9=+*/^(). \-]+)$/.exec(
        text,
      );
    if (move)
      actions.push({
        type: "set_legend",
        legendPosition: positions[move[1]],
        showLegend: true,
      });
    else if (/^(显示|隐藏)图例$/.test(text))
      actions.push({ type: "set_legend", showLegend: text.startsWith("显示") });
    else if (range) {
      const axis = range[1].toLowerCase();
      actions.push({
        type: "set_range",
        [axis + "Min"]: +range[2],
        [axis + "Max"]: +range[3],
      });
    } else if (add) {
      id = ["f1", "f2", "f3", "f4"].find((key) => !ids.includes(key)) ?? "";
      if (!id) return;
      ids.push(id);
      actions.push({ type: "add_curve", id, expression: add[1] });
    } else {
      const target =
        /^(把|显示|隐藏|删除)?第([一二三四1234])条(?:曲线|线|函数)/.exec(text);
      if (target) {
        const index = "一二三四1234".indexOf(target[2]) % 4;
        id = ids[index];
      }
      if (!id) return;
      const rest = text.slice(target?.[0].length ?? 0);
      const name =
        /^(?:的?图例(?:名称)?)?(?:改名为|命名为|改为|改成|叫)[“"]([^”"]{1,60})[”"]$/.exec(
          rest,
        );
      const style =
        /^(?:改为|改成|设为)(?:([红蓝绿紫橙黑])色?)?(实线|虚线|点线|点划线)?$/.exec(
          rest,
        );
      const formula = /^(?:改为|改成|设为)\s*([a-zA-Z0-9=+*/^(). \-]+)$/.exec(
        rest,
      );
      if (target?.[1] === "删除" && !rest) {
        actions.push({ type: "remove_curve", id });
        ids.splice(ids.indexOf(id), 1);
        id = "";
      } else if (
        target &&
        ["显示", "隐藏"].includes(target[1]) &&
        /^((的)?图例项?)?$/.test(rest)
      ) {
        actions.push({
          type: "set_curve_style",
          id,
          [rest ? "showInLegend" : "visible"]: target[1] === "显示",
        });
      } else if (target?.[1] && target[1] !== "把") return;
      else if (name)
        actions.push({ type: "set_curve_style", id, legendName: name[1] });
      else if (style && (style[1] || style[2]))
        actions.push({
          type: "set_curve_style",
          id,
          ...(style[1] && { color: colors[style[1]] }),
          ...(style[2] && { dash: strokes[style[2]] }),
        });
      else if (formula && target)
        actions.push({ type: "set_curve", id, expression: formula[1] });
      else return;
    }
  }
  const checked = z.array(actionSchema).safeParse(actions);
  if (checked.success)
    return {
      display_markdown:
        "本地识别到 " +
        actions.length +
        " 项图表操作。应用后可在图表上方撤销。",
      actions: checked.data,
      dropped: [],
    };
}
