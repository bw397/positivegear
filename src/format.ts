const whole = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 0 });

export const number = (n: number) => whole.format(Math.round(n) || 0);
/** -1234 → −$1,234 */
export const dollars = (n: number) => (Math.round(n) < 0 ? "−" : "") + "$" + number(Math.abs(n));
/** As dollars, with a plus on gains. */
export const signed = (n: number) => (Math.round(n) > 0 ? "+" : "") + dollars(n);
export const compact = (n: number) => {
  const a = Math.abs(n);
  const s = a >= 1e6 ? `${+(a / 1e6).toFixed(2)}M` : a >= 1e3 ? `${+(a / 1e3).toFixed(1)}K` : `${a}`;
  return (n < 0 ? "−" : "") + "$" + s;
};
