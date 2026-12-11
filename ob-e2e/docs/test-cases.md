# OpenBank Admin Portal (`openbank-admin-ui`) — Detailed Test Cases

Derived from [testplan.md](../prompts/testplan.md). Covers all 13 functional, security, governance, compliance, and UX domains.

---

## 1. Authentication, BFF Security & RBAC (`TC-AUTH-*`)

### TC-AUTH-01: Unauthenticated Route Gate
- **Priority:** P0 (Blocker) | **Tags:** `@smoke @auth @security`
- **Preconditions:** Browser context has no Auth.js session cookie (`ob-session` / `next-auth.session-token`).
- **Steps:**
  1. Navigate directly to `/dashboard`.
  2. Navigate directly to `/accounts`.
  3. Navigate directly to `/approvals`.
- **Expected Result:**
  - User is redirected to `/auth/login` (or login gate renders).
  - No protected operator data is rendered in the DOM.
  - Zero cluster/BFF API calls (`/api/svc/**`) are initiated.

### TC-AUTH-02: BFF Bearer Relay — Unauthenticated Request Rejection
- **Priority:** P0 (Blocker) | **Tags:** `@auth @security @api`
- **Preconditions:** No session cookie in request headers.
- **Steps:**
  1. Send `GET /api/svc/account-service/api/v1/accounts` without session cookie.
  2. Send `GET /api/sanctions/checks` without session cookie.
  3. Send `GET /api/security` without session cookie.
- **Expected Result:**
  - Server-side `auth()` returns `401 Unauthorized` immediately before any upstream `fetch()` is executed.
  - Response body does not leak internal cluster hostnames or stack traces.

### TC-AUTH-03: BFF Bearer Relay — Valid Session & Sanitized Error Envelope
- **Priority:** P0 (Blocker) | **Tags:** `@auth @security`
- **Preconditions:** Valid Auth.js session with `accessToken`.
- **Steps:**
  1. Trigger a BFF call to `/api/svc/account-service/api/v1/accounts` from the UI.
  2. Simulate an upstream `500` error with raw internal body (`"java.lang.NullPointerException at ..."`).
- **Expected Result:**
  - Outgoing upstream `fetch` includes `Authorization: Bearer <accessToken>`.
  - Raw upstream error body is never forwarded to the browser; replaced with a generic sanitized error envelope.

### TC-AUTH-04: RBAC Read vs. Write Enforcement (`ROLE_VIEWER`)
- **Priority:** P0 (Blocker) | **Tags:** `@auth @rbac`
- **Preconditions:** Signed in as `ROLE_VIEWER`.
- **Steps:**
  1. Open `/accounts`.
  2. Inspect action controls (`Create Account`, `Freeze`, `Close`).
  3. Open `/payments` and inspect approval controls.
- **Expected Result:**
  - Read-only views load and display data.
  - Privileged write actions (`accounts:create`, `accounts:freeze`, `accounts:close`, `payments:approve`) are hidden or disabled.
  - Direct API invocation of write actions is rejected with `403 Forbidden`.

### TC-AUTH-05: Four-Eyes / Maker-Checker Segregation
- **Priority:** P0 (Blocker) | **Tags:** `@auth @rbac @governance`
- **Preconditions:** Signed in as `ROLE_MARKETING` (or `ROLE_COMMS_EDITOR` / `ROLE_TREASURY_DEALER`).
- **Steps:**
  1. Create and submit a referral program or draft item.
  2. Attempt to approve/publish the same item using the same maker account.
- **Expected Result:**
  - Authoring/submission succeeds.
  - Publish/approve action is unavailable to the maker role or rejected server-side with `409 Conflict` if attempted by the same principal.

### TC-AUTH-06: Step-Up Re-Authentication
- **Priority:** P1 (High) | **Tags:** `@auth @security`
- **Preconditions:** Signed in operator on a sensitive workflow.
- **Steps:**
  1. Trigger a step-up-gated operation (e.g., high-risk approval or limit override).
  2. Observe the step-up prompt.
  3. Complete step-up verification.
- **Expected Result:**
  - Step-up re-authentication modal/prompt is displayed before execution.
  - Action executes only after step-up verification succeeds.

---

## 2. Graceful Degradation & Error Handling (`TC-ERR-*`)

### TC-ERR-01: Undeployed Service (`404 Unknown service`)
- **Priority:** P1 (High) | **Tags:** `@resilience @smoke`
- **Preconditions:** Signed in; BFF `/api/svc/*` returns `404` with `Unknown service`.
- **Steps:**
  1. Open `/accounts`, `/audit`, or `/lending`.
- **Expected Result:**
  - `classifyBffFailure` maps response to `kind: 'not_deployed'`.
  - `<DataUnavailable kind="not_deployed" />` renders cleanly.
  - No raw `HTTP 404` or `alert-error` text appears in the UI.

### TC-ERR-02: Upstream Unreachable (`502` / Network Timeout)
- **Priority:** P1 (High) | **Tags:** `@resilience`
- **Preconditions:** Signed in; backend returns `502 upstream_unreachable` or times out.
- **Steps:**
  1. Open a service-backed page (e.g., `/accounts`).
  2. Trigger a manual refresh.
- **Expected Result:**
  - Calm bilingual `<DataUnavailable kind="unreachable" />` state renders.
  - Page shell (`Sidebar` + `Header`) remains functional without crashing.

### TC-ERR-03: Upstream `401`/`403` Mapping
- **Priority:** P1 (High) | **Tags:** `@resilience @security`
- **Preconditions:** Signed in; upstream returns `401` or `403`.
- **Steps:**
  1. Load `/sanctions` or `/security`.
- **Expected Result:**
  - Error is mapped to `kind: 'unauthorized'`.
  - Never displays raw `"HTTP 401"`, `"HTTP 403"`, or `"Invalid JSON"`.

### TC-ERR-04: Empty Dataset State
- **Priority:** P2 (Medium) | **Tags:** `@resilience @ui`
- **Preconditions:** Signed in; backend returns `200 OK` with `[]`.
- **Steps:**
  1. Load `/transactions` or `/disputes` with zero records.
- **Expected Result:**
  - Renders `<DataUnavailable kind="no_data" />` empty state cleanly.

---

## 3. Core Banking, Payments & Operations (`TC-ACC-*`, `TC-PAY-*`, `TC-TR-*`, `TC-EOD-*`)

### TC-ACC-01: IBAN Client-Side Validation
- **Priority:** P1 (High) | **Tags:** `@accounts @validation`
- **Preconditions:** Signed in as `ROLE_OPERATOR`.
- **Steps:**
  1. Open `/accounts`.
  2. Enter an invalid IBAN (fails ISO 13616 mod-97, e.g., `CZ0000000000000000000000`) into the IBAN search input.
  3. Submit search.
- **Expected Result:**
  - Inline validation hint is displayed.
  - **Zero** BFF `fetch` requests are sent to `account-service`.

### TC-ACC-02: Pagination & Bounded Request Cap (`limit=25`)
- **Priority:** P1 (High) | **Tags:** `@accounts @pagination`
- **Preconditions:** Signed in; >25 accounts mocked.
- **Steps:**
  1. Open `/accounts`, `/parties`, or `/transactions`.
  2. Inspect network request query parameters and DOM row count.
  3. Click `Load more`.
- **Expected Result:**
  - Initial request passes `limit=25`.
  - DOM renders 25 rows initially.
  - Clicking `Load more` fetches and appends the next slice.

### TC-ACC-03: Account Lifecycle (Create / Freeze / Close)
- **Priority:** P0 (Blocker) | **Tags:** `@accounts @rbac`
- **Preconditions:** Test 1 signed in as `ROLE_ADMIN`; Test 2 signed in as `ROLE_OPERATOR`.
- **Steps:**
  1. As `ROLE_ADMIN`, open `/accounts/new`, fill valid account details, and submit.
  2. On `/accounts/[id]`, trigger `Freeze`, then `Close`.
  3. As `ROLE_OPERATOR`, open `/accounts/[id]` and check `Close` button.
- **Expected Result:**
  - Single-flight mutation disables duplicate submit while in-flight.
  - Status transitions (`ACTIVE` → `FROZEN` → `CLOSED`) update the UI badge.
  - `ROLE_OPERATOR` cannot see or execute `Close` (`accounts:close` is `ROLE_ADMIN` only).

### TC-PAY-01: SEPA Instant & Verification of Payee (VoP)
- **Priority:** P0 (Blocker) | **Tags:** `@payments`
- **Preconditions:** Signed in as `ROLE_PAYMENTS`.
- **Steps:**
  1. Open `/sepa-instant`.
  2. Enter debtor/creditor IBAN, payee name, and amount.
  3. Run Verification of Payee (VoP) check.
  4. Confirm and submit payment.
- **Expected Result:**
  - VoP result (`MATCH`, `CLOSE_MATCH`, or `NO_MATCH`) renders clearly before confirmation.
  - Created payment appears in `/payments` and `/payments/[id]`.

### TC-PAY-02: Payment Rails Read-Only Consoles
- **Priority:** P2 (Medium) | **Tags:** `@payments @rbac`
- **Preconditions:** Signed in as `ROLE_PAYMENTS` or `ROLE_VIEWER`.
- **Steps:**
  1. Visit `/swift`, `/swift/[id]`, `/clearing`, `/settlements`, `/standing-orders`, `/sdd`.
- **Expected Result:**
  - Lists and details render with bounded pagination.
  - No unauthorized submit/approve controls are exposed on read-only SWIFT/clearing views.

### TC-TR-01: Treasury Deal & Limit Override
- **Priority:** P1 (High) | **Tags:** `@treasury @rbac`
- **Preconditions:** `ROLE_TREASURY_DEALER` and `ROLE_TREASURY_SENIOR_APPROVER` accounts.
- **Steps:**
  1. As `ROLE_TREASURY_DEALER`, create an FX/Treasury deal at `/treasury/deals/new` that breaches counterparty limit.
  2. As `ROLE_TREASURY_SENIOR_APPROVER`, open `/treasury/approvals` and override with reason.
- **Expected Result:**
  - Breach is flagged on the deal.
  - Override requires a non-empty reason and a different principal than the creator.

### TC-EOD-01: Day-End / Close Cockpit
- **Priority:** P1 (High) | **Tags:** `@operations @rbac`
- **Preconditions:** `ROLE_OPERATOR` and `ROLE_VIEWER`.
- **Steps:**
  1. As `ROLE_OPERATOR`, open `/day-end`, inspect completeness, and trigger manual catch-up close run.
  2. As `ROLE_VIEWER`, open `/day-end` and inspect controls.
- **Expected Result:**
  - Close run status updates for `ROLE_OPERATOR`.
  - `ROLE_VIEWER` cannot trigger `closings:run`.

---

## 4. Compliance, Risk, AML & AI Agent Surfaces (`TC-AML-*`, `TC-SAN-*`, `TC-KYC-*`, `TC-AGT-*`)

### TC-AML-01: AML Case Investigation & 4-Eyes Decision
- **Priority:** P0 (Blocker) | **Tags:** `@compliance @aml`
- **Preconditions:** Signed in as `ROLE_COMPLIANCE`.
- **Steps:**
  1. Open `/aml` and select a case to open `/aml/[id]`.
  2. Review source payment, party names, and four-eyes decision panel.
  3. Submit decision (`proposed` / `approved` / `rejected`).
- **Expected Result:**
  - Case details and evidence load cleanly.
  - Decision state enforces maker/checker separation.

### TC-SAN-01: Sanctions Screening & List Review
- **Priority:** P0 (Blocker) | **Tags:** `@compliance @sanctions`
- **Preconditions:** Signed in as `ROLE_COMPLIANCE`.
- **Steps:**
  1. Open `/sanctions`.
  2. Run an ad-hoc screening query.
  3. Inspect pending list changes and approval status.
- **Expected Result:**
  - Screening results render clearly.
  - Pending list changes require approval before activation.

### TC-KYC-01: KYC / Identity Cases / Legal Process
- **Priority:** P1 (High) | **Tags:** `@compliance @kyc`
- **Preconditions:** Signed in as `ROLE_KYC_REVIEWER` / `ROLE_LEGAL_OFFICER`.
- **Steps:**
  1. Filter cases on `/kyc`.
  2. Triage cases on `/identity-cases`.
  3. Inspect `/legal-process/inbox`.
- **Expected Result:**
  - Filters update queries cleanly.
  - Partial backend outages render graceful recovery states.

### TC-AGT-01: Shared AI Agent Insights Panel
- **Priority:** P1 (High) | **Tags:** `@ai @ops`
- **Preconditions:** Signed in on `/devops`, `/finops`, or `/iaops`.
- **Steps:**
  1. Open `/devops`, `/finops`, and `/iaops`.
  2. Inspect the area directly below top KPI/metric cards.
- **Expected Result:**
  - `AgentInsightsPanel` is mounted directly below KPIs.
  - Displays detector chip, severity, root-cause, and HITL approve/reject controls (or honest empty state).

---

## 5. Governance, Read-Only Security & Observability (`TC-SEC-*`, `TC-SYS-*`, `TC-OBS-*`)

### TC-SEC-01: Read-Only Security Scanner & Freshness
- **Priority:** P1 (High) | **Tags:** `@security @governance`
- **Preconditions:** Signed in; `/api/security` mocked.
- **Steps:**
  1. Load `/security` when report age is `< 45 min`.
  2. Load `/security` when report age is `> 45 min` or scanner is unreachable (fallback to `ci-bundle`).
- **Expected Result:**
  - Fresh report displays live `scanner` badge.
  - Stale/unreachable report displays `ci-bundle` fallback with explicit stale/warning indicator.
  - Zero `POST /scan` trigger buttons exist anywhere in the UI.

### TC-SYS-01: Test Intelligence & CI Evidence
- **Priority:** P2 (Medium) | **Tags:** `@system @governance`
- **Preconditions:** Signed in.
- **Steps:**
  1. Open `/system/tests` and `/system/readiness`.
- **Expected Result:**
  - Displays image-baked `test-results.json` metrics honestly (`0` for services without reports); no fabricated pass counts.

### TC-OBS-01: Service Map, Traces & Topology
- **Priority:** P2 (Medium) | **Tags:** `@observability`
- **Preconditions:** Signed in.
- **Steps:**
  1. Open `/services`, `/infrastructure/topology`, `/observability/traces`.
  2. Navigate topology nodes via keyboard (`Tab`, `Enter`).
- **Expected Result:**
  - Graphs/diagrams render with zero console errors.
  - Keyboard navigation works across topology nodes.

---

## 6. UI/UX, Bilingual i18n, Layout & Accessibility (`TC-I18N-*`, `TC-SHELL-*`, `TC-A11Y-*`, `TC-VIS-*`)

### TC-I18N-01: Bilingual Toggle (`cs` ↔ `en`)
- **Priority:** P1 (High) | **Tags:** `@i18n @ui`
- **Preconditions:** Signed in on any operator page.
- **Steps:**
  1. Click top-right language toggle from `EN` to `CS`.
  2. Inspect navigation chrome, headings, table headers, placeholders, `aria-label`s, badges, and `<DataUnavailable>` copy.
  3. Toggle back to `EN`.
- **Expected Result:**
  - All visible text and accessibility labels switch cleanly between English and Czech with zero untranslated keys.

### TC-SHELL-01: App-Shell Layout Coverage
- **Priority:** P1 (High) | **Tags:** `@layout @smoke`
- **Preconditions:** Signed in.
- **Steps:**
  1. Visit `/dashboard`, `/system/tests`, and `/treasury/deals`.
- **Expected Result:**
  - Every operator route renders inside `<Sidebar>` + `<Header>` + scrollable `<main>` (only `/auth/*` and `/` redirect are shell-less).

### TC-A11Y-01: Accessibility & Keyboard Navigation
- **Priority:** P0 (Blocker) | **Tags:** `@a11y`
- **Preconditions:** Any page / modal / drawer.
- **Steps:**
  1. Run Axe accessibility audit (`@axe-core/playwright` or ARIA/role checks).
  2. Open a modal/drawer and navigate via `Tab`, `Enter`, `Escape`, and Arrow keys.
  3. Verify mobile viewport (`375x812`) pointer target sizes.
- **Expected Result:**
  - Zero critical/serious accessibility violations.
  - Focus is trapped inside open dialogs/drawers and restored to trigger on close.

### TC-VIS-01: Light & Dark Theme Contrast
- **Priority:** P2 (Medium) | **Tags:** `@visual @a11y`
- **Preconditions:** `1440x900` viewport.
- **Steps:**
  1. Render key pages in `light` and `dark` color schemes.
- **Expected Result:**
  - Theme attributes/classes apply cleanly; contrast on critical controls meets WCAG thresholds (`maxDiffPixels: 0` in visual regression lane).

---

## 7. Dashboard, Navigation, Customer 360 & Onboarding (`TC-DASH-*`, `TC-SET-*`, `TC-C360-*`, `TC-ONB-*`)

### TC-DASH-01: Dashboard & Command Palette
- **Priority:** P1 (High) | **Tags:** `@dashboard @smoke`
- **Preconditions:** Signed in as `ROLE_OPERATOR`.
- **Steps:**
  1. Open `/dashboard`.
  2. Press `Control+k` (or `Meta+k`) to open Command Palette.
  3. Type `accounts` and press `Enter`.
- **Expected Result:**
  - Initial evidence cards load cleanly.
  - Command Palette filters matching routes and navigates to `/accounts` on `Enter`.

### TC-SET-01: Settings & Feedback
- **Priority:** P2 (Medium) | **Tags:** `@settings`
- **Preconditions:** Signed in.
- **Steps:**
  1. Open `/settings` and verify effective RBAC permissions/roles.
  2. Open `/feedback` and submit feedback (both success and simulated failure).
- **Expected Result:**
  - Effective roles/permissions display accurately.
  - Feedback form handles both success confirmation and graceful error states.

### TC-C360-01: Customer 360 & Parties
- **Priority:** P1 (High) | **Tags:** `@parties @c360`
- **Preconditions:** Signed in.
- **Steps:**
  1. Open `/parties`, verify `limit=25` pagination.
  2. Create a party at `/parties/new` and view `/parties/[id]`.
  3. Open `/customer-360`.
- **Expected Result:**
  - Party list paginates (`limit=25`).
  - `/customer-360` renders the customer context graph (accounts, AML cases, complaints, incidents).

### TC-ONB-01: Retail & Business Onboarding + PID
- **Priority:** P1 (High) | **Tags:** `@onboarding @rbac`
- **Preconditions:** Signed in as `ROLE_KYC_OPENER` / `ROLE_OPERATOR`.
- **Steps:**
  1. Open `/onboarding` and `/onboarding/analytics` (funnel).
  2. Open `/business-onboarding` (KYB attestation).
  3. Open `/pid` and trigger quick create.
- **Expected Result:**
  - Funnel metrics and KYB attestations render.
  - `/pid` enforces RBAC and single-flight creation.

---

## 8. Cards, Merchants & Lending (`TC-CRD-*`, `TC-MRC-*`, `TC-LND-*`)

### TC-CRD-01: Card Portfolio, Issuance & Lifecycle
- **Priority:** P1 (High) | **Tags:** `@cards @a11y`
- **Preconditions:** Signed in as `ROLE_OPERATOR` / `ROLE_ADMIN`.
- **Steps:**
  1. Open `/cards` and issue a card.
  2. Open `/cards/[id]` and trigger a state transition (`freeze` / `block` / `cancel`).
  3. Inspect `/cards/capabilities`, `/cards/tokens`, and `/cards/disputes`.
- **Expected Result:**
  - Issue and transition dialogs trap focus (A11y) and enforce idempotency/single-flight.
  - Token provenance and dispute deadlines display accurately.

### TC-MRC-01: Merchants Console
- **Priority:** P2 (Medium) | **Tags:** `@merchants`
- **Preconditions:** Signed in.
- **Steps:**
  1. Open `/merchants` and paginate through merchant list.
- **Expected Result:**
  - Bounded pagination loads cleanly and recovers gracefully on backend failure.

### TC-LND-01: Lending, Compliance Packs & Risk
- **Priority:** P1 (High) | **Tags:** `@lending @rbac`
- **Preconditions:** Signed in as `ROLE_LENDING_OFFICER` / `ROLE_CREDIT_RISK`.
- **Steps:**
  1. Open `/lending`, `/lending/applications/[id]`, `/lending/compliance-packs`, and `/lending/risk`.
- **Expected Result:**
  - Application details, risk scoring, and compliance pack decision reviews load and enforce role boundaries.

---

## 9. Balance Sheet, Ledger, FX, Fees & Interest (`TC-BAL-*`, `TC-LDG-*`)

### TC-BAL-01: Balance Sheet & Risk
- **Priority:** P1 (High) | **Tags:** `@finance @rbac`
- **Preconditions:** Signed in as `ROLE_RISK` / `ROLE_FINANCE` (and negative check with non-finance role).
- **Steps:**
  1. Open `/balance-sheet`, `/balance-sheet/snapshots/[id]`, `/balance-sheet/curve-sets`, `/balance-sheet/ledger-backfill`.
  2. Attempt access with a non-finance/risk role.
- **Expected Result:**
  - Snapshots, IRRBB/liquidity metrics, curve sets, and backfill/void views load for authorized roles.
  - Non-finance/risk roles are restricted per RBAC.

### TC-LDG-01: Ledger, FX, Fees & Interest
- **Priority:** P1 (High) | **Tags:** `@ledger @rbac`
- **Preconditions:** Signed in as `ROLE_OPERATOR` / `ROLE_VIEWER` (and `ROLE_PAYMENTS` negative check for `/interest`).
- **Steps:**
  1. Open `/ledger`, `/fx` (trigger rate refresh & inspect trend), `/fees`, and `/interest`.
  2. Open `/interest` as `ROLE_PAYMENTS` without `VIEWER`/`OPERATOR`/`ADMIN`.
- **Expected Result:**
  - Ledger entries, FX refresh feedback, fee schedules, and interest accruals render.
  - `ROLE_PAYMENTS` without `VIEWER`/`OPERATOR`/`ADMIN` is denied `/interest`.

---

## 10. Pension & Product Studio / Catalog / Markets (`TC-PEN-*`, `TC-PRD-*`)

### TC-PEN-01: Pension Management
- **Priority:** P2 (Medium) | **Tags:** `@pension @rbac`
- **Preconditions:** Signed in as `ROLE_PENSION_PRODUCT_OWNER` / `ROLE_PENSION_LEGAL_APPROVER`.
- **Steps:**
  1. Open `/pension`, `/pension/applications/[id]`, `/pension/contracts/[id]`.
  2. Inspect sub-views (`contributions`, `funds`, `holdings`, `incentives`, `mandates`, `payouts`, `queues`, `strategies`, `annuity`).
- **Expected Result:**
  - Contract/application evidence loads; legal/product owner approvals respect role separation.

### TC-PRD-01: Product Catalog & Studio
- **Priority:** P1 (High) | **Tags:** `@catalog @rbac`
- **Preconditions:** Signed in as `CATALOG_SCOPE_AUTHOR` / `CATALOG_SCOPE_PUBLISH`.
- **Steps:**
  1. Open `/product-catalog`, `/product-studio`, `/product-studio/passport-grants`, `/markets/grants`.
  2. Verify validation, drift banner, and publish gate.
- **Expected Result:**
  - Schema-driven forms validate inputs; drift banner surfaces catalog mismatches.
  - Publish actions require `CATALOG_SCOPE_PUBLISH`.

---

## 11. Campaigns, Segments, Loyalty, Comms & Document Templates (`TC-CMP-*`, `TC-LOY-*`, `TC-COM-*`)

### TC-CMP-01: Campaigns, Referrals & Segments
- **Priority:** P1 (High) | **Tags:** `@marketing @rbac`
- **Preconditions:** Signed in as `ROLE_MARKETING` / `ROLE_OPERATOR`.
- **Steps:**
  1. Create campaign at `/campaigns/new` and inspect `/campaigns/[id]`.
  2. Create referral at `/campaigns/referrals/new` and visit `/r/[token]`.
  3. Create segment at `/segments/new`.
- **Expected Result:**
  - Authoring flows enforce single-flight submit.
  - `/r/[token]` renders public referral landing.
  - `ROLE_MARKETING` cannot self-publish referrals.

### TC-LOY-01: Loyalty & Gamification
- **Priority:** P2 (Medium) | **Tags:** `@loyalty`
- **Preconditions:** Signed in.
- **Steps:**
  1. Open `/loyalty` and `/loyalty/game`.
- **Expected Result:**
  - Loyalty metrics and game catalog/course/scene preview render without console errors.

### TC-COM-01: Communication, Notifications & Templates
- **Priority:** P1 (High) | **Tags:** `@comms @a11y @rbac`
- **Preconditions:** Signed in as `ROLE_COMMS_EDITOR` / `ROLE_COMMS_APPROVER`.
- **Steps:**
  1. Edit persona style at `/communication/edit/[personaKey]`.
  2. Inspect `/communication/notification-templates`, `/notifications`, `/document-templates`.
- **Expected Result:**
  - Template editor dialog meets A11y rules.
  - Notification approvals and document template lifecycle transitions enforce maker/checker and RBAC.

---

## 12. Approvals, Delegations, Regulatory, Fraud & Temporal (`TC-APR-*`, `TC-REG-*`, `TC-TMP-*`)

### TC-APR-01: Approvals & Delegations Queues
- **Priority:** P0 (Blocker) | **Tags:** `@approvals @rbac`
- **Preconditions:** Signed in as `ROLE_SUPERVISOR` / `ROLE_ADMIN`.
- **Steps:**
  1. Open `/approvals` and sub-queues (`/approvals/communication`, `/approvals/delegation/[id]`, `/approvals/sca/[id]`, `/approvals/settlement/[id]`).
  2. Open `/delegations` and `/delegations/mcp-channel`.
- **Expected Result:**
  - Queue items, risk/authority history, and effective access checks render; decisions update queue state cleanly.

### TC-REG-01: Regulatory, Consents, Fraud & Privacy
- **Priority:** P1 (High) | **Tags:** `@regulatory @compliance`
- **Preconditions:** Signed in as `ROLE_COMPLIANCE` / `ROLE_AUDITOR`.
- **Steps:**
  1. Open `/regulatory`, `/consents`, `/fraud`, `/reporting`, `/audit`, `/privacy`.
- **Expected Result:**
  - Statutory returns respect period safety; lazy charts on `/reporting` load on demand; `/audit` and `/consents` support bounded search and recovery.

### TC-TMP-01: Temporal Workflows
- **Priority:** P2 (Medium) | **Tags:** `@temporal`
- **Preconditions:** Signed in.
- **Steps:**
  1. Open `/temporal` and `/temporal/flow`.
- **Expected Result:**
  - BPMN workflow status and diagrams render with accessible controls and honest status truth.

---

## 13. Docs Hub & System Sub-Consoles (`TC-DOC-*`, `TC-SYS-02`)

### TC-DOC-01: Docs Hub & Diagrams
- **Priority:** P2 (Medium) | **Tags:** `@docs @a11y`
- **Preconditions:** Signed in.
- **Steps:**
  1. Open `/docs/adr`, `/docs/api`, `/docs/auth-flow`, `/docs/bcp`, `/docs/service-map`, `/docs/threat-models`.
- **Expected Result:**
  - Lazy Mermaid diagrams render without blocking initial load; API catalog supports keyboard navigation; dark/light themes maintain contrast.

### TC-SYS-02: System Agent (MCP), Config, Health & Inventory
- **Priority:** P1 (High) | **Tags:** `@system @mcp @rbac`
- **Preconditions:** Signed in as `ROLE_ADMIN` / `ROLE_OPERATOR`.
- **Steps:**
  1. Open `/system/agent`, `/system/config`, `/system/health`, `/system/inventory`, `/system/tests/web`, `/system/tests/mobile`.
- **Expected Result:**
  - MCP operator console enforces tool-domain gates; failure classification distinguishes unconfigured vs. upstream errors; web/mobile test suites render accurately.
