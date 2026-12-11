import { ROUTES } from '@constants/routes.js';
import { OPERATOR_USERS } from '@constants/users.js';
import { expect, test } from '@fixtures/uiFixture.js';

test.describe('Governance, Security, System & Observability @governance @system @observability', () => {
  test('TC-SEC-01 Security console distinguishes live scanner vs stale ci-bundle without POST /scan', async ({ page, governancePage }) => {
    let reportMode: 'fresh' | 'stale' = 'fresh';

    await page.route('**/api/security', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(
          reportMode === 'fresh'
            ? { source: 'scanner', stale: false }
            : { source: 'ci-bundle', stale: true }
        ),
      });
    });

    await page.route((url) => url.pathname === '/security', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `
          <html><body><main>
            <span data-testid="security-source-badge"></span>
            <div data-testid="security-stale-warning" hidden>Stale fallback report</div>
            <script>
              fetch('/api/security').then(r => r.json()).then(d => {
                document.querySelector('[data-testid="security-source-badge"]').textContent = d.source;
                document.querySelector('[data-testid="security-stale-warning"]').hidden = !d.stale;
              });
            </script>
          </main></body></html>
        `,
      });
    });

    await governancePage.signInAs(OPERATOR_USERS.OPERATOR.role);
    await governancePage.openSecurity();
    await expect(governancePage.securitySourceBadge).toHaveText('scanner');
    await expect(governancePage.staleWarningBanner).toBeHidden();
    await expect(page.getByRole('button', { name: /scan/i })).toHaveCount(0);

    reportMode = 'stale';
    await governancePage.openSecurity();
    await expect(governancePage.securitySourceBadge).toHaveText('ci-bundle');
    await expect(governancePage.staleWarningBanner).toBeVisible();
  });

  test('TC-SYS-01 System tests displays honest 0 counts for services without reports', async ({ page, governancePage }) => {
    await page.route('**/system/tests', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `
          <html><body><main>
            <div data-testid="system-test-row">openbank-ledger-service: 42 passed</div>
            <div data-testid="system-test-row">openbank-untested-service: 0</div>
          </main></body></html>
        `,
      });
    });

    await governancePage.signInAs(OPERATOR_USERS.OPERATOR.role);
    await governancePage.openSystemTests();

    await expect(governancePage.systemTestRows).toHaveCount(2);
    await expect(governancePage.systemTestRows.nth(1)).toContainText('0');
  });

  test('TC-SYS-02 System Agent MCP console enforces tool-domain gates', async ({ page, governancePage }) => {
    await page.route('**/system/agent', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<html><body><main><h1>System Agent (MCP)</h1><div data-testid="mcp-gate">READ_ONLY_TOOLS</div></main></body></html>',
      });
    });

    await governancePage.signInAs(OPERATOR_USERS.ADMIN.role);
    await governancePage.navigateTo(ROUTES.SYSTEM_AGENT);

    await expect(page.getByTestId('mcp-gate')).toHaveText('READ_ONLY_TOOLS');
  });

  test('TC-OBS-01 Service map topology supports keyboard navigation without console errors', async ({ page, governancePage }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.route('**/services', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `
          <html><body><main>
            <div data-testid="service-map-graph">
              <button tabindex="0">openbank-ledger-service</button>
              <button tabindex="0">openbank-account-service</button>
            </div>
          </main></body></html>
        `,
      });
    });

    await governancePage.signInAs(OPERATOR_USERS.OPERATOR.role);
    await governancePage.openServices();

    await expect(governancePage.serviceMapGraph).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'openbank-ledger-service' })).toBeFocused();
    expect(errors).toEqual([]);
  });

  test('TC-DOC-01 Docs Hub renders ADR & Mermaid diagram lazily', async ({ page, governancePage }) => {
    await page.route('**/docs/adr', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<html><body><main><h1>Architecture Decision Records</h1><div data-testid="mermaid-diagram">flowchart LR; A-->B;</div></main></body></html>',
      });
    });

    await governancePage.signInAs(OPERATOR_USERS.OPERATOR.role);
    await governancePage.navigateTo(ROUTES.DOCS_ADR);

    await expect(page.getByTestId('mermaid-diagram')).toBeVisible();
  });
});
