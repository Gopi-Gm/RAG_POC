import type { Locator, Page } from '@playwright/test';
import { ROUTES } from '@constants/routes.js';
import { BasePage } from './BasePage.js';

export class GovernancePage extends BasePage {
  readonly securitySourceBadge: Locator;
  readonly staleWarningBanner: Locator;
  readonly agentInsightsPanel: Locator;
  readonly detectorChip: Locator;
  readonly hitlApproveButton: Locator;
  readonly systemTestRows: Locator;
  readonly serviceMapGraph: Locator;

  constructor(page: Page) {
    super(page);
    this.securitySourceBadge = page.getByTestId('security-source-badge');
    this.staleWarningBanner = page.getByTestId('security-stale-warning');
    this.agentInsightsPanel = page.getByTestId('agent-insights-panel');
    this.detectorChip = page.getByTestId('detector-chip');
    this.hitlApproveButton = page.getByRole('button', { name: /approve insight/i });
    this.systemTestRows = page.getByTestId('system-test-row');
    this.serviceMapGraph = page.getByTestId('service-map-graph');
  }

  async openSecurity(): Promise<void> {
    await this.navigateTo(ROUTES.SECURITY);
  }

  async openDevOps(): Promise<void> {
    await this.navigateTo(ROUTES.DEVOPS);
  }

  async openSystemTests(): Promise<void> {
    await this.navigateTo(ROUTES.SYSTEM_TESTS);
  }

  async openServices(): Promise<void> {
    await this.navigateTo(ROUTES.SERVICES);
  }
}
