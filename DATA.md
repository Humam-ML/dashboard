# The sales file: `_dash/sales.json.gz`

One file per person, in that person's data folder (`data/<hub login>/_dash/sales.json.gz`), written by the nightly export
from the rows that were already cut for that person. JSON, gzip-packed. The page reads nothing else.

The figures must be equal to what the hub connector gives the same person, so the rules below are the connector's rules.

    {
      "format": 1,
      "page": "sales",
      "built_at": "2026-12-26T14:32:00Z",      when the export ran (UTC)
      "full_access": false,                     true only for the full-access list of the export
      "sales_through": "2026-12-26",            the latest MovementDate that is not after the day of the run (Baghdad time)
      "td_day": 26,                             the day of the month of sales_through
      "target_version": "Version 4",            the latest target version (highest number); null when the person has no targets
      "provinces": ["اربيل", "بغداد", ""],      names; "" stands for a row without a province
      "products": [["code", "name", "company", "line"], ...],
      "sales":   { "ym": [], "prov": [], "prod": [], "value": [], "units": [], "value_td": [] },
      "targets": { "ym": [], "prov": [], "prod": [], "value": [], "units": [] }
    }

`sales` and `targets` are tables written as columns of equal length. `ym` is year and month as a number (202611),
`prov` a position in `provinces`, `prod` a position in `products`.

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

## Rules for the export

**products**
- One row per Phenix code, chosen as the connector's product join chooses it: of several rows with one code, a placeholder row
  (`Mercato ID` like `UNSPECIFIED…`) comes last, then by `Company`, then by `Mercato ID`.
- name = `Product Phenix`, company = `Company`, line = `Company Line`.
- Every code that appears in the person's sales or targets must have a row. For a code that is not on the person's product list:
  the name from the sales or targets row itself, company and line empty.
- Company `0` or empty means "not filled in": write it empty. (The page also treats spellings that differ only in capitals as one company.)

**sales**: one row per month, province and product
- From the person's sales rows as they are in their folder (the twelve left-out bill types and exact repeats are already gone).
- `value` = sum of `NetPrice` (returns are negative lines, so this is net sales). `units` = sum of `NetAmount`.
- The month is that of `MovementDate`. Rows without a date, or dated after `sales_through`, are left out.
- `value_td` = the part of `value` on days 1 to `td_day` of that month. It lets the page compare the running month with the
  same days of last year. For a month with fewer days than `td_day` it equals `value`.
- From January of the year before the first dashboard year (2025) onward.

**targets**: one row per month, province and product
- Only the latest `Target Version`: the highest number, compared as a number.
- `value` = sum of `Value`, taken as it is (never `Unit` times `Price`). `units` = sum of `Unit`.
- The province spelling `أربيل` is read as `اربيل`, as everywhere in the export.

**Not in the file, worked out by the page**
- "Has a target": a product that appears anywhere in `targets`. Sales against the plan count only such products;
  sales against last year count all products.
- Plan of a running month: the whole month's plan.
- A plan of zero for a company, province, product or month is shown as "no target", with no variance. Its sales still count in the
  total against the plan, as in the connector.
- A file with no sales and no targets is a person without a sales table: the page says so.
