# Qimma dashboard

The dashboard that the Qimma Hub forwards people to: `https://alkima-higen.com/dashboard/`.
Two pages so far, **Sales** and **Liquidation** (`./?page=liquidation`), drawn in IBCS notation (actual solid, plan outlined, last year grey, variances green and red with their sign).

## The one rule of this repository

It is public, so it holds **code only**. No company figure, name list or file is ever committed here.
Each person's numbers come from their own data folder in the hub, after they sign in.
`dev/sample-sales.json` and `dev/sample-liquidation.json` are made up by `dev/make-sample.mjs` and `dev/make-sample-liq.mjs` and contain nothing real.

## How a person gets their figures

1. The page uses the hub's own sign-in (same site address, so someone signed in to the hub is signed in here).
2. It asks the hub function `hub-data` for the file of the page that is open, of the signed-in person (`action: "dash", page: "sales"` or `"liquidation"`).
   The function decides whose folder that is from the login, never from the request, and answers with a short-lived link.
3. The page reads that one small file (`_dash/sales.json.gz` or `_dash/liquidation.json.gz`, written each night by the dashboard cell of the master notebook) and works everything out in the browser.

So the page can never show more than the person's data folder already holds: the access rules are applied once, by the hub data cell, and the dashboard cell only adds up what that cell put into the person's folder.
The file format and the rules behind every number are in [DATA.md](DATA.md).

## What the Sales page offers

- Year, plan or last year, value (million IQD) or units (thousands), and a period: the year so far, or any months of it. A click on a month adds it or takes it out; a quarter stands for its three months.
- By month and quarter: columns with their variances, the quarters under their months with their sums, and, against the plan, the sales of all products next to the products that have a target.
- Charts or a table: the table has the chosen breakdown down the side and the months across, each quarter after its months and the year last; it shows AC, the plan or last year, the variance, or the variance in percent.
- One breakdown at a time, chosen with "By": company line, company, Geo, province or product. It opens with the largest 15; "Show more" lists the rest.
- Selections: a click on a bar adds it, a click on a selected bar takes it out; several of each kind can be selected, and they stay when the breakdown is switched.
- Company line and company come from the product list. Geo follows from the province (KRG: three provinces; BGD: the other fifteen), not from the region column of the targets.
- Someone whose data holds one company line gets no line breakdown, and someone in one Geo no Geo choice.

## What the Liquidation page offers

- The value of the orders that count as liquidation, by the company's own measure. It starts in 2026. The same period choices, charts and table as the Sales page.
- "Compare with": nothing, the target, or last year. Only what the person's data holds is offered: the target when some employee has one in that year, last year from 2027 on.
- Against the target only the employees who have one are counted, in the months they have it; everything that was ordered stays in view as "all orders".
  A target belongs to an employee and a month, so against it the breakdowns are company line and employee, and a selection of a Geo, province, product or source takes the target side away.
- Breakdowns: company line, employee, Geo, province, product, source (Mercato, Capsula, orders outside the platforms). An order placed through a rep counts for the rep's company line.

## Files

| File | What it does |
|---|---|
| `index.html`, `styles.css` | the frame, in the hub's look |
| `config.js` | the hub's public sign-in address and key (the same two values as in the hub repository) |
| `src/app.js` | sign-in, which page is open, fetching its file, the choices made on the page |
| `src/model.js` | the Sales page: turns its file into the numbers shown; no page, no network |
| `src/liquidation.js` | the same for the Liquidation page |
| `src/charts.js` | the charts, drawn by hand in IBCS notation; both pages use them |
| `src/render.js` | puts the Sales page together, and holds the parts both pages share |
| `src/render-liq.js` | puts the Liquidation page together |
| `dev/` | made-up sample figures and the checks of the two models |

## Working on it

    python3 -m http.server 8000        # then open http://localhost:8000/?sample or http://localhost:8000/?sample&page=liquidation
    node dev/test-model.mjs            # the Sales arithmetic, against hand-worked answers and a longhand recount
    node dev/test-liq.mjs              # the same for the Liquidation page

`?sample` works on `localhost` only. There is no build step.

Every file of the page is asked for with the same `?v=` (in `index.html` and in each import between the files of `src/`), so a browser
never runs an old file together with a new one. Change it everywhere when anything changes; the checks fail if two differ.
