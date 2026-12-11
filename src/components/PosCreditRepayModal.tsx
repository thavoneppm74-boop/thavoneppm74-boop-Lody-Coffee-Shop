import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Phone, Wallet } from 'lucide-react';
import { Account, CurrencyCode, LanguageCode, Order } from '../types/cafe';
import { convertFromBase, convertToBase, formatMoney } from '../utils/cafeMath';
import { tr } from '../constants/i18n';
import { DraggableModal } from './DraggableModal';
import { FormattedNumberInput } from './FormattedNumberInput';

interface Props {
  order: Order | null;
  onClose: () => void;
  language: LanguageCode;
  baseCurrency: CurrencyCode;
  rates: Record<CurrencyCode, number>;
  branchAccounts: Account[];
  formatDisp: (baseAmount: number) => string;
  onSubmitRepayment: (payload: {
    orderId: string;
    accountId: string;
    method: 'cash' | 'bank_transfer' | 'qr';
    currency: CurrencyCode;
    amountPaid: number;
    cashTendered?: number;
    reference?: string;
    note?: string;
  }) => Promise<void>;
  onRepaymentSuccess?: (updatedOrderPreview: Order, amountPaid: number, currency: CurrencyCode) => void;
}

export const PosCreditRepayModal: React.FC<Props> = ({
  order,
  onClose,
  language,
  baseCurrency,
  rates,
  branchAccounts,
  formatDisp,
  onSubmitRepayment,
  onRepaymentSuccess,
}) => {
  const [method, setMethod] = useState<'cash' | 'qr' | 'bank_transfer'>('cash');
  const [currency, setCurrency] = useState<CurrencyCode>(baseCurrency);
  const [accountId, setAccountId] = useState('');
  const [amount, setAmount] = useState(0);
  const [cashTendered, setCashTendered] = useState(0);
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const pickDefaultAccount = (m: 'cash' | 'qr' | 'bank_transfer', cur: CurrencyCode) => {
    const typeKey = m === 'cash' ? 'cash_drawer' : m;
    return (
      branchAccounts.find((a) => a.type === typeKey && a.currency === cur) ||
      branchAccounts.find((a) => a.type === typeKey) ||
      branchAccounts.find((a) => a.currency === cur) ||
      branchAccounts[0]
    );
  };

  useEffect(() => {
    if (!order) return;
    setMethod('cash');
    setCurrency(baseCurrency);
    const acc = pickDefaultAccount('cash', baseCurrency);
    setAccountId(acc?.id || '');
    const due = Math.max(0, Math.round(order.dueAmount || 0));
    setAmount(due);
    setCashTendered(due);
    setReference('');
    setNote('');
    setSubmitting(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order?.id, baseCurrency]);

  const roundForCurrency = (val: number, cur: CurrencyCode) =>
    cur === 'USD' ? Math.round(val * 100) / 100 : Math.round(val);

  const dueInSelectedCurrency = useMemo(() => {
    if (!order) return 0;
    return roundForCurrency(
      convertFromBase(Math.max(0, order.dueAmount || 0), currency, rates, baseCurrency),
      currency
    );
  }, [order, currency, rates, baseCurrency]);

  const payingBase = useMemo(() => {
    if (amount <= 0) return 0;
    return convertToBase(amount, currency, rates, baseCurrency);
  }, [amount, currency, rates, baseCurrency]);

  const remainingAfterBase = useMemo(() => {
    if (!order) return 0;
    return Math.max(0, Math.round((order.dueAmount || 0) - payingBase));
  }, [order, payingBase]);

  const willFullySettle = amount > 0 && remainingAfterBase <= 1;
  const changeAmt = method === 'cash' ? Math.max(0, cashTendered - amount) : 0;

  if (!order) return null;

  const handleCurrencyChange = (nextCur: CurrencyCode) => {
    setCurrency(nextCur);
    const converted = roundForCurrency(
      convertFromBase(Math.max(0, order.dueAmount || 0), nextCur, rates, baseCurrency),
      nextCur
    );
    setAmount(converted);
    setCashTendered(converted);
    const acc = pickDefaultAccount(method, nextCur);
    if (acc) setAccountId(acc.id);
  };

  const handleMethodChange = (nextMethod: 'cash' | 'qr' | 'bank_transfer') => {
    setMethod(nextMethod);
    const acc = pickDefaultAccount(nextMethod, currency);
    if (acc) setAccountId(acc.id);
  };

  const applyFraction = (fraction: number) => {
    const val = roundForCurrency(dueInSelectedCurrency * fraction, currency);
    setAmount(val);
    setCashTendered(val);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (amount <= 0) return;
    const targetAccId = accountId || branchAccounts[0]?.id;
    if (!targetAccId) return;

    setSubmitting(true);
    try {
      await onSubmitRepayment({
        orderId: order.id,
        accountId: targetAccId,
        method,
        currency,
        amountPaid: amount,
        cashTendered: method === 'cash' && cashTendered >= amount ? cashTendered : undefined,
        reference: reference.trim() || undefined,
        note: note.trim() || undefined,
      });
      const nextPaid = (order.paidAmount || 0) + payingBase;
      const nextDue = willFullySettle ? 0 : remainingAfterBase;
      const updatedPreview: Order = {
        ...order,
        paidAmount: nextPaid,
        dueAmount: nextDue,
        paymentStatus: willFullySettle ? 'paid' : 'partial',
        creditNote: note.trim()
          ? [order.creditNote, note.trim()].filter(Boolean).join(' | ')
          : order.creditNote,
      };
      onClose();
      onRepaymentSuccess?.(updatedPreview, amount, currency);
    } finally {
      setSubmitting(false);
    }
  };

  const customerLabel = order.customerName || order.memberName || tr(language, 'ລູກຄ້າທົ່ວໄປ', 'Walk-in');

  return (
    <DraggableModal
      open={Boolean(order)}
      onClose={onClose}
      storageKey="pos_credit_repay"
      title={tr(
        language,
        `ຮັບຊຳລະ / ຫັກລົບໜີ້ · ${order.orderNumber}`,
        `Settle Credit Bill · ${order.orderNumber}`
      )}
      maxWidthClass="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
        {/* Customer & Current Debt Summary */}
        <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E5DFD3]">
            <div className="min-w-0">
              <div className="font-bold text-[#1A241E] truncate">{customerLabel}</div>
              {order.customerPhone && (
                <div className="inline-flex items-center gap-1 text-[11px] font-mono-num text-[#14532D] font-semibold">
                  <Phone className="w-3 h-3" />
                  {order.customerPhone}
                </div>
              )}
            </div>
            {order.tableName && (
              <span className="px-2 py-0.5 rounded-lg bg-white border border-[#E5DFD3] font-mono-num font-bold text-[#4B554E] shrink-0">
                {order.tableName}
              </span>
            )}
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="bg-white border border-[#E5DFD3] rounded-lg py-1.5 px-1">
              <div className="text-[10px] text-[#6B756D]">{tr(language, 'ຍອດບິນເຕັມ', 'Bill Total')}</div>
              <div className="font-mono-num font-bold text-[#1A241E]">{formatDisp(order.netTotal)}</div>
            </div>
            <div className="bg-white border border-emerald-200 rounded-lg py-1.5 px-1">
              <div className="text-[10px] text-[#14532D]">{tr(language, 'ຈ່າຍແລ້ວ', 'Paid')}</div>
              <div className="font-mono-num font-bold text-[#14532D]">{formatDisp(order.paidAmount || 0)}</div>
            </div>
            <div className="bg-rose-50 border border-rose-200 rounded-lg py-1.5 px-1">
              <div className="text-[10px] text-rose-700 font-semibold">{tr(language, 'ຄ້າງຊຳລະ', 'Due Now')}</div>
              <div className="font-mono-num font-bold text-rose-700">{formatDisp(order.dueAmount || 0)}</div>
            </div>
          </div>
          {order.creditNote && (
            <div className="text-[11px] text-rose-800 bg-rose-50/70 border border-rose-200/70 rounded-lg px-2 py-1">
              <strong>{tr(language, 'ບັນທຶກໜີ້:', 'Note:')}</strong> {order.creditNote}
            </div>
          )}
        </div>

        {/* Method */}
        <div className="grid grid-cols-3 gap-2">
          {(['cash', 'qr', 'bank_transfer'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => handleMethodChange(m)}
              className={`py-2 rounded-xl border font-bold cursor-pointer ${
                method === m
                  ? 'bg-[#14532D] text-white border-[#14532D]'
                  : 'bg-white text-[#4B554E] border-[#E5DFD3] hover:bg-[#FAF7F2]'
              }`}
            >
              {m === 'cash'
                ? tr(language, 'ເງິນສົດ', 'Cash')
                : m === 'qr'
                  ? 'QR'
                  : tr(language, 'ໂອນທະນາຄານ', 'Transfer')}
            </button>
          ))}
        </div>

        {/* Currency & Receiving Account */}
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block font-semibold mb-1">{tr(language, 'ສະກຸນເງິນ', 'Currency')}</label>
            <select
              value={currency}
              onChange={(e) => handleCurrencyChange(e.target.value as CurrencyCode)}
              className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3] bg-white font-semibold"
            >
              <option value="LAK">LAK (₭)</option>
              <option value="THB">THB (฿)</option>
              <option value="USD">USD ($)</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">{tr(language, 'ບັນຊີຮັບເງິນ', 'Account')}</label>
            <select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3] bg-white font-semibold"
            >
              {branchAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currency})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Amount paying now + Quick % buttons */}
        <div>
          <div className="flex items-center justify-between gap-2 mb-1">
            <label className="font-semibold">
              {tr(language, `ຈຳນວນຊຳລະຄັ້ງນີ້ (${currency}) *`, `Amount Paying (${currency}) *`)}
            </label>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => applyFraction(0.5)}
                className="px-2 py-0.5 rounded-md border border-[#E5DFD3] bg-[#FAF7F2] text-[10px] font-bold text-[#4B554E] hover:bg-[#EFE9DD] cursor-pointer"
              >
                50%
              </button>
              <button
                type="button"
                onClick={() => applyFraction(1)}
                className="px-2 py-0.5 rounded-md border border-emerald-300 bg-emerald-50 text-[10px] font-bold text-[#14532D] hover:bg-emerald-100 cursor-pointer"
              >
                {tr(language, 'ຈ່າຍຄົບ 100%', 'Full 100%')}
              </button>
            </div>
          </div>
          <FormattedNumberInput
            min={0}
            value={amount}
            onChange={(v) => {
              const safe = Math.max(0, v);
              setAmount(safe);
              if (method === 'cash' && cashTendered < safe) {
                setCashTendered(safe);
              }
            }}
            className="w-full px-3 py-2.5 rounded-xl border border-[#14532D]/40 bg-white font-mono-num text-base font-bold text-[#14532D]"
          />
        </div>

        {method === 'cash' ? (
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold mb-1">
                {tr(language, `ຮັບເງິນສົດມາ (${currency})`, `Cash Tendered (${currency})`)}
              </label>
              <FormattedNumberInput
                min={0}
                value={cashTendered}
                onChange={(v) => setCashTendered(Math.max(0, v))}
                className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3] bg-white font-mono-num font-bold"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">{tr(language, 'ເງິນທອນ', 'Change')}</label>
              <div className="px-2.5 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num font-bold text-[#B45309]">
                {formatMoney(changeAmt, currency)}
              </div>
            </div>
          </div>
        ) : (
          <div>
            <label className="block font-semibold mb-1">
              {tr(language, 'ເລກອ້າງອີງ / ສະລິບໂອນ', 'Reference / Slip No.')}
            </label>
            <input
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder={tr(language, 'ເຊັ່ນ: BCEL-123456', 'e.g. TXN-123456')}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white"
            />
          </div>
        )}

        <div>
          <label className="block font-semibold mb-1">
            {tr(language, 'ໝາຍເຫດການຫັກລົບໜີ້', 'Repayment Note')}
          </label>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={tr(language, 'ເຊັ່ນ: ຈ່າຍງວດທີ 1, ປິດຍອດໜີ້ຄົບ...', 'e.g. 1st installment, paid in full...')}
            className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white"
          />
        </div>

        {/* Live Deduction Preview */}
        <div
          className={`p-3 rounded-xl border space-y-1 ${
            willFullySettle
              ? 'bg-emerald-50 border-emerald-300 text-[#14532D]'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          <div className="flex justify-between text-[11px]">
            <span>{tr(language, 'ຍອດໜີ້ຄ້າງເດີມ', 'Previous Balance')}</span>
            <span className="font-mono-num font-semibold">{formatDisp(order.dueAmount || 0)}</span>
          </div>
          <div className="flex justify-between text-[11px]">
            <span>{tr(language, 'ຫັກລົບຄັ້ງນີ້', 'Deducting Now')}</span>
            <span className="font-mono-num font-bold">-{formatDisp(payingBase)}</span>
          </div>
          <div className="flex items-center justify-between pt-1.5 border-t border-black/10 font-bold text-sm">
            <span className="inline-flex items-center gap-1">
              {willFullySettle ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-[#14532D]" />
                  {tr(language, 'ຍອດຄ້າງໃໝ່ (ປິດໜີ້ຄົບ!)', 'New Balance (Settled!)')}
                </>
              ) : (
                tr(language, 'ຍອດຄ້າງໃໝ່ (ຈ່າຍບາງສ່ວນ)', 'Remaining Balance')
              )}
            </span>
            <span className="font-mono-num">{formatDisp(willFullySettle ? 0 : remainingAfterBase)}</span>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl border border-[#E5DFD3] font-bold text-[#5C665E] hover:bg-[#FAF7F2] cursor-pointer"
          >
            {tr(language, 'ຍົກເລີກ', 'Cancel')}
          </button>
          <button
            type="submit"
            disabled={submitting || amount <= 0 || branchAccounts.length === 0}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#14532D] text-white font-bold hover:bg-[#114224] disabled:opacity-45 cursor-pointer"
          >
            <Wallet className="w-4 h-4" />
            {submitting
              ? tr(language, 'ກຳລັງບັນທຶກ...', 'Saving...')
              : willFullySettle
                ? tr(language, 'ຢືນຢັນປິດໜີ້ & ອອກໃບຮັບເງິນ', 'Settle Full Debt & Print')
                : tr(language, 'ຢືນຢັນຫັກລົບໜີ້ບາງສ່ວນ', 'Record Partial Repayment')}
          </button>
        </div>
      </form>
    </DraggableModal>
  );
};
