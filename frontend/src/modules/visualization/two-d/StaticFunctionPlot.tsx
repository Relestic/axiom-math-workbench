import { useId } from "react";
import type { Scene } from "../../../lib/plotScene";
import type { sampleCurve } from "../../../lib/functionEngine";

type Samples = ReturnType<typeof sampleCurve>;
type Bounds = Pick<Scene, "xMin" | "xMax" | "yMin" | "yMax">;
const width = 480;
const height = 252;
const palette = ["var(--plot-purple)", "var(--plot-teal)", "var(--plot-rose)", "var(--plot-amber)"];
const dash = { solid: "", dash: "7 4", dot: "2 3", dashdot: "7 4 2 4" };

function coordinates(bounds: Bounds) {
  const { xMin, xMax, yMin, yMax } = bounds;
  const x = (value: number) => ((value - xMin) * width) / (xMax - xMin);
  const y = (value: number) => ((yMax - value) * height) / (yMax - yMin);
  return { x, y };
}

// Reuse the exact same sampled points (and discontinuity gaps) as Plotly.
// This fallback needs no downloaded rendering engine.
function linePath(samples: Samples, bounds: Bounds) {
  const scale = coordinates(bounds);
  let move = true;
  let path = "";
  for (let i = 0; i < samples.x.length; i++) {
    const x = samples.x[i],
      y = samples.y[i];
    if (x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y)) {
      move = true;
      continue;
    }
    path += (move ? "M" : "L") + scale.x(x).toFixed(2) + " " + scale.y(y).toFixed(2);
    move = false;
  }
  return path;
}

export function StaticFunctionPlot({ scene, samples }: { scene: Scene; samples: Samples[] }) {
  const clip = useId();
  const scale = coordinates(scene);
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const label = (n: number) => Number(n.toPrecision(4));
  return (
    <svg role="img" aria-label="函数静态预览" viewBox="-54 -20 568 314" width="100%">
      <defs>
        <clipPath id={clip}>
          <rect width={width} height={height} />
        </clipPath>
      </defs>
      <rect width={width} height={height} fill="var(--plot-bg)" />
      {ticks.map((t) => (
        <g key={t} fontSize={13} fill="var(--text-secondary)">
          <line x1={t * width} x2={t * width} y1={0} y2={height} stroke="var(--plot-grid)" />
          <line y1={t * height} y2={t * height} x1={0} x2={width} stroke="var(--plot-grid)" />
          <text textAnchor="middle" x={t * width} y={height + 22}>
            {label(scene.xMin + t * (scene.xMax - scene.xMin))}
          </text>
          <text textAnchor="end" x={-8} y={t * height + 4}>
            {label(scene.yMax - t * (scene.yMax - scene.yMin))}
          </text>
        </g>
      ))}
      <g clipPath={`url(#${clip})`}>
        <line x1={0} x2={width} y1={scale.y(0)} y2={scale.y(0)} stroke="var(--plot-axis)" />
        <line y1={0} y2={height} x1={scale.x(0)} x2={scale.x(0)} stroke="var(--plot-axis)" />
        {scene.curves.map(
          (curve, index) =>
            curve.visible && (
              <path
                key={curve.id}
                d={linePath(samples[index], scene)}
                fill="none"
                stroke={curve.color ?? palette[index]}
                strokeDasharray={dash[curve.dash ?? "solid"]}
                strokeWidth={curve.id === scene.activeId ? 3 : 2}
              >
                <title>
                  {curve.label} = {curve.expression}
                </title>
              </path>
            ),
        )}
      </g>
    </svg>
  );
}
