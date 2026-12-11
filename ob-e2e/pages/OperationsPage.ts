import type { Locator, Page } from '@playwright/test';
import { ROUTES } from '@constants/routes.js';
import { BasePage } from './BasePage.js';

export class OperationsPage extends BasePage {
  readonly triggerCloseButton: Locator;
  readonly closeStatusBadge: Locator;
  readonly stepUpDialog: Locator;
  readonly stepUpConfirmButton: Locator;
  readonly publishButton: Locator;
  readonly approvalQueueRows: Locator;
  readonly cardIssueButton: Locator;
  readonly cardDialog: Locator;

  constructor(page: Page) {
    super(page);
    this.triggerCloseButton = page.getByRole('button', { name: /run catch-up close/i });
    this.closeStatusBadge = page.getByTestId('close-run-status');
    this.stepUpDialog = page.getByRole('dialog', { name: /step-up/i });
    this.stepUpConfirmButton = page.getByRole('button', { name: /verify step-up/i });
    this.publishButton = page.getByRole('button', { name: /publish/i });
    this.approvalQueueRows = page.getByTestId('approval-queue-row');
    this.cardIssueButton = page.getByRole('button', { name: /issue card/i });
    this.cardDialog = page.getByRole('dialog', { name: /issue card/i });
  }

  async openDayEnd(): Promise<void> {
    await this.navigateTo(ROUTES.DAY_END);
  }

  async openApprovals(): Promise<void> {
    await this.navigateTo(ROUTES.APPROVALS);
  }

  async openCards(): Promise<void> {
    await this.navigateTo(ROUTES.CARDS);
  }

  async openReferralsNew(): Promise<void> {
    await this.navigateTo(ROUTES.CAMPAIGNS_REFERRALS_NEW);
  }
}
