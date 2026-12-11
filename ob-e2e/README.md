# OpenBank Admin Portal (`ob-e2e`) — Playwright + TypeScript UI Automation Framework

A **Playwright + TypeScript** end-to-end UI automation framework for the **OpenBank Admin Portal (`openbank-admin-ui`)**, combining a Page Object Model (POM) architecture, custom Playwright fixtures, role-based operator profiles, and AI-assisted test generation context.

Target Application: `openbank-admin-ui` (default `http://localhost:3000`, configurable via `APP_BASE_URL` in `.env`)

---

## Architecture & Project Structure

| Layer / Component | Location | Purpose |
|---|---|---|
| **Automation Context & Rules** | [`playwright-mcp-context.md`](./playwright-mcp-context.md) | Coding and automation conventions for Playwright + TypeScript |
| **Test Plan & Prompts** | [`prompts/testplan.md`](./prompts/testplan.md) & [`prompts/utilitis_prompt.md`](./prompts/utilitis_prompt.md) | Master test plan, test case inventory, and utility generation prompts |
| **Documentation** | [`docs/Framework-Step-By-Step.md`](./docs/Framework-Step-By-Step.md) & [`docs/test-cases.md`](./docs/test-cases.md) | Step-by-step framework guide and detailed test case specifications |
| **Constants** | [`constants/routes.ts`](./constants/routes.ts) & [`constants/users.ts`](./constants/users.ts) | Centralized `ROUTES` paths and `OPERATOR_USERS` role profiles |
| **Page Objects** | [`pages/`](./pages/) | Typed POM classes extending `BasePage` |
| **Custom Fixtures** | [`fixtures/uiFixture.ts`](./fixtures/uiFixture.ts) | Dependency injection exposing all page objects (`UiFixtures`) |
| **Test Data & Utilities** | [`testdata/users.json`](./testdata/users.json) & [`utils/`](./utils/) | Role capability matrix, Faker data generator (`RandomDataUtil`), file reader (`DataProvider`), and helpers (`Helper`) |
| **Automated Test Suites** | [`tests/web/`](./tests/web/) | 8 Playwright `.spec.ts` suites covering auth, RBAC, core banking, compliance, governance, degradation, operations, and UX/a11y/i18n |

---

## Page Objects & Operator Roles

### Page Object Models (`pages/`)
- `BasePage.ts` — Shared shell locators (`sidebar`, `header`, `mainContent`, `languageToggle`, `commandPaletteDialog`, `commandPaletteInput`), `navigateTo()`, and `signInAs(role)` session cookie helper.
- `LoginPage.ts` — `/auth/login` form interactions and authentication gates.
- `DashboardPage.ts` — `/dashboard` overview metrics and navigation.
- `AccountsPage.ts` — `/accounts`, `/accounts/new`, `/parties`, and `/customer-360` workflows.
- `PaymentsPage.ts` — `/payments`, `/sepa-instant`, `/swift`, and `/treasury/*` workflows.
- `CompliancePage.ts` — `/aml`, `/sanctions`, `/kyc`, and AI agent insight surfaces (`/devops`, `/finops`, `/iaops`).
- `GovernancePage.ts` — `/security`, `/system/tests`, `/services`, `/docs/adr`, and `/audit` consoles.
- `OperationsPage.ts` — `/day-end`, `/approvals`, `/cards`, `/lending`, `/ledger`, `/interest`, `/product-catalog`, `/campaigns/*`, `/settings`, `/feedback`, and `/transactions`.

### Operator Roles (`constants/users.ts`)
- `ROLE_OPERATOR` (`OPERATOR`)
- `ROLE_VIEWER` (`VIEWER`)
- `ROLE_ADMIN` (`ADMIN`)
- `ROLE_COMPLIANCE` (`COMPLIANCE`)
- `ROLE_PAYMENTS` (`PAYMENTS`)
- `ROLE_TREASURY_DEALER` (`TREASURY_DEALER`)
- `ROLE_TREASURY_SENIOR_APPROVER` (`TREASURY_SENIOR_APPROVER`)
- `ROLE_MARKETING` (`MARKETING`)
- `ROLE_SUPERVISOR` (`SUPERVISOR`)

---

## Test Coverage (`tests/web/`)

- `auth.spec.ts` — Unauthenticated route gates, BFF bearer relay rejection (`401`), and login flows.
- `auth-rbac.spec.ts` — Role-based access control (`ROLE_VIEWER` read-only vs. `ROLE_ADMIN` / `ROLE_OPERATOR` privileged actions, four-eyes segregation).
- `core-banking.spec.ts` — Accounts, IBAN validation, pagination, Customer 360, and payment rails (`SEPA Instant`, `SWIFT`, `Treasury`).
- `compliance-ai.spec.ts` — AML case investigation, sanctions screening, KYC filtering, and `AgentInsightsPanel` HITL controls.
- `governance-observability.spec.ts` — Read-only security scanner freshness, test intelligence (`/system/tests`), service map, and audit views.
- `graceful-degradation.spec.ts` — Clean `<DataUnavailable />` rendering for undeployed (`404`), unreachable (`502`), unauthorized (`401`/`403`), and empty (`200 []`) states.
- `operations-domains.spec.ts` — Day-end close cockpit, approvals, cards, lending, ledger, interest, product catalog, campaigns, settings, and feedback.
- `ux-a11y-i18n.spec.ts` — Bilingual `cs` / `en` parity, app-shell layout coverage, keyboard navigation, and accessibility checks.

---

## Getting Started

### Prerequisites
- **Node.js** (>= 18)
- **npm**
- Running `openbank-admin-ui` instance (or `APP_BASE_URL` pointing to target environment)

### Installation
```powershell
npm install
npx playwright install chromium
```

### Environment Configuration
Copy `.env.example` to `.env` and adjust as needed:
```env
APP_BASE_URL=http://localhost:3000
OB_OPERATOR_USER=operator@openbank.local
OB_OPERATOR_PASS=operator-test-pass
```

---

## Running Tests & Reporting

### TypeScript check
```powershell
npm run typecheck
```

### Run all tests (headless)
```powershell
npm test
```

### Run smoke-tagged tests (`@smoke`)
```powershell
npm run test:smoke
```

### Run auth suite
```powershell
npm run test:auth
```

### Run tests in headed mode
```powershell
npm run test:headed
```

### Run tests in Playwright Interactive UI mode
```powershell
npm run test:ui
```

### View HTML report
```powershell
npm run test:report
```
JUnit XML results are also written to `reports/results.xml`.
