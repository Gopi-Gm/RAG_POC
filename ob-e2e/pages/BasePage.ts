import type { Locator, Page } from '@playwright/test';

export abstract class BasePage {
  readonly sidebar: Locator;
  readonly header: Locator;
  readonly mainContent: Locator;
  readonly languageToggle: Locator;
  readonly commandPaletteDialog: Locator;
  readonly commandPaletteInput: Locator;

  constructor(protected readonly page: Page) {
    this.sidebar = page.getByRole('navigation', { name: /sidebar|main/i });
    this.header = page.getByRole('banner');
    this.mainContent = page.getByRole('main');
    this.languageToggle = page.getByRole('button', { name: /language|en|cs/i });
    this.commandPaletteDialog = page.getByRole('dialog', { name: /command palette/i });
    this.commandPaletteInput = page.getByPlaceholder(/search routes|command/i);
  }

  async navigateTo(route: string): Promise<void> {
    await this.page.goto(route, { waitUntil: 'domcontentloaded' });
  }

  async signInAs(role: string): Promise<void> {
    const baseUrl = process.env.APP_BASE_URL || 'http://localhost:3000';
    await this.page.context().addCookies([
      {
        name: 'ob-session',
        value: role,
        url: baseUrl,
      },
    ]);
  }

  async clearSession(): Promise<void> {
    await this.page.context().clearCookies();
  }

  async currentPath(): Promise<string> {
    return new URL(this.page.url()).pathname;
  }

  async toggleLanguage(): Promise<void> {
    await this.languageToggle.click();
  }

  async openCommandPalette(): Promise<void> {
    await this.page.keyboard.press('Control+k');
  }

  dataUnavailable(kind: 'not_deployed' | 'unreachable' | 'unauthorized' | 'no_data'): Locator {
    return this.page.getByTestId(`data-unavailable-${kind}`);
  }
}
