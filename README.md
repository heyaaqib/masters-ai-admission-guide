# Master's in AI Admission Guide

Interactive guide to 497 Master's programmes in AI across 60+ countries: filters, sorting, shortlist, side-by-side compare, budget estimate and an eligibility checker.

🔗 [View the Guide](https://heyaaqib.github.io/masters-ai-admission-guide/)

## Files
| File | What it is |
|---|---|
| `index.html` | Page content (static sections + empty programme grid) |
| `programs.js` | **All programme data** (`window.PROGRAMS`). Edit programmes here. |
| `app.js` | All interactivity. Pure filter/sort/match logic at the top, DOM code below. |
| `styles.css` | Styles |
| `tests/logic.test.js` | `node --test` — filter and sort invariants against the real data |
| `tools/extract.py` | One-off script that migrated the old hand-written cards into `programs.js` |

## Programme record
`usd` is the estimated **annual international tuition in USD** (`0` = free/fully funded, `null` = not published), `dur` is `[min, max]` years, `accept` is the acceptance rate in %, `qs` is the QS **World** rank (`null` for regional-only ranks), `funded` means programme-level RA/TA/stipend/full funding.
