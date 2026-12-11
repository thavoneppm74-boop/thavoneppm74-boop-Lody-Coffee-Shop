import { useMemo, useState } from 'react';
import { CreditCard, FileText, PackageCheck, Plus, Truck } from 'lucide-react';
import { labelPoStatus } from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import type { PurchaseOrder, PurchaseOrderItem, Supplier } from '../types/cafe';
import { formatMoney, makeId } from '../utils/cafeMath';
import { DraggableModal } from './DraggableModal';
import { FormattedNumberInput } from './FormattedNumberInput';

export function PurchasingView() {
  const {
    lang,
    can,
    selectedBranchId,
    effectiveBranchId,
    branches,
    suppliers,
    ingredients,
    purchaseOrders,
    goodsReceipts,
    accounts,
    settings,
    saveSupplier,
    createPurchaseOrder,
    receivePurchaseOrder,
    payPurchaseOrder,
  } = useCafe();

  const canCreate = can('purchasing', 'create') || can('purchasing', 'edit');
  const [tab, setTab] = useState<'pos' | 'suppliers' | 'receipts'>('pos');
  const [editingSup, setEditingSup] = useState<Supplier | null>(null);
  const [newPoOpen, setNewPoOpen] = useState(false);

  // Create PO form
  const [poSupplierId, setPoSupplierId] = useState(suppliers[0]?.id || '');
  const [poItems, setPoItems] = useState<PurchaseOrderItem[]>([]);
  const [poNote, setPoNote] = useState('');

  // Receive Goods Modal
  const [receivingPo, setReceivingPo] = useState<PurchaseOrder | null>(null);
  const [receiveLines, setReceiveLines] = useState<
    Record<string, { qtyReceived: number; unitPrice: number; expiryDate: string }>
  >({});
  const [receiveNote, setReceiveNote] = useState('');

  // Pay Supplier Modal
  const [payingPo, setPayingPo] = useState<PurchaseOrder | null>(null);
  const [payAccountId, setPayAccountId] = useState('');
  const [payAmount, setPayAmount] = useState(0);

  const branchFilter = (bId: string) => selectedBranchId === 'all' || bId === selectedBranchId;
  const visiblePOs = useMemo(
    () => purchaseOrders.filter((p) => branchFilter(p.branchId)).sort((a, b) => b.createdAtMs - a.createdAtMs),
    [purchaseOrders, selectedBranchId],
  );
  const visibleGRs = useMemo(
    () => goodsReceipts.filter((g) => branchFilter(g.branchId)).sort((a, b) => b.createdAtMs - a.createdAtMs),
    [goodsReceipts, selectedBranchId],
  );

  const openNewPoModal = () => {
    const firstIng = ingredients[0];
    setPoSupplierId(suppliers[0]?.id || '');
    setPoItems(
      firstIng
        ? [
            {
              ingredientId: firstIng.id,
              ingredientName: firstIng.nameLo || firstIng.name,
              purchaseUnit: firstIng.purchaseUnit,
              conversionFactor: firstIng.conversionFactor,
              orderedQty: 5,
              receivedQty: 0,
              unitPrice: Math.round(firstIng.wacCostPerBaseUnit * firstIng.conversionFactor),
            },
          ]
        : [],
    );
    setPoNote('');
    setNewPoOpen(true);
  };

  const handleCreatePo = async (e: React.FormEvent) => {
    e.preventDefault();
    const sup = suppliers.find((s) => s.id === poSupplierId);
    if (!sup || poItems.length === 0) return;
    const totalAmount = poItems.reduce((s, i) => s + i.orderedQty * i.unitPrice, 0);
    await createPurchaseOrder({
      poNumber: `PO-${Date.now().toString().slice(-6)}`,
      branchId: selectedBranchId === 'all' ? effectiveBranchId : selectedBranchId,
      supplierId: sup.id,
      supplierName: sup.name,
      items: poItems,
      totalAmount,
      receivedAmount: 0,
      paidAmount: 0,
      status: 'ordered',
      note: poNote,
    });
    setNewPoOpen(false);
  };

  const openReceiveModal = (po: PurchaseOrder) => {
    const init: Record<string, { qtyReceived: number; unitPrice: number; expiryDate: string }> = {};
    for (const item of po.items) {
      const rem = Math.max(0, item.orderedQty - item.receivedQty);
      init[item.ingredientId] = { qtyReceived: rem, unitPrice: item.unitPrice, expiryDate: '' };
    }
    setReceiveLines(init);
    setReceiveNote('');
    setReceivingPo(po);
  };

  const handleReceiveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receivingPo) return;
    const items = Object.entries(receiveLines)
      .map(([ingredientId, v]) => ({
        ingredientId,
        qtyReceived: Number(v.qtyReceived) || 0,
        unitPrice: Number(v.unitPrice) || 0,
        expiryDate: v.expiryDate || undefined,
      }))
      .filter((x) => x.qtyReceived > 0);
    if (items.length === 0) return;
    await receivePurchaseOrder({ poId: receivingPo.id, receivedItems: items, note: receiveNote });
    setReceivingPo(null);
  };

  const openPayModal = (po: PurchaseOrder) => {
    const branchAccs = accounts.filter((a) => a.branchId === po.branchId);
    setPayAccountId(branchAccs[0]?.id || accounts[0]?.id || '');
    setPayAmount(Math.max(0, po.receivedAmount - po.paidAmount));
    setPayingPo(po);
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingPo || !payAccountId || payAmount <= 0) return;
    await payPurchaseOrder({ poId: payingPo.id, accountId: payAccountId, amount: payAmount });
    setPayingPo(null);
  };

  return (
    <div className="space-y-5">
      {/* Header Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-white border border-[#E5DFD3] rounded-xl p-1">
          <button
            type="button"
            onClick={() => setTab('pos')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'pos' ? 'bg-[#14532D] text-white' : 'text-[#526056]'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            {lang === 'lo' ? `ໃບສັ່ງຊື້ PO (${visiblePOs.length})` : `Purchase Orders (${visiblePOs.length})`}
          </button>
          <button
            type="button"
            onClick={() => setTab('suppliers')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'suppliers' ? 'bg-[#14532D] text-white' : 'text-[#526056]'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            {lang === 'lo' ? `ຜູ້ສະໜອງ (${suppliers.length})` : `Suppliers (${suppliers.length})`}
          </button>
          <button
            type="button"
            onClick={() => setTab('receipts')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'receipts' ? 'bg-[#14532D] text-white' : 'text-[#526056]'
            }`}
          >
            <PackageCheck className="w-3.5 h-3.5" />
            {lang === 'lo' ? `ໃບຮັບສິນຄ້າ GR (${visibleGRs.length})` : `Goods Receipts (${visibleGRs.length})`}
          </button>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={() => {
              if (tab === 'suppliers') {
                setEditingSup({ id: makeId('sup'), name: '', phone: '', email: '', address: '', balanceDue: 0, isActive: true });
              } else {
                openNewPoModal();
              }
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#14532D] text-white text-xs font-semibold hover:bg-[#166534] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {tab === 'suppliers'
              ? lang === 'lo'
                ? 'ເພີ່ມຜູ້ສະໜອງ'
                : 'New Supplier'
              : lang === 'lo'
                ? 'ສ້າງໃບສັ່ງຊື້ PO'
                : 'Create Purchase Order'}
          </button>
        )}
      </div>

      {/* Purchase Orders Table */}
      {tab === 'pos' && (
        <div className="bg-white border border-[#E5DFD3] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs text-[#526056]">
                  <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ເລກ PO' : 'PO #'}</th>
                  <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ຜູ້ສະໜອງ / ສາຂາ' : 'Supplier / Branch'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ມູນຄ່າສັ່ງຊື້' : 'Ordered'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຮັບເຂົ້າຈິງ' : 'Received'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຈ່າຍແລ້ວ' : 'Paid'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຄ້າງຈ່າຍ' : 'Due'}</th>
                  <th className="text-center px-4 py-3 font-semibold">{lang === 'lo' ? 'ສະຖານະ' : 'Status'}</th>
                  {canCreate && <th className="text-right px-4 py-3 font-semibold" />}
                </tr>
              </thead>
              <tbody>
                {visiblePOs.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-xs text-[#526056]">
                      {lang === 'lo' ? 'ຍັງບໍ່ມີໃບສັ່ງຊື້ PO.' : 'No purchase orders yet.'}
                    </td>
                  </tr>
                ) : (
                  visiblePOs.map((po) => {
                    const branch = branches.find((b) => b.id === po.branchId);
                    const payable = Math.max(0, po.receivedAmount - po.paidAmount);
                    return (
                      <tr key={po.id} className="border-b border-[#E5DFD3] last:border-0 hover:bg-[#FAF7F2]/60">
                        <td className="px-4 py-3 font-mono-num font-bold text-[#1A241E]">{po.poNumber}</td>
                        <td className="px-4 py-3">
                          <div className="font-semibold">{po.supplierName}</div>
                          <div className="text-xs text-[#526056]">
                            {branch ? (lang === 'lo' ? branch.nameLo : branch.name) : po.branchId}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono-num">
                          {formatMoney(po.totalAmount, settings.baseCurrency)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-num font-semibold text-[#14532D]">
                          {formatMoney(po.receivedAmount, settings.baseCurrency)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-num text-[#15803D]">
                          {formatMoney(po.paidAmount, settings.baseCurrency)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-num font-semibold text-amber-700">
                          {formatMoney(payable, settings.baseCurrency)}
                        </td>
                        <td className="px-4 py-3 text-center text-xs font-semibold font-mono-num">
                          {labelPoStatus(lang, po.status)}
                        </td>
                        {canCreate && (
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex gap-1.5">
                              {po.status !== 'received' && po.status !== 'cancelled' && (
                                <button
                                  type="button"
                                  onClick={() => openReceiveModal(po)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
                                >
                                  <PackageCheck className="w-3.5 h-3.5" />
                                  {lang === 'lo' ? 'ຮັບສິນຄ້າ' : 'Receive'}
                                </button>
                              )}
                              {payable > 0 && (
                                <button
                                  type="button"
                                  onClick={() => openPayModal(po)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
                                >
                                  <CreditCard className="w-3.5 h-3.5" />
                                  {lang === 'lo' ? 'ຈ່າຍເງິນ' : 'Pay'}
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Suppliers Tab */}
      {tab === 'suppliers' && (
        <div className="bg-white border border-[#E5DFD3] rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs text-[#526056]">
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ຊື່ຜູ້ສະໜອງ' : 'Supplier Name'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ເບີໂທ / ທີ່ຢູ່' : 'Contact'}</th>
                <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ໜີ້ຄ້າງຈ່າຍ' : 'Balance Due'}</th>
                {canCreate && <th className="text-right px-4 py-3 font-semibold" />}
              </tr>
            </thead>
            <tbody>
              {suppliers.map((s) => (
                <tr key={s.id} className="border-b border-[#E5DFD3] last:border-0">
                  <td className="px-4 py-3 font-semibold">{s.name}</td>
                  <td className="px-4 py-3 text-xs text-[#526056]">
                    {s.phone} · {s.address}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-num font-bold text-amber-700">
                    {formatMoney(s.balanceDue, settings.baseCurrency)}
                  </td>
                  {canCreate && (
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setEditingSup(s)}
                        className="px-2.5 py-1 rounded-lg border border-[#E5DFD3] text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
                      >
                        {lang === 'lo' ? 'ແກ້ໄຂ' : 'Edit'}
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Goods Receipts Tab */}
      {tab === 'receipts' && (
        <div className="bg-white border border-[#E5DFD3] rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs text-[#526056]">
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ເລກ GR' : 'GR #'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ວັນທີ' : 'Date'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ລາຍການທີ່ຮັບ' : 'Items Received'}</th>
                <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ມູນຄ່າ' : 'Value'}</th>
              </tr>
            </thead>
            <tbody>
              {visibleGRs.map((gr) => (
                <tr key={gr.id} className="border-b border-[#E5DFD3] last:border-0 text-xs">
                  <td className="px-4 py-3 font-mono-num font-bold">{gr.grNumber}</td>
                  <td className="px-4 py-3 font-mono-num text-[#526056]">{new Date(gr.createdAtMs).toLocaleString()}</td>
                  <td className="px-4 py-3">
                    {gr.items
                      .map((it) => {
                        const ing = ingredients.find((x) => x.id === it.ingredientId);
                        const nm = ing ? (lang === 'lo' ? ing.nameLo : ing.name) : it.ingredientName;
                        return `${nm} x${it.receivedQty}`;
                      })
                      .join(', ')}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-num font-semibold">
                    {formatMoney(gr.totalValue, settings.baseCurrency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create PO Modal */}
      <DraggableModal
        open={newPoOpen}
        onClose={() => setNewPoOpen(false)}
        maxWidthClass="max-w-2xl"
        title={lang === 'lo' ? 'ສ້າງໃບສັ່ງຊື້ PO' : 'Create Purchase Order'}
      >
        <form onSubmit={handleCreatePo} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ຜູ້ສະໜອງ' : 'Supplier'}</label>
              <select
                value={poSupplierId}
                onChange={(e) => setPoSupplierId(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm bg-white"
              >
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ໝາຍເຫດ' : 'Note'}</label>
              <input
                type="text"
                value={poNote}
                onChange={(e) => setPoNote(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#526056]">{lang === 'lo' ? 'ລາຍການສັ່ງຊື້' : 'PO Line Items'}</span>
              <button
                type="button"
                onClick={() => {
                  const first = ingredients[0];
                  if (!first) return;
                  setPoItems((prev) => [
                    ...prev,
                    {
                      ingredientId: first.id,
                      ingredientName: first.nameLo || first.name,
                      purchaseUnit: first.purchaseUnit,
                      conversionFactor: first.conversionFactor,
                      orderedQty: 1,
                      receivedQty: 0,
                      unitPrice: Math.round(first.wacCostPerBaseUnit * first.conversionFactor),
                    },
                  ]);
                }}
                className="text-xs font-semibold text-[#14532D] hover:underline cursor-pointer"
              >
                + {lang === 'lo' ? 'ເພີ່ມລາຍການ' : 'Add Line'}
              </button>
            </div>
            {poItems.map((it, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-[#FAF7F2] p-2 rounded-lg">
                <select
                  value={it.ingredientId}
                  onChange={(e) => {
                    const ing = ingredients.find((x) => x.id === e.target.value);
                    if (!ing) return;
                    setPoItems((prev) =>
                      prev.map((row, i) =>
                        i === idx
                          ? {
                              ...row,
                              ingredientId: ing.id,
                              ingredientName: ing.nameLo || ing.name,
                              purchaseUnit: ing.purchaseUnit,
                              conversionFactor: ing.conversionFactor,
                              unitPrice: Math.round(ing.wacCostPerBaseUnit * ing.conversionFactor),
                            }
                          : row,
                      ),
                    );
                  }}
                  className="col-span-5 h-8 px-2 rounded border border-[#E5DFD3] bg-white text-xs"
                >
                  {ingredients.map((ing) => (
                    <option key={ing.id} value={ing.id}>
                      {lang === 'lo' ? ing.nameLo : ing.name} ({ing.purchaseUnit})
                    </option>
                  ))}
                </select>
                <div className="col-span-3">
                  <FormattedNumberInput
                    value={it.orderedQty}
                    onValueChange={(v) =>
                      setPoItems((prev) => prev.map((r, i) => (i === idx ? { ...r, orderedQty: Number(v) || 0 } : r)))
                    }
                    className="w-full h-8 px-2 rounded border border-[#E5DFD3] bg-white text-xs font-mono-num"
                  />
                </div>
                <div className="col-span-3">
                  <FormattedNumberInput
                    value={it.unitPrice}
                    onValueChange={(v) =>
                      setPoItems((prev) => prev.map((r, i) => (i === idx ? { ...r, unitPrice: Number(v) || 0 } : r)))
                    }
                    className="w-full h-8 px-2 rounded border border-[#E5DFD3] bg-white text-xs font-mono-num"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setPoItems((prev) => prev.filter((_, i) => i !== idx))}
                  className="col-span-1 text-red-600 font-bold text-xs cursor-pointer"
                >
                  ×
                </button>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-[#E5DFD3]">
            <div className="text-sm font-bold font-mono-num">
              {lang === 'lo' ? 'ລວມ:' : 'Total:'}{' '}
              {formatMoney(
                poItems.reduce((s, i) => s + i.orderedQty * i.unitPrice, 0),
                settings.baseCurrency,
              )}
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setNewPoOpen(false)} className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold">
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold">
                {lang === 'lo' ? 'ສ້າງ PO' : 'Create PO'}
              </button>
            </div>
          </div>
        </form>
      </DraggableModal>

      {/* Partial/Full Goods Receipt Modal */}
      <DraggableModal
        open={Boolean(receivingPo)}
        onClose={() => setReceivingPo(null)}
        maxWidthClass="max-w-xl"
        title={lang === 'lo' ? `ຮັບສິນຄ້າເຂົ້າສາງ (${receivingPo?.poNumber})` : `Receive Goods (${receivingPo?.poNumber})`}
      >
        {receivingPo && (
          <form onSubmit={handleReceiveSubmit} className="space-y-4">
            <p className="text-xs text-[#526056]">
              {lang === 'lo'
                ? 'ສາມາດຮັບສິນຄ້າບາງສ່ວນໄດ້. ລະບົບຈະເພີ່ມສາງ, ປັບຕົ້ນທຶນ WAC ແລະ ບັນທຶກໜີ້ຕາມຈຳນວນທີ່ຮັບຈິງ.'
                : 'Supports partial receiving. Stock, WAC, and supplier payable increase only by actually received quantities.'}
            </p>
            <div className="space-y-2">
              {receivingPo.items.map((item) => {
                const rem = Math.max(0, item.orderedQty - item.receivedQty);
                const state = receiveLines[item.ingredientId] || { qtyReceived: 0, unitPrice: item.unitPrice, expiryDate: '' };
                return (
                  <div key={item.ingredientId} className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg p-3 space-y-2">
                    <div className="flex justify-between text-xs font-semibold">
                      <span>
                        {(() => {
                          const ing = ingredients.find((x) => x.id === item.ingredientId);
                          return ing ? (lang === 'lo' ? ing.nameLo : ing.name) : item.ingredientName;
                        })()}
                      </span>
                      <span className="font-mono-num text-[#526056]">
                        {lang === 'lo' ? 'ຄ້າງຮັບ:' : 'Remaining:'} {rem} {item.purchaseUnit}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[10px] text-[#526056]">{lang === 'lo' ? 'ຮັບຈິງ' : 'Qty Received'}</label>
                        <FormattedNumberInput
                          allowDecimal
                          max={rem}
                          value={state.qtyReceived}
                          onValueChange={(v) =>
                            setReceiveLines((prev) => ({
                              ...prev,
                              [item.ingredientId]: { ...state, qtyReceived: Number(v) || 0 },
                            }))
                          }
                          className="w-full h-8 px-2 rounded border border-[#E5DFD3] bg-white text-xs font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-[#526056]">{lang === 'lo' ? 'ລາຄາ/ໜ່ວຍຊື້' : 'Unit Price'}</label>
                        <FormattedNumberInput
                          value={state.unitPrice}
                          onValueChange={(v) =>
                            setReceiveLines((prev) => ({
                              ...prev,
                              [item.ingredientId]: { ...state, unitPrice: Number(v) || 0 },
                            }))
                          }
                          className="w-full h-8 px-2 rounded border border-[#E5DFD3] bg-white text-xs font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-[#526056]">{lang === 'lo' ? 'ໝົດອາຍຸ' : 'Expiry'}</label>
                        <input
                          type="date"
                          value={state.expiryDate}
                          onChange={(e) =>
                            setReceiveLines((prev) => ({
                              ...prev,
                              [item.ingredientId]: { ...state, expiryDate: e.target.value },
                            }))
                          }
                          className="w-full h-8 px-2 rounded border border-[#E5DFD3] bg-white text-xs"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            <input
              type="text"
              value={receiveNote}
              onChange={(e) => setReceiveNote(e.target.value)}
              placeholder={lang === 'lo' ? 'ໝາຍເຫດການຮັບສິນຄ້າ...' : 'Receipt note...'}
              className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-xs"
            />
            <div className="flex justify-end gap-2 pt-2 border-t border-[#E5DFD3]">
              <button type="button" onClick={() => setReceivingPo(null)} className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold">
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold">
                {lang === 'lo' ? 'ຢືນຢັນຮັບສິນຄ້າ' : 'Confirm Goods Receipt'}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      {/* Pay Supplier Modal */}
      <DraggableModal
        open={Boolean(payingPo)}
        onClose={() => setPayingPo(null)}
        maxWidthClass="max-w-md"
        title={lang === 'lo' ? `ຊຳລະໜີ້ຜູ້ສະໜອງ (${payingPo?.poNumber})` : `Pay Supplier (${payingPo?.poNumber})`}
      >
        {payingPo && (
          <form onSubmit={handlePaySubmit} className="space-y-3">
            <div className="text-xs text-[#526056]">
              {payingPo.supplierName} · {lang === 'lo' ? 'ຄ້າງຈ່າຍ:' : 'Due:'}{' '}
              <span className="font-mono-num font-bold text-amber-700">
                {formatMoney(Math.max(0, payingPo.receivedAmount - payingPo.paidAmount), settings.baseCurrency)}
              </span>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ຈ່າຍຈາກບັນຊີ' : 'Pay From Account'}</label>
              <select
                value={payAccountId}
                onChange={(e) => setPayAccountId(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm bg-white"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {lang === 'lo' ? a.nameLo : a.name} ({formatMoney(a.balance, a.currency)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ຈຳນວນເງິນທີ່ຈ່າຍ' : 'Payment Amount'}</label>
              <FormattedNumberInput
                value={payAmount}
                onValueChange={(v) => setPayAmount(Number(v) || 0)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#E5DFD3]">
              <button type="button" onClick={() => setPayingPo(null)} className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold">
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold">
                {lang === 'lo' ? 'ບັນທຶກການຈ່າຍເງິນ' : 'Record Payment'}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      {/* Supplier Edit Modal */}
      <DraggableModal
        open={Boolean(editingSup)}
        onClose={() => setEditingSup(null)}
        maxWidthClass="max-w-md"
        title={lang === 'lo' ? 'ຂໍ້ມູນຜູ້ສະໜອງ' : 'Supplier Details'}
      >
        {editingSup && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await saveSupplier(editingSup);
              setEditingSup(null);
            }}
            className="space-y-3"
          >
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ຊື່ຜູ້ສະໜອງ' : 'Name'}</label>
              <input
                type="text"
                required
                value={editingSup.name}
                onChange={(e) => setEditingSup({ ...editingSup, name: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ເບີໂທ' : 'Phone'}</label>
              <input
                type="text"
                value={editingSup.phone || ''}
                onChange={(e) => setEditingSup({ ...editingSup, phone: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ທີ່ຢູ່' : 'Address'}</label>
              <input
                type="text"
                value={editingSup.address || ''}
                onChange={(e) => setEditingSup({ ...editingSup, address: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#E5DFD3]">
              <button type="button" onClick={() => setEditingSup(null)} className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold">
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold">
                {lang === 'lo' ? 'ບັນທຶກ' : 'Save'}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>
    </div>
  );
}
