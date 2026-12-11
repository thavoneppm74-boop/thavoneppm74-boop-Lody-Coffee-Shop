import { useMemo, useState } from 'react';
import { ArrowLeftRight, CalendarClock, ClipboardList, Edit2, PackagePlus, Plus } from 'lucide-react';
import { labelIngCategory, labelStockMovementType } from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import type { Ingredient, StockMovementType } from '../types/cafe';
import { formatMoney, makeId } from '../utils/cafeMath';
import { DraggableModal } from './DraggableModal';
import { FormattedNumberInput } from './FormattedNumberInput';

export function InventoryView() {
  const {
    lang,
    can,
    branches,
    effectiveBranchId,
    selectedBranchId,
    ingredients,
    stockMovements,
    settings,
    saveIngredient,
    setIngredientKitchenStatus,
    recordStockMovement,
    transferBranchStock,
  } = useCafe();

  const canEdit = can('inventory', 'create') || can('inventory', 'edit');
  const canToggleKitchen = canEdit || can('kds', 'edit') || can('finance', 'create');
  const [tab, setTab] = useState<'stock' | 'batches' | 'ledger'>('stock');
  const [stockFilter, setStockFilter] = useState<'all' | 'to_buy'>('all');
  const [editingIng, setEditingIng] = useState<Ingredient | null>(null);
  const [movementModal, setMovementModal] = useState<{
    ingredient: Ingredient;
    type: StockMovementType;
    qtyBase: number;
    unitCost: number;
    expiryDate: string;
    note: string;
  } | null>(null);
  const [transferModal, setTransferModal] = useState<{
    ingredient: Ingredient;
    fromBranchId: string;
    toBranchId: string;
    qtyBase: number;
    note: string;
  } | null>(null);

  const activeBranchId = selectedBranchId === 'all' ? effectiveBranchId : selectedBranchId;

  const soonDate = useMemo(() => new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10), []);

  const allBatches = useMemo(() => {
    const rows: { ing: Ingredient; id: string; qtyBase: number; unitCost: number; expiryDate?: string; receivedAt: string }[] = [];
    for (const ing of ingredients) {
      for (const b of ing.batches || []) {
        if (b.qtyBase > 0) rows.push({ ing, ...b });
      }
    }
    return rows.sort((a, b) => (a.expiryDate || '9999-12-31').localeCompare(b.expiryDate || '9999-12-31'));
  }, [ingredients]);

  const filteredMovements = useMemo(() => {
    return stockMovements
      .filter((m) => selectedBranchId === 'all' || m.branchId === selectedBranchId)
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [selectedBranchId, stockMovements]);

  const toBuyCount = useMemo(
    () => ingredients.filter((i) => i.kitchenStatus === 'low' || i.kitchenStatus === 'out').length,
    [ingredients],
  );

  const visibleIngredients = useMemo(() => {
    if (stockFilter === 'to_buy') {
      return ingredients
        .filter((i) => i.kitchenStatus === 'low' || i.kitchenStatus === 'out')
        .sort((a, b) => (a.kitchenStatus === b.kitchenStatus ? 0 : a.kitchenStatus === 'out' ? -1 : 1));
    }
    return ingredients;
  }, [ingredients, stockFilter]);

  const openNewIngredient = () => {
    const branchStocks: Record<string, number> = {};
    for (const b of branches) branchStocks[b.id] = 0;
    setEditingIng({
      id: makeId('ing'),
      sku: `ING-${String(ingredients.length + 1).padStart(3, '0')}`,
      name: '',
      nameLo: '',
      category: 'General',
      baseUnit: 'g',
      purchaseUnit: 'kg',
      conversionFactor: 1000,
      minStock: 1000,
      wacCostPerBaseUnit: 0,
      branchStocks,
      batches: [],
    });
  };

  const handleSaveIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingIng || !editingIng.name.trim()) return;
    await saveIngredient(editingIng);
    setEditingIng(null);
  };

  const handleSaveMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movementModal) return;
    await recordStockMovement({
      branchId: activeBranchId,
      ingredientId: movementModal.ingredient.id,
      type: movementModal.type,
      qtyBase: movementModal.qtyBase,
      unitCost: movementModal.unitCost,
      expiryDate: movementModal.expiryDate || undefined,
      note: movementModal.note,
    });
    setMovementModal(null);
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferModal) return;
    await transferBranchStock({
      fromBranchId: transferModal.fromBranchId,
      toBranchId: transferModal.toBranchId,
      ingredientId: transferModal.ingredient.id,
      qtyBase: transferModal.qtyBase,
      note: transferModal.note,
    });
    setTransferModal(null);
  };

  return (
    <div className="space-y-5">
      {/* Header Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-white border border-[#E5DFD3] rounded-xl p-1">
          <button
            type="button"
            onClick={() => setTab('stock')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'stock' ? 'bg-[#14532D] text-white' : 'text-[#526056]'
            }`}
          >
            {lang === 'lo' ? `ສາງວັດຖຸດິບ (${ingredients.length})` : `Stock Levels (${ingredients.length})`}
          </button>
          <button
            type="button"
            onClick={() => setTab('batches')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'batches' ? 'bg-[#14532D] text-white' : 'text-[#526056]'
            }`}
          >
            <CalendarClock className="w-3.5 h-3.5" />
            {lang === 'lo' ? `ວັນໝົດອາຍຸ FEFO (${allBatches.length})` : `FEFO Batches (${allBatches.length})`}
          </button>
          <button
            type="button"
            onClick={() => setTab('ledger')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'ledger' ? 'bg-[#14532D] text-white' : 'text-[#526056]'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5" />
            {lang === 'lo' ? 'ປະຫວັດເຄື່ອນໄຫວສາງ' : 'Stock Ledger'}
          </button>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={openNewIngredient}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#14532D] text-white text-xs font-semibold hover:bg-[#166534] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {lang === 'lo' ? 'ເພີ່ມວັດຖຸດິບໃໝ່' : 'Add Ingredient'}
          </button>
        )}
      </div>

      {/* Stock Table */}
      {tab === 'stock' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-[#E5DFD3] rounded-xl px-4 py-2.5">
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setStockFilter('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  stockFilter === 'all' ? 'bg-[#14532D] text-white' : 'bg-[#FAF7F2] text-[#526056]'
                }`}
              >
                {lang === 'lo' ? `ທັງໝົດ (${ingredients.length})` : `All (${ingredients.length})`}
              </button>
              <button
                type="button"
                onClick={() => setStockFilter('to_buy')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  stockFilter === 'to_buy'
                    ? 'bg-red-700 text-white'
                    : toBuyCount > 0
                      ? 'bg-amber-50 text-amber-800 border border-amber-200'
                      : 'bg-[#FAF7F2] text-[#526056]'
                }`}
              >
                {lang === 'lo' ? `ລາຍການຕ້ອງຊື້ / ໝົດ (${toBuyCount})` : `To-Buy / Low (${toBuyCount})`}
              </button>
            </div>
            <span className="text-[11px] text-[#526056]">
              {lang === 'lo'
                ? 'ກົດ 1 ຄັ້ງເພື່ອແຈ້ງວ່າຂອງໃນຄົວ/ຕູ້ແຊ່ ພ້ອມໃຊ້ · ໃກ້ໝົດ · ໝົດແລ້ວ (ບໍ່ຕ້ອງຊັ່ງນ້ຳໜັກທຸກມື້)'
                : '1-tap kitchen/freezer availability status — no daily weighing required'}
            </span>
          </div>

          <div className="bg-white border border-[#E5DFD3] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs text-[#526056]">
                    <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ວັດຖຸດິບ / ບັນຈຸພັນ' : 'Ingredient / Packaging'}</th>
                    <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ສະຖານະໃນຄົວ (1 ຄລິກ)' : 'Kitchen Status'}</th>
                    <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ອັດຕາແປງໜ່ວຍ' : 'Unit Conversion'}</th>
                    <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຄົງເຫຼືອ' : 'On Hand'}</th>
                    <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຂັ້ນຕ່ຳ' : 'Min'}</th>
                    <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຕົ້ນທຶນ WAC' : 'WAC / Unit'}</th>
                    {canEdit && <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຈັດການ' : 'Actions'}</th>}
                  </tr>
                </thead>
                <tbody>
                  {visibleIngredients.length === 0 ? (
                    <tr>
                      <td colSpan={canEdit ? 7 : 6} className="px-4 py-8 text-center text-xs text-[#526056]">
                        {lang === 'lo' ? 'ບໍ່ມີລາຍການວັດຖຸດິບທີ່ໝົດ ຫຼື ໃກ້ໝົດ.' : 'No low or out-of-stock ingredients.'}
                      </td>
                    </tr>
                  ) : (
                    visibleIngredients.map((ing) => {
                      const qty =
                        selectedBranchId === 'all'
                          ? Object.values(ing.branchStocks).reduce((a, b) => a + b, 0)
                          : ing.branchStocks[selectedBranchId] || 0;
                      const threshold = selectedBranchId === 'all' ? ing.minStock * Math.max(1, branches.length) : ing.minStock;
                      const isLow = qty <= threshold;
                      const kStatus = ing.kitchenStatus || 'ok';
                      return (
                        <tr key={ing.id} className="border-b border-[#E5DFD3] last:border-0 hover:bg-[#FAF7F2]/60">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-[#1A241E]">{lang === 'lo' ? ing.nameLo : ing.name}</div>
                            <div className="text-xs text-[#526056] font-mono-num">
                              {ing.sku} · {labelIngCategory(lang, ing.category)}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="inline-flex items-center gap-1">
                              {(
                                [
                                  { id: 'ok', lo: 'ພ້ອມໃຊ້', en: 'Ready', activeCls: 'bg-[#14532D] text-white border-[#14532D]' },
                                  { id: 'low', lo: 'ໃກ້ໝົດ', en: 'Low', activeCls: 'bg-amber-600 text-white border-amber-600' },
                                  { id: 'out', lo: 'ໝົດ · ຊື້', en: 'Out', activeCls: 'bg-red-700 text-white border-red-700' },
                                ] as const
                              ).map((st) => {
                                const active = kStatus === st.id;
                                return (
                                  <button
                                    key={st.id}
                                    type="button"
                                    disabled={!canToggleKitchen}
                                    onClick={() => void setIngredientKitchenStatus(ing.id, st.id)}
                                    className={`px-2 py-1 rounded text-[11px] font-semibold border transition-colors ${
                                      active
                                        ? st.activeCls
                                        : 'bg-[#FAF7F2] text-[#526056] border-[#E5DFD3] hover:border-[#14532D]'
                                    } ${canToggleKitchen ? 'cursor-pointer' : 'opacity-60 cursor-default'}`}
                                  >
                                    {lang === 'lo' ? st.lo : st.en}
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs font-mono-num text-[#526056]">
                            1 {ing.purchaseUnit} = {ing.conversionFactor.toLocaleString()} {ing.baseUnit}
                          </td>
                          <td className={`px-4 py-3 text-right font-mono-num font-bold ${isLow ? 'text-red-700' : 'text-[#1A241E]'}`}>
                            {qty.toLocaleString()} {ing.baseUnit}
                          </td>
                          <td className="px-4 py-3 text-right font-mono-num text-xs text-[#526056]">
                            {threshold.toLocaleString()} {ing.baseUnit}
                          </td>
                          <td className="px-4 py-3 text-right font-mono-num text-xs">
                            {formatMoney(ing.wacCostPerBaseUnit, settings.baseCurrency)}/{ing.baseUnit}
                          </td>
                          {canEdit && (
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setMovementModal({
                                      ingredient: ing,
                                      type: 'receive',
                                      qtyBase: ing.conversionFactor,
                                      unitCost: ing.wacCostPerBaseUnit,
                                      expiryDate: '',
                                      note: '',
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
                                >
                                  <PackagePlus className="w-3.5 h-3.5 text-[#14532D]" />
                                  {lang === 'lo' ? 'ຮັບ/ປັບ' : 'Adjust'}
                                </button>
                                {branches.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setTransferModal({
                                        ingredient: ing,
                                        fromBranchId: activeBranchId,
                                        toBranchId: branches.find((b) => b.id !== activeBranchId)?.id || activeBranchId,
                                        qtyBase: 0,
                                        note: '',
                                      })
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
                                  >
                                    <ArrowLeftRight className="w-3.5 h-3.5" />
                                    {lang === 'lo' ? 'ໂອນ' : 'Transfer'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setEditingIng(ing)}
                                  className="p-1.5 rounded-lg border border-[#E5DFD3] hover:bg-[#FAF7F2] cursor-pointer"
                                  title={lang === 'lo' ? 'ແກ້ໄຂ' : 'Edit'}
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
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
        </div>
      )}

      {/* FEFO Batches Tab */}
      {tab === 'batches' && (
        <div className="bg-white border border-[#E5DFD3] rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs text-[#526056]">
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ວັດຖຸດິບ' : 'Ingredient'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ວັນຮັບເຂົ້າ' : 'Received'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ວັນໝົດອາຍຸ (FEFO)' : 'Expiry Date'}</th>
                <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຄົງເຫຼືອໃນ Lot' : 'Remaining'}</th>
                <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຕົ້ນທຶນ/ໜ່ວຍ' : 'Unit Cost'}</th>
              </tr>
            </thead>
            <tbody>
              {allBatches.map((b) => {
                const expiring = Boolean(b.expiryDate && b.expiryDate <= soonDate);
                return (
                  <tr key={b.id} className="border-b border-[#E5DFD3] last:border-0">
                    <td className="px-4 py-3 font-semibold">{lang === 'lo' ? b.ing.nameLo : b.ing.name}</td>
                    <td className="px-4 py-3 font-mono-num text-xs text-[#526056]">{b.receivedAt}</td>
                    <td className={`px-4 py-3 font-mono-num text-xs font-bold ${expiring ? 'text-red-700' : 'text-[#1A241E]'}`}>
                      {b.expiryDate || '—'} {expiring ? (lang === 'lo' ? '· ໃກ້ໝົດອາຍຸ' : '· Expiring soon') : ''}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num font-semibold">
                      {b.qtyBase.toLocaleString()} {b.ing.baseUnit}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-xs">
                      {formatMoney(b.unitCost, settings.baseCurrency)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Stock Ledger Tab */}
      {tab === 'ledger' && (
        <div className="bg-white border border-[#E5DFD3] rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs text-[#526056]">
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ເວລາ' : 'Time'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ສາຂາ' : 'Branch'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ວັດຖຸດິບ' : 'Ingredient'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ປະເພດ' : 'Type'}</th>
                <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຈຳນວນ' : 'Qty Delta'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ໝາຍເຫດ' : 'Note'}</th>
              </tr>
            </thead>
            <tbody>
              {filteredMovements.slice(0, 120).map((m) => {
                const branch = branches.find((b) => b.id === m.branchId);
                const ing = ingredients.find((i) => i.id === m.ingredientId);
                return (
                  <tr key={m.id} className="border-b border-[#E5DFD3] last:border-0 text-xs">
                    <td className="px-4 py-2.5 font-mono-num text-[#526056]">
                      {new Date(m.createdAtMs).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5">{branch ? (lang === 'lo' ? branch.nameLo : branch.name) : m.branchId}</td>
                    <td className="px-4 py-2.5 font-semibold text-[#1A241E]">
                      {ing ? (lang === 'lo' ? ing.nameLo : ing.name) : m.ingredientName}
                    </td>
                    <td className="px-4 py-2.5 font-mono-num">{labelStockMovementType(lang, m.type)}</td>
                    <td className={`px-4 py-2.5 text-right font-mono-num font-bold ${m.qtyBase >= 0 ? 'text-[#15803D]' : 'text-red-700'}`}>
                      {m.qtyBase >= 0 ? '+' : ''}
                      {m.qtyBase.toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 text-[#526056]">{m.note || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Edit/Add Ingredient Modal */}
      <DraggableModal
        open={Boolean(editingIng)}
        onClose={() => setEditingIng(null)}
        maxWidthClass="max-w-lg"
        title={lang === 'lo' ? 'ຂໍ້ມູນວັດຖຸດິບ / ບັນຈຸພັນ' : 'Ingredient Details'}
      >
        {editingIng && (
          <form onSubmit={handleSaveIngredient} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ລະຫັດ SKU' : 'SKU'}
                </label>
                <input
                  type="text"
                  required
                  value={editingIng.sku}
                  onChange={(e) => setEditingIng({ ...editingIng, sku: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ໝວດໝູ່' : 'Category'}
                </label>
                <input
                  type="text"
                  value={editingIng.category}
                  onChange={(e) => setEditingIng({ ...editingIng, category: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ຊື່ພາສາລາວ' : 'Lao Name'}
                </label>
                <input
                  type="text"
                  required
                  value={editingIng.nameLo}
                  onChange={(e) => setEditingIng({ ...editingIng, nameLo: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ຊື່ພາສາອັງກິດ' : 'English Name'}
                </label>
                <input
                  type="text"
                  required
                  value={editingIng.name}
                  onChange={(e) => setEditingIng({ ...editingIng, name: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ໜ່ວຍນັບພື້ນຖານ' : 'Base Unit'}
                </label>
                <select
                  value={editingIng.baseUnit}
                  onChange={(e) => setEditingIng({ ...editingIng, baseUnit: e.target.value as Ingredient['baseUnit'] })}
                  className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] text-sm bg-white"
                >
                  <option value="g">{lang === 'lo' ? 'g (ກຣາມ)' : 'g (grams)'}</option>
                  <option value="ml">{lang === 'lo' ? 'ml (ມິນລີລິດ)' : 'ml'}</option>
                  <option value="piece">{lang === 'lo' ? 'piece (ອັນ/ໜ່ວຍ)' : 'piece'}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ໜ່ວຍຊື້' : 'Purchase Unit'}
                </label>
                <select
                  value={editingIng.purchaseUnit}
                  onChange={(e) => setEditingIng({ ...editingIng, purchaseUnit: e.target.value as Ingredient['purchaseUnit'] })}
                  className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] text-sm bg-white"
                >
                  <option value="kg">{lang === 'lo' ? 'kg (ກິໂລກຣາມ)' : 'kg'}</option>
                  <option value="L">{lang === 'lo' ? 'L (ລິດ)' : 'L'}</option>
                  <option value="box">{lang === 'lo' ? 'box (ກ່ອງ/ແກັດ)' : 'box'}</option>
                  <option value="bag">{lang === 'lo' ? 'bag (ຖົງ)' : 'bag'}</option>
                  <option value="piece">{lang === 'lo' ? 'piece (ອັນ)' : 'piece'}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ອັດຕາແປງ' : 'Factor'}
                </label>
                <FormattedNumberInput
                  value={editingIng.conversionFactor}
                  onValueChange={(v) => setEditingIng({ ...editingIng, conversionFactor: Math.max(1, Number(v) || 1) })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? `ຈຳນວນຂັ້ນຕ່ຳ (${editingIng.baseUnit})` : `Min Stock (${editingIng.baseUnit})`}
                </label>
                <FormattedNumberInput
                  value={editingIng.minStock}
                  onValueChange={(v) => setEditingIng({ ...editingIng, minStock: Number(v) || 0 })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? `ຕົ້ນທຶນສະເລ່ຍ / ${editingIng.baseUnit}` : `WAC / ${editingIng.baseUnit}`}
                </label>
                <FormattedNumberInput
                  allowDecimal
                  value={editingIng.wacCostPerBaseUnit}
                  onValueChange={(v) => setEditingIng({ ...editingIng, wacCostPerBaseUnit: Number(v) || 0 })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#E5DFD3]">
              <button type="button" onClick={() => setEditingIng(null)} className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold">
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold">
                {lang === 'lo' ? 'ບັນທຶກ' : 'Save'}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      {/* Stock Movement Modal */}
      <DraggableModal
        open={Boolean(movementModal)}
        onClose={() => setMovementModal(null)}
        maxWidthClass="max-w-md"
        title={lang === 'lo' ? 'ບັນທຶກຮັບ / ເບີກ / ນັບສາງ / ເສຍຫາຍ' : 'Record Stock Movement'}
      >
        {movementModal && (
          <form onSubmit={handleSaveMovement} className="space-y-3">
            <div className="text-sm font-bold text-[#1A241E]">
              {lang === 'lo' ? movementModal.ingredient.nameLo : movementModal.ingredient.name}
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ປະເພດການເຄື່ອນໄຫວ' : 'Movement Type'}
              </label>
              <select
                value={movementModal.type}
                onChange={(e) => setMovementModal({ ...movementModal, type: e.target.value as StockMovementType })}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm bg-white"
              >
                <option value="receive">{lang === 'lo' ? 'ຮັບເຂົ້າສາງ' : 'Receive Stock'}</option>
                <option value="issue">{lang === 'lo' ? 'ເບີກໃຊ້' : 'Issue / Usage'}</option>
                <option value="spoilage">{lang === 'lo' ? 'ເສຍຫາຍ / ໝົດອາຍຸ' : 'Spoilage / Waste'}</option>
                <option value="count_adjust">{lang === 'lo' ? 'ປັບຍອດຕາມການນັບຈິງ' : 'Physical Count Target'}</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {movementModal.type === 'count_adjust'
                    ? lang === 'lo'
                      ? `ຈຳນວນທີ່ນັບໄດ້ (${movementModal.ingredient.baseUnit})`
                      : `Counted Qty (${movementModal.ingredient.baseUnit})`
                    : lang === 'lo'
                      ? `ຈຳນວນ (${movementModal.ingredient.baseUnit})`
                      : `Quantity (${movementModal.ingredient.baseUnit})`}
                </label>
                <FormattedNumberInput
                  allowDecimal
                  value={movementModal.qtyBase}
                  onValueChange={(v) => setMovementModal({ ...movementModal, qtyBase: Number(v) || 0 })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                />
              </div>
              {movementModal.type === 'receive' && (
                <div>
                  <label className="block text-xs font-semibold text-[#526056] mb-1">
                    {lang === 'lo' ? `ຕົ້ນທຶນ/${movementModal.ingredient.baseUnit}` : `Cost/${movementModal.ingredient.baseUnit}`}
                  </label>
                  <FormattedNumberInput
                    allowDecimal
                    value={movementModal.unitCost}
                    onValueChange={(v) => setMovementModal({ ...movementModal, unitCost: Number(v) || 0 })}
                    className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                  />
                </div>
              )}
            </div>
            {movementModal.type === 'receive' && (
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ວັນໝົດອາຍຸ (FEFO)' : 'Expiry Date (FEFO)'}
                </label>
                <input
                  type="date"
                  value={movementModal.expiryDate}
                  onChange={(e) => setMovementModal({ ...movementModal, expiryDate: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ໝາຍເຫດ' : 'Note'}</label>
              <input
                type="text"
                value={movementModal.note}
                onChange={(e) => setMovementModal({ ...movementModal, note: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#E5DFD3]">
              <button type="button" onClick={() => setMovementModal(null)} className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold">
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold">
                {lang === 'lo' ? 'ບັນທຶກ' : 'Submit'}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      {/* Transfer Branch Modal */}
      <DraggableModal
        open={Boolean(transferModal)}
        onClose={() => setTransferModal(null)}
        maxWidthClass="max-w-md"
        title={lang === 'lo' ? 'ໂອນສາງລະຫວ່າງສາຂາ' : 'Inter-Branch Stock Transfer'}
      >
        {transferModal && (
          <form onSubmit={handleTransfer} className="space-y-3">
            <div className="text-sm font-bold">{lang === 'lo' ? transferModal.ingredient.nameLo : transferModal.ingredient.name}</div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ຈາກສາຂາ' : 'From Branch'}</label>
                <select
                  value={transferModal.fromBranchId}
                  onChange={(e) => setTransferModal({ ...transferModal, fromBranchId: e.target.value })}
                  className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] text-xs bg-white"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {lang === 'lo' ? b.nameLo : b.name} ({(transferModal.ingredient.branchStocks[b.id] || 0).toLocaleString()})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ໄປສາຂາ' : 'To Branch'}</label>
                <select
                  value={transferModal.toBranchId}
                  onChange={(e) => setTransferModal({ ...transferModal, toBranchId: e.target.value })}
                  className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] text-xs bg-white"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {lang === 'lo' ? b.nameLo : b.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? `ຈຳນວນໂອນ (${transferModal.ingredient.baseUnit})` : `Transfer Qty (${transferModal.ingredient.baseUnit})`}
              </label>
              <FormattedNumberInput
                value={transferModal.qtyBase}
                onValueChange={(v) => setTransferModal({ ...transferModal, qtyBase: Number(v) || 0 })}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ໝາຍເຫດ' : 'Note'}</label>
              <input
                type="text"
                value={transferModal.note}
                onChange={(e) => setTransferModal({ ...transferModal, note: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#E5DFD3]">
              <button type="button" onClick={() => setTransferModal(null)} className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold">
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold">
                {lang === 'lo' ? 'ໂອນສາງ' : 'Transfer Now'}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>
    </div>
  );
}
