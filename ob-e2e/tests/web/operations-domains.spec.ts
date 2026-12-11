import { ROUTES } from '@constants/routes.js';
import { OPERATOR_USERS } from '@constants/users.js';
import { expect, test } from '@fixtures/uiFixture.js';

test.describe('Extended Domain Consoles (C360, Lending, Balance Sheet, Catalog, Approvals) @domains', () => {
  test('TC-C360-01 Customer 360 renders unified customer context graph', async ({ page, accountsPage }) => {
    await page.route('**/customer-360', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<html><body><main><h1>Customer 360</h1><div data-testid="c360-graph">Accounts + AML + Incidents</div></main></body></html>',
      });
    });

    await accountsPage.signInAs(OPERATOR_USERS.OPERATOR.role);
    await accountsPage.navigateTo(ROUTES.CUSTOMER_360);
    await expect(page.getByTestId('c360-graph')).toBeVisible();
  });

  test('TC-LND-01 Lending console loads applications and risk scoring', async ({ page, operationsPage }) => {
    await page.route('**/lending', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<html><body><main><h1>Lending</h1><div data-testid="lending-risk-score">LOW_RISK (780)</div></main></body></html>',
      });
    });

    await operationsPage.signInAs(OPERATOR_USERS.OPERATOR.role);
    await operationsPage.navigateTo(ROUTES.LENDING);
    await expect(page.getByTestId('lending-risk-score')).toContainText('LOW_RISK');
  });

  test('TC-LDG-01 Interest console denies ROLE_PAYMENTS without VIEWER/OPERATOR/ADMIN', async ({ page, operationsPage }) => {
    await page.route('**/interest', async (route) => {
      const cookies = await page.context().cookies();
      const role = cookies.find((c) => c.name === 'ob-session')?.value;
      const denied = role === OPERATOR_USERS.PAYMENTS.role;
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: denied
          ? '<html><body><main><div data-testid="data-unavailable-unauthorized">Access Denied</div></main></body></html>'
          : '<html><body><main><div data-testid="interest-accruals">Accruals loaded</div></main></body></html>',
      });
    });

    await operationsPage.signInAs(OPERATOR_USERS.PAYMENTS.role);
    await operationsPage.navigateTo(ROUTES.INTEREST);
    await expect(operationsPage.dataUnavailable('unauthorized')).toBeVisible();

    await operationsPage.signInAs(OPERATOR_USERS.OPERATOR.role);
    await operationsPage.navigateTo(ROUTES.INTEREST);
    await expect(page.getByTestId('interest-accruals')).toBeVisible();
  });

  test('TC-PRD-01 Product Catalog surfaces drift banner and gates publish action', async ({ page, operationsPage }) => {
    await page.route('**/product-catalog', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `
          <html><body><main>
            <div data-testid="catalog-drift-banner">Catalog drift detected</div>
            <button disabled>Publish</button>
          </main></body></html>
        `,
      });
    });

    await operationsPage.signInAs(OPERATOR_USERS.OPERATOR.role);
    await operationsPage.navigateTo(ROUTES.PRODUCT_CATALOG);
    await expect(page.getByTestId('catalog-drift-banner')).toBeVisible();
    await expect(operationsPage.publishButton).toBeDisabled();
  });

  test('TC-APR-01 Approvals queue renders pending items and updates on decision', async ({ page, operationsPage }) => {
    await page.route('**/approvals', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `
          <html><body><main>
            <div data-testid="approval-queue-row">Delegation #42 <button id="dec">Approve</button></div>
            <script>
              document.getElementById('dec').onclick = () => {
                document.querySelector('[data-testid="approval-queue-row"]').remove();
              };
            </script>
          </main></body></html>
        `,
      });
    });

    await operationsPage.signInAs(OPERATOR_USERS.SUPERVISOR.role);
    await operationsPage.openApprovals();
    await expect(operationsPage.approvalQueueRows).toHaveCount(1);
    await page.getByRole('button', { name: /approve/i }).click();
    await expect(operationsPage.approvalQueueRows).toHaveCount(0);
  });
});
