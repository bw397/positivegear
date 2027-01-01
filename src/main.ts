import { breakEvenRent, crossover, loanAmount, lossDeductible, project, splitCash, type Cost, type Crossover, type Frequency, type Inputs, type Repayment, type YearResult } from "./calc.ts";
import { drawChart } from "./chart.ts";
import { DUTY_YEAR, STATES, stampDuty, type StateCode } from "./duty.ts";
import { dollars, number, signed } from "./format.ts";
import { choices, DEFAULT_CHOICE, type Bank, type Choice } from "./offers.ts";
import { registrationFees } from "./registration.ts";
import data from "./rates.json";
import { deleteSaved, listSaved, loadInputs, putSaved, savedKey, saveInputs, type SavedProperty } from "./store.ts";

type State = Inputs & {
  // Note: here `deposit` is the visitor's total cash. model() works out the actual deposit.
  conveyancing: number;
  registration: number;
  /** As ownDuty, for registration fees. */
  ownRegistration: boolean;
  preset: string;
  location: StateCode;
  stampDuty: number;
  /** True once the visitor types their own figure; choosing a state goes back to the estimate. */
  ownDuty: boolean;
};

const banks = data.banks as Bank[];
const { rba } = data;

const cashSplit = (s: State) => splitCash(s.deposit, s.stampDuty + s.conveyancing + s.registration, s.price);
/** What the calculator works on: the same inputs, with the deposit left after upfront costs. */
const model = (s: State): Inputs => ({ ...s, deposit: cashSplit(s).deposit });
const lvrOf = (s: State) => (s.price > 0 ? (loanAmount(model(s)) / s.price) * 100 : 0);

/** Bank rates depend on the deposit, so this list is rebuilt whenever the loan-to-value ratio changes. */
function rateChoices(state: State): Choice[] {
  const moved = rba.cashRateChange;
  const note = `Average for new investor loans in ${rba.month}, published by the RBA.` +
    (moved ? ` The cash rate has gone ${moved > 0 ? "up" : "down"} ${Math.abs(moved).toFixed(2)} points since then.` : "");
  return [
    ...choices(banks, lvrOf(state)),
    ...rba.presets.map((p) => ({ ...p, repayment: p.repayment as Repayment, group: `All lenders, ${rba.month} (RBA)`, note })),
  ];
}

const example = (): State => ({
  price: 650_000, deposit: 156_000, conveyancing: 1500, registration: 0, ownRegistration: false, location: "nsw", stampDuty: 0, ownDuty: false, weeklyRent: 650, vacancyWeeks: 2, managementPct: 7,
  costs: [
    { name: "Council rates", amount: 450, frequency: "quarter" },
    { name: "Water and utilities", amount: 250, frequency: "quarter" },
    { name: "Insurance", amount: 900, frequency: "year" },
    { name: "Body corporate", amount: 900, frequency: "quarter" },
    { name: "Repairs and maintenance", amount: 1500, frequency: "year" },
    { name: "Land tax", amount: 0, frequency: "year" },
  ],
  preset: DEFAULT_CHOICE, rate: rba.presets[0]!.rate, repayment: "pi",
  termYears: 30, ioYears: 5, rentGrowth: 3, costGrowth: 3, taxRate: 0, propertyKind: "established", gearingRestored: false,
});

/** Refresh the upfront costs the visitor hasn't typed in themselves. */
function estimate(s: State) {
  if (!s.ownDuty) s.stampDuty = stampDuty(s.location, s.price);
  if (!s.ownRegistration) s.registration = registrationFees(s.location, s.price);
}

/** Turn stored inputs back into a full state, filling in anything an older version didn't save. */
function restore(inputs: unknown): State {
  const state: State = { ...example(), ...structuredClone(inputs ?? {}) as object };
  if (!Array.isArray(state.costs)) state.costs = example().costs;
  if (!(state.location in STATES)) state.location = "nsw";
  estimate(state);
  return state;
}

let state = restore(await loadInputs());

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

const FIELDS = ["price", "deposit", "weeklyRent", "rate", "repayment", "termYears", "ioYears", "vacancyWeeks", "managementPct", "rentGrowth", "costGrowth", "taxRate", "propertyKind", "preset", "location", "stampDuty", "conveyancing", "registration"] as const;

/** Rebuild the rate list for the current deposit, and keep the chosen rate in step with it. */
function syncRates() {
  const list = rateChoices(state);
  const chosen = list.find((c) => c.id === state.preset);
  // If a bank has no rate at this deposit, remember the choice and keep the last rate:
  // the visitor may only be part way through typing.
  const missing = !chosen && state.preset !== "custom";
  if (chosen) state.rate = chosen.rate;

  $("preset").replaceChildren(
    ...[...new Set(list.map((c) => c.group))].map((label) => // not Map.groupBy: missing before Safari 17.4
      el("optgroup", { label }, ...list.filter((c) => c.group === label).map((c) => el("option", { value: c.id }, `${c.rate.toFixed(2)}% ${c.label}`)))),
    el("option", { value: "custom" }, "My own rate"),
    ...(missing ? [el("option", { value: state.preset }, "Not offered at this deposit")] : []),
  );
  control("preset").value = state.preset;
  if (document.activeElement !== control("rate")) control("rate").value = String(state.rate);
  $("rate-hint").textContent = (chosen?.note ?? (missing ? `That bank doesn't advertise this loan for a deposit this small. Still using ${state.rate.toFixed(2)}%.` : "Using your own rate.")) + ` The RBA cash rate is ${rba.cashRate.toFixed(2)}%.`;
}

function syncUpfront() {
  estimate(state);
  for (const field of ["stampDuty", "registration"] as const)
    if (document.activeElement !== control(field)) control(field).value = showMoney(state[field]); // don't refill a box being edited
  const { name } = STATES[state.location];
  $("duty-hint").textContent = state.ownDuty
    ? `Using your own figure. The estimate for ${name} is ${dollars(stampDuty(state.location, state.price))}; clear the box to go back to it.`
    : `Estimated from the ${DUTY_YEAR} investor rates for ${name}. Foreign buyer surcharges and off-the-plan concessions are not included.`;
  const fees = dollars(registrationFees(state.location, state.price));
  $("registration-hint").textContent = state.ownRegistration
    ? `Using your own registration figure. The estimate for ${name} is ${fees}; clear the box to go back to it.`
    : `Registration is estimated from ${DUTY_YEAR} government fees for the transfer and one mortgage in ${name}.`;
}

const restoredBox = () => control("gearingRestored") as HTMLInputElement;

function fillForm() {
  restoredBox().checked = state.gearingRestored;
  syncUpfront(); // first: upfront costs change the deposit, which changes the rate
  syncRates();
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

/** Say why the two headline figures differ, so a positively geared loss-in-pocket isn't a puzzle. */
function explain(y1: YearResult, result: number, withTax: boolean, assumed: boolean): string {
  const month = (v: number) => dollars(Math.abs(v) / 12);
  const principal = Math.round(y1.principal) > 0
    ? ` Your repayments also include ${month(y1.principal)} a month of principal, which pays down the loan.` : "";
  const tax = withTax && Math.round(y1.tax) !== 0
    ? ` Tax ${y1.tax > 0 ? "gives back" : "takes"} about ${month(y1.tax)} a month${assumed && y1.tax > 0 ? ", assuming negative gearing is restored" : ""}.` : "";
  const start = Math.round(y1.net) >= 0
    ? "The rent covers your running costs and interest."
    : `The rent falls ${month(y1.net)} a month short of your running costs and interest.`;
  const end = Math.round(result) < 0 ? ` You would put in ${month(result)} a month yourself.` : ` You would have ${month(result)} a month left over.`;
  return start + principal + tax + end;
}

function render() {
  const loan = loanAmount(model(state));
  const lvr = lvrOf(state);
  const upfront = state.stampDuty + state.conveyancing + state.registration;
  const { deposit, shortfall, spare } = cashSplit(state);
  $("loan-hint").textContent = shortfall > 0
    ? `Your cash is ${dollars(shortfall)} short of the ${dollars(upfront)} in upfront costs, so nothing is left for a deposit. Results assume you borrow the full price.`
    : `After ${dollars(upfront)} in upfront costs, ${dollars(deposit)} goes to the deposit. You would borrow ${dollars(loan)}, which is ${Number(lvr.toFixed(1))}% of the price.` +
      (spare > 0 ? ` You would have ${dollars(spare)} left over.` : "") +
      (lvr > 80 ? " Above 80%, lenders usually charge mortgage insurance, which is not included here." : "");
  $("io-field").hidden = state.repayment !== "io";
  $("restored-field").hidden = state.propertyKind === "new"; // new builds can already deduct losses
  $("tax-hint").textContent = (state.propertyKind === "new"
    ? "Eligible new builds can still deduct a rental loss from your other income."
    : state.gearingRestored
      ? "What if: a future government lets established homes deduct rental losses from wages again. This is not current law. It applies from the first year."
      : "For established homes bought after 12 May 2026, rental losses can't be deducted from wages from 1 July 2027. This estimate applies that from the start: losses carry forward and reduce tax on later rental profit.") +
    (state.taxRate > 0 ? " Rates include the 2% Medicare levy." : " Choose your taxable income to see the effect.");

  const years = project(model(state));
  const y1 = years[0]!;
  const net = crossover(years.map((y) => y.net));
  const cash = crossover(years.map((y) => y.cashFlow));
  const withTax = state.taxRate > 0;
  const result = withTax ? y1.afterTax : y1.cashFlow;
  const tone = (v: number) => (Math.round(v) < 0 ? "loss" : "gain");
  const figure = (id: string, yearly: number) => {
    const month = $(`${id}-month`);
    month.textContent = signed(yearly / 12);
    month.className = tone(yearly);
    $(`${id}-year`).textContent = `${signed(yearly)} a year`;
  };

  const geared = Math.round(y1.net) >= 0;
  $("status").textContent = geared ? "Positively geared in the first year" : "Negatively geared in the first year";
  figure("net", y1.net);
  figure("cash", result);
  $("cash-label").textContent = `Your cash after loan principal${withTax ? " and tax" : ""}`;
  $("explain").textContent = explain(y1, result, withTax, state.propertyKind === "established" && state.gearingRestored);

  const rent = breakEvenRent(model(state), "net");
  const cashRent = breakEvenRent(model(state), "cashFlow");
  const tiles: [string, string][] = [
    shortfall > 0 ? ["Cash short by", dollars(shortfall)] : ["Deposit after upfront costs", dollars(deposit)],
    ["Upfront costs", dollars(upfront)],
    ["Becomes positively geared", crossoverText(net)],
    ["Becomes cash flow positive", crossoverText(cash)],
    ["Rent needed to be positively geared", rent === null ? "Not possible" : `${dollars(Math.ceil(rent))} a week`],
    ["Rent needed to cover principal too", cashRent === null ? "Not possible" : `${dollars(Math.ceil(cashRent))} a week`],
  ];
  $("tiles").replaceChildren(...tiles.map(([k, v]) => el("div", {}, el("dt", {}, k), el("dd", {}, v))));

  const bar = $("summary-bar");
  const part = (label: string, v: number) => el("span", {}, `${label} `, el("strong", { className: tone(v) }, signed(v / 12)));
  bar.replaceChildren(part("Gearing", y1.net), part(withTax ? "After principal and tax" : "After principal", result), el("span", {}, "a month"));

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

  const columns: [string, string][] = [
    ["Gearing result", "Rent less running costs and interest. Zero or above means positively geared."],
    ["Cash flow", "The gearing result less loan principal. This is the money going in or out of your pocket before tax."],
    ...(withTax ? [["After tax", lossDeductible(state)
      ? "Cash flow plus a tax refund, or less a tax bill. Tax is worked out on the gearing result, because principal can't be claimed. So you can owe tax and still be putting in cash."
      : "Cash flow less any tax bill. Tax is worked out on the gearing result, because principal can't be claimed. So you can owe tax and still be putting in cash. A loss gives no refund, but carries forward to reduce tax on later rental profit."] as [string, string]] : []),
    ["Loan left", "What you still owe at the end of that year."],
  ];
  $("columns").replaceChildren(...columns.map(([k, v]) => el("div", {}, el("dt", {}, k), el("dd", {}, v))));
  table($("years"), ["Year", "Gearing result", "Cash flow", ...(withTax ? ["After tax"] : []), "Loan left"],
    years.map((y) => ({ cells: [number(y.year), signed(y.net), signed(y.cashFlow), ...(withTax ? [signed(y.afterTax)] : []), dollars(y.loanBalance)] })));
}

function update() {
  saveInputs(state);
  render();
}

function open(next: State) {
  state = next;
  fillForm();
  update();
}

let toastTimer = 0;
function toast(message: string, undo?: () => void) {
  const box = $("toast");
  const hide = () => { box.hidden = true; };
  box.replaceChildren(message, ...(undo ? [el("button", { type: "button", onclick: () => { hide(); undo(); } }, "Undo")] : []));
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(hide, 10_000);
}

const nameBox = $<HTMLInputElement>("save-name");

/** Run a storage change, then redraw the list. Reports whether it worked. */
async function change(work: Promise<void>): Promise<boolean> {
  try {
    await work;
    await drawSaved();
    return true;
  } catch {
    toast("This browser wouldn't save that. Private browsing or full storage can cause this.");
    return false;
  }
}

function openSaved(property: SavedProperty) {
  const before = state;
  const nameBefore = nameBox.value;
  open(restore(property.inputs));
  nameBox.value = property.name; // saving again updates the same entry
  scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  toast(`Opened “${property.name}”.`, () => { open(before); nameBox.value = nameBefore; });
}

async function removeSaved(property: SavedProperty) {
  if (await change(deleteSaved(property.name)))
    toast(`Deleted “${property.name}”.`, () => void change(putSaved(property)));
  nameBox.focus({ preventScroll: true });
}

async function drawSaved() {
  const list = await listSaved();
  $("saved-hint").textContent = list.length
    ? "Select a property to open it above. Figures are for the first year, before tax, at today's rates."
    : "Nothing saved yet. Name the property above to keep it and compare it with others.";
  $("saved-table").replaceChildren(...(list.length ? [
    el("thead", {}, el("tr", {}, ...["Property", "Gearing result a month", "Cash flow a month", "Positively geared", ""].map((h) => el("th", { scope: "col" }, h)))),
    el("tbody", {}, ...list.map((property) => {
      const s = restore(property.inputs);
      s.rate = rateChoices(s).find((c) => c.id === s.preset)?.rate ?? s.rate;
      const years = project(model(s));
      const remove = el("button", { type: "button", className: "remove", ariaLabel: `Delete ${property.name}`, title: "Delete" }, "×");
      remove.onclick = (e) => { e.stopPropagation(); void removeSaved(property); };
      const row = el("tr", {},
        el("th", { scope: "row" },
          el("button", { type: "button", className: "open" }, property.name),
          el("small", {}, `${dollars(s.price)}, ${dollars(s.weeklyRent)} a week`)),
        el("td", {}, signed(years[0]!.net / 12)),
        el("td", {}, signed(years[0]!.cashFlow / 12)),
        el("td", {}, crossoverText(crossover(years.map((y) => y.net)))),
        el("td", {}, remove));
      row.onclick = () => openSaved(property);
      return row;
    })),
  ] : []));
}

$("save-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = nameBox.value.trim();
  if (!name) return;
  const old = (await listSaved().catch(() => [])).find((p) => savedKey(p.name) === savedKey(name));
  if (!await change(putSaved({ name, savedAt: Date.now(), inputs: structuredClone(state) }))) return;
  if (old) toast(`Updated “${name}”.`, () => void change(putSaved(old)));
  else toast(`Saved “${name}”.`);
});

form.addEventListener("submit", (e) => e.preventDefault());

form.addEventListener("input", (e) => {
  const c = e.target as HTMLInputElement | HTMLSelectElement;
  if (c === restoredBox()) {
    state.gearingRestored = restoredBox().checked;
    return update();
  }
  const name = c.name as (typeof FIELDS)[number];
  if (!FIELDS.includes(name)) return; // cost rows handle themselves
  if (name === "preset") {
    state.preset = c.value;
    const chosen = rateChoices(state).find((p) => p.id === c.value);
    if (chosen) control("repayment").value = state.repayment = chosen.repayment;
  } else if (name === "repayment" || name === "propertyKind") {
    Object.assign(state, { [name]: c.value });
    // Move to the same lender's rate for the new repayment type.
    if (name === "repayment") state.preset = state.preset.replace(/:(pi|io)$/, `:${c.value}`);
  } else if (name === "location") {
    state.location = c.value as StateCode;
    state.ownDuty = state.ownRegistration = false;
  } else if (name === "stampDuty") {
    state.ownDuty = c.value.trim() !== "";
    state.stampDuty = parseMoney(c.value);
  } else if (name === "registration") {
    state.ownRegistration = c.value.trim() !== "";
    state.registration = parseMoney(c.value);
  } else if (name === "taxRate") {
    state.taxRate = Number(c.value);
  } else {
    state[name] = "money" in c.dataset ? parseMoney(c.value) : readNumber(c as HTMLInputElement);
    if (name === "rate") state.preset = "custom";
  }
  if (["price", "location", "stampDuty", "registration"].includes(name)) syncUpfront();
  if (["preset", "rate", "repayment", "price", "deposit", "location", "stampDuty", "conveyancing", "registration"].includes(name)) syncRates();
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
$("reset").onclick = () => { open(example()); nameBox.value = ""; };

for (const input of form.querySelectorAll<HTMLInputElement>("[data-money]")) input.inputMode = "decimal";
$("location").append(...Object.entries(STATES).map(([value, s]) => el("option", { value }, s.name)));
fillForm();
render();

void drawSaved().catch(() => {});

let lastWidth = 0;
new ResizeObserver(([entry]) => {
  const w = Math.round(entry!.contentRect.width);
  if (w !== lastWidth) { lastWidth = w; render(); }
}).observe($("chart"));
