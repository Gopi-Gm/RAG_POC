import type { Locator, Page } from '@playwright/test';
import { ROUTES } from '@constants/routes.js';
import { BasePage } from './BasePage.js';

export class AccountsPage extends BasePage {
  readonly ibanSearchInput: Locator;
  readonly searchButton: Locator;
  readonly validationHint: Locator;
  readonly accountRows: Locator;
  readonly loadMoreButton: Locator;
  readonly createAccountButton: Locator;
  readonly freezeButton: Locator;
  readonly closeButton: Locator;
  readonly statusBadge: Locator;

  constructor(page: Page) {
    super(page);
    this.ibanSearchInput = page.getByLabel(/iban/i);
    this.searchButton = page.getByRole('button', { name: /search/i });
    this.validationHint = page.getByTestId('iban-validation-hint');
    this.accountRows = page.getByTestId('account-row');
    this.loadMoreButton = page.getByRole('button', { name: /load more/i });
    this.createAccountButton = page.getByRole('button', { name: /create account/i });
    this.freezeButton = page.getByRole('button', { name: /freeze/i });
    this.closeButton = page.getByRole('button', { name: /close account/i });
    this.statusBadge = page.getByTestId('account-status-badge');
  }

  async open(): Promise<void> {
    await this.navigateTo(ROUTES.ACCOUNTS);
  }

  async openNew(): Promise<void> {
    await this.navigateTo(ROUTES.ACCOUNTS_NEW);
  }

  async searchByIban(iban: string): Promise<void> {
    await this.ibanSearchInput.fill(iban);
    await this.searchButton.click();
  }
}
