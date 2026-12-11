# OpenBank Admin Portal (`ob-e2e`) — Playwright + TypeScript Automation Framework

# Step-By-Step Guide

## Building an Enterprise UI Automation Framework with Playwright and TypeScript

### Introduction

This guide walks step-by-step through the architecture, setup, and execution of the **`ob-e2e` UI Test Automation Framework** for the **OpenBank Admin Portal (`openbank-admin-ui`)** using **Playwright**, **TypeScript**, and the **Page Object Model (POM)** pattern.

The framework tests the Next.js App Router + BFF operator portal (`http://localhost:3000` by default), covering Auth.js route guards, RBAC across 9 operator roles, core banking and payment rails, compliance and AI agent surfaces, graceful degradation states, and bilingual (`cs` / `en`) accessibility.

---

## Glossary: Key Architecture Terms

| Term | Description |
| :--- | :--- |
| **Playwright Test** | End-to-end testing runner (`@playwright/test`) with auto-waiting, route interception (`page.route()`), and browser context isolation. |
| **Page Object Model (POM)** | Design pattern where portal pages and shared shell interactions are encapsulated in TypeScript classes under `pages/`. |
| **Custom Fixtures (`fixtures/uiFixture.ts`)** | Dependency injection extending Playwright's `test` with typed `UiFixtures` for all Page Objects. |
| **Centralized Constants (`constants/`)** | Typed catalogs for application routes (`ROUTES`) and operator credentials/roles (`OPERATOR_USERS`). |
| **HTML & JUnit Reports (`reports/`)** | Interactive Playwright HTML report (`reports/index.html`) and CI-friendly JUnit XML (`reports/results.xml`). |
| **AI Generation Context** | `playwright-mcp-context.md`, `prompts/testplan.md`, and `docs/test-cases.md` guiding consistent test and POM authoring. |

---

## Prerequisites

1. **Node.js (LTS version 18 or higher)**: https://nodejs.org/
2. **Playwright Chromium Browser**:
   ```powershell
   npx playwright install chromium
   ```
3. **Environment File**: Copy `.env.example` to `.env` inside `ob-e2e/`:
   ```env
   APP_BASE_URL=http://localhost:3000
   OB_OPERATOR_USER=operator@openbank.local
   OB_OPERATOR_PASS=operator-test-pass
   ```

---

# Step by Step: Framework Architecture

---

## Step 1 — Project Folder Structure

```text
ob-e2e/
├── .env.example                            # Template for APP_BASE_URL and operator credentials
├── .gitignore                              # Exclusions (node_modules, .env, test-results, reports)
├── package.json                            # Dependencies & NPM test/typecheck scripts
├── playwright.config.ts                    # Central Playwright runner configuration
├── tsconfig.json                           # TypeScript strict config & @path aliases
├── playwright-mcp-context.md               # AI coding & automation conventions
├── README.md                               # Quickstart & framework overview
│
├── constants/
│   ├── routes.ts                           # Centralized portal URL paths (ROUTES)
│   └── users.ts                            # Operator role profiles (OPERATOR_USERS)
│
├── pages/                                  # Page Object Models (POM)
│   ├── BasePage.ts                         # Abstract base page: shell locators, navigateTo, signInAs
│   ├── LoginPage.ts                        # /auth/login authentication page
│   ├── DashboardPage.ts                    # /dashboard overview & command palette
│   ├── AccountsPage.ts                     # /accounts, /accounts/new, /parties, /customer-360
│   ├── PaymentsPage.ts                     # /payments, /sepa-instant, /swift, /treasury/*
│   ├── CompliancePage.ts                   # /aml, /sanctions, /kyc, AI insights surfaces
│   ├── GovernancePage.ts                   # /security, /system/tests, /services, /docs/adr, /audit
│   └── OperationsPage.ts                   # /day-end, /approvals, /cards, /lending, /ledger, etc.
│
├── fixtures/
│   └── uiFixture.ts                        # Custom Playwright test fixture (UiFixtures)
│
├── testdata/
│   └── users.json                          # Role capability matrix (ROLE_OPERATOR, ROLE_VIEWER, ROLE_ADMIN)
│
├── utils/                                  # Reusable utilities
│   ├── dataGenerator.ts                    # RandomDataUtil (Faker-backed names, IBAN, BIC, amounts)
│   ├── DataReader.ts                       # DataProvider (JSON, CSV, Excel readers)
│   └── helper.ts                           # Helper (currency/price string parsing)
│
├── prompts/
│   ├── testplan.md                         # Master testing plan & test case matrix
│   └── utilitis_prompt.md                  # Prompt specification for utils/
│
├── docs/
│   ├── Framework-Step-By-Step.md           # This architecture & setup guide
│   └── test-cases.md                       # Detailed test case specifications (TC-*)
│
├── tests/
│   └── web/                                # Modular Playwright test specifications
│       ├── auth.spec.ts                    # Unauthenticated route gates & login flows
│       ├── auth-rbac.spec.ts               # Role-based access control & four-eyes checks
│       ├── core-banking.spec.ts            # Accounts, IBAN validation, payments & treasury
│       ├── compliance-ai.spec.ts           # AML, sanctions, KYC & AgentInsightsPanel
│       ├── governance-observability.spec.ts # Security scanner freshness, system tests, audit
│       ├── graceful-degradation.spec.ts    # <DataUnavailable /> handling for 404/502/401/empty
│       ├── operations-domains.spec.ts      # Day-end, approvals, lending, ledger, settings
│       └── ux-a11y-i18n.spec.ts            # Bilingual cs/en parity, app-shell & accessibility
│
├── reports/                                # Generated HTML report & results.xml
└── test-results/                           # Failure traces, screenshots & videos
```

---

## Step 2 — Configuration Files

### 1. `playwright.config.ts`
```ts
import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';

dotenv.config();

export default defineConfig({
  testDir: './tests',
  timeout: 30 * 1000,
  expect: { timeout: 5000 },
  fullyParallel: false,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: 'reports' }],
    ['junit', { outputFile: 'reports/results.xml' }],
  ],
  use: {
    baseURL: process.env.APP_BASE_URL || 'http://localhost:3000',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
```

### 2. `tsconfig.json`
Configures strict TypeScript with `Node16` module resolution and path aliases (`@pages/*`, `@fixtures/*`, `@constants/*`, `@utils/*`, `@testdata/*`):
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "Node16",
    "moduleResolution": "node16",
    "types": ["node", "@playwright/test"],
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "baseUrl": "./",
    "paths": {
      "@pages/*": ["pages/*"],
      "@fixtures/*": ["fixtures/*"],
      "@constants/*": ["constants/*"],
      "@utils/*": ["utils/*"],
      "@testdata/*": ["testdata/*"]
    }
  },
  "include": ["**/*.ts"],
  "exclude": ["node_modules", "reports"]
}
```

---

## Step 3 — Centralized Constants (`constants/`)

- **`constants/routes.ts`**: Exports `ROUTES` covering all `openbank-admin-ui` routes (`LOGIN`, `DASHBOARD`, `ACCOUNTS`, `ACCOUNTS_NEW`, `PARTIES`, `CUSTOMER_360`, `PAYMENTS`, `SEPA_INSTANT`, `SWIFT`, `TREASURY_DEALS_NEW`, `TREASURY_APPROVALS`, `DAY_END`, `AML`, `SANCTIONS`, `KYC`, `DEVOPS`, `FINOPS`, `IAOPS`, `SECURITY`, `SYSTEM_TESTS`, `SYSTEM_AGENT`, `SERVICES`, `APPROVALS`, `CARDS`, `LENDING`, `LEDGER`, `INTEREST`, `PRODUCT_CATALOG`, `CAMPAIGNS_NEW`, `CAMPAIGNS_REFERRALS_NEW`, `DOCS_ADR`, `SETTINGS`, `FEEDBACK`, `TRANSACTIONS`, `AUDIT`).
- **`constants/users.ts`**: Exports `OperatorProfile` and `OPERATOR_USERS` for `OPERATOR`, `VIEWER`, `ADMIN`, `COMPLIANCE`, `PAYMENTS`, `TREASURY_DEALER`, `TREASURY_SENIOR_APPROVER`, `MARKETING`, and `SUPERVISOR`, reading credentials from `process.env` with local defaults.

---

## Step 4 — Page Object Models (`pages/`)

- **`BasePage.ts`**: Abstract base class holding shared app-shell locators (`sidebar`, `header`, `mainContent`, `languageToggle`, `commandPaletteDialog`, `commandPaletteInput`), `navigateTo(route)`, and `signInAs(role)` (sets the `ob-session` cookie on the browser context).
- **`LoginPage.ts`**: Encapsulates `/auth/login` inputs, sign-in actions, and unauthenticated redirect checks.
- **`DashboardPage.ts`**: Encapsulates `/dashboard` evidence cards and navigation.
- **`AccountsPage.ts`**: Encapsulates `/accounts`, `/accounts/new`, `/parties`, and `/customer-360` interactions.
- **`PaymentsPage.ts`**: Encapsulates `/payments`, `/sepa-instant`, `/swift`, and `/treasury/*` workflows.
- **`CompliancePage.ts`**: Encapsulates `/aml`, `/sanctions`, `/kyc`, and AI insights panels.
- **`GovernancePage.ts`**: Encapsulates `/security`, `/system/tests`, `/services`, `/docs/adr`, and `/audit`.
- **`OperationsPage.ts`**: Encapsulates `/day-end`, `/approvals`, `/cards`, `/lending`, `/ledger`, `/interest`, `/product-catalog`, `/campaigns/*`, `/settings`, `/feedback`, and `/transactions`.

---

## Step 5 — Custom Fixtures (`fixtures/uiFixture.ts`)

Extends Playwright's `test` with `UiFixtures` dependency injection and re-exports `expect`:
```ts
export type UiFixtures = {
  loginPage: LoginPage;
  dashboardPage: DashboardPage;
  accountsPage: AccountsPage;
  paymentsPage: PaymentsPage;
  compliancePage: CompliancePage;
  governancePage: GovernancePage;
  operationsPage: OperationsPage;
};
```
Every spec under `tests/web/` imports `{ test, expect }` from `../../fixtures/uiFixture.js` instead of instantiating Page Objects manually.

---

## Step 6 — Test Data & Utilities (`testdata/` & `utils/`)

- **`testdata/users.json`**: Defines role capability expectations (`canCreateAccount`, `canCloseAccount`) for `ROLE_OPERATOR`, `ROLE_VIEWER`, and `ROLE_ADMIN`.
- **`utils/dataGenerator.ts` (`RandomDataUtil`)**: Faker-backed generators for names, emails, IBANs, BICs, and transfer amounts (`getFirstName`, `getLastName`, `getFullName`, `getEmail`, `getIban`, `getBic`, `getTransferAmount`).
- **`utils/DataReader.ts` (`DataProvider`)**: Static file readers for JSON (`readJson`), CSV (`readCsv`), and Excel (`readExcel`).
- **`utils/helper.ts` (`Helper`)**: Formatting/parsing helpers (`convertPriceToNumber`).

---

## Step 7 — Modular Test Suites (`tests/web/`)

| Test Suite | Purpose & Coverage |
| :--- | :--- |
| `auth.spec.ts` | Unauthenticated route guards (`/dashboard`, `/accounts`, `/approvals`), BFF `401` enforcement, and login flows. |
| `auth-rbac.spec.ts` | Role-based read/write enforcement and four-eyes maker-checker segregation across operator roles. |
| `core-banking.spec.ts` | Account creation/lifecycle, ISO 13616 mod-97 IBAN validation, pagination, SEPA Instant / VoP, SWIFT, and Treasury deals. |
| `compliance-ai.spec.ts` | AML case investigation, sanctions screening, KYC filtering, and `AgentInsightsPanel` HITL controls. |
| `governance-observability.spec.ts` | Read-only `/security` freshness badges, `/system/tests` metrics, `/services` topology, and `/audit`. |
| `graceful-degradation.spec.ts` | `<DataUnavailable />` rendering for `404 Unknown service`, `502` unreachable, `401`/`403`, and empty `[]` responses. |
| `operations-domains.spec.ts` | Day-end close cockpit, approvals, cards, lending, ledger, interest, product catalog, campaigns, settings, and feedback. |
| `ux-a11y-i18n.spec.ts` | Bilingual `cs` / `en` switching, app-shell coverage (`Sidebar` + `Header` + `main`), keyboard navigation, and accessibility. |

---

## Step 8 — NPM Execution Scripts (`package.json`)

```json
"scripts": {
  "typecheck": "tsc --noEmit",
  "test": "playwright test",
  "test:headed": "playwright test --headed",
  "test:ui": "playwright test --ui",
  "test:smoke": "playwright test --grep @smoke",
  "test:auth": "playwright test tests/web/auth.spec.ts",
  "test:report": "playwright show-report reports"
}
```

---

## Step 9 — Type-Checking, Executing Tests & Viewing Reports

### Type-check the framework
```powershell
npm run typecheck
```

### Headless execution
```powershell
npm test
# Or smoke tests / auth suite
npm run test:smoke
npm run test:auth
```

### Headed & Interactive UI execution
```powershell
npm run test:headed
npm run test:ui
```

### View HTML report
```powershell
npm run test:report
```
Playwright also outputs JUnit XML to `reports/results.xml` and failure artifacts (traces, screenshots, videos) to `test-results/`.

---

## Step 10 — Extending the Framework

1. Review [`prompts/testplan.md`](../prompts/testplan.md) and [`docs/test-cases.md`](./test-cases.md) for scenario requirements.
2. Follow [`playwright-mcp-context.md`](../playwright-mcp-context.md) for locator priority (`getByRole` → `getByLabel` → `getByText` → `getByPlaceholder` → `getByTestId`), POM conventions, and fixture wiring.
3. Add new routes to `constants/routes.ts`, Page Objects to `pages/`, register them in `fixtures/uiFixture.ts`, and add specs under `tests/web/`.
4. Run `npm run typecheck` and `npm test` to verify changes.
