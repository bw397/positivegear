# Positive Gear

A calculator for potential Australian investment properties. Enter the price, your total cash, rent, loan and running costs to see the monthly and yearly gain or loss, and the year the property becomes positively geared.

It is a static site: TypeScript, bundled with Bun, no backend. Inputs are kept in the visitor's browser (IndexedDB), along with any properties they save by name.

## Develop

```sh
bun install
bun run dev        # local server
bun test
bun run typecheck
bun run build      # writes dist/
bun run rates      # refreshes src/rates.json from the banks and the RBA
```

## Deploy

In the repository's **Settings > Pages**, set **Source** to **GitHub Actions**. Every push to `main` then tests, builds and deploys the site.

The workflow also runs daily to pick up new rates. Each source gets three tries. If one still fails, or a bank returns a suspiciously short list, the site keeps that source's most recent good figures and their date, from the live site's `rates.json` or the committed `src/rates.json`, whichever is newer. GitHub pauses scheduled workflows after 60 days without repository activity; re-enable them in the Actions tab.

## How it calculates

- **Gearing result** is rent less vacancy, running costs and interest. Zero or above means positively geared.
- **Cash flow** also subtracts loan principal.
- Rent and costs grow once a year. The interest rate is constant for the whole loan.
- **Tax** is optional and uses one marginal rate. Established homes follow the rules for purchases after 12 May 2026: losses carry forward instead of reducing tax on other income. Those rules start on 1 July 2027, but the model applies them from year one. Eligible new builds deduct losses immediately. An option, off by default, assumes a future government restores negative gearing for established homes.
- **Total cash** pays stamp duty, conveyancing and registration first. What is left is the deposit, and the loan covers the rest of the price.
- **Stamp duty** is estimated at investor rates for each state and territory (`src/duty.ts`, 2026-27 rates; review each July).
- **Registration fees** are each registry's 2026-27 fees for the transfer and one mortgage (`src/registration.ts`; review each July). Conveyancing is a separate field, $1,500 unless changed.
- Not included: inspections and loan fees, lenders mortgage insurance, depreciation, capital growth and capital gains tax.

## Where the rates come from

- **CommBank, Westpac, NAB and ANZ:** their public Consumer Data Right product APIs. The app shows each bank's lowest advertised investor rate for the visitor's loan-to-value ratio, and defaults to the average of the four. Special purpose loans, such as green upgrades and bridging, are left out.
- **RBA:** average rates on new investor loans across all lenders (table F6) and the cash rate (table F1).

Estimates only, not financial or tax advice.
