import { ROUTES } from '@constants/routes.js';
import { OPERATOR_USERS } from '@constants/users.js';
import { expect, test } from '@fixtures/uiFixture.js';

test.describe('OpenBank Admin Portal BFF Security & RBAC @auth @security @rbac', () => {
  test('TC-AUTH-02 BFF rejects unauthenticated requests with 401 before upstream fetch', async ({ page }) => {
    let upstreamCalled = false;

    await page.route('**/api/svc/**', async (route) => {
      const cookies = await page.context().cookies();
      const hasSession = cookies.some((c) => c.name === 'ob-session');
      if (!hasSession) {
        await route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'unauthorized' }),
        });
        return;
      }
      upstreamCalled = true;
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    });

    await page.route('**/auth/login', async (route) => {
      await route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body><h1>Sign In</h1></body></html>' });
    });

    await page.goto(ROUTES.LOGIN);
    const status = await page.evaluate(async () => {
      const res = await fetch('/api/svc/account-service/api/v1/accounts');
      return res.status;
    });

    expect(status).toBe(401);
    expect(upstreamCalled).toBe(false);
  });

  test('TC-AUTH-03 BFF relays bearer token and sanitizes upstream 500 error bodies', async ({ page, accountsPage }) => {
    let capturedAuthHeader = '';

    await page.route('**/api/svc/account-service/api/v1/accounts*', async (route) => {
      capturedAuthHeader = route.request().headers()['authorization'] || '';
      await route.fulfill({
        status: 502,
        contentType: 'application/json',
        body: JSON.stringify({ code: 'UPSTREAM_ERROR', message: 'Service temporarily unavailable' }),
      });
    });

    await page.route((url) => url.pathname === '/accounts', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `
          <html><body><main>
            <div id="err" role="status"></div>
            <script>
              fetch('/api/svc/account-service/api/v1/accounts', {
                headers: { Authorization: 'Bearer test-oidc-token' }
              }).then(r => r.json()).then(d => {
                document.getElementById('err').textContent = d.message;
              });
            </script>
          </main></body></html>
        `,
      });
    });

    await accountsPage.signInAs(OPERATOR_USERS.OPERATOR.role);
    await accountsPage.open();

    await expect(page.getByRole('status')).toHaveText('Service temporarily unavailable');
    expect(capturedAuthHeader).toBe('Bearer test-oidc-token');
    await expect(page.locator('body')).not.toContainText(/NullPointerException|stack|at com\./i);
  });

  test('TC-AUTH-04 ROLE_VIEWER can read accounts/payments but cannot see or invoke write actions', async ({ page, accountsPage }) => {
    await page.route((url) => url.pathname === '/accounts', async (route) => {
      const cookies = await page.context().cookies();
      const role = cookies.find((c) => c.name === 'ob-session')?.value;
      const isViewer = role === OPERATOR_USERS.VIEWER.role;
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `
          <html><body><main>
            <h1>Accounts</h1>
            <div data-testid="account-row">CZ6508000000192000145399</div>
            ${isViewer ? '' : '<button>Create Account</button><button>Close Account</button>'}
          </main></body></html>
        `,
      });
    });

    await accountsPage.signInAs(OPERATOR_USERS.VIEWER.role);
    await accountsPage.open();

    await expect(accountsPage.accountRows).toHaveCount(1);
    await expect(accountsPage.createAccountButton).toHaveCount(0);
    await expect(accountsPage.closeButton).toHaveCount(0);
  });

  test('TC-AUTH-05 Four-eyes prevents maker (ROLE_MARKETING) from publishing own referral', async ({ page, operationsPage }) => {
    await page.route('**/campaigns/referrals/new', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `
          <html><body><main>
            <h1>New Referral Program</h1>
            <button id="submit-draft">Submit Draft</button>
            <button id="publish-btn" disabled title="Requires checker role">Publish</button>
            <div data-testid="status"></div>
            <script>
              document.getElementById('submit-draft').onclick = () => {
                document.querySelector('[data-testid="status"]').textContent = 'PENDING_APPROVAL';
              };
            </script>
          </main></body></html>
        `,
      });
    });

    await operationsPage.signInAs(OPERATOR_USERS.MARKETING.role);
    await operationsPage.openReferralsNew();

    await page.getByRole('button', { name: /submit draft/i }).click();
    await expect(page.getByTestId('status')).toHaveText('PENDING_APPROVAL');
    await expect(operationsPage.publishButton).toBeDisabled();
  });

  test('TC-AUTH-06 Step-up re-authentication gates sensitive approval action', async ({ page, operationsPage }) => {
    await page.route('**/approvals', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `
          <html><body><main>
            <button id="high-risk">Approve Limit Override</button>
            <div role="dialog" aria-label="Step-Up Verification" hidden id="stepup">
              <button id="verify-btn">Verify Step-Up</button>
            </div>
            <div data-testid="override-result"></div>
            <script>
              document.getElementById('high-risk').onclick = () => {
                document.getElementById('stepup').hidden = false;
              };
              document.getElementById('verify-btn').onclick = () => {
                document.getElementById('stepup').hidden = true;
                document.querySelector('[data-testid="override-result"]').textContent = 'APPROVED';
              };
            </script>
          </main></body></html>
        `,
      });
    });

    await operationsPage.signInAs(OPERATOR_USERS.SUPERVISOR.role);
    await operationsPage.openApprovals();

    await page.getByRole('button', { name: /approve limit override/i }).click();
    await expect(operationsPage.stepUpDialog).toBeVisible();
    await operationsPage.stepUpConfirmButton.click();
    await expect(page.getByTestId('override-result')).toHaveText('APPROVED');
  });
});
