export interface OperatorProfile {
  role: string;
  username: string;
  password: string;
}

export const OPERATOR_USERS = {
  OPERATOR: {
    role: 'ROLE_OPERATOR',
    username: process.env.OB_OPERATOR_USER || 'operator@openbank.local',
    password: process.env.OB_OPERATOR_PASS || 'operator-test-pass',
  },
  VIEWER: {
    role: 'ROLE_VIEWER',
    username: process.env.OB_VIEWER_USER || 'viewer@openbank.local',
    password: process.env.OB_VIEWER_PASS || 'viewer-test-pass',
  },
  ADMIN: {
    role: 'ROLE_ADMIN',
    username: process.env.OB_ADMIN_USER || 'admin@openbank.local',
    password: process.env.OB_ADMIN_PASS || 'admin-test-pass',
  },
  COMPLIANCE: {
    role: 'ROLE_COMPLIANCE',
    username: process.env.OB_COMPLIANCE_USER || 'compliance@openbank.local',
    password: process.env.OB_COMPLIANCE_PASS || 'compliance-test-pass',
  },
  PAYMENTS: {
    role: 'ROLE_PAYMENTS',
    username: process.env.OB_PAYMENTS_USER || 'payments@openbank.local',
    password: process.env.OB_PAYMENTS_PASS || 'payments-test-pass',
  },
  TREASURY_DEALER: {
    role: 'ROLE_TREASURY_DEALER',
    username: process.env.OB_TREASURY_DEALER_USER || 'dealer@openbank.local',
    password: process.env.OB_TREASURY_DEALER_PASS || 'dealer-test-pass',
  },
  TREASURY_SENIOR_APPROVER: {
    role: 'ROLE_TREASURY_SENIOR_APPROVER',
    username: process.env.OB_TREASURY_APPROVER_USER || 'approver@openbank.local',
    password: process.env.OB_TREASURY_APPROVER_PASS || 'approver-test-pass',
  },
  MARKETING: {
    role: 'ROLE_MARKETING',
    username: process.env.OB_MARKETING_USER || 'marketing@openbank.local',
    password: process.env.OB_MARKETING_PASS || 'marketing-test-pass',
  },
  SUPERVISOR: {
    role: 'ROLE_SUPERVISOR',
    username: process.env.OB_SUPERVISOR_USER || 'supervisor@openbank.local',
    password: process.env.OB_SUPERVISOR_PASS || 'supervisor-test-pass',
  },
} as const satisfies Record<string, OperatorProfile>;
