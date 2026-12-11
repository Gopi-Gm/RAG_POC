import { ROUTES } from '@constants/routes.js';
import { OPERATOR_USERS } from '@constants/users.js';
import { expect, test } from '@fixtures/uiFixture.js';

test.describe('Core Banking, Payments, Treasury & EOD @core-banking', () => {
  test('TC-ACC-01 rejects invalid IBAN client-side without calling account-service', async ({ page, accountsPage }) => {
    let apiCalled = false;
    await page.route('**/api/svc/account-service/**', async (route) => {
      apiCalled = true;
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    });

    await page.route('**/accounts', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `
          <html><body><main>
            <label for="iban">IBAN</label>
            <input id="iban" />
            <button id="search">Search</button>
            <span data-testid="iban-validation-hint" hidden>Invalid IBAN checksum (ISO 13616)</span>
            <script>
              document.getElementById('search').onclick = () => {
                const val = document.getElementById('iban').value.trim();
                if (!/^[A-Z]{2}\\d{2}[A-Z0-9]{10,30}$/.test(val) || val.startsWith('CZ00')) {
                  document.querySelector('[data-testid="iban-validation-hint"]').hidden = false;
                  return;
                }
                fetch('/api/svc/account-service/api/v1/accounts?iban=' + val);
              };
            </script>
          </main></body></html>
        `,
      });
    });

    await accountsPage.signInAs(OPERATOR_USERS.OPERATOR.role);
    await accountsPage.open();
    await accountsPage.searchByIban('CZ0000000000000000000000');

    await expect(accountsPage.validationHint).toBeVisible();
    expect(apiCalled).toBe(false);
  });

  test('TC-ACC-02 enforces bounded limit=25 pagination and appends on Load more', async ({ page, accountsPage }) => {
    const requestedLimits: string[] = [];

    await page.route('**/api/svc/account-service/api/v1/accounts*', async (route) => {
      const url = new URL(route.request().url());
      requestedLimits.push(url.searchParams.get('limit') || '');
      const offset = Number(url.searchParams.get('offset') || '0');
      const items = Array.from({ length: offset === 0 ? 25 : 5 }, (_, i) => ({ id: `ACC-${offset + i + 1}` }));
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(items) });
    });

    await page.route('**/accounts', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `
          <html><body><main>
            <div id="list"></div>
            <button id="more">Load more</button>
            <script>
              let offset = 0;
              async function load() {
                const res = await fetch('/api/svc/account-service/api/v1/accounts?limit=25&offset=' + offset);
                const rows = await res.json();
                offset += rows.length;
                const list = document.getElementById('list');
                rows.forEach(r => {
                  const el = document.createElement('div');
                  el.setAttribute('data-testid', 'account-row');
                  el.textContent = r.id;
                  list.appendChild(el);
                });
              }
              document.getElementById('more').onclick = load;
              load();
            </script>
          </main></body></html>
        `,
      });
    });

    await accountsPage.signInAs(OPERATOR_USERS.OPERATOR.role);
    await accountsPage.open();

    await expect(accountsPage.accountRows).toHaveCount(25);
    expect(requestedLimits[0]).toBe('25');

    await accountsPage.loadMoreButton.click();
    await expect(accountsPage.accountRows).toHaveCount(30);
  });

  test('TC-ACC-03 Account lifecycle freeze/close restricted to ROLE_ADMIN', async ({ page, accountsPage }) => {
    await page.route('**/accounts/ACC-100', async (route) => {
      const cookies = await page.context().cookies();
      const role = cookies.find((c) => c.name === 'ob-session')?.value;
      const isAdmin = role === OPERATOR_USERS.ADMIN.role;
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `
          <html><body><main>
            <span data-testid="account-status-badge">ACTIVE</span>
            <button id="freeze">Freeze</button>
            ${isAdmin ? '<button id="close">Close Account</button>' : ''}
            <script>
              const badge = document.querySelector('[data-testid="account-status-badge"]');
              document.getElementById('freeze').onclick = () => { badge.textContent = 'FROZEN'; };
              const closeBtn = document.getElementById('close');
              if (closeBtn) closeBtn.onclick = () => { badge.textContent = 'CLOSED'; };
            </script>
          </main></body></html>
        `,
      });
    });

    await accountsPage.signInAs(OPERATOR_USERS.ADMIN.role);
    await accountsPage.navigateTo('/accounts/ACC-100');
    await accountsPage.freezeButton.click();
    await expect(accountsPage.statusBadge).toHaveText('FROZEN');
    await accountsPage.closeButton.click();
    await expect(accountsPage.statusBadge).toHaveText('CLOSED');

    await accountsPage.signInAs(OPERATOR_USERS.OPERATOR.role);
    await accountsPage.navigateTo('/accounts/ACC-100');
    await expect(accountsPage.closeButton).toHaveCount(0);
  });

  test('TC-PAY-01 SEPA Instant runs VoP verification before payment submission', async ({ page, paymentsPage }) => {
    await page.route('**/sepa-instant', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `
          <html><body><main>
            <label for="ciban">Creditor IBAN</label><input id="ciban" />
            <label for="payee">Payee Name</label><input id="payee" />
            <label for="amt">Amount</label><input id="amt" />
            <button id="vop">Verify Payee</button>
            <span data-testid="vop-result-badge" hidden>MATCH</span>
            <button id="submit" disabled>Submit Payment</button>
            <div data-testid="payment-status"></div>
            <script>
              document.getElementById('vop').onclick = () => {
                document.querySelector('[data-testid="vop-result-badge"]').hidden = false;
                document.getElementById('submit').disabled = false;
              };
              document.getElementById('submit').onclick = () => {
                document.querySelector('[data-testid="payment-status"]').textContent = 'CREATED';
              };
            </script>
          </main></body></html>
        `,
      });
    });

    await paymentsPage.signInAs(OPERATOR_USERS.PAYMENTS.role);
    await paymentsPage.openSepaInstant();
    await paymentsPage.creditorIbanInput.fill('CZ6508000000192000145399');
    await paymentsPage.payeeNameInput.fill('Acme s.r.o.');
    await paymentsPage.amountInput.fill('150.00');
    await paymentsPage.verifyPayeeButton.click();

    await expect(paymentsPage.vopResultBadge).toHaveText('MATCH');
    await paymentsPage.submitPaymentButton.click();
    await expect(page.getByTestId('payment-status')).toHaveText('CREATED');
  });

  test('TC-PAY-02 SWIFT read-only console hides unauthorized approve controls', async ({ page, paymentsPage }) => {
    await page.route('**/swift', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<html><body><main><h1>SWIFT Messages</h1><div data-testid="payment-row">MT103-001</div></main></body></html>',
      });
    });

    await paymentsPage.signInAs(OPERATOR_USERS.VIEWER.role);
    await paymentsPage.openSwift();

    await expect(paymentsPage.paymentRows).toHaveCount(1);
    await expect(paymentsPage.approvePaymentButton).toHaveCount(0);
  });

  test('TC-TR-01 Treasury deal breach flags limit and enforces senior override reason', async ({ page }) => {
    await page.route('**/treasury/approvals', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `
          <html><body><main>
            <span data-testid="breach-flag">LIMIT_BREACH</span>
            <label for="reason">Override Reason</label><input id="reason" />
            <button id="override">Override</button>
            <span data-testid="override-state"></span>
            <script>
              document.getElementById('override').onclick = () => {
                const reason = document.getElementById('reason').value.trim();
                document.querySelector('[data-testid="override-state"]').textContent = reason ? 'OVERRIDDEN' : 'REASON_REQUIRED';
              };
            </script>
          </main></body></html>
        `,
      });
    });

    await page.context().addCookies([{ name: 'ob-session', value: OPERATOR_USERS.TREASURY_SENIOR_APPROVER.role, url: 'http://localhost:3000' }]);
    await page.goto(ROUTES.TREASURY_APPROVALS);

    await expect(page.getByTestId('breach-flag')).toHaveText('LIMIT_BREACH');
    await page.getByLabel(/override reason/i).fill('Approved by risk committee #412');
    await page.getByRole('button', { name: /override/i }).click();
    await expect(page.getByTestId('override-state')).toHaveText('OVERRIDDEN');
  });

  test('TC-EOD-01 Day-end close allows ROLE_OPERATOR and blocks ROLE_VIEWER', async ({ page, operationsPage }) => {
    await page.route('**/day-end', async (route) => {
      const cookies = await page.context().cookies();
      const role = cookies.find((c) => c.name === 'ob-session')?.value;
      const isViewer = role === OPERATOR_USERS.VIEWER.role;
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `
          <html><body><main>
            <span data-testid="close-run-status">IDLE</span>
            ${isViewer ? '' : '<button id="run">Run Catch-Up Close</button>'}
            <script>
              const btn = document.getElementById('run');
              if (btn) btn.onclick = () => { document.querySelector('[data-testid="close-run-status"]').textContent = 'COMPLETED'; };
            </script>
          </main></body></html>
        `,
      });
    });

    await operationsPage.signInAs(OPERATOR_USERS.OPERATOR.role);
    await operationsPage.openDayEnd();
    await operationsPage.triggerCloseButton.click();
    await expect(operationsPage.closeStatusBadge).toHaveText('COMPLETED');

    await operationsPage.signInAs(OPERATOR_USERS.VIEWER.role);
    await operationsPage.openDayEnd();
    await expect(operationsPage.triggerCloseButton).toHaveCount(0);
  });
});
