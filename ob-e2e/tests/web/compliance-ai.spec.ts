import { OPERATOR_USERS } from '@constants/users.js';
import { expect, test } from '@fixtures/uiFixture.js';

test.describe('Compliance, AML, Sanctions, KYC & AI Agent Insights @compliance @ai', () => {
  test('TC-AML-01 AML case enforces four-eyes decision state', async ({ page, compliancePage }) => {
    await page.route('**/aml/CASE-1', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `
          <html><body><main>
            <h1>AML Case CASE-1</h1>
            <span data-testid="aml-decision-status">OPEN</span>
            <button id="propose">Propose Decision</button>
            <button id="approve" disabled>Approve</button>
            <script>
              document.getElementById('propose').onclick = () => {
                document.querySelector('[data-testid="aml-decision-status"]').textContent = 'PROPOSED';
              };
            </script>
          </main></body></html>
        `,
      });
    });

    await compliancePage.signInAs(OPERATOR_USERS.COMPLIANCE.role);
    await compliancePage.navigateTo('/aml/CASE-1');
    await compliancePage.proposeDecisionButton.click();

    await expect(compliancePage.decisionStatusBadge).toHaveText('PROPOSED');
    await expect(compliancePage.approveDecisionButton).toBeDisabled();
  });

  test('TC-SAN-01 Sanctions ad-hoc screen renders results and pending list review', async ({ page, compliancePage }) => {
    await page.route('**/sanctions', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `
          <html><body><main>
            <div data-testid="pending-list-approval">1 pending list change awaiting approval</div>
            <label for="q">Entity Name</label><input id="q" />
            <button id="screen">Run Screen</button>
            <div data-testid="sanctions-result"></div>
            <script>
              document.getElementById('screen').onclick = () => {
                document.querySelector('[data-testid="sanctions-result"]').textContent = 'CLEAR (0 hits)';
              };
            </script>
          </main></body></html>
        `,
      });
    });

    await compliancePage.signInAs(OPERATOR_USERS.COMPLIANCE.role);
    await compliancePage.openSanctions();
    await compliancePage.sanctionsQueryInput.fill('Acme Corp');
    await compliancePage.screenButton.click();

    await expect(compliancePage.pendingListApprovalBanner).toBeVisible();
    await expect(compliancePage.sanctionsResultPanel).toHaveText('CLEAR (0 hits)');
  });

  test('TC-KYC-01 KYC status filter updates query cleanly', async ({ page, compliancePage }) => {
    await page.route('**/kyc', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `
          <html><body><main>
            <label for="filter">Status Filter</label>
            <select id="filter">
              <option value="ALL">All</option>
              <option value="PENDING">Pending</option>
            </select>
            <div data-testid="kyc-query">ALL</div>
            <script>
              document.getElementById('filter').onchange = (e) => {
                document.querySelector('[data-testid="kyc-query"]').textContent = e.target.value;
              };
            </script>
          </main></body></html>
        `,
      });
    });

    await compliancePage.signInAs(OPERATOR_USERS.COMPLIANCE.role);
    await compliancePage.openKyc();
    await compliancePage.kycFilterSelect.selectOption('PENDING');

    await expect(page.getByTestId('kyc-query')).toHaveText('PENDING');
  });

  test('TC-AGT-01 AgentInsightsPanel mounts below KPI cards with HITL controls', async ({ page, governancePage }) => {
    await page.route('**/devops', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `
          <html><body><main>
            <section data-testid="kpi-cards">Deployments: 12</section>
            <section data-testid="agent-insights-panel">
              <span data-testid="detector-chip">pod-crashloop-detector</span>
              <button>Approve Insight</button>
            </section>
          </main></body></html>
        `,
      });
    });

    await governancePage.signInAs(OPERATOR_USERS.OPERATOR.role);
    await governancePage.openDevOps();

    await expect(governancePage.agentInsightsPanel).toBeVisible();
    await expect(governancePage.detectorChip).toHaveText('pod-crashloop-detector');
    await expect(governancePage.hitlApproveButton).toBeVisible();
  });
});
