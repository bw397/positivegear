import type { YearResult } from "./calc.ts";
import { compact, signed } from "./format.ts";

const NS = "http://www.w3.org/2000/svg";
const HEIGHT = 320;
const M = { top: 24, right: 16, bottom: 40, left: 58 };

function svg(tag: string, attrs: Record<string, string | number>, text?: string) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (text !== undefined) el.textContent = text;
  return el;
}

/** Round tick values covering [min, max] and always including zero. */
export function ticks(min: number, max: number, count = 5): number[] {
  const lo = Math.min(0, min);
  const hi = Math.max(0, max);
  const raw = (hi - lo || 1) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let k = Math.floor(lo / step); k <= Math.ceil(hi / step); k++) out.push(k * step);
  return out;
}

let selected: number | null = null;

export function drawChart(host: HTMLElement, years: YearResult[], gearedYear: number | null, label: string) {
  const width = Math.max(280, host.clientWidth);
  const values = years.flatMap((y) => [y.net, y.cashFlow]);
  const yTicks = ticks(Math.min(...values), Math.max(...values));
  const lo = yTicks[0]!;
  const hi = yTicks.at(-1)!;
  const last = years.length;
  const x = (year: number) => M.left + ((year - 1) / Math.max(1, last - 1)) * (width - M.left - M.right);
  const y = (v: number) => M.top + ((hi - v) / (hi - lo)) * (HEIGHT - M.top - M.bottom);

  const root = svg("svg", { width, height: HEIGHT, viewBox: `0 0 ${width} ${HEIGHT}`, role: "img", tabindex: 0, "aria-label": label });

  for (const t of yTicks) {
    root.append(svg("line", { x1: M.left, x2: width - M.right, y1: y(t), y2: y(t), class: t === 0 ? "zero" : "grid" }));
    root.append(svg("text", { x: M.left - 8, y: y(t) + 4, "text-anchor": "end", class: "tick" }, compact(t)));
  }
  const every = last <= 10 ? 1 : 5;
  for (const { year } of years) {
    if (year === 1 || year % every === 0)
      root.append(svg("text", { x: x(year), y: HEIGHT - M.bottom + 18, "text-anchor": "middle", class: "tick" }, String(year)));
  }
  root.append(svg("text", { x: (M.left + width - M.right) / 2, y: HEIGHT - 4, "text-anchor": "middle", class: "tick" }, "Year of ownership"));

  const path = (key: "net" | "cashFlow") => years.map((p, i) => `${i ? "L" : "M"}${x(p.year).toFixed(1)},${y(p[key]).toFixed(1)}`).join("");
  root.append(svg("path", { d: path("cashFlow"), class: "line s2" }), svg("path", { d: path("net"), class: "line s1" }));

  if (gearedYear !== null) {
    const p = years[gearedYear - 1]!;
    const px = x(gearedYear);
    // Label sits above-left of the rising line, unless that would run off the plot.
    const nearLeft = px < M.left + 190;
    root.append(
      svg("circle", { cx: px, cy: y(p.net), r: 6, class: "dot s1" }),
      svg("text", { x: nearLeft ? M.left + 4 : px - 4, y: nearLeft ? M.top - 8 : y(p.net) - 14, "text-anchor": nearLeft ? "start" : "end", class: "callout" }, `Positively geared from year ${gearedYear}`),
    );
  }

  const hover = svg("g", { visibility: "hidden" });
  const rule = svg("line", { y1: M.top, y2: HEIGHT - M.bottom, class: "crosshair" });
  const d1 = svg("circle", { r: 4, class: "dot s1" });
  const d2 = svg("circle", { r: 4, class: "dot s2" });
  hover.append(rule, d2, d1);
  root.append(hover);

  const tip = document.createElement("div");
  tip.className = "tip";
  tip.hidden = true;

  const show = (year: number | null) => {
    selected = year;
    tip.hidden = year === null;
    hover.setAttribute("visibility", year === null ? "hidden" : "visible");
    if (year === null) return;
    const p = years[year - 1]!;
    const px = x(year);
    rule.setAttribute("x1", String(px));
    rule.setAttribute("x2", String(px));
    for (const [dot, v] of [[d1, p.net], [d2, p.cashFlow]] as const) {
      dot.setAttribute("cx", String(px));
      dot.setAttribute("cy", String(y(v)));
    }
    const row = (cls: string, value: number, name: string) => {
      const div = document.createElement("div");
      const key = document.createElement("i");
      key.className = `key ${cls}`;
      const strong = document.createElement("strong");
      strong.textContent = signed(value);
      div.append(key, strong, ` ${name}`);
      return div;
    };
    const head = document.createElement("div");
    head.textContent = `Year ${year}`;
    tip.replaceChildren(head, row("s1", p.net, "gearing result"), row("s2", p.cashFlow, "cash flow"));
    const w = tip.offsetWidth;
    tip.style.left = `${px + 12 + w > width ? Math.max(0, px - 12 - w) : px + 12}px`;
  };

  root.addEventListener("pointermove", (e) => {
    const px = (e as PointerEvent).clientX - root.getBoundingClientRect().left;
    const t = (px - M.left) / (width - M.left - M.right);
    show(Math.min(last, Math.max(1, Math.round(t * (last - 1)) + 1)));
  });
  root.addEventListener("pointerleave", () => show(null));
  root.addEventListener("focus", () => { if (selected === null) show(gearedYear ?? 1); });
  root.addEventListener("blur", () => show(null));
  root.addEventListener("keydown", (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[(e as KeyboardEvent).key];
    if (!step) return;
    e.preventDefault();
    show(Math.min(last, Math.max(1, (selected ?? 1) + step)));
  });

  selected = null;
  host.replaceChildren(root, tip);
}
