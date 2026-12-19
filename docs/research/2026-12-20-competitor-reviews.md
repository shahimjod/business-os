# Competitor reviews: what users like and dislike (Zoho, HubSpot, Salesforce, Odoo, Pipedrive, Freshsales, monday CRM, Attio, Twenty)

Date: 2026-12-20 (research run 2026-12-19). Author: architect-researcher. Status: research note. Nothing here changes architecture. Where a finding implies a scope or roadmap change, it is marked NEEDS USER APPROVAL.

## How to read this note

- `[Sn]` points to the numbered source list in section 6. Every claim has at least one source.
- **Spread** labels: **many** = 4 or more independent sources, or an aggregate theme count of 40+ reviews; **a few** = 2 to 3 sources; **one** = a single source.
- **Fact** = what a source says (paraphrased). **Inference** = my reading, labelled as such.
- Method limits (important):
  - Reddit refused this agent outright (search and fetch both blocked). There is **no Reddit evidence** in this note.
  - G2 and Capterra pages returned HTTP 403 on direct fetch. Their review counts and theme counts come from search-engine snapshots of those pages. Counts drift between snapshots; treat them as approximate.
  - Hacker News comments come from the public Algolia HN API, filtered to 2024 onward.
  - Several sources are competitors of the product they criticise (Nutshell, Capsule, Close, eesel, 11x, Teamgate). They are flagged where used.

---

## 1. Summary: the 10 most important findings for Orbit

1. **Ease of use is the second biggest reason teams switch CRM** (26.7% of switch-reason mentions), just behind capability fit (30.9%); price is third (14.6%) [S78]. Fact.
2. **Small businesses switch CRM most often** (29.5% of small-business reviewers changed product vs 23.0% of enterprise). Small businesses mostly moved to monday CRM and Attio, the "simple, visual, flexible" products [S78]. Fact.
3. **Zoho's core weakness is UX, not features**: interface design, buried menus, slowness and learning curve recur across G2, Capterra, TrustRadius and HN (spread: many) [S1][S2][S16][S17][S21].
4. **Zoho One is bundled, not integrated**: each app has a different UI, data is not shared automatically, and the same object behaves differently across apps (Quotes vs Estimates) (spread: many) [S6][S8][S9][S10].
5. **The CRM-to-invoice handoff is broken in both cheap "suites"**: Zoho has no direct sync of native CRM quotes/invoices into Books [S11]; HubSpot's QuickBooks sync averages 2.1/5 with 41% one-star [S31]. A buyer's wishlist for a new CRM was quotes/invoicing and deal documents [S62] (spread: many).
6. **Pricing pain is about surprises and gating, not list price**: seat-model migrations, contact-tier auto-upgrades, features in higher tiers, paid add-ons (spread: many) [S25][S27][S28][S56][S61][S63].
7. **Reporting is the most common functional gap in the simpler CRMs** (Pipedrive, Attio, Freshsales, monday) and pushes Zoho users into a separate BI product (spread: many) [S13][S57][S60][S63][S66].
8. **Support quality is the most repeated non-UX complaint for Zoho and Odoo** (spread: many) [S1][S6][S15][S47][S49].
9. **AI: users value admin removal (summaries, follow-up tasks, auto-fill); they distrust output they must double-check and metered pricing.** Adoption is low: 38% enabled AI in their CRM, 17% use more than two features [S80]. Forrester saw little Agentforce adoption in customer conversations [S41] (spread: a few to many).
10. **Data model and speed are differentiators users notice**: Attio is praised for being a database with workflows on top [S35]; slow record navigation is a top complaint for Pipedrive, Salesforce and Zoho [S1][S35][S45].

---

## 2. Per product

### 2.1 Zoho CRM (main focus)

Ratings snapshot: G2 about 4.1/5 from about 2,940 reviews; Capterra about 4.3 from about 6,970 reviews, customer service 4.1 [S1][S2].

**Liked**
- Design: some reviewers call the UI pleasing and the newer UI an improvement over the old one (spread: a few) [S1][S2]. The 2024 "Next Gen UI" moved navigation from a top tab bar to a **left vertical sidebar with shortcuts and folders**, and added Chart, Grid, Timeline and Split views, an Interactions tab and dark mode [S3][S4]. Each user can revert to the old UI individually [S3].
- Modules: very broad. Canvas lets admins design list and record presentation (custom list, tile, table) and share it by role [S5]. Kanban groups records by any field [S5].
- Product: price/value versus HubSpot and Salesforce (spread: many) [S21][S22][S24]. Customizability is the main reason people pick it over HubSpot [S21][S24].

**Disliked**
- Design: G2 theme "Poor Interface Design" (about 49 reviews in one snapshot); features buried in different menus; less intuitive than HubSpot (spread: many) [S1][S2][S21]. HN: Zoho is "a lot of settings in settings" [S17]. Slow loading (spread: a few) [S1].
- Modules: native CRM reports suit sales tracking, but Zoho itself steers cross-functional reporting and forecasting to Zoho Analytics, a separate product [S13]. The mobile app lacks desktop parity: layout rules, call recording, Books modules, Creator related lists (spread: a few, community threads) [S14][S2].
- Product: support is inconsistent and worse for non-premium tiers (G2 support theme about 67 reviews; TechRadar 2026 lists it as a con) (spread: many) [S1][S2][S15]. Bugs that stay unfixed (spread: a few) [S16][S6]. Learning curve: one TrustRadius reviewer moved from Zoho to HubSpot because the team could not learn it [S21].

**Signal from Zoho's own product line**: Zoho sells **Bigin**, a pipeline-centric simple CRM, because many small businesses do not need full Zoho CRM [S18][S19]. Among switchers, Bigin scored 9.31 on G2's 0–10 recommendation scale, above every large CRM (small sample, n=39) [S78]. Inference: Zoho's own data says the small-business buyer wants less, not more.

### 2.2 Zoho One (suite)

**Liked**: one price for 40+ apps; cost-effective for small teams (spread: many) [S6][S7]. Some users say data flows between apps without third-party tools [S10].

**Disliked**
- Design: every app has a different UI; one forum user calls using the apps "a nightmare" (spread: a few) [S9][S10].
- Modules: integration between apps is not automatic; contacts and domains are not shared by default; event subscriptions are incomplete across modules (spread: many) [S6][S8][S9][S10]. A Gartner reviewer (Feb 2026) says Quotes in CRM and Books behave differently and get relabelled "Estimates" [S8]. Some apps are shallower than specialist tools [S7].
- Product: support is the most common complaint (Capterra customer service 3.6 on one page) [S6]; no SSO group linking; extra licences needed for client or support-staff access [S6].

### 2.3 HubSpot

**Liked**: easiest of the big CRMs to adopt; fast onboarding; clean UI (spread: many) [S23][S25][S26]. G2 ease of use 8.7 vs Zoho 8.3 [S23]. The Breeze assistant is useful for CRM-scoped tasks like thread summaries and follow-up task creation (competitor-written source) [S33].

**Disliked**
- Design: reporting called limited and inflexible on Capterra [S26]. Attribution and campaign tracking UX poor enough that one user exported CSVs to Excel and Python [S35].
- Modules: QuickBooks sync rated 2.1/5 (101 ratings, 41% one-star). Failures come from email mismatch, unique display names, edits made in QuickBooks and revenue-recognition settings; invoices are not associated with contacts (spread: a few sources, one aggregate of 101 ratings) [S30][S31][S32].
- Product: cost rises fast with seats and features; about 1 in 10 G2 reviewers mention pricing (spread: many) [S25][S26][S29]. A seat-model migration removed edit access from 30%+ of one account's users unless they paid more [S27]. Contact tiers auto-upgrade: HubSpot's own guide shows 2,000 to 2,001 contacts moves the account to the next tier [S28]. Export limits on lower tiers are cited as lock-in (third-party ToS site; competitors repeat it) [S36]. Misconfigured setups make people hate it [S35]. AI agents run on monthly credits that expire [S34].

### 2.4 Salesforce (Sales Cloud, now Agentforce Sales)

**Liked**: tailor almost anything (fields, workflows, reports); AppExchange; G2 about 4.4 from about 25,500 reviews [S37]. An HN commenter says its hosted programming layer (Apex) is why it wins [S46].

**Disliked**
- Design: Lightning looks better but does not operate better; more clicks to reach account data; too much for a small shop (spread: a few) [S38][S39]. HN: opening five Salesforce tabs locks them all up [S45]; it still feels heavy [S35].
- Product: steep learning curve and poor mobile UX are G2's most frequent dislikes [S37]; small businesses often need a consultant [S39]. 53% of surveyed Salesforce developers say it is getting more complex [S40]. Commercial terms disliked [S35].
- AI: Agentforce complaints are cost, setup effort, dependence on Data Cloud, accuracy and consumption pricing; Forrester saw little adoption (spread: many) [S41][S42][S43][S44].

### 2.5 Odoo

**Liked**: modular; start with only the modules you need; covers CRM, accounting, inventory, e-commerce and projects in one place; intuitive once learned (spread: many) [S47][S48]. HN: easy to navigate [S53]; supports PEPPOL e-invoicing at fair prices [S55].

**Disliked**
- Design: one HN builder says each app feels like "a cookie cutter CRUD implementation" (one) [S53]. Inference: consistent but shallow.
- Modules: security roles hard to configure, permissions overlap [S47]; invoice templates edited without preview [S52].
- Product: implementation is the biggest complaint. The low price sets wrong expectations; reviewers report year-long projects, multiple partners and rework (spread: many) [S48][S49][S50]. Upgrading customised instances is painful; Studio and other features are locked to the cloud edition (spread: a few) [S51][S52][S54]. Slow support and outdated tutorials (spread: a few) [S49][S50]. Capterra customer service 3.9, ease of use 4.0 [S47]. Note: ventor.tech sells Odoo services [S50].

### 2.6 Pipedrive

**Liked**: easy to learn, visual pipeline, quick onboarding; Capterra customer service 4.4 (spread: many) [S56][S58]. Team-wide BCC-to-CRM email capture is valued [S89].

**Disliked**
- Design: dated interface (spread: a few) [S56]. HN: "impossibly slow and antiquated" record navigation (one, detailed) [S35]; another HN user calls it horrible [S59].
- Modules: reporting is the most common complaint, e.g. filter limits per report (spread: many) [S56][S57]. A person cannot link to multiple organizations; custom-object limits; weak for inventory and advanced pricing [S57].
- Product: add-ons needed for full value; pricey for small teams (spread: a few) [S56].

### 2.7 Freshsales (Freshworks CRM)

**Liked**: intuitive design, responsive support (G2 4.5 from about 1,234 reviews) [S60].

**Disliked**: missing features including reporting (about 47 G2 reviews), limited customization (about 21), finicky integrations, support (about 20) [S60]. Most features sit in higher plans; bugs in basic functions; no campaign management (spread: a few) [S61]. One buyer chose it as a compromise after HubSpot and Salesforce quoted about 2% of ARR per year [S62].

### 2.8 monday CRM

**Liked**: ease of use (about 190–205 G2 mentions), very visual, customisable boards, little training needed (spread: many) [S63][S64]. Most-chosen destination among switchers overall (12.1%) and among small businesses (11.9%) [S78].

**Disliked**: missing calling, texting, formulas and automation depth (about 62–82 G2 mentions); every user needs a paid seat; integrations need manual setup (spread: many) [S63][S64]. No bi-directional sync or custom field mapping on some integrations [S65]. Weak mobile; can overwhelm small teams (spread: a few) [S64].

### 2.9 Attio

**Liked**: ease of use is the top G2 theme (about 75 reviews); flexible custom objects; feels like a real database with workflows (spread: many) [S66][S67][S35]. Second most-chosen destination for small businesses (10.6%) [S78]. One HN commenter calls it better than every American CRM at early stage [S70].

**Disliked**: reporting immature or frustrating (spread: many) [S66][S68]. Missing automation and integrations, e.g. LinkedIn inbox [S66][S69]. Plan limits push upgrades; workflow credits burn fast; sequence caps (spread: a few; Capsule and Close are competitors) [S68][S69]. HN: Attio and Twenty are weak at letting an AI agent act on records (one) [S71].

### 2.10 Twenty (open source)

**Liked**: modern, less bloated than Salesforce; easy setup; customisation; REST API and webhooks (spread: a few) [S73][S74][S62]. 20,000 GitHub stars and 300+ contributors by Nov 2024 [S75]. A buyer praised it as an open-source CRM not designed like the 2000s [S62].

**Disliked**: felt alpha in 2024 (one) [S73]. Object-schema management UI clunky, acknowledged by a commenter who appears to work on it (one) [S77]. Thin integration ecosystem, no mobile app per a 2026 review, self-hosting burden (spread: a few; review sites of mixed quality) [S76]. HN skeptic: you need a hosted programming layer to compete with Salesforce [S46].

---

## 3. Cross-product patterns

### 3.1 UX and design pain

| Pain | Products | Spread | Sources |
|---|---|---|---|
| Navigation: features buried, settings inside settings, too many clicks | Zoho, Salesforce | many | [S1][S17][S38][S39] |
| Speed: slow loads, slow record-to-record navigation, tabs freezing | Zoho, Pipedrive, Salesforce | a few | [S1][S35][S45] |
| Density and overwhelm: too much on screen for small teams | Salesforce, monday, HubSpot | a few | [S39][S64][S26] |
| Customization pain: needs an admin or consultant; misconfiguration ruins it | Salesforce, HubSpot, Odoo | many | [S35][S37][S39][S50] |
| Mobile: missing desktop features, layout rules not applied, no app | Zoho, Salesforce, monday, Twenty | many | [S2][S14][S37][S64][S76] |
| Learning curve | Zoho, Salesforce, Odoo, monday, Freshsales | many | [S1][S21][S37][S47][S60][S63] |
| Inconsistent apps inside one suite | Zoho One | many | [S8][S9][S10] |

Inference: "simple" wins switchers, but simple products (Pipedrive, Attio, monday) then lose on reporting and depth. The open gap is a product that stays simple on the surface and has depth underneath.

### 3.2 Missing or weak modules and integrations

- **Reporting and analytics inside the CRM**: top functional gap in Pipedrive, Attio, Freshsales, monday; Zoho offloads it to a separate product (spread: many) [S13][S56][S57][S60][S63][S66].
- **CRM to quote to invoice to payment**: broken or bolted on in Zoho and HubSpot; requested by buyers of lighter CRMs (spread: many) [S8][S11][S12][S30][S31][S32][S62].
- **Calling, SMS, email sequences inside the CRM**: missing in monday; capped in Attio; mobile call tracking missing in Zoho (spread: a few) [S14][S63][S69].
- **Depth of native integrations** (two-way sync, field mapping): monday, Freshsales, Attio, Zoho One (spread: many) [S6][S60][S65][S69].
- **Data model flexibility**: a person in multiple organizations, custom objects (missing in Pipedrive) [S57]; praised where present (Attio, Twenty) [S66][S73].
- **Document generation on deals** (proposals, NDAs) (one) [S62].
- **E-invoicing compliance** (PEPPOL) cited as a reason to pick Odoo (one) [S55].
- Context on app sprawl: Sage reports 52 tools per average UK SME [S83]; SMBs use about five HR systems, half overlapping [S84].

### 3.3 Pricing and packaging

- Per-seat cost scaling; every user needs a paid seat (HubSpot, monday, Pipedrive, Salesforce) (spread: many) [S25][S37][S56][S63][S78].
- Feature gating: key features only in higher tiers (HubSpot, Freshsales, Attio) (spread: many) [S25][S61][S69].
- Surprise bills: contact-tier auto-upgrades, seat-model migrations (HubSpot) (spread: a few) [S27][S28][S29].
- Paid add-ons needed for full value (Pipedrive, monday) (spread: a few) [S56][S64].
- Consumption or credit pricing for AI (HubSpot credits expire monthly; Agentforce per conversation with overage) (spread: a few) [S34][S42][S43].
- Implementation cost hidden behind a low licence price (Odoo, Salesforce) (spread: many) [S39][S50].
- Price was 37% of written switch reasons in marketing and advertising firms [S78].

### 3.4 Data, migration and lock-in

- Exports that are incomplete or need heavy reformatting; attachments and automations left behind (spread: a few; vendor blogs) [S85][S86].
- HubSpot lower-tier export limits cited as lock-in (third-party site; competitors repeat it) [S36].
- Odoo: customised upgrades are painful; custom modules need migrating every version (spread: a few) [S52][S54].
- Dashboards often need rebuilding after a move [S78].
- Counter-evidence: 57% of switchers went live in under a month and 77.6% did it in-house [S78]. Inference: switching cost is lower than vendors imply for small businesses, so a strong importer is a real acquisition lever.

### 3.5 AI: useful versus gimmick

Useful (evidence):
- Admin removal: thread summaries and follow-up task creation on a record (HubSpot Breeze; competitor-written source) [S33]; lead auto-fill and predictions (Zoho Zia; small sample of 27 G2 reviews) [S20].
- Impact rises with breadth of use: 2.6 vs 1.9 on a 0–3 scale, n=247 [S81].

Gimmick or friction (evidence):
- Low adoption: 38% enabled AI in their CRM; 17% use more than two features [S80].
- Output must be double-checked; messy CRM data limits value (spread: a few) [S79][S82].
- Agentforce: accuracy, cost, data readiness, little adoption (spread: many) [S41][S42][S43][S44].
- Agents in modern CRMs cannot reliably act on records (HN, one) [S71].
- No independent survey rates individual AI features. G2's AI report gives only aggregates, mostly vendor data [S79].

Inference: AI that works on clean, structured data the product already owns (timeline, invoices, tasks) and acts with a reviewable audit trail is credible. Chat bolted onto messy data with metered pricing is not.

---

## 4. Zoho CRM UI specifically

### 4.1 Patterns worth borrowing structurally

| Pattern | Evidence |
|---|---|
| Left vertical sidebar with module shortcuts and user folders (Zoho moved here from top tabs in 2024) | [S3][S4] |
| Several views per module: list, Kanban by any field, chart, grid, timeline, split view | [S4][S5] |
| Record timeline and Interactions tab on the record page | [S4] |
| Admin-designed list and record layouts (Canvas), shareable by role | [S5] |
| Per-user opt-out during a UI transition | [S3] |
| Dark mode | [S4] |
| Deep customisation (fields, layouts) is why buyers pick Zoho over HubSpot | [S21][S24] |

### 4.2 Patterns to avoid

| Anti-pattern | Evidence | Spread |
|---|---|---|
| Features and settings buried in nested menus | [S1][S17] | many |
| Slow page loads | [S1] | a few |
| Different UI and object meaning per app in the suite (Quotes vs Estimates) | [S8][S9][S10] | many |
| Reports too weak, so users need a separate analytics app | [S13] | a few |
| Mobile without desktop layout-rule parity | [S14] | a few |
| Steep learning curve for first-time users | [S1][S2][S21] | many |
| Hard caps on personal views (3 Canvas views per module per licence) | [S5] | one (Zoho doc) |

Inference: borrow Zoho's information architecture (sidebar, module views, record page with related lists and timeline), not its density or settings sprawl. HubSpot's ease-of-use score [S23] is the bar to beat.

---

## 5. Opportunities for Orbit (ranked)

Each item gives evidence, then inference. Items marked NEEDS USER APPROVAL would change roadmap order, scope or pricing policy. Roadmap reference: `docs/01-vision-research-recommendations.md` section 6.

1. **One consistent UI and one data model across every module.**
   Evidence: Zoho One's main complaint is per-app UI and semantics [S8][S9][S10]; Odoo is praised for easy navigation [S53].
   Inference: Orbit's single shell and shared kernel already aim at this. Protect it with design-system rules in every future module: one record page pattern, one list/view model, one timeline. Cost: discipline only; no new scope.

2. **A CRM that is simple on the surface and fast.**
   Evidence: ease of use is 26.7% of switch reasons; small businesses switch most and go to monday and Attio [S78]; slowness complaints [S1][S35][S45].
   Inference: set and test performance budgets for list and record pages; keyboard search (an HN builder's target: "/" to search, any contact in 2 clicks [S53]); progressive disclosure instead of Zoho-style menu depth. Touches Phase 1 UI tasks.

3. **Native quote to invoice to payment from the deal, with no sync layer.**
   Evidence: Zoho has no direct native sync [S11][S12]; HubSpot-QuickBooks sync rated 2.1/5 [S31]; buyer wishlist [S62].
   Inference: this is the **most underserved cross-module gap**, because both low-cost leaders fail there, and it is already Orbit's Phase 2. NEEDS USER APPROVAL only if you want to pull a minimal "quote from deal, invoice, Stripe payment" slice forward into the CRM phase.

4. **Built-in reporting good enough to never need a BI add-on.**
   Evidence: reporting is the top gap for Pipedrive, Attio, Freshsales and monday, and Zoho offloads it [S13][S56][S57][S60][S63][S66].
   Inference: ship saved views, grouped counts, pipeline and forecast charts (and AR aging in Finance) as first-class parts of each module, not later.

5. **Honest, flat pricing with no surprise tiers.**
   Evidence: auto-upgrades, seat migrations, feature gating, expiring credits [S27][S28][S34][S61][S69].
   Inference: per-module plans are already decided; avoid contact-count tiers and expiring AI credits; publish limits. NEEDS USER APPROVAL for any pricing policy.

6. **Data portability as a selling point.**
   Evidence: export lock-in complaints [S36][S85][S86]; switching is fast for small firms [S78].
   Inference: strong CSV import (Phase 1) plus full tenant export (already decided), including attachments and custom fields. Market it.

7. **AI that acts on clean records with a review trail, billed predictably.**
   Evidence: [S33][S41][S71][S80][S81].
   Inference: Phase 3 scope (summaries, drafts, semantic search) matches what users value. Keep autonomous agents for the review-queue phase.

8. **Mobile parity for field reps** (layouts, calls, related lists).
   Evidence: [S14][S37][S64][S76].
   Inference: responsive web first; a native app is not justified yet. NEEDS USER APPROVAL if a native mobile app is wanted.

9. **Support quality as a differentiator.**
   Evidence: Zoho and Odoo support complaints [S1][S6][S15][S49].
   Inference: mostly a business decision; in-app help and clear error messages reduce support load.

10. **Configuration without consultants.**
    Evidence: Salesforce and Odoo implementation pain [S39][S50]; switchers want non-technical users to change processes [S78].
    Inference: custom fields and saved views (Phase 1) must be safe for non-technical admins; the workflow builder (Phase 6) must not need a developer.

**Most underserved module, and most likely switch trigger** (inference from the evidence above):
- Users switch on **CRM** most. It is where churn is measured (29.5% of small-business CRM reviewers changed product), and ease of use is a top reason [S78].
- The most underserved area is the **CRM-to-finance bridge**: quotes, invoices and payments tied to the deal and contact. Both low-cost suites (Zoho, HubSpot plus QuickBooks) fail there [S8][S11][S31].
- Winning combination for Orbit: a Phase 1 CRM that is faster and simpler than Zoho, followed quickly by Phase 2 invoicing that needs no sync.

---

## 6. Sources

Zoho
- [S1] G2, Zoho CRM reviews: https://www.g2.com/products/zoho-crm/reviews (also ?page=3, ?page=4, ?page=5)
- [S2] Capterra, Zoho CRM reviews: https://www.capterra.com/p/155928/Zoho-CRM/reviews/
- [S3] Zoho KB, Next Gen UI 2024 FAQ: https://help.zoho.com/portal/en/kb/crm/using-crm-for-everyone/next-gen-ui/articles/faqs-transitioning-to-the-next-gen-ui-2024
- [S4] Zoho community, Introducing Zoho CRM for Everyone: https://help.zoho.com/portal/hi/community/topic/introducing-zoho-crm-for-everyone-a-reimagined-ui-next-gen-ask-zia-timeline-view-and-more?page=1
- [S5] Zoho KB, Canvas view: https://help.zoho.com/portal/kb/articles/canvas-view
- [S6] Capterra, Zoho One reviews: https://www.capterra.com/p/166175/Zoho-One/reviews/
- [S7] GetApp, Zoho One reviews: https://www.getapp.com/operations-management-software/a/zoho-one/reviews/
- [S8] Gartner Peer Insights, Zoho One: https://www.gartner.com/reviews/market/cloud-based-erp-for-us-local-government/vendor/zoho/product/zoho-one
- [S9] Zoho community, feedback after 35-day trial: https://help.zoho.com/portal/hi/community/topic/overall-feedback-after-35-days-of-trial-period-with-lots-of-ups-and-downs?page=1
- [S10] Zoho community, Zoho One automatic integration: https://help.zoho.com/portal/en/community/topic/zoho-one-automatic-integration?page=4
- [S11] Zoho Books KB, sync invoices with CRM: https://www.zoho.com/en-sg/books/kb/integrations/sync-invoices-crm.md
- [S12] Zoho community, CRM Quotes to Books: https://help.zoho.com/portal/en/community/topic/how-to-sync-zoho-crm-quotes-with-zoho-books-finance-estimates-or-quotes?page=25
- [S13] Zoho One guide, reports and dashboards: https://www.zoho.com/one/guides/reportsanddashboards.html
- [S14] Zoho community, CRM mobile app gaps: https://help.zoho.com/portal/en-gb/community/topic/zoho-crm-mobile-app-call-tracking-recording-custom-moduels-working-offline?page=3
- [S15] TechRadar, Zoho CRM review 2026: https://www.techradar.com/reviews/zoho-crm
- [S16] Hacker News comment (2026-12-18): https://news.ycombinator.com/item?id=50946270
- [S17] Hacker News comment (2026-11-20): https://news.ycombinator.com/item?id=50575348
- [S18] Capterra, Bigin by Zoho CRM reviews: https://www.capterra.com/p/204998/Bigin-by-Zoho-CRM/reviews/
- [S19] TechRadar, Zoho Bigin review: https://www.techradar.com/reviews/zoho-bigin
- [S20] G2, Zoho Zia reviews: https://g2.com/products/zoho-zia/reviews
- [S21] TrustRadius, HubSpot CRM vs Zoho CRM: https://www.trustradius.com/compare-products/hubspot-crm-vs-zoho-crm
- [S22] Capterra, HubSpot CRM vs Zoho CRM: https://www.capterra.com/resources/hubspot-crm-vs-zoho-crm/
- [S23] G2, Zoho CRM vs HubSpot: https://www.g2.com/compare/zoho-crm-vs-hubspot-crm
- [S24] Zapier, HubSpot vs Zoho: https://zapier.com/blog/hubspot-vs-zoho/

HubSpot
- [S25] G2 Learn, Is HubSpot worth it (Oct 2025): https://learn.g2.com/is-hubspot-worth-it
- [S26] Capterra, HubSpot CRM: https://capterra.com/p/152373/HubSpot-CRM
- [S27] HubSpot Community, seat-based pricing model: https://community.hubspot.com/t/seat-based-pricing-model/119123
- [S28] HubSpot blog, Marketing Hub pricing: https://blog.hubspot.com/marketing/hubspot-marketing-hub-pricing
- [S29] Trustpilot, HubSpot: https://uk.trustpilot.com/review/hubspot.com?page=6
- [S30] HubSpot KB, troubleshoot QuickBooks Online sync: https://knowledge.hubspot.com/integrations/troubleshoot-the-quickbooks-online-data-sync-integration
- [S31] HubSpot Marketplace, QuickBooks data sync listing: https://ecosystem.hubspot.com/marketplace/listing/quickbooks-data-sync
- [S32] HubSpot Community, contact-invoice association issue: https://community.hubspot.com/t5/HubSpot-Native-Apps/Issue-with-Contact-Invoice-Association-in-QuickBooks-amp-HubSpot/td-p/1042889
- [S33] eesel (competitor), HubSpot Breeze AI review: https://www.eesel.ai/blog/hubspot-breeze-ai-review
- [S34] HubSpot, AI credits: https://www.hubspot.com/products/artificial-intelligence/credits
- [S35] Hacker News comment (2024-06-12): https://news.ycombinator.com/item?id=40662606
- [S36] terms.law ToS Watchdog, HubSpot: https://terms.law/ToS-Watchdog/crm-platforms/hubspot/

Salesforce
- [S37] G2, Agentforce Sales (formerly Sales Cloud): https://g2.com/products/salesforce-sales-cloud/reviews
- [S38] TechTarget, Lightning UI fully baked?: https://www.techtarget.com/enterprise-software/tip/Despite-spruce-up-is-the-Salesforce-Lightning-UI-fully-baked
- [S39] PeerSpot (IT Central Station), Salesforce Platform room for improvement: https://www.itcentralstation.com/products/salesforce-platform-room-for-improvement
- [S40] Salesforce Ben, developer survey on complexity: https://www.salesforceben.com/is-salesforce-getting-too-complicated-heres-what-our-developer-survey-reveals/
- [S41] Forrester, Salesforce dreams of the agentic enterprise: https://www.forrester.com/blogs/salesforce-dreams-of-the-agentic-enterprise
- [S42] Salesforce Ben, why customers aren't sold on Agentforce: https://www.salesforceben.com/why-salesforce-customers-still-arent-sold-on-agentforce/
- [S43] CIO, Agentforce maturity questioned (KeyBanc): https://cio.com/article/4198127/salesforces-agentforce-product-maturity-questioned-as-keybanc-cites-weak-customer-traction.html
- [S44] G2, Salesforce Agentforce reviews: https://g2.com/products/salesforce-agentforce/reviews?page=3
- [S45] Hacker News comment (2026-05-12): https://news.ycombinator.com/item?id=48115845
- [S46] Hacker News comment (2024-06-12): https://news.ycombinator.com/item?id=40664029

Odoo
- [S47] Capterra, Odoo reviews: https://capterra.com/p/135618/Odoo/reviews/
- [S48] G2, Odoo reviews: https://www.g2.com/products/odoo/reviews
- [S49] Trustpilot, Odoo: https://uk.trustpilot.com/review/odoo.com?page=7
- [S50] ventor.tech (Odoo services vendor), why Odoo failed for you: https://ventor.tech/odoo/why-odoo-works-for-thousands-but-failed-for-you
- [S51] Odoo forum, support, customization and upgrade concerns: https://www.odoo.com/hi_IN/forum/help-1/serious-concerns-about-odoo-support-quality-customization-handling-upgrade-limitations-requesting-management-attention-291246
- [S52] Hacker News comment (2026-04-27): https://news.ycombinator.com/item?id=47916231
- [S53] Hacker News comment (2026-11-11): https://news.ycombinator.com/item?id=50455515
- [S54] Hacker News comment (2026-07-08): https://news.ycombinator.com/item?id=48830261
- [S55] Hacker News comment (2026-11-09): https://news.ycombinator.com/item?id=50422653

Pipedrive
- [S56] Capterra, Pipedrive reviews: https://www.capterra.com/p/132666/pipedrive/reviews
- [S57] G2, Pipedrive review 11530288: https://www.g2.com/products/pipedrive/reviews/pipedrive-review-11530288
- [S58] Close (competitor), Pipedrive review: https://close.com/crm-reviews/pipedrive
- [S59] Hacker News comment (2026-12-06): https://news.ycombinator.com/item?id=50783382

Freshsales
- [S60] G2, Freshsales reviews: https://www.g2.com/products/Freshsales/reviews
- [S61] Capterra, Freshsales reviews: https://www.capterra.com/p/155563/Freshsales/reviews/
- [S62] Hacker News comment (2024-06-13): https://news.ycombinator.com/item?id=40665269

monday CRM
- [S63] G2, monday CRM reviews: https://www.g2.com/products/monday-crm/reviews
- [S64] Capterra, monday CRM reviews: https://www.capterra.com/p/245800/Monday-CRM/reviews/
- [S65] TechRadar, monday sales CRM review: https://www.techradar.com/reviews/monday-sales-crm-review

Attio
- [S66] G2, Attio reviews: https://www.g2.com/products/attio/reviews
- [S67] TechRadar, Attio CRM review: https://www.techradar.com/pro/software-services/attio-crm-review
- [S68] Close (competitor), Attio review: https://close.com/compare/attio/review
- [S69] Capsule (competitor), Attio alternatives: https://capsulecrm.com/blog/attio-crm-alternatives/
- [S70] Hacker News comment (2026-01-23): https://news.ycombinator.com/item?id=46739388
- [S71] Hacker News comment (2026-06-14): https://news.ycombinator.com/item?id=48529878

Twenty
- [S72] Hacker News, Launch HN: Twenty (2023): https://news.ycombinator.com/item?id=36791434
- [S73] Hacker News comment (2024-06-12): https://news.ycombinator.com/item?id=40659375
- [S74] Hacker News comment (2026-02-06): https://news.ycombinator.com/item?id=46919413
- [S75] TechCrunch, Twenty open-source Salesforce alternative (Nov 2024): https://techcrunch.com/2024/11/18/twenty-is-building-an-open-source-alternative-to-salesforce/
- [S76] TaskRhino, Twenty CRM review: https://www.taskrhino.ca/twenty-crm-implementation/twenty-crm-review/
- [S77] Hacker News comment (2024-03-19): https://news.ycombinator.com/item?id=39757745

Cross-product
- [S78] G2, CRM Migration Report 2026 (12,343 reviews, Nov 2025 to Nov 2026): https://learn.g2.com/crm-migration
- [S79] G2, State of AI in CRM: https://learn.g2.com/state-of-ai-in-crm
- [S80] destinationCRM, State of AI in CRM for B2B: https://www.destinationcrm.com/ReportsandResearch/14560-The-State-of-AI-in-CRM-for-B2B-%E2%80%93-Are-We-There-Yet.htm
- [S81] Workbooks, State of AI in CRM in B2B (Dec 2025, n=247): https://www.workbooks.com/wp-content/uploads/Workbooks_The-state-of-AI-in-CRM-in-B2B_20251204.pdf
- [S82] ZoomInfo, how sales teams use AI (2025): https://pipeline.zoominfo.com/sales/how-sales-teams-are-using-ai-survey-and-statistics
- [S83] Sage, hidden cost of app switching: https://www.sage.com/en-gb/-/media/files/company/documents/pdf/digital-newsroom/sage-the-hidden-cost-of-app-switching.pdf
- [S84] Capterra, HR software redundancy: https://www.capterra.com/resources/hr-software-redundancy
- [S85] LowCode Agency, CRM vendor lock-in: https://www.lowcode.agency/blog/crm-vendor-lock-in
- [S86] Insightly (vendor), switching CRM: https://insightly.com/blog/switching-crm/
- [S87] Hacker News comment (2026-03-15), spreadsheets suffice for solo founders: https://news.ycombinator.com/item?id=47385593
- [S88] Indie Hackers, which CRM do you use: https://www.indiehackers.com/post/which-crm-do-you-use-and-why-8ed0eff179
- [S89] Hacker News comment (2024-03-19): https://news.ycombinator.com/item?id=39756725

Not reached: reddit.com (blocked for this agent's user agent, all subreddits); direct fetch of G2, Capterra and TechRepublic pages (HTTP 403; search-engine snapshots used instead). S87 and S88 were read but not cited in the body.

---

## 7. Reddit evidence (added 2026-12-20)

Method: Reddit search snippets plus 20 full threads read through a public read-only Reddit comments provider (no login, no posting). Threads come from r/Zoho, r/CRM, r/CRMSoftware, r/sales, r/hubspot, r/Odoo and r/salesforce. Thread dates run from 2022 to 2026. Sources are `[R1]` to `[R25]` in section 7.5; `[R21]`-`[R25]` were seen as search snippets only. Section 1 and the Method limits above say Reddit was unreachable; that was true for the earlier run, and this section fills the gap.

Limits (fact): this is a small, non-random sample. Reddit CRM threads attract consultants, partners and vendor staff who recommend their own product; they are discounted below, and vendor recommendations are not counted as evidence. Spread labels here count threads among the 20 read, using the same many (4+) / a few (2-3) / one scale as above. Usernames are not recorded.

### 7.1 Summary: 8 strongest Reddit findings

1. **Zoho UI is called clunky or dated by small buyers, while its power is conceded.** Confirms sections 2.1 and 4 [R3][R19][R20][R1].
2. **Zoho One is praised for price, but needs heavy up-front setup, often a developer or consultant, and is "80% there" per app.** Confirms 2.2; adds the setup-cost angle [R4][R5][R1][R7].
3. **Zoho One bundle is eroding and apps are less integrated than advertised.** One user says the "One" label no longer includes every app and some things now cost extra; one team gave up in a trial and moved to Pipedrive. Adds to 2.2 [R4][R7].
4. **Support is slow or absent; long-requested bugs stay open.** Confirms the support theme for Zoho and Odoo [R2][R4][R5][R3][R11][R12].
5. **HubSpot pricing pain on Reddit is about renewals, auto-growing marketing-contact counts and stacked seats.** Confirms 3.3; adds that contact tiers rise automatically but do not fall automatically, and that a jump from about $100 to $800 per month per hub pushed one user to Zoho [R9][R10][R7][R19].
6. **Quote, invoice and accounting inside the CRM is a live want, but opinion is split on bundling accounting.** One solo founder asked for it and got scattered answers; one commenter would never use accounting from an all-in-one tool. Partly contradicts section 5 item 3's framing [R8][R3][R5].
7. **Data leaves Zoho badly unless planned: record relationships, notes and attachments export as separate files; messy source CSVs break imports.** Adds concrete detail to 3.4 [R6][R22][R24].
8. **Switchers say "easy" means Pipedrive and clean-looking Attio; monday is repeatedly called a project tool with a CRM wrapper.** Confirms the "simple wins" pattern; contradicts the G2 picture of monday as a top destination for outbound-style CRM use [R13][R14][R15][R20].

AI (fact, a few threads): useful = call and meeting summaries, auto-filled records, admin removal; noise = "AI" labels on plain automation or autofill [R16][R17]. Confirms 3.5.

### 7.2 Per product

Spread = number of the 20 threads read that make the point.

**Zoho CRM / Zoho One / Bigin**
- Liked: low price for a wide suite (many) [R1][R2][R4][R5][R7]. Deep customisation and Deluge scripting once learned (a few) [R1][R19][R5]. Zoho Books plus Sign for quote acceptance, and replacing QuickBooks on cost (a few) [R5][R7]. Bigin as a simple Pipedrive-like start that syncs to CRM, even used on mobile for field staff (one) [R1].
- Disliked: UI clunky, dated or hard to live in (many) [R3][R19][R20][R1]. Heavy setup and learning curve (many) [R4][R5][R7][R1]. Slow or missing support; bugs and requests open for years (many) [R2][R4][R5][R3]. Weak mobile app (one) [R1]. Weak or limited quoting (one) [R3]. Basic gaps such as a Teams meeting not syncing to the Zoho calendar (one) [R1]. Invites sent from a no-reply address until DKIM is set (one) [R5]. Integrations between Zoho apps weaker than marketed (a few) [R7][R5][R19]. Weak for prospecting cadences and marketing (a few) [R2][R19].

**HubSpot**
- Liked: strongest all-round platform and workflows; clean UI once learned (a few) [R14][R19][R13]. Decent quotes and basic invoicing with QuickBooks export (one) [R8].
- Disliked: renewal jumps and auto-added contacts or seats (a few) [R9][R10][R7]. Tier cliffs between starter and professional (one) [R7]. "Easy" only relative to Salesforce, and not cheap (one) [R14]. UI disliked by some small buyers (one) [R14]. Seat model forces a paid seat for any editor (one) [R19]. Disputed: commenters note HubSpot only adds hubs and seats the customer signs for (one) [R9].

**Salesforce**
- Liked: ecosystem, depth, fits teams that scale (a few) [R18][R19].
- Disliked: too heavy and costly for small teams; needs an admin or partner; "force" the team to use it (many) [R15][R18][R19][R9]. Advice from experienced users: skip partners and Apex, ship pipeline, leads and contacts first (one) [R18].

**Odoo**
- Liked: strong for a technical owner; far better than NetSuite per one implementer; all-in-one scope (a few) [R11][R12].
- Disliked: sold as easy for non-technical solo owners, but implementation is hard; accounting has a steep learning curve; after-sales support poor; vague errors; users train slowly (a few) [R11][R12].

**Pipedrive**
- Liked: most intuitive and quick to configure (many) [R13][R14][R15]. Large contact uploads without extra fees (one) [R13].
- Disliked: not enough depth for some (a few) [R13][R20]. Bugs and weak automation for one construction buyer (one) [R20]. One team left it for Attio after a month for looks (one) [R13].

**Attio**
- Liked: clean modern look, enrichment auto-fill, "ask" questions about pipeline (a few) [R13][R16][R15]. Task tracking worked for a startup (one) [R15].
- Disliked: not enough integrations (one) [R14].

**monday CRM**
- Liked: flexible, many things in one package (one) [R20].
- Disliked: called a project tool with a CRM wrapper, weak for outbound (many) [R13][R20][R14]. Brought up as a quote/invoice option by commenters who were also selling setup help (discounted) [R8].

**Freshsales**: no usable Reddit detail in the threads read. **Close**: praised by partners and consultants only (discounted) [R14][R15].

### 7.3 Zoho specifically: UI and navigation, what to act on

Facts:
- Praise is for capability, not looks: "powerful but UI not the best" is the common frame [R3][R2][R19]. A solo owner says they cannot both run the business and manage Zoho [R3].
- Complaints name the interface as dated or clunky [R19][R20], built by engineers with a sales-only view (a marketing user on a team) [R1], and carrying legacy tech debt in the CRM versus Bigin's ground-up build (commenter) [R1].
- A Zoho staff reply in one thread offered early access to the newer UI and pointed to Canvas as the fix [R1]. Inference: Zoho itself treats the old UI as the problem.
- Setup is the real navigation cost: users say configuration is "bare bones" at first and everything must be built [R4], and recommend mapping workflows before starting [R5][R7].
- Mobile: the CRM mobile app is called not robust; a firm used Bigin on phones for field staff and CRM at the desk [R1]. A buyer's must-have was a usable iPhone app [R19].
- Calendar and email: meeting sync gap with Teams [R1]; invites arriving from a no-reply address until the domain is authenticated [R5].
- Help content: the user forum is called disorganised and bugs sit open for years [R5][R4].

Actions (inference):
1. Ship a starter workspace and a "first week" checklist so users do not face blank configuration. The Zoho pain is setup, not the sidebar.
2. Keep one record page and one list pattern everywhere; do not copy per-app UI drift.
3. Set up email and calendar from the first session, including sending from the customer's own domain, and test Microsoft and Google calendars.
4. Treat the phone as a separate capture surface (quick note, call log), not a shrunk desktop.
5. Keep help and changelog findable inside the product.

### 7.4 New opportunities for Orbit (not already in section 5)

Each item: evidence (fact), then inference. NEEDS USER APPROVAL marks pricing, scope or positioning.

1. **Starter templates and guided setup by business type (service, trade, agency).**
   Evidence: Zoho users recommend hiring a developer or agency for initial setup, one person spent about $20k on a scripted app, and many say it feels worse until configured [R4][R5][R7]; Odoo's non-technical owners regret self-serve [R11]. Inference: extends section 5 item 10 from "safe for non-technical admins" to "no blank canvas". Cost: seed data and templates in Phase 1.
2. **Self-serve downgrade, renewal reminders and no silent growth in billable counts.**
   Evidence: contact counts rise automatically but do not fall automatically; renewals jumped; cancellation hard near auto-renew [R9][R10]. Inference: extends item 5 beyond "no tiers" to concrete product behaviour: usage shown in the app, downgrade without a call, renewal notice. NEEDS USER APPROVAL (pricing policy).
3. **Free view-only seats and one cross-module admin seat.**
   Evidence: HubSpot users complain editors need paid seats and multi-hub users stack seats; one asks for an operations seat that covers every tool [R10][R19]. Inference: Orbit's single suite can price by editor, not by module per person. NEEDS USER APPROVAL.
4. **Migration kit: import with preview and error report, export that keeps relationships.**
   Evidence: Zoho exports separate contacts, notes, activities and attachments, and links are lost without record IDs [R6]; a bad source CSV breaks imports [R22]; a team had to run a third migration after forgetting 900 records with attachments [R24, snippet]. Inference: extends item 6. Build a dry-run import with a reconciliation count (rows in, rows created, rows rejected) and an export that includes IDs and attachments in one bundle.
5. **Calendar and email correctness as a launch gate.**
   Evidence: Teams meetings not syncing, no-reply invite senders flagged as spam [R1][R5]. Inference: small bugs in basic sync cost trust; add integration tests for Google and Microsoft calendars and a guided sending-domain setup.
6. **One-person-business mode: contact, quote, invoice, follow-up with little else visible.**
   Evidence: a sole operator uses the CRM mainly as a customer repository plus quote generator [R3]; a solo founder asks for proposals, invoices and basic accounting together [R8]; a one-person business asks for estimates linked to projects (snippet only) [R25]. Inference: the quote-to-invoice slice (item 3 of section 5) can be sold to solo and very small teams first.
7. **Say plainly who Orbit is for.**
   Evidence: Odoo regret came from a sales pitch that implied a self-managed fit [R11]; Salesforce regret from over-sizing [R18]. Inference: honest positioning ("small team, no admin needed") is itself an advantage. NEEDS USER APPROVAL (messaging).

Nuance on section 5 item 3 (quote to invoice): one commenter would not run accounting inside an all-in-one tool and uses a separate accounting product with a payment sync [R8]. Inference: keep Orbit's finance simple and exportable to accounting software (Xero, QuickBooks), not a replacement for a bookkeeper's tool, at least first.

### 7.5 Reddit sources

Full threads read:
- [R1] r/Zoho, Why does Zoho CRM suck so much: https://www.reddit.com/r/Zoho/comments/1fbgxfj/why_does_zoho_crm_suck_so_much/
- [R2] r/sales, Zoho cons: https://www.reddit.com/r/sales/comments/wrvvbc/anyone_who_has_used_zoho_what_are_your_cons_about/
- [R3] r/CRM, Zoho CRM review guide (UI complaint in comments): https://www.reddit.com/r/CRM/comments/1gb8ayf/zoho_crm_review_a_comprehensive_2024_guide_for/
- [R4] r/Zoho, Experience with Zoho One: https://www.reddit.com/r/Zoho/comments/1ftsro8/experience_with_zoho_one/
- [R5] r/Zoho, Zoho is terrific value, what is the catch: https://www.reddit.com/r/Zoho/comments/1rqkjs0/zoho_is_terrific_value_for_the_money_whats_the/
- [R6] r/Zoho, Exporting out of Zoho: https://www.reddit.com/r/Zoho/comments/1u7as6o/exporting_out_of_zoho_the_relationships_between/
- [R7] r/Zoho, Switching from HubSpot to Zoho: https://www.reddit.com/r/Zoho/comments/1qi3twd/switing_from_hubspot_to_zoho_was_it_worth_it/
- [R8] r/CRM, CRM that handles quotes, invoices and accounting exports: https://www.reddit.com/r/CRM/comments/1lo4ra1/anyone_using_a_crm_that_also_handles_quotes/
- [R9] r/hubspot, Surprise renewal fees: https://www.reddit.com/r/hubspot/comments/1i6wrt1/hubspot_surprise_35k_renewal_fees_a_laughing_rep/
- [R10] r/hubspot, Rant on pricing policies: https://www.reddit.com/r/hubspot/comments/1twvb6e/a_quick_rant_on_hubspots_terrible_pricing_policies/
- [R11] r/Odoo, Using Odoo was an awful experience: https://www.reddit.com/r/Odoo/comments/1deb36y/using_odoo_was_an_awful_experience_i_deeply/
- [R12] r/CRM, Odoo CRM experience: https://www.reddit.com/r/CRM/comments/1fe907r/odoo_crm_experience/
- [R13] r/CRM, HubSpot vs Pipedrive vs Monday: https://www.reddit.com/r/CRM/comments/1kmiuxq/hubspot_vs_pipedrive_vs_monday/
- [R14] r/CRM, Best easy to use CRM: https://www.reddit.com/r/CRM/comments/1niwjvp/whats_the_best_easy_to_use_crm/
- [R15] r/sales, What CRM isn't terrible for small sales teams: https://www.reddit.com/r/sales/comments/1goz8f4/what_crm_isnt_terrible_for_small_sales_teams/
- [R16] r/CRMSoftware, Which AI features are useful: https://www.reddit.com/r/CRMSoftware/comments/1uley6u/which_ai_features_in_crm_are_actually_useful_now/
- [R17] r/CRM, Actual benefit of AI in CRMs: https://www.reddit.com/r/CRM/comments/1nxz7vk/whats_the_actual_benefit_of_ai_in_crms/
- [R18] r/salesforce, Pros and cons of Salesforce for a small startup: https://www.reddit.com/r/salesforce/comments/1ijcz63/pros_and_cons_of_sf_for_a_small_startup_with/
- [R19] r/CRM, Zoho vs HubSpot vs Salesforce: https://www.reddit.com/r/CRM/comments/1ne8y3d/zoho_vs_hubspot_vs_salesforce/
- [R20] r/CRM, Looking for a unicorn CRM: https://www.reddit.com/r/CRM/comments/1ifqcfj/hey_im_going_insane_looking_for_a_unicorn_crm/

Search snippets only (thread body not read):
- [R21] r/CRM, Zoho vs HubSpot: https://www.reddit.com/r/CRM/comments/1k5qroz/zoho_vs_hubspot/
- [R22] r/Zoho, Moving from GoldMine to Zoho CRM: https://www.reddit.com/r/Zoho/comments/1o9zzsu/moving_from_goldmine_to_zoho_crm_i_have_answers/
- [R23] r/CRM, Budget CRM suite providers: https://www.reddit.com/r/CRM/comments/1ixvtrz/budget_crm_suite_providers/
- [R24] r/Zoho, Can anyone help with a 3rd data migration: https://www.reddit.com/r/Zoho/comments/1syx5cy/can_anyone_help_with_a_3rd_data_migration/
- [R25] r/smallbusiness, Apps for estimates and invoices for a 1-person business: https://www.reddit.com/r/smallbusiness/comments/1vsnk2e/apps_for_estimates_invoices_for_1person_business/

Not reached: Freshsales, Attio and Pipedrive have thin Reddit coverage here (a few mentions, no dedicated thread read); r/Odoo, r/smallbusiness and r/Entrepreneur invoicing and accounting threads were seen only as snippets; direct page scraping of reddit.com was refused by the scraper, so threads were read through a third-party read-only comments provider (top comments only, some replies truncated).
