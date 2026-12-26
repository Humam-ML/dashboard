# Qimma dashboard

The dashboard that the Qimma Hub forwards people to: `https://alkima-higen.com/dashboard/`.
One page so far: **Sales**, drawn in IBCS notation (actual solid, plan outlined, last year grey, variances green and red with their sign).

## The one rule of this repository

It is public, so it holds **code only**. No company figure, name list or file is ever committed here.
Each person's numbers come from their own data folder in the hub, after they sign in.
`dev/sample-sales.json` is made up by `dev/make-sample.mjs` and contains nothing real.

## How a person gets their figures

1. The page uses the hub's own sign-in (same site address, so someone signed in to the hub is signed in here).
2. It asks the hub function `hub-data` for the dashboard file of the signed-in person (`action: "dash", page: "sales"`).
   The function decides whose folder that is from the login, never from the request, and answers with a short-lived link.
3. The page reads that one small file (`_dash/sales.json.gz`, written each night by the dashboard cell of the master notebook) and works everything out in the browser.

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

## Files

| File | What it does |
|---|---|
| `index.html`, `styles.css` | the frame, in the hub's look |
| `config.js` | the hub's public sign-in address and key (the same two values as in the hub repository) |
| `src/app.js` | sign-in, fetching the file, the choices made on the page |
| `src/model.js` | turns the file into the numbers shown; no page, no network |
| `src/charts.js` | the charts, drawn by hand in IBCS notation |
| `src/render.js` | puts the page together |
| `dev/` | made-up sample figures and the checks of the model |

## Working on it

    python3 -m http.server 8000        # then open http://localhost:8000/?sample
    node dev/test-model.mjs            # the arithmetic, against hand-worked answers and a longhand recount

`?sample` works on `localhost` only. There is no build step.

Every file of the page is asked for with the same `?v=` (in `index.html` and in each import between the files of `src/`), so a browser
never runs an old file together with a new one. Change it everywhere when anything changes; the checks fail if two differ.
