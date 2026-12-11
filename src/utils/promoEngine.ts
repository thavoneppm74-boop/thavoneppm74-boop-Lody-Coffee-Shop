import { OrderItem, Product, Promotion } from '../types/cafe';

export interface PromoEvalResult {
  promo: Promotion;
  eligible: boolean;
  discountAmount: number;
  reasonLo?: string;
  reasonEn?: string;
}

function getLocalDateAndTime(): { dateStr: string; timeStr: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return { dateStr: `${y}-${m}-${d}`, timeStr: `${hh}:${mm}` };
}

export function isPromotionActiveNow(
  promo: Promotion,
  branchId: string,
  channel: 'pos' | 'online'
): boolean {
  if (!promo.isActive) return false;
  if (promo.branchId && promo.branchId !== 'all' && branchId && promo.branchId !== branchId) {
    return false;
  }
  if (channel === 'pos' && !promo.applyPos) return false;
  if (channel === 'online' && !promo.applyOnline) return false;

  const { dateStr, timeStr } = getLocalDateAndTime();
  if (promo.startDate && dateStr < promo.startDate) return false;
  if (promo.endDate && dateStr > promo.endDate) return false;

  if (promo.startTime && promo.endTime) {
    if (promo.startTime <= promo.endTime) {
      if (timeStr < promo.startTime || timeStr > promo.endTime) return false;
    } else {
      // overnight window
      if (timeStr < promo.startTime && timeStr > promo.endTime) return false;
    }
  } else if (promo.startTime && timeStr < promo.startTime) {
    return false;
  } else if (promo.endTime && timeStr > promo.endTime) {
    return false;
  }

  return true;
}

function getEligibleCartLines(
  promo: Promotion,
  cart: OrderItem[],
  products: Product[]
): OrderItem[] {
  const hasProdFilter = Array.isArray(promo.targetProductIds) && promo.targetProductIds.length > 0;
  const hasCatFilter = Array.isArray(promo.targetCategoryIds) && promo.targetCategoryIds.length > 0;

  return cart.filter((line) => {
    if (line.voided || line.qty <= 0) return false;
    if (!hasProdFilter && !hasCatFilter) return true;
    const matchProd = hasProdFilter && promo.targetProductIds!.includes(line.productId);
    let matchCat = false;
    if (hasCatFilter) {
      const prod = products.find((p) => p.id === line.productId);
      if (prod && promo.targetCategoryIds!.includes(prod.categoryId)) {
        matchCat = true;
      }
    }
    return matchProd || matchCat;
  });
}

export function evaluatePromotion(
  promo: Promotion,
  cart: OrderItem[],
  products: Product[],
  subtotal: number,
  branchId: string,
  channel: 'pos' | 'online'
): PromoEvalResult {
  if (!isPromotionActiveNow(promo, branchId, channel)) {
    return {
      promo,
      eligible: false,
      discountAmount: 0,
      reasonLo: 'ໂປຣໂມຊັ່ນບໍ່ເປີດໃຊ້ງານໃນເວລານີ້',
      reasonEn: 'Promotion is not currently active',
    };
  }

  const activeCart = cart.filter((l) => !l.voided && l.qty > 0);
  if (activeCart.length === 0 || subtotal <= 0) {
    return {
      promo,
      eligible: false,
      discountAmount: 0,
      reasonLo: 'ຍັງບໍ່ມີລາຍການສິນຄ້າ',
      reasonEn: 'Cart is empty',
    };
  }

  if (promo.minOrderAmount && subtotal < promo.minOrderAmount) {
    return {
      promo,
      eligible: false,
      discountAmount: 0,
      reasonLo: `ຍອດຂັ້ນຕ່ຳ ${promo.minOrderAmount.toLocaleString('en-US')} ₭`,
      reasonEn: `Minimum order ${promo.minOrderAmount.toLocaleString('en-US')}`,
    };
  }

  const matchingLines = getEligibleCartLines(promo, activeCart, products);
  if (matchingLines.length === 0) {
    return {
      promo,
      eligible: false,
      discountAmount: 0,
      reasonLo: 'ບໍ່ມີສິນຄ້າທີ່ເຂົ້າຮ່ວມໂປຣໂມຊັ່ນ',
      reasonEn: 'No eligible items in cart',
    };
  }

  const matchingSubtotal = matchingLines.reduce((s, l) => s + l.lineTotal, 0);
  let discount = 0;

  if (promo.type === 'percent_off') {
    const pct = Math.max(0, Math.min(100, promo.value || 0));
    discount = Math.round((matchingSubtotal * pct) / 100);
    if (promo.maxDiscountAmount && promo.maxDiscountAmount > 0) {
      discount = Math.min(discount, promo.maxDiscountAmount);
    }
  } else if (promo.type === 'fixed_off') {
    discount = Math.min(matchingSubtotal, Math.max(0, promo.value || 0));
  } else if (promo.type === 'buy_x_get_y') {
    const buyQty = Math.max(1, Math.floor(promo.buyQty || 1));
    const getQty = Math.max(1, Math.floor(promo.getQty || 1));
    const groupSize = buyQty + getQty;
    const unitPrices: number[] = [];
    for (const line of matchingLines) {
      const unitP = line.qty > 0 ? line.lineTotal / line.qty : line.unitPrice;
      for (let i = 0; i < line.qty; i++) {
        unitPrices.push(unitP);
      }
    }
    if (unitPrices.length < groupSize) {
      return {
        promo,
        eligible: false,
        discountAmount: 0,
        reasonLo: `ຕ້ອງສັ່ງຢ່າງໜ້ອຍ ${groupSize} ລາຍການ (ຊື້ ${buyQty} ແຖມ ${getQty})`,
        reasonEn: `Requires at least ${groupSize} eligible items (Buy ${buyQty} Get ${getQty})`,
      };
    }
    unitPrices.sort((a, b) => a - b);
    const freeCount = Math.floor(unitPrices.length / groupSize) * getQty;
    discount = Math.round(unitPrices.slice(0, freeCount).reduce((s, p) => s + p, 0));
  } else if (promo.type === 'combo') {
    const targetIds = promo.targetProductIds || [];
    const targetPrice = promo.comboPrice ?? promo.value ?? 0;
    if (targetIds.length > 0) {
      const hasAll = targetIds.every((pid) =>
        activeCart.some((l) => l.productId === pid && l.qty > 0)
      );
      if (!hasAll) {
        return {
          promo,
          eligible: false,
          discountAmount: 0,
          reasonLo: 'ຍັງບໍ່ຄົບຊຸດ Combo',
          reasonEn: 'Missing items for combo bundle',
        };
      }
      const comboRegularSum = targetIds.reduce((sum, pid) => {
        const line = activeCart.find((l) => l.productId === pid);
        return sum + (line ? line.unitPrice : 0);
      }, 0);
      discount = Math.max(0, Math.round(comboRegularSum - targetPrice));
    } else if (targetPrice > 0 && matchingSubtotal > targetPrice) {
      discount = Math.round(matchingSubtotal - targetPrice);
    }
  }

  discount = Math.max(0, Math.min(subtotal, Math.round(discount)));
  return {
    promo,
    eligible: discount > 0,
    discountAmount: discount,
  };
}

export function findBestAutoPromotion(
  promotions: Promotion[],
  cart: OrderItem[],
  products: Product[],
  subtotal: number,
  branchId: string,
  channel: 'pos' | 'online'
): PromoEvalResult | null {
  let best: PromoEvalResult | null = null;
  for (const promo of promotions) {
    if (promo.code && promo.code.trim()) continue;
    const res = evaluatePromotion(promo, cart, products, subtotal, branchId, channel);
    if (res.eligible && res.discountAmount > 0) {
      if (!best || res.discountAmount > best.discountAmount) {
        best = res;
      }
    }
  }
  return best;
}
