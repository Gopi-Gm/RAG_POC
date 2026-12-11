import type { Locator, Page } from '@playwright/test';
import { ROUTES } from '@constants/routes.js';
import { BasePage } from './BasePage.js';

export class DashboardPage extends BasePage {
  readonly mainContent: Locator;
  readonly operatorBadge: Locator;

  constructor(page: Page) {
    super(page);
    this.mainContent = page.getByRole('main');
    this.operatorBadge = page.getByTestId('operator-role-badge');
  }

  async open(): Promise<void> {
    await this.navigateTo(ROUTES.DASHBOARD);
  }
}
