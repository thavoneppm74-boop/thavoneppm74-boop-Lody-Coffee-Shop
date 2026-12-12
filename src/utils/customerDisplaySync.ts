import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { CurrencyCode, OrderItem, OrderType, PaymentMethodType } from '../types/cafe';

export type CustomerDisplayStage = 'idle' | 'ordering' | 'paying' | 'paid';

export interface CustomerDisplayState {
  branchId: string;
  stage: CustomerDisplayStage;
  orderNumber?: string;
  orderType?: OrderType;
  tableLabel?: string;
  guestCount?: number;
  memberName?: string;
  memberTier?: string;
  items: OrderItem[];
  currency: CurrencyCode;
  displayCurrency: CurrencyCode;
  subtotal: number;
  manualDiscount: number;
  memberDiscount: number;
  promoDiscount: number;
  promoName?: string;
  pointsRedeemed?: number;
  pointsDiscount: number;
  serviceAmt: number;
  taxAmt: number;
  netTotal: number;
  extraTablesDueBase?: number;
  combinedNetDueBase?: number;
  payMethod?: PaymentMethodType;
  payCurrency?: CurrencyCode;
  dueInPayCurrency?: number;
  cashTendered?: number;
  changeAmt?: number;
  payIsCredit?: boolean;
  creditDeposit?: number;
  payAccountName?: string;
  paidAmountBase?: number;
  pointsEarned?: number;
  updatedAtMs: number;
  updatedByUid?: string;
  updatedAt?: unknown;
}

const CHANNEL_NAME = 'sabaidee_customer_display';
const LS_PREFIX = 'sabaidee_cdisp_';

function stripUndefinedDeep<T>(val: T): T {
  if (Array.isArray(val)) {
    return val.map((v) => stripUndefinedDeep(v)) as unknown as T;
  }
  if (val && typeof val === 'object') {
    const proto = Object.getPrototypeOf(val);
    if (proto !== Object.prototype && proto !== null) {
      return val;
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return val;
}

function safeNonNeg(n: unknown): number {
  const num = typeof n === 'number' ? n : Number(n);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 1000) / 1000;
}

function safeStr(s: unknown, maxLen: number): string | undefined {
  if (typeof s !== 'string') return undefined;
  const trimmed = s.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

let firestoreWriteInFlight = false;
let pendingFirestoreState: (CustomerDisplayState & { updatedByUid: string }) | null = null;

async function flushFirestoreDisplayQueue(): Promise<void> {
  if (firestoreWriteInFlight) return;
  firestoreWriteInFlight = true;
  try {
    while (pendingFirestoreState) {
      const next = pendingFirestoreState;
      pendingFirestoreState = null;
      try {
        const cleanFields = stripUndefinedDeep(next);
        await setDoc(doc(db, 'customerDisplays', next.branchId), {
          ...cleanFields,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn(
          '[CustomerDisplay] Firestore sync skipped:',
          err instanceof Error ? err.message : err
        );
      }
    }
  } finally {
    firestoreWriteInFlight = false;
  }
}

export async function publishCustomerDisplayState(state: CustomerDisplayState): Promise<void> {
  if (!state.branchId) return;
  const sanitized = stripUndefinedDeep({
    ...state,
    branchId: state.branchId.slice(0, 64),
    orderNumber: safeStr(state.orderNumber, 40),
    tableLabel: safeStr(state.tableLabel, 80),
    guestCount:
      typeof state.guestCount === 'number'
        ? Math.max(0, Math.min(100, Math.round(state.guestCount)))
        : undefined,
    memberName: safeStr(state.memberName, 120),
    memberTier: safeStr(state.memberTier, 20),
    promoName: safeStr(state.promoName, 120),
    payAccountName: safeStr(state.payAccountName, 100),
    subtotal: safeNonNeg(state.subtotal),
    manualDiscount: safeNonNeg(state.manualDiscount),
    memberDiscount: safeNonNeg(state.memberDiscount),
    promoDiscount: safeNonNeg(state.promoDiscount),
    pointsRedeemed:
      state.pointsRedeemed !== undefined ? safeNonNeg(state.pointsRedeemed) : undefined,
    pointsDiscount: safeNonNeg(state.pointsDiscount),
    serviceAmt: safeNonNeg(state.serviceAmt),
    taxAmt: safeNonNeg(state.taxAmt),
    netTotal: safeNonNeg(state.netTotal),
    extraTablesDueBase:
      state.extraTablesDueBase !== undefined ? safeNonNeg(state.extraTablesDueBase) : undefined,
    combinedNetDueBase:
      state.combinedNetDueBase !== undefined ? safeNonNeg(state.combinedNetDueBase) : undefined,
    dueInPayCurrency:
      state.dueInPayCurrency !== undefined ? safeNonNeg(state.dueInPayCurrency) : undefined,
    cashTendered:
      state.cashTendered !== undefined ? safeNonNeg(state.cashTendered) : undefined,
    changeAmt: state.changeAmt !== undefined ? safeNonNeg(state.changeAmt) : undefined,
    creditDeposit:
      state.creditDeposit !== undefined ? safeNonNeg(state.creditDeposit) : undefined,
    paidAmountBase:
      state.paidAmountBase !== undefined ? safeNonNeg(state.paidAmountBase) : undefined,
    pointsEarned:
      state.pointsEarned !== undefined ? safeNonNeg(state.pointsEarned) : undefined,
    updatedAtMs: safeNonNeg(state.updatedAtMs || Date.now()),
    items: (state.items || []).slice(0, 100).map((it) => ({
      lineId: it.lineId,
      productId: it.productId,
      name: it.name,
      nameLo: it.nameLo,
      station: it.station,
      qty: safeNonNeg(it.qty),
      unitPrice: safeNonNeg(it.unitPrice),
      lineTotal: safeNonNeg(it.lineTotal),
      ...(it.modifiers && it.modifiers.length > 0 ? { modifiers: it.modifiers } : {}),
      ...(it.note ? { note: it.note } : {}),
      ...(it.voided !== undefined ? { voided: it.voided } : {}),
    })),
  });

  try {
    localStorage.setItem(`${LS_PREFIX}${state.branchId}`, JSON.stringify(sanitized));
  } catch {
    // ignore storage quota errors
  }

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(CHANNEL_NAME);
      bc.postMessage(sanitized);
      bc.close();
    }
  } catch {
    // ignore
  }

  try {
    void fetch('/api/customer-display', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sanitized),
    }).catch(() => {});
  } catch {
    // ignore
  }

  if (auth.currentUser?.uid) {
    pendingFirestoreState = {
      ...sanitized,
      updatedByUid: auth.currentUser.uid,
    };
    void flushFirestoreDisplayQueue();
  }
}

export function subscribeCustomerDisplayState(
  branchId: string,
  onState: (state: CustomerDisplayState | null) => void
): () => void {
  if (!branchId) return () => {};
  let latestMs = 0;

  const emitIfNewer = (candidate: CustomerDisplayState | null) => {
    if (!candidate || candidate.branchId !== branchId) return;
    const ms = candidate.updatedAtMs || 0;
    if (ms >= latestMs) {
      latestMs = ms;
      onState(candidate);
    }
  };

  try {
    const cached = localStorage.getItem(`${LS_PREFIX}${branchId}`);
    if (cached) {
      emitIfNewer(JSON.parse(cached) as CustomerDisplayState);
    }
  } catch {
    // ignore
  }

  let bc: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(CHANNEL_NAME);
      bc.onmessage = (ev) => {
        emitIfNewer(ev.data as CustomerDisplayState);
      };
    }
  } catch {
    // ignore
  }

  const onStorage = (ev: StorageEvent) => {
    if (ev.key === `${LS_PREFIX}${branchId}` && ev.newValue) {
      try {
        emitIfNewer(JSON.parse(ev.newValue) as CustomerDisplayState);
      } catch {
        // ignore
      }
    }
  };
  window.addEventListener('storage', onStorage);

  const unsubFirestore = onSnapshot(
    doc(db, 'customerDisplays', branchId),
    (snap) => {
      if (snap.exists()) {
        emitIfNewer(snap.data() as CustomerDisplayState);
      }
    },
    () => {
      // ignore snapshot permission/network hiccup
    }
  );

  const pollTimer = window.setInterval(() => {
    fetch(`/api/customer-display?branchId=${encodeURIComponent(branchId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && data.state) {
          emitIfNewer(data.state as CustomerDisplayState);
        }
      })
      .catch(() => {});
  }, 2500);

  return () => {
    window.removeEventListener('storage', onStorage);
    if (bc) {
      try {
        bc.close();
      } catch {
        // ignore
      }
    }
    unsubFirestore();
    window.clearInterval(pollTimer);
  };
}
