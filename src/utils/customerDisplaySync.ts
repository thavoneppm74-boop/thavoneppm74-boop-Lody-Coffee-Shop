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

export async function publishCustomerDisplayState(state: CustomerDisplayState): Promise<void> {
  if (!state.branchId) return;
  const sanitized = stripUndefinedDeep({
    ...state,
    items: (state.items || []).map((it) => ({
      lineId: it.lineId,
      productId: it.productId,
      name: it.name,
      nameLo: it.nameLo,
      station: it.station,
      qty: it.qty,
      unitPrice: it.unitPrice,
      lineTotal: it.lineTotal,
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
    try {
      const payload = stripUndefinedDeep({
        ...sanitized,
        updatedByUid: auth.currentUser.uid,
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'customerDisplays', state.branchId), payload);
    } catch {
      // ignore if offline or unauthenticated
    }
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
