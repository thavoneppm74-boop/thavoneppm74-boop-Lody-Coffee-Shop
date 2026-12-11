import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  CreditCard,
  Download,
  Lock,
  PackagePlus,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  Unlock,
  Wallet,
  X,
} from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import { Account, CashShift, CurrencyCode, Expense, ExpenseCategory, Order } from '../types/cafe';
import { convertFromBase, DEFAULT_EXCHANGE_RATES, formatMoney } from '../utils/cafeMath';
import { tr } from '../constants/i18n';
import { downloadCsv, formatDateYYYYMMDD, timestampToMs } from '../utils/csvHelper';
import { syncEnFromLo } from '../utils/laoAutoFill';
import { DraggableModal } from './DraggableModal';
import { FormattedNumberInput } from './FormattedNumberInput';
import { ConfirmModal } from './ConfirmModal';
import { PrintModal } from './PrintModal';
import { ManagerPinModal } from './ManagerPinModal';

const EXPENSE_CAT_LABELS: Record<ExpenseCategory, { lo: string; en: string }> = {
  ingredients: { lo: 'ຊື້ວັດຖຸດິບ', en: 'Ingredients' },
  payroll: { lo: 'ເງິນເດືອນ', en: 'Payroll' },
  rent: { lo: 'ຄ່າເຊົ່າ', en: 'Rent' },
  electricity: { lo: 'ຄ່າໄຟ', en: 'Electricity' },
  water: { lo: 'ຄ່ານ້ຳ', en: 'Water' },
  internet: { lo: 'ຄ່າອິນເຕີເນັດ', en: 'Internet' },
  repair: { lo: 'ສ້ອມແປງ', en: 'Repairs' },
  marketing: { lo: 'ໂຄສະນາ', en: 'Marketing' },
  other: { lo: 'ອື່ນໆ', en: 'Other' },
};

const ACCOUNT_TYPE_LABELS: Record<Account['type'], { lo: string; en: string }> = {
  cash_drawer: { lo: 'ລິ້ນຊັກເງິນສົດ', en: 'Cash Drawer' },
  bank: { lo: 'ບັນຊີທະນາຄານ', en: 'Bank Account' },
  qr: { lo: 'QR / OnePay', en: 'QR Wallet' },
  petty_cash: { lo: 'ເງິນສົດຍ່ອຍ', en: 'Petty Cash' },
};

export const FinanceView: React.FC = () => {
  const {
    language,
    userProfile,
    activeBranchId,
    settings,
    displayCurrency,
    accounts,
    orders,
    payments,
    cashShifts,
    expenses,
    ingredients,
    employees,
    staffUsers,
    hasPermission,
    openCashShift,
    closeCashShift,
    updateCashShift,
    deleteCashShift,
    createExpense,
    updateExpense,
    deleteExpense,
    saveAccount,
    deleteAccount,
    recordCreditRepayment,
    voidCompletedOrder,
  } = useCafe();

  const isOwner = userProfile?.role === 'owner';
  const canEditFinance = isOwner || hasPermission('finance', 'edit');
  const canCreateFinance = isOwner || hasPermission('finance', 'create');
  const canDeleteFinance = isOwner || hasPermission('finance', 'delete');

  const [financeTab, setFinanceTab] = useState<'overview' | 'credit'>('overview');
  const [creditSearch, setCreditSearch] = useState('');
  const [showSettledCredit, setShowSettledCredit] = useState(false);

  // Credit repayment modal state
  const [repayOrder, setRepayOrder] = useState<Order | null>(null);
  const [repayMethod, setRepayMethod] = useState<'cash' | 'qr' | 'bank_transfer'>('cash');
  const [repayCurrency, setRepayCurrency] = useState<CurrencyCode>('LAK');
  const [repayAccountId, setRepayAccountId] = useState('');
  const [repayAmount, setRepayAmount] = useState(0);
  const [repayCashTendered, setRepayCashTendered] = useState(0);
  const [repayRef, setRepayRef] = useState('');
  const [repayNote, setRepayNote] = useState('');
  const [repaySubmitting, setRepaySubmitting] = useState(false);

  // Print & Void modal state for credit bills
  const [printCreditOrder, setPrintCreditOrder] = useState<Order | null>(null);
  const [voidTargetOrder, setVoidTargetOrder] = useState<Order | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voidSubmitting, setVoidSubmitting] = useState(false);
  const [pinModal, setPinModal] = useState<{
    open: boolean;
    label: string;
    onVerified: () => void;
  }>({ open: false, label: '', onVerified: () => {} });

  const [notice, setNotice] = useState<string | null>(null);
  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3000);
  };

  // Expense modal state
  const [expModalOpen, setExpModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [expCat, setExpCat] = useState<Expense['category']>('ingredients');
  const [expDesc, setExpDesc] = useState('');
  const [expAmt, setExpAmt] = useState(50000);
  const [expCurrency, setExpCurrency] = useState<CurrencyCode>('LAK');
  const [expAccountId, setExpAccountId] = useState('');
  const [expPaidDate, setExpPaidDate] = useState(new Date().toISOString().slice(0, 10));
  const [expPaidBy, setExpPaidBy] = useState(userProfile?.displayName || '');
  const [expIngredientId, setExpIngredientId] = useState('');
  const [expPurchaseQty, setExpPurchaseQty] = useState(1);
  const [expUsePurchaseUnit, setExpUsePurchaseUnit] = useState(false);

  // Expense filters
  const [filterDate, setFilterDate] = useState('');
  const [filterMonth, setFilterMonth] = useState('');
  const [filterCat, setFilterCat] = useState<'all' | ExpenseCategory>('all');
  const [filterSearch, setFilterSearch] = useState('');

  // Account modal state
  const [accModalOpen, setAccModalOpen] = useState(false);
  const [editingAcc, setEditingAcc] = useState<Account | null>(null);
  const [accNameLo, setAccNameLo] = useState('');
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<Account['type']>('cash_drawer');
  const [accCurrency, setAccCurrency] = useState<CurrencyCode>('LAK');
  const [accOpening, setAccOpening] = useState(0);

  // Shift modals
  const [shiftModalOpen, setShiftModalOpen] = useState(false);
  const [shiftAccId, setShiftAccId] = useState('');
  const [openingFloat, setOpeningFloat] = useState(500000);
  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [countedCash, setCountedCash] = useState(0);

  // Edit Shift modal state
  const [editingShift, setEditingShift] = useState<CashShift | null>(null);
  const [editShiftDate, setEditShiftDate] = useState('');
  const [editShiftOpenedBy, setEditShiftOpenedBy] = useState('');
  const [editShiftClosedBy, setEditShiftClosedBy] = useState('');
  const [editShiftOpening, setEditShiftOpening] = useState(0);
  const [editShiftExpected, setEditShiftExpected] = useState(0);
  const [editShiftCounted, setEditShiftCounted] = useState(0);

  // Delete confirmation
  const [deleteConfirm, setDeleteConfirm] = useState<
    | { kind: 'expense'; item: Expense }
    | { kind: 'account'; item: Account }
    | { kind: 'shift'; item: CashShift }
    | null
  >(null);

  const rates = settings?.exchangeRates || DEFAULT_EXCHANGE_RATES;
  const baseCurrency = settings?.baseCurrency || 'LAK';
  const formatDisp = (amt: number, cur: CurrencyCode = baseCurrency) =>
    formatMoney(convertFromBase(amt, displayCurrency, rates, cur), displayCurrency);

  const branchAccounts = useMemo(
    () => accounts.filter((a) => a.branchId === activeBranchId),
    [accounts, activeBranchId]
  );

  const branchPayments = useMemo(
    () => payments.filter((p) => p.branchId === activeBranchId && p.status === 'verified'),
    [payments, activeBranchId]
  );

  const branchExpenses = useMemo(
    () =>
      expenses
        .filter((e) => e.branchId === activeBranchId)
        .slice()
        .sort((a, b) => {
          const d = (b.paidDate || '').localeCompare(a.paidDate || '');
          if (d !== 0) return d;
          return timestampToMs(b.createdAt) - timestampToMs(a.createdAt);
        }),
    [expenses, activeBranchId]
  );

  const branchShifts = useMemo(
    () =>
      cashShifts
        .filter((s) => s.branchId === activeBranchId)
        .slice()
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
          return timestampToMs(b.openedAt) - timestampToMs(a.openedAt);
        }),
    [cashShifts, activeBranchId]
  );

  const openShift = useMemo(
    () => branchShifts.find((s) => s.status === 'open') || null,
    [branchShifts]
  );

  const payerSuggestions = useMemo(() => {
    const set = new Set<string>();
    if (userProfile?.displayName) set.add(userProfile.displayName);
    for (const e of employees) if (e.name) set.add(e.name);
    for (const u of staffUsers) if (u.displayName) set.add(u.displayName);
    return Array.from(set);
  }, [userProfile, employees, staffUsers]);

  // Compute per-account breakdown: Opening + Sales In - Expenses Out = Remaining
  const accountStats = useMemo(() => {
    const map = new Map<
      string,
      { opening: number; salesIn: number; expOut: number; totalIn: number; remaining: number }
    >();
    for (const acc of branchAccounts) {
      let salesIn = 0;
      for (const p of branchPayments) {
        if (p.accountId !== acc.id) continue;
        salesIn +=
          p.currency === acc.currency
            ? p.amount
            : convertFromBase(p.baseAmount, acc.currency, rates, baseCurrency);
      }
      let expOut = 0;
      for (const ex of branchExpenses) {
        if (ex.accountId !== acc.id) continue;
        expOut +=
          ex.currency === acc.currency
            ? ex.amount
            : convertFromBase(ex.baseAmount, acc.currency, rates, baseCurrency);
      }
      const opening =
        acc.openingBalance !== undefined ? acc.openingBalance : acc.balance - salesIn + expOut;
      const totalIn = opening + salesIn;
      const remaining = totalIn - expOut;
      map.set(acc.id, {
        opening,
        salesIn,
        expOut,
        totalIn,
        remaining,
      });
    }
    return map;
  }, [branchAccounts, branchPayments, branchExpenses, baseCurrency, rates]);

  const filteredExpenses = useMemo(() => {
    const q = filterSearch.trim().toLowerCase();
    return branchExpenses.filter((e) => {
      if (filterCat !== 'all' && e.category !== filterCat) return false;
      const d = e.paidDate || formatDateYYYYMMDD(timestampToMs(e.createdAt));
      if (filterDate && d !== filterDate) return false;
      if (!filterDate && filterMonth && !d.startsWith(filterMonth)) return false;
      if (q) {
        const hit =
          e.description.toLowerCase().includes(q) ||
          (e.paidByName || '').toLowerCase().includes(q) ||
          (e.ingredientName || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [branchExpenses, filterCat, filterDate, filterMonth, filterSearch]);

  const filteredExpensesBaseTotal = useMemo(
    () => filteredExpenses.reduce((s, e) => s + (e.baseAmount || 0), 0),
    [filteredExpenses]
  );

  // Selected ingredient helper inside expense modal
  const selectedIngredient = useMemo(
    () => ingredients.find((i) => i.id === expIngredientId) || null,
    [ingredients, expIngredientId]
  );
  const computedStockBaseQty = useMemo(() => {
    if (!selectedIngredient || expPurchaseQty <= 0) return 0;
    return expUsePurchaseUnit
      ? Math.round(expPurchaseQty * (selectedIngredient.conversionFactor || 1) * 100) / 100
      : expPurchaseQty;
  }, [selectedIngredient, expPurchaseQty, expUsePurchaseUnit]);

  const openAddAccount = () => {
    setEditingAcc(null);
    setAccNameLo('');
    setAccName('');
    setAccType('cash_drawer');
    setAccCurrency('LAK');
    setAccOpening(0);
    setAccModalOpen(true);
  };

  const openEditAccount = (acc: Account) => {
    setEditingAcc(acc);
    setAccNameLo(acc.nameLo);
    setAccName(acc.name);
    setAccType(acc.type);
    setAccCurrency(acc.currency);
    const st = accountStats.get(acc.id);
    setAccOpening(acc.openingBalance !== undefined ? acc.openingBalance : st?.opening ?? acc.balance);
    setAccModalOpen(true);
  };

  const editingAccStats = editingAcc ? accountStats.get(editingAcc.id) : undefined;
  const computedEditingAccBalance = editingAcc
    ? accOpening + (editingAccStats?.salesIn || 0) - (editingAccStats?.expOut || 0)
    : accOpening;

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accNameLo.trim() && !accName.trim()) return;
    await saveAccount({
      id: editingAcc?.id,
      branchId: activeBranchId,
      nameLo: accNameLo.trim() || accName.trim(),
      name: accName.trim() || accNameLo.trim(),
      type: accType,
      currency: accCurrency,
      openingBalance: accOpening,
      balance: computedEditingAccBalance,
    });
    setAccModalOpen(false);
    showNotice(tr(language, 'ບັນທຶກບັນຊີສຳເລັດ!', 'Account saved!'));
  };

  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    const cashAcc =
      branchAccounts.find((a) => a.id === shiftAccId) ||
      branchAccounts.find((a) => a.type === 'cash_drawer') ||
      branchAccounts[0];
    if (!cashAcc) return;
    await openCashShift(activeBranchId, cashAcc.id, openingFloat);
    setShiftModalOpen(false);
    showNotice(tr(language, 'ເປີດກະເງິນສົດສຳເລັດ!', 'Shift opened!'));
  };

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!openShift) return;
    await closeCashShift(openShift.id, countedCash);
    setCloseModalOpen(false);
    showNotice(tr(language, 'ປິດກະ ແລະ ບັນທຶກການສົມທຽບຍອດສຳເລັດ!', 'Shift closed & reconciled!'));
  };

  const openEditShiftModal = (shift: CashShift) => {
    setEditingShift(shift);
    setEditShiftDate(shift.shiftDate || formatDateYYYYMMDD(timestampToMs(shift.openedAt)));
    setEditShiftOpenedBy(shift.openedByName || '');
    setEditShiftClosedBy(shift.closedByName || '');
    setEditShiftOpening(shift.openingFloat || 0);
    setEditShiftExpected(shift.expectedCash || 0);
    setEditShiftCounted(shift.countedCash ?? 0);
  };

  const handleSaveEditedShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingShift) return;
    await updateCashShift(editingShift.id, {
      shiftDate: editShiftDate,
      openedByName: editShiftOpenedBy.trim() || editingShift.openedByName,
      closedByName: editShiftClosedBy.trim(),
      openingFloat: editShiftOpening,
      expectedCash: editShiftExpected,
      countedCash: editingShift.status === 'closed' ? editShiftCounted : undefined,
    });
    setEditingShift(null);
    showNotice(tr(language, 'ແກ້ໄຂຂໍ້ມູນກະເງິນສົດສຳເລັດ!', 'Cash shift updated!'));
  };

  const openExpenseModal = () => {
    setEditingExpense(null);
    setExpAccountId(branchAccounts[0]?.id || '');
    setExpCat('ingredients');
    setExpDesc('');
    setExpAmt(50000);
    setExpCurrency(branchAccounts[0]?.currency || 'LAK');
    setExpPaidDate(new Date().toISOString().slice(0, 10));
    setExpPaidBy(userProfile?.displayName || '');
    setExpIngredientId('');
    setExpPurchaseQty(1);
    setExpUsePurchaseUnit(false);
    setExpModalOpen(true);
  };

  const openEditExpenseModal = (ex: Expense) => {
    setEditingExpense(ex);
    setExpAccountId(ex.accountId || branchAccounts[0]?.id || '');
    setExpCat(ex.category);
    setExpDesc(ex.description);
    setExpAmt(ex.amount);
    setExpCurrency(ex.currency);
    setExpPaidDate(ex.paidDate || formatDateYYYYMMDD(timestampToMs(ex.createdAt)));
    setExpPaidBy(ex.paidByName || '');
    setExpIngredientId(ex.ingredientId || '');
    setExpPurchaseQty(ex.purchaseQty || 1);
    setExpUsePurchaseUnit(false);
    setExpModalOpen(true);
  };

  const handleSubmitExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const accId = expAccountId || branchAccounts[0]?.id;
    if (!accId || !expDesc.trim()) return;

    if (editingExpense) {
      await updateExpense(editingExpense.id, {
        category: expCat,
        description: expDesc.trim(),
        amount: expAmt,
        currency: expCurrency,
        accountId: accId,
        paidDate: expPaidDate,
        paidByName: expPaidBy.trim() || undefined,
      });
      setExpModalOpen(false);
      setEditingExpense(null);
      showNotice(tr(language, 'ແກ້ໄຂລາຍຈ່າຍ & ປັບຍອດບັນຊີສຳເລັດ!', 'Expense updated & account synced!'));
      return;
    }

    const isLinked = expCat === 'ingredients' && Boolean(selectedIngredient) && computedStockBaseQty > 0;
    await createExpense({
      branchId: activeBranchId,
      category: expCat,
      description: expDesc.trim(),
      amount: expAmt,
      currency: expCurrency,
      accountId: accId,
      paidDate: expPaidDate,
      paidByName: expPaidBy.trim() || undefined,
      ingredientId: isLinked ? selectedIngredient?.id : undefined,
      purchaseQty: isLinked ? expPurchaseQty : undefined,
      purchaseUnit: isLinked
        ? expUsePurchaseUnit
          ? selectedIngredient?.purchaseUnit
          : selectedIngredient?.baseUnit
        : undefined,
      stockAddBaseQty: isLinked ? computedStockBaseQty : undefined,
    });
    setExpModalOpen(false);
    showNotice(
      isLinked && selectedIngredient
        ? tr(
            language,
            `ບັນທຶກລາຍຈ່າຍ & ເພີ່ມ "${selectedIngredient.nameLo}" +${computedStockBaseQty.toLocaleString('en-US')} ${selectedIngredient.baseUnit} ເຂົ້າສະຕ໋ອກແລ້ວ!`,
            `Expense saved & added +${computedStockBaseQty} ${selectedIngredient.baseUnit} to stock!`
          )
        : tr(language, 'ບັນທຶກລາຍຈ່າຍສຳເລັດ!', 'Expense saved!')
    );
  };

  const handleExportExpensesCsv = () => {
    const headers = ['no', 'paidDate', 'category', 'description', 'ingredient', 'qty', 'unit', 'paidBy', 'account', 'amount', 'currency', 'baseAmount'];
    const rows = filteredExpenses.map((ex, idx) => {
      const acc = branchAccounts.find((a) => a.id === ex.accountId);
      return [
        idx + 1,
        ex.paidDate || '',
        ex.category,
        ex.description,
        ex.ingredientName || '',
        ex.purchaseQty || '',
        ex.purchaseUnit || '',
        ex.paidByName || '',
        acc ? acc.nameLo : ex.accountId,
        ex.amount,
        ex.currency,
        ex.baseAmount,
      ];
    });
    downloadCsv(`expenses_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  const handleExportAccountsCsv = () => {
    const headers = [
      '#',
      tr(language, 'ຊື່ບັນຊີ (LA)', 'Account (LA)'),
      tr(language, 'ຊື່ບັນຊີ (EN)', 'Account (EN)'),
      tr(language, 'ປະເພດ', 'Type'),
      tr(language, 'ສະກຸນເງິນ', 'Currency'),
      tr(language, 'ເງິນຕົ້ນ', 'Opening'),
      tr(language, 'ລາຍຮັບ (+)', 'Sales In'),
      tr(language, 'ລາຍຈ່າຍ (-)', 'Expenses Out'),
      tr(language, 'ຍອດຄົງເຫຼືອ', 'Remaining'),
    ];
    const rows = branchAccounts.map((acc, idx) => {
      const st = accountStats.get(acc.id) || {
        opening: acc.openingBalance ?? acc.balance,
        salesIn: 0,
        expOut: 0,
        totalIn: acc.openingBalance ?? acc.balance,
        remaining: acc.balance,
      };
      return [
        idx + 1,
        acc.nameLo,
        acc.name,
        ACCOUNT_TYPE_LABELS[acc.type][language],
        acc.currency,
        Math.round(st.opening),
        Math.round(st.salesIn),
        Math.round(st.expOut),
        Math.round(st.remaining),
      ];
    });
    downloadCsv(`accounts_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  const handleExportShiftsCsv = () => {
    const headers = [
      '#',
      tr(language, 'ວັນທີ', 'Date'),
      tr(language, 'ບັນຊີ', 'Account'),
      tr(language, 'ຜູ້ເປີດກະ', 'Opened By'),
      tr(language, 'ຜູ້ປິດກະ', 'Closed By'),
      `${tr(language, 'ເງິນຕັ້ງຕົ້ນ', 'Opening')} (${baseCurrency})`,
      `${tr(language, 'ຍອດຄາດໝາຍ', 'Expected')} (${baseCurrency})`,
      `${tr(language, 'ນັບໄດ້ຈິງ', 'Counted')} (${baseCurrency})`,
      `${tr(language, 'ສ່ວນຕ່າງ', 'Variance')} (${baseCurrency})`,
      tr(language, 'ສະຖານະ', 'Status'),
    ];
    const rows = branchShifts.map((s, idx) => {
      const acc = branchAccounts.find((a) => a.id === s.accountId);
      return [
        idx + 1,
        s.shiftDate || formatDateYYYYMMDD(timestampToMs(s.openedAt)),
        acc ? (language === 'lo' ? acc.nameLo : acc.name) : s.accountId,
        s.openedByName,
        s.closedByName || '',
        Math.round(s.openingFloat),
        Math.round(s.expectedCash),
        s.status === 'closed' ? Math.round(s.countedCash ?? 0) : '',
        s.status === 'closed' ? Math.round(s.variance ?? 0) : '',
        s.status === 'open' ? tr(language, 'ກຳລັງເປີດ', 'Open') : tr(language, 'ປິດແລ້ວ', 'Closed'),
      ];
    });
    downloadCsv(`cash_shifts_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  const todayStr = new Date().toISOString().slice(0, 10);

  // Credit / Accounts Receivable (AR) orders
  const unpaidCreditOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.branchId === activeBranchId &&
          o.status === 'completed' &&
          (o.paymentStatus === 'credit' || o.paymentStatus === 'partial') &&
          (o.dueAmount || 0) > 0
      ),
    [orders, activeBranchId]
  );

  const creditKpis = useMemo(() => {
    let totalDue = 0;
    let overdueCount = 0;
    for (const o of unpaidCreditOrders) {
      totalDue += o.dueAmount || 0;
      if (o.creditDueDate && o.creditDueDate < todayStr) overdueCount += 1;
    }
    return {
      totalDue,
      unpaidCount: unpaidCreditOrders.length,
      overdueCount,
    };
  }, [unpaidCreditOrders, todayStr]);

  const filteredCreditOrders = useMemo(() => {
    const q = creditSearch.trim().toLowerCase();
    const list = orders.filter((o) => {
      if (o.branchId !== activeBranchId || o.status !== 'completed') return false;
      const isUnpaid =
        (o.paymentStatus === 'credit' || o.paymentStatus === 'partial') && (o.dueAmount || 0) > 0;
      const isSettledCredit = Boolean(o.isCredit) && (o.dueAmount || 0) <= 0;
      if (showSettledCredit) {
        if (!isUnpaid && !isSettledCredit) return false;
      } else {
        if (!isUnpaid) return false;
      }
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        (o.customerName || '').toLowerCase().includes(q) ||
        (o.memberName || '').toLowerCase().includes(q) ||
        (o.customerPhone || '').toLowerCase().includes(q) ||
        (o.tableName || '').toLowerCase().includes(q) ||
        (o.creditNote || '').toLowerCase().includes(q) ||
        (o.note || '').toLowerCase().includes(q)
      );
    });
    return list.slice().sort((a, b) => {
      const aUnpaid = (a.dueAmount || 0) > 0;
      const bUnpaid = (b.dueAmount || 0) > 0;
      if (aUnpaid !== bUnpaid) return aUnpaid ? -1 : 1;
      const aOver = aUnpaid && Boolean(a.creditDueDate && a.creditDueDate < todayStr);
      const bOver = bUnpaid && Boolean(b.creditDueDate && b.creditDueDate < todayStr);
      if (aOver !== bOver) return aOver ? -1 : 1;
      return (
        (b.openedAtMs || timestampToMs(b.createdAt)) -
        (a.openedAtMs || timestampToMs(a.createdAt))
      );
    });
  }, [orders, activeBranchId, showSettledCredit, creditSearch, todayStr]);

  const openRepayModal = (ord: Order) => {
    setRepayOrder(ord);
    setRepayMethod('cash');
    setRepayCurrency(baseCurrency);
    const defaultAcc =
      branchAccounts.find((a) => a.type === 'cash_drawer' && a.currency === baseCurrency) ||
      branchAccounts.find((a) => a.type === 'cash_drawer') ||
      branchAccounts[0];
    setRepayAccountId(defaultAcc?.id || '');
    const due = Math.max(0, Math.round(ord.dueAmount || 0));
    setRepayAmount(due);
    setRepayCashTendered(due);
    setRepayRef('');
    setRepayNote('');
  };

  const handleRepayCurrencyChange = (nextCur: CurrencyCode) => {
    setRepayCurrency(nextCur);
    if (repayOrder) {
      const converted = convertFromBase(repayOrder.dueAmount || 0, nextCur, rates, baseCurrency);
      const rounded = nextCur === 'USD' ? Math.round(converted * 100) / 100 : Math.round(converted);
      setRepayAmount(rounded);
      setRepayCashTendered(rounded);
    }
    const matchingAcc = branchAccounts.find((a) => a.currency === nextCur);
    if (matchingAcc) setRepayAccountId(matchingAcc.id);
  };

  const handleConfirmRepayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repayOrder || repayAmount <= 0) return;
    const accId = repayAccountId || branchAccounts[0]?.id;
    if (!accId) return;
    setRepaySubmitting(true);
    try {
      await recordCreditRepayment({
        orderId: repayOrder.id,
        accountId: accId,
        method: repayMethod,
        currency: repayCurrency,
        amountPaid: repayAmount,
        cashTendered: repayMethod === 'cash' && repayCashTendered >= repayAmount ? repayCashTendered : undefined,
        reference: repayRef.trim() || undefined,
        note: repayNote.trim() || undefined,
      });
      setRepayOrder(null);
      showNotice(
        tr(
          language,
          `ຮັບຊຳລະໜີ້ ${repayOrder.orderNumber} ຈຳນວນ ${formatMoney(repayAmount, repayCurrency)} ສຳເລັດ!`,
          `Recorded repayment of ${formatMoney(repayAmount, repayCurrency)} for ${repayOrder.orderNumber}!`
        )
      );
    } finally {
      setRepaySubmitting(false);
    }
  };

  const requestVoidOrder = (ord: Order) => {
    const pinCfg = settings?.managerPinConfig;
    const needsPin = Boolean(pinCfg?.enabled && pinCfg?.requireForVoid && pinCfg?.pinHash);
    const proceed = () => {
      setVoidTargetOrder(ord);
      setVoidReason('');
    };
    if (needsPin) {
      setPinModal({
        open: true,
        label: tr(language, `ຍົກເລີກບິນ (Void) ${ord.orderNumber}`, `Void Bill ${ord.orderNumber}`),
        onVerified: proceed,
      });
    } else {
      proceed();
    }
  };

  const handleConfirmVoidOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidTargetOrder || !voidReason.trim()) return;
    setVoidSubmitting(true);
    try {
      await voidCompletedOrder(voidTargetOrder.id, voidReason.trim());
      showNotice(
        tr(
          language,
          `ຍົກເລີກບິນ ${voidTargetOrder.orderNumber} (Void) ສຳເລັດ!`,
          `Bill ${voidTargetOrder.orderNumber} voided!`
        )
      );
      setVoidTargetOrder(null);
      setVoidReason('');
    } finally {
      setVoidSubmitting(false);
    }
  };

  const handleExportCreditCsv = () => {
    const headers = [
      '#',
      tr(language, 'ເລກບິນ', 'Order #'),
      tr(language, 'ວັນທີ', 'Date'),
      tr(language, 'ລູກຄ້າ', 'Customer'),
      tr(language, 'ເບີໂທ', 'Phone'),
      tr(language, 'ໂຕະ', 'Table'),
      tr(language, 'ກຳນົດຊຳລະ', 'Due Date'),
      `${tr(language, 'ຍອດລວມ', 'Net Total')} (${baseCurrency})`,
      `${tr(language, 'ຈ່າຍແລ້ວ', 'Paid')} (${baseCurrency})`,
      `${tr(language, 'ຄ້າງຊຳລະ', 'Due')} (${baseCurrency})`,
      tr(language, 'ສະຖານະ', 'Status'),
      tr(language, 'ໝາຍເຫດ', 'Note'),
    ];
    const rows = filteredCreditOrders.map((o, idx) => [
      idx + 1,
      o.orderNumber,
      formatDateYYYYMMDD(o.openedAtMs || timestampToMs(o.createdAt)),
      o.customerName || o.memberName || '',
      o.customerPhone || '',
      o.tableName || o.orderType,
      o.creditDueDate || '',
      Math.round(o.netTotal || 0),
      Math.round(o.paidAmount || 0),
      Math.round(o.dueAmount || 0),
      (o.dueAmount || 0) <= 0
        ? tr(language, 'ຊຳລະຄົບແລ້ວ', 'Settled')
        : o.creditDueDate && o.creditDueDate < todayStr
          ? tr(language, 'ເກີນກຳນົດ', 'Overdue')
          : o.paymentStatus === 'partial'
            ? tr(language, 'ຈ່າຍບາງສ່ວນ', 'Partial')
            : tr(language, 'ຕິດໜີ້', 'Credit'),
      o.creditNote || o.note || '',
    ]);
    downloadCsv(`credit_ar_${todayStr}.csv`, headers, rows);
  };

  const todaySalesBase = useMemo(
    () =>
      branchPayments
        .filter((p) => formatDateYYYYMMDD(timestampToMs(p.createdAt)) === todayStr)
        .reduce((s, p) => s + (p.baseAmount || 0), 0),
    [branchPayments, todayStr]
  );
  const todayExpBase = useMemo(
    () =>
      branchExpenses
        .filter((e) => (e.paidDate || formatDateYYYYMMDD(timestampToMs(e.createdAt))) === todayStr)
        .reduce((s, e) => s + (e.baseAmount || 0), 0),
    [branchExpenses, todayStr]
  );

  return (
    <div className="space-y-5">
      {notice && (
        <div className="bg-[#14532D] text-white px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Top Section Tab Switcher */}
      <div className="bg-white border border-[#E5DFD3] rounded-2xl p-2.5 flex flex-nowrap items-center gap-2 overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setFinanceTab('overview')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
            financeTab === 'overview'
              ? 'bg-[#14532D] text-white shadow-xs'
              : 'bg-[#FAF7F2] text-[#4B554E] border border-[#E5DFD3] hover:bg-[#EFE9DD]'
          }`}
        >
          <Wallet className="w-3.5 h-3.5" />
          {tr(language, 'ບັນຊີ, ກະ & ລາຍຈ່າຍ', 'Accounts, Shifts & Expenses')}
        </button>
        <button
          type="button"
          onClick={() => setFinanceTab('credit')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
            financeTab === 'credit'
              ? 'bg-[#B45309] text-white shadow-xs'
              : 'bg-[#FAF7F2] text-[#4B554E] border border-[#E5DFD3] hover:bg-[#EFE9DD]'
          }`}
        >
          <CreditCard className="w-3.5 h-3.5" />
          <span>{tr(language, 'ໜີ້ຄ້າງຊຳລະ (ຕິດໜີ້)', 'Credit / AR')}</span>
          {creditKpis.unpaidCount > 0 && (
            <span
              className={`ml-0.5 px-1.5 py-0.5 rounded-md font-mono-num text-[10px] font-bold ${
                financeTab === 'credit'
                  ? 'bg-white/25 text-white'
                  : creditKpis.overdueCount > 0
                    ? 'bg-red-600 text-white'
                    : 'bg-[#B45309] text-white'
              }`}
            >
              {creditKpis.unpaidCount}
            </span>
          )}
        </button>
      </div>

      {financeTab === 'credit' && (
        <div className="space-y-4">
          {/* Credit KPIs */}
          <div className="grid grid-cols-3 gap-3.5">
            <div className="bg-white border border-amber-200 rounded-2xl p-4">
              <div className="text-xs font-semibold text-[#6B756D]">
                {tr(language, 'ຍອດໜີ້ຄ້າງຊຳລະລວມ', 'Total Outstanding Debt')}
              </div>
              <div className="font-mono-num text-2xl font-bold text-[#B45309] mt-1">
                {formatDisp(creditKpis.totalDue)}
              </div>
              <div className="text-[11px] text-[#6B756D] mt-0.5">
                {tr(language, 'ສະເພາະສາຂາປັດຈຸບັນ', 'Active branch balance due')}
              </div>
            </div>
            <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4">
              <div className="text-xs font-semibold text-[#6B756D]">
                {tr(language, 'ຈຳນວນບິນຄ້າງຊຳລະ', 'Unpaid Credit Bills')}
              </div>
              <div className="font-mono-num text-2xl font-bold text-[#1A241E] mt-1">
                {creditKpis.unpaidCount}{' '}
                <span className="text-xs font-sans font-semibold text-[#6B756D]">
                  {tr(language, 'ບິນ', 'bills')}
                </span>
              </div>
              <div className="text-[11px] text-[#6B756D] mt-0.5">
                {tr(language, 'ລວມທັງບິນຈ່າຍບາງສ່ວນ', 'Includes partial deposits')}
              </div>
            </div>
            <div className="bg-white border border-red-200 rounded-2xl p-4">
              <div className="text-xs font-semibold text-[#6B756D] flex items-center gap-1">
                {creditKpis.overdueCount > 0 && <AlertTriangle className="w-3.5 h-3.5 text-red-600" />}
                {tr(language, 'ເກີນກຳນົດຊຳລະ', 'Overdue Bills')}
              </div>
              <div
                className={`font-mono-num text-2xl font-bold mt-1 ${
                  creditKpis.overdueCount > 0 ? 'text-red-700' : 'text-[#14532D]'
                }`}
              >
                {creditKpis.overdueCount}{' '}
                <span className="text-xs font-sans font-semibold text-[#6B756D]">
                  {tr(language, 'ບິນ', 'bills')}
                </span>
              </div>
              <div className="text-[11px] text-[#6B756D] mt-0.5">
                {tr(language, `ກ່ອນວັນທີ ${todayStr}`, `Due before ${todayStr}`)}
              </div>
            </div>
          </div>

          {/* Credit Table Card */}
          <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-nowrap items-center justify-between gap-3 overflow-x-auto no-scrollbar">
              <div className="relative flex-1 min-w-[200px] max-w-md">
                <Search className="w-4 h-4 text-[#6B756D] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={creditSearch}
                  onChange={(e) => setCreditSearch(e.target.value)}
                  placeholder={tr(
                    language,
                    'ຄົ້ນຫາເລກບິນ, ຊື່ລູກຄ້າ, ເບີໂທ, ໂຕະ...',
                    'Search order #, customer, phone...'
                  )}
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] text-xs"
                />
              </div>

              <div className="flex flex-nowrap items-center gap-3 shrink-0">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#3E4740] whitespace-nowrap cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showSettledCredit}
                    onChange={(e) => setShowSettledCredit(e.target.checked)}
                    className="w-3.5 h-3.5 accent-[#14532D] cursor-pointer"
                  />
                  {tr(language, 'ລວມບິນທີ່ຊຳລະຄົບແລ້ວ', 'Show settled')}
                </label>
                <button
                  type="button"
                  onClick={handleExportCreditCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E5DFD3] bg-white text-xs font-bold text-[#3E4740] hover:bg-[#FAF7F2] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {tr(language, 'ສົ່ງອອກ CSV', 'Export CSV')}
                </button>
              </div>
            </div>

            {filteredCreditOrders.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#6B756D]">
                {tr(language, 'ບໍ່ມີບິນໜີ້ຄ້າງຊຳລະ', 'No credit bills found')}
              </div>
            ) : (
              <div className="overflow-x-auto border border-[#E5DFD3] rounded-xl">
                <table className="w-full text-xs text-left min-w-[780px]">
                  <thead className="bg-[#FAF7F2] text-[#5C665E] border-b border-[#E5DFD3]">
                    <tr>
                      <th className="px-3 py-2.5 w-8">#</th>
                      <th className="px-3 py-2.5">{tr(language, 'ເລກບິນ / ວັນທີ', 'Bill / Date')}</th>
                      <th className="px-3 py-2.5">{tr(language, 'ລູກຄ້າ / ໂຕະ', 'Customer / Table')}</th>
                      <th className="px-3 py-2.5">{tr(language, 'ກຳນົດຊຳລະ', 'Due Date')}</th>
                      <th className="px-3 py-2.5 text-right">{tr(language, 'ຍອດບິນ', 'Total')}</th>
                      <th className="px-3 py-2.5 text-right">{tr(language, 'ຈ່າຍແລ້ວ', 'Paid')}</th>
                      <th className="px-3 py-2.5 text-right">{tr(language, 'ຄ້າງຊຳລະ', 'Due')}</th>
                      <th className="px-3 py-2.5 text-center">{tr(language, 'ສະຖານະ', 'Status')}</th>
                      <th className="px-3 py-2.5 text-right">{tr(language, 'ຈັດການ', 'Actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0EAE0]">
                    {filteredCreditOrders.map((ord, idx) => {
                      const due = Math.max(0, ord.dueAmount || 0);
                      const isSettled = due <= 0;
                      const isOverdue = !isSettled && Boolean(ord.creditDueDate && ord.creditDueDate < todayStr);
                      const billDate = formatDateYYYYMMDD(
                        ord.openedAtMs || timestampToMs(ord.createdAt)
                      );
                      const custName = ord.customerName || ord.memberName || tr(language, 'ລູກຄ້າທົ່ວໄປ', 'Walk-in');
                      return (
                        <tr
                          key={ord.id}
                          className={isOverdue ? 'bg-red-50/40 hover:bg-red-50/70' : 'hover:bg-[#FAF7F2]/60'}
                        >
                          <td className="px-3 py-2.5 font-mono-num text-[#6B756D]">{idx + 1}</td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <div className="font-mono-num font-bold text-[#1A241E]">{ord.orderNumber}</div>
                            <div className="font-mono-num text-[11px] text-[#6B756D]">{billDate}</div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-semibold text-[#1A241E]">
                              {custName}
                              {ord.customerPhone && (
                                <span className="font-mono-num text-[11px] text-[#5C665E] ml-1.5">
                                  ({ord.customerPhone})
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#6B756D] truncate max-w-[240px]">
                              {ord.tableName ||
                                (ord.orderType === 'takeaway'
                                  ? tr(language, 'ກັບບ້ານ', 'Takeaway')
                                  : ord.orderType === 'delivery'
                                    ? tr(language, 'ຈັດສົ່ງ', 'Delivery')
                                    : tr(language, 'ນັ່ງຮ້ານ', 'Dine-in'))}
                              {ord.creditNote || ord.note ? ` · 📝 ${ord.creditNote || ord.note}` : ''}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 font-mono-num whitespace-nowrap">
                            {ord.creditDueDate ? (
                              <span className={isOverdue ? 'text-red-700 font-bold' : 'text-[#3E4740]'}>
                                {ord.creditDueDate}
                              </span>
                            ) : (
                              <span className="text-[#9A9386]">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono-num text-[#1A241E] whitespace-nowrap">
                            {formatDisp(ord.netTotal || 0)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono-num text-[#14532D] whitespace-nowrap">
                            {formatDisp(ord.paidAmount || 0)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono-num font-bold whitespace-nowrap">
                            <span className={isSettled ? 'text-[#14532D]' : isOverdue ? 'text-red-700' : 'text-[#B45309]'}>
                              {formatDisp(due)}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-center whitespace-nowrap">
                            {isSettled ? (
                              <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[#14532D] font-bold text-[10px]">
                                {tr(language, 'ຊຳລະຄົບ ✓', 'Settled ✓')}
                              </span>
                            ) : isOverdue ? (
                              <span className="px-2 py-0.5 rounded bg-red-100 border border-red-300 text-red-700 font-bold text-[10px]">
                                {tr(language, 'ເກີນກຳນົດ', 'Overdue')}
                              </span>
                            ) : ord.paymentStatus === 'partial' ? (
                              <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-[#B45309] font-bold text-[10px]">
                                {tr(language, 'ຈ່າຍບາງສ່ວນ', 'Partial')}
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-900 font-bold text-[10px]">
                                {tr(language, 'ຕິດໜີ້', 'Credit')}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {!isSettled && (canCreateFinance || canEditFinance) && (
                                <button
                                  type="button"
                                  onClick={() => openRepayModal(ord)}
                                  className="px-2.5 py-1 rounded-lg bg-[#14532D] text-white text-[11px] font-bold hover:bg-[#114224] cursor-pointer"
                                >
                                  {tr(language, 'ຮັບຊຳລະ', 'Repay')}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setPrintCreditOrder(ord)}
                                className="p-1.5 rounded-lg border border-[#E5DFD3] bg-white text-[#3E4740] hover:bg-[#FAF7F2] cursor-pointer"
                                title={tr(language, 'ພິມໃບແຈ້ງໜີ້', 'Print invoice')}
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>
                              {(canDeleteFinance || isOwner) && (
                                <button
                                  type="button"
                                  onClick={() => requestVoidOrder(ord)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-red-200 bg-red-50 text-red-700 text-[11px] font-bold hover:bg-red-100 cursor-pointer"
                                  title={tr(language, 'ຍົກເລີກບິນ (Void)', 'Void bill')}
                                >
                                  <Ban className="w-3 h-3" />
                                  Void
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {financeTab === 'overview' && (
        <>

      {/* Cash Shift Banner */}
      <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4 sm:p-5 flex flex-nowrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs font-bold uppercase tracking-wider text-[#6B756D]">
            {tr(language, 'ກະເງິນສົດໜ້າຮ້ານ', 'Cash Register Shift')} · {todayStr}
          </div>
          {openShift ? (
            <div className="mt-1">
              <div className="text-base font-bold text-[#14532D]">
                {tr(language, 'ກຳລັງເປີດກະ', 'Shift Open')} · {openShift.openedByName}
              </div>
              <div className="text-xs font-mono-num text-[#5C665E] mt-0.5 flex flex-nowrap items-center gap-x-4">
                <span className="whitespace-nowrap">
                  {tr(language, 'ເງິນທອນຕັ້ງຕົ້ນ:', 'Opening:')}{' '}
                  <strong>{formatDisp(openShift.openingFloat)}</strong>
                </span>
                <span className="whitespace-nowrap">
                  {tr(language, 'ຍອດຄາດໝາຍໃນລິ້ນຊັກ:', 'Expected Cash:')}{' '}
                  <strong className="text-[#1A241E]">{formatDisp(openShift.expectedCash)}</strong>
                </span>
              </div>
            </div>
          ) : (
            <div className="text-sm text-[#5C665E] mt-1">
              {tr(language, 'ຍັງບໍ່ໄດ້ເປີດກະເງິນສົດສຳລັບມື້ນີ້', 'No open cash register shift right now')}
            </div>
          )}
        </div>

        <div className="flex flex-nowrap items-center gap-2.5 shrink-0">
          {openShift ? (
            <button
              type="button"
              onClick={() => {
                setCountedCash(openShift.expectedCash);
                setCloseModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#B45309] text-white text-xs font-bold hover:bg-[#964407] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              {tr(language, 'ປິດກະ & ນັບເງິນ', 'Close Shift')}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setShiftAccId(
                  branchAccounts.find((a) => a.type === 'cash_drawer')?.id || branchAccounts[0]?.id || ''
                );
                setShiftModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#114224] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Unlock className="w-4 h-4" />
              {tr(language, 'ເປີດກະເງິນສົດ', 'Open Shift')}
            </button>
          )}

          {canCreateFinance && (
            <button
              type="button"
              onClick={openExpenseModal}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-bold hover:bg-[#EFE9DD] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4 text-red-700" />
              {tr(language, 'ບັນທຶກລາຍຈ່າຍ', 'Add Expense')}
            </button>
          )}
        </div>
      </div>

      {/* Accounts Balances with Opening / In / Out / Remaining */}
      <div className="space-y-3">
        <div className="flex flex-nowrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#1A241E] flex items-center gap-2 whitespace-nowrap">
            <Wallet className="w-4 h-4 text-[#14532D] shrink-0" />
            {tr(language, 'ບັນຊີເງິນສົດ & ທະນາຄານ', 'Accounts & Balances')}
          </h3>
          <div className="flex flex-nowrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportAccountsCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E5DFD3] bg-white text-xs font-bold text-[#3E4740] hover:bg-[#FAF7F2] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {tr(language, 'ສົ່ງອອກ CSV', 'Export CSV')}
            </button>
            {canEditFinance && (
              <button
                type="button"
                onClick={openAddAccount}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#E5DFD3] bg-white text-xs font-bold text-[#14532D] hover:bg-[#FAF7F2] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {tr(language, 'ເພີ່ມບັນຊີ', 'Add Account')}
              </button>
            )}
          </div>
        </div>

        <div
          className={`grid gap-3.5 ${
            branchAccounts.length <= 1
              ? 'grid-cols-1'
              : branchAccounts.length === 2
                ? 'grid-cols-2'
                : branchAccounts.length === 4
                  ? 'grid-cols-4'
                  : 'grid-cols-3'
          }`}
        >
          {branchAccounts.map((acc) => {
            const st = accountStats.get(acc.id) || {
              opening: acc.openingBalance ?? acc.balance,
              salesIn: 0,
              expOut: 0,
              totalIn: acc.openingBalance ?? acc.balance,
              remaining: acc.balance,
            };
            return (
              <div key={acc.id} className="bg-white border border-[#E5DFD3] rounded-2xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-[#1A241E] truncate">
                      {language === 'lo' ? acc.nameLo : acc.name}
                    </div>
                    <div className="text-[11px] text-[#6B756D]">
                      {ACCOUNT_TYPE_LABELS[acc.type][language]} · {acc.currency}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {canEditFinance && (
                      <button
                        type="button"
                        onClick={() => openEditAccount(acc)}
                        className="p-1.5 rounded-lg border border-[#E5DFD3] text-[#14532D] hover:bg-[#FAF7F2] cursor-pointer"
                        title={tr(language, 'ແກ້ໄຂບັນຊີ', 'Edit account')}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {canDeleteFinance && branchAccounts.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setDeleteConfirm({ kind: 'account', item: acc })}
                        className="p-1.5 rounded-lg border border-[#E5DFD3] text-red-600 hover:bg-red-50 cursor-pointer"
                        title={tr(language, 'ລົບບັນຊີ', 'Delete account')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-[11px] bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-2.5">
                  <div>
                    <div className="text-[#6B756D]">{tr(language, 'ເງິນຕົ້ນ', 'Opening')}</div>
                    <div className="font-mono-num font-bold text-[#1A241E] mt-0.5 truncate">
                      {formatMoney(st.opening, acc.currency)}
                    </div>
                  </div>
                  <div className="text-center">
                    <div className="text-[#6B756D]">{tr(language, 'ລາຍຮັບ (+)', 'Sales In')}</div>
                    <div className="font-mono-num font-bold text-[#14532D] mt-0.5 truncate">
                      +{formatMoney(st.salesIn, acc.currency)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[#6B756D]">{tr(language, 'ລາຍຈ່າຍ (−)', 'Expenses')}</div>
                    <div className="font-mono-num font-bold text-red-700 mt-0.5 truncate">
                      -{formatMoney(st.expOut, acc.currency)}
                    </div>
                  </div>
                </div>

                <div className="flex items-baseline justify-between pt-1">
                  <span className="text-xs font-semibold text-[#5C665E]">
                    {tr(language, 'ຍັງເຫຼືອ (ຕົ້ນ+ຮັບ−ຈ່າຍ)', 'Remaining Balance')}
                  </span>
                  <span
                    className={`font-mono-num text-lg font-bold ${
                      st.remaining < 0 ? 'text-red-700' : 'text-[#14532D]'
                    }`}
                  >
                    {formatMoney(st.remaining, acc.currency)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Daily Shift Reconciliation Comparison */}
      <div className="bg-white border border-[#E5DFD3] rounded-2xl p-5 space-y-3">
        <div className="flex flex-nowrap items-center justify-between gap-2 overflow-x-auto no-scrollbar">
          <h3 className="text-sm font-bold text-[#1A241E] whitespace-nowrap shrink-0">
            {tr(language, 'ສົມທຽບຍອດກະ & ສະຫຼຸບປະຈຳວັນ', 'Daily Cash Reconciliation & Shifts')}
          </h3>
          <div className="flex flex-nowrap items-center gap-3 text-xs font-mono-num shrink-0">
            <span className="text-[#14532D] font-bold whitespace-nowrap">
              {tr(language, 'ຮັບມື້ນີ້:', 'Today In:')} +{formatDisp(todaySalesBase)}
            </span>
            <span className="text-red-700 font-bold whitespace-nowrap">
              {tr(language, 'ຈ່າຍມື້ນີ້:', 'Today Out:')} -{formatDisp(todayExpBase)}
            </span>
            <span className="font-bold text-[#1A241E] whitespace-nowrap">
              {tr(language, 'ສຸດທິ:', 'Net:')} {formatDisp(todaySalesBase - todayExpBase)}
            </span>
            <button
              type="button"
              onClick={handleExportShiftsCsv}
              className="font-sans inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E5DFD3] bg-white text-xs font-bold text-[#3E4740] hover:bg-[#FAF7F2] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {tr(language, 'ສົ່ງອອກ CSV', 'Export CSV')}
            </button>
          </div>
        </div>

        {branchShifts.length === 0 ? (
          <p className="text-xs text-[#6B756D] py-4 text-center">
            {tr(language, 'ຍັງບໍ່ມີປະຫວັດການເປີດ-ປິດກະ', 'No cash shifts recorded yet')}
          </p>
        ) : (
          <div className="overflow-x-auto border border-[#E5DFD3] rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#FAF7F2] text-[#5C665E] border-b border-[#E5DFD3]">
                <tr>
                  <th className="px-3 py-2 w-8">#</th>
                  <th className="px-3 py-2">{tr(language, 'ວັນທີ', 'Date')}</th>
                  <th className="px-3 py-2">{tr(language, 'ຜູ້ເປີດ / ປິດ', 'Opened / Closed By')}</th>
                  <th className="px-3 py-2 text-right">{tr(language, 'ຕັ້ງຕົ້ນ', 'Opening')}</th>
                  <th className="px-3 py-2 text-right">{tr(language, 'ຄາດໝາຍ', 'Expected')}</th>
                  <th className="px-3 py-2 text-right">{tr(language, 'ນັບໄດ້ຈິງ', 'Counted')}</th>
                  <th className="px-3 py-2 text-right">{tr(language, 'ສົມທຽບ', 'Variance')}</th>
                  {(canEditFinance || canDeleteFinance) && <th className="px-3 py-2 w-20 text-right" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EAE0]">
                {branchShifts.slice(0, 15).map((s, idx) => {
                  const variance = s.variance ?? 0;
                  return (
                    <tr key={s.id} className="hover:bg-[#FAF7F2]/60">
                      <td className="px-3 py-2 font-mono-num text-[#6B756D]">{idx + 1}</td>
                      <td className="px-3 py-2 font-mono-num whitespace-nowrap">
                        {s.shiftDate || formatDateYYYYMMDD(timestampToMs(s.openedAt))}
                      </td>
                      <td className="px-3 py-2">
                        <span className="font-semibold text-[#1A241E]">{s.openedByName}</span>
                        {s.closedByName && <span className="text-[#6B756D]"> → {s.closedByName}</span>}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-num">{formatDisp(s.openingFloat)}</td>
                      <td className="px-3 py-2 text-right font-mono-num font-semibold">{formatDisp(s.expectedCash)}</td>
                      <td className="px-3 py-2 text-right font-mono-num font-bold">
                        {s.status === 'closed' ? formatDisp(s.countedCash ?? 0) : '—'}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        {s.status === 'open' ? (
                          <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#14532D] font-bold text-[11px]">
                            {tr(language, 'ກຳລັງເປີດ', 'Open')}
                          </span>
                        ) : Math.abs(variance) <= 1 ? (
                          <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#14532D] font-bold text-[11px]">
                            {tr(language, 'ຕົງກັນ ✓', 'Match ✓')}
                          </span>
                        ) : variance < 0 ? (
                          <span className="px-2 py-0.5 rounded bg-red-50 text-red-700 font-mono-num font-bold text-[11px]">
                            {tr(language, 'ຂາດ', 'Short')} {formatDisp(variance)}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-amber-50 text-[#B45309] font-mono-num font-bold text-[11px]">
                            {tr(language, 'ເກີນ', 'Over')} +{formatDisp(variance)}
                          </span>
                        )}
                      </td>
                      {(canEditFinance || canDeleteFinance) && (
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {canEditFinance && (
                              <button
                                type="button"
                                onClick={() => openEditShiftModal(s)}
                                className="p-1 rounded-lg text-[#14532D] hover:bg-[#FAF7F2] cursor-pointer"
                                title={tr(language, 'ດັດແກ້ຍອດກະ', 'Edit shift')}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDeleteFinance && (
                              <button
                                type="button"
                                onClick={() => setDeleteConfirm({ kind: 'shift', item: s })}
                                className="p-1 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                                title={tr(language, 'ລົບລາຍການກະ', 'Delete shift')}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Expenses List with Date & Month Filters */}
      <div className="bg-white border border-[#E5DFD3] rounded-2xl p-5 space-y-4">
        <div className="flex flex-nowrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#1A241E]">
              {tr(language, 'ລາຍການລາຍຈ່າຍຮ້ານ', 'Operating Expenses')} ({filteredExpenses.length})
            </h3>
            <div className="text-xs text-[#6B756D] mt-0.5">
              {tr(language, 'ລວມລາຍຈ່າຍຕາມຕົວກອງ:', 'Filtered total:')}{' '}
              <strong className="font-mono-num text-red-700">-{formatDisp(filteredExpensesBaseTotal)}</strong>
            </div>
          </div>
          <button
            type="button"
            onClick={handleExportExpensesCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E5DFD3] bg-white text-xs font-bold text-[#3E4740] hover:bg-[#FAF7F2] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {tr(language, 'ສົ່ງອອກ CSV', 'Export CSV')}
          </button>
        </div>

        <div className="flex flex-nowrap items-center gap-2 text-xs overflow-x-auto no-scrollbar">
          <div className="relative flex-1 min-w-[160px]">
            <Search className="w-4 h-4 text-[#6B756D] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={filterSearch}
              onChange={(e) => setFilterSearch(e.target.value)}
              placeholder={tr(language, 'ຄົ້ນຫາລາຍລະອຽດ / ຜູ້ຈ່າຍ...', 'Search description / payer...')}
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2]"
            />
          </div>
          <input
            type="date"
            value={filterDate}
            onChange={(e) => {
              setFilterDate(e.target.value);
              if (e.target.value) setFilterMonth('');
            }}
            className="px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num shrink-0"
            title={tr(language, 'ກັ່ນຕອງຕາມວັນທີ', 'Filter by date')}
          />
          <input
            type="month"
            value={filterMonth}
            onChange={(e) => {
              setFilterMonth(e.target.value);
              if (e.target.value) setFilterDate('');
            }}
            className="px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num shrink-0"
            title={tr(language, 'ກັ່ນຕອງຕາມເດືອນ', 'Filter by month')}
          />
          <select
            value={filterCat}
            onChange={(e) => setFilterCat(e.target.value as 'all' | ExpenseCategory)}
            className="px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] shrink-0"
          >
            <option value="all">{tr(language, 'ທຸກໝວດ', 'All categories')}</option>
            {(Object.keys(EXPENSE_CAT_LABELS) as ExpenseCategory[]).map((k) => (
              <option key={k} value={k}>
                {EXPENSE_CAT_LABELS[k][language]}
              </option>
            ))}
          </select>
          {(filterDate || filterMonth || filterCat !== 'all' || filterSearch) && (
            <button
              type="button"
              onClick={() => {
                setFilterDate('');
                setFilterMonth('');
                setFilterCat('all');
                setFilterSearch('');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] text-[#6B756D] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              {tr(language, 'ລ້າງ', 'Clear')}
            </button>
          )}
        </div>

        {filteredExpenses.length === 0 ? (
          <p className="text-xs text-[#6B756D] py-8 text-center">
            {tr(language, 'ບໍ່ພົບລາຍຈ່າຍຕາມເງື່ອນໄຂ', 'No expenses match these filters')}
          </p>
        ) : (
          <div className="overflow-x-auto border border-[#E5DFD3] rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#FAF7F2] text-[#5C665E] border-b border-[#E5DFD3]">
                <tr>
                  <th className="px-3 py-2 w-8">#</th>
                  <th className="px-3 py-2">{tr(language, 'ວັນທີຈ່າຍ', 'Paid Date')}</th>
                  <th className="px-3 py-2">{tr(language, 'ລາຍລະອຽດ', 'Description')}</th>
                  <th className="px-3 py-2">{tr(language, 'ໝວດ', 'Category')}</th>
                  <th className="px-3 py-2">{tr(language, 'ຜູ້ຈ່າຍ', 'Paid By')}</th>
                  <th className="px-3 py-2">{tr(language, 'ບັນຊີ', 'Account')}</th>
                  <th className="px-3 py-2 text-right">{tr(language, 'ຈຳນວນເງິນ', 'Amount')}</th>
                  {(canEditFinance || canDeleteFinance) && <th className="px-3 py-2 w-20 text-right" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EAE0]">
                {filteredExpenses.map((ex, idx) => {
                  const acc = branchAccounts.find((a) => a.id === ex.accountId);
                  return (
                    <tr key={ex.id} className="hover:bg-[#FAF7F2]/60">
                      <td className="px-3 py-2.5 font-mono-num text-[#6B756D]">{idx + 1}</td>
                      <td className="px-3 py-2.5 font-mono-num whitespace-nowrap">
                        {ex.paidDate || formatDateYYYYMMDD(timestampToMs(ex.createdAt))}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-[#1A241E]">{ex.description}</div>
                        {ex.ingredientName && (
                          <div className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.5 rounded bg-emerald-50 text-[#14532D] text-[10px] font-semibold">
                            <PackagePlus className="w-3 h-3" />
                            {ex.ingredientName}
                            {ex.purchaseQty ? ` (+${ex.purchaseQty} ${ex.purchaseUnit || ''})` : ''}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded bg-[#FAF7F2] border border-[#E5DFD3] text-[11px] font-semibold">
                          {EXPENSE_CAT_LABELS[ex.category]?.[language] || ex.category}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-[#3E4740]">{ex.paidByName || '—'}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-[#6B756D]">
                        {acc ? (language === 'lo' ? acc.nameLo : acc.name) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num font-bold text-red-700 whitespace-nowrap">
                        -{formatMoney(ex.amount, ex.currency)}
                      </td>
                      {(canEditFinance || canDeleteFinance) && (
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {canEditFinance && (
                              <button
                                type="button"
                                onClick={() => openEditExpenseModal(ex)}
                                className="p-1 rounded-lg text-[#14532D] hover:bg-[#FAF7F2] cursor-pointer"
                                title={tr(language, 'ດັດແກ້ລາຍຈ່າຍ', 'Edit expense')}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDeleteFinance && (
                              <button
                                type="button"
                                onClick={() => setDeleteConfirm({ kind: 'expense', item: ex })}
                                className="p-1 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                                title={tr(language, 'ລົບ & ຄືນຍອດບັນຊີ', 'Delete & refund account')}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
        </>
      )}

      {/* Open Shift Modal */}
      <DraggableModal
        open={shiftModalOpen}
        onClose={() => setShiftModalOpen(false)}
        storageKey="finance_open_shift"
        title={tr(language, 'ເປີດກະເງິນສົດ', 'Open Shift')}
      >
        <form onSubmit={handleOpenShift} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold mb-1">{tr(language, 'ບັນຊີລິ້ນຊັກ', 'Cash Account')}</label>
            <select
              value={shiftAccId}
              onChange={(e) => setShiftAccId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm bg-white"
            >
              {branchAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {language === 'lo' ? a.nameLo : a.name} ({a.currency})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{tr(language, 'ເງິນທອນເລີ່ມກະ', 'Opening Float')}</label>
            <FormattedNumberInput
              value={openingFloat}
              onChange={setOpeningFloat}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm font-bold"
            />
          </div>
          <button type="submit" className="w-full py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-bold cursor-pointer">
            {tr(language, 'ຢືນຢັນເປີດກະ', 'Confirm Open Shift')}
          </button>
        </form>
      </DraggableModal>

      {/* Close Shift Modal */}
      <DraggableModal
        open={closeModalOpen}
        onClose={() => setCloseModalOpen(false)}
        storageKey="finance_close_shift"
        title={tr(language, 'ປິດກະເງິນສົດ & ສົມທຽບຍອດ', 'Close Cash Shift')}
      >
        <form onSubmit={handleCloseShift} className="space-y-3.5">
          {openShift && (
            <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] text-xs flex justify-between font-mono-num">
              <span>{tr(language, 'ຍອດຄາດໝາຍໃນລະບົບ:', 'System Expected:')}</span>
              <strong className="text-[#1A241E]">{formatDisp(openShift.expectedCash)}</strong>
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold mb-1">{tr(language, 'ຍອດເງິນສົດທີ່ນັບໄດ້ຈິງ', 'Counted Cash')}</label>
            <FormattedNumberInput
              value={countedCash}
              onChange={setCountedCash}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm font-bold"
            />
          </div>
          {openShift && (
            <div className="text-xs font-mono-num flex justify-between p-3 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3]">
              <span>{tr(language, 'ສ່ວນຕ່າງ:', 'Variance:')}</span>
              <strong className={countedCash - openShift.expectedCash < 0 ? 'text-red-600' : 'text-[#14532D]'}>
                {Math.abs(countedCash - openShift.expectedCash) <= 1
                  ? tr(language, 'ຕົງກັນ ✓', 'Exact Match ✓')
                  : `${countedCash - openShift.expectedCash > 0 ? '+' : ''}${formatDisp(countedCash - openShift.expectedCash)}`}
              </strong>
            </div>
          )}
          <button type="submit" className="w-full py-2.5 rounded-xl bg-[#B45309] text-white text-sm font-bold cursor-pointer">
            {tr(language, 'ຢືນຢັນປິດກະ', 'Confirm Close Shift')}
          </button>
        </form>
      </DraggableModal>

      {/* Add / Edit Account Modal */}
      <DraggableModal
        open={accModalOpen}
        onClose={() => setAccModalOpen(false)}
        storageKey="finance_account_modal"
        title={
          editingAcc
            ? tr(language, 'ແກ້ໄຂບັນຊີ', 'Edit Account')
            : tr(language, 'ເພີ່ມບັນຊີໃໝ່', 'Add Account')
        }
      >
        <form onSubmit={handleSaveAccount} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ຊື່ບັນຊີ (ລາວ) *', 'Account Name (Lao) *')}</label>
              <input
                required
                value={accNameLo}
                onChange={(e) => {
                  const nextLo = e.target.value;
                  setAccName((curEn) => syncEnFromLo(accNameLo, nextLo, curEn));
                  setAccNameLo(nextLo);
                }}
                placeholder="ລິ້ນຊັກເງິນສົດ / BCEL One"
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ຊື່ບັນຊີ (EN · ອັດຕະໂນມັດ)', 'Account Name (EN · auto)')}</label>
              <input
                value={accName}
                onChange={(e) => setAccName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm bg-[#FAF7F2]"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ປະເພດບັນຊີ', 'Type')}</label>
              <select
                value={accType}
                onChange={(e) => setAccType(e.target.value as Account['type'])}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-xs bg-white"
              >
                {(Object.keys(ACCOUNT_TYPE_LABELS) as Account['type'][]).map((k) => (
                  <option key={k} value={k}>
                    {ACCOUNT_TYPE_LABELS[k][language]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ສະກຸນເງິນ', 'Currency')}</label>
              <select
                value={accCurrency}
                disabled={Boolean(editingAcc)}
                onChange={(e) => setAccCurrency(e.target.value as CurrencyCode)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-xs bg-white font-mono-num disabled:opacity-60"
              >
                <option value="LAK">LAK (₭)</option>
                <option value="THB">THB (฿)</option>
                <option value="USD">USD ($)</option>
              </select>
            </div>
          </div>
          {/* Opening balance + live formula preview */}
          <div className="space-y-2.5">
            <div>
              <label className="block text-xs font-semibold mb-1">
                {tr(language, 'ເງິນຕັ້ງຕົ້ນ (Opening Balance)', 'Opening Balance')}
              </label>
              <FormattedNumberInput
                value={accOpening}
                onChange={setAccOpening}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm font-bold"
              />
            </div>

            {editingAcc && (
              <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] text-xs space-y-1 font-mono-num">
                <div className="flex justify-between text-[#5C665E]">
                  <span>{tr(language, 'ເງິນຕັ້ງຕົ້ນ:', 'Opening:')}</span>
                  <span>{formatMoney(accOpening, accCurrency)}</span>
                </div>
                <div className="flex justify-between text-[#14532D]">
                  <span>{tr(language, '+ ລາຍຮັບສະສົມ:', '+ Total Sales In:')}</span>
                  <span>+{formatMoney(editingAccStats?.salesIn || 0, accCurrency)}</span>
                </div>
                <div className="flex justify-between text-red-700">
                  <span>{tr(language, '− ລາຍຈ່າຍສະສົມ:', '− Total Expenses:')}</span>
                  <span>-{formatMoney(editingAccStats?.expOut || 0, accCurrency)}</span>
                </div>
                <div className="flex justify-between font-bold text-sm pt-1.5 border-t border-[#E5DFD3]">
                  <span>{tr(language, '= ຍັງເຫຼືອ:', '= Remaining:')}</span>
                  <span className={computedEditingAccBalance < 0 ? 'text-red-700' : 'text-[#14532D]'}>
                    {formatMoney(computedEditingAccBalance, accCurrency)}
                  </span>
                </div>
              </div>
            )}
          </div>
          <button type="submit" className="w-full py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-bold cursor-pointer">
            {tr(language, 'ບັນທຶກບັນຊີ', 'Save Account')}
          </button>
        </form>
      </DraggableModal>

      {/* Edit Cash Shift Modal */}
      <DraggableModal
        open={Boolean(editingShift)}
        onClose={() => setEditingShift(null)}
        storageKey="finance_edit_shift"
        title={tr(language, 'ດັດແກ້ຍອດກະ & ສະຫຼຸບປະຈຳວັນ', 'Edit Cash Shift')}
      >
        {editingShift && (
          <form onSubmit={handleSaveEditedShift} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ວັນທີກະ', 'Shift Date')}</label>
              <input
                type="date"
                required
                value={editShiftDate}
                onChange={(e) => setEditShiftDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-xs font-mono-num"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {tr(language, 'ຜູ້ເປີດກະ *', 'Opened By *')}
                </label>
                <input
                  required
                  list="finance_shift_staff_list"
                  value={editShiftOpenedBy}
                  onChange={(e) => setEditShiftOpenedBy(e.target.value)}
                  placeholder={tr(language, 'ຊື່ພະນັກງານເປີດກະ', 'Staff who opened')}
                  className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {tr(language, 'ຜູ້ປິດກະ', 'Closed By')}
                </label>
                <input
                  list="finance_shift_staff_list"
                  value={editShiftClosedBy}
                  onChange={(e) => setEditShiftClosedBy(e.target.value)}
                  placeholder={
                    editingShift.status === 'closed'
                      ? tr(language, 'ຊື່ພະນັກງານປິດກະ', 'Staff who closed')
                      : tr(language, 'ຍັງເປີດກະຢູ່ (ທາງເລືອກ)', 'Still open (optional)')
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
                />
              </div>
              <datalist id="finance_shift_staff_list">
                {payerSuggestions.map((nameOpt) => (
                  <option key={nameOpt} value={nameOpt} />
                ))}
              </datalist>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">{tr(language, 'ເງິນຕັ້ງຕົ້ນ', 'Opening Float')}</label>
                <FormattedNumberInput
                  value={editShiftOpening}
                  onChange={setEditShiftOpening}
                  className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{tr(language, 'ຍອດຄາດໝາຍ', 'Expected Cash')}</label>
                <FormattedNumberInput
                  value={editShiftExpected}
                  onChange={setEditShiftExpected}
                  className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm font-bold"
                />
              </div>
            </div>
            {editingShift.status === 'closed' && (
              <>
                <div>
                  <label className="block text-xs font-semibold mb-1">{tr(language, 'ນັບໄດ້ຈິງ', 'Counted Cash')}</label>
                  <FormattedNumberInput
                    value={editShiftCounted}
                    onChange={setEditShiftCounted}
                    className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm font-bold"
                  />
                </div>
                <div className="text-xs font-mono-num flex justify-between p-3 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3]">
                  <span>{tr(language, 'ສ່ວນຕ່າງໃໝ່:', 'New Variance:')}</span>
                  <strong
                    className={
                      Math.abs(editShiftCounted - editShiftExpected) <= 1
                        ? 'text-[#14532D]'
                        : editShiftCounted - editShiftExpected < 0
                        ? 'text-red-600'
                        : 'text-[#B45309]'
                    }
                  >
                    {Math.abs(editShiftCounted - editShiftExpected) <= 1
                      ? tr(language, 'ຕົງກັນ ✓', 'Match ✓')
                      : `${editShiftCounted - editShiftExpected > 0 ? '+' : ''}${formatDisp(
                          editShiftCounted - editShiftExpected
                        )}`}
                  </strong>
                </div>
              </>
            )}
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-bold cursor-pointer"
            >
              {tr(language, 'ບັນທຶກການແກ້ໄຂ', 'Save Shift Changes')}
            </button>
          </form>
        )}
      </DraggableModal>

      {/* Record / Edit Expense Modal */}
      <DraggableModal
        open={expModalOpen}
        onClose={() => {
          setExpModalOpen(false);
          setEditingExpense(null);
        }}
        storageKey="finance_expense_modal"
        maxWidthClass="max-w-lg"
        title={
          editingExpense
            ? tr(language, 'ດັດແກ້ລາຍຈ່າຍ', 'Edit Expense')
            : tr(language, 'ບັນທຶກລາຍຈ່າຍ', 'Record Expense')
        }
      >
        <form onSubmit={handleSubmitExpense} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ວັນທີຈ່າຍ *', 'Paid Date *')}</label>
              <input
                type="date"
                required
                value={expPaidDate}
                onChange={(e) => setExpPaidDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ຜູ້ຈ່າຍເງິນ *', 'Paid By *')}</label>
              <input
                required
                list="payer-name-options"
                value={expPaidBy}
                onChange={(e) => setExpPaidBy(e.target.value)}
                placeholder={tr(language, 'ຊື່ພະນັກງານ/ເຈົ້າຂອງ', 'Name of payer')}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-xs"
              />
              <datalist id="payer-name-options">
                {payerSuggestions.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ໝວດລາຍຈ່າຍ', 'Category')}</label>
              <select
                value={expCat}
                onChange={(e) => setExpCat(e.target.value as Expense['category'])}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-xs bg-white"
              >
                {(Object.keys(EXPENSE_CAT_LABELS) as ExpenseCategory[]).map((k) => (
                  <option key={k} value={k}>
                    {EXPENSE_CAT_LABELS[k][language]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ຈ່າຍຈາກບັນຊີ', 'Account')}</label>
              <select
                value={expAccountId}
                onChange={(e) => setExpAccountId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-xs bg-white"
              >
                {branchAccounts.map((a) => {
                  const st = accountStats.get(a.id);
                  return (
                    <option key={a.id} value={a.id}>
                      {language === 'lo' ? a.nameLo : a.name} ({formatMoney(st ? st.remaining : a.balance, a.currency)})
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {/* Linked stock info badge when editing */}
          {editingExpense?.ingredientName && (
            <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-[11px] text-[#14532D] flex items-center gap-1.5">
              <PackagePlus className="w-3.5 h-3.5 shrink-0" />
              <span>
                {tr(
                  language,
                  `ເຊື່ອມສະຕ໋ອກແລ້ວ: ${editingExpense.ingredientName}${editingExpense.purchaseQty ? ` (+${editingExpense.purchaseQty} ${editingExpense.purchaseUnit || ''})` : ''} · ການແກ້ໄຂນີ້ຈະປັບຍອດເງິນບັນຊີໃຫ້ອັດຕະໂນມັດ`,
                  `Linked stock: ${editingExpense.ingredientName}${editingExpense.purchaseQty ? ` (+${editingExpense.purchaseQty} ${editingExpense.purchaseUnit || ''})` : ''} · Account balance will sync automatically`
                )}
              </span>
            </div>
          )}

          {/* Link to Ingredient Stock (only when creating new expense) */}
          {!editingExpense && expCat === 'ingredients' && ingredients.length > 0 && (
            <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2.5 text-xs">
              <div className="font-bold text-[#14532D] flex items-center gap-1.5">
                <PackagePlus className="w-4 h-4" />
                {tr(
                  language,
                  'ເພີ່ມເຂົ້າສະຕ໋ອກວັດຖຸດິບອັດຕະໂນມັດ (ທາງເລືອກ)',
                  'Auto-add to Ingredient Stock (Optional)'
                )}
              </div>
              <select
                value={expIngredientId}
                onChange={(e) => {
                  const id = e.target.value;
                  setExpIngredientId(id);
                  setExpUsePurchaseUnit(false);
                  const found = ingredients.find((i) => i.id === id);
                  if (found && !expDesc.trim()) {
                    setExpDesc(tr(language, `ຊື້ ${found.nameLo}`, `Buy ${found.name}`));
                  }
                }}
                className="w-full px-2.5 py-2 rounded-lg border border-emerald-200 bg-white text-xs"
              >
                <option value="">{tr(language, '-- ບໍ່ເຊື່ອມໂຍງສະຕ໋ອກ --', '-- Do not link to stock --')}</option>
                {ingredients.map((i) => (
                  <option key={i.id} value={i.id}>
                    {language === 'lo' ? i.nameLo : i.name} ({i.sku} · ຄົງເຫຼືອ{' '}
                    {(i.branchStocks?.[activeBranchId] ?? 0).toLocaleString('en-US')} {i.baseUnit})
                  </option>
                ))}
              </select>

              {selectedIngredient && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">
                      {tr(language, 'ຈຳນວນທີ່ຊື້', 'Qty Purchased')}
                    </label>
                    <FormattedNumberInput
                      value={expPurchaseQty}
                      onChange={setExpPurchaseQty}
                      min={1}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-white text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">{tr(language, 'ຫົວໜ່ວຍ', 'Unit')}</label>
                    <select
                      value={expUsePurchaseUnit ? 'purchase' : 'base'}
                      onChange={(e) => setExpUsePurchaseUnit(e.target.value === 'purchase')}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-white text-xs"
                    >
                      <option value="base">{selectedIngredient.baseUnit}</option>
                      {selectedIngredient.purchaseUnit !== selectedIngredient.baseUnit && (
                        <option value="purchase">
                          {selectedIngredient.purchaseUnit} (×{selectedIngredient.conversionFactor}{' '}
                          {selectedIngredient.baseUnit})
                        </option>
                      )}
                    </select>
                  </div>
                  <div className="col-span-2 text-[11px] font-semibold text-[#14532D] font-mono-num">
                    → {tr(language, 'ຈະບວກເຂົ້າສະຕ໋ອກ:', 'Will add to stock:')} +
                    {computedStockBaseQty.toLocaleString('en-US')} {selectedIngredient.baseUnit}
                  </div>
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold mb-1">{tr(language, 'ລາຍລະອຽດ *', 'Description *')}</label>
            <input
              required
              value={expDesc}
              onChange={(e) => setExpDesc(e.target.value)}
              placeholder={tr(language, 'ຕົວຢ່າງ: ຊື້ໄຂ່ໄກ່ສົດ 2 ແຜງ', 'e.g. Fresh eggs purchase')}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ຈຳນວນເງິນ *', 'Amount *')}</label>
              <FormattedNumberInput
                value={expAmt}
                onChange={setExpAmt}
                min={1}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ສະກຸນ', 'Currency')}</label>
              <select
                value={expCurrency}
                onChange={(e) => setExpCurrency(e.target.value as CurrencyCode)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm font-mono-num bg-white"
              >
                <option value="LAK">LAK</option>
                <option value="THB">THB</option>
                <option value="USD">USD</option>
              </select>
            </div>
          </div>

          <button type="submit" className="w-full py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-bold cursor-pointer">
            {editingExpense
              ? tr(language, 'ບັນທຶກການແກ້ໄຂລາຍຈ່າຍ', 'Save Expense Changes')
              : tr(language, 'ບັນທຶກລາຍຈ່າຍ', 'Save Expense')}
          </button>
        </form>
      </DraggableModal>

      <ConfirmModal
        open={Boolean(deleteConfirm)}
        onClose={() => setDeleteConfirm(null)}
        onConfirm={() => {
          if (!deleteConfirm) return;
          if (deleteConfirm.kind === 'expense') {
            void deleteExpense(deleteConfirm.item.id);
          } else if (deleteConfirm.kind === 'shift') {
            void deleteCashShift(deleteConfirm.item.id);
            showNotice(tr(language, 'ລົບລາຍການກະເງິນສົດສຳເລັດ!', 'Cash shift deleted!'));
          } else {
            void deleteAccount(deleteConfirm.item.id);
          }
          setDeleteConfirm(null);
        }}
        danger
        title={
          deleteConfirm?.kind === 'expense'
            ? tr(language, 'ລົບລາຍຈ່າຍ & ຄືນຍອດບັນຊີ?', 'Delete Expense?')
            : deleteConfirm?.kind === 'shift'
            ? tr(language, 'ລົບລາຍການກະເງິນສົດ?', 'Delete Cash Shift?')
            : tr(language, 'ລົບບັນຊີ?', 'Delete Account?')
        }
        message={
          deleteConfirm?.kind === 'expense'
            ? tr(
                language,
                `ຕ້ອງການລົບ "${deleteConfirm.item.description}" ຫຼືບໍ່? ລະບົບຈະຄືນເງິນ ${formatMoney(deleteConfirm.item.amount, deleteConfirm.item.currency)} ກັບເຂົ້າບັນຊີ.`,
                `Delete "${deleteConfirm.item.description}" and refund ${formatMoney(deleteConfirm.item.amount, deleteConfirm.item.currency)} back to the account?`
              )
            : deleteConfirm?.kind === 'shift'
              ? tr(
                  language,
                  `ຕ້ອງການລົບບັນທຶກກະວັນທີ ${deleteConfirm.item.shiftDate || formatDateYYYYMMDD(timestampToMs(deleteConfirm.item.openedAt))} (${deleteConfirm.item.openedByName}) ຫຼືບໍ່?`,
                  `Delete cash shift record on ${deleteConfirm.item.shiftDate || formatDateYYYYMMDD(timestampToMs(deleteConfirm.item.openedAt))} (${deleteConfirm.item.openedByName})?`
                )
              : deleteConfirm?.kind === 'account'
                ? tr(
                    language,
                    `ຕ້ອງການລົບບັນຊີ "${deleteConfirm.item.nameLo}" ຫຼືບໍ່?`,
                    `Delete account "${deleteConfirm.item.name}"?`
                  )
                : ''
        }
      />
      {/* Credit Repayment Modal */}
      <DraggableModal
        open={Boolean(repayOrder)}
        onClose={() => setRepayOrder(null)}
        storageKey="finance_credit_repay"
        title={
          repayOrder
            ? tr(language, `ຮັບຊຳລະໜີ້ · ${repayOrder.orderNumber}`, `Credit Repayment · ${repayOrder.orderNumber}`)
            : ''
        }
      >
        {repayOrder && (() => {
          const dueInCurRaw = convertFromBase(repayOrder.dueAmount || 0, repayCurrency, rates, baseCurrency);
          const dueInCur =
            repayCurrency === 'USD' ? Math.round(dueInCurRaw * 100) / 100 : Math.round(dueInCurRaw);
          const paidBaseEst = convertFromBase(repayAmount || 0, baseCurrency, rates, repayCurrency);
          const remainAfter = Math.max(0, (repayOrder.dueAmount || 0) - paidBaseEst);
          const changeAmt =
            repayMethod === 'cash' && repayCashTendered > repayAmount
              ? repayCashTendered - repayAmount
              : 0;
          return (
            <form onSubmit={handleConfirmRepayment} className="space-y-3.5 text-xs">
              <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#6B756D]">{tr(language, 'ລູກຄ້າ:', 'Customer:')}</span>
                  <span className="font-bold text-[#1A241E]">
                    {repayOrder.customerName || repayOrder.memberName || tr(language, 'ລູກຄ້າທົ່ວໄປ', 'Walk-in')}
                    {repayOrder.customerPhone ? ` (${repayOrder.customerPhone})` : ''}
                  </span>
                </div>
                <div className="flex justify-between font-mono-num">
                  <span className="text-[#6B756D]">{tr(language, 'ຍອດບິນທັງໝົດ:', 'Bill Total:')}</span>
                  <span>{formatDisp(repayOrder.netTotal || 0)}</span>
                </div>
                <div className="flex justify-between font-mono-num">
                  <span className="text-[#6B756D]">{tr(language, 'ຈ່າຍແລ້ວ:', 'Already Paid:')}</span>
                  <span className="text-[#14532D] font-semibold">{formatDisp(repayOrder.paidAmount || 0)}</span>
                </div>
                <div className="flex justify-between font-mono-num pt-1 border-t border-[#E5DFD3] text-sm">
                  <span className="font-bold text-[#1A241E]">{tr(language, 'ຄ້າງຊຳລະ:', 'Balance Due:')}</span>
                  <span className="font-bold text-[#B45309]">{formatMoney(dueInCur, repayCurrency)}</span>
                </div>
              </div>

              {/* Payment method */}
              <div className="grid grid-cols-3 gap-2 font-bold">
                {(
                  [
                    { id: 'cash', label: tr(language, 'ເງິນສົດ', 'Cash') },
                    { id: 'qr', label: tr(language, 'ສະແກນ QR', 'QR Pay') },
                    { id: 'bank_transfer', label: tr(language, 'ໂອນທະນາຄານ', 'Bank') },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setRepayMethod(m.id)}
                    className={`py-2 rounded-xl border cursor-pointer ${
                      repayMethod === m.id
                        ? 'bg-[#14532D] text-white border-[#14532D]'
                        : 'bg-[#FAF7F2] text-[#3E4740] border-[#E5DFD3]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block font-semibold mb-1">{tr(language, 'ບັນຊີຮັບເງິນ', 'Receiving Account')}</label>
                  <select
                    value={repayAccountId}
                    onChange={(e) => setRepayAccountId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white text-xs"
                  >
                    {branchAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {language === 'lo' ? a.nameLo : a.name} ({a.currency})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">{tr(language, 'ສະກຸນເງິນ', 'Currency')}</label>
                  <select
                    value={repayCurrency}
                    onChange={(e) => handleRepayCurrencyChange(e.target.value as CurrencyCode)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white font-mono-num text-xs"
                  >
                    <option value="LAK">LAK</option>
                    <option value="THB">THB</option>
                    <option value="USD">USD</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold">
                    {tr(language, 'ຈຳນວນທີ່ຊຳລະຄັ້ງນີ້ *', 'Payment Amount *')} ({repayCurrency})
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const half =
                          repayCurrency === 'USD'
                            ? Math.round((dueInCur / 2) * 100) / 100
                            : Math.round(dueInCur / 2);
                        setRepayAmount(half);
                        setRepayCashTendered(half);
                      }}
                      className="px-2 py-0.5 rounded bg-[#FAF7F2] border border-[#E5DFD3] text-[10px] font-bold hover:bg-[#EFE9DD] cursor-pointer"
                    >
                      50%
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRepayAmount(dueInCur);
                        setRepayCashTendered(dueInCur);
                      }}
                      className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[#14532D] text-[10px] font-bold hover:bg-emerald-100 cursor-pointer"
                    >
                      {tr(language, 'ຈ່າຍຄົບ', 'Full')}
                    </button>
                  </div>
                </div>
                <FormattedNumberInput
                  value={repayAmount}
                  onChange={(v) => {
                    setRepayAmount(v);
                    if (repayMethod === 'cash') setRepayCashTendered(v);
                  }}
                  min={0.01}
                  allowDecimal={repayCurrency === 'USD'}
                  required
                  className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm font-bold"
                />
                <div className="mt-1 flex justify-between font-mono-num text-[11px] text-[#5C665E]">
                  <span>{tr(language, 'ຍອດຄ້າງຫຼັງຊຳລະ:', 'Remaining after:')}</span>
                  <strong className={remainAfter <= 1 ? 'text-[#14532D]' : 'text-[#B45309]'}>
                    {remainAfter <= 1 ? tr(language, '0 (ຄົບແລ້ວ ✓)', '0 (Settled ✓)') : formatDisp(remainAfter)}
                  </strong>
                </div>
              </div>

              {repayMethod === 'cash' && (
                <div>
                  <label className="block font-semibold mb-1">
                    {tr(language, 'ຮັບເງິນສົດມາ (ທາງເລືອກ)', 'Cash Tendered (optional)')}
                  </label>
                  <FormattedNumberInput
                    value={repayCashTendered}
                    onChange={setRepayCashTendered}
                    allowDecimal={repayCurrency === 'USD'}
                    className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm font-bold"
                  />
                  {changeAmt > 0 && (
                    <div className="mt-1 flex justify-between font-mono-num text-[11px] text-[#14532D] font-bold">
                      <span>{tr(language, 'ເງິນທອນ:', 'Change:')}</span>
                      <span>{formatMoney(changeAmt, repayCurrency)}</span>
                    </div>
                  )}
                </div>
              )}

              {repayMethod !== 'cash' && (
                <div>
                  <label className="block font-semibold mb-1">
                    {tr(language, 'ເລກອ້າງອີງການໂອນ (ທາງເລືອກ)', 'Reference # (optional)')}
                  </label>
                  <input
                    value={repayRef}
                    onChange={(e) => setRepayRef(e.target.value)}
                    placeholder="TXN-..."
                    className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-xs font-mono-num"
                  />
                </div>
              )}

              <div>
                <label className="block font-semibold mb-1">{tr(language, 'ໝາຍເຫດ (ທາງເລືອກ)', 'Note (optional)')}</label>
                <input
                  value={repayNote}
                  onChange={(e) => setRepayNote(e.target.value)}
                  placeholder={tr(language, 'ເຊັ່ນ: ຊຳລະງວດທີ 1...', 'e.g. Installment #1...')}
                  className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-xs"
                />
              </div>

              <button
                type="submit"
                disabled={repaySubmitting || repayAmount <= 0}
                className="w-full py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-bold hover:bg-[#114224] disabled:opacity-50 cursor-pointer"
              >
                {repaySubmitting
                  ? tr(language, 'ກຳລັງບັນທຶກ...', 'Saving...')
                  : tr(language, 'ຢືນຢັນຮັບຊຳລະໜີ້', 'Confirm Repayment')}
              </button>
            </form>
          );
        })()}
      </DraggableModal>

      {/* Void Completed/Credit Bill Modal */}
      <DraggableModal
        open={Boolean(voidTargetOrder)}
        onClose={() => setVoidTargetOrder(null)}
        storageKey="finance_void_order"
        title={
          voidTargetOrder
            ? tr(language, `ຍົກເລີກບິນ (Void) · ${voidTargetOrder.orderNumber}`, `Void Bill · ${voidTargetOrder.orderNumber}`)
            : ''
        }
      >
        {voidTargetOrder && (
          <form onSubmit={handleConfirmVoidOrder} className="space-y-3.5 text-xs">
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-900 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                {tr(language, 'ຄຳເຕືອນການຍົກເລີກບິນ (Void)', 'Void Bill Warning')}
              </div>
              <p className="text-[11px] leading-relaxed">
                {tr(
                  language,
                  'ລະບົບຈະຍົກເລີກບິນນີ້, ຄືນຍອດເງິນທີ່ໄດ້ຮັບແລ້ວອອກຈາກບັນຊີ/ກະ, ປັບຄະແນນສະມາຊິກຄືນ ແລະ ຄືນສະຕ໋ອກວັດຖຸດິບຕາມສູດ (ຖ້າໄດ້ຫັກໄປແລ້ວ).',
                  'This will mark the bill void, refund received payments from accounts/shift, reverse member points, and restore deducted recipe stock.'
                )}
              </p>
            </div>
            <div>
              <label className="block font-semibold mb-1">
                {tr(language, 'ເຫດຜົນການຍົກເລີກ *', 'Void Reason *')}
              </label>
              <input
                required
                autoFocus
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder={tr(language, 'ເຊັ່ນ: ອອກບິນຜິດ, ລູກຄ້າຍົກເລີກ...', 'e.g. Wrong bill, customer cancelled...')}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setVoidTargetOrder(null)}
                className="flex-1 py-2.5 rounded-xl border border-[#E5DFD3] font-bold text-[#5C665E] cursor-pointer"
              >
                {tr(language, 'ປິດ', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={voidSubmitting || !voidReason.trim()}
                className="flex-1 py-2.5 rounded-xl bg-red-600 text-white font-bold hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                {voidSubmitting
                  ? tr(language, 'ກຳລັງຍົກເລີກ...', 'Voiding...')
                  : tr(language, 'ຢືນຢັນ Void ບິນ', 'Confirm Void')}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      <PrintModal
        open={Boolean(printCreditOrder)}
        onClose={() => setPrintCreditOrder(null)}
        order={printCreditOrder}
      />

      <ManagerPinModal
        open={pinModal.open}
        language={language}
        expectedHash={settings?.managerPinConfig?.pinHash}
        actionLabel={pinModal.label}
        onClose={() => setPinModal((p) => ({ ...p, open: false }))}
        onSuccess={() => {
          const fn = pinModal.onVerified;
          setPinModal((p) => ({ ...p, open: false }));
          fn();
        }}
      />
    </div>
  );
};
