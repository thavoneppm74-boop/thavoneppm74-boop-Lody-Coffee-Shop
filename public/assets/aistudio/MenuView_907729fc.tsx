import { useMemo, useRef, useState } from 'react';
import { Edit2, Globe, Layers, Plus, Search, Sliders, Tag, Trash2, Upload, X } from 'lucide-react';
import { labelStation } from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import type { Category, KitchenStation, ModifierGroup, ModifierOption, Product } from '../types/cafe';
import { formatMoney, makeId, sortProductsByCategoryAndOrder } from '../utils/cafeMath';
import { translateLaoToEnglish } from '../utils/laoTranslator';
import { DraggableModal } from './DraggableModal';
import { FormattedNumberInput } from './FormattedNumberInput';

export function MenuView() {
  const {
    lang,
    can,
    isOwner,
    confirm,
    branches,
    categories,
    modifierGroups,
    products,
    settings,
    saveCategory,
    saveModifierGroup,
    deleteModifierGroup,
    saveProduct,
  } = useCafe();

  const canEdit = can('menu', 'create') || can('menu', 'edit');
  const canDelete = isOwner || can('menu', 'delete');
  const [tab, setTab] = useState<'products' | 'categories' | 'modifiers'>('products');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');

  // Product modal
  const [editingProd, setEditingProd] = useState<Product | null>(null);
  const [prodAutoEn, setProdAutoEn] = useState(true);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  // Category modal
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [catAutoEn, setCatAutoEn] = useState(true);
  // Modifier Group modal
  const [editingMod, setEditingMod] = useState<ModifierGroup | null>(null);
  const [modAutoEn, setModAutoEn] = useState(true);

  const handleImageFileSelect = (file: File | undefined) => {
    if (!file || !editingProd) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 480;
        const maxH = 360;
        const ratio = Math.min(1, maxW / img.width, maxH / img.height);
        const w = Math.max(1, Math.round(img.width * ratio));
        const h = Math.max(1, Math.round(img.height * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, w, h);
        let dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        if (dataUrl.length > 100000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.55);
        }
        setEditingProd((prev) => (prev ? { ...prev, imageUrl: dataUrl } : prev));
      };
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
  };

  const sortedCategories = useMemo(
    () => [...categories].sort((a, b) => (a.sortOrder ?? 9999) - (b.sortOrder ?? 9999)),
    [categories],
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matched = products.filter((p) => {
      if (catFilter !== 'all' && p.categoryId !== catFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.nameLo.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
      );
    });
    return sortProductsByCategoryAndOrder(matched, sortedCategories);
  }, [catFilter, products, search, sortedCategories]);

  const openNewProduct = () => {
    setProdAutoEn(true);
    setEditingProd({
      id: makeId('prod'),
      sku: `MN-${String(products.length + 1).padStart(2, '0')}`,
      name: '',
      nameLo: '',
      description: '',
      categoryId: categories[0]?.id || 'cat_coffee',
      station: 'bar',
      price: 35000,
      cost: 10000,
      imageUrl: '',
      modifierGroupIds: [],
      branchOverrides: {},
      showOnline: true,
      isActive: true,
    });
  };

  const openNewCategory = () => {
    setCatAutoEn(true);
    setEditingCat({
      id: makeId('cat'),
      name: '',
      nameLo: '',
      sortOrder: categories.length + 1,
      isActive: true,
    });
  };

  const openNewModifier = () => {
    setModAutoEn(true);
    setEditingMod({
      id: makeId('mod'),
      name: '',
      nameLo: '',
      required: false,
      multiSelect: false,
      options: [{ id: makeId('opt'), name: 'Standard', nameLo: 'ປົກກະຕິ', priceDelta: 0 }],
    });
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProd) return;
    const finalName = editingProd.name.trim() || translateLaoToEnglish(editingProd.nameLo, products);
    if (!finalName) return;
    await saveProduct({ ...editingProd, name: finalName });
    setEditingProd(null);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCat) return;
    const finalName = editingCat.name.trim() || translateLaoToEnglish(editingCat.nameLo, categories);
    if (!finalName) return;
    await saveCategory({ ...editingCat, name: finalName });
    setEditingCat(null);
  };

  const handleSaveModifier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMod) return;
    const finalName = editingMod.name.trim() || translateLaoToEnglish(editingMod.nameLo, modifierGroups);
    if (!finalName) return;
    const normalizedOptions = editingMod.options.map((opt) => ({
      ...opt,
      name: opt.name.trim() || translateLaoToEnglish(opt.nameLo),
    }));
    await saveModifierGroup({ ...editingMod, name: finalName, options: normalizedOptions });
    setEditingMod(null);
  };

  const handleDeleteModifier = async (grp: ModifierGroup) => {
    const ok = await confirm({
      title: lang === 'lo' ? 'ຢືນຢັນການລຶບກຸ່ມຕົວເລືອກເພີ່ມ' : 'Delete Modifier Group',
      message:
        lang === 'lo'
          ? `ຕ້ອງການລຶບ "${grp.nameLo}" ຫຼື ບໍ່? ຕົວເລືອກນີ້ຈະຖືກຖອດອອກຈາກເມນູທີ່ເຊື່ອມຕໍ່ໄວ້.`
          : `Delete "${grp.name}"? It will also be detached from any linked menu items.`,
      confirmLabel: lang === 'lo' ? 'ລຶບ' : 'Delete',
      danger: true,
    });
    if (!ok) return;
    await deleteModifierGroup(grp.id);
    if (editingMod?.id === grp.id) {
      setEditingMod(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Tabs & Action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-white border border-[#E5DFD3] rounded-xl p-1">
          <button
            type="button"
            onClick={() => setTab('products')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'products' ? 'bg-[#14532D] text-white' : 'text-[#526056] hover:text-[#1A241E]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            {lang === 'lo' ? `ລາຍການເມນູ (${products.length})` : `Menu Items (${products.length})`}
          </button>
          <button
            type="button"
            onClick={() => setTab('categories')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'categories' ? 'bg-[#14532D] text-white' : 'text-[#526056] hover:text-[#1A241E]'
            }`}
          >
            <Tag className="w-3.5 h-3.5" />
            {lang === 'lo' ? `ໝວດໝູ່ (${categories.length})` : `Categories (${categories.length})`}
          </button>
          <button
            type="button"
            onClick={() => setTab('modifiers')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'modifiers' ? 'bg-[#14532D] text-white' : 'text-[#526056] hover:text-[#1A241E]'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            {lang === 'lo' ? `ຕົວເລືອກເພີ່ມ (${modifierGroups.length})` : `Modifiers (${modifierGroups.length})`}
          </button>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={() => {
              if (tab === 'products') openNewProduct();
              else if (tab === 'categories') openNewCategory();
              else openNewModifier();
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#14532D] text-white text-xs font-semibold hover:bg-[#166534] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {tab === 'products'
              ? lang === 'lo'
                ? 'ເພີ່ມເມນູໃໝ່'
                : 'New Menu Item'
              : tab === 'categories'
                ? lang === 'lo'
                  ? 'ເພີ່ມໝວດໝູ່'
                  : 'New Category'
                : lang === 'lo'
                  ? 'ເພີ່ມກຸ່ມຕົວເລືອກ'
                  : 'New Modifier Group'}
          </button>
        )}
      </div>

      {/* Products Tab */}
      {tab === 'products' && (
        <div className="bg-white border border-[#E5DFD3] rounded-xl overflow-hidden">
          <div className="p-4 border-b border-[#E5DFD3] space-y-3">
            <div className="relative w-full">
              <Search className="w-4 h-4 text-[#526056] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={lang === 'lo' ? 'ຄົ້ນຫາຊື່ເມນູ ຫຼື ລະຫັດ SKU...' : 'Search menu name or SKU...'}
                className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs focus:outline-none focus:border-[#14532D]"
              />
            </div>
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setCatFilter('all')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border shrink-0 transition-colors cursor-pointer ${
                  catFilter === 'all'
                    ? 'bg-[#14532D] text-white border-[#14532D]'
                    : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#1A241E] hover:border-[#14532D]'
                }`}
              >
                {lang === 'lo' ? 'ທັງໝົດ' : 'All'}
              </button>
              {[...categories]
                .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
                .map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCatFilter(c.id)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border shrink-0 transition-colors cursor-pointer ${
                      catFilter === c.id
                        ? 'bg-[#14532D] text-white border-[#14532D]'
                        : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#1A241E] hover:border-[#14532D]'
                    }`}
                  >
                    {lang === 'lo' ? c.nameLo : c.name}
                  </button>
                ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs text-[#526056]">
                  <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ເມນູ' : 'Product'}</th>
                  <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ໝວດໝູ່ / ສະຖານີ' : 'Category / Station'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ລາຄາຂາຍ' : 'Price'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຕົ້ນທຶນ' : 'Cost'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ກຳໄລຂັ້ນຕົ້ນ' : 'Margin'}</th>
                  <th className="text-center px-4 py-3 font-semibold">{lang === 'lo' ? 'ຂາຍອອນລາຍ' : 'Online'}</th>
                  <th className="text-center px-4 py-3 font-semibold">{lang === 'lo' ? 'ສະຖານະ' : 'Status'}</th>
                  {canEdit && <th className="text-right px-4 py-3 font-semibold" />}
                </tr>
              </thead>
              <tbody>
                {filteredProducts.map((p) => {
                  const cat = categories.find((c) => c.id === p.categoryId);
                  const marginPct = p.price > 0 ? Math.round(((p.price - p.cost) / p.price) * 100) : 0;
                  return (
                    <tr key={p.id} className="border-b border-[#E5DFD3] last:border-0 hover:bg-[#FAF7F2]/60">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          {p.imageUrl ? (
                            <img src={p.imageUrl} alt={p.name} className="w-10 h-10 rounded-lg object-cover border border-[#E5DFD3] shrink-0" />
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-[#FAF7F2] border border-[#E5DFD3] flex items-center justify-center text-[10px] font-mono-num text-[#526056] shrink-0">
                              {p.sku}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold text-[#1A241E] truncate">
                              {lang === 'lo' ? p.nameLo : p.name}
                            </div>
                            <div className="text-xs text-[#526056] font-mono-num">
                              {p.sku} · {lang === 'lo' ? p.name : p.nameLo}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#526056]">
                        <div className="font-medium text-[#1A241E]">{cat ? (lang === 'lo' ? cat.nameLo : cat.name) : p.categoryId}</div>
                        <div className="font-mono-num text-[11px]">{labelStation(lang, p.station)}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num font-semibold text-[#1A241E]">
                        {formatMoney(p.price, settings.baseCurrency)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num text-[#526056]">
                        {formatMoney(p.cost, settings.baseCurrency)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num text-[#15803D] font-semibold">
                        {marginPct}%
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className={`text-xs font-semibold ${p.showOnline ? 'text-[#14532D]' : 'text-[#526056]'}`}>
                          {p.showOnline ? (
                            <span className="inline-flex items-center gap-1">
                              <Globe className="w-3.5 h-3.5" /> {lang === 'lo' ? 'ສະແດງ' : 'Yes'}
                            </span>
                          ) : (
                            '—'
                          )}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center text-xs font-semibold">
                        <span className={p.isActive ? 'text-[#15803D]' : 'text-red-700'}>
                          {p.isActive ? (lang === 'lo' ? 'ພ້ອມຂາຍ' : 'Active') : lang === 'lo' ? 'ປິດ' : 'Off'}
                        </span>
                      </td>
                      {canEdit && (
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setProdAutoEn(p.name.trim() === '' || p.name.trim() === translateLaoToEnglish(p.nameLo, products));
                              setEditingProd(p);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
                          >
                            <Edit2 className="w-3 h-3" />
                            {lang === 'lo' ? 'ແກ້ໄຂ' : 'Edit'}
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Categories Tab */}
      {tab === 'categories' && (
        <div className="bg-white border border-[#E5DFD3] rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs text-[#526056]">
                <th className="text-left px-4 py-3 font-semibold">#</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ຊື່ພາສາລາວ' : 'Lao Name'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ຊື່ພາສາອັງກິດ' : 'English Name'}</th>
                <th className="text-center px-4 py-3 font-semibold">{lang === 'lo' ? 'ສະຖານະ' : 'Status'}</th>
                {canEdit && <th className="text-right px-4 py-3 font-semibold" />}
              </tr>
            </thead>
            <tbody>
              {categories.map((c) => (
                <tr key={c.id} className="border-b border-[#E5DFD3] last:border-0">
                  <td className="px-4 py-3 font-mono-num text-xs">{c.sortOrder}</td>
                  <td className="px-4 py-3 font-semibold">{c.nameLo}</td>
                  <td className="px-4 py-3 text-[#526056]">{c.name}</td>
                  <td className="px-4 py-3 text-center text-xs font-semibold">
                    <span className={c.isActive ? 'text-[#15803D]' : 'text-red-700'}>
                      {c.isActive ? (lang === 'lo' ? 'ເປີດໃຊ້' : 'Active') : lang === 'lo' ? 'ປິດ' : 'Inactive'}
                    </span>
                  </td>
                  {canEdit && (
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setCatAutoEn(c.name.trim() === '' || c.name.trim() === translateLaoToEnglish(c.nameLo, categories));
                          setEditingCat(c);
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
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

      {/* Modifiers Tab */}
      {tab === 'modifiers' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {modifierGroups.map((grp) => (
            <div key={grp.id} className="bg-white border border-[#E5DFD3] rounded-xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#1A241E]">
                    {lang === 'lo' ? grp.nameLo : grp.name}
                  </h3>
                  <p className="text-xs text-[#526056]">
                    {grp.required ? (lang === 'lo' ? 'ບັງຄັບເລືອກ' : 'Required') : lang === 'lo' ? 'ເລືອກໄດ້' : 'Optional'} ·{' '}
                    {grp.multiSelect ? (lang === 'lo' ? 'ເລືອກໄດ້ຫຼາຍອັນ' : 'Multi-select') : lang === 'lo' ? 'ເລືອກໄດ້ 1 ອັນ' : 'Single-select'}
                  </p>
                </div>
                {(canEdit || canDelete) && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setModAutoEn(
                            grp.name.trim() === '' || grp.name.trim() === translateLaoToEnglish(grp.nameLo, modifierGroups),
                          );
                          setEditingMod(grp);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E5DFD3] text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
                      >
                        <Edit2 className="w-3 h-3" />
                        <span>{lang === 'lo' ? 'ແກ້ໄຂ' : 'Edit'}</span>
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteModifier(grp)}
                        title={lang === 'lo' ? 'ລຶບກຸ່ມຕົວເລືອກ' : 'Delete Modifier Group'}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>{lang === 'lo' ? 'ລຶບ' : 'Delete'}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5 pt-2.5 border-t border-[#E5DFD3]">
                {grp.options.map((opt) => (
                  <div
                    key={opt.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs"
                  >
                    <span className="font-medium text-[#1A241E]">{lang === 'lo' ? opt.nameLo : opt.name}</span>
                    {opt.priceDelta > 0 && (
                      <span className="font-mono-num font-semibold text-[#14532D]">
                        +{formatMoney(opt.priceDelta, settings.baseCurrency)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Product Modal */}
      <DraggableModal
        open={Boolean(editingProd)}
        onClose={() => setEditingProd(null)}
        maxWidthClass="max-w-2xl"
        title={lang === 'lo' ? 'ຈັດການຂໍ້ມູນເມນູ & ລາຄາສາຂາ' : 'Edit Menu Item & Branch Pricing'}
      >
        {editingProd && (
          <form onSubmit={handleSaveProduct} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ລະຫັດສິນຄ້າ (SKU)' : 'SKU'}
                </label>
                <input
                  type="text"
                  required
                  value={editingProd.sku}
                  onChange={(e) => setEditingProd({ ...editingProd, sku: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ຊື່ພາສາລາວ' : 'Lao Name'}
                </label>
                <input
                  type="text"
                  required
                  value={editingProd.nameLo}
                  onChange={(e) => {
                    const nextLo = e.target.value;
                    const shouldAuto = prodAutoEn || !editingProd.name.trim();
                    setEditingProd({
                      ...editingProd,
                      nameLo: nextLo,
                      name: shouldAuto ? translateLaoToEnglish(nextLo, products) : editingProd.name,
                    });
                  }}
                  placeholder={lang === 'lo' ? 'ເຊັ່ນ: ມັດຊະລາເຕ້ເຢັນ' : 'Lao menu name'}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-[#526056]">
                    {lang === 'lo' ? 'ຊື່ພາສາອັງກິດ' : 'English Name'}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setProdAutoEn(true);
                      setEditingProd({
                        ...editingProd,
                        name: translateLaoToEnglish(editingProd.nameLo, products),
                      });
                    }}
                    className="text-[11px] font-semibold text-[#14532D] hover:underline cursor-pointer"
                  >
                    {lang === 'lo' ? 'ແປອັດຕະໂນມັດ' : 'Auto'}
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={editingProd.name}
                  onChange={(e) => {
                    const nextEn = e.target.value;
                    setProdAutoEn(nextEn.trim() === '');
                    setEditingProd({ ...editingProd, name: nextEn });
                  }}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ໝວດໝູ່' : 'Category'}
                </label>
                <select
                  value={editingProd.categoryId}
                  onChange={(e) => setEditingProd({ ...editingProd, categoryId: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm bg-white"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {lang === 'lo' ? c.nameLo : c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ສະຖານີປຸງແຕ່ງ KDS' : 'KDS Station'}
                </label>
                <select
                  value={editingProd.station}
                  onChange={(e) => setEditingProd({ ...editingProd, station: e.target.value as KitchenStation })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm bg-white"
                >
                  <option value="bar">{lang === 'lo' ? 'ບາ (ກາເຟ / ເຄື່ອງດື່ມ)' : 'Bar (Coffee / Drinks)'}</option>
                  <option value="kitchen">{lang === 'lo' ? 'ຄົວ (ອາຫານ / ເສັ້ນ)' : 'Kitchen (Food / Noodles)'}</option>
                  <option value="dessert">{lang === 'lo' ? 'ຂອງຫວານ / ເບເກີຣີ' : 'Dessert / Bakery'}</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? `ລາຄາຂາຍ (${settings.baseCurrency})` : `Base Price (${settings.baseCurrency})`}
                </label>
                <FormattedNumberInput
                  value={editingProd.price}
                  onValueChange={(v) => setEditingProd({ ...editingProd, price: Number(v) || 0 })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? `ຕົ້ນທຶນ (${settings.baseCurrency})` : `Unit Cost (${settings.baseCurrency})`}
                </label>
                <FormattedNumberInput
                  value={editingProd.cost}
                  onValueChange={(v) => setEditingProd({ ...editingProd, cost: Number(v) || 0 })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຮູບພາບ (ບລາວເຊີຮູບຈາກເຄື່ອງ ຫຼື ວາງ URL)' : 'Image (Browse File or URL)'}
              </label>
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    handleImageFileSelect(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14532D] text-white text-xs font-semibold hover:bg-[#166534] cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{lang === 'lo' ? 'ບລາວເຊີຮູບຈາກເຄື່ອງ' : 'Browse Image'}</span>
                </button>
                {editingProd.imageUrl && (
                  <button
                    type="button"
                    onClick={() => setEditingProd({ ...editingProd, imageUrl: '' })}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>{lang === 'lo' ? 'ລຶບຮູບ' : 'Clear'}</span>
                  </button>
                )}
              </div>
              {editingProd.imageUrl && (
                <div className="mb-2 flex items-center gap-3 p-2 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2]">
                  <img
                    src={editingProd.imageUrl}
                    alt={editingProd.name || 'preview'}
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 rounded-lg object-cover border border-[#E5DFD3] shrink-0"
                  />
                  <div className="text-[11px] text-[#526056] truncate">
                    {editingProd.imageUrl.startsWith('data:image')
                      ? lang === 'lo'
                        ? 'ອັບໂຫຼດຮູບຈາກເຄື່ອງສຳເລັດ'
                        : 'Uploaded image ready'
                      : editingProd.imageUrl}
                  </div>
                </div>
              )}
              <input
                type="text"
                value={editingProd.imageUrl?.startsWith('data:image') ? '' : editingProd.imageUrl || ''}
                onChange={(e) => setEditingProd({ ...editingProd, imageUrl: e.target.value })}
                placeholder={
                  editingProd.imageUrl?.startsWith('data:image')
                    ? lang === 'lo'
                      ? '(ກຳລັງໃຊ້ຮູບທີ່ອັບໂຫຼດຈາກເຄື່ອງ)'
                      : '(Using uploaded image)'
                    : '/src/assets/images/... or https://...'
                }
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຄຳອະທິບາຍເມນູ (ສະແດງເທິງເວັບ)' : 'Description'}
              </label>
              <textarea
                rows={2}
                value={editingProd.description || ''}
                onChange={(e) => setEditingProd({ ...editingProd, description: e.target.value })}
                className="w-full p-2.5 rounded-lg border border-[#E5DFD3] text-xs"
              />
            </div>

            {/* Modifier Groups Attachment */}
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1.5">
                {lang === 'lo' ? 'ກຸ່ມຕົວເລືອກເພີ່ມ' : 'Attach Modifier Groups'}
              </label>
              <div className="flex flex-wrap gap-2">
                {modifierGroups.map((m) => {
                  const checked = (editingProd.modifierGroupIds || []).includes(m.id);
                  return (
                    <label
                      key={m.id}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer ${
                        checked ? 'border-[#14532D] bg-emerald-50 text-[#14532D] font-semibold' : 'border-[#E5DFD3]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const curr = editingProd.modifierGroupIds || [];
                          setEditingProd({
                            ...editingProd,
                            modifierGroupIds: e.target.checked ? [...curr, m.id] : curr.filter((id) => id !== m.id),
                          });
                        }}
                      />
                      {lang === 'lo' ? m.nameLo : m.name}
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Branch Price Overrides */}
            {branches.length > 0 && (
              <div className="border-t border-[#E5DFD3] pt-3">
                <div className="text-xs font-semibold text-[#526056] mb-2">
                  {lang === 'lo' ? 'ກຳນົດລາຄາ/ສະຖານະແຍກຕາມສາຂາ (ຖ້າຕ່າງຈາກລາຄາກາງ)' : 'Branch-Specific Price / Availability Overrides'}
                </div>
                <div className="space-y-2">
                  {branches.map((b) => {
                    const ov = editingProd.branchOverrides?.[b.id] || {};
                    return (
                      <div key={b.id} className="grid grid-cols-12 items-center gap-2 text-xs bg-[#FAF7F2] p-2 rounded-lg">
                        <span className="col-span-5 font-medium truncate">{lang === 'lo' ? b.nameLo : b.name}</span>
                        <div className="col-span-4">
                          <FormattedNumberInput
                            value={ov.price ?? ''}
                            placeholder={String(editingProd.price)}
                            onValueChange={(v) => {
                              const nextOv = { ...(editingProd.branchOverrides || {}) };
                              nextOv[b.id] = {
                                ...ov,
                                price: v ? Number(v) : undefined,
                              };
                              setEditingProd({ ...editingProd, branchOverrides: nextOv });
                            }}
                            className="w-full h-8 px-2 rounded border border-[#E5DFD3] bg-white font-mono-num text-xs"
                          />
                        </div>
                        <label className="col-span-3 flex items-center justify-end gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={ov.isActive !== false}
                            onChange={(e) => {
                              const nextOv = { ...(editingProd.branchOverrides || {}) };
                              nextOv[b.id] = { ...ov, isActive: e.target.checked };
                              setEditingProd({ ...editingProd, branchOverrides: nextOv });
                            }}
                          />
                          <span>{lang === 'lo' ? 'ຂາຍ' : 'Active'}</span>
                        </label>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-6 pt-2">
              <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingProd.showOnline}
                  onChange={(e) => setEditingProd({ ...editingProd, showOnline: e.target.checked })}
                />
                {lang === 'lo' ? 'ສະແດງເທິງເວັບສັ່ງອາຫານອອນລາຍ' : 'Show on Online Ordering Website'}
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingProd.isActive}
                  onChange={(e) => setEditingProd({ ...editingProd, isActive: e.target.checked })}
                />
                {lang === 'lo' ? 'ເປີດຂາຍເມນູນີ້' : 'Menu Item Active'}
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#E5DFD3]">
              <button
                type="button"
                onClick={() => setEditingProd(null)}
                className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold cursor-pointer"
              >
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold hover:bg-[#166534] cursor-pointer"
              >
                {lang === 'lo' ? 'ບັນທຶກເມນູ' : 'Save Menu Item'}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      {/* Category Modal */}
      <DraggableModal
        open={Boolean(editingCat)}
        onClose={() => setEditingCat(null)}
        maxWidthClass="max-w-md"
        title={lang === 'lo' ? 'ໝວດໝູ່ເມນູ' : 'Category'}
      >
        {editingCat && (
          <form onSubmit={handleSaveCategory} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຊື່ພາສາລາວ' : 'Lao Name'}
              </label>
              <input
                type="text"
                required
                value={editingCat.nameLo}
                onChange={(e) => {
                  const nextLo = e.target.value;
                  const shouldAuto = catAutoEn || !editingCat.name.trim();
                  setEditingCat({
                    ...editingCat,
                    nameLo: nextLo,
                    name: shouldAuto ? translateLaoToEnglish(nextLo, categories) : editingCat.name,
                  });
                }}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-[#526056]">
                  {lang === 'lo' ? 'ຊື່ພາສາອັງກິດ' : 'English Name'}
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setCatAutoEn(true);
                    setEditingCat({
                      ...editingCat,
                      name: translateLaoToEnglish(editingCat.nameLo, categories),
                    });
                  }}
                  className="text-[11px] font-semibold text-[#14532D] hover:underline cursor-pointer"
                >
                  {lang === 'lo' ? 'ແປອັດຕະໂນມັດ' : 'Auto'}
                </button>
              </div>
              <input
                type="text"
                required
                value={editingCat.name}
                onChange={(e) => {
                  const nextEn = e.target.value;
                  setCatAutoEn(nextEn.trim() === '');
                  setEditingCat({ ...editingCat, name: nextEn });
                }}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3 items-center">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ລຳດັບສະແດງ' : 'Sort Order'}
                </label>
                <FormattedNumberInput
                  value={editingCat.sortOrder}
                  onValueChange={(v) => setEditingCat({ ...editingCat, sortOrder: Number(v) || 1 })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold pt-5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingCat.isActive}
                  onChange={(e) => setEditingCat({ ...editingCat, isActive: e.target.checked })}
                />
                {lang === 'lo' ? 'ເປີດໃຊ້ງານ' : 'Active'}
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#E5DFD3]">
              <button type="button" onClick={() => setEditingCat(null)} className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold">
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold">
                {lang === 'lo' ? 'ບັນທຶກ' : 'Save'}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      {/* Modifier Group Modal */}
      <DraggableModal
        open={Boolean(editingMod)}
        onClose={() => setEditingMod(null)}
        maxWidthClass="max-w-lg"
        title={lang === 'lo' ? 'ກຸ່ມຕົວເລືອກເພີ່ມ' : 'Modifier Group'}
      >
        {editingMod && (
          <form onSubmit={handleSaveModifier} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ຊື່ພາສາລາວ' : 'Lao Name'}
                </label>
                <input
                  type="text"
                  required
                  value={editingMod.nameLo}
                  onChange={(e) => {
                    const nextLo = e.target.value;
                    const shouldAuto = modAutoEn || !editingMod.name.trim();
                    setEditingMod({
                      ...editingMod,
                      nameLo: nextLo,
                      name: shouldAuto ? translateLaoToEnglish(nextLo, modifierGroups) : editingMod.name,
                    });
                  }}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-[#526056]">
                    {lang === 'lo' ? 'ຊື່ພາສາອັງກິດ' : 'English Name'}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setModAutoEn(true);
                      setEditingMod({
                        ...editingMod,
                        name: translateLaoToEnglish(editingMod.nameLo, modifierGroups),
                      });
                    }}
                    className="text-[11px] font-semibold text-[#14532D] hover:underline cursor-pointer"
                  >
                    {lang === 'lo' ? 'ແປອັດຕະໂນມັດ' : 'Auto'}
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={editingMod.name}
                  onChange={(e) => {
                    const nextEn = e.target.value;
                    setModAutoEn(nextEn.trim() === '');
                    setEditingMod({ ...editingMod, name: nextEn });
                  }}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
                />
              </div>
            </div>

            <div className="flex gap-6 text-xs font-semibold">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingMod.required}
                  onChange={(e) => setEditingMod({ ...editingMod, required: e.target.checked })}
                />
                {lang === 'lo' ? 'ບັງຄັບເລືອກ' : 'Required'}
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingMod.multiSelect}
                  onChange={(e) => setEditingMod({ ...editingMod, multiSelect: e.target.checked })}
                />
                {lang === 'lo' ? 'ເລືອກຫຼາຍຕົວ' : 'Multi-select'}
              </label>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#526056]">{lang === 'lo' ? 'ຕົວເລືອກຍ່ອຍ' : 'Options'}</span>
                <button
                  type="button"
                  onClick={() =>
                    setEditingMod({
                      ...editingMod,
                      options: [...editingMod.options, { id: makeId('opt'), name: '', nameLo: '', priceDelta: 0 }],
                    })
                  }
                  className="text-xs font-semibold text-[#14532D] hover:underline cursor-pointer"
                >
                  + {lang === 'lo' ? 'ເພີ່ມແຖວ' : 'Add Option'}
                </button>
              </div>
              {editingMod.options.map((opt, idx) => (
                <div key={opt.id} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    placeholder={lang === 'lo' ? 'ພາສາລາວ' : 'Lao'}
                    value={opt.nameLo}
                    onChange={(e) => {
                      const nextLo = e.target.value;
                      const prevAuto = translateLaoToEnglish(opt.nameLo);
                      const shouldAuto = !opt.name.trim() || opt.name.trim() === prevAuto;
                      const next: ModifierOption[] = editingMod.options.map((o, i) =>
                        i === idx
                          ? {
                              ...o,
                              nameLo: nextLo,
                              name: shouldAuto ? translateLaoToEnglish(nextLo) : o.name,
                            }
                          : o,
                      );
                      setEditingMod({ ...editingMod, options: next });
                    }}
                    className="col-span-4 h-8 px-2 rounded border border-[#E5DFD3] text-xs"
                  />
                  <input
                    type="text"
                    placeholder={lang === 'lo' ? 'ພາສາອັງກິດ' : 'English'}
                    value={opt.name}
                    onChange={(e) => {
                      const next: ModifierOption[] = editingMod.options.map((o, i) =>
                        i === idx ? { ...o, name: e.target.value } : o,
                      );
                      setEditingMod({ ...editingMod, options: next });
                    }}
                    className="col-span-4 h-8 px-2 rounded border border-[#E5DFD3] text-xs"
                  />
                  <div className="col-span-3">
                    <FormattedNumberInput
                      value={opt.priceDelta}
                      onValueChange={(v) => {
                        const next: ModifierOption[] = editingMod.options.map((o, i) =>
                          i === idx ? { ...o, priceDelta: Number(v) || 0 } : o,
                        );
                        setEditingMod({ ...editingMod, options: next });
                      }}
                      className="w-full h-8 px-2 rounded border border-[#E5DFD3] text-xs font-mono-num"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingMod({
                        ...editingMod,
                        options: editingMod.options.filter((_, i) => i !== idx),
                      })
                    }
                    title={lang === 'lo' ? 'ລຶບແຖວນີ້' : 'Remove option'}
                    className="col-span-1 flex items-center justify-center h-8 rounded border border-red-100 text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#E5DFD3]">
              <div>
                {canDelete && modifierGroups.some((g) => g.id === editingMod.id) && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteModifier(editingMod)}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{lang === 'lo' ? 'ລຶບກຸ່ມນີ້' : 'Delete Group'}</span>
                  </button>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingMod(null)}
                  className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold cursor-pointer"
                >
                  {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer">
                  {lang === 'lo' ? 'ບັນທຶກ' : 'Save'}
                </button>
              </div>
            </div>
          </form>
        )}
      </DraggableModal>
    </div>
  );
}
