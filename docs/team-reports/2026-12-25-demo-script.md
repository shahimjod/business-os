# Orbit demo script, Friday 2026-12-25

For the manager's meeting. About 12 minutes. It shows the CRM on this laptop with made-up data. Nothing is on the internet yet.

## Before the meeting

Do this 30 minutes early.

1. Start Docker Desktop.
2. Run these in PowerShell, in the project folder, one after another:

   ```powershell
   pnpm services:up
   ```

   ```powershell
   pnpm db:migrate
   ```

   ```powershell
   pnpm db:seed
   ```

   ```powershell
   pnpm db:seed:demo -- --reset
   ```

   ```powershell
   pnpm dev
   ```

   The demo seed prints the password once, unless you set `DEMO_PASSWORD` first. Keep it to yourself; do not write it into any document.
3. Open http://localhost:3000 in a desktop-width window and sign in as `demo-owner@orbit.local`.
4. Click through every page in the list below once. The first visit to a page is slow because the development server prepares it then.
5. Save a small CSV file for step 11, for example:

   ```csv
   Company,Domain,Industry
   Harbour Tea Traders,harbourtea.example,Food
   Lumen Print Studio,lumenprint.example,Printing
   Lumen Print Studio,lumenprint.example,Printing
   ```

   The third row repeats the second on purpose. Use this file once per reset: run the demo seed with `--reset` again after a rehearsal.
6. Close every other terminal, test run and AI agent session that uses this project. A demo reset from another window signs you out in the middle of the demo, and a second `pnpm dev` does not start while the first one runs.

## The demo

| # | Click | Say |
|---|---|---|
| 1 | **Home** | "This is the start of the day: companies, people and open deals, what changed in the last week, and my open tasks. Late tasks are marked." |
| 2 | **CRM > Overview** | "The pipeline by stage, won and lost deals, and deals per owner. The numbers come from the live data." |
| 3 | **Directory > Companies**, open the view **My companies**, then clear it and filter by industry | "Everyone can save their own views. What a person can change depends on their role." |
| 4 | Open a company, add a note | "Notes, tasks and changes appear in one timeline, so nobody has to ask what happened." |
| 5 | **CRM > Deals** (opens on the board), drag a deal to the next stage | "The move is saved at once and recorded. It also works with the keyboard only." |
| 6 | Open a deal, **New task**, save, tick it as done. It leaves the open list and stays in the timeline as Done | "Work stays attached to the deal." |
| 7 | **CRM > Tasks**, first **Calendar**, then **List** | "The same tasks by day, and as my own list." |
| 8 | Press **Ctrl+K**, type `Quartz`, press Enter | "Any company, person or deal is a few keys away." |
| 9 | **Directory > Companies**, then **Export** | "Customers can take their data out at any time. Each export is recorded." If you open the file: phone numbers start with an apostrophe on purpose. It stops a spreadsheet from running a cell as a formula, and the import removes it. |
| 10 | **Settings > Pipelines** | "Each customer sets up their own sales stages, without a developer." |
| 11 | **Directory > Companies**, then **Import**: choose the CSV file, check the matched columns and the preview, import | "Moving from a spreadsheet is a few clicks. Orbit found the repeated row and skips it." Stay on the page until it says the import is finished. |
| 12 | Sign out (icon at the top right), sign in as `demo-viewer@orbit.local`, open **Directory > Companies** | "A viewer can look but not change anything. Every customer's data is also separated inside the database itself." |

## If something goes wrong

- A step fails: go to the next number. The steps do not depend on each other, except that step 12 needs a new sign-in.
- The data looks wrong: stop the server with Ctrl+C, run the demo seed with `--reset` again (about a minute), then `pnpm dev`.
- Nothing loads: check that Docker Desktop is running, then run `pnpm services:up`.

## What is next

After Friday, to finish the CRM:

1. Filters on custom fields.
2. Finding and merging duplicate companies and people.
3. Custom fields on deals.
4. Faster search for large data sets.
5. A public API.

Then Phase 2, Finance.

## If they ask

- **Is it live?** No. It runs on this laptop. The staging server is postponed, and everything stays free until launch.
- **Is it finished?** No. The CRM is the first of the planned modules. Finance, HR, Projects, Inventory, Support, Marketing and the rest are on the roadmap.
- **Is it tested?** Automated tests run on every change, and each change gets a separate review before it is merged.
