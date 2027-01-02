# The sales file: `_dash/sales.json.gz`

One file per person, in that person's data folder (`data/<hub login>/_dash/sales.json.gz`). JSON, gzip-packed. The page reads nothing else.
Three pages read it: Sales, SVT (sales against targets, laid out as the old dashboard's page of that name) and QBR (the quarter's
review, which reads the QBR file as well: see the end of this document).

It is written by the dashboard cell of the master notebook (`export/hub_dash_export.py` in the connector repository). That cell
runs after the hub data cell and reads nothing but the person's own Parquet copies (`<hub login>/_parquet/`), the same files the
connector reads. So it applies no access rule of its own. The hub data cell leaves the file alone in every folder it writes into,
and removes it with the folder of someone who gets no data any more.

The figures must be equal to what the hub connector gives the same person, so the rules below are the connector's rules.

    {
      "format": 1,
      "page": "sales",
      "built_at": "2026-12-26T14:32:00Z",      when the hub data cell cut the person's data (UTC)
      "full_access": false,                     true for the logins on the full-access list; it changes one sentence on the page
      "sales_through": "2026-12-26",            the latest sales day in anyone's folder that is not after the day of the run (Baghdad time)
      "td_day": 26,                             the day of the month of sales_through
      "target_version": "Version 4",            the latest target version of the running year (the year of sales_through); null when no row names a version
      "target_versions": { "2026": "Version 4", "2027": "Version 5" },      each year's latest target version (dashboard cell version 8 on)
      "targets_left_out": { "2027": { "categories": ["Cancel"], "no_code": { "products": 3, "value": 1250000 } } },
                                                what the plan of a year does not hold (dashboard cell version 9 on); see "targets" below.
                                                Only the years and the kinds that hold something; no entry at all when nothing is left out
      "bill_types_out": ["Bill type X"],        the bill types that were left out as no sales (dashboard cell version 11 on); no entry when none
                                                is named, or when the person's sales table has no bill type column
      "lines_full_access_only": ["Line X"],     company lines the SVT page and the QBR page show to people with full access only (dashboard cell
                                                version 10 on); no entry when none is named. The file still holds their figures
      "provinces": ["اربيل", "بغداد", ""],      names; "" stands for a row without a province
      "province_geo": ["KRG", "BGD", ""],       the Geo of each province, in the order of `provinces`; "" for a place that is in neither (version 10 on)
      "province_area": ["الشمال", "", ""],      the area of each province as the person's provinces table names it, "" where it names none (version 10 on).
                                                No entry at all when the folder has no provinces table: the page then offers no Area filter
      "products": [["code", "name", "company", "line"], ...],
      "sales":   { "ym": [], "prov": [], "prod": [], "value": [], "units": [], "value_td": [], "units_td": [], "foc": [], "foc_value": [] },
      "targets": { "ym": [], "prov": [], "prod": [], "value": [], "units": [], "value_whole": [], "units_whole": [], "foc_whole": [], "foc_value": [] }
    }

`sales` and `targets` are tables written as columns of equal length. `ym` is year and month as a number (202611),
`prov` a position in `provinces`, `prod` a position in `products`.

`sales.units_td` is the part of `units` on days 1 to `td_day`, like `value_td` for the value. The dashboard cell writes it from its second version on.
A file without it still works: the page then compares the running month with the whole month of last year when it shows units, and says so.

## The relationships (those of the old Power BI model)

| From | To | By |
|---|---|---|
| sales | product list | `MaterialCode` = `Product Code Phenix` |
| sales | province | `ClientCity` |
| sales targets | product list | `Product Code` = `Product Code Phenix` |
| sales targets | province | `Province` |
| both | month | `MovementDate`, `Date` |

Company and line are taken from the product list only (`Company`, `Company Line`), never from the company column of the targets workbook.
The customer relationship (`customer_entity_id` to the customer list) is not in this file: the page has no customer breakdown yet.

## Rules for the dashboard cell

**products**
- One row per Phenix code, chosen as the connector's product join chooses it: of several rows with one code, a placeholder row
  (`Mercato ID` like `UNSPECIFIED…`) comes last, then by `Company`, then by `Mercato ID`.
- name = `Product Phenix`, company = `Company`, line = `Company Line`.
- Every code that appears in the person's sales or targets must have a row. For a code that is not on the person's product list:
  the name from the sales or targets row itself, company and line empty.
- Company `0` or empty means "not filled in": write it empty. (The page also treats spellings that differ only in capitals as one company.)

**sales**: one row per month, province and product
- From the person's sales Parquet as it is in their folder (the twelve left-out bill types and exact repeats are already gone).
- From version 10 on, without the bill types that are not sales (the cell's setting `DASH_SALES_BILL_TYPES_OUT`: free goods bills, free samples
  and one branch's bills, which the old dashboard leaves out on every page; capitals and blanks do not matter). Their rows stay in the sales
  table; here they count in nothing. The stock file still counts their units as units that went out of the office.
- `foc` = the free units: the sum of `GiftQuantity` with its sign turned (the column is negative for goods given, positive for goods that
  came back). They are part of `units`.
- `foc_value` = the free units at the plan's price: the `Price` the targets of the same year name for the product, from the narrowest scope
  that has one: the month and province, else the province in that year, else the province's Geo in that year, else the whole year. The price of
  a scope is the one most of its plan rows carry (of equals the one of the latest month, then the higher). Rows of the plan without a price
  (empty or 0) say nothing. `null` where there are free units and the plan of that year names no price for the product; `0` where there are none.
  A file of before version 10 has neither column: the SVT page then shows no free units and says why.
- `value` = sum of `NetPrice` (returns are negative lines, so this is net sales). `units` = sum of `NetAmount`.
- The month is that of `MovementDate`. Rows without a date, or dated after `sales_through`, are left out.
- `value_td` = the part of `value` on days 1 to `td_day` of that month. It lets the page compare the running month with the
  same days of last year. For a month with fewer days than `td_day` it equals `value`.
- From January of the year before the first dashboard year (2025) onward.

**targets**: one row per month, province and product
- Only the latest `Target Version` of each year: of the rows of a year, those under the highest version number that year has in
  anyone's folder, compared as a number. So the targets of 2026 stay on their last version when 2027 comes under a new one, and a
  later version that holds 2027 only replaces 2027 only. A version is taken to cover a whole year. In a year in which no row names
  a version, every row counts.
- Two kinds of rows of those versions are not part of the plan and are not in `targets`:
  - the rows of a category that is named as out (the table's `Category` column; the cell's setting `DASH_TARGET_CATEGORIES_OUT`,
    "Cancel"; capitals and blanks do not matter). A row without a category counts, and so does a table without the column;
  - then, of the others, the rows that name no product code (empty, or an error text of the workbook such as `#N/A`): a product
    that has no code yet cannot be held against any sale.
  `targets_left_out` names both for each year: `categories`, the categories that were left out, each in the spelling most of its rows
  carry; and `no_code`, how many product names those rows carry (`products`) and the sum of their `Value` (`value`).
  Rows without a product code reach only the folders of people who see everything, so only their files can hold `no_code`.
- `value` = sum of `Value`, taken as it is (never `Unit` times `Price`). `units` = sum of `Unit`.
- `value_whole`, `units_whole` (version 10 on) = the same sums with every row made a whole number first, a half going to the even one.
  That is how the old dashboard reads the targets workbook, so the SVT page and the QBR page show these and equal it to the digit. The
  Sales page and the connector keep the exact sums. A file without them: the SVT page uses `value` and `units`.
- `foc_whole` (version 11 on) = the free units the plan itself names: the sum of the targets table's `FOC`, every row made a whole number
  first, as the old dashboard reads that column. They are part of `units` (the plan's units hold its free units; its value does not).
  `foc_value` (version 11 on) = their value: each row's whole free units times that row's own `Price` (a row without a price adds nothing).
  `foc_whole` is there only where the person's targets table has an `FOC` column, `foc_value` only where it also has a `Price` column:
  the QBR page shows no free units of the plan, or no value of them, for a file without the column, and says so.
- A row of the plan is in `targets` also when it holds nothing (a `Value` and a `Unit` of 0): the QBR page tells "has a target row"
  from "has none" by it.
- The province spelling `أربيل` is already `اربيل` in the Parquet copies.

**Not in the file, worked out by the page**
- "Has a target": a product that the `targets` of the year shown name. Sales against the plan count only such products;
  sales against last year count all products. A product whose first target is next year's has none this year.
- The targets of a year that has not begun (a year after `sales_through`) change nothing on the page: not its figures, not its
  breakdowns, not what the filter finds. The year appears by itself with its first sales day.
- The version named beside the plan is that of the year shown (`target_versions`); a file of before cell version 8 has one name.
- Beside the version the page names the categories that the plan of the year shown leaves out, and in a line of its own the
  products without a code with the value of their targets, in million IQD whatever the figures are shown in (`targets_left_out`).
  It is words only: no figure of the page changes with it.
- Plan of a running month: the whole month's plan.
- A plan of zero for a company, province, product or month is shown as "no target", with no variance. Its sales still count in the
  total against the plan, as in the connector.
- A file with no sales and no targets is a person without a sales table: the page says so.

## The SVT page: what it counts

The SVT page (`./?page=svt`) reads this same file and counts it the way the old dashboard's page "Sales vs Target" does, so that the
two show the same figures. Its rule is not the Sales page's rule, and the two pages do not add up to each other.

- **What counts.** A product in a province counts when the province has a Geo and the product has a company line, and then:
  outside KRG always, with a target or without; **in the KRG provinces only where the product's target in that province, in value,
  from January to the last month shown, is above zero**. A sale that does not count is not in the matrix; the page names the amounts
  it leaves out (KRG without a target, no province on the list, no company line).
- **The lines named in `lines_full_access_only`** are not in the figures. Someone with full access sees them in a block of their own
  under the total, not part of it and not in the chart; for anyone else they are not on the page and not in its filter. (The Sales page
  shows every line the person's data holds; this is a choice of what this page shows, not an access rule.)
- **Targets** are `value_whole` and `units_whole` where the file has them.
- **The eleven columns.** Target FYR: the whole year. Sales PYR: the whole year before. Target YTD and Sales YTD: the months shown
  (the year so far, or the months chosen); the plan of a running month is the whole month's. Sales SPLY: the same months of the year
  before, the running month to the same day. Gap = sales less target. Achievement = sales over target. The two growth figures are
  against Sales PYR and Sales SPLY. Sales FOC: the free units, or in value their `foc_value`. FOC%: in units the free units over the
  units that were paid for (units less free units), in value the value of the free units over the sales value.
- **Nothing is not zero.** A figure with no row behind it is empty. Beside a number, nothing counts as 0; nothing less nothing is
  nothing; a division by nothing or by 0 gives nothing. So a row without a target shows its sales, all of them as the gap, and no
  achievement.
- **Sales FOC in value** holds the free units that have a price. Where a row has free units and none of them has a price, it is
  empty, not 0; the page says how many of the free units that count have a price.
- **The chart** is always in value and holds every sale and every target of the lines shown, in the provinces that have a Geo, with a
  target or without: so it adds up to more than the matrix where KRG sales without a target are left out. It follows the year and the
  selection, not the months chosen.
- **In a running year** the old dashboard, with the year alone chosen, holds the sales so far against the whole year's target. This
  page holds them against the target of the months that have begun. The two agree for a year that is over, and for the same months.
- **A file of before version 10** is shown with what it holds: the exact targets, the Geo from the province's name, no areas, no free
  units (the page says so), and every line among the others. The page takes a file that holds `foc` as one that leaves the free
  goods bills and samples out of the sales, and says so under the figures.

# The liquidation file

`<hub login>/_dash/liquidation.json.gz`, written by the same dashboard cell (from its second version on) for the Liquidation page.
It is made from the person's own Parquet copies of `orders`, `employees`, `products` and `crm_kpis`, so it holds no more than the person's data folder does.

    {
      "format": 1,
      "page": "liquidation",
      "built_at": "2026-12-26T14:32:00Z",       when the hub data cell cut the person's data (UTC)
      "full_access": false,
      "through": "2026-12-26",                   the latest day of an order that counts, in anyone's folder, that is not after the day of the run
      "td_day": 26,
      "statuses": ["DELIVERED", "NEW", ...],     the order statuses that count
      "target_codes": ["MR5", "PHR10", "KAS16"],
      "provinces": ["بغداد", ""],                the city of the customer; "" stands for a line without one
      "sources": ["Mercato", "Capsula", "NMO", "Other"],
      "lines": ["Line A", "LINE B", ""],                              company lines; "" stands for none
      "products": [["order code", "name", "company", "line", "Phenix code"], ...],
      "employees": [["key", "name", position in lines, "first-line manager"], ...],
      "orders":  { "ym": [], "prov": [], "prod": [], "emp": [], "src": [], "line": [], "value": [], "value_td": [] },
      "targets": { "ym": [], "emp": [], "value": [] }
    }

`orders` and `targets` are tables written as columns of equal length. `emp` is a position in `employees`, or -1 for an order that carries no employee
of the employees list; `src` a position in `sources`; `line` a position in `lines`.

## The rules, which are the company's own measures

- **What counts** (measure "Value Liquidation Actual"): quantity x price of the order lines whose status, in upper case, is READY TO DELIVER, DELIVERED,
  UNDER PROCESS, NEW or NON_MERCATO_ORDER. Cancelled orders and requests to cancel are left out. The day is `distributorOrderCreatedAt`.
  Lines dated after the day of the run are left out (a few carry a mistyped year). The file starts with 2026: earlier orders are outside the dashboard's scope.
- **Source:** NMO when the status is NON_MERCATO_ORDER; else Capsula or Mercato by the `invoice` column; else Other.
- **Product:** the product list's row whose Mercato ID is the order's `productCode` (the Phenix code where a product has no Mercato ID), one row per code,
  chosen as the connector's join chooses it. A code that is not on the list is named by its own first line.
- **Employee:** the row of the employees list whose `rep_name` is the order's `delegateName`, written exactly the same. Where a name or an id is listed
  more than once, the active row comes first, then one who left, then one with no state (the connector's `ORDER BY disabled`).
  An employee is known by the rep id, so one id under two names is one employee, shown under the name of that first row, with the orders of both names.
  A name that is not on the list is no employee. Someone who has a target but is not on the person's employees list is shown as the KPI table names them.
  The people of a team that the cell lists as a test team are no employees either: their orders count by product, and their targets are left out.
- **Company line of an order:** the company of its employee; without an employee, the company line of its product. An employee's company is shown in the
  product list's spelling where it is the same line: the two are compared in capitals and without a closing word LINE, MANUFACTURE or SUPPLEMENTS,
  so a company written LINE A MANUFACTURE on the employees list is the product list's Line A.
- **Targets** (measure "Value Liquidation Target", current KPI version only): `target_per_month` of the codes MR5, PHR10 and KAS16 in `crm_kpis`, by month and rep id.
  The page reads a target of nothing as no target.
- `value_td` is the part of `value` on days 1 to `td_day` of its month, for comparing the running month with the same days of last year.

# The stock file

`<hub login>/_dash/stock.json.gz`, written by the same dashboard cell (from its fifth version on; the batches at risk from its sixth) for the Stock page.
It is made from the person's own Parquet copies of `stocks`, `drugstore_stocks`, `sales`, `orders` and `products`, so it holds no more than the person's data folder does.

    {
      "format": 1,
      "page": "stock",
      "built_at": "2026-12-26T14:32:00Z",       when the hub data cell cut the person's data (UTC)
      "full_access": false,
      "first_year": 2026,
      "lines": ["Line A", "LINE B", ""],                              company lines; "" stands for none
      "products": [["key", "name", "company", position in lines], ...],     key: the Phenix code, or "name:<name>" for a depot product that is not on the product list
      "stores": [["store name", "Geo", "city"], ...],
      "statuses": ["Sellable", "Under QC", "Non-Sellable", ""],      the stock statuses met, in the order the page lists them; "" stands for none
      "geos": ["BGD", "KRG", ""],
      "provinces": ["بغداد", ""],                                     of the depots
      "depots": [["key", "name", position in provinces], ...],       key: the depot's id, or "name:<name>" for a depot without one
      "office": {
        "dates": ["2026-01-31", ..., "2026-12-26"],                   one stock date a month
        "out_through": "2026-12-26",                                  the latest sales day
        "stock": { "date": [], "prod": [], "store": [], "status": [], "bucket": [], "units": [] },
        "out":   { "ym": [], "prod": [], "geo": [], "units": [] },
        "batches": { "date": [], "prod": [], "store": [], "status": [], "expiry": [], "batch": [], "units": [] }      from version 6 of the cell on
      },
      "depot": {
        "dates": ["2026-01-01", ..., "2026-11-01"],                   one list a month
        "out_through": "2026-12-26",                                  the latest day of an order that counts
        "statuses": ["DELIVERED", "NEW", ...],                        the order statuses that count
        "stock": { "date": [], "prod": [], "depot": [], "units": [] },
        "out":   { "ym": [], "prod": [], "depot": [], "units": [] }
      }
    }

The tables are written as columns of equal length; `date`, `prod`, `store`, `status`, `depot` and `geo` are positions in the lists above.
`batches` lists the batches that are expired or expire within three months of their stock date, one row per date, product, store, status, expiry date (`expiry`, as text)
and batch number (`batch`, the stock table's `serial_no` as it is written; empty where the table names none);
the page reads a file without it (written by version 5) and then shows the flags without the list.
`bucket` is the expiry class of a batch, counted from its stock date: 0 expired, 1 under 3 months, 2 from 3 to 6, 3 from 6 to 12, 4 over 12 months, 5 no expiry date.

## The rules of the stock file

- **The two stocks are two tables and are never added together.** The office stock is `stocks` (the company's own warehouses, units on hand in `total`);
  the depot stock is `drugstore_stocks` (what the depots hold, `Stock Quantity`), a list kept by hand.
- **One date a month, the same for everyone:** of the stock dates of a month, the one with the most rows in anyone's folder (the later one where two have as many),
  not after the day of the run, from `first_year` on. So a stray date with a handful of rows is no month's stock. The cell's report names the dates it passed over.
- **Office stock:** the batches of the kept dates that hold something, added up by date, product, store, status and expiry class; batches that cancel each other out are no row.
  The status is kept as it is written. A month is counted as the calendar counts it: three months after 30 November is the last day of February.
- **Batches at risk:** the same batches, for the two expiry classes at risk (0 and 1), added up by date, product, store, status, expiry date and batch number; a batch that
  adds up to nothing is no row. Two batch numbers that share an expiry date are two rows. A batch that expires on the day of the stock is under 3 months, not expired; one that expires three months later to the day is not at risk.
  The rows add up to the two classes of the office stock, row by row. The products, stores and statuses they name are in the lists even when no stock row names them.
- **What goes out of the office:** the units sold (`NetAmount` of `sales`, returns taken off), by month, product and the Geo of the customer's province
  (KRG: three provinces; BGD: the other fifteen; anything else: neither), up to the latest sales day, from October of the year before `first_year`.
- **Depot stock:** every row of the kept lists, added up by date, product and depot. A product is known by its name on the product list (one row per name, as the connector's
  join chooses it); a name that is not on the list is kept under its own name. A depot is known by its id; two names under one id are one depot, shown under the name
  most of its rows carry. **A row that says a depot holds nothing of a product is kept:** it tells "has none" from "not on the list".
- **What goes out of the depots:** the units (`distributorOrderDetailQuantity`) of the order lines that count as liquidation (see the liquidation file), by month, product and
  the depot that delivers (`distributor_entity_id`), for the pairs of product and depot that are on one of the kept lists.
- **The page** holds each stock against its own way out. Going out per month is the average of the three full months before the stock date (the month of the date counts
  when the date is its last day). The cover is the stock divided by that; a stock below nothing counts as nothing; where nothing went out there is no cover.
  For a depot list only the pairs of product and depot **on that list** count, so a list is never held against orders of something it does not hold.
  What goes out of the office is held against the sellable stock only, and is known by product and Geo, not by store or expiry class.
- **The dates in a file are everyone's.** The office stock is a full snapshot: as long as the file holds office stock, a date without a row is a date with nothing in stock.
  A depot list is kept by hand and need not hold every line: a list without a row of the file is no list for that person, and a stock without any row is not offered.
- **The latest depot list** is the latest one that holds anything of what is selected. A company line that it does not hold, though an earlier list does,
  is shown at its own latest list: its stock, its depots and its going out per month (the three full months before that list), dated, and outside the totals.
- **"The latest" does not stop at the turn of a year.** The depot stock is added up from the page's first year (2026) to the end of the year shown. A year that has
  no list yet shows the newest list there is, with its date and the word that the year has none; a line's own latest list can be last year's; and a month that is
  asked for names a line as missing when an earlier list had it, last year's included. The months of the chart and the table are those of the year shown, so a year
  without a list has none, and the page says which list its figures are of. "Not on the newest list" means the newest list up to the end of the year shown.
- **The expiry flags** put the six classes in four: expired (0), under 3 months (1), not at risk (2, 3, 4), no expiry date (5). A row's flag is that of its worst class
  with units above nothing. The units of that class stand beside the flag, so the flag says that something has expired and the figure how much;
  an amount that is not nothing is never written as 0 (more decimals, up to two, then "<0.01").
- A company manager's file holds the orders of their own data folder. Orders of their products that count for another line's rep are not in it, so their depot cover can read higher than the company's.

# The visits file: `_dash/visits.json.gz`

Written by the dashboard cell (version 7 on) from the person's own Parquet copies of `visits`, `employees`, `products` and `crm_kpis`.
Read by the Visits page (`src/visits.js`).

```
{
  "format": 1, "page": "visits", "built_at": "...Z", "full_access": false,
  "through": "2026-12-26", "td_day": 26,          the last visit day in anyone's folder that is not after today
  "first_year": 2026,
  "provinces": ["", "اربيل", ...],                 sorted; "" stands for no province. The same for the next two lists.
  "channels": ["", "Doctor", "Pharmacy"],          the customer types, as the visits table writes them
  "specialities": ["", "Dentist", ...],
  "lines": ["", "Hospital", ...],                  the company lines of the employees
  "employees": [[rep id, name, line, first-line manager, position], ...],
  "customers": { "prov": [...], "ch": [...], "spec": [...], "none": 1234 },
  "visits": { "ym": [...], "emp": [...], "len": [...], "cust": [...], "n": [...] },
  "days": { "ym": [...], "emp": [...], "prov": [...], "ch": [...], "spec": [...], "mask": [...] },
  "call_kinds": ["main", "pharmacy", "both"],
  "call_types": [[1], [2], null],
  "target_codes": { "main": ["CODE1", "CODE2"], "pharmacy": [...], "both": [...] },
  "targets": { "ym": [...], "emp": [...], "kind": [...], "value": [...] }
}
```

- **`customers`**: one entry per customer, as positions in `provinces`, `channels` and `specialities`. A customer is a number (its place
  in these lists): **no name and no id is in the file**. `none` is the number of the customer that stands for the visits whose rows carry
  no customer id (they are visits, and no customer), or null.
- **`visits`**: how often a rep visited a customer in a month. `ym`, `emp` and `len` have one entry for each month and rep (`emp` -1: the
  visits that carry no rep), in that order; `len` says how many customers follow for it in `cust` and `n`. Within a month and rep, `cust`
  holds the first customer's number and then the step from the one before (customers are numbered so that the customers of one rep stand
  together, which keeps the steps small); `n` is the number of visits.
- **`days`**: for a month, a rep and a kind of customer (province, type, speciality), the days of the month on which the rep visited
  such a customer, as bits of one number: day 1 is 1, day 2 is 2, day 3 is 4, and so on. The days a rep was in the field under any
  selection are the bits of these rows taken together.
- **`targets`**: the call target of a rep for a month and a kind of call (`kind`: a position in `call_kinds`). The KPI codes of one
  kind are added up; a code that the KPI table enters again for the same rep and month counts once. `call_types` says which customer types a kind of call is held against, as positions in `channels`
  (every spelling of the type; null: every type). `target_codes` names the KPI codes that were taken as each kind, for the record.

## The rules of the visits file

- **A visit is one rep at one customer on one day**, however many rows (products) it has: the connector's rule,
  `count(DISTINCT (rep_id, client_id, visit_date))`. Visits after `through`, without a day, or before `first_year` are left out.
- **A visit counts for its rep**, and through the rep for the rep's company line, whatever product is written on it. The rep is the row of
  the employees list with that rep id (the active row first, as the connector's join takes it); the line is the employee's company in the
  product list's spelling where it is the same line. A rep id that is on no list is shown under the name its own rows give it, with no line.
- **Province, customer type and speciality are the customer's**: those of the customer's latest row in the file (where rows of that day
  differ: the first in the order of the texts, an empty one last). The cell's report says how many customers have rows that disagree.
- **A day in the field** is a day on which a rep recorded at least one visit.
- **Call targets** are the rows of the KPI table (`crm_kpis`) whose KPI names calls, by the name and not by the code: "main calls" (held
  against the visits to doctors), "pharmacy calls" (against the visits to pharmacies), "physicians and pharmacies calls" (against all
  visits). A target of nothing is no target. The money targets of the Liquidation page are not call targets. A target that is entered
  again for the same rep, month and KPI code (the same target under two submissions) counts once, with the largest of its values; the
  cell's report says how many rows that were.
- The visits of the people of a team named in `DASH_TEST_TEAMS` are left out, with their targets.
- The page counts three things from this: visits (which add up), customers visited (a customer counts once: never added up over reps or
  months) and visits per rep and day (visits over days in the field).

# The QBR file: `_dash/qbr.json.gz`

Written by the dashboard cell (version 12 on) from the person's own Parquet copies of `visits`, `employees`, `products` and `provinces`.
Read by the QBR page for its Activity Review. The page's tables, its chart and the free units come from the sales file.

```
{
  "format": 1, "page": "qbr", "built_at": "...Z", "full_access": false,
  "through": "2026-12-26", "td_day": 26,          the last visit day in anyone's folder that is not after today (as in the visits file)
  "lines_full_access_only": ["Line X"],           as in the sales file; no entry when none is named
  "bar_specialities_out": ["Speciality Y"],       the specialities the page's bar leaves out (DASH_QBR_BAR_SPECIALITIES_OUT); no entry when none is named
  "first_year": 2026,                             the rows counted start with this year
  "types": ["Doctor"],                            the spellings of the customer type that were counted, for the record
  "provinces": ["", "اربيل", ...],                 sorted, the ones in use; "" stands for a row without a province
  "province_geo": ["", "KRG", ...],               the Geo of each province, as in the sales file
  "province_area": ["", "الشمال", ...],            its area as the person's provinces table names it; no entry when the folder has no such table
  "specialities": ["", "Dentist", ...],           sorted, the ones in use; "" stands for a row without a speciality
  "products": [["code", "name", "company", "line"], ...],      the products that were shown, in the order of their code
  "customers": { "cust": [0, 1, 1, 0, 1, ...], "spec": [...], "prov": [...], "none": null },
  "shown": { "ym": [...], "prod": [...], "len": [...], "who": [...], "n": [...] }
}
```

- **`customers`**: one entry for each customer, speciality and province that a row of the visits table names: almost always one entry per
  customer. A customer is a number: **no name, no id and no code is in the file**. `cust` holds the step from the entry before: the first
  entry is customer 0, a step of 1 is the next customer, a step of 0 the same customer again under another speciality or province.
  `spec` and `prov` are positions in `specialities` and `provinces`. Customers are numbered so that those of one speciality and province
  stand together. `none` is the number of the customer that stands for the rows counted that carry no customer id (always the last
  number), or null: such rows are products shown, and no customer.
- **`shown`**: the rows counted. `ym`, `prod` and `len` have one entry for each month and product, in that order; `len` says how many
  entries follow for it in `who` and `n`. Within a month and product, `who` holds the place of the first entry in `customers` and then
  the step from the one before; `n` is the number of rows.

## The rules of the QBR file

- **It counts the rows of the visits table, one per visit and product: products shown, not visits.** A visit in which two products were
  shown is two rows. That is how the old dashboard's Activity Review counts, and it is more than the visits of the Visits page.
- A row counts when it has a visit id (`visit_id_actual`; every row where the table has no such column), its customer type is doctor
  (whatever the capitals and blanks), its day is from `first_year` on and not after `through`, and its product is on the person's product
  list. The product is found by the Repzo product id, as the connector's join of visits finds it: one row per id, a placeholder row last,
  then by company, then by Mercato ID. It is named by its Phenix code, with the name, company and line the sales file gives that code.
- **Speciality and province are the row's own** (the visits file takes those of the customer's latest row; in the company's table a
  customer has one of each, so the two agree).
- **`customers` holds every customer of the person's visits table**, whatever the day, the customer type and the product of its rows:
  the "universe" of a speciality is the customers that have a row of that speciality, in the provinces in view.
- A customer is known by the customer id. The old dashboard counts the customers visited by the customer code and the universe by the
  id; the two go one to one in the company's table, and the cell's report raises it when they do not.
- The rows of the people of a team named in `DASH_TEST_TEAMS` are left out of both lists.
- The page leaves the lines of `lines_full_access_only` and the products without a line out of the Activity Review for everyone.

## The QBR page: what it counts

The QBR page (`./?page=qbr`) is the quarter's review as the old dashboard's page of that name counts it. It reads two files: the
sales file for its three tables, its chart and its free units, and the QBR file for its Activity Review. It is drawn from the sales
file alone as long as the QBR file is not there, and says so in the place of the review.

- **The quarter.** One quarter of one year is shown at a time. The first five columns of a table are the quarter; the last five run
  from January to the end of the quarter. The page opens on the last quarter that is over; a quarter that is running stands for its
  months that have begun, with the running month's sales against the whole month's plan, and last year's to the same day.
- **What counts in the tables.** A product in a province counts when the targets of the year shown hold a row for that product in
  that province. **A row of nothing counts** (in `targets` a plan of nothing is a row of 0). Every sale of such a product in that
  province counts, and last year's sales of it there; no sale of a product in a province without a row does, in KRG or outside it.
  As on the SVT page, the province has to have a Geo and the product a company line, and the lines of `lines_full_access_only`
  stand in a block of their own under each total, for full access only.
- **Three rules, three totals.** The Sales page counts a product that has a target anywhere in the year, in every province. The SVT
  page counts every sale outside KRG, and in KRG the products with a target above zero there. This page counts a product only
  where it has a target row. The three do not add up to each other; each page says which rule it follows.
- **The ten columns.** Target, Sales, Ach% (sales over target), Sales SPLY (the same months of the year before), Gr% (sales less
  SPLY, over SPLY); then the same five from January to the end of the quarter. Targets are `value_whole` and `units_whole` where the
  file has them. Nothing is not zero, as on the SVT page.
- **The three tables.** In value by company, product and province; in units by company line, company, product and province; in value
  by province, company and product. Each has its own total, which is the sum of what stands in it.
- **The chart** is the SVT page's: the months of the year in value, every sale and every target of the lines shown in the provinces
  that have a Geo. It follows the year and the selection, not the quarter, and it is not narrowed to the products with a target row:
  so it adds up to more than the tables.
- **The free units** follow the tables' rule and the quarter. Units, given: the free units of the bills over the units that were paid
  for (units less free units). Units, plan: the plan's free units (`foc_whole`) over the plan's units less them. Value, given: the
  free units at the plan's price (`foc_value` of the sales) over the sales value; where none of a row's free units has a price it is
  empty. Value, plan: `foc_value` of the targets over the target value.
- **The Activity Review** counts the QBR file for the months of the quarter: rows (products shown), their share, the customers
  among them, the universe and the rows per customer, for the specialities with the most rows (12, and any that tie with the last)
  and the products with the most rows (10, likewise). A speciality's share is of all rows, also those of the specialities not
  listed; a product's share is of the rows of the products listed. The universe of a speciality is every customer in `customers`
  with that speciality, in the provinces in view. The bar splits the ten products with the most rows by speciality: the seven
  specialities with the most rows among them by name, the others together. The specialities that the file names in `bar_specialities_out` (capitals and blanks do not matter) are left out of the bar,
  as the old dashboard's bar leaves them out, and the page says which; the two tables count them.
- **A place that is picked** (Geo, area, province) narrows the tables by the customer's province of the bill and the review by the
  province of the visit's row, as the Visits page does. The old dashboard goes by the rep's province for the review, so the two can
  differ when a place is picked.
- **A sales file of before version 11** has no free units of the plan: those two columns are empty and the page says so.
