# Positive Gear

A calculator for potential Australian investment properties. Enter the price, deposit, rent, loan and running costs to see the monthly and yearly gain or loss, and the year the property becomes positively geared.

It is a static site: TypeScript, bundled with Bun, no backend. Inputs are kept in the visitor's browser.

## Develop

```sh
bun install
bun run dev        # local server
bun test
bun run typecheck
bun run build      # writes dist/
bun run rates      # refreshes src/rates.json from the RBA
```

## Deploy

In the repository's **Settings > Pages**, set **Source** to **GitHub Actions**. Every push to `main` then tests, builds and deploys the site.

The workflow also runs weekly to pick up new RBA rates. If the RBA can't be reached, it uses the committed `src/rates.json`. GitHub pauses scheduled workflows after 60 days without repository activity; re-enable them in the Actions tab.

## How it calculates

- **Gearing result** is rent less vacancy, running costs and interest. Zero or above means positively geared.
- **Cash flow** also subtracts loan principal.
- Rent and costs grow once a year. The interest rate is constant for the whole loan.
- **Tax** is optional and uses one marginal rate. Established homes follow the rules for purchases after 12 May 2026: losses carry forward instead of reducing tax on other income. Those rules start on 1 July 2027, but the model applies them from year one. Eligible new builds deduct losses immediately.
- Not included: stamp duty and other buying costs, lenders mortgage insurance, depreciation, capital growth and capital gains tax.

Default rates are RBA averages for new investor loans (statistical table F6), and the cash rate is from table F1.

Estimates only, not financial or tax advice.
