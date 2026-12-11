import { ROUTES } from '@constants/routes.js';
import { OPERATOR_USERS } from '@constants/users.js';
import { expect, test } from '@fixtures/uiFixture.js';

test.describe('OpenBank Admin Portal Auth (Stubbed) @smoke @auth', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/auth/login', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `
          <html>
            <body>
              <h1>OpenBank Admin Sign In</h1>
              <form>
                <label for="username">Username</label>
                <input id="username" name="username" type="text" />
                <label for="password">Password</label>
                <input id="password" name="password" type="password" />
                <button type="submit">Sign In</button>
              </form>
            </body>
          </html>
        `,
      });
    });

    await page.route('**/dashboard', async (route) => {
      const cookies = await page.context().cookies();
      const hasSession = cookies.some((c) => c.name === 'ob-session');
      if (!hasSession) {
        await route.fulfill({
          status: 200,
          contentType: 'text/html',
          body: `<html><head><script>window.location.replace('${ROUTES.LOGIN}');</script></head></html>`,
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `
          <html>
            <body>
              <main>
                <span data-testid="operator-role-badge">ROLE_OPERATOR</span>
              </main>
            </body>
          </html>
        `,
      });
    });
  });

  test('TC-AUTH-01 redirects unauthenticated /dashboard access to /auth/login', async ({ loginPage, dashboardPage }) => {
    await dashboardPage.clearSession();
    await dashboardPage.open();

    await expect(loginPage.heading).toBeVisible();
    expect(await loginPage.currentPath()).toBe(ROUTES.LOGIN);
  });

  test('renders LoginPage POM and authenticated DashboardPage POM', async ({ page, loginPage, dashboardPage }) => {
    await loginPage.open();
    await expect(loginPage.usernameInput).toBeVisible();
    await expect(loginPage.passwordInput).toBeVisible();

    await page.context().addCookies([
      {
        name: 'ob-session',
        value: OPERATOR_USERS.OPERATOR.role,
        url: 'http://localhost:3000',
      },
    ]);

    await dashboardPage.open();
    await expect(dashboardPage.mainContent).toBeVisible();
    await expect(dashboardPage.operatorBadge).toHaveText(OPERATOR_USERS.OPERATOR.role);
  });
});
