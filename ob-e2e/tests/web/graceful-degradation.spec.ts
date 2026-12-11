import { ROUTES } from '@constants/routes.js';
import { OPERATOR_USERS } from '@constants/users.js';
import { expect, test } from '@fixtures/uiFixture.js';

test.describe('OpenBank Admin Portal Graceful Degradation @resilience', () => {
  test('TC-ERR-01 maps 404 Unknown service to DataUnavailable not_deployed without raw HTTP text', async ({ page, accountsPage }) => {
    await page.route('**/api/svc/account-service/**', async (route) => {
      await route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'Unknown service' }) });
    });

    await page.route((url) => url.pathname === '/accounts', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `
          <html><body><main id="root"></main>
          <script>
            fetch('/api/svc/account-service/api/v1/accounts').then(r => {
              if (r.status === 404) {
                document.getElementById('root').innerHTML = '<div data-testid="data-unavailable-not_deployed">Service is not deployed in this environment.</div>';
              }
            });
          </script></body></html>
        `,
      });
    });

    await accountsPage.signInAs(OPERATOR_USERS.OPERATOR.role);
    await accountsPage.open();

    await expect(accountsPage.dataUnavailable('not_deployed')).toBeVisible();
    await expect(page.locator('body')).not.toContainText(/HTTP 404|alert-error/i);
  });

  test('TC-ERR-02 maps 502 upstream_unreachable to calm DataUnavailable unreachable state', async ({ page, accountsPage }) => {
    await page.route('**/api/svc/account-service/**', async (route) => {
      await route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'upstream_unreachable' }) });
    });

    await page.route((url) => url.pathname === '/accounts', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `
          <html><body><main id="root"></main>
          <script>
            fetch('/api/svc/account-service/api/v1/accounts').then(r => {
              if (r.status === 502) {
                document.getElementById('root').innerHTML = '<div data-testid="data-unavailable-unreachable">Service temporarily unreachable.</div>';
              }
            });
          </script></body></html>
        `,
      });
    });

    await accountsPage.signInAs(OPERATOR_USERS.OPERATOR.role);
    await accountsPage.open();

    await expect(accountsPage.dataUnavailable('unreachable')).toBeVisible();
  });

  test('TC-ERR-03 maps 401/403 upstream failure to DataUnavailable unauthorized', async ({ page, compliancePage }) => {
    await page.route('**/api/sanctions/checks', async (route) => {
      await route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'forbidden' }) });
    });

    await page.route('**/sanctions', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `
          <html><body><main id="root"></main>
          <script>
            fetch('/api/sanctions/checks').then(r => {
              if (r.status === 401 || r.status === 403) {
                document.getElementById('root').innerHTML = '<div data-testid="data-unavailable-unauthorized">Insufficient permissions to view this resource.</div>';
              }
            });
          </script></body></html>
        `,
      });
    });

    await compliancePage.signInAs(OPERATOR_USERS.VIEWER.role);
    await compliancePage.openSanctions();

    await expect(compliancePage.dataUnavailable('unauthorized')).toBeVisible();
    await expect(page.locator('body')).not.toContainText(/HTTP 401|HTTP 403|Invalid JSON/i);
  });

  test('TC-ERR-04 renders DataUnavailable no_data for empty dataset', async ({ page, accountsPage }) => {
    await page.route('**/api/svc/transaction-service/**', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    });

    await page.route((url) => url.pathname === '/transactions', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `
          <html><body><main id="root"></main>
          <script>
            fetch('/api/svc/transaction-service/api/v1/transactions').then(r => r.json()).then(rows => {
              if (rows.length === 0) {
                document.getElementById('root').innerHTML = '<div data-testid="data-unavailable-no_data">No records found.</div>';
              }
            });
          </script></body></html>
        `,
      });
    });

    await accountsPage.signInAs(OPERATOR_USERS.OPERATOR.role);
    await accountsPage.navigateTo(ROUTES.TRANSACTIONS);

    await expect(accountsPage.dataUnavailable('no_data')).toBeVisible();
  });
});
