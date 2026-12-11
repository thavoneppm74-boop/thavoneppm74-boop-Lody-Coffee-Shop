import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Clock,
  Gift,
  Layers,
  Pencil,
  Percent,
  Plus,
  Search,
  Sparkles,
  Tag,
  Ticket,
  Trash2,
} from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import { Promotion, PromotionType } from '../types/cafe';
import { formatMoney } from '../utils/cafeMath';
import { isPromotionActiveNow } from '../utils/promoEngine';
import { tr } from '../constants/i18n';
import { syncEnFromLo } from '../utils/laoAutoFill';
import { DraggableModal } from './DraggableModal';
import { ConfirmModal } from './ConfirmModal';
import { FormattedNumberInput } from './FormattedNumberInput';

const TYPE_META: Record<
  PromotionType,
  { lo: string; en: string; badgeClass: string; icon: React.FC<{ className?: string }> }
> = {
  percent_off: {
    lo: 'ຫຼຸດເປັນ %',
    en: '% Off',
    badgeClass: 'bg-emerald-50 text-[#14532D] border-emerald-200',
    icon: Percent,
  },
  fixed_off: {
    lo: 'ຫຼຸດເປັນເງິນ',
    en: 'Fixed Off',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    icon: Tag,
  },
  buy_x_get_y: {
    lo: 'ຊື້ X ແຖມ Y',
    en: 'Buy X Get Y',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: Gift,
  },
  combo: {
    lo: 'ຊຸດຄອມໂບ',
    en: 'Combo Deal',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
    icon: Layers,
  },
};

export const PromotionsView: React.FC = () => {
  const {
    language,
    settings,
    branches,
    activeBranchId,
    categories,
    products,
    promotions,
    savePromotion,
    deletePromotion,
    hasPermission,
  } = useCafe();

  const canManage =
    hasPermission('menu', 'edit') ||
    hasPermission('menu', 'create') ||
    hasPermission('settings', 'edit');
  const baseCurrency = settings?.baseCurrency || 'LAK';

  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<'all' | PromotionType>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'inactive'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Promotion | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Promotion | null>(null);
  const [saving, setSaving] = useState(false);

  // Form fields
  const [branchId, setBranchId] = useState('all');
  const [nameLo, setNameLo] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<PromotionType>('percent_off');
  const [code, setCode] = useState('');
  const [value, setValue] = useState<number>(10);
  const [minOrderAmount, setMinOrderAmount] = useState<number>(0);
  const [maxDiscountAmount, setMaxDiscountAmount] = useState<number>(0);
  const [buyQty, setBuyQty] = useState<number>(2);
  const [getQty, setGetQty] = useState<number>(1);
  const [comboPrice, setComboPrice] = useState<number>(0);
  const [targetCategoryIds, setTargetCategoryIds] = useState<string[]>([]);
  const [targetProductIds, setTargetProductIds] = useState<string[]>([]);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [applyPos, setApplyPos] = useState(true);
  const [applyOnline, setApplyOnline] = useState(true);
  const [isActive, setIsActive] = useState(true);
  const [prodSearch, setProdSearch] = useState('');

  const openCreate = () => {
    setEditing(null);
    setBranchId('all');
    setNameLo('');
    setName('');
    setDescription('');
    setType('percent_off');
    setCode('');
    setValue(10);
    setMinOrderAmount(0);
    setMaxDiscountAmount(0);
    setBuyQty(2);
    setGetQty(1);
    setComboPrice(0);
    setTargetCategoryIds([]);
    setTargetProductIds([]);
    setStartDate('');
    setEndDate('');
    setStartTime('');
    setEndTime('');
    setApplyPos(true);
    setApplyOnline(true);
    setIsActive(true);
    setProdSearch('');
    setModalOpen(true);
  };

  const openEdit = (p: Promotion) => {
    setEditing(p);
    setBranchId(p.branchId || 'all');
    setNameLo(p.nameLo || p.name);
    setName(p.name || p.nameLo);
    setDescription(p.description || '');
    setType(p.type);
    setCode(p.code || '');
    setValue(p.value || 0);
    setMinOrderAmount(p.minOrderAmount || 0);
    setMaxDiscountAmount(p.maxDiscountAmount || 0);
    setBuyQty(p.buyQty || 2);
    setGetQty(p.getQty || 1);
    setComboPrice(p.comboPrice || 0);
    setTargetCategoryIds(p.targetCategoryIds || []);
    setTargetProductIds(p.targetProductIds || []);
    setStartDate(p.startDate || '');
    setEndDate(p.endDate || '');
    setStartTime(p.startTime || '');
    setEndTime(p.endTime || '');
    setApplyPos(p.applyPos);
    setApplyOnline(p.applyOnline);
    setIsActive(p.isActive);
    setProdSearch('');
    setModalOpen(true);
  };

  const toggleId = (list: string[], id: string, max: number) => {
    if (list.includes(id)) return list.filter((x) => x !== id);
    if (list.length >= max) return list;
    return [...list, id];
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameLo.trim() && !name.trim()) return;
    setSaving(true);
    try {
      await savePromotion({
        id: editing?.id,
        branchId,
        nameLo: nameLo.trim() || name.trim(),
        name: name.trim() || nameLo.trim(),
        description: description.trim() || undefined,
        type,
        code: code.trim() ? code.trim().toUpperCase().replace(/\s+/g, '') : undefined,
        value:
          type === 'percent_off'
            ? Math.min(100, Math.max(1, value || 0))
            : type === 'fixed_off' || type === 'combo'
              ? Math.max(0, value || 0)
              : 0,
        minOrderAmount: minOrderAmount > 0 ? minOrderAmount : undefined,
        maxDiscountAmount: type === 'percent_off' && maxDiscountAmount > 0 ? maxDiscountAmount : undefined,
        buyQty: type === 'buy_x_get_y' ? Math.max(1, Math.round(buyQty || 1)) : undefined,
        getQty: type === 'buy_x_get_y' ? Math.max(1, Math.round(getQty || 1)) : undefined,
        comboPrice: type === 'combo' && comboPrice > 0 ? comboPrice : undefined,
        targetCategoryIds: targetCategoryIds.length > 0 ? targetCategoryIds : undefined,
        targetProductIds: targetProductIds.length > 0 ? targetProductIds : undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        startTime: startTime || undefined,
        endTime: endTime || undefined,
        applyPos,
        applyOnline,
        isActive,
      });
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleQuickToggle = async (p: Promotion) => {
    await savePromotion({
      id: p.id,
      branchId: p.branchId,
      name: p.name,
      nameLo: p.nameLo,
      description: p.description,
      type: p.type,
      code: p.code,
      value: p.value,
      minOrderAmount: p.minOrderAmount,
      maxDiscountAmount: p.maxDiscountAmount,
      buyQty: p.buyQty,
      getQty: p.getQty,
      comboPrice: p.comboPrice,
      targetCategoryIds: p.targetCategoryIds,
      targetProductIds: p.targetProductIds,
      startDate: p.startDate,
      endDate: p.endDate,
      startTime: p.startTime,
      endTime: p.endTime,
      applyPos: p.applyPos,
      applyOnline: p.applyOnline,
      isActive: !p.isActive,
    });
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return promotions
      .filter((p) => {
        if (filterType !== 'all' && p.type !== filterType) return false;
        if (filterStatus === 'active' && !p.isActive) return false;
        if (filterStatus === 'inactive' && p.isActive) return false;
        if (!q) return true;
        return (
          (p.nameLo || '').toLowerCase().includes(q) ||
          (p.name || '').toLowerCase().includes(q) ||
          (p.code || '').toLowerCase().includes(q) ||
          (p.description || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => Number(b.isActive) - Number(a.isActive) || (b.usageCount || 0) - (a.usageCount || 0));
  }, [promotions, search, filterType, filterStatus]);

  const activeNowCount = useMemo(
    () =>
      promotions.filter(
        (p) =>
          isPromotionActiveNow(p, activeBranchId, 'pos') ||
          isPromotionActiveNow(p, activeBranchId, 'online')
      ).length,
    [promotions, activeBranchId]
  );
  const couponCount = useMemo(() => promotions.filter((p) => Boolean(p.code?.trim())).length, [promotions]);
  const totalUses = useMemo(() => promotions.reduce((s, p) => s + (p.usageCount || 0), 0), [promotions]);

  const filteredProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    return products
      .filter((p) => p.isActive)
      .filter(
        (p) =>
          !q ||
          (p.nameLo || '').toLowerCase().includes(q) ||
          (p.name || '').toLowerCase().includes(q) ||
          (p.sku || '').toLowerCase().includes(q)
      )
      .slice(0, 60);
  }, [products, prodSearch]);

  const renderValueLabel = (p: Promotion) => {
    if (p.type === 'percent_off') {
      return `${p.value}%${
        p.maxDiscountAmount ? ` (${tr(language, 'ສູງສຸດ', 'max')} ${formatMoney(p.maxDiscountAmount, baseCurrency)})` : ''
      }`;
    }
    if (p.type === 'fixed_off') return `-${formatMoney(p.value, baseCurrency)}`;
    if (p.type === 'buy_x_get_y') {
      return tr(
        language,
        `ຊື້ ${p.buyQty || 1} ແຖມ ${p.getQty || 1}`,
        `Buy ${p.buyQty || 1} Get ${p.getQty || 1}`
      );
    }
    if (p.comboPrice && p.comboPrice > 0) {
      return `${tr(language, 'ຊຸດລະ', 'Set')} ${formatMoney(p.comboPrice, baseCurrency)}`;
    }
    return `${tr(language, 'ຫຼຸດ', 'Save')} ${formatMoney(p.value, baseCurrency)}`;
  };

  return (
    <div className="w-full space-y-5">
      {/* Header */}
      <div className="flex flex-nowrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-[#1A241E] flex items-center gap-2">
            <Ticket className="w-6 h-6 text-[#14532D] shrink-0" />
            {tr(language, 'ໂປຣໂມຊັ້ນ & ຄູປອງສ່ວນຫຼຸດ', 'Promotions & Coupons')}
          </h1>
          <p className="text-xs text-[#6B756D] mt-0.5 truncate">
            {tr(
              language,
              'ຕັ້ງຄ່າສ່ວນຫຼຸດ %, ຫຼຸດເປັນເງິນ, ຊື້ X ແຖມ Y, ຊຸດຄອມໂບ, Happy Hour ແລະ ລະຫັດຄູປອງ (ໃຊ້ໄດ້ທັງ POS ແລະ ໜ້າສັ່ງອອນລາຍ)',
              'Configure % off, fixed discounts, Buy X Get Y, combos, Happy Hour, and coupon codes for POS & Online Storefront.'
            )}
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#166534] shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {tr(language, 'ສ້າງໂປຣໂມຊັ້ນໃໝ່', 'New Promotion')}
          </button>
        )}
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-4 gap-3">
        <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4">
          <div className="text-[11px] font-semibold text-[#6B756D]">
            {tr(language, 'ໂປຣໂມຊັ້ນທັງໝົດ', 'Total Promotions')}
          </div>
          <div className="text-2xl font-bold font-mono-num text-[#1A241E] mt-1">{promotions.length}</div>
        </div>
        <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4">
          <div className="text-[11px] font-semibold text-[#14532D]">
            {tr(language, 'ກຳລັງໃຊ້ງານຕອນນີ້', 'Active Right Now')}
          </div>
          <div className="text-2xl font-bold font-mono-num text-[#14532D] mt-1">{activeNowCount}</div>
        </div>
        <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4">
          <div className="text-[11px] font-semibold text-[#B45309]">
            {tr(language, 'ລະຫັດຄູປອງ', 'Coupon Codes')}
          </div>
          <div className="text-2xl font-bold font-mono-num text-[#B45309] mt-1">{couponCount}</div>
        </div>
        <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4">
          <div className="text-[11px] font-semibold text-[#6B756D]">
            {tr(language, 'ຈຳນວນທີ່ຖືກນຳໃຊ້', 'Total Redemptions')}
          </div>
          <div className="text-2xl font-bold font-mono-num text-[#1A241E] mt-1">{totalUses}</div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-[#E5DFD3] rounded-2xl p-3 flex flex-nowrap items-center gap-2.5 overflow-x-auto no-scrollbar">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#6B756D] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr(language, 'ຄົ້ນຫາຊື່ໂປຣໂມຊັ້ນ ຫຼື ລະຫັດຄູປອງ...', 'Search name or coupon code...')}
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E5DFD3] text-xs bg-[#FAF7F2] focus:outline-none focus:border-[#14532D]"
          />
        </div>
        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value as 'all' | PromotionType)}
          className="px-3 py-2 rounded-xl border border-[#E5DFD3] text-xs font-semibold bg-white shrink-0"
        >
          <option value="all">{tr(language, 'ທຸກປະເພດ', 'All Types')}</option>
          {(Object.keys(TYPE_META) as PromotionType[]).map((t) => (
            <option key={t} value={t}>
              {language === 'lo' ? TYPE_META[t].lo : TYPE_META[t].en}
            </option>
          ))}
        </select>
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value as 'all' | 'active' | 'inactive')}
          className="px-3 py-2 rounded-xl border border-[#E5DFD3] text-xs font-semibold bg-white shrink-0"
        >
          <option value="all">{tr(language, 'ທຸກສະຖານະ', 'All Status')}</option>
          <option value="active">{tr(language, 'ເປີດໃຊ້ງານ', 'Active')}</option>
          <option value="inactive">{tr(language, 'ປິດຊົ່ວຄາວ', 'Inactive')}</option>
        </select>
      </div>

      {/* Promotions Grid */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-dashed border-[#D6CFC2] rounded-2xl p-10 text-center space-y-2">
          <Sparkles className="w-8 h-8 text-[#B45309]/70 mx-auto" />
          <div className="font-bold text-sm text-[#1A241E]">
            {tr(language, 'ຍັງບໍ່ມີໂປຣໂມຊັ້ນ', 'No promotions yet')}
          </div>
          <p className="text-xs text-[#6B756D]">
            {tr(
              language,
              'ກົດ "ສ້າງໂປຣໂມຊັ້ນໃໝ່" ເພື່ອເພີ່ມ Happy Hour, ຊື້ 2 ແຖມ 1, ຫຼື ຄູປອງສ່ວນຫຼຸດ.',
              'Click "New Promotion" to create Happy Hour deals, Buy 2 Get 1, or coupon codes.'
            )}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3.5">
          {filtered.map((p) => {
            const meta = TYPE_META[p.type];
            const Icon = meta.icon;
            const livePos = isPromotionActiveNow(p, activeBranchId, 'pos');
            const liveOnline = isPromotionActiveNow(p, activeBranchId, 'online');
            const liveNow = livePos || liveOnline;
            return (
              <div
                key={p.id}
                className={`bg-white border rounded-2xl p-4 flex flex-col justify-between gap-3 transition ${
                  p.isActive ? 'border-[#E5DFD3]' : 'border-[#E5DFD3] opacity-65'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold ${meta.badgeClass}`}
                        >
                          <Icon className="w-3 h-3" />
                          {language === 'lo' ? meta.lo : meta.en}
                        </span>
                        {p.code ? (
                          <span className="px-2 py-0.5 rounded-md bg-[#1A241E] text-white font-mono-num text-[10px] font-bold tracking-wider">
                            {p.code}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-[#FAF7F2] border border-[#E5DFD3] text-[#14532D] text-[10px] font-bold">
                            {tr(language, 'ອັດຕະໂນມັດ', 'AUTO')}
                          </span>
                        )}
                        {liveNow && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-[#14532D] text-[10px] font-bold">
                            ● LIVE
                          </span>
                        )}
                      </div>
                      <h3 className="font-bold text-base text-[#1A241E] mt-1.5 truncate">
                        {language === 'lo' ? p.nameLo : p.name}
                      </h3>
                      {p.description && (
                        <p className="text-xs text-[#6B756D] line-clamp-2 mt-0.5">{p.description}</p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-base font-extrabold font-mono-num text-[#14532D]">
                        {renderValueLabel(p)}
                      </div>
                      <div className="text-[10px] text-[#6B756D] font-mono-num mt-0.5">
                        {tr(language, `ໃຊ້ແລ້ວ ${p.usageCount || 0} ຄັ້ງ`, `${p.usageCount || 0} uses`)}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[#5C665E] pt-1 border-t border-dashed border-[#E5DFD3]">
                    {p.minOrderAmount ? (
                      <span className="font-mono-num">
                        {tr(language, 'ຂັ້ນຕ່ຳ', 'Min')}: {formatMoney(p.minOrderAmount, baseCurrency)}
                      </span>
                    ) : null}
                    {(p.startDate || p.endDate) && (
                      <span className="inline-flex items-center gap-1 font-mono-num">
                        <Calendar className="w-3 h-3 text-[#6B756D]" />
                        {p.startDate || '...'} → {p.endDate || '...'}
                      </span>
                    )}
                    {(p.startTime || p.endTime) && (
                      <span className="inline-flex items-center gap-1 font-mono-num text-[#B45309] font-semibold">
                        <Clock className="w-3 h-3" />
                        {p.startTime || '00:00'}–{p.endTime || '23:59'}
                      </span>
                    )}
                    <span>
                      {p.applyPos && p.applyOnline
                        ? 'POS + Online'
                        : p.applyPos
                          ? 'POS Only'
                          : p.applyOnline
                            ? 'Online Only'
                            : '-'}
                    </span>
                    {(p.targetCategoryIds?.length || 0) > 0 && (
                      <span>
                        {tr(
                          language,
                          `${p.targetCategoryIds!.length} ໝວດໝູ່`,
                          `${p.targetCategoryIds!.length} categories`
                        )}
                      </span>
                    )}
                    {(p.targetProductIds?.length || 0) > 0 && (
                      <span>
                        {tr(
                          language,
                          `${p.targetProductIds!.length} ເມນູ`,
                          `${p.targetProductIds!.length} items`
                        )}
                      </span>
                    )}
                  </div>
                </div>

                {canManage && (
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F0EAE0]">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={p.isActive}
                        onChange={() => void handleQuickToggle(p)}
                      />
                      <span>
                        {p.isActive
                          ? tr(language, 'ເປີດໃຊ້ງານ', 'Active')
                          : tr(language, 'ປິດຢູ່', 'Disabled')}
                      </span>
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5 text-[#14532D]" />
                        {tr(language, 'ແກ້ໄຂ', 'Edit')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(p)}
                        className="p-1.5 rounded-lg border border-[#E5DFD3] text-red-600 hover:bg-red-50 cursor-pointer"
                        aria-label="Delete promotion"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Promotion Modal */}
      <DraggableModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        storageKey="promotion_editor_modal"
        title={
          editing
            ? tr(language, 'ແກ້ໄຂໂປຣໂມຊັ້ນ', 'Edit Promotion')
            : tr(language, 'ສ້າງໂປຣໂມຊັ້ນໃໝ່', 'Create Promotion')
        }
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* Type selector */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(Object.keys(TYPE_META) as PromotionType[]).map((t) => {
              const Icon = TYPE_META[t].icon;
              const active = type === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setType(t)}
                  className={`flex items-center justify-center gap-1.5 px-2.5 py-2.5 rounded-xl border font-bold transition cursor-pointer ${
                    active
                      ? 'bg-[#14532D] text-white border-[#14532D]'
                      : 'bg-[#FAF7F2] text-[#3E4740] border-[#E5DFD3] hover:bg-[#EFE9DD]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {language === 'lo' ? TYPE_META[t].lo : TYPE_META[t].en}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">
                {tr(language, 'ຊື່ໂປຣໂມຊັ້ນ (ລາວ) *', 'Name (Lao) *')}
              </label>
              <input
                required
                value={nameLo}
                onChange={(e) => {
                  const v = e.target.value;
                  setName((prev) => syncEnFromLo(nameLo, v, prev));
                  setNameLo(v);
                }}
                placeholder={tr(language, 'ເຊັ່ນ Happy Hour ຫຼຸດ 20% ຫຼື ຊື້ 2 ແຖມ 1', 'e.g. Happy Hour 20% Off')}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">
                {tr(language, 'ຊື່ໂປຣໂມຊັ້ນ (English)', 'Name (English)')}
              </label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Happy Hour 20% Off"
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">
                {tr(language, 'ລະຫັດຄູປອງ (ປ່ອຍວ່າງ = ຫຼຸດອັດຕະໂນມັດ)', 'Coupon Code (blank = auto)')}
              </label>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/\s+/g, ''))}
                placeholder="COFFEE20"
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] font-mono-num uppercase tracking-wider"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">{tr(language, 'ສາຂາ', 'Branch')}</label>
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white"
              >
                <option value="all">{tr(language, 'ທຸກສາຂາ', 'All Branches')}</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {language === 'lo' ? b.nameLo : b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">
                {tr(language, 'ຍອດສັ່ງຂັ້ນຕ່ຳ (₭)', 'Min Order (₭)')}
              </label>
              <FormattedNumberInput
                min={0}
                value={minOrderAmount}
                onChange={setMinOrderAmount}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3]"
              />
            </div>
          </div>

          {/* Type-specific value inputs */}
          {type === 'percent_off' && (
            <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3]">
              <div>
                <label className="block font-semibold mb-1">
                  {tr(language, 'ສ່ວນຫຼຸດ (%) *', 'Discount (%) *')}
                </label>
                <FormattedNumberInput
                  min={1}
                  max={100}
                  value={value}
                  onChange={(v) => setValue(Math.min(100, Math.max(0, v)))}
                  className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white font-bold"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">
                  {tr(language, 'ຫຼຸດສູງສຸດ (₭, 0 = ບໍ່ຈຳກັດ)', 'Max Discount Cap (0 = none)')}
                </label>
                <FormattedNumberInput
                  min={0}
                  value={maxDiscountAmount}
                  onChange={setMaxDiscountAmount}
                  className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white"
                />
              </div>
            </div>
          )}

          {type === 'fixed_off' && (
            <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3]">
              <label className="block font-semibold mb-1">
                {tr(language, 'ຈຳນວນເງິນສ່ວນຫຼຸດ (₭) *', 'Fixed Discount Amount (₭) *')}
              </label>
              <FormattedNumberInput
                min={0}
                value={value}
                onChange={setValue}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white font-bold"
              />
            </div>
          )}

          {type === 'buy_x_get_y' && (
            <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-amber-50/60 border border-amber-200">
              <div>
                <label className="block font-semibold mb-1">
                  {tr(language, 'ຊື້ (X ຈຳນວນ)', 'Buy Qty (X)')}
                </label>
                <FormattedNumberInput
                  min={1}
                  max={50}
                  allowDecimal={false}
                  value={buyQty}
                  onChange={(v) => setBuyQty(Math.max(1, Math.round(v || 1)))}
                  className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white font-bold"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">
                  {tr(language, 'ແຖມຟຣີ (Y ຈຳນວນ — ລາຄາຖືກສຸດ)', 'Get Free Qty (Y — cheapest)')}
                </label>
                <FormattedNumberInput
                  min={1}
                  max={50}
                  allowDecimal={false}
                  value={getQty}
                  onChange={(v) => setGetQty(Math.max(1, Math.round(v || 1)))}
                  className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white font-bold"
                />
              </div>
            </div>
          )}

          {type === 'combo' && (
            <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-violet-50/60 border border-violet-200">
              <div>
                <label className="block font-semibold mb-1">
                  {tr(language, 'ລາຄາພິເສດຕໍ່ຊຸດ (₭)', 'Combo Set Price (₭)')}
                </label>
                <FormattedNumberInput
                  min={0}
                  value={comboPrice}
                  onChange={setComboPrice}
                  className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white font-bold"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">
                  {tr(language, 'ຫຼື ຫຼຸດເງິນຕໍ່ຊຸດ (₭)', 'Or Discount per Set (₭)')}
                </label>
                <FormattedNumberInput
                  min={0}
                  value={value}
                  onChange={setValue}
                  className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white"
                />
              </div>
              <p className="col-span-2 text-[11px] text-violet-900">
                {tr(
                  language,
                  'ເລືອກເມນູທີ່ຕ້ອງສັ່ງຄົບໃນຊຸດດ້ານລຸ່ມ (ເຊັ່ນ ກາເຟ + ເຄັກ). ຖ້າຕັ້ງລາຄາຊຸດ ລະບົບຈະຫຼຸດສ່ວນຕ່າງໃຫ້ອັດຕະໂນມັດ.',
                  'Pick the required items in the combo below (e.g. Coffee + Cake). If set price is filled, the savings are calculated automatically.'
                )}
              </p>
            </div>
          )}

          {/* Date & Time window */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-semibold mb-1">{tr(language, 'ເລີ່ມວັນທີ', 'Start Date')}</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">{tr(language, 'ສິ້ນສຸດວັນທີ', 'End Date')}</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">{tr(language, 'ເວລາເລີ່ມ (Happy Hour)', 'Start Time')}</label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">{tr(language, 'ເວລາສິ້ນສຸດ', 'End Time')}</label>
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3]"
              />
            </div>
          </div>

          {/* Scope: categories & products */}
          <div className="space-y-2 p-3 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3]">
            <div className="font-bold text-[#1A241E]">
              {tr(
                language,
                'ຂອບເຂດເມນູ (ບໍ່ເລືອກ = ໃຊ້ໄດ້ທຸກເມນູ)',
                'Target Scope (leave empty for all items)'
              )}
            </div>
            {type !== 'combo' && (
              <div>
                <div className="text-[11px] font-semibold text-[#5C665E] mb-1">
                  {tr(language, 'ໝວດໝູ່ທີ່ເຂົ້າຮ່ວມ:', 'Eligible Categories:')}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {categories
                    .filter((c) => c.isActive)
                    .map((c) => {
                      const active = targetCategoryIds.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setTargetCategoryIds((prev) => toggleId(prev, c.id, 20))}
                          className={`px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                            active
                              ? 'bg-[#14532D] text-white border-[#14532D]'
                              : 'bg-white text-[#3E4740] border-[#E5DFD3]'
                          }`}
                        >
                          {language === 'lo' ? c.nameLo : c.name}
                        </button>
                      );
                    })}
                </div>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[11px] font-semibold text-[#5C665E]">
                  {type === 'combo'
                    ? tr(language, 'ເມນູໃນຊຸດຄອມໂບ:', 'Required Combo Items:')
                    : tr(language, 'ເມນູສະເພາະ:', 'Specific Products:')}
                  {targetProductIds.length > 0 && ` (${targetProductIds.length})`}
                </span>
                <input
                  value={prodSearch}
                  onChange={(e) => setProdSearch(e.target.value)}
                  placeholder={tr(language, 'ຄົ້ນຫາເມນູ...', 'Filter items...')}
                  className="px-2 py-0.5 rounded-lg border border-[#E5DFD3] bg-white text-[11px] w-40"
                />
              </div>
              <div className="max-h-28 overflow-y-auto flex flex-wrap gap-1.5 p-1.5 rounded-lg bg-white border border-[#E5DFD3]">
                {filteredProducts.map((prod) => {
                  const active = targetProductIds.includes(prod.id);
                  return (
                    <button
                      key={prod.id}
                      type="button"
                      onClick={() => setTargetProductIds((prev) => toggleId(prev, prod.id, 40))}
                      className={`px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                        active
                          ? 'bg-[#14532D] text-white border-[#14532D]'
                          : 'bg-[#FAF7F2] text-[#3E4740] border-[#E5DFD3]'
                      }`}
                    >
                      {language === 'lo' ? prod.nameLo : prod.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div>
            <label className="block font-semibold mb-1">{tr(language, 'ລາຍລະອຽດເພີ່ມເຕີມ', 'Description')}</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={tr(language, 'ເງື່ອນໄຂສັ້ນໆ (ຖ້າມີ)', 'Short note or terms')}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1">
            <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
              <input type="checkbox" checked={applyPos} onChange={(e) => setApplyPos(e.target.checked)} />
              {tr(language, 'ໃຊ້ຢູ່ POS ໜ້າຮ້ານ', 'Apply on POS')}
            </label>
            <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={applyOnline}
                onChange={(e) => setApplyOnline(e.target.checked)}
              />
              {tr(language, 'ໃຊ້ຢູ່ໜ້າສັ່ງອອນລາຍ', 'Apply on Online Storefront')}
            </label>
            <label className="inline-flex items-center gap-2 font-semibold cursor-pointer ml-auto">
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
              {tr(language, 'ເປີດໃຊ້ງານທັນທີ', 'Active')}
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E5DFD3]">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[#E5DFD3] font-bold text-[#5C665E] hover:bg-[#FAF7F2] cursor-pointer"
            >
              {tr(language, 'ຍົກເລີກ', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-[#14532D] text-white font-bold hover:bg-[#166534] disabled:opacity-50 cursor-pointer"
            >
              {saving
                ? tr(language, 'ກຳລັງບັນທຶກ...', 'Saving...')
                : tr(language, 'ບັນທຶກໂປຣໂມຊັ້ນ', 'Save Promotion')}
            </button>
          </div>
        </form>
      </DraggableModal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={tr(language, 'ລຶບໂປຣໂມຊັ້ນ', 'Delete Promotion')}
        message={tr(
          language,
          `ຢືນຢັນລຶບໂປຣໂມຊັ້ນ "${deleteTarget?.nameLo || deleteTarget?.name || ''}" ຫຼື ບໍ່?`,
          `Delete promotion "${deleteTarget?.name || deleteTarget?.nameLo || ''}"?`
        )}
        confirmLabel={tr(language, 'ລຶບ', 'Delete')}
        cancelLabel={tr(language, 'ຍົກເລີກ', 'Cancel')}
        danger
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await deletePromotion(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};
