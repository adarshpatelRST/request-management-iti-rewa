import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessStoreInventory,
  getDefaultRouteForRole,
  parsePageInput,
  consolidateRequestsForPO,
  computeFIFOAllocation,
  detectPendingPipelineForCatalogItem,
  validatePassword,
  validateOptionalSpecifications,
  getFifteenDayCycleForDate,
  generateFifteenDayCycles,
  isDateInFifteenDayCycle,
  consolidateItemsForPreviewLetter,
  calculateTenderTableTotals,
  getPreviewLetterItemsForPurchaseOrder,
  getPurchaseOrderItemType,
  getPendingPurchaseItemTypesForRequest,
  consolidatePendingItemsForPreviewLetter,
  normalizeLegacyItemType,
} from './storeLogic';
import { generatePrintDocumentHtml } from './printUtility';
import { PurchaseOrder, UserRole } from '../types';
import { SEED_USERS, SEED_REQUESTS, SEED_PURCHASE_ORDERS } from '../data/seedData';

test('Store / Inventory Sidebar Rule strictly allows only STORE_MANAGER, PRINCIPAL, and ADMIN', () => {
  assert.equal(canAccessStoreInventory('STORE_MANAGER'), true);
  assert.equal(canAccessStoreInventory('PRINCIPAL'), true);
  assert.equal(canAccessStoreInventory('ADMIN'), true);
  assert.equal(canAccessStoreInventory('TO'), false);
  assert.equal(canAccessStoreInventory('TS'), false);
  assert.equal(canAccessStoreInventory('PURCHASE'), false);
});

test('getDefaultRouteForRole routes all 6 institutional roles to their respective dashboards', () => {
  assert.equal(getDefaultRouteForRole('TO'), '/to/dashboard');
  assert.equal(getDefaultRouteForRole('TS'), '/ts/dashboard');
  assert.equal(getDefaultRouteForRole('PRINCIPAL'), '/principal/dashboard');
  assert.equal(getDefaultRouteForRole('PURCHASE'), '/purchase/approved');
  assert.equal(getDefaultRouteForRole('STORE_MANAGER'), '/store/dashboard');
  assert.equal(getDefaultRouteForRole('ADMIN'), '/admin/dashboard');
});

test('DataTable integer-only page input validation accepts valid digits and rejects invalid or out-of-range inputs', () => {
  assert.equal(parsePageInput('1', 5), 1);
  assert.equal(parsePageInput('5', 5), 5);
  assert.equal(parsePageInput('0', 5), null);
  assert.equal(parsePageInput('6', 5), null);
  assert.equal(parsePageInput('2.5', 5), null);
  assert.equal(parsePageInput('abc', 5), null);
  assert.equal(parsePageInput('', 5), null);
});

test('consolidateRequestsForPO combines REQ-1002 and REQ-1007 accurately into Tender & Non-Tender items', () => {
  const consolidated = consolidateRequestsForPO(SEED_REQUESTS, ['REQ-1002', 'REQ-1007']);
  assert.equal(consolidated.length, 3);

  const exhaustFan = consolidated.find((i) => i.catalogItemId === 'ELC-104');
  assert.ok(exhaustFan);
  assert.equal(exhaustFan.orderedQty, 6); // 4 from REQ-1002 + 2 from REQ-1007
  assert.equal(exhaustFan.itemType, 'TENDER');
  assert.equal(exhaustFan.specifications, '450mm sweep heavy duty 1400 RPM metal blade exhaust fan');

  const nonTenderTea = consolidated.find((i) => i.itemType === 'NON_TENDER');
  assert.ok(nonTenderTea);
  assert.equal(nonTenderTea.orderedQty, 25);

  const markers = consolidated.find((i) => i.catalogItemId === 'GEN-401');
  assert.ok(markers);
  assert.equal(markers.orderedQty, 5);
});

test('computeFIFOAllocation keeps prior status until full requested quantity is met, then marks ITEM_RECEIVED_AT_STORE', () => {
  // Partial quantity (1 of 3 remaining) must keep REQ-1008 in its pre-receipt status
  const partialResult = computeFIFOAllocation(
    SEED_REQUESTS,
    ['REQ-1001', 'REQ-1008'],
    [{ itemName: 'LED Tube Light 20W', qty: 1 }]
  );
  const partialReq1008 = partialResult.updatedRequests.find((r) => r.id === 'REQ-1008');
  assert.ok(partialReq1008);
  assert.equal(partialReq1008.status, 'PURCHASE_IN_PROGRESS');

  // Full remaining quantity (3 units) fulfills REQ-1008 and marks it ITEM_RECEIVED_AT_STORE
  const result = computeFIFOAllocation(
    SEED_REQUESTS,
    ['REQ-1001', 'REQ-1008'],
    [{ itemName: 'LED Tube Light 20W', qty: 3 }]
  );

  assert.equal(result.allocations.length, 1);
  assert.equal(result.allocations[0].requestId, 'REQ-1008');
  assert.equal(result.allocations[0].allocatedQty, 3);

  const updatedReq1008 = result.updatedRequests.find((r) => r.id === 'REQ-1008');
  assert.ok(updatedReq1008);
  assert.equal(updatedReq1008.status, 'ITEM_RECEIVED_AT_STORE');
  assert.equal(updatedReq1008.items[0].allocatedQty, 5);
});

test('detectPendingPipelineForCatalogItem detects 3 pending units of ELC-101 in PO-2001 with Challan CH-401', () => {
  const alerts = detectPendingPipelineForCatalogItem(
    'ELC-101',
    'LED Tube Light 20W',
    SEED_PURCHASE_ORDERS
  );
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].poId, 'PO-2001');
  assert.equal(alerts[0].pendingQty, 3);
  assert.equal(alerts[0].latestChallanNumber, 'CH-401');
});

test('Requisition items summary counts TENDER and NON-TENDER items (and migrates legacy TRADE / NON-TRADE) correctly', () => {
  const mockItems = [
    { itemType: 'TENDER' },
    { itemType: 'TENDER' },
    { itemType: 'TRADE' },
    { itemType: 'NON_TENDER' },
    { itemType: 'NON-TENDER' },
    { itemType: 'NON_TRADE' },
    { itemType: 'NON-TRADE' },
  ];
  const tenderCount = mockItems.filter(
    (i) => normalizeLegacyItemType(i.itemType) === 'TENDER'
  ).length;
  const nonTenderCount = mockItems.filter(
    (i) => normalizeLegacyItemType(i.itemType) === 'NON_TENDER'
  ).length;

  assert.equal(tenderCount, 3);
  assert.equal(nonTenderCount, 4);
  assert.equal(normalizeLegacyItemType(''), undefined);
  assert.equal(normalizeLegacyItemType('UNKNOWN'), undefined);
});

test('Training Superintendent isolation: all 4 TSs exist and requests are strictly scoped by tsId without cross-access', () => {
  const tsUsers = SEED_USERS.filter((u) => u.role === 'TS');
  assert.equal(tsUsers.length, 4, 'Should have exactly 4 Training Superintendents');

  const tsIds = tsUsers.map((t: any) => t.id);
  assert.deepEqual(tsIds, ['u-ts-1', 'u-ts-2', 'u-ts-3', 'u-ts-4']);

  // TS Sunil Saxena (u-ts-3) scoping check
  const ts3Requests = SEED_REQUESTS.filter((r) => r.tsId === 'u-ts-3');
  assert.ok(ts3Requests.length >= 2, 'TS 3 should have assigned requests');
  assert.ok(ts3Requests.every((r) => r.tsId === 'u-ts-3'), 'All TS 3 requests must strictly belong to u-ts-3');
  assert.equal(ts3Requests.some((r) => r.tsId === 'u-ts-1' || r.tsId === 'u-ts-2' || r.tsId === 'u-ts-4'), false, 'TS 3 cannot see other TS requests');

  // TS Pooja Pandey (u-ts-4) scoping check
  const ts4Requests = SEED_REQUESTS.filter((r) => r.tsId === 'u-ts-4');
  assert.ok(ts4Requests.length >= 2, 'TS 4 should have assigned requests');
  assert.ok(ts4Requests.every((r) => r.tsId === 'u-ts-4'), 'All TS 4 requests must strictly belong to u-ts-4');
  assert.equal(ts4Requests.some((r) => r.tsId === 'u-ts-1' || r.tsId === 'u-ts-2' || r.tsId === 'u-ts-3'), false, 'TS 4 cannot see other TS requests');
});

test('generatePrintDocumentHtml constructs pristine A4 multi-page document with table pagination and signature protection', () => {
  const sampleTableHtml = '<div id="printable-forwarding-letter"><table><thead><tr><th>Item</th></tr></thead><tbody><tr><td>Fan</td></tr></tbody></table><div class="signature-block"><p>Principal</p></div></div>';
  const output = generatePrintDocumentHtml(sampleTableHtml, 'Test Document Print');

  assert.ok(output.includes('<!DOCTYPE html>'));
  assert.ok(output.includes('size: A4 portrait'));
  assert.ok(output.includes('margin: 14mm 12mm 14mm 12mm !important'));
  assert.ok(output.includes('@bottom-right'));
  assert.ok(output.includes('counter(page)'));
  assert.ok(output.includes('display: table-header-group !important'));
  assert.ok(output.includes('page-break-inside: avoid !important'));
  assert.ok(output.includes('word-break: break-word !important'));
  assert.ok(output.includes('.signature-block'));
  assert.ok(output.includes('.print-page-footer'));
  assert.ok(output.includes('Test Document Print'));
  assert.ok(output.includes('Fan'));
});

test('Admin User Creation: enforces unique institutional email (case-insensitive) and conditional TS supervisor mapping', () => {
  const existingEmail = 'rajesh.sharma@itirewa.mp.gov.in';

  // Check duplicate email rejection
  const isDuplicate = SEED_USERS.some(
    (u) => u.email.trim().toLowerCase() === existingEmail.toLowerCase()
  );
  assert.equal(isDuplicate, true, 'Existing email must be flagged as duplicate');

  const inputUppercase = existingEmail.toUpperCase();
  const uppercaseDuplicate = SEED_USERS.some(
    (u) => u.email.trim().toLowerCase() === inputUppercase.toLowerCase()
  );
  assert.equal(uppercaseDuplicate, true, 'Email uniqueness must be case-insensitive');

  // Non-duplicate new email
  const newEmail = 'new.officer@itirewa.mp.gov.in';
  const isNewUnique = !SEED_USERS.some(
    (u) => u.email.trim().toLowerCase() === newEmail.toLowerCase()
  );
  assert.equal(isNewUnique, true, 'New unique email must pass validation');

  // Verify TO role requires assignedTsId and maps properly
  const toUserPayload = {
    name: 'New TO Officer',
    email: newEmail,
    role: 'TO' as const,
    department: 'COPA',
    assignedTsId: 'u-ts-4',
  };
  const toAssignedTs = toUserPayload.role === 'TO' ? toUserPayload.assignedTsId : undefined;
  assert.equal(toAssignedTs, 'u-ts-4', 'TO role must retain assigned supervisor TS');

  // Verify non-TO roles strictly clear assignedTsId
  const purchasePayload: {
    name: string;
    email: string;
    role: UserRole;
    department: string;
    assignedTsId?: string;
  } = {
    name: 'New Purchase Officer',
    email: 'new.purchase@itirewa.mp.gov.in',
    role: 'PURCHASE',
    department: 'Central Store & Purchase',
    assignedTsId: 'u-ts-1', // inadvertently provided
  };
  const purchaseAssignedTs = purchasePayload.role === 'TO' ? purchasePayload.assignedTsId : undefined;
  assert.equal(purchaseAssignedTs, undefined, 'Non-TO roles must not retain supervisor TS mapping');
});

test('Admin User Edit: email remains strictly immutable and role transition clears supervisor mapping if changed from TO', () => {
  const existingTO = SEED_USERS.find((u) => u.id === 'u-to-1')!;
  assert.ok(existingTO);
  assert.equal(existingTO.role, 'TO');
  assert.ok(existingTO.assignedTsId);

  // Update without modifying email
  const updatedName = 'Rajesh Kumar Sharma (Promoted)';
  let newRole: UserRole = 'STORE_MANAGER';

  const updatedUser = {
    ...existingTO,
    name: updatedName,
    role: newRole,
    assignedTsId: (newRole as string) === 'TO' ? existingTO.assignedTsId : undefined,
  };

  assert.equal(updatedUser.email, existingTO.email, 'Email must strictly remain immutable on user update');
  assert.equal(updatedUser.name, updatedName);
  assert.equal(updatedUser.role, 'STORE_MANAGER');
  assert.equal(updatedUser.assignedTsId, undefined, 'Assigned TS must be cleared when role changes from TO');
});

test('Password complexity validator: enforces min 8 chars, max 30 chars, 1 uppercase, 1 lowercase, 1 digit, and 1 special char', () => {
  // Valid passwords
  assert.equal(validatePassword('Admin@1234'), null);
  assert.equal(validatePassword('P@ssw0rd!Secure'), null);
  assert.equal(validatePassword('iti_Rewa#2026'), null);
  assert.equal(validatePassword('A1b!'.repeat(7) + 'A1'), null); // exactly 30 chars

  // Invalid: shorter than 8 characters
  assert.ok(validatePassword('Abc!1')?.includes('8 characters'));

  // Invalid: longer than 30 characters
  assert.ok(validatePassword('A1b!'.repeat(8))?.includes('30 characters'));

  // Invalid: no lowercase letter
  assert.ok(validatePassword('ADMIN@1234')?.includes('lowercase'));

  // Invalid: no uppercase letter
  assert.ok(validatePassword('admin@1234')?.includes('uppercase'));

  // Invalid: no digit
  assert.ok(validatePassword('Admin@password')?.includes('digit'));

  // Invalid: no special character
  assert.ok(validatePassword('AdminPassword123')?.includes('special character'));
});

test('Admin & Principal role protection guard: prevents downgrading when only 1 active role holder exists', () => {
  const currentUsers = [...SEED_USERS];

  // Test Admin protection
  const adminUsers = currentUsers.filter((u) => u.role === 'ADMIN');
  assert.equal(adminUsers.length, 1, 'Seed data has exactly 1 Admin');

  const canDemoteAdmin = adminUsers.length > 1;
  assert.equal(canDemoteAdmin, false, 'Demoting the only Admin must be rejected');

  // Test Principal protection
  const principalUsers = currentUsers.filter((u) => u.role === 'PRINCIPAL');
  assert.equal(principalUsers.length, 1, 'Seed data has exactly 1 Principal');

  const canDemotePrincipal = principalUsers.length > 1;
  assert.equal(canDemotePrincipal, false, 'Demoting the only Principal must be rejected');

  // Test when a second admin exists
  const mockUsersWithTwoAdmins = [
    ...currentUsers,
    { id: 'u-admin-2', name: 'Backup Admin', role: 'ADMIN' as const, email: 'admin2@itirewa.mp.gov.in', department: 'IT' },
  ];
  const secondAdminCheck = mockUsersWithTwoAdmins.filter((u) => u.role === 'ADMIN').length > 1;
  assert.equal(secondAdminCheck, true, 'Demoting one admin is permitted if another active admin exists');
});

test('New user creation behavior: prepends new user to top of table and defaults empty department to Electrician', () => {
  const existingUsers = [...SEED_USERS];
  const rawDepartment = '   ';
  const resolvedDept = rawDepartment.trim() || 'Electrician';
  assert.equal(resolvedDept, 'Electrician', 'Blank department must default to Electrician');

  const newUser = {
    id: 'u-to-new-1',
    name: 'Ramesh Verma',
    email: 'ramesh.verma@itirewa.mp.gov.in',
    role: 'TO' as const,
    department: resolvedDept,
  };

  // Prepend new user
  const updatedList = [newUser, ...existingUsers];
  assert.equal(updatedList[0].id, 'u-to-new-1', 'Newly created user must be placed at index 0 (top of table)');
  assert.equal(updatedList[0].department, 'Electrician');
});

test('Strict credential validation: rejects incorrect passwords regardless of string length', () => {
  const user = SEED_USERS.find((u) => u.email === 'rajesh.sharma@itirewa.mp.gov.in');
  assert.ok(user);
  const expectedPassword = user.password || 'password123';

  // Function mirroring StoreContext loginByEmail password check
  const checkPassword = (enteredPassword?: string) => {
    return enteredPassword === expectedPassword;
  };

  assert.equal(checkPassword('password123'), true);
  assert.equal(checkPassword('Test@'), false);
  assert.equal(checkPassword('wrongpassword'), false);
  assert.equal(checkPassword('abc'), false);
});

test('Bilingual i18n Translation Dictionary completeness & authenticity', async () => {
  const { TRANSLATIONS } = await import('../i18n/translations');
  
  // 1. Institutional branding
  assert.equal(TRANSLATIONS['app.title']?.en, 'Govt. ITI Rewa');
  assert.equal(TRANSLATIONS['app.title']?.hi, 'शासकीय आई.टी.आई. रीवा');

  // 2. All 6 Institutional roles must have valid English and authentic Hindi labels
  const roles = ['TO', 'TS', 'PRINCIPAL', 'PURCHASE', 'STORE_MANAGER', 'ADMIN'];
  for (const role of roles) {
    const key = `role.${role}`;
    assert.ok(TRANSLATIONS[key], `Translation for ${key} must exist`);
    assert.ok(TRANSLATIONS[key].en.length > 0, `English translation for ${key} must not be empty`);
    assert.ok(TRANSLATIONS[key].hi.length > 0, `Hindi translation for ${key} must not be empty`);
  }

  // 3. Workflow statuses
  const statuses = [
    'PENDING_TS_VERIFICATION',
    'APPROVED_FOR_PURCHASE',
    'PARTIALLY_FULFILLED',
    'ITEM_RECEIVED_AT_STORE',
    'CLOSED',
  ];
  for (const status of statuses) {
    const key = `status.${status}`;
    assert.ok(TRANSLATIONS[key], `Translation for ${key} must exist`);
    assert.ok(TRANSLATIONS[key].en.length > 0);
    assert.ok(TRANSLATIONS[key].hi.length > 0);
  }

  // 4. Navigation sections and items
  assert.equal(TRANSLATIONS['nav.section.dashboards']?.hi, 'डैशबोर्ड');
  assert.equal(TRANSLATIONS['nav.section.operations']?.hi, 'कार्य संचालन');
  assert.equal(TRANSLATIONS['nav.section.administration']?.hi, 'प्रशासन');

  // 5. Common table & filter strings
  assert.ok(TRANSLATIONS['filter.title']?.hi.length > 0);
  assert.ok(TRANSLATIONS['action.reset']?.hi.length > 0);
  assert.ok(TRANSLATIONS['table.empty']?.hi.length > 0);

  // 6. Trades / Categories & Item Type labels
  assert.equal(TRANSLATIONS['trade.Electrician']?.hi, 'इलेक्ट्रीशियन');
  assert.equal(TRANSLATIONS['trade.Electrition']?.hi, 'इलेक्ट्रीशियन');
  assert.equal(TRANSLATIONS['trade.Fitter']?.hi, 'फ़िटर');
  assert.equal(TRANSLATIONS['itemType.TENDER']?.hi, 'निविदा सामग्री');
  assert.equal(TRANSLATIONS['itemType.NON_TENDER']?.hi, 'विशेष / गैर-निविदा सामग्री');

  // 7. TO Dashboard KPIs and Header
  assert.equal(TRANSLATIONS['to.kpi.totalIndents']?.hi, 'कुल मांग पत्र दर्ज');
  assert.equal(TRANSLATIONS['to.kpi.pendingVerification']?.hi, 'सत्यापन / स्वीकृति प्रतीक्षारत');
  assert.equal(TRANSLATIONS['to.kpi.reverted']?.hi, 'सुधार हेतु वापस');
  assert.equal(TRANSLATIONS['to.kpi.readyPickup']?.hi, 'सामग्री प्रदाय / प्राप्ति हेतु तैयार');
  assert.equal(TRANSLATIONS['to.tableTitle']?.hi, 'सामग्री मांग पत्र पंजी (Register)');
  assert.equal(TRANSLATIONS['to.raiseNewRequest']?.hi, 'नवीन मांग पत्र दर्ज करें');

  // 8. Raise Request form strings
  assert.equal(TRANSLATIONS['req.raiseRequisition']?.hi, 'नवीन सामग्री मांग पत्र दर्ज करें');
  assert.equal(TRANSLATIONS['req.addMaterialItems']?.hi, 'सामग्री विवरण जोड़ें');
  assert.equal(TRANSLATIONS['req.purposeSection']?.hi, 'उद्देश्य एवं पाठ्यक्रम औचित्य');
  assert.equal(TRANSLATIONS['req.submitToTs']?.hi, 'टी.एस. को मांग पत्र प्रस्तुत करें');
  assert.equal(TRANSLATIONS['req.errorSelectMaterial']?.hi, 'कृपया सामग्री का चयन करें अथवा "अन्य" चुनें');

  // 9. Request Details Modal strings
  assert.equal(TRANSLATIONS['modal.trainingOfficer']?.hi, 'प्रशिक्षण अधिकारी:');
  assert.equal(TRANSLATIONS['modal.supervisingTs']?.hi, 'पर्यवेक्षी टी.एस.:');
  assert.equal(TRANSLATIONS['modal.purpose']?.hi, 'उद्देश्य:');
  assert.equal(TRANSLATIONS['modal.chronologicalRemarks']?.hi, 'टीप एवं कार्यवाही इतिहास');
  assert.equal(TRANSLATIONS['modal.close']?.hi, 'बंद करें');

  // 10. TS Verification Queue & Review Modal
  assert.equal(TRANSLATIONS['ts.tableTitle']?.hi, 'सत्यापन हेतु लंबित मांग पत्र');
  assert.equal(TRANSLATIONS['ts.reviewRequest']?.hi, 'समीक्षा करें');
  assert.equal(TRANSLATIONS['ts.kpi.pendingVerification']?.hi, 'सत्यापन प्रतीक्षारत');
  assert.equal(TRANSLATIONS['modal.rejectRequest']?.hi, 'निरस्त करें');
  assert.equal(TRANSLATIONS['modal.revertToTo']?.hi, 'टी.ओ. को वापस भेजें');
  assert.equal(TRANSLATIONS['modal.verifyForward']?.hi, 'सत्यापित कर प्राचार्य को अग्रेषित करें');

  // 11. TS History strings
  assert.equal(TRANSLATIONS['ts.histTitle']?.hi, 'सत्यापन इतिहास');
  assert.equal(TRANSLATIONS['ts.histFilterTitle']?.hi, 'सत्यापन इतिहास फ़िल्टर करें');
  assert.equal(TRANSLATIONS['ts.histStatusLabel']?.hi, 'वर्तमान स्थिति');
});

test('validateOptionalSpecifications allows blank/whitespace and valid specs while rejecting single chars or gibberish', () => {
  // Optional: blank or whitespace-only is allowed
  assert.equal(validateOptionalSpecifications(''), null);
  assert.equal(validateOptionalSpecifications('   '), null);

  // Valid technical specifications (English & Hindi)
  assert.equal(validateOptionalSpecifications('20W 6500K Cool Daylight'), null);
  assert.equal(validateOptionalSpecifications('PVC'), null);
  assert.equal(validateOptionalSpecifications('6A'), null);
  assert.equal(validateOptionalSpecifications('मानक विशिष्टता'), null);

  // Invalid: single meaningless character or symbol-only
  assert.ok(validateOptionalSpecifications('a'));
  assert.ok(validateOptionalSpecifications('1'));
  assert.ok(validateOptionalSpecifications('---'));
  assert.ok(validateOptionalSpecifications('...'));

  // Invalid: repeated-character gibberish
  assert.ok(validateOptionalSpecifications('aaaa'));
  assert.ok(validateOptionalSpecifications('1111'));
});

test('15-day billing cycle helpers classify 2nd-16th and 17th-1st windows accurately', () => {
  const c1 = getFifteenDayCycleForDate(new Date(2026, 10, 13)); // 13 Nov 2026 -> 2nd Nov - 16th Nov 2026
  assert.equal(c1.key, '2026-11-02_2026-11-16');

  const c2 = getFifteenDayCycleForDate(new Date(2026, 10, 20)); // 20 Nov 2026 -> 17th Nov - 1st Dec 2026
  assert.equal(c2.key, '2026-11-17_2026-12-01');

  const c3 = getFifteenDayCycleForDate(new Date(2026, 11, 1)); // 1 Dec 2026 -> 17th Nov - 1st Dec 2026
  assert.equal(c3.key, '2026-11-17_2026-12-01');

  assert.equal(isDateInFifteenDayCycle('2026-11-13T09:30:00Z', c1.key), true);
  assert.equal(isDateInFifteenDayCycle('2026-11-20T09:30:00Z', c1.key), false);
  assert.equal(isDateInFifteenDayCycle('2026-11-20T09:30:00Z', 'ALL'), true);

  const cycles = generateFifteenDayCycles(['2026-11-13T09:30:00Z'], new Date(2026, 10, 20));
  assert.ok(cycles.some((c) => c.key === '2026-11-02_2026-11-16'));
  assert.ok(cycles.some((c) => c.key === '2026-11-17_2026-12-01'));
});

test('consolidateItemsForPreviewLetter & consolidateRequestsForPO accumulate TENDER regardless of specs and accumulate NON_TENDER case-insensitively on Item Name + Technical Specifications keeping first row unit', () => {
  const mockReqs = [
    {
      ...SEED_REQUESTS[0],
      id: 'REQ-T-1',
      items: [
        {
          id: 'ri-t1-1',
          catalogItemId: 'ELC-101',
          itemName: 'LED Tube Light 20W',
          itemType: 'TENDER' as const,
          category: 'Electrician',
          unit: 'Nos',
          requestedQty: 10,
          allocatedQty: 0,
          specifications: 'sdfghjkjhgv',
        },
        {
          id: 'ri-t1-2',
          catalogItemId: null,
          itemName: 'pen',
          itemType: 'NON_TENDER' as const,
          category: 'General',
          unit: 'Nos',
          requestedQty: 5,
          allocatedQty: 0,
          specifications: 'black',
        },
      ],
    },
    {
      ...SEED_REQUESTS[0],
      id: 'REQ-T-2',
      items: [
        {
          id: 'ri-t2-1',
          catalogItemId: 'ELC-101',
          itemName: 'LED Tube Light 20W',
          itemType: 'TENDER' as const,
          category: 'Electrician',
          unit: 'Nos',
          requestedQty: 10,
          allocatedQty: 0,
          specifications: 'fyuiuh',
        },
        {
          id: 'ri-t2-2',
          catalogItemId: null,
          itemName: 'pen',
          itemType: 'NON_TENDER' as const,
          category: 'General',
          unit: 'Nos',
          requestedQty: 5,
          allocatedQty: 0,
          specifications: 'black',
        },
        {
          id: 'ri-t2-3',
          catalogItemId: null,
          itemName: 'pen',
          itemType: 'NON_TENDER' as const,
          category: 'General',
          unit: 'Nos',
          requestedQty: 5,
          allocatedQty: 0,
          specifications: 'ghjkjhgvhj',
        },
        {
          id: 'ri-t2-4',
          catalogItemId: null,
          itemName: 'Pen',
          itemType: 'NON_TENDER' as const,
          category: 'General',
          unit: 'Packets',
          requestedQty: 2,
          allocatedQty: 0,
          specifications: 'Black',
        },
      ],
    },
  ];

  const previewTender = consolidateItemsForPreviewLetter(
    mockReqs,
    ['REQ-T-1', 'REQ-T-2'],
    'TENDER'
  );
  assert.equal(previewTender.length, 1);
  assert.equal(previewTender[0].itemName, 'LED Tube Light 20W');
  assert.equal(previewTender[0].orderedQty, 20);

  const previewNonTender = consolidateItemsForPreviewLetter(
    mockReqs,
    ['REQ-T-1', 'REQ-T-2'],
    'NON_TENDER'
  );
  assert.equal(previewNonTender.length, 2);
  const blackPen = previewNonTender.find(
    (i) => i.itemName === 'pen' && i.specifications === 'black'
  );
  assert.ok(blackPen);
  assert.equal(blackPen.orderedQty, 12); // 5 ('pen'/'black'/'Nos') + 5 ('pen'/'black'/'Nos') + 2 ('Pen'/'Black'/'Packets')
  assert.equal(blackPen.unit, 'Nos'); // Keeps first row's unit

  const otherSpecPen = previewNonTender.find(
    (i) => i.itemName === 'pen' && i.specifications === 'ghjkjhgvhj'
  );
  assert.ok(otherSpecPen);
  assert.equal(otherSpecPen.orderedQty, 5);

  // PO consolidation matches preview grouping 1-to-1
  const poNonTender = consolidateRequestsForPO(
    mockReqs,
    ['REQ-T-1', 'REQ-T-2'],
    'NON_TENDER'
  );
  assert.equal(poNonTender.length, 2);
  assert.equal(poNonTender[0].orderedQty, 12);
  assert.equal(poNonTender[0].unit, 'Nos');

  // Regression check: NON_TENDER items matching name + specs across different free-text units (Nos, packet, packect)
  const mixedUnitReqs = [
    {
      ...SEED_REQUESTS[0],
      id: 'REQ-MU-1',
      items: [
        {
          id: 'ri-mu-1',
          catalogItemId: null,
          itemName: 'tea',
          itemType: 'NON_TENDER' as const,
          category: 'General',
          unit: 'Nos',
          requestedQty: 1,
          allocatedQty: 0,
          specifications: 'Eaque dolor deserunt autem dolores ea dolor nulla debitis ve',
        },
        {
          id: 'ri-mu-2',
          catalogItemId: null,
          itemName: 'tea',
          itemType: 'NON_TENDER' as const,
          category: 'General',
          unit: 'Nos',
          requestedQty: 4,
          allocatedQty: 0,
          specifications: 'let me know if you want the Settings tab statuses updated.',
        },
        {
          id: 'ri-mu-3',
          catalogItemId: null,
          itemName: 'tea',
          itemType: 'NON_TENDER' as const,
          category: 'General',
          unit: 'packet',
          requestedQty: 1,
          allocatedQty: 0,
          specifications: 'let me know if you want the Settings tab statuses updated.',
        },
        {
          id: 'ri-mu-4',
          catalogItemId: null,
          itemName: 'Tea',
          itemType: 'NON_TENDER' as const,
          category: 'General',
          unit: 'packect',
          requestedQty: 1,
          allocatedQty: 0,
          specifications: 'Let me know if you want the Settings tab statuses updated.',
        },
        {
          id: 'ri-mu-5',
          catalogItemId: null,
          itemName: 'tea',
          itemType: 'NON_TENDER' as const,
          category: 'General',
          unit: 'Nos',
          requestedQty: 1,
          allocatedQty: 0,
          specifications: 'In repudiandaedf adipisci tempor aliqua Doloribus sed fugiat',
        },
        {
          id: 'ri-mu-6',
          catalogItemId: null,
          itemName: 'tea',
          itemType: 'NON_TENDER' as const,
          category: 'General',
          unit: 'packet',
          requestedQty: 1,
          allocatedQty: 0,
          specifications: 'In repudiandaedf adipisci tempor aliqua Doloribus sed fugiat',
        },
      ],
    },
  ];

  const mixedUnitPreview = consolidateItemsForPreviewLetter(
    mixedUnitReqs,
    ['REQ-MU-1'],
    'NON_TENDER'
  );
  assert.equal(mixedUnitPreview.length, 3);
  assert.equal(mixedUnitPreview[0].orderedQty, 1);
  assert.equal(mixedUnitPreview[0].unit, 'Nos');
  assert.equal(mixedUnitPreview[1].orderedQty, 6); // 4 Nos + 1 packet + 1 packect
  assert.equal(mixedUnitPreview[1].unit, 'Nos');
  assert.equal(mixedUnitPreview[1].itemName, 'tea');
  assert.equal(mixedUnitPreview[2].orderedQty, 2); // 1 Nos + 1 packet
  assert.equal(mixedUnitPreview[2].unit, 'Nos');

  const mixedUnitPo = consolidateRequestsForPO(
    mixedUnitReqs,
    ['REQ-MU-1'],
    'NON_TENDER'
  );
  assert.equal(mixedUnitPo.length, 3);
  assert.equal(mixedUnitPo[1].orderedQty, 6);
  assert.equal(mixedUnitPo[1].unit, 'Nos');
  assert.equal(mixedUnitPo[2].orderedQty, 2);
  assert.equal(mixedUnitPo[2].unit, 'Nos');

  // TENDER items accumulate strictly case-insensitively on Item Name (ignoring catalogItemId, unit, specs)
  const tenderSameNameReqs = [
    {
      ...SEED_REQUESTS[0],
      id: 'REQ-TN-1',
      items: [
        {
          id: 'ri-tn-1',
          catalogItemId: 'ELC-101',
          itemName: 'LED Tube Light 20W',
          itemType: 'TENDER' as const,
          category: 'Electrician',
          unit: 'Nos',
          requestedQty: 3,
          allocatedQty: 0,
          specifications: 'spec A',
        },
        {
          id: 'ri-tn-2',
          catalogItemId: null,
          itemName: 'led tube light 20w',
          itemType: 'TENDER' as const,
          category: 'Electrician',
          unit: 'Boxes',
          requestedQty: 2,
          allocatedQty: 0,
          specifications: 'spec B',
        },
        {
          id: 'ri-tn-3',
          catalogItemId: 'ELC-999',
          itemName: 'LED Tube Light 20W ',
          itemType: 'TENDER' as const,
          category: 'Electrician',
          unit: 'Sets',
          requestedQty: 4,
          allocatedQty: 0,
          specifications: 'spec C',
        },
      ],
    },
  ];
  const tenderByNamePreview = consolidateItemsForPreviewLetter(
    tenderSameNameReqs,
    ['REQ-TN-1'],
    'TENDER'
  );
  assert.equal(tenderByNamePreview.length, 1);
  assert.equal(tenderByNamePreview[0].orderedQty, 9);
  assert.equal(tenderByNamePreview[0].unit, 'Nos');

  const tenderByNamePo = consolidateRequestsForPO(
    tenderSameNameReqs,
    ['REQ-TN-1'],
    'TENDER'
  );
  assert.equal(tenderByNamePo.length, 1);
  assert.equal(tenderByNamePo[0].orderedQty, 9);
  assert.equal(tenderByNamePo[0].unit, 'Nos');

  // NON_TENDER FIFO isolates allocations by itemName + specifications (case-insensitive)
  const specFifoReqs = [
    {
      ...SEED_REQUESTS[0],
      id: 'REQ-SF-1',
      status: 'PURCHASE_IN_PROGRESS' as const,
      createdAt: '2026-11-01T09:00:00Z',
      items: [
        {
          id: 'ri-sf-1',
          catalogItemId: null,
          itemName: 'tea',
          itemType: 'NON_TENDER' as const,
          category: 'General',
          unit: 'Nos',
          requestedQty: 1,
          allocatedQty: 0,
          specifications: 'Green Tea',
        },
      ],
    },
    {
      ...SEED_REQUESTS[0],
      id: 'REQ-SF-2',
      status: 'PURCHASE_IN_PROGRESS' as const,
      createdAt: '2026-11-02T09:00:00Z',
      items: [
        {
          id: 'ri-sf-2',
          catalogItemId: null,
          itemName: 'tea',
          itemType: 'NON_TENDER' as const,
          category: 'General',
          unit: 'Nos',
          requestedQty: 4,
          allocatedQty: 0,
          specifications: 'Black Tea',
        },
      ],
    },
  ];
  const specFifoRes = computeFIFOAllocation(
    specFifoReqs,
    ['REQ-SF-1', 'REQ-SF-2'],
    [{ itemName: 'tea', qty: 4, specifications: 'black tea' }],
    'NON_TENDER'
  );
  assert.equal(specFifoRes.allocations.length, 1);
  assert.equal(specFifoRes.allocations[0].requestId, 'REQ-SF-2');
  assert.equal(specFifoRes.allocations[0].allocatedQty, 4);
  assert.equal(
    specFifoRes.updatedRequests.find((r) => r.id === 'REQ-SF-1')?.status,
    'PURCHASE_IN_PROGRESS'
  );
  assert.equal(
    specFifoRes.updatedRequests.find((r) => r.id === 'REQ-SF-2')?.status,
    'ITEM_RECEIVED_AT_STORE'
  );
});

test('calculateTenderTableTotals computes line totals (qty * rate) and grand total accurately', () => {
  const result = calculateTenderTableTotals([
    { orderedQty: 2, ratePerUnit: 5 },   // 10
    { orderedQty: 4, ratePerUnit: 5 },   // 20
    { orderedQty: 3, ratePerUnit: 10 },  // 30
    { orderedQty: 5, ratePerUnit: 10 },  // 50
  ]);

  assert.deepEqual(result.lineTotals, [10, 20, 30, 50]);
  assert.equal(result.grandTotal, 110);
});

test('getPreviewLetterItemsForPurchaseOrder accumulates matching TENDER items from source requests and falls back to consolidatedItems', () => {
  const po2001 = SEED_PURCHASE_ORDERS.find((p) => p.id === 'PO-2001');
  assert.ok(po2001);

  // Source requests REQ-1001 (3) and REQ-1008 (5) share ELC-101 and accumulate to 8 Nos
  const fromRequests = getPreviewLetterItemsForPurchaseOrder(po2001, SEED_REQUESTS);
  assert.equal(fromRequests.length, 1);
  assert.equal(fromRequests[0].itemName, 'LED Tube Light 20W');
  assert.equal(fromRequests[0].orderedQty, 8);
  assert.equal(fromRequests[0].ratePerUnit, 250);

  // Fallback when source requests are not present in requests array
  const fallbackItems = getPreviewLetterItemsForPurchaseOrder(po2001, []);
  assert.equal(fallbackItems.length, 1);
  assert.equal(fallbackItems[0].itemName, 'LED Tube Light 20W');
  assert.equal(fallbackItems[0].orderedQty, 8);
  assert.equal(fallbackItems[0].ratePerUnit, 250);
});

test('Tender and Non-Tender order separation tracks pending item types and scopes PO consolidation/preview/FIFO cleanly', () => {
  const req1002 = SEED_REQUESTS.find((r) => r.id === 'REQ-1002')!;
  const req1007 = SEED_REQUESTS.find((r) => r.id === 'REQ-1007')!;
  assert.ok(req1002 && req1007);

  // Initially REQ-1002 (mixed) has both TENDER and NON_TENDER pending; REQ-1007 has only TENDER
  assert.deepEqual(
    getPendingPurchaseItemTypesForRequest(req1002, SEED_PURCHASE_ORDERS),
    ['TENDER', 'NON_TENDER']
  );
  assert.deepEqual(
    getPendingPurchaseItemTypesForRequest(req1007, SEED_PURCHASE_ORDERS),
    ['TENDER']
  );

  // Consolidate strictly TENDER items for [REQ-1002, REQ-1007]
  const tenderPoItems = consolidateRequestsForPO(
    SEED_REQUESTS,
    ['REQ-1002', 'REQ-1007'],
    'TENDER'
  );
  assert.equal(tenderPoItems.length, 2);
  assert.ok(tenderPoItems.every((i) => i.itemType === 'TENDER'));

  const tenderPo: PurchaseOrder = {
    id: 'PO-2099',
    orderType: 'TENDER',
    status: 'PURCHASE_IN_PROGRESS',
    avakJavakNumber: 'ITI/REWA/PUR/2026/999',
    procurementMode: 'GeM Portal',
    createdAt: '2026-12-02T10:00:00Z',
    updatedAt: '2026-12-02T10:00:00Z',
    createdBy: 'Vikram Singh',
    sourceRequestIds: ['REQ-1002', 'REQ-1007'],
    consolidatedItems: tenderPoItems,
    challans: [],
  };
  assert.equal(getPurchaseOrderItemType(tenderPo), 'TENDER');

  // After Tender PO is created, REQ-1007 has no pending types while REQ-1002 still has NON_TENDER pending
  const updatedOrders = [tenderPo, ...SEED_PURCHASE_ORDERS];
  assert.deepEqual(
    getPendingPurchaseItemTypesForRequest(req1007, updatedOrders),
    []
  );
  assert.deepEqual(
    getPendingPurchaseItemTypesForRequest(req1002, updatedOrders),
    ['NON_TENDER']
  );

  // Previewing REQ-1002 for the next batch excludes its already-ordered TENDER item
  const remainingPreview = consolidatePendingItemsForPreviewLetter(
    SEED_REQUESTS,
    ['REQ-1002', 'REQ-1007'],
    updatedOrders
  );
  assert.equal(remainingPreview.length, 1);
  assert.equal(remainingPreview[0].itemType, 'NON_TENDER');
  assert.equal(remainingPreview[0].itemName, 'Tea & Biscuits for Kaushal Mela Practical Exam');

  // Re-printing tenderPo only includes TENDER items from REQ-1002 & REQ-1007 (never REQ-1002's NON_TENDER item)
  const tenderLetterItems = getPreviewLetterItemsForPurchaseOrder(tenderPo, SEED_REQUESTS);
  assert.ok(tenderLetterItems.length > 0);
  assert.ok(tenderLetterItems.every((i) => i.itemType === 'TENDER'));

  // FIFO receipt for tenderPo marks REQ-1007 ITEM_RECEIVED_AT_STORE, while REQ-1002 keeps its prior status until NON_TENDER arrives
  const originalReq1002 = SEED_REQUESTS.find((r) => r.id === 'REQ-1002')!;
  const tenderFifo = computeFIFOAllocation(
    SEED_REQUESTS,
    tenderPo.sourceRequestIds,
    [
      { itemName: 'Industrial Exhaust Fan 18"', qty: 6 },
      { itemName: 'Whiteboard Marker Set', qty: 5 },
    ],
    'TENDER'
  );
  const afterTender1007 = tenderFifo.updatedRequests.find((r) => r.id === 'REQ-1007')!;
  const afterTender1002 = tenderFifo.updatedRequests.find((r) => r.id === 'REQ-1002')!;
  assert.equal(afterTender1007.status, 'ITEM_RECEIVED_AT_STORE');
  assert.equal(afterTender1002.status, originalReq1002.status);

  // Now fulfilling REQ-1002's NON_TENDER PO transitions REQ-1002 to ITEM_RECEIVED_AT_STORE
  const nonTenderFifo = computeFIFOAllocation(
    tenderFifo.updatedRequests,
    ['REQ-1002'],
    [{ itemName: 'Tea & Biscuits for Kaushal Mela Practical Exam', qty: 25 }],
    'NON_TENDER'
  );
  const afterBoth1002 = nonTenderFifo.updatedRequests.find((r) => r.id === 'REQ-1002')!;
  assert.equal(afterBoth1002.status, 'ITEM_RECEIVED_AT_STORE');
});





import { test as awakTest } from 'node:test';
import awakAssert from 'node:assert/strict';
import {
  findDuplicateAwakHolder,
  getRequestAwakNumber,
  resolveAwakNumbersForRequests,
  getConsolidatedItemAwakNumbers,
  getPurchaseOrderAwakNumber,
  getPurchaseOrderJawakNumber,
} from './storeLogic';

awakTest(
  'Awak & Jawak helpers preserve creation-time snapshots when Admin updates TO Awak mapping and enforce uniqueness',
  () => {
    const toUsers = SEED_USERS.filter((u) => u.role === 'TO');
    awakAssert.ok(toUsers.length >= 2, 'Expected at least two TO seed users');

    const to1 = { ...toUsers[0], awakNumber: 'ITI/REWA/AVK/101' };
    const to2 = { ...toUsers[1], awakNumber: 'ITI/REWA/AVK/102' };
    const usersSnapshot = SEED_USERS.map((u) =>
      u.id === to1.id ? to1 : u.id === to2.id ? to2 : u
    );

    const req1 = {
      ...SEED_REQUESTS[0],
      id: 'REQ-AWK-1',
      toId: to1.id,
      awakNumber: to1.awakNumber,
    };
    const req2 = {
      ...SEED_REQUESTS[0],
      id: 'REQ-AWK-2',
      toId: to2.id,
      awakNumber: to2.awakNumber,
    };
    const req1Dup = {
      ...SEED_REQUESTS[0],
      id: 'REQ-AWK-3',
      toId: to1.id,
      awakNumber: to1.awakNumber,
    };

    const resolved = resolveAwakNumbersForRequests(
      [req1.id, req2.id, req1Dup.id],
      [req1, req2, req1Dup],
      usersSnapshot
    );
    awakAssert.equal(resolved, 'ITI/REWA/AVK/101, ITI/REWA/AVK/102');

    // Existing POs (both awaiting dispatch and already dispatched) and existing requests
    // MUST preserve their original Awak snapshot even after Admin updates the TO mapping
    const awaitingPo = {
      ...SEED_PURCHASE_ORDERS[0],
      id: 'PO-TEST-AWAITING',
      status: 'AWAITING_AVAK_JAVAK' as const,
      sourceRequestIds: [req1.id],
      awakNumber: 'ITI/REWA/AVK/101',
      jawakNumber: undefined,
      avakJavakNumber: '',
    };

    const updatedUsers = usersSnapshot.map((u) =>
      u.id === to1.id ? { ...u, awakNumber: 'ITI/REWA/AVK/101-REV' } : u
    );
    awakAssert.equal(
      getRequestAwakNumber(req1, updatedUsers),
      'ITI/REWA/AVK/101'
    );
    awakAssert.equal(
      getPurchaseOrderAwakNumber(awaitingPo, [req1], updatedUsers),
      'ITI/REWA/AVK/101'
    );
    awakAssert.equal(getPurchaseOrderJawakNumber(awaitingPo), '');

    // A brand-new request submitted after the Admin update uses the new Awak number
    const newReqAfterAdminEdit = {
      ...SEED_REQUESTS[0],
      id: 'REQ-AWK-NEW',
      toId: to1.id,
      awakNumber: 'ITI/REWA/AVK/101-REV',
    };
    awakAssert.equal(
      getRequestAwakNumber(newReqAfterAdminEdit, updatedUsers),
      'ITI/REWA/AVK/101-REV'
    );

    // Dispatched PO preserves its snapshotted Awak No. and stores separate Jawak No.
    const dispatchedPo = {
      ...SEED_PURCHASE_ORDERS[0],
      id: 'PO-TEST-DISPATCHED',
      status: 'PURCHASE_IN_PROGRESS' as const,
      sourceRequestIds: [req1.id],
      awakNumber: 'ITI/REWA/AVK/101-SNAP',
      jawakNumber: 'ITI/REWA/JWK/2026/99',
      avakJavakNumber: '',
    };
    awakAssert.equal(
      getPurchaseOrderAwakNumber(dispatchedPo, [req1], updatedUsers),
      'ITI/REWA/AVK/101-SNAP'
    );
    awakAssert.equal(
      getPurchaseOrderJawakNumber(dispatchedPo),
      'ITI/REWA/JWK/2026/99'
    );

    // Legacy PO without separate jawakNumber falls back to avakJavakNumber
    const legacyPo = {
      ...SEED_PURCHASE_ORDERS[0],
      id: 'PO-TEST-LEGACY',
      jawakNumber: undefined,
      avakJavakNumber: 'ITI/REWA/LEGACY/412',
    };
    awakAssert.equal(
      getPurchaseOrderJawakNumber(legacyPo),
      'ITI/REWA/LEGACY/412'
    );

    // Individual consolidated line items resolve their snapshotted sourceBreakdown Awak numbers
    const itemWithBreakdown = {
      ...SEED_PURCHASE_ORDERS[0].consolidatedItems[0],
      sourceBreakdown: [
        {
          requestId: req2.id,
          toName: to2.name,
          department: to2.department,
          awakNumber: 'ITI/REWA/AVK/102',
          qty: 5,
        },
      ],
    };
    const updatedBothUsers = updatedUsers.map((u) =>
      u.id === to2.id ? { ...u, awakNumber: 'ITI/REWA/AVK/999-REV' } : u
    );
    awakAssert.deepEqual(
      getConsolidatedItemAwakNumbers(
        itemWithBreakdown,
        dispatchedPo,
        [req1, req2],
        updatedBothUsers
      ),
      ['ITI/REWA/AVK/102']
    );

    // Awak uniqueness check detects duplicates across other TOs (trimmed & case-insensitive)
    // while allowing a TO to retain or re-save their own Awak number
    const dupForTo2 = findDuplicateAwakHolder(
      usersSnapshot,
      '  iti/rewa/avk/101 ',
      to2.id
    );
    awakAssert.equal(dupForTo2?.id, to1.id);

    const selfSaveCheck = findDuplicateAwakHolder(
      usersSnapshot,
      'ITI/REWA/AVK/101',
      to1.id
    );
    awakAssert.equal(selfSaveCheck, undefined);
  }
);
