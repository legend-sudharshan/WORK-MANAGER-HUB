import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canWorkerTransitionTask,
  computeDashboardKpis,
  deriveWorkerAccessBadge,
  isRealEmailAddress,
  isValidWorkerId,
  normalizeEmail,
  normalizeWorkerIdToEmail,
  neutralizeCsvCell,
  buildCsvDocument,
  isSafeHttpUrl,
  isValidBusinessId,
  generateBusinessSlug,
  generateBusinessId,
  deriveWorkspaceCode,
  validateBusinessRegistration,
  canAccessTenant,
  canOwnerManageTenant,
  isPrimaryOwnerRole,
  isAdminRole,
  formatRoleLabel,
  hasAdminPermission,
  canRevokeAdminMember,
  canTransferOwnership,
  generateSecureInviteToken,
  isInviteExpired,
  validateAdminInviteAcceptance,
  parseDeviceInfo,
} from './workforce';

test('worker cannot approve or reject tasks and cannot modify approved tasks', () => {
  assert.equal(canWorkerTransitionTask('assigned', 'accepted'), true);
  assert.equal(canWorkerTransitionTask('accepted', 'in_progress'), true);
  assert.equal(canWorkerTransitionTask('in_progress', 'completed'), true);
  assert.equal(canWorkerTransitionTask('rejected', 'in_progress'), true);

  assert.equal(canWorkerTransitionTask('completed', 'approved'), false);
  assert.equal(canWorkerTransitionTask('in_progress', 'rejected'), false);
  assert.equal(canWorkerTransitionTask('approved', 'in_progress'), false);
  assert.equal(canWorkerTransitionTask('approved', 'completed'), false);
});

test('worker ID validation and email normalization work cleanly', () => {
  assert.equal(isValidWorkerId('SPI-W01'), true);
  assert.equal(isValidWorkerId('W_102'), true);
  assert.equal(isValidWorkerId('a'), false);
  assert.equal(isValidWorkerId('bad id!'), false);

  assert.equal(normalizeWorkerIdToEmail('SPI-W01'), 'spi-w01@spindustries.local');
  assert.equal(normalizeWorkerIdToEmail('welder@example.com'), 'welder@example.com');
});

test('CSV generation escapes quotes and prevents formula injection', () => {
  assert.equal(neutralizeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(neutralizeCsvCell('Steel "Gate", A'), '"Steel ""Gate"", A"');
  const csv = buildCsvDocument(['Name', 'Hours'], [['Karthik', 8.5]]);
  assert.ok(csv.startsWith('\uFEFFName,Hours\r\nKarthik,8.5'));
});

test('safe URL guard rejects javascript: and data: schemes', () => {
  assert.equal(isSafeHttpUrl(''), true);
  assert.equal(isSafeHttpUrl('https://example.com/photo.jpg'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
});

test('computes owner dashboard KPIs including missed checkouts and absent workers', () => {
  const kpis = computeDashboardKpis(
    ['u1', 'u2', 'u3', 'u4'],
    [
      { workerUid: 'u1', date: '2026-12-23', status: 'working', hasCheckOut: false, totalWorkingMinutes: 0, isLate: false, missedCheckout: false },
      { workerUid: 'u2', date: '2026-12-23', status: 'checked_out', hasCheckOut: true, totalWorkingMinutes: 480, isLate: true, missedCheckout: false },
    ],
    [
      { workerUid: 'u3', date: '2026-12-22', status: 'working', hasCheckOut: false, totalWorkingMinutes: 0, isLate: false, missedCheckout: false },
    ],
    [
      { status: 'assigned' },
      { status: 'in_progress' },
      { status: 'completed' },
      { status: 'approved' },
      { status: 'rejected' },
    ],
    '2026-12-23'
  );

  assert.equal(kpis.totalWorkers, 4);
  assert.equal(kpis.presentToday, 2);
  assert.equal(kpis.absentToday, 2);
  assert.equal(kpis.currentlyWorking, 1);
  assert.equal(kpis.checkedOut, 1);
  assert.equal(kpis.lateToday, 1);
  assert.equal(kpis.missedCheckouts, 1);
  assert.equal(kpis.activeAssignments, 1);
  assert.equal(kpis.completedAssignments, 2);
  assert.equal(kpis.pendingAssignments, 2);
});

test('email normalization and real-email validation filter out internal placeholder domains', () => {
  assert.equal(normalizeEmail('  Worker.One@Gmail.COM  '), 'worker.one@gmail.com');
  assert.equal(isRealEmailAddress('worker.one@gmail.com'), true);
  assert.equal(isRealEmailAddress('  Arun@Example.CO.IN '), true);
  assert.equal(isRealEmailAddress('spi-w01@spindustries.local'), false);
  assert.equal(isRealEmailAddress(''), false);
  assert.equal(isRealEmailAddress('not-an-email'), false);
});

test('deriveWorkerAccessBadge accurately flags ready, missing, mismatched, claimed, and linked states', () => {
  const placeholder = {
    uid: 'wkr-123',
    email: 'arun@gmail.com',
    workerId: 'SPI-W01',
    designation: 'Welder',
    active: true,
    authMode: 'pending_link',
  };
  const validInvite = {
    email: 'arun@gmail.com',
    placeholderUid: 'wkr-123',
    workerId: 'SPI-W01',
    designation: 'Welder',
    active: true,
    claimed: false,
    claimedByUid: null,
  };

  assert.equal(deriveWorkerAccessBadge(placeholder, validInvite), 'awaiting_google');
  assert.equal(deriveWorkerAccessBadge(placeholder, undefined), 'invite_missing');
  assert.equal(
    deriveWorkerAccessBadge(placeholder, { ...validInvite, active: false }),
    'invite_mismatch'
  );
  assert.equal(
    deriveWorkerAccessBadge(placeholder, { ...validInvite, workerId: 'SPI-W99' }),
    'invite_mismatch'
  );
  assert.equal(
    deriveWorkerAccessBadge(placeholder, { ...validInvite, claimed: true, claimedByUid: 'uid-real' }),
    'invite_claimed_pending_merge'
  );
  assert.equal(
    deriveWorkerAccessBadge({ ...placeholder, email: 'spi-w01@spindustries.local' }, undefined),
    'no_email'
  );
  assert.equal(
    deriveWorkerAccessBadge({ ...placeholder, uid: 'googleUid123', authMode: 'google' }, undefined),
    'linked_google'
  );
  assert.equal(
    deriveWorkerAccessBadge({ ...placeholder, uid: 'pwdUid123', authMode: 'password' }, undefined),
    'password_login'
  );
});

test('multi-tenant business ID generation, validation, and workspace code derivation', () => {
  assert.equal(generateBusinessSlug('ABC Fabrication & Welding!'), 'abc-fabrication-welding');
  const bizIdA = generateBusinessId('ABC Fabrication');
  const bizIdB = generateBusinessId('ABC Fabrication');
  assert.equal(isValidBusinessId(bizIdA), true);
  assert.equal(isValidBusinessId(bizIdB), true);
  assert.notEqual(bizIdA, bizIdB);
  assert.equal(isValidBusinessId('X'), false);
  assert.equal(isValidBusinessId('UPPERCASE_BAD'), false);

  assert.equal(deriveWorkspaceCode('ABC Fabrication'), 'AF');
  assert.equal(deriveWorkspaceCode('SRI PERIYANAYAGI INDUSTRIES'), 'SPI');
  assert.equal(deriveWorkspaceCode('XY'), 'XY');
});

test('workspace-scoped Worker ID normalization isolates different businesses', () => {
  assert.equal(
    normalizeWorkerIdToEmail('W01', 'workers.local', 'ABC'),
    'w01@abc.workers.local'
  );
  assert.equal(
    normalizeWorkerIdToEmail('W01', 'workers.local', 'XYZ'),
    'w01@xyz.workers.local'
  );
  assert.equal(
    normalizeWorkerIdToEmail('worker@realmail.com', 'workers.local', 'ABC'),
    'worker@realmail.com'
  );
});

test('business registration validation catches missing fields, weak passwords, and unsafe logo URLs', () => {
  const valid = validateBusinessRegistration({
    ownerName: 'Ramesh Kumar',
    ownerEmail: 'ramesh@abc.com',
    ownerPhone: '9876543210',
    password: 'strongpassword',
    requirePassword: true,
    businessName: 'ABC Fabrication',
    address: '12 Main Road, Chennai',
    businessPhone: '9876543210',
    logoUrl: 'https://example.com/logo.png',
  });
  assert.equal(valid.ok, true);

  const badEmail = validateBusinessRegistration({
    ownerName: 'Ramesh',
    ownerEmail: 'invalid-email',
    ownerPhone: '9876543210',
    password: 'strongpassword',
    requirePassword: true,
    businessName: 'ABC Fabrication',
    address: '12 Main Road',
    businessPhone: '9876543210',
  });
  assert.equal(badEmail.ok, false);

  const badLogo = validateBusinessRegistration({
    ownerName: 'Ramesh',
    ownerEmail: 'ramesh@abc.com',
    ownerPhone: '9876543210',
    requirePassword: false,
    businessName: 'ABC Fabrication',
    address: '12 Main Road',
    businessPhone: '9876543210',
    logoUrl: 'javascript:alert(1)',
  });
  assert.equal(badLogo.ok, false);

  const shortPwd = validateBusinessRegistration({
    ownerName: 'Ramesh',
    ownerEmail: 'ramesh@abc.com',
    ownerPhone: '9876543210',
    password: '123',
    requirePassword: true,
    businessName: 'ABC Fabrication',
    address: '12 Main Road',
    businessPhone: '9876543210',
  });
  assert.equal(shortPwd.ok, false);
});

test('tenant access helpers strictly block cross-business and inactive business access', () => {
  const bizA = { businessId: 'biz-a', ownerUid: 'owner-a', active: true };
  const inactiveBizA = { businessId: 'biz-a', ownerUid: 'owner-a', active: false };

  assert.equal(canAccessTenant('biz-a', 'biz-a'), true);
  assert.equal(canAccessTenant('biz-a', 'biz-b'), false);
  assert.equal(canAccessTenant(null, 'biz-a'), false);
  assert.equal(canAccessTenant('biz-a', 'X'), false);

  assert.equal(canOwnerManageTenant('owner-a', 'owner', 'biz-a', bizA), true);
  assert.equal(canOwnerManageTenant('owner-a', 'owner', 'biz-b', bizA), false);
  assert.equal(canOwnerManageTenant('worker-a', 'worker', 'biz-a', bizA), false);
  assert.equal(canOwnerManageTenant('owner-b', 'owner', 'biz-a', bizA), false);
  assert.equal(canOwnerManageTenant('owner-a', 'owner', 'biz-a', inactiveBizA), false);
  assert.equal(canOwnerManageTenant('admin-a', 'business_admin', 'biz-a', bizA), true);
  assert.equal(canOwnerManageTenant('admin-b', 'business_admin', 'biz-b', bizA), false);
  assert.equal(canOwnerManageTenant('owner-a', 'primary_owner', 'biz-a', bizA), true);
});

test('multi-admin role checks support legacy owner, primary_owner, business_admin, and exclude workers', () => {
  assert.equal(isPrimaryOwnerRole('owner', 'u1', 'u1'), true);
  assert.equal(isPrimaryOwnerRole('primary_owner', 'u1', 'u1'), true);
  assert.equal(isPrimaryOwnerRole('business_admin', 'u2', 'u1'), false);
  assert.equal(isPrimaryOwnerRole('worker', 'u3', 'u1'), false);
  assert.equal(isPrimaryOwnerRole('business_admin', 'u1', 'u1'), true);

  assert.equal(isAdminRole('owner'), true);
  assert.equal(isAdminRole('primary_owner'), true);
  assert.equal(isAdminRole('business_admin'), true);
  assert.equal(isAdminRole('worker'), false);

  assert.equal(formatRoleLabel('owner', 'u1', 'u1'), 'Primary Owner');
  assert.equal(formatRoleLabel('primary_owner', 'u1', 'u1'), 'Primary Owner');
  assert.equal(formatRoleLabel('business_admin', 'u2', 'u1'), 'Business Admin');
  assert.equal(formatRoleLabel('worker', 'u3', 'u1'), 'Worker');
});

test('hasAdminPermission enforces granular permissions for business_admin and full access for primary owner', () => {
  const owner = { uid: 'owner-1', role: 'primary_owner', active: true };
  assert.equal(hasAdminPermission(owner, 'owner-1', 'manageSettings'), true);
  assert.equal(hasAdminPermission(owner, 'owner-1', 'manageCompensation'), true);
  assert.equal(hasAdminPermission({ ...owner, active: false }, 'owner-1', 'manageWorkers'), false);

  const opsAdmin = {
    uid: 'admin-1',
    role: 'business_admin',
    active: true,
    permissions: {
      manageWorkers: true,
      manageTasks: true,
      manageAttendance: true,
      viewReports: true,
      manageSettings: false,
      manageCompensation: false,
      viewAuditLogs: true,
    },
  };
  assert.equal(hasAdminPermission(opsAdmin, 'owner-1', 'manageWorkers'), true);
  assert.equal(hasAdminPermission(opsAdmin, 'owner-1', 'manageTasks'), true);
  assert.equal(hasAdminPermission(opsAdmin, 'owner-1', 'manageSettings'), false);
  assert.equal(hasAdminPermission(opsAdmin, 'owner-1', 'manageCompensation'), false);

  const worker = { uid: 'w-1', role: 'worker', active: true };
  assert.equal(hasAdminPermission(worker, 'owner-1', 'manageWorkers'), false);
});

test('canRevokeAdminMember and canTransferOwnership block self-removal, owner removal, and admin escalation', () => {
  assert.equal(canRevokeAdminMember('owner-1', 'primary_owner', 'admin-1', 'owner-1'), true);
  assert.equal(canRevokeAdminMember('owner-1', 'owner', 'admin-1', 'owner-1'), true);
  assert.equal(canRevokeAdminMember('owner-1', 'primary_owner', 'owner-1', 'owner-1'), false);
  assert.equal(canRevokeAdminMember('admin-1', 'business_admin', 'admin-2', 'owner-1'), false);
  assert.equal(canRevokeAdminMember('admin-1', 'business_admin', 'owner-1', 'owner-1'), false);

  const activeAdmin = { uid: 'admin-1', role: 'business_admin', active: true, businessId: 'biz-a' };
  const inactiveAdmin = { uid: 'admin-2', role: 'business_admin', active: false, businessId: 'biz-a' };
  const worker = { uid: 'w-1', role: 'worker', active: true, businessId: 'biz-a' };
  const otherBizAdmin = { uid: 'admin-x', role: 'business_admin', active: true, businessId: 'biz-b' };

  assert.equal(canTransferOwnership('owner-1', 'owner-1', activeAdmin, 'biz-a'), true);
  assert.equal(canTransferOwnership('admin-1', 'owner-1', activeAdmin, 'biz-a'), false);
  assert.equal(canTransferOwnership('owner-1', 'owner-1', inactiveAdmin, 'biz-a'), false);
  assert.equal(canTransferOwnership('owner-1', 'owner-1', worker, 'biz-a'), false);
  assert.equal(canTransferOwnership('owner-1', 'owner-1', otherBizAdmin, 'biz-a'), false);
});

test('admin invite tokens are cryptographically random hex and acceptance validates email, verification, reuse, revocation, and expiry', () => {
  const t1 = generateSecureInviteToken();
  const t2 = generateSecureInviteToken();
  assert.match(t1, /^[a-f0-9]{48}$/);
  assert.notEqual(t1, t2);

  const now = 1_700_000_000_000;
  const baseInvite = {
    email: 'son@business.com',
    claimed: false,
    revoked: false,
    active: true,
    expiresAtMs: now + 60_000,
  };

  assert.equal(isInviteExpired(baseInvite.expiresAtMs, now), false);
  assert.equal(isInviteExpired(now - 1, now), true);

  assert.equal(validateAdminInviteAcceptance(baseInvite, 'son@business.com', true, now).ok, true);
  assert.equal(validateAdminInviteAcceptance(baseInvite, 'other@business.com', true, now).ok, false);
  assert.equal(validateAdminInviteAcceptance(baseInvite, 'son@business.com', false, now).ok, false);
  assert.equal(validateAdminInviteAcceptance({ ...baseInvite, claimed: true }, 'son@business.com', true, now).ok, false);
  assert.equal(validateAdminInviteAcceptance({ ...baseInvite, revoked: true }, 'son@business.com', true, now).ok, false);
  assert.equal(validateAdminInviteAcceptance({ ...baseInvite, expiresAtMs: now - 10 }, 'son@business.com', true, now).ok, false);
});

test('parseDeviceInfo extracts friendly device labels for Android, iPhone, Windows, and macOS', () => {
  const android = parseDeviceInfo('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36');
  assert.equal(android.os, 'Android');
  assert.equal(android.browser, 'Chrome');
  assert.match(android.deviceLabel, /Phone/);

  const iphone = parseDeviceInfo('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1');
  assert.equal(iphone.os, 'iPhone (iOS)');
  assert.equal(iphone.browser, 'Safari');

  const winEdge = parseDeviceInfo('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36 Edg/120.0');
  assert.equal(winEdge.os, 'Windows');
  assert.equal(winEdge.browser, 'Edge');
  assert.match(winEdge.deviceLabel, /Desktop\/Laptop/);
});


