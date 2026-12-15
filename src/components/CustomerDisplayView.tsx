import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Banknote,
  Building2,
  CheckCircle2,
  Coffee,
  Maximize2,
  Minimize2,
  QrCode,
  Receipt,
  Sparkles,
  Tag,
  UserCheck,
  UtensilsCrossed,
} from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import { CurrencyCode } from '../types/cafe';
import { tr } from '../constants/i18n';
import {
  convertFromBase,
  DEFAULT_EXCHANGE_RATES,
  formatMoney,
} from '../utils/cafeMath';
import { isPromotionActiveNow } from '../utils/promoEngine';
import {
  CustomerDisplayState,
  subscribeCustomerDisplayState,
} from '../utils/customerDisplaySync';
import {
  resolveShareOrigin,
  useLocalLanInfo,
  useVerifiedPublicOrigin,
} from '../utils/shareLinks';

const CURRENCY_LIST: CurrencyCode[] = ['LAK', 'THB', 'USD'];

interface Props {
  initialBranchId?: string | null;
  onOpenStaffPortal?: () => void;
}

export const CustomerDisplayView: React.FC<Props> = ({ initialBranchId, onOpenStaffPortal }) => {
  const {
    language,
    setLanguage,
    settings,
    branches,
    activeBranchId,
    setActiveBranchId,
    promotions,
  } = useCafe();

  const activeBranches = useMemo(
    () => branches.filter((b) => b.isActive !== false),
    [branches]
  );

  const [selectedBranchId, setSelectedBranchId] = useState<string>(() => {
    if (initialBranchId) return initialBranchId;
    return activeBranchId || activeBranches[0]?.id || 'main';
  });

  useEffect(() => {
    if (initialBranchId && activeBranches.some((b) => b.id === initialBranchId)) {
      setSelectedBranchId(initialBranchId);
    } else if (!activeBranches.some((b) => b.id === selectedBranchId) && activeBranches[0]) {
      setSelectedBranchId(activeBranches[0].id);
    }
  }, [initialBranchId, activeBranches, selectedBranchId]);

  const [currencyOverride, setCurrencyOverride] = useState<CurrencyCode | null>(null);
  const [displayState, setDisplayState] = useState<CustomerDisplayState | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [menuQrDataUrl, setMenuQrDataUrl] = useState<string>('');
  const [reconnectTick, setReconnectTick] = useState<number>(0);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    const bump = () => {
      setNowMs(Date.now());
      setReconnectTick((t) => t + 1);
    };
    const onVis = () => {
      if (document.visibilityState === 'visible') bump();
    };
    window.addEventListener('online', bump);
    window.addEventListener('focus', bump);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('online', bump);
      window.removeEventListener('focus', bump);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  useEffect(() => {
    return subscribeCustomerDisplayState(selectedBranchId, (next) => {
      setDisplayState(next);
    });
  }, [selectedBranchId, reconnectTick]);

  // Clear stale 'paid' thank-you banner after 25s (if POS didn't already clear) and expire stale ordering/paying bills older than 2h
  const effectiveState = useMemo<CustomerDisplayState | null>(() => {
    if (!displayState) return null;
    const ageMs = nowMs - (displayState.updatedAtMs || 0);
    if (displayState.stage === 'paid' && ageMs > 25_000) {
      return null;
    }
    if ((displayState.stage === 'ordering' || displayState.stage === 'paying') && ageMs > 2 * 60 * 60 * 1000) {
      return null;
    }
    if (displayState.stage === 'idle' || (displayState.stage === 'ordering' && displayState.items.length === 0)) {
      return null;
    }
    return displayState;
  }, [displayState, nowMs]);

  const { lanUrls } = useLocalLanInfo(true);
  const { verifiedPublicOrigin } = useVerifiedPublicOrigin(settings, true);

  const menuUrl = useMemo(() => {
    try {
      const origin = resolveShareOrigin({
        mode: 'auto',
        settings,
        lanUrls,
        verifiedPublicOrigin,
      });
      return `${origin}/?order=1${selectedBranchId ? `&branch=${encodeURIComponent(selectedBranchId)}` : ''}`;
    } catch {
      return '/?order=1';
    }
  }, [selectedBranchId, settings, lanUrls, verifiedPublicOrigin]);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(menuUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#14532D', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setMenuQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setMenuQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [menuUrl]);

  const currentBranch = useMemo(
    () => activeBranches.find((b) => b.id === selectedBranchId) || activeBranches[0] || null,
    [activeBranches, selectedBranchId]
  );

  const baseCurrency = settings?.baseCurrency || 'LAK';
  const rates = settings?.exchangeRates || DEFAULT_EXCHANGE_RATES;
  const viewCurrency: CurrencyCode =
    currencyOverride || effectiveState?.displayCurrency || baseCurrency;

  const fmt = (baseAmount: number, curr: CurrencyCode = viewCurrency) =>
    formatMoney(convertFromBase(baseAmount, curr, rates, baseCurrency), curr);

  const activePromos = useMemo(
    () =>
      promotions
        .filter((p) => p.isActive && isPromotionActiveNow(p, selectedBranchId, 'pos'))
        .slice(0, 4),
    [promotions, selectedBranchId]
  );

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Ignore if browser blocks programmatic fullscreen
    }
  };

  const shopName =
    (language === 'lo' ? settings?.businessNameLo : settings?.businessName) ||
    'Lody Coffee Shop';
  const tagline =
    (language === 'lo' ? settings?.taglineLo : settings?.tagline) ||
    tr(language, 'ກາເຟສົດ & ອາຫານແຊບທຸກມື້', 'Specialty Coffee & Kitchen');

  const clockStr = new Date(nowMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const preTaxDiscount = effectiveState
    ? (effectiveState.memberDiscount || 0) +
      (effectiveState.promoDiscount || 0) +
      (effectiveState.pointsDiscount || 0)
    : 0;
  const extraDiscountAmt = effectiveState ? Math.max(0, effectiveState.manualDiscount || 0) : 0;
  const totalBeforeExtraDiscount = effectiveState
    ? (effectiveState.netTotal || 0) + extraDiscountAmt
    : 0;

  const secondaryCurrencies = CURRENCY_LIST.filter((c) => c !== viewCurrency);

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1A241E] flex flex-col">
      {/* Slim Top Display Header */}
      <header className="bg-white border-b border-[#E5DFD3] px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#14532D] text-white flex items-center justify-center shrink-0">
            <Coffee className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-display font-bold text-base sm:text-lg text-[#14532D] truncate">
                {shopName}
              </h1>
              <span className="px-2 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-[#14532D]">
                {tr(language, 'ຈໍສະແດງຜົນລູກຄ້າ', 'Customer Display')}
              </span>
            </div>
            <p className="text-xs text-[#5C665E] truncate">{tagline}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {activeBranches.length > 1 && (
            <div className="inline-flex items-center gap-1.5 bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl px-2.5 py-1.5">
              <Building2 className="w-3.5 h-3.5 text-[#14532D]" />
              <select
                value={selectedBranchId}
                onChange={(e) => {
                  setSelectedBranchId(e.target.value);
                  setActiveBranchId(e.target.value);
                }}
                aria-label={tr(language, 'ເລືອກສາຂາ', 'Select Branch')}
                className="bg-transparent text-xs font-bold text-[#1A241E] focus:outline-none cursor-pointer"
              >
                {activeBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {language === 'lo' ? b.nameLo : b.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="inline-flex rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] p-0.5">
            {CURRENCY_LIST.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCurrencyOverride(c)}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono-num font-bold cursor-pointer ${
                  viewCurrency === c
                    ? 'bg-[#14532D] text-white'
                    : 'text-[#4B554E] hover:bg-[#EFE9DD]'
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setLanguage(language === 'lo' ? 'en' : 'lo')}
            className="px-2.5 py-1.5 rounded-xl border border-[#E5DFD3] bg-white text-xs font-bold text-[#1A241E] hover:bg-[#FAF7F2] cursor-pointer"
          >
            {language === 'lo' ? 'EN' : 'ລາວ'}
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            title={tr(language, 'ຂະຫຍາຍເຕັມຈໍ', 'Toggle Fullscreen')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E5DFD3] bg-white text-xs font-bold text-[#14532D] hover:bg-[#FAF7F2] cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">
              {isFullscreen ? tr(language, 'ຫຍໍ້ຈໍ', 'Exit') : tr(language, 'ເຕັມຈໍ', 'Fullscreen')}
            </span>
          </button>

          <span className="font-mono-num text-sm font-bold text-[#14532D] px-2.5 py-1 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3]">
            {clockStr}
          </span>

          {onOpenStaffPortal && (
            <button
              type="button"
              onClick={onOpenStaffPortal}
              className="text-[11px] font-semibold text-[#5C665E] hover:text-[#14532D] px-2 py-1 cursor-pointer"
            >
              {tr(language, 'ລະບົບພະນັກງານ', 'POS')}
            </button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="p-2.5 sm:p-6 max-w-7xl w-full mx-auto">
        {effectiveState?.stage === 'paid' ? (
          /* PAID THANK-YOU VIEW */
          <div className="py-6 sm:py-16 flex items-center justify-center">
            <div className="w-full max-w-2xl bg-white border-2 border-[#14532D] rounded-3xl p-5 sm:p-10 text-center space-y-5 sm:space-y-6 shadow-sm">
              <div className="w-20 h-20 rounded-full bg-emerald-100 text-[#14532D] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-11 h-11" />
              </div>
              <div className="space-y-2">
                <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-[#14532D]">
                  {tr(language, 'ຊຳລະເງິນສຳເລັດແລ້ວ!', 'Payment Received!')}
                </h2>
                <p className="text-base sm:text-lg text-[#4B554E] font-medium">
                  {tr(
                    language,
                    'ຂອບໃຈທີ່ໃຊ້ບໍລິການ · ຫວັງວ່າຈະໄດ້ຕ້ອນຮັບອີກ',
                    'Thank you for visiting us — enjoy your order!'
                  )}
                </p>
              </div>

              <div className="cdisp-paid-2 grid grid-cols-2 gap-3 sm:gap-4 bg-[#FAF7F2] border border-[#E5DFD3] rounded-2xl p-4 sm:p-5">
                <div>
                  <div className="text-xs font-semibold text-[#5C665E]">
                    {tr(language, 'ຍອດທີ່ຊຳລະ', 'Amount Paid')}
                  </div>
                  <div className="font-mono-num text-xl sm:text-3xl font-extrabold text-[#14532D] mt-1 break-words">
                    {fmt(effectiveState.paidAmountBase ?? effectiveState.netTotal)}
                  </div>
                </div>

                {typeof effectiveState.changeAmt === 'number' && effectiveState.changeAmt > 0 ? (
                  <div>
                    <div className="text-xs font-semibold text-[#5C665E]">
                      {tr(language, 'ເງິນທອນ', 'Change Due')}
                    </div>
                    <div className="font-mono-num text-2xl sm:text-3xl font-extrabold text-[#B45309] mt-1">
                      {formatMoney(
                        effectiveState.changeAmt,
                        effectiveState.payCurrency || viewCurrency
                      )}
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="text-xs font-semibold text-[#5C665E]">
                      {tr(language, 'ເລກທີບິນ', 'Receipt No.')}
                    </div>
                    <div className="font-mono-num text-xl font-bold text-[#1A241E] mt-1">
                      {effectiveState.orderNumber || '—'}
                    </div>
                  </div>
                )}
              </div>

              {(effectiveState.pointsEarned || 0) > 0 && (
                <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-50 border border-amber-200 text-sm font-bold text-[#B45309]">
                  <Sparkles className="w-4 h-4" />
                  {effectiveState.memberName ? `${effectiveState.memberName} · ` : ''}
                  +{effectiveState.pointsEarned} {tr(language, 'ຄະແນນສະສົມ', 'Loyalty Points Earned')}
                </div>
              )}
            </div>
          </div>
        ) : effectiveState ? (
          /* ACTIVE CHECKOUT / LIVE BILL VIEW — side-by-side & content-hugging (grows naturally with items) */
          <div className="cdisp-split-12 grid grid-cols-12 gap-2.5 sm:gap-5 items-start">
            {/* Left: Itemized Order List */}
            <section className="cdisp-col-7 col-span-7 bg-white border border-[#E5DFD3] rounded-2xl sm:rounded-3xl flex flex-col overflow-hidden min-w-0">
              <div className="px-3 sm:px-6 py-3 sm:py-4 bg-[#FAF7F2] border-b border-[#E5DFD3] flex flex-wrap items-center justify-between gap-2 sm:gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Receipt className="w-4 h-4 sm:w-5 sm:h-5 text-[#14532D] shrink-0" />
                  <div className="min-w-0">
                    <h2 className="font-display text-sm sm:text-lg font-bold text-[#1A241E] truncate">
                      {effectiveState.tableLabel ||
                        (effectiveState.orderType === 'takeaway'
                          ? tr(language, 'ຊື້ກັບບ້ານ', 'Takeaway Order')
                          : effectiveState.orderType === 'delivery'
                          ? tr(language, 'ຈັດສົ່ງ', 'Delivery Order')
                          : tr(language, 'ລາຍການບິນຂອງທ່ານ', 'Your Current Order'))}
                    </h2>
                    <div className="text-[11px] sm:text-xs text-[#5C665E] font-mono-num truncate">
                      {effectiveState.orderNumber ? `${effectiveState.orderNumber} · ` : ''}
                      {effectiveState.items.reduce((s, i) => s + i.qty, 0)}{' '}
                      {tr(language, 'ລາຍການ', 'items')}
                      {effectiveState.guestCount && effectiveState.orderType === 'dine_in'
                        ? ` · ${effectiveState.guestCount} ${tr(language, 'ທ່ານ', 'guests')}`
                        : ''}
                    </div>
                  </div>
                </div>

                {effectiveState.memberName && (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] sm:text-xs font-bold text-[#14532D] shrink-0">
                    <UserCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    <span className="truncate max-w-[120px] sm:max-w-none">{effectiveState.memberName}</span>
                    {effectiveState.memberTier && (
                      <span className="uppercase text-[10px] px-1.5 py-0.5 rounded bg-white border border-emerald-200">
                        {effectiveState.memberTier}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="divide-y divide-[#F0EAE0] px-3 sm:px-6 py-1.5 sm:py-2">
                {effectiveState.items.map((item) => {
                  const modSummary =
                    item.modifiers && item.modifiers.length > 0
                      ? item.modifiers.map((m) => m.optionName).join(' · ')
                      : '';
                  return (
                    <div
                      key={item.lineId}
                      className="py-2.5 sm:py-3.5 flex items-start justify-between gap-2 sm:gap-4"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs sm:text-base lg:text-lg font-bold text-[#1A241E] leading-snug">
                          <span className="font-mono-num text-[#B45309] mr-1.5 sm:mr-2">{item.qty}×</span>
                          {language === 'lo' ? item.nameLo : item.name}
                        </div>
                        {modSummary && (
                          <div className="text-[11px] sm:text-sm font-medium text-[#14532D] mt-0.5">
                            {modSummary}
                          </div>
                        )}
                        {item.note && !(item.note === modSummary) && (
                          <div className="text-[11px] sm:text-xs text-[#5C665E] mt-0.5">{item.note}</div>
                        )}
                      </div>
                      <div className="font-mono-num text-xs sm:text-base lg:text-lg font-bold text-[#1A241E] shrink-0">
                        {fmt(item.lineTotal)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Right: Totals & Live Payment Instructions */}
            <aside className="cdisp-col-5 col-span-5 flex flex-col gap-3 sm:gap-4 min-w-0">
              <div className="bg-white border border-[#E5DFD3] rounded-2xl sm:rounded-3xl p-3 sm:p-6 space-y-3 sm:space-y-4">
                <div className="space-y-1.5 sm:space-y-2.5 text-xs sm:text-sm lg:text-base">
                  <div className="flex items-center justify-between gap-2 text-[#5C665E]">
                    <span className="truncate">{tr(language, 'ລວມເງິນສິນຄ້າ', 'Subtotal')}</span>
                    <span className="font-mono-num font-bold text-[#1A241E] shrink-0">
                      {fmt(effectiveState.subtotal)}
                    </span>
                  </div>

                  {preTaxDiscount > 0 && (
                    <div className="flex items-center justify-between gap-2 text-emerald-700 font-semibold">
                      <span className="inline-flex items-center gap-1 min-w-0 truncate">
                        <Tag className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                        <span className="truncate">
                          {tr(language, 'ສ່ວນຫຼຸດ', 'Discounts')}
                          {effectiveState.promoName ? ` (${effectiveState.promoName})` : ''}
                        </span>
                      </span>
                      <span className="font-mono-num shrink-0">-{fmt(preTaxDiscount)}</span>
                    </div>
                  )}

                  {effectiveState.serviceAmt > 0 && (
                    <div className="flex items-center justify-between gap-2 text-[#5C665E]">
                      <span className="truncate">{tr(language, 'ຄ່າບໍລິການ', 'Service Charge')}</span>
                      <span className="font-mono-num font-semibold shrink-0">
                        {fmt(effectiveState.serviceAmt)}
                      </span>
                    </div>
                  )}

                  {effectiveState.taxAmt > 0 && (
                    <div className="flex items-center justify-between gap-2 text-[#5C665E]">
                      <span className="truncate">{tr(language, 'ອາກອນມູນຄ່າເພີ່ມ (VAT)', 'VAT / Tax')}</span>
                      <span className="font-mono-num font-semibold shrink-0">
                        {fmt(effectiveState.taxAmt)}
                      </span>
                    </div>
                  )}

                  {extraDiscountAmt > 0 && (
                    <>
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#F0EAE0] text-[#1A241E] font-bold">
                        <span className="truncate">{tr(language, 'ຍອດຕ້ອງຊຳລະ', 'Total Due')}</span>
                        <span className="font-mono-num shrink-0">
                          {fmt(totalBeforeExtraDiscount)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[#B45309] font-semibold">
                        <span className="inline-flex items-center gap-1 min-w-0 truncate">
                          <Tag className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                          <span className="truncate">{tr(language, 'ສ່ວນຫຼຸດເພີ່ມ', 'Extra Discount')}</span>
                        </span>
                        <span className="font-mono-num shrink-0">-{fmt(extraDiscountAmt)}</span>
                      </div>
                    </>
                  )}

                  {(effectiveState.extraTablesDueBase || 0) > 0 && (
                    <div className="flex items-center justify-between gap-2 text-[#B45309] font-semibold">
                      <span className="truncate">{tr(language, 'ບວກຍອດໂຕະອື່ນ', 'Combined Tables')}</span>
                      <span className="font-mono-num shrink-0">
                        +{fmt(effectiveState.extraTablesDueBase || 0)}
                      </span>
                    </div>
                  )}
                </div>

                {/* Big Total Box */}
                <div className="bg-[#14532D] text-white rounded-xl sm:rounded-2xl p-3.5 sm:p-5 space-y-1.5 sm:space-y-2">
                  <div className="text-[11px] sm:text-sm font-semibold text-emerald-100">
                    {extraDiscountAmt > 0
                      ? tr(language, 'ຍອດຈ່າຍຈິງ', 'Actual Payable')
                      : tr(language, 'ຍອດຕ້ອງຊຳລະທັງໝົດ', 'Total Due')}
                  </div>
                  <div className="font-mono-num text-2xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight break-words">
                    {fmt(effectiveState.combinedNetDueBase ?? effectiveState.netTotal)}
                  </div>
                  <div className="flex flex-wrap gap-3 pt-1 text-xs sm:text-sm font-mono-num text-emerald-100/90">
                    {secondaryCurrencies.map((c) => (
                      <span key={c}>
                        ≈ {fmt(effectiveState.combinedNetDueBase ?? effectiveState.netTotal, c)}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Active Payment Method Card (when cashier opens checkout) */}
              {effectiveState.stage === 'paying' && (
                <div className="bg-amber-50 border-2 border-[#B45309] rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-3 flex flex-col justify-center">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-base font-extrabold text-[#92400E]">
                      {effectiveState.payMethod === 'cash' ? (
                        <Banknote className="w-5 h-5" />
                      ) : (
                        <QrCode className="w-5 h-5" />
                      )}
                      {effectiveState.payIsCredit
                        ? tr(language, 'ບິນຕິດໜີ້ / ລົງບັນຊີ', 'Credit Bill')
                        : effectiveState.payMethod === 'cash'
                        ? tr(language, 'ຊຳລະດ້ວຍເງິນສົດ', 'Cash Payment')
                        : effectiveState.payMethod === 'qr'
                        ? tr(language, 'ສະແກນ QR ຊຳລະເງິນ', 'QR Code Payment')
                        : tr(language, 'ໂອນເງິນຜ່ານທະນາຄານ', 'Bank Transfer')}
                    </span>
                    {effectiveState.payAccountName && (
                      <span className="px-2.5 py-1 rounded-lg bg-white border border-amber-200 text-xs font-bold text-[#92400E]">
                        {effectiveState.payAccountName}
                      </span>
                    )}
                  </div>

                  {effectiveState.payCurrency && (
                    <div className="bg-white border border-amber-200 rounded-2xl p-4 space-y-2">
                      <div className="flex items-center justify-between text-sm text-[#5C665E]">
                        <span>{tr(language, 'ຍອດຊຳລະ', 'Pay Amount')} ({effectiveState.payCurrency})</span>
                        <span className="font-mono-num text-xl font-extrabold text-[#14532D]">
                          {formatMoney(
                            effectiveState.dueInPayCurrency ?? 0,
                            effectiveState.payCurrency
                          )}
                        </span>
                      </div>

                      {effectiveState.payMethod === 'cash' &&
                        typeof effectiveState.cashTendered === 'number' && (
                          <>
                            <div className="flex items-center justify-between text-sm text-[#5C665E]">
                              <span>{tr(language, 'ຮັບເງິນສົດມາ', 'Cash Tendered')}</span>
                              <span className="font-mono-num text-base font-bold text-[#1A241E]">
                                {formatMoney(
                                  effectiveState.cashTendered,
                                  effectiveState.payCurrency
                                )}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-sm font-bold text-[#B45309] pt-1 border-t border-amber-100">
                              <span>{tr(language, 'ເງິນທອນ', 'Change')}</span>
                              <span className="font-mono-num text-xl font-extrabold">
                                {formatMoney(
                                  effectiveState.changeAmt ?? 0,
                                  effectiveState.payCurrency
                                )}
                              </span>
                            </div>
                          </>
                        )}

                      {(effectiveState.payMethod === 'qr' ||
                        effectiveState.payMethod === 'bank_transfer') && (
                        <div className="text-xs text-[#78350F] pt-1 font-medium leading-relaxed">
                          {tr(
                            language,
                            'ກະລຸນາກວດສອບຍອດເງິນ ແລະ ຊື່ຮ້ານກ່ອນກົດໂອນ ແລ້ວແຈ້ງພະນັກງານ',
                            'Please verify the store name & exact amount before confirming transfer.'
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </aside>
          </div>
        ) : (
          /* IDLE WELCOME + PROMOTIONS + MENU QR VIEW — side-by-side desktop alignment */
          <div className="cdisp-split-12 grid grid-cols-12 gap-2.5 sm:gap-5 items-start sm:items-stretch">
            <section className="cdisp-col-7 col-span-7 bg-white border border-[#E5DFD3] rounded-2xl sm:rounded-3xl p-4 sm:p-8 flex flex-col justify-between gap-4 sm:gap-6 min-w-0">
              <div className="space-y-2 sm:space-y-3">
                <span className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] sm:text-xs font-bold text-[#14532D]">
                  <UtensilsCrossed className="w-3.5 h-3.5" />
                  {currentBranch
                    ? language === 'lo'
                      ? currentBranch.nameLo
                      : currentBranch.name
                    : shopName}
                </span>
                <h2 className="font-display text-xl sm:text-4xl lg:text-5xl font-extrabold text-[#14532D] leading-tight">
                  {tr(language, 'ສະບາຍດີ · ຍິນດີຕ້ອນຮັບ', 'Sabaidee · Welcome!')}
                </h2>
                <p className="text-xs sm:text-base lg:text-lg text-[#4B554E] max-w-xl">
                  {tr(
                    language,
                    'ກະລຸນາສັ່ງລາຍການອາຫານ ແລະ ເຄື່ອງດື່ມທີ່ເຄົາເຕີ້ ຫຼື ສະແກນ QR ເພື່ອເບິ່ງເມນູອອນລາຍ.',
                    'Order directly at the counter or scan the QR code to explore our menu.'
                  )}
                </p>
              </div>

              {activePromos.length > 0 && (
                <div className="space-y-2 sm:space-y-3">
                  <div className="text-xs font-bold text-[#B45309] inline-flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4" />
                    {tr(language, 'ໂປຣໂມຊັນມື້ນີ້', 'Today’s Specials')}
                  </div>
                  <div className="cdisp-paid-2 grid grid-cols-2 gap-2 sm:gap-3">
                    {activePromos.map((p) => (
                      <div
                        key={p.id}
                        className="p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-[#FAF7F2] border border-[#E5DFD3] space-y-1"
                      >
                        <div className="font-bold text-xs sm:text-sm text-[#14532D]">
                          {language === 'lo' ? p.nameLo : p.name}
                        </div>
                        {p.description && (
                          <div className="text-[11px] sm:text-xs text-[#5C665E] line-clamp-2">{p.description}</div>
                        )}
                        {p.code && (
                          <div className="inline-block mt-1 px-2 py-0.5 rounded bg-amber-100 text-[#92400E] font-mono-num text-[10px] sm:text-[11px] font-bold">
                            {p.code}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {currentBranch?.openHours && (
                <div className="text-[11px] sm:text-sm text-[#5C665E] border-t border-[#F0EAE0] pt-2.5 sm:pt-3">
                  {tr(language, 'ເວລາເປີດບໍລິການ:', 'Open Hours:')} {currentBranch.openHours}
                  {currentBranch.address ? ` · ${currentBranch.address}` : ''}
                </div>
              )}
            </section>

            <aside className="cdisp-col-5 col-span-5 bg-white border border-[#E5DFD3] rounded-2xl sm:rounded-3xl p-4 sm:p-8 flex flex-col items-center justify-center text-center gap-3 sm:gap-4 min-w-0">
              <div className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#14532D]">
                <QrCode className="w-4 h-4 shrink-0" />
                <span>{tr(language, 'ສະແກນເພື່ອເບິ່ງເມນູ & ສັ່ງອອນລາຍ', 'Scan for Online Menu')}</span>
              </div>
              {menuQrDataUrl ? (
                <img
                  src={menuQrDataUrl}
                  alt="Online Menu QR Code"
                  className="w-32 h-32 sm:w-56 sm:h-56 lg:w-64 lg:h-64 rounded-xl sm:rounded-2xl border-2 border-[#E5DFD3] p-1.5 sm:p-2 bg-white"
                />
              ) : (
                <div className="w-32 h-32 sm:w-56 sm:h-56 rounded-2xl border border-[#E5DFD3] bg-[#FAF7F2] flex items-center justify-center text-xs text-[#5C665E]">
                  QR...
                </div>
              )}
              <p className="text-xs sm:text-sm text-[#5C665E] max-w-xs">
                {tr(
                  language,
                  'ໃຊ້ກ້ອງມືຖືສະແກນ QR ເພື່ອເບິ່ງຮູບພາບເມນູ, ໂປຣໂມຊັນ ແລະ ຈອງໂຕະໄດ້ທັນທີ',
                  'Point your phone camera here to browse photos, promos, or reserve a table.'
                )}
              </p>
            </aside>
          </div>
        )}
      </main>
    </div>
  );
};
