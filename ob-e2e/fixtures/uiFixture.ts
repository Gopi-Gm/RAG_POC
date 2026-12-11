import { test as base } from '@playwright/test';
import { LoginPage } from '@pages/LoginPage.js';
import { DashboardPage } from '@pages/DashboardPage.js';
import { AccountsPage } from '@pages/AccountsPage.js';
import { PaymentsPage } from '@pages/PaymentsPage.js';
import { CompliancePage } from '@pages/CompliancePage.js';
import { GovernancePage } from '@pages/GovernancePage.js';
import { OperationsPage } from '@pages/OperationsPage.js';

export type UiFixtures = {
  loginPage: LoginPage;
  dashboardPage: DashboardPage;
  accountsPage: AccountsPage;
  paymentsPage: PaymentsPage;
  compliancePage: CompliancePage;
  governancePage: GovernancePage;
  operationsPage: OperationsPage;
};

export const test = base.extend<UiFixtures>({
  loginPage: async ({ page }, use) => {
    await use(new LoginPage(page));
  },
  dashboardPage: async ({ page }, use) => {
    await use(new DashboardPage(page));
  },
  accountsPage: async ({ page }, use) => {
    await use(new AccountsPage(page));
  },
  paymentsPage: async ({ page }, use) => {
    await use(new PaymentsPage(page));
  },
  compliancePage: async ({ page }, use) => {
    await use(new CompliancePage(page));
  },
  governancePage: async ({ page }, use) => {
    await use(new GovernancePage(page));
  },
  operationsPage: async ({ page }, use) => {
    await use(new OperationsPage(page));
  },
});

export { expect } from '@playwright/test';
