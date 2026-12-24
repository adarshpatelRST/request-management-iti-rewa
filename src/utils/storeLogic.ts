import {
  User,
  UserRole,
  ItemType,
  MaterialRequest,
  PurchaseOrder,
  ConsolidatedPOItem,
} from '../types';

/**
 * Store / Inventory Sidebar Rule:
 * MUST ONLY appear in the sidebar for STORE_MANAGER, PRINCIPAL, and ADMIN.
 * Hide completely for TO, TS, and PURCHASE.
 */
export function canAccessStoreInventory(role: UserRole): boolean {
  return role === 'STORE_MANAGER' || role === 'PRINCIPAL' || role === 'ADMIN';
}

export function getDefaultRouteForRole(role: UserRole): string {
  switch (role) {
    case 'TO':
      return '/to/dashboard';
    case 'TS':
      return '/ts/dashboard';
    case 'PRINCIPAL':
      return '/principal/dashboard';
    case 'PURCHASE':
      return '/purchase/approved';
    case 'STORE_MANAGER':
      return '/store/dashboard';
    case 'ADMIN':
      return '/admin/dashboard';
    default:
      return '/login';
  }
}

/**
 * Validates and clamps an integer-only page input string.
 * Returns null if the input does not represent a valid integer in [1, totalPages].
 */
export function parsePageInput(rawInput: string, totalPages: number): number | null {
  const trimmed = rawInput.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (Number.isNaN(parsed) || parsed < 1 || parsed > Math.max(1, totalPages)) {
    return null;
  }
  return parsed;
}

/**
 * Normalizes legacy ('TRADE' / 'NON_TRADE' / 'NON-TRADE') and current
 * ('TENDER' / 'NON_TENDER' / 'NON-TENDER') item classification strings.
 */
export function normalizeLegacyItemType(
  rawType: string | undefined | null
): ItemType | undefined {
  if (!rawType) return undefined;
  const upper = rawType.trim().toUpperCase();
  if (upper === 'TENDER' || upper === 'TRADE') {
    return 'TENDER';
  }
  if (
    upper === 'NON_TENDER' ||
    upper === 'NON-TENDER' ||
    upper === 'NON_TRADE' ||
    upper === 'NON-TRADE'
  ) {
    return 'NON_TENDER';
  }
  return undefined;
}

/**
 * Builds the consolidation key for an item:
 * - TENDER: groups strictly case-insensitively by trimmed Item Name
 *   (ignoring catalogItemId, specifications, and unit; keeping first-seen row's unit).
 * - NON_TENDER: groups case-insensitively by trimmed Item Name and Technical Specifications
 *   (ignoring unit, keeping the first-seen row's unit).
 */
function getItemConsolidationKey(item: {
  itemType: ItemType;
  catalogItemId: string | null;
  itemName: string;
  unit: string;
  specifications?: string;
}): string {
  if (item.itemType === 'TENDER') {
    return `TENDER::NAME::${item.itemName.trim().toLowerCase()}`;
  }

  return `NON_TENDER::${item.itemName.trim().toLowerCase()}::${(
    item.specifications || ''
  )
    .trim()
    .toLowerCase()}`;
}

/**
 * Consolidates multiple APPROVED_FOR_PURCHASE requests into unified line items.
 * TENDER items group strictly case-insensitively by trimmed Item Name; NON_TENDER items group
 * case-insensitively by trimmed Item Name + Technical Specifications (keeping first row's unit).
 * Optionally filters line items to a single ItemType ('TENDER' or 'NON_TENDER').
 */
export function consolidateRequestsForPO(
  requests: MaterialRequest[],
  selectedRequestIds: string[],
  itemTypeFilter?: ItemType
): ConsolidatedPOItem[] {
  const selected = requests.filter((r) => selectedRequestIds.includes(r.id));
  const map = new Map<string, ConsolidatedPOItem>();

  for (const req of selected) {
    for (const item of req.items) {
      if (itemTypeFilter && item.itemType !== itemTypeFilter) {
        continue;
      }
      const key = getItemConsolidationKey(item);

      const existing = map.get(key);
      if (existing) {
        existing.orderedQty += item.requestedQty;
        if (item.specifications && !existing.specifications) {
          existing.specifications = item.specifications;
        }
        existing.sourceBreakdown = [
          ...(existing.sourceBreakdown || []),
          {
            requestId: req.id,
            toName: req.toName,
            department: req.department,
            awakNumber: req.awakNumber?.trim() || undefined,
            purpose: req.purpose,
            qty: item.requestedQty,
            specifications: item.specifications,
          },
        ];
      } else {
        map.set(key, {
          id: `cpoi-${map.size + 1}-${Date.now()}`,
          catalogItemId: item.catalogItemId,
          itemCode: item.itemCode,
          itemName: item.itemName,
          itemType: item.itemType,
          unit: item.unit,
          orderedQty: item.requestedQty,
          receivedQty: 0,
          specifications: item.specifications,
          sourceBreakdown: [
            {
              requestId: req.id,
              toName: req.toName,
              department: req.department,
              awakNumber: req.awakNumber?.trim() || undefined,
              purpose: req.purpose,
              qty: item.requestedQty,
              specifications: item.specifications,
            },
          ],
        });
      }
    }
  }

  return Array.from(map.values());
}

/**
 * Computes FIFO allocation across source requests sorted by createdAt ascending
 * when a vendor Challan is received at Central Store.
 */
export function computeFIFOAllocation(
  requests: MaterialRequest[],
  sourceRequestIds: string[],
  itemsReceived: { itemName: string; qty: number; specifications?: string }[],
  itemTypeFilter?: ItemType
): {
  updatedRequests: MaterialRequest[];
  allocations: {
    requestId: string;
    toName: string;
    itemName: string;
    allocatedQty: number;
  }[];
  fullyFulfilledRequestIds: string[];
} {
  const clonedRequests: MaterialRequest[] = JSON.parse(JSON.stringify(requests));
  const allocations: {
    requestId: string;
    toName: string;
    itemName: string;
    allocatedQty: number;
  }[] = [];
  const fullyFulfilledRequestIds: string[] = [];

  // Sort source requests by creation date ascending (FIFO)
  const targetRequests = clonedRequests
    .filter((r) => sourceRequestIds.includes(r.id))
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  for (const incoming of itemsReceived) {
    let remainingToAllocate = incoming.qty;
    if (remainingToAllocate <= 0) continue;

    for (const req of targetRequests) {
      if (remainingToAllocate <= 0) break;

      for (const reqItem of req.items) {
        if (itemTypeFilter && reqItem.itemType !== itemTypeFilter) {
          continue;
        }
        const nameMatches =
          reqItem.itemName.trim().toLowerCase() === incoming.itemName.trim().toLowerCase();
        const specsMatch =
          reqItem.itemType !== 'NON_TENDER' ||
          incoming.specifications === undefined ||
          (reqItem.specifications || '').trim().toLowerCase() ===
            incoming.specifications.trim().toLowerCase();
        if (nameMatches && specsMatch) {
          const currentAllocated = reqItem.allocatedQty || 0;
          const needed = Math.max(0, reqItem.requestedQty - currentAllocated);
          if (needed > 0 && remainingToAllocate > 0) {
            const grant = Math.min(needed, remainingToAllocate);
            reqItem.allocatedQty = currentAllocated + grant;
            reqItem.receivedQty = (reqItem.receivedQty || 0) + grant;
            remainingToAllocate -= grant;

            allocations.push({
              requestId: req.id,
              toName: req.toName,
              itemName: reqItem.itemName,
              allocatedQty: grant,
            });
          }
        }
      }
    }
  }

  // Update statuses of target requests based on whether all requested quantities are fulfilled
  for (const req of targetRequests) {
    const allItemsFull = req.items.every(
      (i) => (i.allocatedQty || 0) >= i.requestedQty
    );

    if (allItemsFull) {
      if (req.status !== 'CLOSED' && req.status !== 'COMPLETED') {
        req.status = 'ITEM_RECEIVED_AT_STORE';
        fullyFulfilledRequestIds.push(req.id);
      }
    }
  }

  return {
    updatedRequests: clonedRequests,
    allocations,
    fullyFulfilledRequestIds,
  };
}

/**
 * Detects whether an item has pending units in active Purchase Orders or other open requisitions
 * (Used for Pending Pipeline Deviation Alerts in Part 2).
 */
export function detectPendingPipelineForCatalogItem(
  catalogItemId: string | null,
  itemName: string,
  purchaseOrders: PurchaseOrder[]
): {
  poId: string;
  pendingQty: number;
  orderedQty: number;
  receivedQty: number;
  avakJavakNumber: string;
  latestChallanNumber?: string;
}[] {
  const results: {
    poId: string;
    pendingQty: number;
    orderedQty: number;
    receivedQty: number;
    avakJavakNumber: string;
    latestChallanNumber?: string;
  }[] = [];

  for (const po of purchaseOrders) {
    if (po.status === 'COMPLETED') continue;
    for (const cItem of po.consolidatedItems) {
      const matchesCatalog =
        catalogItemId && cItem.catalogItemId === catalogItemId;
      const matchesName =
        cItem.itemName.trim().toLowerCase() === itemName.trim().toLowerCase();

      if (matchesCatalog || matchesName) {
        const pendingQty = Math.max(0, cItem.orderedQty - cItem.receivedQty);
        if (pendingQty > 0) {
          const lastChallan =
            po.challans && po.challans.length > 0
              ? po.challans[po.challans.length - 1].challanNumber
              : undefined;
          results.push({
            poId: po.id,
            pendingQty,
            orderedQty: cItem.orderedQty,
            receivedQty: cItem.receivedQty,
            avakJavakNumber: po.avakJavakNumber || 'Awaiting Avak/Javak',
            latestChallanNumber: lastChallan,
          });
        }
      }
    }
  }

  return results;
}

/**
 * Validates institutional password complexity:
 * Minimum 8 characters, at least 1 lowercase letter, at least 1 uppercase letter,
 * at least 1 digit, and at least 1 special character.
 */
export function validatePassword(pwd: string, lang: 'en' | 'hi' = 'en'): string | null {
  if (pwd.length < 8) {
    return lang === 'hi'
      ? 'पासवर्ड कम से कम 8 अक्षर लंबा होना अनिवार्य है।'
      : 'Password must be at least 8 characters long.';
  }
  if (pwd.length > 30) {
    return lang === 'hi'
      ? 'पासवर्ड 30 अक्षरों से अधिक नहीं हो सकता।'
      : 'Password cannot exceed 30 characters.';
  }
  if (!/[a-z]/.test(pwd)) {
    return lang === 'hi'
      ? 'पासवर्ड में कम से कम 1 छोटा अक्षर (lowercase) होना अनिवार्य है।'
      : 'Password must contain at least 1 lowercase letter.';
  }
  if (!/[A-Z]/.test(pwd)) {
    return lang === 'hi'
      ? 'पासवर्ड में कम से कम 1 बड़ा अक्षर (uppercase) होना अनिवार्य है।'
      : 'Password must contain at least 1 uppercase letter.';
  }
  if (!/\d/.test(pwd)) {
    return lang === 'hi'
      ? 'पासवर्ड में कम से कम 1 अंक होना अनिवार्य है।'
      : 'Password must contain at least 1 digit.';
  }
  if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?`~]/.test(pwd)) {
    return lang === 'hi'
      ? 'पासवर्ड में कम से कम 1 विशेष वर्ण (!@#$%^&*) होना अनिवार्य है।'
      : 'Password must contain at least 1 special character (e.g. !@#$%^&*).';
  }
  return null;
}

/**
 * Validates an optional specifications string.
 * Returns null if blank/whitespace-only (optional) or valid.
 * Rejects single meaningless characters, symbol-only strings, or repeated-character gibberish.
 */
export function validateOptionalSpecifications(
  raw: string,
  lang: 'en' | 'hi' = 'en'
): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  if (trimmed.length < 2 || !/[\p{L}\p{N}]/u.test(trimmed)) {
    return lang === 'hi'
      ? 'विशिष्टता कम से कम 2 सार्थक अक्षरों/अंकों की होनी चाहिए।'
      : 'Specifications must be at least 2 meaningful characters.';
  }

  const compact = trimmed.replace(/\s+/g, '');
  if (/^(.)\1+$/u.test(compact)) {
    return lang === 'hi'
      ? 'कृपया सार्थक तकनीकी विशिष्टता दर्ज करें या इसे रिक्त छोड़ें।'
      : 'Please enter meaningful specifications or leave the field blank.';
  }

  return null;
}

export interface FifteenDayCycle {
  key: string;
  startDate: Date;
  endDate: Date;
  labelEn: string;
  labelHi: string;
}

const EN_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];
const HI_MONTHS = [
  'जन', 'फर', 'मार्च', 'अप्रैल', 'मई', 'जून',
  'जुला', 'अग', 'सित', 'अक्टू', 'नव', 'दिस',
];

function formatOrdinalEn(day: number): string {
  if (day === 1 || day === 21 || day === 31) return `${day}st`;
  if (day === 2 || day === 22) return `${day}nd`;
  if (day === 3 || day === 23) return `${day}rd`;
  return `${day}th`;
}

function toYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Returns the 15-day billing/cycle window (2nd–16th, or 17th–1st of next month)
 * containing the given date.
 */
export function getFifteenDayCycleForDate(date: Date): FifteenDayCycle {
  const day = date.getDate();
  const month = date.getMonth();
  const year = date.getFullYear();

  let startDate: Date;
  let endDate: Date;

  if (day >= 2 && day <= 16) {
    startDate = new Date(year, month, 2, 0, 0, 0, 0);
    endDate = new Date(year, month, 16, 23, 59, 59, 999);
  } else if (day >= 17) {
    startDate = new Date(year, month, 17, 0, 0, 0, 0);
    endDate = new Date(year, month + 1, 1, 23, 59, 59, 999);
  } else {
    // day === 1 belongs to previous month's 17th -> current month's 1st
    startDate = new Date(year, month - 1, 17, 0, 0, 0, 0);
    endDate = new Date(year, month, 1, 23, 59, 59, 999);
  }

  const sDay = startDate.getDate();
  const sMonth = startDate.getMonth();
  const sYear = startDate.getFullYear();
  const eDay = endDate.getDate();
  const eMonth = endDate.getMonth();
  const eYear = endDate.getFullYear();

  const labelEn =
    sYear === eYear
      ? `${formatOrdinalEn(sDay)} ${EN_MONTHS[sMonth]} – ${formatOrdinalEn(eDay)} ${EN_MONTHS[eMonth]} ${eYear}`
      : `${formatOrdinalEn(sDay)} ${EN_MONTHS[sMonth]} ${sYear} – ${formatOrdinalEn(eDay)} ${EN_MONTHS[eMonth]} ${eYear}`;

  const labelHi =
    sYear === eYear
      ? `${sDay} ${HI_MONTHS[sMonth]} – ${eDay} ${HI_MONTHS[eMonth]} ${eYear}`
      : `${sDay} ${HI_MONTHS[sMonth]} ${sYear} – ${eDay} ${HI_MONTHS[eMonth]} ${eYear}`;

  return {
    key: `${toYmd(startDate)}_${toYmd(endDate)}`,
    startDate,
    endDate,
    labelEn,
    labelHi,
  };
}

/**
 * Generates deduplicated 15-day cycles sorted newest-first from request dates
 * plus the current reference date's cycle and its preceding cycle.
 */
export function generateFifteenDayCycles(
  isoDates: string[],
  referenceDate: Date = new Date()
): FifteenDayCycle[] {
  const map = new Map<string, FifteenDayCycle>();

  const addCycle = (d: Date) => {
    const cycle = getFifteenDayCycleForDate(d);
    if (!map.has(cycle.key)) {
      map.set(cycle.key, cycle);
    }
  };

  // Include current cycle and previous cycle
  addCycle(referenceDate);
  const prevCycleProbe = new Date(getFifteenDayCycleForDate(referenceDate).startDate);
  prevCycleProbe.setDate(prevCycleProbe.getDate() - 1);
  addCycle(prevCycleProbe);

  for (const iso of isoDates) {
    const parsed = new Date(iso);
    if (!Number.isNaN(parsed.getTime())) {
      addCycle(parsed);
    }
  }

  return Array.from(map.values()).sort(
    (a, b) => b.startDate.getTime() - a.startDate.getTime()
  );
}

/**
 * Checks whether an ISO date string falls within the given 15-day cycle key.
 */
export function isDateInFifteenDayCycle(isoDate: string, cycleKey: string): boolean {
  if (!cycleKey || cycleKey === 'ALL') return true;
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return false;
  return getFifteenDayCycleForDate(parsed).key === cycleKey;
}

/**
 * Checks whether an ISO date string falls within [startDateStr, endDateStr] (YYYY-MM-DD, inclusive).
 */
export function isDateInDateRange(
  isoDate: string,
  startDateStr: string,
  endDateStr: string
): boolean {
  if (!startDateStr && !endDateStr) return true;
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return false;
  const ymd = toYmd(parsed);
  if (startDateStr && ymd < startDateStr) return false;
  if (endDateStr && ymd > endDateStr) return false;
  return true;
}

export const PREDEFINED_TENDER_ITEM_RATES_BY_CODE: Record<string, number> = {
  'ELC-101': 250,
  'ELC-102': 1450,
  'ELC-103': 2200,
  'ELC-104': 3500,
  'ELC-105': 45,
  'FIT-201': 180,
  'ELN-301': 850,
  'GEN-401': 220,
  'WLD-501': 420,
  'COP-601': 350,
};

export const PREDEFINED_TENDER_ITEM_RATES_BY_NAME: Record<string, number> = {
  'led tube light 20w': 250,
  '1.5mm copper wire roll (90m)': 1450,
  'ceiling fan 48" heavy duty': 2200,
  'industrial exhaust fan 18"': 3500,
  'modular switch 6a': 45,
  'steel measuring iron tape (5m)': 180,
  'digital multimeter': 850,
  'whiteboard marker set': 220,
  'welding electrode 10 swg (packet)': 420,
  'cat-6 rj45 connectors (pack of 50)': 350,
};

/**
 * Returns the predefined rate per unit (₹) for a Tender catalog item,
 * falling back to estimatedUnitCost or 0 if not found.
 */
export function getPredefinedTenderRate(
  catalogItemId: string | null | undefined,
  itemName: string,
  estimatedUnitCost?: number
): number {
  if (catalogItemId && PREDEFINED_TENDER_ITEM_RATES_BY_CODE[catalogItemId] !== undefined) {
    return PREDEFINED_TENDER_ITEM_RATES_BY_CODE[catalogItemId];
  }
  const normalizedName = itemName.trim().toLowerCase();
  if (PREDEFINED_TENDER_ITEM_RATES_BY_NAME[normalizedName] !== undefined) {
    return PREDEFINED_TENDER_ITEM_RATES_BY_NAME[normalizedName];
  }
  if (typeof estimatedUnitCost === 'number' && estimatedUnitCost > 0) {
    return estimatedUnitCost;
  }
  return 0;
}

export interface PreviewLetterConsolidatedItem extends ConsolidatedPOItem {
  consolidationKey: string;
  ratePerUnit: number;
}

/**
 * Consolidates items for the Preview Letter Popup:
 * - TENDER: groups strictly case-insensitively by trimmed Item Name (ignores specifications & unit).
 * - NON_TENDER: groups case-insensitively by trimmed Item Name and Technical Specifications
 *   (ignoring unit, keeping the first-seen row's unit).
 */
export function consolidateItemsForPreviewLetter(
  requests: MaterialRequest[],
  selectedRequestIds: string[],
  itemTypeFilter?: ItemType,
  allowedItemTypesByRequestId?: Map<string, Set<ItemType>>
): PreviewLetterConsolidatedItem[] {
  const selected = requests.filter((r) => selectedRequestIds.includes(r.id));
  const map = new Map<string, PreviewLetterConsolidatedItem>();

  for (const req of selected) {
    const allowedForReq = allowedItemTypesByRequestId?.get(req.id);
    for (const item of req.items) {
      if (itemTypeFilter && item.itemType !== itemTypeFilter) {
        continue;
      }
      if (allowedForReq && !allowedForReq.has(item.itemType)) {
        continue;
      }
      const key = getItemConsolidationKey(item);

      const existing = map.get(key);
      if (existing) {
        existing.orderedQty += item.requestedQty;
        if (
          existing.ratePerUnit === 0 &&
          typeof item.estimatedUnitCost === 'number' &&
          item.estimatedUnitCost > 0
        ) {
          existing.ratePerUnit = item.estimatedUnitCost;
        }
        existing.sourceBreakdown = [
          ...(existing.sourceBreakdown || []),
          {
            requestId: req.id,
            toName: req.toName,
            department: req.department,
            purpose: req.purpose,
            qty: item.requestedQty,
            specifications: item.specifications?.trim() || '',
          },
        ];
      } else {
        map.set(key, {
          id: `pl-${map.size + 1}`,
          consolidationKey: key,
          catalogItemId: item.catalogItemId,
          itemCode: item.itemCode,
          itemName: item.itemName.trim(),
          itemType: item.itemType,
          unit: item.unit,
          orderedQty: item.requestedQty,
          receivedQty: 0,
          specifications: item.specifications?.trim() || '',
          ratePerUnit:
            item.itemType === 'TENDER'
              ? getPredefinedTenderRate(
                  item.catalogItemId,
                  item.itemName,
                  item.estimatedUnitCost
                )
              : 0,
          sourceBreakdown: [
            {
              requestId: req.id,
              toName: req.toName,
              department: req.department,
              purpose: req.purpose,
              qty: item.requestedQty,
              specifications: item.specifications?.trim() || '',
            },
          ],
        });
      }
    }
  }

  return Array.from(map.values());
}

/**
 * Computes line total (qty * rate) and grand total for Tender order items.
 */
export function calculateTenderTableTotals(
  items: { orderedQty: number; ratePerUnit: number }[]
): { lineTotals: number[]; grandTotal: number } {
  const lineTotals = items.map((i) => {
    const qty = Math.max(0, i.orderedQty || 0);
    const rate = Math.max(0, i.ratePerUnit || 0);
    return Math.round(qty * rate * 100) / 100;
  });
  const grandTotal =
    Math.round(lineTotals.reduce((sum, val) => sum + val, 0) * 100) / 100;
  return { lineTotals, grandTotal };
}

/**
 * Determines the ItemType ('TENDER' or 'NON_TENDER') of a PurchaseOrder.
 * Returns undefined only for legacy mixed orders containing both item types.
 */
export function getPurchaseOrderItemType(po: PurchaseOrder): ItemType | undefined {
  if (po.orderType) {
    return po.orderType;
  }
  const types = new Set(po.consolidatedItems.map((item) => item.itemType));
  if (types.size === 1) {
    return Array.from(types)[0];
  }
  return undefined;
}

/**
 * Returns the set of ItemTypes ('TENDER' / 'NON_TENDER') already covered by
 * existing PurchaseOrders for a given MaterialRequest ID.
 */
export function getCoveredItemTypesForRequest(
  requestId: string,
  purchaseOrders: PurchaseOrder[]
): Set<ItemType> {
  const covered = new Set<ItemType>();
  for (const po of purchaseOrders) {
    if (!po.sourceRequestIds.includes(requestId)) {
      continue;
    }
    if (po.orderType) {
      covered.add(po.orderType);
    } else {
      for (const cItem of po.consolidatedItems) {
        covered.add(cItem.itemType);
      }
    }
  }
  return covered;
}

const NON_PURCHASE_ELIGIBLE_STATUSES = new Set<MaterialRequest['status']>([
  'PENDING_TS_VERIFICATION',
  'REVERTED_BY_TS',
  'REJECTED_BY_TS',
  'REJECTED_BY_PRINCIPAL',
  'PENDING_PRINCIPAL_APPROVAL',
  'APPROVED_FOR_STORE',
  'ITEM_RECEIVED_AT_STORE',
  'CLOSED',
  'COMPLETED',
]);

/**
 * Returns the ItemTypes ('TENDER' / 'NON_TENDER') present in a Purchase-routed
 * requisition that have NOT yet been consolidated into a PurchaseOrder.
 */
export function getPendingPurchaseItemTypesForRequest(
  request: MaterialRequest,
  purchaseOrders: PurchaseOrder[]
): ItemType[] {
  if (NON_PURCHASE_ELIGIBLE_STATUSES.has(request.status)) {
    return [];
  }
  if (
    request.status !== 'APPROVED_FOR_PURCHASE' &&
    request.routingDestination !== 'PURCHASE'
  ) {
    return [];
  }

  const covered = getCoveredItemTypesForRequest(request.id, purchaseOrders);
  const pending: ItemType[] = [];
  if (
    request.items.some((i) => i.itemType === 'TENDER') &&
    !covered.has('TENDER')
  ) {
    pending.push('TENDER');
  }
  if (
    request.items.some((i) => i.itemType === 'NON_TENDER') &&
    !covered.has('NON_TENDER')
  ) {
    pending.push('NON_TENDER');
  }
  return pending;
}

/**
 * Consolidates only the still-unbatched items of selected requisitions for the
 * Approved Requests Preview Letter modal.
 */
export function consolidatePendingItemsForPreviewLetter(
  requests: MaterialRequest[],
  selectedRequestIds: string[],
  purchaseOrders: PurchaseOrder[]
): PreviewLetterConsolidatedItem[] {
  const allowedByReq = new Map<string, Set<ItemType>>();
  for (const req of requests) {
    if (selectedRequestIds.includes(req.id)) {
      allowedByReq.set(
        req.id,
        new Set(getPendingPurchaseItemTypesForRequest(req, purchaseOrders))
      );
    }
  }
  return consolidateItemsForPreviewLetter(
    requests,
    selectedRequestIds,
    undefined,
    allowedByReq
  );
}

/**
 * Resolves consolidated forwarding letter items (including specifications and
 * predefined Tender rates) for an existing PurchaseOrder using its source
 * MaterialRequests when present (filtered to the PO's ItemType), falling back
 * to po.consolidatedItems.
 */
export function getPreviewLetterItemsForPurchaseOrder(
  po: PurchaseOrder,
  requests: MaterialRequest[]
): PreviewLetterConsolidatedItem[] {
  const poItemType = getPurchaseOrderItemType(po);
  const fromRequests = consolidateItemsForPreviewLetter(
    requests,
    po.sourceRequestIds,
    poItemType
  );
  if (fromRequests.length > 0) {
    return fromRequests;
  }

  return po.consolidatedItems
    .filter((item) => !poItemType || item.itemType === poItemType)
    .map((item, idx) => ({
      ...item,
      id: item.id || `pl-po-${idx + 1}`,
      consolidationKey: getItemConsolidationKey(item),
      itemName: item.itemName.trim(),
      specifications: item.specifications?.trim() || '',
      ratePerUnit:
        item.itemType === 'TENDER'
          ? getPredefinedTenderRate(item.catalogItemId, item.itemName)
          : 0,
    }));
}

/**
 * Returns the Awak (Inward) number for a MaterialRequest, preferring its creation-time
 * snapshot (`req.awakNumber`) so subsequent Admin TO-Awak edits do not mutate historical requests.
 */
export function getRequestAwakNumber(
  req: MaterialRequest,
  users: User[]
): string {
  const snapshotted = req.awakNumber?.trim();
  if (snapshotted) {
    return snapshotted;
  }
  const toUser = users.find((u) => u.id === req.toId);
  return toUser?.awakNumber?.trim() || '';
}

/**
 * Resolves unique Awak (Inward) numbers for a set of requisition IDs,
 * preserving each request's snapshotted Awak number before falling back to TO mapping.
 */
export function resolveAwakNumbersForRequests(
  requestIds: string[],
  requests: MaterialRequest[],
  users: User[]
): string {
  const uniqueAwak = new Set<string>();
  for (const reqId of requestIds) {
    const req = requests.find((r) => r.id === reqId);
    if (!req) continue;
    const awak = getRequestAwakNumber(req, users);
    if (awak) {
      uniqueAwak.add(awak);
    }
  }
  return Array.from(uniqueAwak).join(', ');
}

/**
 * Returns the Awak (Inward) number for a PurchaseOrder, always preserving its recorded
 * snapshot so later Admin configuration changes do not affect previously created orders.
 */
export function getPurchaseOrderAwakNumber(
  po: PurchaseOrder,
  requests: MaterialRequest[],
  users: User[]
): string {
  const recordedAwak = po.awakNumber?.trim();
  if (recordedAwak) {
    return recordedAwak;
  }
  return resolveAwakNumbersForRequests(po.sourceRequestIds, requests, users);
}

/**
 * Returns the Jawak (Outward) dispatch number for a PurchaseOrder.
 */
export function getPurchaseOrderJawakNumber(po: PurchaseOrder): string {
  return po.jawakNumber?.trim() || po.avakJavakNumber?.trim() || '';
}

/**
 * Resolves unique Awak (Inward) numbers for an individual consolidated PO line item,
 * preferring snapshots stored on sourceBreakdown entries and source requests.
 */
export function getConsolidatedItemAwakNumbers(
  item: ConsolidatedPOItem,
  po: PurchaseOrder,
  requests: MaterialRequest[],
  users: User[]
): string[] {
  const uniqueAwak = new Set<string>();
  const breakdown = item.sourceBreakdown || [];

  for (const sb of breakdown) {
    const snap = sb.awakNumber?.trim();
    if (snap) {
      uniqueAwak.add(snap);
    } else {
      const req = requests.find((r) => r.id === sb.requestId);
      const fromReq = req ? getRequestAwakNumber(req, users) : '';
      if (fromReq) {
        uniqueAwak.add(fromReq);
      }
    }
  }

  if (uniqueAwak.size > 0) {
    return Array.from(uniqueAwak);
  }

  const itemKey = getItemConsolidationKey(item);
  const candidateReqIds = requests
    .filter(
      (r) =>
        po.sourceRequestIds.includes(r.id) &&
        r.items.some(
          (ri) =>
            getItemConsolidationKey(ri) === itemKey ||
            (ri.itemType === item.itemType &&
              ri.itemName.trim().toLowerCase() ===
                item.itemName.trim().toLowerCase())
        )
    )
    .map((r) => r.id);

  const resolved = resolveAwakNumbersForRequests(
    candidateReqIds,
    requests,
    users
  );
  if (resolved) {
    return resolved
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  const poFallback = po.awakNumber?.trim();
  return poFallback ? [poFallback] : [];
}

/**
 * Finds an existing user who already holds the given Awak (Inward) number
 * (case-insensitive, trimmed comparison), excluding an optional userId during edits.
 */
export function findDuplicateAwakHolder(
  users: User[],
  awakNumber: string,
  excludeUserId?: string
): User | undefined {
  const normalized = awakNumber.trim().toLowerCase();
  if (!normalized) return undefined;
  return users.find(
    (u) =>
      u.id !== excludeUserId &&
      (u.awakNumber || '').trim().toLowerCase() === normalized
  );
}


