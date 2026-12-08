# Edmonton property assessment explorer

A small web app over the City of Edmonton's open property assessment data. Look up an address and see its assessment history since 2012. Pick a neighbourhood and see its median assessment by year, mapped. Rank neighbourhoods. Ask in plain English: "How has Garneau changed since 2012?"

**Live:** https://mrlukasbateman.github.io/edmonton-assessment-explorer/

> Built with Claude Code, directed by me. I picked the datasets, specified the views, checked every query against the live API, and reviewed the code.

## Why I built it

I've run property portfolios, and a lot of operations work starts with "what is this building worth, and how is the area moving?" The City publishes that data for free. This puts it one search away, with no spreadsheet and no login.

A finding from the first test run: the **median residential assessment in Garneau went from $245,500 in 2012 to $197,500 in 2025 (−19.6%)**. That's mostly composition, not decline: Garneau has added a lot of condo units, parking stalls and storage units, each assessed separately. It's a good example of why the app shows the median and the average side by side and says what's counted.

## How it works

- **Static site.** HTML and JavaScript, no server, no build step, no cost. GitHub Pages hosts it.
- **Live data.** The browser queries the City's Socrata API directly ([current](https://data.edmonton.ca/d/q7d6-ambg), [historical](https://data.edmonton.ca/d/qi6a-xuwt)).
- **Safe queries.** `src/queries.js` builds every query. User input is escaped, account numbers must be digits, classes come from a fixed list, and limits are clamped. Questions are matched to a few known query shapes, so free text never becomes arbitrary SQL. Tests cover the injection cases.
- **Map.** Leaflet with OpenStreetMap tiles. Points are coloured by quintile of value within what's shown.
- **Questions are pattern-matched, not AI.** It's free and predictable. Swapping in an LLM that produces the same structured intent (and is validated the same way) is a natural next step, but it would add cost and a key to manage, so I left it out of the free version.

## Run it

```bash
npm test                      # query builder tests
npx http-server -c-1 .        # then open http://localhost:8080
```

## Caveats

Assessments are the City's estimates for property tax, not market prices. Counts include condo units, parking stalls and storage units. The "current" dataset is the City's latest roll, and the historical dataset runs 2012 to 2025. Not affiliated with the City of Edmonton.

## Data licence

Contains information licensed under the Open Government Licence – City of Edmonton. Map data © OpenStreetMap contributors. Leaflet is BSD-2-Clause.

## License

Code: MIT
