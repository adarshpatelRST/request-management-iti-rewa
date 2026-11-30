import {
  UserRole,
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
 * Consolidates multiple APPROVED_FOR_PURCHASE requests into unified line items
 * grouped by (catalogItemId || itemName + itemType + unit).
 */
export function consolidateRequestsForPO(
  requests: MaterialRequest[],
  selectedRequestIds: string[]
): ConsolidatedPOItem[] {
  const selected = requests.filter((r) => selectedRequestIds.includes(r.id));
  const map = new Map<string, ConsolidatedPOItem>();

  for (const req of selected) {
    for (const item of req.items) {
      const key = item.catalogItemId
        ? `CAT:${item.catalogItemId}`
        : `NON:${item.itemName.trim().toLowerCase()}:${item.unit.toLowerCase()}`;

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
  itemsReceived: { itemName: string; qty: number }[]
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
        if (
          reqItem.itemName.trim().toLowerCase() === incoming.itemName.trim().toLowerCase()
        ) {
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

  // Update statuses of target requests based on their item allocations
  for (const req of targetRequests) {
    const allItemsFull = req.items.every(
      (i) => (i.allocatedQty || 0) >= i.requestedQty
    );
    const anyItemAllocated = req.items.some((i) => (i.allocatedQty || 0) > 0);

    if (allItemsFull) {
      if (req.status !== 'CLOSED' && req.status !== 'COMPLETED') {
        req.status = 'ITEM_RECEIVED_AT_STORE';
        fullyFulfilledRequestIds.push(req.id);
      }
    } else if (anyItemAllocated) {
      req.status = 'PARTIALLY_FULFILLED';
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

export const PREDEFINED_TRADE_ITEM_RATES_BY_CODE: Record<string, number> = {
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

export const PREDEFINED_TRADE_ITEM_RATES_BY_NAME: Record<string, number> = {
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
 * Returns the predefined rate per unit (₹) for a Trade catalog item,
 * falling back to estimatedUnitCost or 0 if not found.
 */
export function getPredefinedTradeRate(
  catalogItemId: string | null | undefined,
  itemName: string,
  estimatedUnitCost?: number
): number {
  if (catalogItemId && PREDEFINED_TRADE_ITEM_RATES_BY_CODE[catalogItemId] !== undefined) {
    return PREDEFINED_TRADE_ITEM_RATES_BY_CODE[catalogItemId];
  }
  const normalizedName = itemName.trim().toLowerCase();
  if (PREDEFINED_TRADE_ITEM_RATES_BY_NAME[normalizedName] !== undefined) {
    return PREDEFINED_TRADE_ITEM_RATES_BY_NAME[normalizedName];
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
 * Consolidates items for the Preview Letter Popup by matching:
 * itemType + trimmed lowercase Item Name + trimmed lowercase Technical Specifications.
 */
export function consolidateItemsForPreviewLetter(
  requests: MaterialRequest[],
  selectedRequestIds: string[]
): PreviewLetterConsolidatedItem[] {
  const selected = requests.filter((r) => selectedRequestIds.includes(r.id));
  const map = new Map<string, PreviewLetterConsolidatedItem>();

  for (const req of selected) {
    for (const item of req.items) {
      const normalizedName = item.itemName.trim().toLowerCase();
      const normalizedSpecs = (item.specifications || '').trim().toLowerCase();
      const key = `${item.itemType}::${normalizedName}::${normalizedSpecs}`;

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
            item.itemType === 'TRADE'
              ? getPredefinedTradeRate(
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
 * Computes line total (qty * rate) and grand total for Trade order items.
 */
export function calculateTradeTableTotals(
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


