# Qimma dashboard

The dashboard that the Qimma Hub forwards people to: `https://alkima-higen.com/dashboard/`.
Six pages so far, **Sales**, **SVT** (`./?page=svt`), **Liquidation** (`./?page=liquidation`), **Stock** (`./?page=stock`), **Visits** (`./?page=visits`) and **QBR** (`./?page=qbr`), drawn in IBCS notation (actual solid, plan outlined, last year grey, variances green and red with their sign).

## The one rule of this repository

It is public, so it holds **code only**. No company figure, name list or file is ever committed here.
Each person's numbers come from their own data folder in the hub, after they sign in.
`dev/sample-sales.json`, `dev/sample-liquidation.json` and `dev/sample-stock.json` are made up by `dev/make-sample.mjs`, `dev/make-sample-liq.mjs` and `dev/make-sample-stock.mjs` and contain nothing real.

## How a person gets their figures

1. The page uses the hub's own sign-in (same site address, so someone signed in to the hub is signed in here).
2. It asks the hub function `hub-data` for the file of the page that is open, of the signed-in person (`action: "dash", page: "sales"`, `"liquidation"`, `"stock"` or `"visits"`).
   The Sales page and the SVT page read the same file, `sales`: it is asked for and read once for the two.
   The function decides whose folder that is from the login, never from the request, and answers with a short-lived link, the time the file was written, and whose it is.
3. The page reads that one small file (`_dash/sales.json.gz`, `_dash/liquidation.json.gz` or `_dash/stock.json.gz`, written after every data refresh by the dashboard cell of the master notebook) and works everything out in the browser.
4. Behind the page that is open, the files of the other pages are read the same way, one after the other.
5. When the hub's answer does not come within 12 seconds, or comes as a server fault, the page asks a second time and takes whichever answer comes first
   (the first one may still arrive). A refusal is an answer and is not asked again; neither is a hub that cannot be reached.

So the page can never show more than the person's data folder already holds: the access rules are applied once, by the hub data cell, and the dashboard cell only adds up what that cell put into the person's folder.
The file format and the rules behind every number are in [DATA.md](DATA.md).

## What a tab keeps, and for how long

Reading a file is the slow part, so a tab reads each file once and keeps what it built from it:

- Going from one page to another loads nothing: the address changes, and the page is drawn from what the tab holds. What was chosen on a page (year, months, selections) stays with that page while the tab is open.
- Nothing is kept on the device. A reload, or a new tab, reads from the hub again.
- While a tab stays open and is looked at, the page asks the hub again when the file of the open page was written: when the page is gone to, when the tab is come back to, and every minute, but never sooner than ten minutes after the last answer. It reads the file again only when the hub names another one than the tab holds (written at another time, or another person's). The figures on screen stay until the newer ones are in, and a line says what is happening.
- If the hub cannot be reached, the figures stay and a line says so. If the hub refuses the login (signed out, deactivated, no access, own password not set), everything the tab holds is dropped, on every page.
- A file that arrives for a login that has ended meanwhile is thrown away.
- The Stock page keeps the last six views it worked out (stock, date, status, breakdown, selection), so going back to one is drawn without counting again.
  They go with the file: a newer file starts from nothing.

## The top bar

Above 900px it is one row that never breaks: the mark, the pages, the person's name (which shortens first) and the way back to the hub.
From 900px down the pages get a row of their own under the mark, and that row scrolls sideways when it does not fit; on phones the name is left out.

## What the Sales page offers

- Year, plan or last year, value (million IQD) or units (thousands), and a period: the year so far, or any months of it. A click on a month adds it or takes it out; a quarter stands for its three months.
- By month and quarter: columns with their variances, the quarters under their months with their sums, and, against the plan, the sales of all products next to the products that have a target.
- Charts or a table: the table has the chosen breakdown down the side and the months across, each quarter after its months and the year last; it shows AC, the plan or last year, the variance, or the variance in percent.
- One breakdown at a time, chosen with "By": company line, company, Geo, province or product. It opens with the largest 15; "Show more" lists the rest.
- Selections: a click on a bar adds it, a click on a selected bar takes it out; several of each kind can be selected, and they stay when the breakdown is switched.
- Company line and company come from the product list. Geo follows from the province (KRG: three provinces; BGD: the other fifteen), not from the region column of the targets.
- Someone whose data holds one company line gets no line breakdown, and someone in one Geo no Geo choice.

## What the SVT page offers

- Sales against targets as the old dashboard's page "Sales vs Target" counts them, from the same file as the Sales page (one request and one reading for the two pages). The rule is in [DATA.md](DATA.md), "The SVT page".
- A matrix that opens row by row: company line, company, product, province. Eleven columns: Target FYR, Sales PYR, Target Gr%, Target YTD, Sales YTD, Gap vs Target, Achievement%, Sales SPLY, Sales Gr%, Sales FOC, FOC%,
  in full figures. The achievement is tinted (met, within 10%, more than 10% under) and says so in words. "Open down to" opens every line, company or product at once.
- Value or units, the year, a period (the year so far or any months), Geo and Area as choices of their own, and the filter for product, company, company line and province.
- Under it the months of the year in value: sales up to the target in grey, a surplus in green, a gap in pink, the target as a dash, with the numbers in a table.
- The page says what it does not count, and how many of the free units have a price.

## What the QBR page offers

- The quarter's review as the old dashboard's page "Quarter Business Review" counts it: the page a reader ends on. It reads the sales file (the one request and reading that the Sales page and the SVT page share) and a second file of its own for the Activity Review. The rules are in [DATA.md](DATA.md), "The QBR page".
- One quarter at a time; it opens on the last quarter that is over. Year, quarter, Geo and Area as choices of their own, and the filter for product, company, company line and province.
- Three tables of sales against targets, each with its own total and rows that open: in value by company, in units by company line, in value by province. Ten columns: the quarter (Target, Sales, Ach%, Sales SPLY, Gr%) and the year to the quarter's end (the same five). The achievement is tinted and says so in words.
- The months of the year in value, as on the SVT page, with the numbers in a table.
- The free units: what was given against what was paid for, in units and in value, each beside the plan's.
- The Activity Review: the products shown to doctors in the quarter, by speciality (with customers, universe and rows per customer) and by product, and a bar that splits the ten products by speciality, with the numbers in a table.
- The page says what its tables do not count and why its total differs from the SVT page's.

## What the Liquidation page offers

- The value of the orders that count as liquidation, by the company's own measure. It starts in 2026. The same period choices, charts and table as the Sales page.
- "Compare with": nothing, the target, or last year. Only what the person's data holds is offered: the target when some employee has one in that year, last year from 2027 on.
- Against the target only the employees who have one are counted, in the months they have it; everything that was ordered stays in view as "all orders".
  A target belongs to an employee and a month, so against it the breakdowns are company line and employee, and a selection of a Geo, province, product or source takes the target side away.
- Breakdowns: company line, employee, Geo, province, product, source (Mercato, Capsula, orders outside the platforms). An order placed through a rep counts for the rep's company line.

## What the Stock page offers

- Two stocks, with a switch, each with its own date: the **office stock** (the company's own warehouses, a snapshot at each month end and one of the latest day)
  and the **depot stock** (what the depots hold of the company's products, one hand-kept list a month). They stand side by side in the headline and are never added together.
- Three figures for each: the **stock** in thousand units, the units **going out per month** (how fast the stock moves) and the **cover** in months (stock divided by what goes out per month).
  Each stock is held against its own way out: the office stock against the units sold, the depot stock against the units of the orders that count as liquidation.
- "Stock on": the latest date, or the date of any month of the year. The months chart shows the stock at each date and, under it, what went out in that month.
- Office stock: the status (sellable, under QC, non-sellable; the rate and the cover are held against the sellable stock only), Geo, and the breakdowns
  company line, company, product, store, Geo and expiry (time left from the date of the stock). What goes out is known by product and Geo, so a breakdown or
  a selection by store or expiry shows the stock alone.
- **Expiry flags** on the office stock, counted from the date of the stock: expired, under 3 months, not at risk, no expiry date. Each has its own colour, its own
  mark and its word, so it is never read by colour alone. The headline shows the stock in the four flags, each a choice that narrows the page to it; every row carries
  the flag of its worst batch with the units concerned, and its bar is split by flag. "No expiry date" is a flag of its own, not "not at risk".
  The flag of a row says that something of it has expired, not how much: the units beside the word give the size.
- **An amount that is not nothing is never written as 0.** A handful of expired units among thousands gets as many decimals as it needs (up to two), and "<0.01" below that.
- **Batches at risk**: the batches of the stock shown that have expired or expire within three months, one by one, soonest first, fifteen at a time (single units).
  A batch is one batch number of a product in one store, shown with its number and expiry date. A file written before the list existed is read without it, and the page says so.
  A button beside the flags says how many batches are at risk and leads to the list.
- Depot stock: breakdowns company line, company, product, depot and province. The lists are kept by hand and do not all hold every line, so:
  a list that holds nothing of a person's data is no list for them; "Latest" is the latest list that holds what is selected; and **a line that this list does not hold
  is shown at its own latest list**, with that list's date, outside the figures of the list shown. When a month is asked for, such a line is named as missing instead.
  None of this stops at the turn of a year: a year that has no list yet shows the newest list there is, dated, and a line's own latest list can be last year's.
  The depot lists name no expiry dates, so the flags and the list of batches are for the office stock, and the page says so.
- Order of the rows: largest stock first, lowest cover first (what is running out leads), or expiry risk (the most expired units first, then the most under 3 months).
  Charts or a table with the dates across.

## What the Visits page offers

- `./?page=visits`. The field visits the reps recorded, from 2026 on. **One rep at one customer on one day is one visit**, however many
  products were shown; a visit counts for the rep's company line.
- **Show**: three things are counted, and the page shows one of them at a time in its charts and its table, with all three in the headline:
  - **Visits**, which add up.
  - **Customers visited**: a customer counts once, however many reps came and however often. So a quarter, the year, a company line and a
    total each count their customers once, and the rows of a breakdown by rep or line add up to more than the total. Under the headline:
    how many customers were visited once, twice, three times, and four times or more in the period.
  - **Visits per rep and day**: visits over days in the field (one rep on one day with at least one visit).
- **Compare with: Call target** (for visits, where a rep has one): main calls against the rep's visits to doctors, pharmacy calls against
  the visits to pharmacies, a call target for doctors and pharmacies together against all the rep's visits. Only the reps who have a target
  are counted, in the months they have it; every visit stays in view in the row "all visits". Broken down by company line, employee,
  position or kind of call. A selection of a Geo, a province, a customer type or a speciality takes the target side away, and the page says why.
- Breakdowns: company line, employee, position, Geo, province, customer type, speciality. The customer type and the Geo have choices of their own.
- No last year: the page starts in 2026. No customer is named anywhere: the file holds customers as numbers.

## The filter, on every page

- A button that reads as a search box sits under the page's choices: "Find a product, a company or a company line…" (the words name what the page can be searched for;
  on a phone the first two kinds only, so that they stay on one line, while a screen reader is given the whole sentence). It opens a panel with one box.
- **Type a name** and every kind of name is searched at once: product (also by its code), company, company line and province on the Sales page;
  employee, product, company line, province and source on the Liquidation page; product, company, company line and store for the office stock,
  with depot and province instead of store for the depot stock; employee, province, company line, speciality and position on the Visits page.
  Capitals do not matter, every word typed must be found, and an Arabic name is found
  however its alef, its final yeh or its teh marbuta is typed. Without typing, each kind shows its largest names; a kind can be opened to see its names sixty at a time.
- **A pick is a click on that name's bar**, nothing else: the same selection, the same figures, the same button above the page to take it out again.
  Several names can be picked; the panel stays open. Names of one kind are added up, names of different kinds narrow each other.
- **What goes together.** Once something is selected, the names that the person's data never holds together with it (a product of another company, an employee of
  another line) are listed last and set back. If such names are picked all the same, the page says that nothing is all of this together, instead of showing rows of zeros.
- The keyboard alone is enough (arrows, Enter, Escape). On a phone the panel fills the screen, with the box and "Done" at the top, and Back closes it.
- Geo, the stock status and the expiry flags keep their own choices on the page and are not in the filter. A kind with a single name is not offered, and a person
  with nothing to search for gets no button.
- The lists are made from the page's own file, in the browser; nothing new is asked of the hub. When the page changes or the login ends, the panel is emptied: no name stays behind.

## Files

| File | What it does |
|---|---|
| `index.html`, `styles.css` | the frame, in the hub's look |
| `config.js` | the hub's public sign-in address and key (the same two values as in the hub repository) |
| `src/app.js` | sign-in, which page is open, reading the files and keeping them while the tab is open, the choices made on each page |
| `src/model.js` | the Sales page: turns its file into the numbers shown; no page, no network |
| `src/liquidation.js` | the same for the Liquidation page |
| `src/stock.js` | the same for the Stock page |
| `src/visits.js` | the same for the Visits page |
| `src/charts.js` | the charts, drawn by hand in IBCS notation; all pages use them |
| `src/render.js` | puts the Sales page together, and holds the parts the pages share |
| `src/svt.js` | the SVT arithmetic: sales against targets as the old dashboard counts them, from the sales file; pure functions |
| `src/render-svt.js` | puts the SVT page together: the matrix that opens row by row, and its chart |
| `src/qbr.js` | the QBR arithmetic: the quarter's tables, free units and Activity Review, from the sales file and the QBR file; pure functions |
| `src/render-qbr.js` | puts the QBR page together: its tables, its chart and the bar of the Activity Review |
| `src/render-liq.js` | puts the Liquidation page together |
| `src/render-stock.js` | puts the Stock page together |
| `src/render-visits.js` | puts the Visits page together |
| `src/filter.js` | the filter: its panel, the search, the keyboard; it picks through the page's own action and works nothing out |
| `dev/` | made-up sample figures and the checks of the six models and of the filter |

## Working on it

    python3 -m http.server 8000        # then open http://localhost:8000/?sample, ...?sample&page=svt, ...?sample&page=liquidation, ...?sample&page=stock, ...?sample&page=visits or ...?sample&page=qbr
    node dev/test-model.mjs            # the Sales arithmetic, against hand-worked answers and a longhand recount
    node dev/test-svt.mjs              # the same for the SVT page
    node dev/test-qbr.mjs              # the same for the QBR page (about a minute)
    node dev/test-liq.mjs              # the same for the Liquidation page
    node dev/test-stock.mjs            # the same for the Stock page
    node dev/test-visits.mjs           # the same for the Visits page (it takes about a minute)
    node dev/test-filter.mjs           # the filter: its lists against the files, the search, and what goes together, recounted row by row

`?sample` works on `localhost` only. There is no build step.

Every file of the page is asked for with the same `?v=` (in `index.html` and in each import between the files of `src/`), so a browser
never runs an old file together with a new one. Change it everywhere when anything changes; the checks fail if two differ.
`index.html` asks for every code file ahead (`modulepreload`), under exactly the address the imports use, so that they load side by side and not one after the other.
