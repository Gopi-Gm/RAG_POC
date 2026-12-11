import type { Locator, Page } from '@playwright/test';
import { ROUTES } from '@constants/routes.js';
import { BasePage } from './BasePage.js';

export class PaymentsPage extends BasePage {
  readonly creditorIbanInput: Locator;
  readonly payeeNameInput: Locator;
  readonly amountInput: Locator;
  readonly verifyPayeeButton: Locator;
  readonly vopResultBadge: Locator;
  readonly submitPaymentButton: Locator;
  readonly approvePaymentButton: Locator;
  readonly paymentRows: Locator;

  constructor(page: Page) {
    super(page);
    this.creditorIbanInput = page.getByLabel(/creditor iban/i);
    this.payeeNameInput = page.getByLabel(/payee name/i);
    this.amountInput = page.getByLabel(/amount/i);
    this.verifyPayeeButton = page.getByRole('button', { name: /verify payee|vop/i });
    this.vopResultBadge = page.getByTestId('vop-result-badge');
    this.submitPaymentButton = page.getByRole('button', { name: /submit payment/i });
    this.approvePaymentButton = page.getByRole('button', { name: /approve/i });
    this.paymentRows = page.getByTestId('payment-row');
  }

  async openPayments(): Promise<void> {
    await this.navigateTo(ROUTES.PAYMENTS);
  }

  async openSepaInstant(): Promise<void> {
    await this.navigateTo(ROUTES.SEPA_INSTANT);
  }

  async openSwift(): Promise<void> {
    await this.navigateTo(ROUTES.SWIFT);
  }
}
