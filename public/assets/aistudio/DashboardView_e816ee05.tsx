import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, Calendar, CheckCircle2, ChefHat, ClipboardList, ShoppingBag, Store, Wallet } from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import { convertCurrency, formatMoney, toLocalYMD } from '../utils/cafeMath';

export function DashboardView() {
  const {
    lang,
    selectedBranchId,
    branches,
    orders,
    onlineOrders,
    expenses,
    ingredients,
    kitchenTickets,
    cashShifts,
    settings,
    setActiveView,
  } = useCafe();

  const [summaryDate, setSummaryDate] = useState<string>(() => toLocalYMD());

  const branchFilter = (bId: string) => selectedBranchId === 'all' || bId === selectedBranchId;

  const metrics = useMemo(() => {
    const validOrders = orders.filter((o) => o.status !== 'cancelled' && branchFilter(o.branchId));
    let netSales = 0;
    let actualReceived = 0;
    let outstandingDue = 0;
    let totalCogs = 0;

    for (const o of validOrders) {
      netSales += convertCurrency(o.netTotal, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      actualReceived += convertCurrency(o.paidAmount, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      outstandingDue += convertCurrency(o.dueAmount, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      totalCogs += o.cogsCost || 0;
    }

    const totalExpenses = expenses
      .filter((e) => branchFilter(e.branchId))
      .reduce((s, e) => s + (e.baseAmount || 0), 0);

    const grossProfit = netSales - totalCogs;
    const estNetProfit = grossProfit - totalExpenses;

    return {
      orderCount: validOrders.length,
      netSales,
      actualReceived,
      outstandingDue,
      totalCogs,
      grossProfit,
      totalExpenses,
      estNetProfit,
    };
  }, [expenses, orders, selectedBranchId, settings.baseCurrency]);

  const branchRows = useMemo(() => {
    return branches.map((b) => {
      const bOrders = orders.filter((o) => o.branchId === b.id && o.status !== 'cancelled');
      const sales = bOrders.reduce(
        (s, o) => s + convertCurrency(o.netTotal, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot),
        0,
      );
      const received = bOrders.reduce(
        (s, o) => s + convertCurrency(o.paidAmount, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot),
        0,
      );
      const cogs = bOrders.reduce((s, o) => s + (o.cogsCost || 0), 0);
      const exp = expenses.filter((e) => e.branchId === b.id).reduce((s, e) => s + (e.baseAmount || 0), 0);
      return {
        branch: b,
        ordersCount: bOrders.length,
        sales,
        received,
        due: Math.max(0, sales - received),
        estNet: sales - cogs - exp,
      };
    });
  }, [branches, expenses, orders, settings.baseCurrency]);

  const lowStockItems = useMemo(() => {
    return ingredients.filter((ing) => {
      const stock =
        selectedBranchId === 'all'
          ? Object.values(ing.branchStocks).reduce((a, b) => a + b, 0)
          : ing.branchStocks[selectedBranchId] || 0;
      const threshold = selectedBranchId === 'all' ? ing.minStock * Math.max(1, branches.length) : ing.minStock;
      return stock <= threshold;
    });
  }, [branches.length, ingredients, selectedBranchId]);

  const expiringSoonBatches = useMemo(() => {
    const today = new Date();
    const limit = new Date(today.getTime() + 7 * 86400000).toISOString().slice(0, 10);
    const list: { ingName: string; expiryDate: string; qty: number; unit: string }[] = [];
    for (const ing of ingredients) {
      for (const b of ing.batches || []) {
        if (b.expiryDate && b.expiryDate <= limit && b.qtyBase > 0) {
          list.push({
            ingName: lang === 'lo' ? ing.nameLo : ing.name,
            expiryDate: b.expiryDate,
            qty: b.qtyBase,
            unit: ing.baseUnit,
          });
        }
      }
    }
    return list.sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
  }, [ingredients, lang]);

  const activeTickets = kitchenTickets.filter((t) => t.status !== 'ready' && branchFilter(t.branchId)).length;
  const pendingOnline = onlineOrders.filter((o) => o.status === 'received' && branchFilter(o.branchId)).length;
  const openShifts = cashShifts.filter((s) => s.status === 'open' && branchFilter(s.branchId)).length;

  const dailySummary = useMemo(() => {
    const dayOrders = orders.filter(
      (o) => o.status !== 'cancelled' && branchFilter(o.branchId) && toLocalYMD(o.createdAtMs) === summaryDate,
    );
    let netSales = 0;
    let received = 0;
    let due = 0;
    let cogs = 0;
    let totalQty = 0;
    const itemMap: Record<string, { name: string; qty: number; revenue: number }> = {};

    for (const o of dayOrders) {
      netSales += convertCurrency(o.netTotal, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      received += convertCurrency(o.paidAmount, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      due += convertCurrency(o.dueAmount, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      cogs += o.cogsCost || 0;
      for (const it of o.items) {
        if (it.voided) continue;
        totalQty += it.qty;
        const key = it.productId || it.name;
        const curr = itemMap[key] || { name: lang === 'lo' ? it.nameLo : it.name, qty: 0, revenue: 0 };
        curr.qty += it.qty;
        curr.revenue += convertCurrency(
          it.qty * (it.unitPrice + it.modifierDelta),
          settings.baseCurrency,
          settings.baseCurrency,
          settings.exchangeRates,
        );
        itemMap[key] = curr;
      }
    }

    const dayExpensesList = expenses.filter(
      (e) => branchFilter(e.branchId) && (e.paidDate || toLocalYMD(e.createdAtMs)) === summaryDate,
    );
    const totalExp = dayExpensesList.reduce((s, e) => s + (e.baseAmount || 0), 0);
    const marketExp = dayExpensesList
      .filter((e) => e.category === 'ingredients')
      .reduce((s, e) => s + (e.baseAmount || 0), 0);

    return {
      orderCount: dayOrders.length,
      totalQty,
      netSales,
      received,
      due,
      cogs,
      totalExp,
      marketExp,
      expCount: dayExpensesList.length,
      estProfit: netSales - cogs - totalExp,
      soldItems: Object.values(itemMap).sort((a, b) => b.qty - a.qty),
    };
  }, [expenses, lang, orders, selectedBranchId, settings.baseCurrency, settings.exchangeRates, summaryDate]);

  const toBuyIngredients = useMemo(() => {
    return ingredients
      .filter((ing) => ing.kitchenStatus === 'out' || ing.kitchenStatus === 'low')
      .sort((a, b) => {
        if (a.kitchenStatus === b.kitchenStatus) return (a.nameLo || a.name).localeCompare(b.nameLo || b.name);
        return a.kitchenStatus === 'out' ? -1 : 1;
      });
  }, [ingredients]);

  return (
    <div className="space-y-6">
      {/* KPI Grid — Strict Accounting Separation */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E5DFD3] rounded-xl p-5">
          <div className="text-xs font-semibold text-[#526056]">
            {lang === 'lo' ? 'ຍອດຂາຍສຸດທິ' : 'Net Sales'}
          </div>
          <div className="mt-2 text-2xl font-bold font-mono-num text-[#1A241E]">
            {formatMoney(metrics.netSales, settings.baseCurrency)}
          </div>
          <div className="mt-2 text-xs text-[#526056]">
            {metrics.orderCount} {lang === 'lo' ? 'ບິນ · ບໍ່ລວມບິນຍົກເລີກ' : 'orders · excl. cancelled'}
          </div>
        </div>

        <div className="bg-white border border-[#E5DFD3] rounded-xl p-5">
          <div className="text-xs font-semibold text-[#526056]">
            {lang === 'lo' ? 'ເງິນຮັບຈິງ' : 'Actual Received'}
          </div>
          <div className="mt-2 text-2xl font-bold font-mono-num text-[#15803D]">
            {formatMoney(metrics.actualReceived, settings.baseCurrency)}
          </div>
          <div className="mt-2 text-xs text-[#526056]">
            {lang === 'lo' ? 'ຍອດຄ້າງຮັບ:' : 'Receivables:'}{' '}
            <span className="font-mono-num font-semibold text-amber-700">
              {formatMoney(metrics.outstandingDue, settings.baseCurrency)}
            </span>
          </div>
        </div>

        <div className="bg-white border border-[#E5DFD3] rounded-xl p-5">
          <div className="text-xs font-semibold text-[#526056]">
            {lang === 'lo' ? 'ກຳໄລຂັ້ນຕົ້ນ' : 'Gross Profit'}
          </div>
          <div className="mt-2 text-2xl font-bold font-mono-num text-[#1A241E]">
            {formatMoney(metrics.grossProfit, settings.baseCurrency)}
          </div>
          <div className="mt-2 text-xs text-[#526056]">
            {lang === 'lo' ? 'ຕົ້ນທຶນຂາຍ:' : 'COGS:'}{' '}
            <span className="font-mono-num">{formatMoney(metrics.totalCogs, settings.baseCurrency)}</span>
          </div>
        </div>

        <div className="bg-white border border-[#E5DFD3] rounded-xl p-5">
          <div className="text-xs font-semibold text-[#526056]">
            {lang === 'lo' ? 'ກຳໄລສຸດທິປະມານ' : 'Est. Net Profit'}
          </div>
          <div
            className={`mt-2 text-2xl font-bold font-mono-num ${
              metrics.estNetProfit >= 0 ? 'text-[#14532D]' : 'text-red-700'
            }`}
          >
            {formatMoney(metrics.estNetProfit, settings.baseCurrency)}
          </div>
          <div className="mt-2 text-xs text-[#526056]">
            {lang === 'lo' ? 'ລາຍຈ່າຍ:' : 'Expenses:'}{' '}
            <span className="font-mono-num">{formatMoney(metrics.totalExpenses, settings.baseCurrency)}</span>
          </div>
        </div>
      </div>

      {/* Daily Business Summary + Kitchen/Freezer To-Buy Checklist */}
      <div className="bg-white border border-[#E5DFD3] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5DFD3] pb-3.5">
          <div className="flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-[#14532D]" />
            <div>
              <h2 className="text-sm font-bold text-[#1A241E]">
                {lang === 'lo' ? 'ສະຫຼຸບປະຈຳວັນ & ລາຍການຕ້ອງຊື້ເຂົ້າຮ້ານ' : 'Daily Business Summary & Stock Checklist'}
              </h2>
              <p className="text-[11px] text-[#526056]">
                {lang === 'lo'
                  ? 'ເບິ່ງຍອດຂາຍ, ລາຍຈ່າຍຊື້ເຄື່ອງປະຈຳວັນ, ກຳໄລປະມານ ແລະ ຂອງທີ່ໝົດໃນຄົວໄດ້ໃນບ່ອນດຽວ'
                  : 'Daily items sold, cash collected, expenses, est. profit, and kitchen out-of-stock checklist'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#526056]" />
            <input
              type="date"
              value={summaryDate}
              onChange={(e) => setSummaryDate(e.target.value)}
              className="h-9 px-2.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-mono-num font-semibold text-[#1A241E]"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg p-3.5">
            <div className="text-[11px] font-semibold text-[#526056]">
              {lang === 'lo' ? 'ຈຳນວນຂາຍໄດ້ມື້ນີ້' : 'Items Sold'}
            </div>
            <div className="mt-1 text-lg font-bold font-mono-num text-[#1A241E]">
              {dailySummary.totalQty} <span className="text-xs font-normal text-[#526056]">{lang === 'lo' ? 'ລາຍການ' : 'items'}</span>
            </div>
            <div className="text-[11px] text-[#526056] font-mono-num mt-0.5">
              {dailySummary.orderCount} {lang === 'lo' ? 'ບິນ' : 'orders'} · {formatMoney(dailySummary.netSales, settings.baseCurrency)}
            </div>
          </div>

          <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg p-3.5">
            <div className="text-[11px] font-semibold text-[#526056]">
              {lang === 'lo' ? 'ເງິນຮັບຈິງປະຈຳວັນ' : 'Daily Received'}
            </div>
            <div className="mt-1 text-lg font-bold font-mono-num text-[#15803D]">
              {formatMoney(dailySummary.received, settings.baseCurrency)}
            </div>
            <div className="text-[11px] text-amber-700 font-mono-num mt-0.5">
              {lang === 'lo' ? 'ຄ້າງຮັບ:' : 'Due:'} {formatMoney(dailySummary.due, settings.baseCurrency)}
            </div>
          </div>

          <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg p-3.5">
            <div className="text-[11px] font-semibold text-[#526056]">
              {lang === 'lo' ? 'ລາຍຈ່າຍປະຈຳວັນ' : 'Daily Expenses'}
            </div>
            <div className="mt-1 text-lg font-bold font-mono-num text-red-700">
              {formatMoney(dailySummary.totalExp, settings.baseCurrency)}
            </div>
            <div className="text-[11px] text-[#526056] font-mono-num mt-0.5">
              {dailySummary.expCount} {lang === 'lo' ? 'ລາຍການ' : 'entries'} · {lang === 'lo' ? 'ຊື້ເຄື່ອງ:' : 'Market:'}{' '}
              {formatMoney(dailySummary.marketExp, settings.baseCurrency)}
            </div>
          </div>

          <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg p-3.5">
            <div className="text-[11px] font-semibold text-[#526056]">
              {lang === 'lo' ? 'ກຳໄລປະມານປະຈຳວັນ' : 'Est. Daily Profit'}
            </div>
            <div
              className={`mt-1 text-lg font-bold font-mono-num ${
                dailySummary.estProfit >= 0 ? 'text-[#14532D]' : 'text-red-700'
              }`}
            >
              {formatMoney(dailySummary.estProfit, settings.baseCurrency)}
            </div>
            <div className="text-[11px] text-[#526056] font-mono-num mt-0.5">
              {lang === 'lo' ? 'ຕົ້ນທຶນສູດ:' : 'COGS:'} {formatMoney(dailySummary.cogs, settings.baseCurrency)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Sold Items Breakdown */}
          <div className="border border-[#E5DFD3] rounded-lg p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-[#1A241E]">
                {lang === 'lo' ? 'ລາຍການທີ່ຂາຍໄດ້ໃນວັນທີເລືອກ' : 'Items Sold on Selected Date'}
              </h3>
              <button
                type="button"
                onClick={() => setActiveView('reports')}
                className="text-[11px] font-semibold text-[#14532D] hover:underline cursor-pointer"
              >
                {lang === 'lo' ? 'ເບິ່ງລາຍງານເຕັມ' : 'Full Report'}
              </button>
            </div>
            {dailySummary.soldItems.length === 0 ? (
              <p className="text-xs text-[#526056] py-2">
                {lang === 'lo' ? 'ຍັງບໍ່ມີຍອດຂາຍໃນວັນທີນີ້.' : 'No sales recorded for this date.'}
              </p>
            ) : (
              <div className="max-h-44 overflow-y-auto divide-y divide-[#E5DFD3] text-xs">
                {dailySummary.soldItems.map((it, i) => (
                  <div key={i} className="flex items-center justify-between py-1.5">
                    <span className="font-medium text-[#1A241E] truncate pr-2">
                      <span className="font-mono-num font-bold text-[#14532D]">{it.qty}×</span> {it.name}
                    </span>
                    <span className="font-mono-num text-[#526056] shrink-0">
                      {formatMoney(it.revenue, settings.baseCurrency)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Kitchen/Freezer To-Buy Checklist */}
          <div className="border border-[#E5DFD3] rounded-lg p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-[#1A241E]">
                {lang === 'lo'
                  ? `ລາຍການວັດຖຸດິບໝົດ / ໃກ້ໝົດ (${toBuyIngredients.length})`
                  : `To-Buy / Kitchen Out-of-Stock (${toBuyIngredients.length})`}
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveView('inventory')}
                  className="text-[11px] font-semibold text-[#14532D] hover:underline cursor-pointer"
                >
                  {lang === 'lo' ? 'ກົດແຈ້ງສາງ' : 'Update Stock'}
                </button>
                <span className="text-[#E5DFD3]">|</span>
                <button
                  type="button"
                  onClick={() => setActiveView('finance')}
                  className="text-[11px] font-semibold text-[#14532D] hover:underline cursor-pointer"
                >
                  {lang === 'lo' ? 'ບັນທຶກຊື້ເຄື່ອງ' : 'Record Market Buy'}
                </button>
              </div>
            </div>
            {toBuyIngredients.length === 0 ? (
              <div className="flex items-center gap-2 text-xs text-[#15803D] py-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {lang === 'lo' ? 'ວັດຖຸດິບໃນຄົວ & ຕູ້ແຊ່ພ້ອມໃຊ້ທຸກລາຍການ.' : 'All kitchen & freezer items are stocked.'}
                </span>
              </div>
            ) : (
              <div className="max-h-44 overflow-y-auto divide-y divide-[#E5DFD3] text-xs">
                {toBuyIngredients.map((ing) => (
                  <div key={ing.id} className="flex items-center justify-between py-1.5 gap-2">
                    <span className="font-medium text-[#1A241E] truncate">
                      {lang === 'lo' ? ing.nameLo : ing.name}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded font-semibold text-[11px] shrink-0 ${
                        ing.kitchenStatus === 'out'
                          ? 'bg-red-50 text-red-700 border border-red-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {ing.kitchenStatus === 'out'
                        ? lang === 'lo'
                          ? 'ໝົດແລ້ວ · ຕ້ອງຊື້'
                          : 'Out · Buy'
                        : lang === 'lo'
                          ? 'ໃກ້ໝົດ'
                          : 'Running Low'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Live Operational Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => setActiveView('kds')}
          className="bg-white border border-[#E5DFD3] rounded-xl p-4 flex items-center justify-between hover:border-[#14532D] transition-colors cursor-pointer text-left"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#FAF7F2] text-[#14532D] flex items-center justify-center">
              <ChefHat className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs text-[#526056]">{lang === 'lo' ? 'ອໍເດີໃນຄົວ KDS' : 'Active KDS Tickets'}</div>
              <div className="text-lg font-bold font-mono-num text-[#1A241E]">{activeTickets}</div>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-[#526056]" />
        </button>

        <button
          type="button"
          onClick={() => setActiveView('online_orders')}
          className="bg-white border border-[#E5DFD3] rounded-xl p-4 flex items-center justify-between hover:border-[#14532D] transition-colors cursor-pointer text-left"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#FAF7F2] text-[#14532D] flex items-center justify-center">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs text-[#526056]">
                {lang === 'lo' ? 'ອໍເດີອອນລາຍໃໝ່' : 'Pending Online Orders'}
              </div>
              <div className="text-lg font-bold font-mono-num text-[#1A241E]">{pendingOnline}</div>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-[#526056]" />
        </button>

        <button
          type="button"
          onClick={() => setActiveView('finance')}
          className="bg-white border border-[#E5DFD3] rounded-xl p-4 flex items-center justify-between hover:border-[#14532D] transition-colors cursor-pointer text-left"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#FAF7F2] text-[#14532D] flex items-center justify-center">
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs text-[#526056]">{lang === 'lo' ? 'ກະເງິນທີ່ເປີດຢູ່' : 'Open Cash Shifts'}</div>
              <div className="text-lg font-bold font-mono-num text-[#1A241E]">{openShifts}</div>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-[#526056]" />
        </button>
      </div>

      {/* Multi-Branch Comparison + Inventory Alerts */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white border border-[#E5DFD3] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5DFD3] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Store className="w-4 h-4 text-[#14532D]" />
              <h2 className="text-sm font-bold text-[#1A241E]">
                {lang === 'lo' ? 'ສະຫຼຸບຍອດແຍກຕາມສາຂາ' : 'Branch Performance Summary'}
              </h2>
            </div>
            <span className="text-xs text-[#526056] font-mono-num">{settings.baseCurrency}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E5DFD3] bg-[#FAF7F2] text-xs text-[#526056]">
                  <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ສາຂາ' : 'Branch'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ບິນ' : 'Orders'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຍອດຂາຍ' : 'Net Sales'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຮັບຈິງ' : 'Received'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຄ້າງຮັບ' : 'Due'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ກຳໄລປະມານ' : 'Est. Net'}</th>
                </tr>
              </thead>
              <tbody>
                {branchRows.map((row) => (
                  <tr key={row.branch.id} className="border-b border-[#E5DFD3] last:border-0 hover:bg-[#FAF7F2]/60">
                    <td className="px-4 py-3 font-medium text-[#1A241E]">
                      {lang === 'lo' ? row.branch.nameLo : row.branch.name}
                      <span className="ml-2 text-xs text-[#526056] font-mono-num">{row.branch.code}</span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num">{row.ordersCount}</td>
                    <td className="px-4 py-3 text-right font-mono-num font-semibold">
                      {formatMoney(row.sales, settings.baseCurrency)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-[#15803D]">
                      {formatMoney(row.received, settings.baseCurrency)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-amber-700">
                      {formatMoney(row.due, settings.baseCurrency)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num font-semibold">
                      {formatMoney(row.estNet, settings.baseCurrency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Low Stock & Expiry Alerts */}
        <div className="bg-white border border-[#E5DFD3] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#1A241E] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>{lang === 'lo' ? 'ແຈ້ງເຕືອນສາງ & ໝົດອາຍຸ' : 'Stock & Expiry Alerts'}</span>
            </h2>
            <button
              type="button"
              onClick={() => setActiveView('inventory')}
              className="text-xs font-semibold text-[#14532D] hover:underline cursor-pointer"
            >
              {lang === 'lo' ? 'ເບິ່ງສາງ' : 'Inventory'}
            </button>
          </div>

          {lowStockItems.length === 0 && expiringSoonBatches.length === 0 ? (
            <p className="text-xs text-[#526056]">
              {lang === 'lo' ? 'ວັດຖຸດິບທຸກລາຍການຢູ່ໃນລະດັບປົກກະຕິ.' : 'All ingredients are above minimum threshold.'}
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              {lowStockItems.slice(0, 5).map((ing) => {
                const qty =
                  selectedBranchId === 'all'
                    ? Object.values(ing.branchStocks).reduce((a, b) => a + b, 0)
                    : ing.branchStocks[selectedBranchId] || 0;
                return (
                  <div key={ing.id} className="flex items-center justify-between py-2 border-b border-[#E5DFD3] last:border-0">
                    <span className="font-medium text-[#1A241E]">{lang === 'lo' ? ing.nameLo : ing.name}</span>
                    <span className="font-mono-num text-red-700 font-semibold">
                      {lang === 'lo' ? 'ໃກ້ໝົດ:' : 'Low:'} {qty.toLocaleString()} {ing.baseUnit}
                    </span>
                  </div>
                );
              })}

              {expiringSoonBatches.slice(0, 4).map((b, idx) => (
                <div key={idx} className="flex items-center justify-between py-2 border-b border-[#E5DFD3] last:border-0">
                  <span className="font-medium text-[#1A241E]">{b.ingName}</span>
                  <span className="font-mono-num text-amber-700 font-semibold">
                    {lang === 'lo' ? 'ໝົດອາຍຸ' : 'Exp'} {b.expiryDate}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
