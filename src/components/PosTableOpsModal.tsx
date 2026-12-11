import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, Check, CreditCard, ExternalLink, GitBranch, Merge, Minus, Plus } from 'lucide-react';
import { DiningTable, LanguageCode, Order } from '../types/cafe';
import { DraggableModal } from './DraggableModal';
import { formatMoney } from '../utils/cafeMath';
import { tr } from '../constants/i18n';

type OpTab = 'move' | 'split' | 'merge' | 'pay_other';

interface Props {
  open: boolean;
  onClose: () => void;
  initialTab?: OpTab;
  language: LanguageCode;
  currency: Order['currency'];
  currentOrder: Order | null;
  availableTables: DiningTable[];
  otherDineInOrders: Order[];
  getTableLabel: (t: DiningTable) => string;
  onMoveTable: (orderId: string, targetTableId: string) => Promise<void>;
  onSplitTable: (
    orderId: string,
    splitItems: Array<{ lineId: string; qty: number }>,
    targetTableId: string
  ) => Promise<void>;
  onMergeTables: (sourceOrderId: string, targetOrderId: string) => Promise<void>;
  canCheckoutCurrent?: boolean;
  onPayForOtherTables?: (extraOrderIds: string[]) => Promise<void> | void;
  onOpenOtherOrder?: (order: Order) => void;
}

export const PosTableOpsModal: React.FC<Props> = ({
  open,
  onClose,
  initialTab = 'split',
  language,
  currency,
  currentOrder,
  availableTables,
  otherDineInOrders,
  getTableLabel,
  onMoveTable,
  onSplitTable,
  onMergeTables,
  canCheckoutCurrent = true,
  onPayForOtherTables,
  onOpenOtherOrder,
}) => {
  const [tab, setTab] = useState<OpTab>(initialTab);
  const [sourceOrderId, setSourceOrderId] = useState('');
  const [targetTableId, setTargetTableId] = useState('');
  const [mergeTargetOrderId, setMergeTargetOrderId] = useState('');
  const [payOtherIds, setPayOtherIds] = useState<string[]>([]);
  const [splitQty, setSplitQty] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);

  const effectiveOrder = useMemo(
    () => currentOrder || otherDineInOrders.find((o) => o.id === sourceOrderId) || null,
    [currentOrder, otherDineInOrders, sourceOrderId]
  );

  const mergeTargets = useMemo(
    () => otherDineInOrders.filter((o) => o.id !== effectiveOrder?.id),
    [otherDineInOrders, effectiveOrder]
  );

  const payableOtherOrders = useMemo(
    () =>
      otherDineInOrders.filter(
        (o) => o.id !== (currentOrder?.id || '') && Math.max(0, o.dueAmount) > 0
      ),
    [otherDineInOrders, currentOrder]
  );

  useEffect(() => {
    if (!open) return;
    setTab(initialTab || 'split');
    const fallbackSrc = !currentOrder ? otherDineInOrders[0]?.id || '' : '';
    setSourceOrderId(fallbackSrc);
    setTargetTableId(availableTables[0]?.id || '');
    const srcId = currentOrder?.id || fallbackSrc;
    setMergeTargetOrderId(otherDineInOrders.find((o) => o.id !== srcId)?.id || '');
    setPayOtherIds([]);
    setSplitQty({});
    setBusy(false);
  }, [open, initialTab, currentOrder, availableTables, otherDineInOrders]);

  const splitSelectedCount = useMemo(
    () => Object.values(splitQty).reduce((s, q) => s + Math.max(0, q), 0),
    [splitQty]
  );

  const splitSelectedAmount = useMemo(() => {
    if (!effectiveOrder) return 0;
    return effectiveOrder.items.reduce((sum, item) => {
      const q = Math.min(item.qty, Math.max(0, splitQty[item.lineId] || 0));
      if (q <= 0) return sum;
      const unitEff = item.qty > 0 ? item.lineTotal / item.qty : item.unitPrice;
      return sum + Math.round(unitEff * q);
    }, 0);
  }, [effectiveOrder, splitQty]);

  const currentDue = currentOrder ? Math.max(0, currentOrder.dueAmount ?? currentOrder.netTotal) : 0;
  const selectedOtherDue = useMemo(
    () =>
      payOtherIds.reduce((sum, id) => {
        const found = payableOtherOrders.find((o) => o.id === id);
        return sum + (found ? Math.max(0, found.dueAmount) : 0);
      }, 0),
    [payOtherIds, payableOtherOrders]
  );
  const combinedPayTotal = currentDue + selectedOtherDue;

  if (!open) return null;

  const handleConfirm = async () => {
    setBusy(true);
    try {
      if (tab === 'move') {
        if (!effectiveOrder || !targetTableId) return;
        await onMoveTable(effectiveOrder.id, targetTableId);
        onClose();
      } else if (tab === 'split') {
        if (!effectiveOrder || !targetTableId || splitSelectedCount <= 0) return;
        const lines = Object.entries(splitQty)
          .filter(([, q]) => q > 0)
          .map(([lineId, qty]) => ({ lineId, qty }));
        await onSplitTable(effectiveOrder.id, lines, targetTableId);
        onClose();
      } else if (tab === 'merge') {
        if (!effectiveOrder || !mergeTargetOrderId) return;
        await onMergeTables(effectiveOrder.id, mergeTargetOrderId);
        onClose();
      } else if (tab === 'pay_other') {
        if (payOtherIds.length === 0 || (currentOrder && !canCheckoutCurrent) || !onPayForOtherTables) return;
        onClose();
        await onPayForOtherTables(payOtherIds);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <DraggableModal
      open={open}
      onClose={onClose}
      storageKey="pos_table_ops"
      title={tr(
        language,
        `ຈັດການໂຕະ${effectiveOrder ? ` · ${effectiveOrder.tableName || effectiveOrder.orderNumber}` : ''}`,
        `Table Actions${effectiveOrder ? ` · ${effectiveOrder.tableName || effectiveOrder.orderNumber}` : ''}`
      )}
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-4 text-xs">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => setTab('move')}
            className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border font-bold cursor-pointer ${
              tab === 'move'
                ? 'bg-[#14532D] text-white border-[#14532D]'
                : 'bg-[#FAF7F2] text-[#3E4740] border-[#E5DFD3] hover:bg-[#EFE9DD]'
            }`}
          >
            <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{tr(language, 'ຍ້າຍໂຕະ', 'Move')}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('split')}
            className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border font-bold cursor-pointer ${
              tab === 'split'
                ? 'bg-[#14532D] text-white border-[#14532D]'
                : 'bg-[#FAF7F2] text-[#3E4740] border-[#E5DFD3] hover:bg-[#EFE9DD]'
            }`}
          >
            <GitBranch className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{tr(language, 'ແຍກໂຕະ', 'Split')}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('merge')}
            className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border font-bold cursor-pointer ${
              tab === 'merge'
                ? 'bg-[#14532D] text-white border-[#14532D]'
                : 'bg-[#FAF7F2] text-[#3E4740] border-[#E5DFD3] hover:bg-[#EFE9DD]'
            }`}
          >
            <Merge className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{tr(language, 'ໂຮມໂຕະ', 'Merge')}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('pay_other')}
            className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border font-bold cursor-pointer ${
              tab === 'pay_other'
                ? 'bg-[#B45309] text-white border-[#B45309]'
                : 'bg-amber-50/70 text-[#92400E] border-amber-300 hover:bg-amber-100/70'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{tr(language, 'ຈ່າຍໃຫ້ໂຕະອື່ນ', 'Pay Other')}</span>
          </button>
        </div>

        {!currentOrder && tab !== 'pay_other' && otherDineInOrders.length > 0 && (
          <div className="p-2.5 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] space-y-1.5">
            <label className="block font-bold text-[#14532D]">
              {tr(language, 'ເລືອກໂຕະຕົ້ນທາງທີ່ກຳລັງເປີດບິນ', 'Select Source Open Table')}
            </label>
            <select
              value={sourceOrderId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSourceOrderId(nextId);
                setSplitQty({});
                setMergeTargetOrderId(otherDineInOrders.find((o) => o.id !== nextId)?.id || '');
              }}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white font-semibold"
            >
              {otherDineInOrders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.tableName || o.orderNumber} · {o.orderNumber} ({formatMoney(o.netTotal, currency)})
                </option>
              ))}
            </select>
          </div>
        )}

        {tab === 'move' && (
          <div className="space-y-3">
            {!effectiveOrder ? (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-semibold text-center">
                {tr(
                  language,
                  'ຍັງບໍ່ມີໂຕະທີ່ເປີດບິນເຂົ້າຄົວເທື່ອ — ກະລຸນາສັ່ງລາຍການ ແລະ ບັນທຶກເຂົ້າຄົວກ່ອນ',
                  'No open table bill yet — please add items and send to kitchen first'
                )}
              </div>
            ) : (
              <>
                <p className="text-[#5C665E]">
                  {tr(
                    language,
                    'ຍ້າຍລາຍການທັງໝົດ ແລະ ປີ້ຄົວ KDS ໄປໂຕະວ່າງໃໝ່ (ໂຕະເດີມຈະກັບເປັນວ່າງທັນທີ).',
                    'Move all items and update KDS ticket labels to a new available table (current table becomes available).'
                  )}
                </p>
                {availableTables.length === 0 ? (
                  <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-semibold text-center">
                    {tr(language, 'ບໍ່ມີໂຕະວ່າງໃນຂະນະນີ້', 'No available tables right now')}
                  </div>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-52 overflow-y-auto">
                    {availableTables.map((t) => {
                      const picked = targetTableId === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setTargetTableId(t.id)}
                          className={`p-2.5 rounded-xl border text-center cursor-pointer transition ${
                            picked
                              ? 'bg-[#14532D] text-white border-[#14532D] shadow-sm'
                              : 'bg-white text-[#1A241E] border-[#E5DFD3] hover:bg-[#FAF7F2]'
                          }`}
                        >
                          <div className="font-bold font-mono-num">{getTableLabel(t)}</div>
                          <div className={`text-[10px] ${picked ? 'text-white/80' : 'text-[#6B756D]'}`}>
                            {t.seats} {tr(language, 'ທີ່ນັ່ງ', 'seats')}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {tab === 'split' && (
          <div className="space-y-3">
            {!effectiveOrder ? (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-semibold text-center">
                {tr(
                  language,
                  'ຍັງບໍ່ມີໂຕະທີ່ເປີດບິນເຂົ້າຄົວເທື່ອ — ກະລຸນາສັ່ງລາຍການ ແລະ ບັນທຶກເຂົ້າຄົວກ່ອນ',
                  'No open table bill yet — please add items and send to kitchen first'
                )}
              </div>
            ) : (
              <>
                <p className="text-[#5C665E]">
                  {tr(
                    language,
                    'ເລືອກຈຳນວນເມນູທີ່ຕ້ອງການແຍກໄປເປີດບິນໃໝ່ຢູ່ໂຕະປາຍທາງ:',
                    'Select item quantities to move onto a separate bill at another available table:'
                  )}
                </p>
                <div className="border border-[#E5DFD3] rounded-xl divide-y divide-[#F0EAE0] max-h-48 overflow-y-auto">
                  {effectiveOrder.items.map((item) => {
                const chosen = splitQty[item.lineId] || 0;
                return (
                  <div key={item.lineId} className="px-3 py-2 flex items-center justify-between gap-2 bg-white">
                    <div className="min-w-0">
                      <div className="font-semibold text-[#1A241E] truncate">
                        {language === 'lo' ? item.nameLo : item.name}
                      </div>
                      <div className="text-[10px] text-[#6B756D] font-mono-num">
                        {tr(language, `ມີ ${item.qty}`, `Have ${item.qty}`)} ·{' '}
                        {formatMoney(item.unitPrice, currency)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setSplitQty((prev) => ({
                            ...prev,
                            [item.lineId]: Math.max(0, (prev[item.lineId] || 0) - 1),
                          }))
                        }
                        className="w-6 h-6 rounded-lg border border-[#E5DFD3] flex items-center justify-center hover:bg-[#FAF7F2] cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-6 text-center font-mono-num font-bold text-[#14532D]">
                        {chosen}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setSplitQty((prev) => ({
                            ...prev,
                            [item.lineId]: Math.min(item.qty, (prev[item.lineId] || 0) + 1),
                          }))
                        }
                        className="w-6 h-6 rounded-lg border border-[#E5DFD3] flex items-center justify-center hover:bg-[#FAF7F2] cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div>
              <label className="block font-semibold mb-1">
                {tr(language, 'ໂຕະວ່າງປາຍທາງ', 'Destination Available Table')}
              </label>
              {availableTables.length === 0 ? (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
                  {tr(language, 'ບໍ່ມີໂຕະວ່າງ', 'No available tables')}
                </div>
              ) : (
                <select
                  value={targetTableId}
                  onChange={(e) => setTargetTableId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white font-semibold"
                >
                  {availableTables.map((t) => (
                    <option key={t.id} value={t.id}>
                      {getTableLabel(t)} ({t.seats} {tr(language, 'ທີ່ນັ່ງ', 'seats')})
                    </option>
                  ))}
                </select>
              )}
            </div>

            {splitSelectedCount > 0 && (
              <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 flex justify-between font-bold text-[#14532D]">
                <span>
                  {tr(
                    language,
                    `ກຳລັງແຍກ ${splitSelectedCount} ລາຍການ`,
                    `Splitting ${splitSelectedCount} item(s)`
                  )}
                </span>
                <span className="font-mono-num">{formatMoney(splitSelectedAmount, currency)}</span>
              </div>
            )}
              </>
            )}
          </div>
        )}

        {tab === 'merge' && (
          <div className="space-y-3">
            {!effectiveOrder ? (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-semibold text-center">
                {tr(
                  language,
                  'ຍັງບໍ່ມີໂຕະທີ່ເປີດບິນເຂົ້າຄົວເທື່ອ — ກະລຸນາສັ່ງລາຍການ ແລະ ບັນທຶກເຂົ້າຄົວກ່ອນ',
                  'No open table bill yet — please add items and send to kitchen first'
                )}
              </div>
            ) : (
              <>
                <p className="text-[#5C665E]">
                  {tr(
                    language,
                    `ໂຮມລາຍການທັງໝົດຂອງ "${effectiveOrder.tableName || effectiveOrder.orderNumber}" ເຂົ້າໄປໃນໂຕະປາຍທາງ (ໂຕະນີ້ຈະຖືກປິດ ແລະ ປ່ຽນເປັນວ່າງ).`,
                    `Merge all items from "${effectiveOrder.tableName || effectiveOrder.orderNumber}" into the chosen open table (this table will become available).`
                  )}
                </p>
                {mergeTargets.length === 0 ? (
                  <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-semibold text-center">
                    {tr(language, 'ບໍ່ມີໂຕະອື່ນທີ່ກຳລັງເປີດບິນຢູ່', 'No other open dine-in tables to merge with')}
                  </div>
                ) : (
                  <div className="space-y-2 max-h-52 overflow-y-auto">
                    {mergeTargets.map((o) => {
                      const picked = mergeTargetOrderId === o.id;
                      return (
                        <button
                          key={o.id}
                          type="button"
                          onClick={() => setMergeTargetOrderId(o.id)}
                          className={`w-full p-3 rounded-xl border flex items-center justify-between gap-2 text-left cursor-pointer ${
                            picked
                              ? 'bg-[#14532D] text-white border-[#14532D]'
                              : 'bg-white text-[#1A241E] border-[#E5DFD3] hover:bg-[#FAF7F2]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-bold truncate">
                              {o.tableName || o.orderNumber}
                              {o.customerName ? ` · ${o.customerName}` : ''}
                            </div>
                            <div className={`text-[10px] font-mono-num ${picked ? 'text-white/80' : 'text-[#6B756D]'}`}>
                              {o.orderNumber} · {o.items.reduce((s, i) => s + i.qty, 0)}{' '}
                              {tr(language, 'ລາຍການ', 'items')}
                            </div>
                          </div>
                          <span className="font-mono-num font-bold shrink-0">
                            {formatMoney(o.netTotal, currency)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {tab === 'pay_other' && (
          <div className="space-y-3">
            <p className="text-[#5C665E]">
              {currentOrder
                ? tr(
                    language,
                    `ເລືອກໂຕະອື່ນທີ່ຕ້ອງການຈ່າຍລວມກັບ "${currentOrder.tableName || currentOrder.orderNumber}" ໃນບິນດຽວ (ຫຼັງຊຳລະ ທຸກໂຕະຈະປິດບິນ, ຫັກສະຕ໋ອກ ແລະ ປ່ຽນເປັນ "ກຳລັງອະນາໄມ").`,
                    `Select other open table(s) to pay together with "${currentOrder.tableName || currentOrder.orderNumber}" (all paid tables close, deduct stock, and move to cleaning).`
                  )
                : tr(
                    language,
                    'ເລືອກໂຕະອື່ນທີ່ຄ້າງຊຳລະເພື່ອເປີດຮັບຊຳລະ ຫຼື ຈ່າຍລວມໃນບິນດຽວ:',
                    'Select open table(s) with balance due to open or pay together:'
                  )}
            </p>
            {currentOrder && !canCheckoutCurrent && (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 font-semibold text-[11px]">
                ⚠{' '}
                {tr(
                  language,
                  'ໂຕະປັດຈຸບັນຍັງມີລາຍການບໍ່ທັນສົ່ງຄົວ ຫຼື ຄົວຍັງບໍ່ເສີບຄົບ — ກະລຸນາສົ່ງຄົວ/ເສີບຄົບກ່ອນຈ່າຍລວມ ຫຼື ກົດ "ເປີດຈ່າຍແຍກ" ຢູ່ໂຕະປາຍທາງ.',
                  'Current table has unsent or unserved KDS items — finish serving before combined checkout, or open the other table directly.'
                )}
              </div>
            )}
            {payableOtherOrders.length === 0 ? (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-semibold text-center">
                {tr(language, 'ບໍ່ມີໂຕະອື່ນທີ່ຄ້າງຊຳລະໃນຂະນະນີ້', 'No other open tables with a balance due')}
              </div>
            ) : (
              <div className="space-y-2 max-h-52 overflow-y-auto">
                {payableOtherOrders.map((o) => {
                  const picked = payOtherIds.includes(o.id);
                  return (
                    <div
                      key={o.id}
                      className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 transition ${
                        picked
                          ? 'bg-emerald-50 border-[#14532D] ring-1 ring-[#14532D]/20'
                          : 'bg-white border-[#E5DFD3] hover:bg-[#FAF7F2]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setPayOtherIds((prev) =>
                            picked ? prev.filter((id) => id !== o.id) : [...prev, o.id]
                          )
                        }
                        className="flex-1 flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                      >
                        <span
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                            picked
                              ? 'bg-[#14532D] border-[#14532D] text-white'
                              : 'bg-white border-[#C8C0B2]'
                          }`}
                        >
                          {picked && <Check className="w-3.5 h-3.5" />}
                        </span>
                        <div className="min-w-0">
                          <div className="font-bold text-[#1A241E] truncate">
                            {o.tableName || o.orderNumber}
                            {o.customerName ? ` · ${o.customerName}` : ''}
                          </div>
                          <div className="text-[10px] font-mono-num text-[#6B756D]">
                            {o.orderNumber} · {o.items.reduce((s, i) => s + i.qty, 0)}{' '}
                            {tr(language, 'ລາຍການ', 'items')}
                          </div>
                        </div>
                      </button>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono-num font-bold text-[#14532D]">
                          {formatMoney(o.dueAmount, currency)}
                        </span>
                        {onOpenOtherOrder && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenOtherOrder(o);
                            }}
                            title={tr(language, 'ເປີດບິນໂຕະນີ້ເພື່ອຈ່າຍແຍກ', 'Open this table to pay alone')}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-[10px] font-semibold text-[#4B554E] hover:bg-[#EFE9DD] cursor-pointer"
                          >
                            <ExternalLink className="w-3 h-3" />
                            {tr(language, 'ຈ່າຍແຍກ', 'Open')}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] space-y-1 text-xs">
              <div className="flex justify-between text-[#5C665E]">
                <span>
                  {currentOrder
                    ? `${tr(language, 'ບິນໂຕະປັດຈຸບັນ', 'Current table')} (${currentOrder.tableName || currentOrder.orderNumber})`
                    : tr(language, 'ບິນປັດຈຸບັນ (ບໍ່ມີລາຍການ)', 'Current bill (empty)')}
                </span>
                <span className="font-mono-num font-semibold">{formatMoney(currentDue, currency)}</span>
              </div>
              <div className="flex justify-between text-[#B45309]">
                <span>
                  {tr(language, `ໂຕະທີ່ຈ່າຍແທນ (${payOtherIds.length})`, `Other table(s) (${payOtherIds.length})`)}
                </span>
                <span className="font-mono-num font-semibold">+{formatMoney(selectedOtherDue, currency)}</span>
              </div>
              <div className="flex justify-between font-bold text-sm text-[#14532D] pt-1.5 border-t border-[#E5DFD3]">
                <span>{tr(language, 'ຍອດລວມທັງໝົດ', 'Combined Total')}</span>
                <span className="font-mono-num">{formatMoney(combinedPayTotal, currency)}</span>
              </div>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-[#E5DFD3]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-[#E5DFD3] font-bold text-[#5C665E] hover:bg-[#FAF7F2] cursor-pointer"
          >
            {tr(language, 'ຍົກເລີກ', 'Cancel')}
          </button>
          <button
            type="button"
            disabled={
              busy ||
              (tab === 'move' && (!effectiveOrder || !targetTableId)) ||
              (tab === 'split' && (!effectiveOrder || !targetTableId || splitSelectedCount <= 0)) ||
              (tab === 'merge' && (!effectiveOrder || !mergeTargetOrderId)) ||
              (tab === 'pay_other' &&
                (payOtherIds.length === 0 || Boolean(currentOrder && !canCheckoutCurrent) || !onPayForOtherTables))
            }
            onClick={() => void handleConfirm()}
            className={`px-5 py-2 rounded-xl text-white font-bold disabled:opacity-45 cursor-pointer ${
              tab === 'pay_other'
                ? 'bg-[#B45309] hover:bg-[#92400E]'
                : 'bg-[#14532D] hover:bg-[#166534]'
            }`}
          >
            {busy
              ? tr(language, 'ກຳລັງດຳເນີນການ...', 'Working...')
              : tab === 'move'
                ? tr(language, 'ຢືນຢັນຍ້າຍໂຕະ', 'Confirm Move')
                : tab === 'split'
                  ? tr(language, 'ຢືນຢັນແຍກໂຕະ', 'Confirm Split')
                  : tab === 'merge'
                    ? tr(language, 'ຢືນຢັນໂຮມໂຕະ', 'Confirm Merge')
                    : tr(
                        language,
                        `ໄປເກັບເງິນລວມ (${formatMoney(combinedPayTotal, currency)})`,
                        `Checkout Combined (${formatMoney(combinedPayTotal, currency)})`
                      )}
          </button>
        </div>
      </div>
    </DraggableModal>
  );
};
