# uk-business-mcp: launch drafts

Post these only after (1) the repo is public and (2) both npm packages are published. The figures below are real: they come from the register snapshot downloaded on 2 December 2026, in [dataset/snapshots/2026-12-02/report.md](../dataset/snapshots/2026-12-02/report.md). If you post after the next weekly register update, rerun `node dataset/build.mjs --in <csvs> --out dataset/out --regions` and check the numbers again. The only blanks left are the recipient's name in the press pitch and your signature.

## Order and timing

1. Publish to npm, then list the server in the MCP registry (`mcp-publisher publish` from packages/mcp, which uses server.json).
2. Open pull requests to add it to punkpeye/awesome-mcp-servers and to the UK/government-data sections of other awesome lists. Glama and Smithery pick up public MCP servers from GitHub and npm. Check that they have.
3. Post Show HN on a Tuesday to Thursday, around 3 to 4 pm UK time.
4. On the same day, post to r/mcp and r/ClaudeAI. Wait one to two days, then post to r/UKBusiness or r/logistics with the data angle and no promotion.
5. Post on LinkedIn the same week.
6. Pitch the dataset report to trade press about a week later.

Keep evidence for the application as you go: screenshots of directory listings, npm download graphs, GitHub stars and forks with dates, issues and pull requests from people you don't know, and any article that mentions the project.

---

## Show HN

**Title:** Show HN: An MCP server for the UK's haulage operator register and Companies House

**Body:**

Every GB business that runs goods vehicles over 3.5 tonnes needs an operator licence. The government publishes the register as open data, and it includes the number of vehicles each operator is authorised to run. No other free UK dataset gives fleet sizes, but the register is a set of CSVs that almost nobody uses.

I build dispatch software for small UK courier firms. I kept joining this register to Companies House by hand to answer questions like "how many 2 to 10 truck firms are there near Leeds, and which of them are behind on their filings?". So I made an MCP server for it. You can now ask Claude or Cursor these questions directly.

What it does:
- Operator licence search and stats: fleet size bands, traffic areas, postcode areas
- Companies House search, profiles with filing health, and officers (it leaves out dates of birth)
- Postcode lookups and distances via postcodes.io
- HMRC "Check a UK VAT number"
- Offline validation of postcodes, VAT check digits and company numbers, also published as a zero-dependency npm package

One detail that surprised me: the export repeats each licence once per director, partner and transport manager, so its 179,920 rows are really 69,038 licences. A naive count overstates the market by about 2.6 times. Joining to Companies House also needs care: a few hundred company numbers are missing leading zeros or have lowercase prefixes, and some are mutual society numbers that Companies House does not hold.

From the 2 December 2026 snapshot: 33,341 valid standard goods licences, and 76.2% of them authorise between 1 and 10 vehicles.

MIT licensed. Feedback is very welcome, especially from anyone who has used the register before.

https://github.com/muhammadmateen1996/uk-business-mcp

---

## r/mcp and r/ClaudeAI

**Title:** I built an MCP server for UK business data: Companies House, the haulage operator register (with fleet sizes), postcodes and VAT

**Body:** Use a short version of the Show HN text. Add one screenshot of Claude answering "How many standard-licence operators in the North West run 2 to 10 vehicles?" and the install line:

`claude mcp add uk-business -e COMPANIES_HOUSE_API_KEY=... -- npx -y uk-business-mcp`

---

## r/UKBusiness or r/logistics (data angle, no product pitch)

**Title:** What the government's operator licence register says about UK haulage: 76% of licensed hauliers are authorised for 10 vehicles or fewer

**Body:**

I cleaned up the Traffic Commissioners' operator licence register (the open data for every GB business licensed to run goods vehicles over 3.5 tonnes) and looked at the snapshot from 2 December 2026. A few things stood out:

- There are 33,341 valid standard licences, the kind you need to carry other people's goods for hire.
- 76.2% of them authorise between 1 and 10 vehicles, and 57.6% authorise 5 or fewer. The median is 4.
- The 554 licences authorised for more than 100 vehicles (1.7% of licences) hold 31.2% of all authorised vehicles. The 1 to 10 vehicle firms hold 22.0%.
- By where the operating centre is, the South East (4,171), West Midlands (4,098) and East of England (4,038) each have about 12% of licences. London has only 1,423 (4.3%).

Caveats: vans under 3.5 tonnes don't need a licence, so most small same-day couriers aren't in this data at all. "Authorised" is a ceiling, not the number of vehicles actually running. Northern Ireland is licensed separately.

The cleaned dataset (one row per licence) and the method are here: https://github.com/muhammadmateen1996/uk-business-mcp/tree/main/dataset

---

## LinkedIn

I've open-sourced a tool I built while working on Lodway, my dispatch software for small UK courier firms.

The GB operator licence register lists every business licensed to run goods vehicles over 3.5 tonnes, along with how many vehicles each is authorised to run. It's free government data, but it's a pile of CSVs that is hard to use.

uk-business-mcp lets AI assistants like Claude search that register, join it to Companies House, look up postcodes and check VAT numbers. You can ask it things like "how many small hauliers are there in the North West, and which of them are behind on their filings?"

A few numbers from the first snapshot:
• 33,341 valid standard goods vehicle licences in Great Britain
• 76.2% authorise between 1 and 10 vehicles
• The 1.7% of licences with more than 100 vehicles hold 31.2% of all authorised vehicles
• The South East, West Midlands and East of England each have about 12% of licences. London has 4.3%

The code is MIT licensed and the dataset is open. Links are in the comments.

#opensource #logistics #MCP #UKtech

---

## Trade press pitch (Motor Transport, Parcel and Postal Technology International, Courier Exchange blog)

**Subject:** New open data: 76% of UK licensed hauliers are authorised for 10 vehicles or fewer

Hi [name],

I've analysed the Traffic Commissioners' operator licence register (snapshot of 2 December 2026) and published the cleaned dataset and method openly. A few findings that may interest your readers:

- Of 33,341 valid standard goods licences, 76.2% authorise between 1 and 10 vehicles. The median is 4.
- The 554 licences authorised for more than 100 vehicles (1.7%) hold 31.2% of all authorised vehicles.
- By operating centre, the South East, West Midlands and East of England each have about 12% of licences, while London has 4.3%.

Everything is reproducible from the public register: https://github.com/muhammadmateen1996/uk-business-mcp/blob/main/dataset/snapshots/2026-12-02/report.md. I'm happy to share regional cuts, or to repeat the analysis each quarter so you can track how things change.

[Your name]
Founder, Lodway
