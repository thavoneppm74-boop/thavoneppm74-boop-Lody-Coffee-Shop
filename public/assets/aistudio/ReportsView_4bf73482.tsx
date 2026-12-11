import { useMemo, useState } from 'react';
import { Calendar, CheckCircle2, CheckSquare, ClipboardList, Download, RotateCcw, Square } from 'lucide-react';
import { UAT_CHECKLIST_ITEMS } from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import type { CurrencyCode } from '../types/cafe';
import { convertCurrency, formatMoney, toLocalYMD } from '../utils/cafeMath';

export function ReportsView() {
  const {
    lang,
    selectedBranchId,
    orders,
    payments,
    expenses,
    ingredients,
    settings,
    uatCheckedIds,
    toggleUatItem,
    resetUatChecklist,
  } = useCafe();

  const [tab, setTab] = useState<'sales' | 'uat'>('sales');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [dailyDate, setDailyDate] = useState<string>(() => toLocalYMD());

  const branchFilter = (bId: string) => selectedBranchId === 'all' || bId === selectedBranchId;

  const filteredOrders = useMemo(() => {
    const fromMs = dateFrom ? Date.parse(dateFrom) : 0;
    const toMs = dateTo ? Date.parse(dateTo) + 86399999 : Infinity;
    return orders.filter(
      (o) => o.status !== 'cancelled' && branchFilter(o.branchId) && o.createdAtMs >= fromMs && o.createdAtMs <= toMs,
    );
  }, [dateFrom, dateTo, orders, selectedBranchId]);

  const summary = useMemo(() => {
    let gross = 0;
    let discounts = 0;
    let netSales = 0;
    let received = 0;
    let due = 0;
    let cogs = 0;
    const itemMap: Record<string, { name: string; qty: number; revenue: number }> = {};

    for (const o of filteredOrders) {
      gross += convertCurrency(o.subtotal, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      discounts += convertCurrency(o.discountAmount, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      netSales += convertCurrency(o.netTotal, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      received += convertCurrency(o.paidAmount, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      due += convertCurrency(o.dueAmount, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      cogs += o.cogsCost || 0;

      for (const it of o.items) {
        if (it.voided) continue;
        const curr = itemMap[it.productId] || { name: lang === 'lo' ? it.nameLo : it.name, qty: 0, revenue: 0 };
        curr.qty += it.qty;
        curr.revenue += it.qty * (it.unitPrice + it.modifierDelta);
        itemMap[it.productId] = curr;
      }
    }

    const byCurrency: Record<CurrencyCode, number> = { LAK: 0, THB: 0, USD: 0 };
    for (const p of payments) {
      if (p.status === 'verified' && branchFilter(p.branchId)) {
        byCurrency[p.currency] = (byCurrency[p.currency] || 0) + p.amount;
      }
    }

    const expTotal = expenses.filter((e) => branchFilter(e.branchId)).reduce((s, e) => s + (e.baseAmount || 0), 0);
    const topItems = Object.values(itemMap)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 10);

    return {
      gross,
      discounts,
      netSales,
      received,
      due,
      cogs,
      grossProfit: netSales - cogs,
      expTotal,
      netProfit: netSales - cogs - expTotal,
      byCurrency,
      topItems,
    };
  }, [expenses, filteredOrders, lang, payments, selectedBranchId, settings.baseCurrency]);

  const dailySummary = useMemo(() => {
    const dayOrders = orders.filter(
      (o) => o.status !== 'cancelled' && branchFilter(o.branchId) && toLocalYMD(o.createdAtMs) === dailyDate,
    );
    let netSales = 0;
    let received = 0;
    let due = 0;
    let cogs = 0;
    let soldQty = 0;
    const itemMap: Record<string, { name: string; qty: number; revenue: number }> = {};
    for (const o of dayOrders) {
      netSales += convertCurrency(o.netTotal, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      received += convertCurrency(o.paidAmount, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      due += convertCurrency(o.dueAmount, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      cogs += o.cogsCost || 0;
      for (const it of o.items) {
        if (it.voided) continue;
        soldQty += it.qty;
        const key = it.productId || it.name;
        const curr = itemMap[key] || { name: lang === 'lo' ? it.nameLo : it.name, qty: 0, revenue: 0 };
        curr.qty += it.qty;
        curr.revenue += it.qty * (it.unitPrice + it.modifierDelta);
        itemMap[key] = curr;
      }
    }
    const dayExpenses = expenses.filter(
      (e) => branchFilter(e.branchId) && (e.paidDate || toLocalYMD(e.createdAtMs)) === dailyDate,
    );
    const expTotal = dayExpenses.reduce((s, e) => s + (e.baseAmount || 0), 0);
    const marketExp = dayExpenses
      .filter((e) => e.category === 'ingredients')
      .reduce((s, e) => s + (e.baseAmount || 0), 0);
    return {
      orderCount: dayOrders.length,
      soldQty,
      netSales,
      received,
      due,
      cogs,
      expTotal,
      marketExp,
      estProfit: netSales - cogs - expTotal,
      soldItems: Object.values(itemMap).sort((a, b) => b.qty - a.qty),
    };
  }, [dailyDate, expenses, lang, orders, selectedBranchId, settings.baseCurrency]);

  const toBuyIngredients = useMemo(
    () =>
      ingredients
        .filter((i) => i.kitchenStatus === 'out' || i.kitchenStatus === 'low')
        .sort((a, b) => (a.kitchenStatus === b.kitchenStatus ? 0 : a.kitchenStatus === 'out' ? -1 : 1)),
    [ingredients],
  );

  const exportCsv = () => {
    const header = 'OrderNumber,Branch,Source,Type,Currency,Subtotal,Discount,NetTotal,Paid,Due,COGS,Status\n';
    const rows = filteredOrders
      .map((o) =>
        [
          o.orderNumber,
          o.branchId,
          o.source,
          o.orderType,
          o.currency,
          o.subtotal,
          o.discountAmount,
          o.netTotal,
          o.paidAmount,
          o.dueAmount,
          o.cogsCost,
          o.status,
        ].join(','),
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sabaibistro-sales-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-white border border-[#E5DFD3] rounded-xl p-1">
          <button
            type="button"
            onClick={() => setTab('sales')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'sales' ? 'bg-[#14532D] text-white' : 'text-[#526056]'
            }`}
          >
            {lang === 'lo' ? 'ລາຍງານຍອດຂາຍ & P&L' : 'Sales & P&L Report'}
          </button>
          <button
            type="button"
            onClick={() => setTab('uat')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'uat' ? 'bg-[#14532D] text-white' : 'text-[#526056]'
            }`}
          >
            {lang === 'lo'
              ? `ລາຍການກວດສອບ UAT (${uatCheckedIds.length}/24)`
              : `UAT Checklist (${uatCheckedIds.length}/24)`}
          </button>
        </div>

        {tab === 'sales' && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="h-9 px-2.5 rounded-lg border border-[#E5DFD3] bg-white text-xs"
            />
            <span className="text-xs text-[#526056]">→</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="h-9 px-2.5 rounded-lg border border-[#E5DFD3] bg-white text-xs"
            />
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
          </div>
        )}
      </div>

      {tab === 'sales' && (
        <div className="space-y-6">
          {/* Daily Business Summary Card */}
          <div className="bg-white border border-[#E5DFD3] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5DFD3] pb-3">
              <div className="flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-[#14532D]" />
                <h2 className="text-sm font-bold text-[#1A241E]">
                  {lang === 'lo' ? 'ສະຫຼຸບປະຈຳວັນ (Daily Summary)' : 'Daily Cashflow & Stock Checklist'}
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#526056]" />
                <input
                  type="date"
                  value={dailyDate}
                  onChange={(e) => setDailyDate(e.target.value)}
                  className="h-8 px-2.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-mono-num font-semibold"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
              <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg p-3">
                <div className="text-[#526056]">{lang === 'lo' ? 'ຈຳນວນຂາຍໄດ້' : 'Sold Qty'}</div>
                <div className="mt-1 text-base font-bold font-mono-num text-[#1A241E]">
                  {dailySummary.soldQty} {lang === 'lo' ? 'ລາຍການ' : 'items'}
                </div>
                <div className="text-[11px] text-[#526056] font-mono-num">
                  {dailySummary.orderCount} {lang === 'lo' ? 'ບິນ' : 'orders'} · {formatMoney(dailySummary.netSales, settings.baseCurrency)}
                </div>
              </div>
              <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg p-3">
                <div className="text-[#526056]">{lang === 'lo' ? 'ເງິນຮັບຈິງ' : 'Cash Received'}</div>
                <div className="mt-1 text-base font-bold font-mono-num text-[#15803D]">
                  {formatMoney(dailySummary.received, settings.baseCurrency)}
                </div>
                <div className="text-[11px] text-amber-700 font-mono-num">
                  {lang === 'lo' ? 'ຄ້າງຮັບ:' : 'Due:'} {formatMoney(dailySummary.due, settings.baseCurrency)}
                </div>
              </div>
              <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg p-3">
                <div className="text-[#526056]">{lang === 'lo' ? 'ລາຍຈ່າຍມື້ນີ້' : 'Daily Expenses'}</div>
                <div className="mt-1 text-base font-bold font-mono-num text-red-700">
                  {formatMoney(dailySummary.expTotal, settings.baseCurrency)}
                </div>
                <div className="text-[11px] text-[#526056] font-mono-num">
                  {lang === 'lo' ? 'ຊື້ເຄື່ອງເຂົ້າຄົວ:' : 'Market:'} {formatMoney(dailySummary.marketExp, settings.baseCurrency)}
                </div>
              </div>
              <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg p-3">
                <div className="text-[#526056]">{lang === 'lo' ? 'ກຳໄລປະມານມື້ນີ້' : 'Est. Daily Profit'}</div>
                <div className={`mt-1 text-base font-bold font-mono-num ${dailySummary.estProfit >= 0 ? 'text-[#14532D]' : 'text-red-700'}`}>
                  {formatMoney(dailySummary.estProfit, settings.baseCurrency)}
                </div>
                <div className="text-[11px] text-[#526056] font-mono-num">
                  {lang === 'lo' ? 'ຕົ້ນທຶນສູດ:' : 'COGS:'} {formatMoney(dailySummary.cogs, settings.baseCurrency)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
              <div className="border border-[#E5DFD3] rounded-lg p-3 space-y-1.5">
                <div className="font-bold text-[#1A241E]">
                  {lang === 'lo' ? 'ລາຍການເມນູທີ່ຂາຍໄດ້ໃນວັນ' : 'Items Sold Breakdown'}
                </div>
                {dailySummary.soldItems.length === 0 ? (
                  <p className="text-[#526056]">{lang === 'lo' ? 'ບໍ່ມີລາຍການຂາຍໃນວັນທີນີ້.' : 'No items sold on this date.'}</p>
                ) : (
                  <div className="max-h-36 overflow-y-auto divide-y divide-[#E5DFD3]">
                    {dailySummary.soldItems.map((it, idx) => (
                      <div key={idx} className="flex justify-between py-1">
                        <span>
                          <strong className="font-mono-num text-[#14532D]">{it.qty}×</strong> {it.name}
                        </span>
                        <span className="font-mono-num font-semibold">{formatMoney(it.revenue, settings.baseCurrency)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="border border-[#E5DFD3] rounded-lg p-3 space-y-1.5">
                <div className="font-bold text-[#1A241E]">
                  {lang === 'lo' ? `ລາຍການວັດຖຸດິບໝົດ / ໃກ້ໝົດ (${toBuyIngredients.length})` : `To-Buy Checklist (${toBuyIngredients.length})`}
                </div>
                {toBuyIngredients.length === 0 ? (
                  <div className="flex items-center gap-1.5 text-[#15803D]">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{lang === 'lo' ? 'ວັດຖຸດິບທຸກລາຍການພ້ອມໃຊ້.' : 'All kitchen ingredients stocked.'}</span>
                  </div>
                ) : (
                  <div className="max-h-36 overflow-y-auto divide-y divide-[#E5DFD3]">
                    {toBuyIngredients.map((ing) => (
                      <div key={ing.id} className="flex justify-between py-1 items-center">
                        <span>{lang === 'lo' ? ing.nameLo : ing.name}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded font-semibold ${
                            ing.kitchenStatus === 'out'
                              ? 'bg-red-50 text-red-700 border border-red-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {ing.kitchenStatus === 'out' ? (lang === 'lo' ? 'ໝົດ · ຊື້ມື້ອື່ນ' : 'Out') : lang === 'lo' ? 'ໃກ້ໝົດ' : 'Low'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Accounting Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-[#E5DFD3] rounded-xl p-5 space-y-2.5 text-sm">
              <h2 className="text-sm font-bold text-[#1A241E] pb-2 border-b border-[#E5DFD3]">
                {lang === 'lo' ? 'ສະຫຼຸບບັນຊີ ແລະ ກຳໄລ' : 'Accounting & Profit Summary'}
              </h2>
              <div className="flex justify-between">
                <span className="text-[#526056]">{lang === 'lo' ? 'ຍອດຂາຍລວມກ່ອນຫຼຸດ' : 'Gross Sales'}</span>
                <span className="font-mono-num">{formatMoney(summary.gross, settings.baseCurrency)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#526056]">{lang === 'lo' ? 'ສ່ວນຫຼຸດ' : 'Discounts'}</span>
                <span className="font-mono-num text-red-700">-{formatMoney(summary.discounts, settings.baseCurrency)}</span>
              </div>
              <div className="flex justify-between font-bold pt-1 border-t border-[#E5DFD3]">
                <span>{lang === 'lo' ? 'ຍອດຂາຍສຸດທິ' : 'Net Sales'}</span>
                <span className="font-mono-num">{formatMoney(summary.netSales, settings.baseCurrency)}</span>
              </div>
              <div className="flex justify-between text-[#15803D]">
                <span>{lang === 'lo' ? 'ເງິນຮັບຈິງ' : 'Actual Verified Received'}</span>
                <span className="font-mono-num font-semibold">{formatMoney(summary.received, settings.baseCurrency)}</span>
              </div>
              <div className="flex justify-between text-amber-700">
                <span>{lang === 'lo' ? 'ໜີ້ຄ້າງຮັບ' : 'Outstanding Receivables'}</span>
                <span className="font-mono-num font-semibold">{formatMoney(summary.due, settings.baseCurrency)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[#E5DFD3]">
                <span className="text-[#526056]">{lang === 'lo' ? 'ຕົ້ນທຶນສູດອາຫານ' : 'COGS (Recipe Cost)'}</span>
                <span className="font-mono-num">{formatMoney(summary.cogs, settings.baseCurrency)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#526056]">{lang === 'lo' ? 'ກຳໄລຂັ້ນຕົ້ນ' : 'Gross Profit'}</span>
                <span className="font-mono-num font-semibold">{formatMoney(summary.grossProfit, settings.baseCurrency)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#526056]">{lang === 'lo' ? 'ລາຍຈ່າຍດຳເນີນງານ' : 'Operating Expenses'}</span>
                <span className="font-mono-num text-red-700">-{formatMoney(summary.expTotal, settings.baseCurrency)}</span>
              </div>
              <div className="flex justify-between font-bold text-base pt-2 border-t border-[#E5DFD3]">
                <span>{lang === 'lo' ? 'ກຳໄລສຸດທິປະມານ' : 'Estimated Net Profit'}</span>
                <span className="font-mono-num text-[#14532D]">{formatMoney(summary.netProfit, settings.baseCurrency)}</span>
              </div>
            </div>

            <div className="space-y-4">
              {/* Currency Breakdown */}
              <div className="bg-white border border-[#E5DFD3] rounded-xl p-5 space-y-3">
                <h2 className="text-sm font-bold text-[#1A241E]">
                  {lang === 'lo' ? 'ຍອດຮັບເງິນຈິງແຍກຕາມສະກຸນເງິນ' : 'Verified Receipts by Currency'}
                </h2>
                <div className="grid grid-cols-3 gap-3 font-mono-num">
                  {(['LAK', 'THB', 'USD'] as CurrencyCode[]).map((cur) => (
                    <div key={cur} className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg p-3">
                      <div className="text-[11px] text-[#526056]">{cur}</div>
                      <div className="mt-1 text-sm font-bold">{formatMoney(summary.byCurrency[cur] || 0, cur)}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Calculation Self-Check §11.2 */}
              <div className="bg-white border border-[#E5DFD3] rounded-xl p-5 space-y-2 text-xs">
                <h3 className="font-bold text-[#14532D]">
                  {lang === 'lo' ? 'ຕົວຢ່າງກວດສອບຄວາມຖືກຕ້ອງທາງບັນຊີ' : 'Accounting Formula Verification'}
                </h3>
                <p className="text-[#526056]">
                  {lang === 'lo' ? (
                    <>
                      100,000 - 10,000 ສ່ວນຫຼຸດ ={' '}
                      <strong className="font-mono-num text-[#1A241E]">90,000 ຍອດຂາຍສຸດທິ</strong> · ຮັບແລ້ວ 50,000 →{' '}
                      <strong className="font-mono-num text-[#15803D]">50,000 ເງິນຮັບຈິງ</strong> ·{' '}
                      <strong className="font-mono-num text-amber-700">40,000 ຄ້າງຮັບ</strong>
                    </>
                  ) : (
                    <>
                      100,000 - 10,000 Discount ={' '}
                      <strong className="font-mono-num text-[#1A241E]">90,000 Net Sales</strong> · Paid 50,000 →{' '}
                      <strong className="font-mono-num text-[#15803D]">50,000 Received</strong> ·{' '}
                      <strong className="font-mono-num text-amber-700">40,000 Due</strong>
                    </>
                  )}
                </p>
              </div>
            </div>
          </div>

          {/* Top Selling Menu Items */}
          <div className="bg-white border border-[#E5DFD3] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E5DFD3] text-sm font-bold">
              {lang === 'lo' ? '10 ເມນູຂາຍດີທີ່ສຸດ' : 'Top 10 Best-Selling Items'}
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs text-[#526056]">
                  <th className="text-left px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ເມນູ' : 'Item'}</th>
                  <th className="text-right px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ຈຳນວນ' : 'Qty Sold'}</th>
                  <th className="text-right px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ຍອດຂາຍ' : 'Revenue'}</th>
                </tr>
              </thead>
              <tbody>
                {summary.topItems.map((it, idx) => (
                  <tr key={idx} className="border-b border-[#E5DFD3] last:border-0 text-xs">
                    <td className="px-4 py-2.5 font-semibold">{it.name}</td>
                    <td className="px-4 py-2.5 text-right font-mono-num">{it.qty}</td>
                    <td className="px-4 py-2.5 text-right font-mono-num font-bold">
                      {formatMoney(it.revenue, settings.baseCurrency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 24-Item Interactive UAT Checklist */}
      {tab === 'uat' && (
        <div className="bg-white border border-[#E5DFD3] rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5DFD3] pb-4">
            <div>
              <h2 className="text-base font-bold text-[#1A241E]">
                {lang === 'lo' ? 'ລາຍການກວດສອບກ່ອນເປີດໃຊ້ງານຈິງ (24 UAT Tests)' : '24-Item Production Readiness UAT Checklist'}
              </h2>
              <p className="text-xs text-[#526056]">
                {uatCheckedIds.length} / 24 {lang === 'lo' ? 'ລາຍການຜ່ານການທົດສອບ' : 'items verified'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void resetUatChecklist()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5DFD3] text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {lang === 'lo' ? 'ຣີເຊັດ' : 'Reset'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {UAT_CHECKLIST_ITEMS.map((item) => {
              const checked = uatCheckedIds.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void toggleUatItem(item.id)}
                  className={`flex items-start gap-3 p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    checked ? 'border-[#14532D] bg-emerald-50/50' : 'border-[#E5DFD3] hover:bg-[#FAF7F2]'
                  }`}
                >
                  {checked ? (
                    <CheckSquare className="w-4 h-4 text-[#14532D] shrink-0 mt-0.5" />
                  ) : (
                    <Square className="w-4 h-4 text-[#526056] shrink-0 mt-0.5" />
                  )}
                  <div className="text-xs">
                    <div className="font-mono-num font-bold text-[#14532D]">
                      {item.id} · {lang === 'lo' ? item.groupLo : item.groupEn}
                    </div>
                    <div className="mt-0.5 font-medium text-[#1A241E]">
                      {lang === 'lo' ? item.labelLo : item.labelEn}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
