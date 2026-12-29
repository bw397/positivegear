import { breakEvenRent, crossover, loanAmount, project, type Cost, type Crossover, type Frequency, type Inputs, type Repayment } from "./calc.ts";
import { drawChart } from "./chart.ts";
import { dollars, number, signed } from "./format.ts";
import rates from "./rates.json";

const STORE = "positivegear";
type State = Inputs & { preset: string };

const first = rates.presets[0]!;
const example = (): State => ({
  price: 650_000, deposit: 130_000, weeklyRent: 650, vacancyWeeks: 2, managementPct: 7,
  costs: [
    { name: "Council rates", amount: 450, frequency: "quarter" },
    { name: "Water and utilities", amount: 250, frequency: "quarter" },
    { name: "Insurance", amount: 900, frequency: "year" },
    { name: "Body corporate", amount: 900, frequency: "quarter" },
    { name: "Repairs and maintenance", amount: 1500, frequency: "year" },
    { name: "Land tax", amount: 0, frequency: "year" },
  ],
  preset: first.id, rate: first.rate, repayment: first.repayment as Repayment,
  termYears: 30, ioYears: 5, rentGrowth: 3, costGrowth: 3, taxRate: 0, propertyKind: "established",
});

function load(): State {
  const state = example();
  try {
    Object.assign(state, JSON.parse(localStorage.getItem(STORE) ?? "{}"));
    if (!Array.isArray(state.costs)) state.costs = example().costs;
  } catch { /* storage blocked or corrupt: use the example */ }
  // A saved preset follows the published rate, so returning visitors see current figures.
  const preset = rates.presets.find((p) => p.id === state.preset);
  if (preset) state.rate = preset.rate;
  else state.preset = "custom";
  return state;
}

let state = load();

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const form = $<HTMLFormElement>("form");
const control = (name: string) => form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
}

const parseMoney = (s: string) => Math.max(0, Number(s.replace(/[^\d.]/g, "")) || 0);
const showMoney = (n: number) => n.toLocaleString("en-AU", { maximumFractionDigits: 2 });

function readNumber(input: HTMLInputElement): number {
  const n = Number(input.value) || 0;
  const v = Math.min(Number(input.max), Math.max(Number(input.min), n));
  return input.step === "1" ? Math.round(v) : v;
}

const FIELDS = ["price", "deposit", "weeklyRent", "rate", "repayment", "termYears", "ioYears", "vacancyWeeks", "managementPct", "rentGrowth", "costGrowth", "taxRate", "propertyKind", "preset"] as const;

function fillForm() {
  for (const name of FIELDS) {
    const c = control(name);
    const v = state[name];
    c.value = "money" in c.dataset ? showMoney(v as number) : String(v);
  }
  drawCosts();
}

function drawCosts() {
  $("costs").replaceChildren(...state.costs.map((cost, index) => {
    const what = () => cost.name || "this cost";
    const name = el("input", { value: cost.name, placeholder: "Cost name", ariaLabel: "Cost name", className: "cost-name" });
    const amount = el("input", { value: showMoney(cost.amount), inputMode: "decimal", ariaLabel: `Amount for ${what()}` });
    const frequency = el("select", { ariaLabel: `How often you pay ${what()}` },
      ...(["week", "month", "quarter", "year"] as Frequency[]).map((f) => el("option", { value: f }, `a ${f}`)));
    frequency.value = cost.frequency;
    const remove = el("button", { type: "button", className: "remove", ariaLabel: `Remove ${what()}` }, "×");
    name.oninput = () => { cost.name = name.value; update(); };
    amount.oninput = () => { cost.amount = parseMoney(amount.value); update(); };
    amount.onchange = () => { amount.value = showMoney(cost.amount); };
    frequency.onchange = () => { cost.frequency = frequency.value as Frequency; update(); };
    remove.onclick = () => { state.costs.splice(index, 1); drawCosts(); update(); $("add-cost").focus(); };
    return el("div", { className: "cost" }, name, el("span", { className: "input" }, el("i", {}, "$"), amount), frequency, remove);
  }));
}

function table(target: HTMLElement, head: string[], rows: { cells: string[]; total?: boolean }[]) {
  target.replaceChildren(
    el("thead", {}, el("tr", {}, ...head.map((h) => el("th", { scope: "col" }, h)))),
    el("tbody", {}, ...rows.map((r) => el("tr", { className: r.total ? "total" : "" },
      ...r.cells.map((c, i) => (i ? el("td", {}, c) : el("th", { scope: "row" }, c)))))),
  );
}

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

function crossoverText(c: Crossover): string {
  if (c.kind === "from") return c.year === 1 ? "From year 1" : `Year ${c.year}`;
  if (c.kind === "temporary") return c.first === c.last ? `Year ${c.first} only` : `Years ${c.first} to ${c.last} only`;
  return "Not during the loan";
}

function gearingSentence(net: Crossover, cash: Crossover, term: number): string {
  const geared =
    net.kind === "from" ? (net.year === 1 ? "Rent covers all running costs and interest from the first year." : `Rent covers all running costs and interest from year ${net.year}.`)
    : net.kind === "temporary" ? "Rent covers running costs and interest for a while, but not to the end of the loan."
    : `Rent does not cover running costs and interest at any point in the ${plural(term, "year")} of the loan.`;
  const pocket =
    cash.kind === "from" ? (cash.year === 1 ? " It also covers the principal from the start." : ` Once principal is counted too, it pays for itself from year ${cash.year}.`)
    : cash.kind === "temporary" ? " With principal counted, it only pays for itself for part of the loan."
    : " With principal counted, it does not pay for itself during the loan.";
  return geared + pocket;
}

function render() {
  const loan = loanAmount(state);
  const lvr = state.price > 0 ? (loan / state.price) * 100 : 0;
  $("loan-hint").textContent = `You would borrow ${dollars(loan)}, which is ${lvr.toFixed(0)}% of the price.` +
    (lvr > 80 ? " Above 80%, lenders usually charge mortgage insurance, which is not included here." : "");
  $("io-field").hidden = state.repayment !== "io";
  const moved = rates.cashRateChange;
  $("rate-hint").textContent = `Averages are for new investor loans in ${rates.month}, published by the RBA. The cash rate is now ${rates.cashRate.toFixed(2)}%` +
    (moved ? `, ${moved > 0 ? "up" : "down"} ${Math.abs(moved).toFixed(2)} points since then, so current offers may be ${moved > 0 ? "higher" : "lower"}.` : ".") +
    " Enter your lender's rate if you have one.";
  $("tax-hint").textContent = state.propertyKind === "new"
    ? "Eligible new builds can still deduct a rental loss from your other income. Rates include the 2% Medicare levy."
    : "For established homes bought after 12 May 2026, rental losses can't be deducted from wages from 1 July 2027. This estimate applies that from the start: losses carry forward and reduce tax on later rental profit. Rates include the 2% Medicare levy.";

  const years = project(state);
  const y1 = years[0]!;
  const net = crossover(years.map((y) => y.net));
  const cash = crossover(years.map((y) => y.cashFlow));
  const withTax = state.taxRate > 0;
  const result = withTax ? y1.afterTax : y1.cashFlow;
  const basis = withTax ? "after tax" : "before tax";
  const word = Math.round(result) < 0 ? "loss" : "gain";

  $("hero-label").textContent = `First year ${word}, ${basis}`;
  const hero = $("hero-month");
  hero.textContent = signed(result / 12);
  hero.className = word;
  $("hero-year").textContent = `${signed(result)} a year`;

  const rent = breakEvenRent(state, "net");
  const cashRent = breakEvenRent(state, "cashFlow");
  const tiles: [string, string][] = [
    ["Becomes positively geared", crossoverText(net)],
    ["Becomes cash flow positive", crossoverText(cash)],
    ["Rent to be positively geared now", rent === null ? "Not possible" : `${dollars(Math.ceil(rent))} a week`],
    ["Rent to cover everything now", cashRent === null ? "Not possible" : `${dollars(Math.ceil(cashRent))} a week`],
  ];
  $("tiles").replaceChildren(...tiles.map(([k, v]) => el("div", {}, el("dt", {}, k), el("dd", {}, v))));

  const bar = $("mobile-bar");
  bar.replaceChildren(el("strong", { className: word }, `${signed(result / 12)} a month`), el("span", {}, `Positively geared: ${crossoverText(net).toLowerCase()}`));

  const summary = gearingSentence(net, cash, state.termYears);
  $("chart-summary").textContent = summary;
  drawChart($("chart"), years, net.kind === "from" ? net.year : null, `Line chart of yearly results over ${plural(state.termYears, "year")}. ${summary}`);

  const line = (name: string, v: number, total = false) => ({ cells: [name, total ? signed(v / 12) : dollars(v / 12), total ? signed(v) : dollars(v)], total });
  table($("breakdown"), ["", "Monthly", "Yearly"], [
    line("Rent", y1.grossRent),
    line("Vacancy", -y1.vacancy),
    line("Property management", -y1.management),
    ...state.costs.map((c, i) => line(c.name || "Unnamed cost", -y1.costs[i]!)),
    line("Loan interest", -y1.interest),
    line("Gearing result", y1.net, true),
    line("Loan principal", -y1.principal),
    line("Cash flow before tax", y1.cashFlow, true),
    ...(withTax ? [line(y1.tax > 0 ? "Tax refund" : "Tax payable", y1.tax), line("Cash flow after tax", y1.afterTax, true)] : []),
  ]);

  table($("years"), ["Year", "Gearing result", "Cash flow", ...(withTax ? ["After tax"] : []), "Loan left"],
    years.map((y) => ({ cells: [number(y.year), signed(y.net), signed(y.cashFlow), ...(withTax ? [signed(y.afterTax)] : []), dollars(y.loanBalance)] })));
}

function update() {
  try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* storage blocked */ }
  render();
}

form.addEventListener("submit", (e) => e.preventDefault());

form.addEventListener("input", (e) => {
  const c = e.target as HTMLInputElement | HTMLSelectElement;
  const name = c.name as (typeof FIELDS)[number];
  if (!FIELDS.includes(name)) return; // cost rows handle themselves
  if (name === "preset") {
    state.preset = c.value;
    const preset = rates.presets.find((p) => p.id === c.value);
    if (preset) {
      state.rate = preset.rate;
      state.repayment = preset.repayment as Repayment;
      control("rate").value = String(state.rate);
      control("repayment").value = state.repayment;
    }
  } else if (name === "repayment" || name === "propertyKind") {
    Object.assign(state, { [name]: c.value });
  } else if (name === "taxRate") {
    state.taxRate = Number(c.value);
  } else {
    state[name] = "money" in c.dataset ? parseMoney(c.value) : readNumber(c as HTMLInputElement);
    if (name === "rate") control("preset").value = state.preset = "custom";
  }
  update();
});

// Once editing finishes, show the value actually used (clamped, with thousands separators).
form.addEventListener("change", (e) => {
  const c = e.target as HTMLInputElement;
  if (c.tagName !== "INPUT" || !FIELDS.includes(c.name as never)) return;
  const v = state[c.name as "price"];
  c.value = "money" in c.dataset ? showMoney(v) : String(v);
});

$("add-cost").onclick = () => {
  state.costs.push({ name: "", amount: 0, frequency: "year" } satisfies Cost);
  drawCosts();
  update();
  $("costs").querySelector<HTMLInputElement>(".cost:last-child .cost-name")!.focus();
};
$("reset").onclick = () => { state = example(); fillForm(); update(); };

for (const input of form.querySelectorAll<HTMLInputElement>("[data-money]")) input.inputMode = "decimal";
$("preset").append(
  ...rates.presets.map((p) => el("option", { value: p.id }, `${p.rate.toFixed(2)}% ${p.label}`)),
  el("option", { value: "custom" }, "My own rate"),
);
fillForm();
render();

let lastWidth = 0;
new ResizeObserver(([entry]) => {
  const w = Math.round(entry!.contentRect.width);
  if (w !== lastWidth) { lastWidth = w; render(); }
}).observe($("chart"));
