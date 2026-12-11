# OpenBank Admin Portal (`openbank-admin-ui`) — Testing Plan & Test Cases

## 1. Testing Plan

### 1.1 Scope & Objectives
Verify that the OpenBank Admin Portal (`openbank-admin-ui`, Next.js App Router + BFF) meets all functional, security, governance, and UX standards:
- Enforces Auth.js session authentication, server-side OIDC bearer relay (`/api/svc/<k8s-name>/<path>`), and RBAC / four-eyes segregation across all operator consoles.
- Degrades gracefully when cluster microservices are undeployed, unreachable, or return errors (never leaking raw HTTP status codes or upstream error bodies).
- Maintains bilingual parity (`cs` / `en`), app-shell layout integrity (`Sidebar` + `Header`), accessibility (WCAG / Axe), and visual stability across light/dark themes.
- Preserves decision-logic correctness in `src/lib/**` (validation, RBAC, formatting, state transitions) under unit, contract, and mutation testing.

### 1.2 Test Layers & Execution Commands
Run from `openbank-admin-ui/`:

| Layer | Tool / Config | Scope | Command |
| :--- | :--- | :--- | :--- |
| **Static & Type Safety** | ESLint, TypeScript | Lint rules, type safety (`tsc --noEmit`) | `npm run lint` / `npm run type-check` |
| **Unit, Component & Architecture Guards** | Vitest (`vitest.config.ts`) | `src/test/**/*.{test,spec}.{ts,tsx}` — domain logic, React components, and CI guard tests (`graceful-states`, `i18n`, `layout-shell`, `agent-insights`) | `npm test` |
| **Code Coverage Ratchet** | Vitest V8 Coverage | Global floors (72% stmts / 61% branches / 68% funcs / 76% lines) + per-module `src/lib/**` floors | `npm run test:coverage` |
| **Consumer Contract Tests** | Pact + Vitest | `src/test/*-pact.contract.test.ts` — BFF-to-microservice contract verification | `npm run test:contract` |
| **Mutation Testing** | Stryker (`stryker.config.mjs`) | `src/lib/{aml,approvals,auth,closings,consents,delegations,disputes,fees,format,fraud,interest,ledger,lending,mutations,payments,sanctions,settlement}/**/*.ts` (break threshold: 55%) | `npm run test:mutation` |
| **E2E Functional & A11y** | Playwright (`playwright.config.ts`) | `e2e/*.spec.ts` — stubbed BFF routes via `page.route()`, Auth.js cookie injection (`signInAsOperator`), `@axe-core/playwright` | `npm run test:e2e` |
| **Visual Regression** | Playwright (`playwright.visual.config.ts`) | `e2e-visual/` — Light & Dark mode pixel-exact (`maxDiffPixels: 0`) baselines inside pinned container | `scripts/visual.sh` |
| **Deployed / Sandbox Smoke** | Playwright (`playwright.deployed.config.ts`) | `@deployed` and `@sandbox-session` specs against live sandbox (`ADMIN_UI_DEPLOYED_URL`) with Keycloak | `npx playwright test -c playwright.deployed.config.ts` |

### 1.3 Test Environment & Prerequisites
- **Stubbed E2E (`playwright.config.ts`)**: Uses `e2e/helpers/auth.ts` (`signInAsOperator`) to mint a test-only Auth.js JWT cookie (`NEXTAUTH_SECRET`) and `page.route()` to mock `/api/svc/**` and BFF endpoints—no live Keycloak or backend cluster required.
- **Quarantine & Perf Separation**: Quarantined tests (`e2e/flaky-quarantine.json`) and `@perf` budget specs are excluded from the main PR gate and run in dedicated lanes (`OPENBANK_E2E_QUARANTINE=only`, `OPENBANK_E2E_PERF=only`).

---

## 2. Test Cases

### 2.1 Authentication, BFF Security & RBAC

| ID | Area | Preconditions | Steps / Input | Expected Result |
| :--- | :--- | :--- | :--- | :--- |
| **TC-AUTH-01** | Unauthenticated Route Gate | No Auth.js session cookie | Navigate directly to `/dashboard`, `/accounts`, or `/approvals`. | Redirects/renders `/auth/login`; no protected data or cluster calls are executed. |
| **TC-AUTH-02** | BFF Bearer Relay (No Session) | Unauthenticated request | Call BFF route (e.g., `/api/svc/account-service/api/v1/accounts`, `/api/sanctions/checks`, `/api/security`) without session cookie. | Server-side `auth()` returns `401` immediately **before** any upstream `fetch()` is made. |
| **TC-AUTH-03** | BFF Bearer Relay (Valid Session) | Valid Auth.js session with `accessToken` | Trigger BFF call from UI or API test. | Outgoing upstream `fetch` includes `Authorization: Bearer <accessToken>`; upstream error bodies are never forwarded raw to browser (replaced with generic envelope). |
| **TC-AUTH-04** | RBAC Read vs. Write Enforcement | Signed in as `ROLE_VIEWER` | Open `/accounts` and `/payments`. | Read views load; privileged actions (`accounts:create`, `accounts:freeze`, `accounts:close`, `payments:approve`) are hidden/disabled and rejected if invoked. |
| **TC-AUTH-05** | Four-Eyes / Maker-Checker | Signed in as `ROLE_COMMS_EDITOR`, `ROLE_TREASURY_DEALER`, or `ROLE_MARKETING` | Create/submit a draft (communication style, treasury deal, or referral program). Attempt to approve/publish the same item. | Authoring succeeds; approval/publish action is unavailable to maker role (`ROLE_MARKETING` lacks `:publish`) or rejected server-side (`409`) if same user acts as checker. |
| **TC-AUTH-06** | Step-Up Re-authentication | Signed in operator on sensitive action | Trigger a step-up-gated operation (e.g., high-risk approval/override). | Step-up re-auth prompt is shown; action proceeds only after step-up verification succeeds. |

### 2.2 Graceful Degradation & Error Handling

| ID | Area | Preconditions | Steps / Input | Expected Result |
| :--- | :--- | :--- | :--- | :--- |
| **TC-ERR-01** | Undeployed Service (`404 Unknown service`) | BFF `/api/svc/*` returns `404 Unknown service` | Open `/accounts`, `/audit`, or `/lending`. | `classifyBffFailure` maps to `kind: 'not_deployed'`; `<DataUnavailable kind="not_deployed" />` renders cleanly. No `HTTP 404` or `alert-error` text. |
| **TC-ERR-02** | Upstream Unreachable (`502` / Network Timeout) | Backend times out or returns `502 upstream_unreachable` | Open any service-backed page or trigger refresh. | Renders `<DataUnavailable kind="unreachable" />` (calm bilingual message); page does not crash. |
| **TC-ERR-03** | Upstream `401`/`403` Mapping | Backend returns `401` or `403` | Load `/sanctions` or `/security`. | Mapped to `kind: 'unauthorized'`, never raw `"HTTP 401"` or `"Invalid JSON"`. |
| **TC-ERR-04** | Empty Dataset | Backend returns `200` with `[]` | Load `/transactions` or `/disputes` with no records. | Renders `<DataUnavailable kind="no_data" />` empty state. |

### 2.3 Core Banking, Payments & Operations Workflows

| ID | Area | Preconditions | Steps / Input | Expected Result |
| :--- | :--- | :--- | :--- | :--- |
| **TC-ACC-01** | IBAN Client-Side Validation | Signed in as `ROLE_OPERATOR` | On `/accounts`, enter an invalid IBAN (fails ISO 13616 mod-97) in search. | Inline validation hint is displayed; **no** BFF `fetch` is sent to `account-service`. |
| **TC-ACC-02** | Pagination & Request Cap | Signed in; >25 accounts mocked | Open `/accounts`, `/parties`, or `/transactions`. | Initial request passes bounded `limit=25`; DOM renders 25 rows; clicking "Load more" fetches/renders the next slice. |
| **TC-ACC-03** | Account Lifecycle (Create / Freeze / Close) | `ROLE_ADMIN` | Create account at `/accounts/new`, then freeze and close at `/accounts/[id]`. | Single-flight mutation disables duplicate submit; status transitions update UI; `ROLE_OPERATOR` cannot see/execute Close (`accounts:close` is `ROLE_ADMIN` only). |
| **TC-PAY-01** | SEPA Instant & VoP Check | `ROLE_PAYMENTS` | Initiate SEPA Instant payment at `/sepa-instant`; run Verification of Payee (VoP). | VoP match/close-match/no-match result displays clearly before payment confirmation; payment list and detail (`/payments/[id]`) reflect created payment. |
| **TC-PAY-02** | Payment Rails Read-Only Consoles | `ROLE_PAYMENTS` / `ROLE_VIEWER` | View `/swift`, `/swift/[id]`, `/clearing`, `/settlements`, `/standing-orders`, `/sdd`. | Lists and details render with bounded pagination; no unauthorized submit/approve controls exposed on read-only SWIFT/clearing views. |
| **TC-TR-01** | Treasury Deal & Limit Override | `ROLE_TREASURY_DEALER` & `ROLE_TREASURY_SENIOR_APPROVER` | Create FX/Treasury deal at `/treasury/deals/new`; breach counterparty limit; senior approver overrides on `/treasury/approvals`. | Breach flagged; override requires reason and a different principal than creator/submitter. |
| **TC-EOD-01** | Day-End / Close Cockpit | `ROLE_OPERATOR` | Open `/day-end`, inspect completeness, trigger manual catch-up close run. | Close run status updates; `ROLE_VIEWER` cannot trigger `closings:run`. |

### 2.4 Compliance, Risk, AML & AI Agent Surfaces

| ID | Area | Preconditions | Steps / Input | Expected Result |
| :--- | :--- | :--- | :--- | :--- |
| **TC-AML-01** | AML Case Investigation & 4-Eyes | `ROLE_COMPLIANCE` | Open `/aml` and `/aml/[id]`; review source payment, party names, and four-eyes decision panel. | Case details and evidence load; decision state (`proposed`/`approved`/`rejected`) enforces maker/checker separation. |
| **TC-SAN-01** | Sanctions Screening & List Review | `ROLE_COMPLIANCE` | Run ad-hoc screen on `/sanctions`; inspect pending list changes and approvals. | Screening results render; list change review requires approval before activation. |
| **TC-KYC-01** | KYC / Identity Cases / Legal Process | `ROLE_KYC_REVIEWER` / `ROLE_LEGAL_OFFICER` | Filter `/kyc`, triage `/identity-cases`, and inspect `/legal-process/inbox`. | Filters update query cleanly; recovery states handle partial backend outages. |
| **TC-AGT-01** | Shared AI Agent Insights Panel | Signed in on `/devops`, `/finops`, `/iaops` | Inspect page below top KPI/metric cards. | `AgentInsightsPanel` is always mounted directly below KPIs, showing detector chip, severity, root-cause, and HITL approve/reject controls (or honest empty state). |

### 2.5 Governance, Read-Only Security & Observability Consoles

| ID | Area | Preconditions | Steps / Input | Expected Result |
| :--- | :--- | :--- | :--- | :--- |
| **TC-SEC-01** | Read-Only Security Scanner & Freshness | Signed in; mock `/api/security` | 1. Return report `< 45 min` old.<br>2. Return report `> 45 min` old or scanner unreachable (fallback to `ci-bundle`). | 1. Displays live `scanner` badge.<br>2. Displays `ci-bundle` fallback with explicit **stale/warning** indicator. No `POST /scan` button exists anywhere in UI. |
| **TC-SYS-01** | Test Intelligence & CI Evidence | Signed in | Open `/system/tests` and `/system/readiness`. | Displays image-baked `test-results.json` metrics honestly (`0` for services without reports); no fabricated pass counts. |
| **TC-OBS-01** | Service Map, Traces & Topology | Signed in | Open `/services`, `/infrastructure/topology`, `/observability/traces`. | Graphs/diagrams render without console errors; keyboard navigation works across topology nodes. |

### 2.6 UI/UX, Bilingual i18n, Layout & Accessibility

| ID | Area | Preconditions | Steps / Input | Expected Result |
| :--- | :--- | :--- | :--- | :--- |
| **TC-I18N-01** | Bilingual Toggle (`cs` ↔ `en`) | Any operator page | Click top-right language toggle from `EN` to `CS` and back. | All navigation chrome, headings, table headers, placeholders, `aria-label`s, badges, and `<DataUnavailable>` copy switch languages with zero untranslated strings. |
| **TC-SHELL-01** | App-Shell Layout Coverage | Signed in | Visit top-level and nested routes (e.g., `/dashboard`, `/system/tests`, `/treasury/deals`). | Every operator route renders inside `<Sidebar>` + `<Header>` + scrollable `<main>` (only `/auth/*` and `/` redirect are shell-less). |
| **TC-A11Y-01** | Accessibility & Keyboard Navigation | Any page / modal / drawer | Run `@axe-core/playwright` scan; navigate tabs, command palette, dialogs, and tables via keyboard (`Tab`, `Enter`, `Escape`, Arrow keys). | Zero critical/serious Axe violations; focus is trapped in open dialogs/drawers and restored on close; mobile viewport (`mobile-shell.spec.ts`) keeps coarse pointer targets accessible. |
| **TC-VIS-01** | Light & Dark Theme Contrast | Visual suite in container | Render key pages in `light` and `dark` color schemes at `1440x900`. | Zero pixel diff against committed baselines (`maxDiffPixels: 0`); contrast meets WCAG thresholds on critical controls. |


### 2.7 Dashboard, Navigation, Customer 360 & Onboarding

| ID | Area | Preconditions | Steps / Input | Expected Result |
| :--- | :--- | :--- | :--- | :--- |
| **TC-DASH-01** | Dashboard & Command Palette | Signed in as `ROLE_OPERATOR` | Open `/dashboard`; press keyboard shortcut to open Command Palette and search for a route/entity. | Initial evidence cards load cleanly; Command Palette filters routes and navigates on `Enter`. |
| **TC-SET-01** | Settings & Feedback | Signed in | Open `/settings` (access preview) and `/feedback`. | User's effective RBAC permissions/roles display accurately; feedback submission handles success and graceful failure states. |
| **TC-C360-01** | Customer 360 & Parties | Signed in | Open `/parties`, create a party at `/parties/new`, view `/parties/[id]`, and open `/customer-360`. | Party list paginates (`limit=25`); `/customer-360` renders the customer context graph (accounts, AML cases, complaints, incidents). |
| **TC-ONB-01** | Retail & Business Onboarding + PID | `ROLE_KYC_OPENER` / `ROLE_OPERATOR` | Inspect `/onboarding`, `/onboarding/analytics` (funnel), `/business-onboarding` (KYB attestation), and `/pid` (quick create). | Funnel metrics and KYB attestations render; `/pid` enforces RBAC and single-flight creation. |

### 2.8 Cards, Merchants & Lending

| ID | Area | Preconditions | Steps / Input | Expected Result |
| :--- | :--- | :--- | :--- | :--- |
| **TC-CRD-01** | Card Portfolio, Issuance & Lifecycle | `ROLE_OPERATOR` / `ROLE_ADMIN` | Open `/cards`, issue a card, open `/cards/[id]`, trigger a card state transition (freeze/block/cancel), and inspect `/cards/capabilities`, `/cards/tokens`, `/cards/disputes`. | Issue and transition dialogs trap focus (A11y), enforce idempotency/single-flight, and display token provenance & dispute deadlines. |
| **TC-MRC-01** | Merchants Console | Signed in | Open `/merchants` and paginate through merchant list. | Bounded pagination loads; recovers gracefully on backend failure. |
| **TC-LND-01** | Lending, Compliance Packs & Risk | `ROLE_LENDING_OFFICER` / `ROLE_CREDIT_RISK` | Open `/lending`, `/lending/applications/[id]`, `/lending/compliance-packs`, and `/lending/risk`. | Application details, risk scoring, and compliance pack decision reviews load and enforce role boundaries. |

### 2.9 Balance Sheet, Ledger, FX, Fees & Interest

| ID | Area | Preconditions | Steps / Input | Expected Result |
| :--- | :--- | :--- | :--- | :--- |
| **TC-BAL-01** | Balance Sheet & Risk | `ROLE_RISK` / `ROLE_FINANCE` | Open `/balance-sheet`, `/balance-sheet/snapshots/[id]` (`capital`, `irrbb`, `liquidity`, `liquidity-forecast`, `min-reserves`), `/balance-sheet/curve-sets`, and `/balance-sheet/ledger-backfill` (`voids`). | Snapshots, IRRBB/liquidity metrics, curve sets, and backfill/void views load; non-finance/risk roles are restricted per RBAC. |
| **TC-LDG-01** | Ledger, FX, Fees & Interest | `ROLE_OPERATOR` / `ROLE_VIEWER` | Open `/ledger`, `/fx` (trigger rate refresh & inspect trend), `/fees`, and `/interest`. | Ledger entries, FX refresh feedback, fee schedules, and interest accruals render; `ROLE_PAYMENTS`/`ROLE_SUPERVISOR` without `VIEWER`/`OPERATOR`/`ADMIN` are denied `/interest`. |

### 2.10 Pension & Product Studio / Catalog / Markets

| ID | Area | Preconditions | Steps / Input | Expected Result |
| :--- | :--- | :--- | :--- | :--- |
| **TC-PEN-01** | Pension Management | `ROLE_PENSION_PRODUCT_OWNER` / `ROLE_PENSION_LEGAL_APPROVER` | Open `/pension`, `/pension/applications/[id]`, `/pension/contracts/[id]`, and sub-views (`contributions`, `funds`, `holdings`, `incentives`, `mandates`, `payouts`, `queues`, `strategies`, `annuity`). | Contract/application evidence loads; legal/product owner approvals respect role separation. |
| **TC-PRD-01** | Product Catalog & Studio | `CATALOG_SCOPE_AUTHOR` / `CATALOG_SCOPE_PUBLISH` | Open `/product-catalog` (edit/lifecycle), `/product-studio` (IR editor), `/product-studio/passport-grants`, and `/markets/grants`. | Schema-driven forms validate inputs; drift banner surfaces catalog mismatches; publish actions require `CATALOG_SCOPE_PUBLISH`. |

### 2.11 Campaigns, Segments, Loyalty, Comms & Document Templates

| ID | Area | Preconditions | Steps / Input | Expected Result |
| :--- | :--- | :--- | :--- | :--- |
| **TC-CMP-01** | Campaigns, Referrals & Segments | `ROLE_MARKETING` / `ROLE_OPERATOR` | Create campaign at `/campaigns/new`, inspect `/campaigns/[id]` (attention funnel & experiments), create referral at `/campaigns/referrals/new`, visit `/r/[token]`, and create segment at `/segments/new`. | Authoring flows enforce single-flight submit; `/r/[token]` renders public referral landing; `ROLE_MARKETING` cannot self-publish referrals. |
| **TC-LOY-01** | Loyalty & Gamification | Signed in | Open `/loyalty` and `/loyalty/game`. | Loyalty metrics and game catalog/course/scene preview render without console errors. |
| **TC-COM-01** | Communication, Notifications & Templates | `ROLE_COMMS_EDITOR` / `ROLE_COMMS_APPROVER` | Edit persona style at `/communication/edit/[personaKey]`, inspect `/communication/notification-templates`, `/notifications`, and `/document-templates` (editor & lifecycle). | Template editor dialog meets A11y rules; notification approvals and document template lifecycle transitions enforce maker/checker and RBAC. |

### 2.12 Approvals, Delegations, Regulatory, Fraud & Temporal

| ID | Area | Preconditions | Steps / Input | Expected Result |
| :--- | :--- | :--- | :--- | :--- |
| **TC-APR-01** | Approvals & Delegations Queues | `ROLE_SUPERVISOR` / `ROLE_ADMIN` | Open `/approvals` and sub-queues (`/approvals/communication`, `/approvals/delegation/[id]`, `/approvals/sca/[id]`, `/approvals/settlement/[id]`); open `/delegations` and `/delegations/mcp-channel`. | Queue items, risk/authority history, and effective access checks render; decisions update queue state cleanly. |
| **TC-REG-01** | Regulatory, Consents, Fraud & Privacy | `ROLE_COMPLIANCE` / `ROLE_AUDITOR` | Open `/regulatory` (`obligations`, `statutory-returns`), `/consents`, `/fraud`, `/reporting`, `/audit`, and `/privacy`. | Statutory returns respect period safety; lazy charts on `/reporting` load on demand; `/audit` and `/consents` support bounded search and recovery. |
| **TC-TMP-01** | Temporal Workflows | Signed in | Open `/temporal` and `/temporal/flow`. | BPMN workflow status and diagrams render with accessible controls and honest status truth. |

### 2.13 Docs Hub & System Sub-Consoles

| ID | Area | Preconditions | Steps / Input | Expected Result |
| :--- | :--- | :--- | :--- | :--- |
| **TC-DOC-01** | Docs Hub & Diagrams | Signed in | Open `/docs/adr`, `/docs/api`, `/docs/auth-flow`, `/docs/bcp`, `/docs/service-map`, and `/docs/threat-models`. | Lazy Mermaid diagrams render without blocking initial load; API catalog supports keyboard navigation; dark/light themes maintain contrast. |
| **TC-SYS-02** | System Agent (MCP), Config, Health & Inventory | `ROLE_ADMIN` / `ROLE_OPERATOR` | Open `/system/agent`, `/system/config`, `/system/health`, `/system/inventory`, `/system/tests/web`, and `/system/tests/mobile`. | MCP operator console enforces tool-domain gates; failure classification distinguishes unconfigured vs. upstream errors; web/mobile test suites render accurately. |
