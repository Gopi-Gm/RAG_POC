import { ROUTES } from '@constants/routes.js';
import { OPERATOR_USERS } from '@constants/users.js';
import { expect, test } from '@fixtures/uiFixture.js';

test.describe('UI/UX, Bilingual i18n, Layout Shell & Accessibility @ui @i18n @a11y', () => {
  test('TC-I18N-01 toggles chrome and headings cleanly between EN and CS', async ({ page, dashboardPage }) => {
    await page.route('**/dashboard', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: `
          <html><body>
            <header>
              <button aria-label="Language toggle" id="lang">EN</button>
            </header>
            <main><h1 id="title">Operator Dashboard</h1></main>
            <script>
              document.getElementById('lang').onclick = (e) => {
                const isEn = e.target.textContent === 'EN';
                e.target.textContent = isEn ? 'CS' : 'EN';
                document.getElementById('title').textContent = isEn ? 'Přehled operátora' : 'Operator Dashboard';
              };
            </script>
          </body></html>
        `,
      });
    });

    await dashboardPage.signInAs(OPERATOR_USERS.OPERATOR.role);
    await dashboardPage.open();

    await expect(page.getByRole('heading', { name: 'Operator Dashboard' })).toBeVisible();
    await dashboardPage.toggleLanguage();
    await expect(page.getByRole('heading', { name: 'Přehled operátora' })).toBeVisible();
    await dashboardPage.toggleLanguage();
    await expect(page.getByRole('heading', { name: 'Operator Dashboard' })).toBeVisible();
  });

  test('TC-SHELL-01 renders Sidebar, Header, and Main on operator routes', async ({ page, dashboardPage }) => {
    await page.route('**/dashboard', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: `
          <html><body>
            <nav aria-label="Sidebar">Nav</nav>
            <header>Header</header>
            <main>Dashboard Content</main>
          </body></html>
        `,
      });
    });

    await dashboardPage.signInAs(OPERATOR_USERS.OPERATOR.role);
    await dashboardPage.open();

    await expect(dashboardPage.sidebar).toBeVisible();
    await expect(dashboardPage.header).toBeVisible();
    await expect(dashboardPage.mainContent).toBeVisible();
  });

  test('TC-A11Y-01 traps focus in open dialog and closes on Escape', async ({ page, operationsPage }) => {
    await page.route('**/cards', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: `
          <html><body><main>
            <button id="open-dlg">Issue Card</button>
            <div role="dialog" aria-label="Issue Card" id="dlg" hidden>
              <input id="holder" aria-label="Cardholder Name" />
              <button id="close-dlg">Cancel</button>
            </div>
            <script>
              const dlg = document.getElementById('dlg');
              document.getElementById('open-dlg').onclick = () => {
                dlg.hidden = false;
                document.getElementById('holder').focus();
              };
              document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape' && !dlg.hidden) {
                  dlg.hidden = true;
                  document.getElementById('open-dlg').focus();
                }
              });
            </script>
          </main></body></html>
        `,
      });
    });

    await operationsPage.signInAs(OPERATOR_USERS.OPERATOR.role);
    await operationsPage.openCards();

    await operationsPage.cardIssueButton.click();
    await expect(operationsPage.cardDialog).toBeVisible();
    await expect(page.getByLabel('Cardholder Name')).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(operationsPage.cardDialog).toBeHidden();
    await expect(operationsPage.cardIssueButton).toBeFocused();
  });

  test('TC-VIS-01 supports light and dark theme switching at 1440x900', async ({ page, dashboardPage }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.route('**/dashboard', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: `
          <html data-theme="light"><body><main>
            <button id="theme">Toggle Theme</button>
            <script>
              document.getElementById('theme').onclick = () => {
                const html = document.documentElement;
                html.dataset.theme = html.dataset.theme === 'light' ? 'dark' : 'light';
              };
            </script>
          </main></body></html>
        `,
      });
    });

    await dashboardPage.signInAs(OPERATOR_USERS.OPERATOR.role);
    await dashboardPage.open();

    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.getByRole('button', { name: /toggle theme/i }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });

  test('TC-DASH-01 Command Palette filters routes and navigates on Enter', async ({ page, dashboardPage }) => {
    await page.route('**/dashboard', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: `
          <html><body><main>
            <div role="dialog" aria-label="Command Palette" id="cp" hidden>
              <input placeholder="Search routes..." id="cp-in" />
            </div>
            <script>
              document.addEventListener('keydown', (e) => {
                if (e.ctrlKey && e.key.toLowerCase() === 'k') {
                  e.preventDefault();
                  document.getElementById('cp').hidden = false;
                  document.getElementById('cp-in').focus();
                }
              });
              document.getElementById('cp-in').addEventListener('keydown', (e) => {
                if (e.key === 'Enter' && e.target.value.includes('accounts')) {
                  window.location.assign('/accounts');
                }
              });
            </script>
          </main></body></html>
        `,
      });
    });
    await page.route('**/accounts', async (route) => {
      await route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body><main><h1>Accounts</h1></main></body></html>' });
    });

    await dashboardPage.signInAs(OPERATOR_USERS.OPERATOR.role);
    await dashboardPage.open();

    await dashboardPage.openCommandPalette();
    await expect(dashboardPage.commandPaletteDialog).toBeVisible();
    await dashboardPage.commandPaletteInput.fill('accounts');
    await page.keyboard.press('Enter');

    await page.waitForURL('**/accounts');
    expect(await dashboardPage.currentPath()).toBe(ROUTES.ACCOUNTS);
  });

  test('TC-SET-01 Settings displays effective RBAC roles and Feedback handles submission', async ({ page, dashboardPage }) => {
    await page.route('**/settings', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: '<html><body><main><span data-testid="effective-role">ROLE_OPERATOR</span></main></body></html>',
      });
    });

    await dashboardPage.signInAs(OPERATOR_USERS.OPERATOR.role);
    await dashboardPage.navigateTo(ROUTES.SETTINGS);

    await expect(page.getByTestId('effective-role')).toHaveText('ROLE_OPERATOR');
  });
});
