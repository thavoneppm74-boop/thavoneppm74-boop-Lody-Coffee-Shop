import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  History,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import { Ingredient, StockTransaction } from '../types/cafe';
import { tr } from '../constants/i18n';
import { formatMoney } from '../utils/cafeMath';
import { downloadCsv, parseCsvText, timestampToMs } from '../utils/csvHelper';
import { syncEnFromLo } from '../utils/laoAutoFill';
import { DraggableModal } from './DraggableModal';
import { FormattedNumberInput } from './FormattedNumberInput';
import { ConfirmModal } from './ConfirmModal';

interface Props {
  highlightIngredientId?: string | null;
  onClearHighlightIngredient?: () => void;
}

export const InventoryView: React.FC<Props> = ({
  highlightIngredientId,
  onClearHighlightIngredient,
}) => {
  const {
    language,
    userProfile,
    settings,
    activeBranchId,
    ingredients,
    stockTransactions,
    hasPermission,
    setIngredientKitchenStatus,
    saveIngredient,
    deleteIngredient,
    recordStockMovement,
    importIngredientsCsv,
  } = useCafe();

  const baseCurrency = settings?.baseCurrency || 'LAK';
  const isOwner = userProfile?.role === 'owner';
  const canEdit = isOwner || hasPermission('inventory', 'edit');
  const canDelete = isOwner || hasPermission('inventory', 'delete');
  const canToggleStatus = canEdit || hasPermission('kds', 'edit');

  const [tab, setTab] = useState<'stock' | 'history' | 'usage'>('stock');
  const [usageDate, setUsageDate] = useState('');
  const [usageMonth, setUsageMonth] = useState('');
  const [usageSource, setUsageSource] = useState<'all' | 'sale' | 'manual'>('all');
  const [usageSearch, setUsageSearch] = useState('');
  const [collapsedCats, setCollapsedCats] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'ok' | 'low' | 'out'>('all');
  const [highlightedIngId, setHighlightedIngId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!highlightIngredientId) return;
    setTab('stock');
    setSearch('');
    setStatusFilter('all');
    const target = ingredients.find((i) => i.id === highlightIngredientId);
    if (target?.category) {
      setCollapsedCats((prev) => ({ ...prev, [target.category]: false }));
    }
    setHighlightedIngId(highlightIngredientId);
    onClearHighlightIngredient?.();
    const scrollTimer = window.setTimeout(() => {
      const el = document.querySelector(`[data-ingredient-id="${highlightIngredientId}"]`);
      if (el instanceof HTMLElement) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 120);
    const clearTimer = window.setTimeout(() => {
      setHighlightedIngId((cur) => (cur === highlightIngredientId ? null : cur));
    }, 3500);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [highlightIngredientId, ingredients, onClearHighlightIngredient]);

  // Add / Edit ingredient modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingIng, setEditingIng] = useState<Ingredient | null>(null);
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [nameLo, setNameLo] = useState('');
  const [category, setCategory] = useState('Coffee Bar');
  const [baseUnit, setBaseUnit] = useState<'g' | 'ml' | 'piece'>('g');
  const [purchaseUnit, setPurchaseUnit] = useState<'kg' | 'L' | 'box' | 'bag' | 'piece'>('kg');
  const [conversionFactor, setConversionFactor] = useState(1000);
  const [minStock, setMinStock] = useState(500);
  const [wacCost, setWacCost] = useState(0);
  const [initQty, setInitQty] = useState(2000);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<Ingredient | null>(null);

  // Quick Stock In/Out/Adjust movement modal
  const [moveIng, setMoveIng] = useState<Ingredient | null>(null);
  const [moveType, setMoveType] = useState<'in' | 'out' | 'adjust'>('in');
  const [moveUsePurchaseUnit, setMoveUsePurchaseUnit] = useState(false);
  const [moveQty, setMoveQty] = useState(1);
  const [moveTotalCost, setMoveTotalCost] = useState(0);
  const [moveDate, setMoveDate] = useState(new Date().toISOString().slice(0, 10));
  const [movePaidBy, setMovePaidBy] = useState('');
  const [moveNote, setMoveNote] = useState('');

  // History filters (shared for item modal & global history)
  const [historyIng, setHistoryIng] = useState<Ingredient | null>(null);
  const [histDate, setHistDate] = useState('');
  const [histMonth, setHistMonth] = useState('');
  const [histType, setHistType] = useState<'all' | 'in' | 'out' | 'adjust'>('all');
  const [histSearch, setHistSearch] = useState('');

  // CSV Import modal
  const [importOpen, setImportOpen] = useState(false);
  const [importMode, setImportMode] = useState<'add' | 'replace'>('add');
  const [importDate, setImportDate] = useState(new Date().toISOString().slice(0, 10));
  const [importPaidBy, setImportPaidBy] = useState(userProfile?.displayName || '');
  const [parsedRows, setParsedRows] = useState<
    Array<{
      sku: string;
      nameLo: string;
      name: string;
      category: string;
      baseUnit: Ingredient['baseUnit'];
      purchaseUnit: Ingredient['purchaseUnit'];
      conversionFactor: number;
      qty: number;
      minStock: number;
      wacCostPerBaseUnit: number;
      totalCost?: number;
      note?: string;
    }>
  >([]);
  const [importFileName, setImportFileName] = useState('');
  const [importing, setImporting] = useState(false);
  const csvFileRef = useRef<HTMLInputElement | null>(null);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3200);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ingredients
      .filter((i) => {
        if (statusFilter !== 'all' && i.kitchenStatus !== statusFilter) return false;
        if (!q) return true;
        return (
          i.name.toLowerCase().includes(q) ||
          i.nameLo.toLowerCase().includes(q) ||
          i.sku.toLowerCase().includes(q) ||
          i.category.toLowerCase().includes(q)
        );
      })
      .slice()
      .sort((a, b) => a.sku.localeCompare(b.sku));
  }, [ingredients, search, statusFilter]);

  const branchTxs = useMemo(() => {
    return stockTransactions
      .filter((tx) => tx.branchId === activeBranchId)
      .slice()
      .sort((a, b) => {
        const dCmp = (b.txDate || '').localeCompare(a.txDate || '');
        if (dCmp !== 0) return dCmp;
        return timestampToMs(b.createdAt) - timestampToMs(a.createdAt);
      });
  }, [stockTransactions, activeBranchId]);

  const filterTransactions = (list: StockTransaction[], includeSearch: boolean) => {
    const q = histSearch.trim().toLowerCase();
    return list.filter((tx) => {
      if (histType !== 'all' && tx.type !== histType) return false;
      if (histDate && tx.txDate !== histDate) return false;
      if (!histDate && histMonth && !(tx.txDate || '').startsWith(histMonth)) return false;
      if (includeSearch && q) {
        const hit =
          tx.ingredientName.toLowerCase().includes(q) ||
          (tx.paidByName || '').toLowerCase().includes(q) ||
          (tx.note || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  };

  const globalFilteredTxs = useMemo(
    () => filterTransactions(branchTxs, true),
    [branchTxs, histType, histDate, histMonth, histSearch]
  );

  const itemFilteredTxs = useMemo(() => {
    if (!historyIng) return [];
    return filterTransactions(
      branchTxs.filter((tx) => tx.ingredientId === historyIng.id),
      false
    );
  }, [branchTxs, historyIng, histType, histDate, histMonth]);

  const counts = useMemo(() => {
    let ok = 0;
    let low = 0;
    let out = 0;
    for (const i of ingredients) {
      if (i.kitchenStatus === 'out') out++;
      else if (i.kitchenStatus === 'low') low++;
      else ok++;
    }
    return { total: ingredients.length, ok, low, out };
  }, [ingredients]);

  // Ingredient usage report grouped by category
  const usageReport = useMemo(() => {
    const ingMap = new Map<string, Ingredient>();
    for (const ing of ingredients) ingMap.set(ing.id, ing);

    const q = usageSearch.trim().toLowerCase();
    let totalOutCost = 0;
    let saleOutCost = 0;
    let saleTxCount = 0;
    let manualOutCost = 0;
    let manualTxCount = 0;
    let voidRestoredCost = 0;
    let voidTxCount = 0;

    type ItemAgg = {
      ingredientId: string;
      name: string;
      sku: string;
      baseUnit: string;
      purchaseUnit: string;
      conversionFactor: number;
      totalQty: number;
      saleQty: number;
      manualQty: number;
      totalCost: number;
      txCount: number;
    };
    const catMap = new Map<
      string,
      { category: string; totalCost: number; txCount: number; items: Map<string, ItemAgg> }
    >();

    for (const tx of branchTxs) {
      if (usageDate && tx.txDate !== usageDate) continue;
      if (!usageDate && usageMonth && !(tx.txDate || '').startsWith(usageMonth)) continue;
      const ing = ingMap.get(tx.ingredientId);
      const cat = (tx.category || ing?.category || tr(language, 'ອື່ນໆ', 'Other')).trim();
      const displayName = ing
        ? language === 'lo'
          ? ing.nameLo
          : ing.name
        : tx.ingredientName;

      if (q) {
        const hit =
          displayName.toLowerCase().includes(q) ||
          cat.toLowerCase().includes(q) ||
          (ing?.sku || '').toLowerCase().includes(q) ||
          (tx.orderNumber || '').toLowerCase().includes(q);
        if (!hit) continue;
      }

      const absQty = Math.abs(tx.qtyDelta || 0);
      const estCost =
        typeof tx.totalCost === 'number' && tx.totalCost > 0
          ? tx.totalCost
          : absQty * (ing?.wacCostPerBaseUnit || 0);

      if (tx.source === 'void') {
        voidRestoredCost += estCost;
        voidTxCount += 1;
        continue;
      }

      if (tx.type !== 'out') continue;

      if (tx.source === 'sale') {
        saleOutCost += estCost;
        saleTxCount += 1;
      } else {
        manualOutCost += estCost;
        manualTxCount += 1;
      }

      if (usageSource === 'sale' && tx.source !== 'sale') continue;
      if (usageSource === 'manual' && tx.source === 'sale') continue;

      totalOutCost += estCost;

      let catEntry = catMap.get(cat);
      if (!catEntry) {
        catEntry = { category: cat, totalCost: 0, txCount: 0, items: new Map() };
        catMap.set(cat, catEntry);
      }
      catEntry.totalCost += estCost;
      catEntry.txCount += 1;

      let itemEntry = catEntry.items.get(tx.ingredientId);
      if (!itemEntry) {
        itemEntry = {
          ingredientId: tx.ingredientId,
          name: displayName,
          sku: ing?.sku || '—',
          baseUnit: ing?.baseUnit || tx.unit || '',
          purchaseUnit: ing?.purchaseUnit || tx.unit || '',
          conversionFactor: Math.max(0.01, ing?.conversionFactor || 1),
          totalQty: 0,
          saleQty: 0,
          manualQty: 0,
          totalCost: 0,
          txCount: 0,
        };
        catEntry.items.set(tx.ingredientId, itemEntry);
      }
      itemEntry.totalQty += absQty;
      if (tx.source === 'sale') itemEntry.saleQty += absQty;
      else itemEntry.manualQty += absQty;
      itemEntry.totalCost += estCost;
      itemEntry.txCount += 1;
    }

    const categories = Array.from(catMap.values())
      .map((c) => ({
        category: c.category,
        totalCost: c.totalCost,
        txCount: c.txCount,
        items: Array.from(c.items.values()).sort((a, b) => b.totalCost - a.totalCost || b.totalQty - a.totalQty),
      }))
      .sort((a, b) => b.totalCost - a.totalCost || b.txCount - a.txCount);

    return {
      totalOutCost,
      saleOutCost,
      saleTxCount,
      manualOutCost,
      manualTxCount,
      voidRestoredCost,
      voidTxCount,
      categories,
    };
  }, [branchTxs, ingredients, usageDate, usageMonth, usageSource, usageSearch, language]);

  const handleExportUsageCsv = () => {
    const headers = [
      tr(language, 'ໝວດໝູ່', 'Category'),
      'SKU',
      tr(language, 'ວັດຖຸດິບ', 'Ingredient'),
      tr(language, 'ໃຊ້ຈາກຂາຍ POS', 'POS Sale Qty'),
      tr(language, 'ຈ່າຍອອກເອງ', 'Manual Out Qty'),
      tr(language, 'ລວມໃຊ້ທັງໝົດ', 'Total Used'),
      tr(language, 'ຫົວໜ່ວຍ', 'Base Unit'),
      tr(language, 'ທຽບຫົວໜ່ວຍຊື້', 'Purchase Equiv.'),
      tr(language, 'ຈຳນວນຄັ້ງ', 'Entries'),
      `${tr(language, 'ມູນຄ່າ COGS', 'COGS Cost')} (${baseCurrency})`,
    ];
    const rows: Array<Array<string | number>> = [];
    for (const cat of usageReport.categories) {
      for (const it of cat.items) {
        const purchEq =
          it.conversionFactor > 0
            ? `${(Math.round((it.totalQty / it.conversionFactor) * 100) / 100).toFixed(2)} ${it.purchaseUnit}`
            : '';
        rows.push([
          cat.category,
          it.sku,
          it.name,
          Math.round(it.saleQty * 100) / 100,
          Math.round(it.manualQty * 100) / 100,
          Math.round(it.totalQty * 100) / 100,
          it.baseUnit,
          purchEq,
          it.txCount,
          Math.round(it.totalCost),
        ]);
      }
    }
    const suffix = usageDate || usageMonth || new Date().toISOString().slice(0, 10);
    downloadCsv(`ingredient_usage_${suffix}.csv`, headers, rows);
  };

  const openAddModal = () => {
    setEditingIng(null);
    setSku(`ING-${String(ingredients.length + 1).padStart(2, '0')}`);
    setName('');
    setNameLo('');
    setCategory('Kitchen');
    setBaseUnit('g');
    setPurchaseUnit('kg');
    setConversionFactor(1000);
    setMinStock(500);
    setWacCost(0);
    setInitQty(0);
    setModalOpen(true);
  };

  const openEditModal = (ing: Ingredient) => {
    setEditingIng(ing);
    setSku(ing.sku);
    setName(ing.name);
    setNameLo(ing.nameLo);
    setCategory(ing.category);
    setBaseUnit(ing.baseUnit);
    setPurchaseUnit(ing.purchaseUnit);
    setConversionFactor(ing.conversionFactor || 1);
    setMinStock(ing.minStock);
    setWacCost(ing.wacCostPerBaseUnit || 0);
    setInitQty(ing.branchStocks?.[activeBranchId] ?? 0);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextStocks = {
      ...(editingIng?.branchStocks || {}),
      [activeBranchId]: initQty,
    };
    await saveIngredient({
      id: editingIng?.id,
      sku: sku.trim(),
      name: name.trim() || nameLo.trim(),
      nameLo: nameLo.trim() || name.trim(),
      category: category.trim() || 'General',
      baseUnit,
      purchaseUnit,
      conversionFactor: Math.max(0.01, conversionFactor),
      minStock,
      wacCostPerBaseUnit: wacCost,
      branchStocks: nextStocks,
      kitchenStatus: initQty <= 0 ? 'out' : initQty <= minStock ? 'low' : 'ok',
    });
    setModalOpen(false);
    showNotice(tr(language, 'ບັນທຶກວັດຖຸດິບສຳເລັດ!', 'Ingredient saved!'));
  };

  const openMovement = (ing: Ingredient, type: 'in' | 'out' | 'adjust') => {
    setMoveIng(ing);
    setMoveType(type);
    setMoveUsePurchaseUnit(false);
    setMoveQty(type === 'adjust' ? ing.branchStocks?.[activeBranchId] ?? 0 : 1);
    setMoveTotalCost(0);
    setMoveDate(new Date().toISOString().slice(0, 10));
    setMovePaidBy(userProfile?.displayName || '');
    setMoveNote('');
  };

  const handleSaveMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveIng) return;
    const factor = moveUsePurchaseUnit && moveType !== 'adjust' ? moveIng.conversionFactor || 1 : 1;
    const baseDelta = Math.round(moveQty * factor * 100) / 100;
    await recordStockMovement({
      ingredientId: moveIng.id,
      branchId: activeBranchId,
      type: moveType,
      source: 'manual',
      qtyDelta: baseDelta,
      newQty: moveType === 'adjust' ? moveQty : undefined,
      totalCost: moveType === 'in' && moveTotalCost > 0 ? moveTotalCost : undefined,
      txDate: moveDate,
      paidByName: movePaidBy.trim() || undefined,
      note:
        moveNote.trim() ||
        (moveUsePurchaseUnit && moveType !== 'adjust'
          ? `${moveQty} ${moveIng.purchaseUnit} (= ${baseDelta} ${moveIng.baseUnit})`
          : undefined),
    });
    setMoveIng(null);
    showNotice(tr(language, 'ບັນທຶກການເຄື່ອນໄຫວສະຕ໋ອກສຳເລັດ!', 'Stock movement recorded!'));
  };

  const handleExportStockCsv = () => {
    const headers = [
      'no',
      'sku',
      'nameLo',
      'name',
      'category',
      'baseUnit',
      'purchaseUnit',
      'conversionFactor',
      'qty',
      'minStock',
      'wacCostPerBaseUnit',
      'status',
    ];
    const rows = filtered.map((i, idx) => [
      idx + 1,
      i.sku,
      i.nameLo,
      i.name,
      i.category,
      i.baseUnit,
      i.purchaseUnit,
      i.conversionFactor,
      i.branchStocks?.[activeBranchId] ?? 0,
      i.minStock,
      i.wacCostPerBaseUnit,
      i.kitchenStatus,
    ]);
    downloadCsv(`stock_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  const handleExportHistoryCsv = (list: StockTransaction[], prefix: string) => {
    const headers = ['no', 'date', 'ingredient', 'type', 'source', 'qtyDelta', 'qtyAfter', 'unit', 'totalCost', 'paidBy', 'note'];
    const rows = list.map((tx, idx) => [
      idx + 1,
      tx.txDate,
      tx.ingredientName,
      tx.type,
      tx.source,
      tx.qtyDelta,
      tx.qtyAfter,
      tx.unit,
      tx.totalCost || 0,
      tx.paidByName || '',
      tx.note || '',
    ]);
    downloadCsv(`${prefix}_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  const handleDownloadTemplate = () => {
    const headers = [
      'sku',
      'nameLo',
      'name',
      'category',
      'baseUnit',
      'purchaseUnit',
      'conversionFactor',
      'qty',
      'minStock',
      'wacCostPerBaseUnit',
      'totalCost',
      'note',
    ];
    const rows = [
      ['ING-EGG', 'ໄຂ່ໄກ່ສົດ', 'Fresh Eggs', 'Kitchen', 'piece', 'box', 30, 60, 30, 1800, 108000, 'ຊື້ 2 ແຜງ'],
      ['ING-MILK', 'ນົມສົດ', 'Fresh Milk', 'Coffee Bar', 'ml', 'L', 1000, 5000, 2000, 25, 125000, 'ຊື້ 5 ລິດ'],
    ];
    downloadCsv('stock_import_template.csv', headers, rows);
  };

  const handleCsvFileChange = async (file: File | undefined) => {
    if (!file) return;
    setImportFileName(file.name);
    const text = await file.text();
    const { rows } = parseCsvText(text);
    const mapped = rows
      .map((r) => {
        const nameLoVal = r.namelo || r['name_lo'] || r['ຊື່ລາວ'] || r.name || '';
        const nameVal = r.name || r['name_en'] || nameLoVal;
        const baseRaw = (r.baseunit || r['base_unit'] || 'g').toLowerCase();
        const baseUnitVal: Ingredient['baseUnit'] =
          baseRaw === 'ml' ? 'ml' : baseRaw === 'piece' || baseRaw === 'pcs' || baseRaw === 'ໜ່ວຍ' ? 'piece' : 'g';
        const purchRaw = r.purchaseunit || r['purchase_unit'] || (baseUnitVal === 'ml' ? 'L' : baseUnitVal === 'piece' ? 'piece' : 'kg');
        const purchaseUnitVal: Ingredient['purchaseUnit'] =
          purchRaw === 'L' || purchRaw === 'l'
            ? 'L'
            : purchRaw === 'box' || purchRaw === 'bag' || purchRaw === 'piece' || purchRaw === 'kg'
              ? purchRaw
              : 'kg';
        return {
          sku: r.sku || '',
          nameLo: nameLoVal,
          name: nameVal,
          category: r.category || 'General',
          baseUnit: baseUnitVal,
          purchaseUnit: purchaseUnitVal,
          conversionFactor: Number(r.conversionfactor || r['conversion_factor'] || (baseUnitVal === 'piece' ? 1 : 1000)) || 1,
          qty: Number((r.qty || r.quantity || r['ຈຳນວນ'] || '0').replace(/,/g, '')) || 0,
          minStock: Number((r.minstock || r['min_stock'] || '0').replace(/,/g, '')) || 0,
          wacCostPerBaseUnit: Number((r.waccostperbaseunit || r.unitcost || r.cost || '0').replace(/,/g, '')) || 0,
          totalCost: r.totalcost ? Number(r.totalcost.replace(/,/g, '')) || 0 : undefined,
          note: r.note || undefined,
        };
      })
      .filter((r) => r.nameLo.trim().length > 0);
    setParsedRows(mapped);
  };

  const handleConfirmImport = async () => {
    if (parsedRows.length === 0) return;
    setImporting(true);
    try {
      const res = await importIngredientsCsv(
        parsedRows,
        activeBranchId,
        importMode,
        importDate,
        importPaidBy.trim() || undefined
      );
      setImportOpen(false);
      setParsedRows([]);
      setImportFileName('');
      showNotice(
        tr(
          language,
          `ນຳເຂົ້າ CSV ສຳເລັດ: ເພີ່ມໃໝ່ ${res.created} · ອັບເດດ ${res.updated} ລາຍການ`,
          `CSV imported: ${res.created} created, ${res.updated} updated`
        )
      );
    } finally {
      setImporting(false);
    }
  };

  const typeLabel = (t: StockTransaction['type']) =>
    t === 'in'
      ? tr(language, 'ຊື້ເຂົ້າ', 'In')
      : t === 'out'
        ? tr(language, 'ຈ່າຍອອກ', 'Out')
        : tr(language, 'ປັບຍອດ', 'Adjust');

  const sourceLabel = (s: StockTransaction['source']) =>
    s === 'sale'
      ? tr(language, 'ຂາຍ POS (ສູດ)', 'POS Sale (Recipe)')
      : s === 'void'
        ? tr(language, 'ຄືນຈາກ Void', 'Void Restore')
        : s === 'expense'
          ? tr(language, 'ລາຍຈ່າຍ', 'Expense')
          : s === 'csv'
            ? 'CSV'
            : tr(language, 'ບັນທຶກເອງ', 'Manual');

  const renderHistoryTable = (list: StockTransaction[], showIngredientCol: boolean) => {
    const totalIn = list.filter((t) => t.qtyDelta > 0).reduce((s, t) => s + t.qtyDelta, 0);
    const totalOut = list.filter((t) => t.qtyDelta < 0).reduce((s, t) => s + Math.abs(t.qtyDelta), 0);
    const totalSpend = list.filter((t) => t.type === 'in').reduce((s, t) => s + (t.totalCost || 0), 0);

    return (
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-2.5 text-xs">
          <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
            <div className="text-[#5C665E] text-[11px]">{tr(language, 'ລວມຮັບເຂົ້າ', 'Total In')}</div>
            <div className="font-mono-num font-bold text-[#14532D] text-sm">
              +{totalIn.toLocaleString('en-US')}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-red-50 border border-red-200">
            <div className="text-[#5C665E] text-[11px]">{tr(language, 'ລວມຈ່າຍອອກ', 'Total Out')}</div>
            <div className="font-mono-num font-bold text-red-700 text-sm">
              -{totalOut.toLocaleString('en-US')}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3]">
            <div className="text-[#5C665E] text-[11px]">{tr(language, 'ມູນຄ່າຊື້ເຂົ້າ', 'Purchase Cost')}</div>
            <div className="font-mono-num font-bold text-[#B45309] text-sm">
              {formatMoney(totalSpend, baseCurrency)}
            </div>
          </div>
        </div>

        {list.length === 0 ? (
          <p className="text-xs text-[#6B756D] py-8 text-center">
            {tr(language, 'ບໍ່ພົບປະຫວັດການຊື້ເຂົ້າ–ຈ່າຍອອກຕາມເງື່ອນໄຂ', 'No stock history matches these filters')}
          </p>
        ) : (
          <div className="overflow-x-auto border border-[#E5DFD3] rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#FAF7F2] text-[#5C665E] border-b border-[#E5DFD3]">
                <tr>
                  <th className="px-3 py-2 w-10">#</th>
                  <th className="px-3 py-2">{tr(language, 'ວັນທີ', 'Date')}</th>
                  {showIngredientCol && <th className="px-3 py-2">{tr(language, 'ວັດຖຸດິບ', 'Ingredient')}</th>}
                  <th className="px-3 py-2">{tr(language, 'ປະເພດ', 'Type')}</th>
                  <th className="px-3 py-2 text-right">{tr(language, 'ຈຳນວນ', 'Delta')}</th>
                  <th className="px-3 py-2 text-right">{tr(language, 'ຄົງເຫຼືອ', 'After')}</th>
                  <th className="px-3 py-2 text-right">{tr(language, 'ມູນຄ່າ', 'Cost')}</th>
                  <th className="px-3 py-2">{tr(language, 'ຜູ້ບັນທຶກ/ຊື້', 'By')}</th>
                  <th className="px-3 py-2">{tr(language, 'ໝາຍເຫດ', 'Note')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EAE0] bg-white">
                {list.map((tx, idx) => (
                  <tr key={tx.id} className="hover:bg-[#FAF7F2]/60">
                    <td className="px-3 py-2 font-mono-num text-[#6B756D]">{idx + 1}</td>
                    <td className="px-3 py-2 font-mono-num whitespace-nowrap">{tx.txDate}</td>
                    {showIngredientCol && <td className="px-3 py-2 font-semibold text-[#1A241E]">{tx.ingredientName}</td>}
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span
                        className={`px-1.5 py-0.5 rounded font-semibold text-[11px] ${
                          tx.type === 'in'
                            ? 'bg-emerald-50 text-[#14532D]'
                            : tx.type === 'out'
                              ? 'bg-red-50 text-red-700'
                              : 'bg-amber-50 text-[#B45309]'
                        }`}
                      >
                        {typeLabel(tx.type)}
                      </span>{' '}
                      <span className="text-[10px] text-[#6B756D]">({sourceLabel(tx.source)})</span>
                    </td>
                    <td
                      className={`px-3 py-2 font-mono-num font-bold text-right whitespace-nowrap ${
                        tx.qtyDelta > 0 ? 'text-[#14532D]' : tx.qtyDelta < 0 ? 'text-red-700' : 'text-[#6B756D]'
                      }`}
                    >
                      {tx.qtyDelta > 0 ? `+${tx.qtyDelta.toLocaleString('en-US')}` : tx.qtyDelta.toLocaleString('en-US')}{' '}
                      {tx.unit}
                    </td>
                    <td className="px-3 py-2 font-mono-num text-right whitespace-nowrap">
                      {tx.qtyAfter.toLocaleString('en-US')} {tx.unit}
                    </td>
                    <td className="px-3 py-2 font-mono-num text-right whitespace-nowrap">
                      {tx.totalCost ? formatMoney(tx.totalCost, baseCurrency) : '—'}
                    </td>
                    <td className="px-3 py-2 text-[#4B554E] whitespace-nowrap">{tx.paidByName || '—'}</td>
                    <td className="px-3 py-2 text-[#6B756D] max-w-[220px] truncate" title={tx.note || ''}>
                      {tx.note || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {notice && (
        <div className="bg-[#14532D] text-white px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Header & Tabs */}
      <div className="bg-white border border-[#E5DFD3] rounded-2xl p-3.5 flex flex-nowrap items-center justify-between gap-2 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setTab('stock')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'stock'
                ? 'bg-[#14532D] text-white border-[#14532D]'
                : 'bg-[#FAF7F2] text-[#4B554E] border-[#E5DFD3]'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            {tr(language, `ສະຕ໋ອກປັດຈຸບັນ (${counts.total})`, `Current Stock (${counts.total})`)}
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'history'
                ? 'bg-[#14532D] text-white border-[#14532D]'
                : 'bg-[#FAF7F2] text-[#4B554E] border-[#E5DFD3]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            {tr(language, `ປະຫວັດຊື້ເຂົ້າ-ຈ່າຍອອກ (${branchTxs.length})`, `History (${branchTxs.length})`)}
          </button>
          <button
            type="button"
            onClick={() => setTab('usage')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'usage'
                ? 'bg-[#14532D] text-white border-[#14532D]'
                : 'bg-[#FAF7F2] text-[#4B554E] border-[#E5DFD3]'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            {tr(language, 'ລາຍງານວັດຖຸດິບ (ແຍກໝວດ)', 'Usage Report')}
          </button>
        </div>

        <div className="flex flex-nowrap items-center gap-1.5 shrink-0">
          {tab === 'stock' ? (
            <>
              <button
                type="button"
                onClick={handleExportStockCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white text-xs font-bold text-[#3E4740] hover:bg-[#FAF7F2] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                CSV Export
              </button>
              {canEdit && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setParsedRows([]);
                      setImportFileName('');
                      setImportPaidBy(userProfile?.displayName || '');
                      setImportOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white text-xs font-bold text-[#B45309] hover:bg-[#FAF7F2] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    CSV Import
                  </button>
                  <button
                    type="button"
                    onClick={openAddModal}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#114224] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    {tr(language, 'ເພີ່ມວັດຖຸດິບ', 'Add Stock')}
                  </button>
                </>
              )}
            </>
          ) : tab === 'history' ? (
            <button
              type="button"
              onClick={() => handleExportHistoryCsv(globalFilteredTxs, 'stock_history')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white text-xs font-bold text-[#3E4740] hover:bg-[#FAF7F2] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {tr(language, 'ສົ່ງອອກປະຫວັດ CSV', 'Export History CSV')}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleExportUsageCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white text-xs font-bold text-[#3E4740] hover:bg-[#FAF7F2] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {tr(language, 'ສົ່ງອອກລາຍງານ CSV', 'Export Usage CSV')}
            </button>
          )}
        </div>
      </div>

      {tab === 'stock' ? (
        <div className="bg-white border border-[#E5DFD3] rounded-2xl overflow-hidden">
          <div className="p-3.5 border-b border-[#E5DFD3] bg-[#FAF7F2] flex flex-nowrap items-center justify-between gap-2.5 overflow-x-auto no-scrollbar">
            <div className="relative w-64 shrink-0">
              <Search className="w-4 h-4 text-[#6B756D] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tr(language, 'ຄົ້ນຫາຊື່, SKU, ໝວດ...', 'Search name, SKU...')}
                className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-[#E5DFD3] bg-white text-xs"
              />
            </div>

            <div className="flex items-center gap-1.5 text-xs shrink-0">
              {(
                [
                  { id: 'all', label: `${tr(language, 'ທັງໝົດ', 'All')} (${counts.total})` },
                  { id: 'ok', label: `${tr(language, 'ພ້ອມໃຊ້', 'Ready')} (${counts.ok})` },
                  { id: 'low', label: `${tr(language, 'ໃກ້ໝົດ', 'Low')} (${counts.low})` },
                  { id: 'out', label: `${tr(language, 'ໝົດ', 'Out')} (${counts.out})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`px-2.5 py-1 rounded-lg border font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    statusFilter === f.id
                      ? 'bg-[#14532D] text-white border-[#14532D]'
                      : 'bg-white text-[#4B554E] border-[#E5DFD3]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#FAF7F2]/60 text-[#5C665E] border-b border-[#E5DFD3]">
                <tr>
                  <th className="px-3 py-2.5 w-10 text-center">#</th>
                  <th className="px-3 py-2.5">{tr(language, 'ວັດຖຸດິບ', 'Ingredient')}</th>
                  <th className="px-3 py-2.5">{tr(language, 'ໝວດ', 'Category')}</th>
                  <th className="px-3 py-2.5 text-right">{tr(language, 'ຄົງເຫຼືອ', 'On Hand')}</th>
                  <th className="px-3 py-2.5 text-right">{tr(language, 'ຂັ້ນຕ່ຳ', 'Min')}</th>
                  <th className="px-3 py-2.5 text-center">{tr(language, 'ສະຖານະ (ກົດ 1 ຄັ້ງ)', 'Quick Status')}</th>
                  <th className="px-3 py-2.5 text-right">{tr(language, 'ຈັດການ', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EAE0]">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-[#6B756D]">
                      {tr(language, 'ບໍ່ພົບລາຍການວັດຖຸດິບ', 'No ingredients found')}
                    </td>
                  </tr>
                ) : (
                  filtered.map((ing, idx) => {
                    const qty = ing.branchStocks?.[activeBranchId] ?? 0;
                    const txCount = branchTxs.filter((t) => t.ingredientId === ing.id).length;
                    return (
                      <tr
                        key={ing.id}
                        data-ingredient-id={ing.id}
                        className={`transition ${
                          highlightedIngId === ing.id
                            ? 'bg-amber-100/90 ring-2 ring-inset ring-amber-500'
                            : 'hover:bg-[#FAF7F2]/70'
                        }`}
                      >
                        <td className="px-3 py-2.5 text-center font-mono-num font-bold text-[#6B756D]">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-bold text-sm text-[#1A241E]">
                            {language === 'lo' ? ing.nameLo : ing.name}
                          </div>
                          <div className="font-mono-num text-[11px] text-[#6B756D]">
                            {ing.sku} · 1 {ing.purchaseUnit} = {ing.conversionFactor} {ing.baseUnit}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-[#4B554E] whitespace-nowrap">{ing.category}</td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <span
                            className={`font-mono-num text-sm font-bold ${
                              qty <= 0 ? 'text-red-600' : qty <= ing.minStock ? 'text-[#B45309]' : 'text-[#14532D]'
                            }`}
                          >
                            {qty.toLocaleString('en-US')}
                          </span>{' '}
                          <span className="text-[#6B756D]">{ing.baseUnit}</span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-num text-[#6B756D] whitespace-nowrap">
                          {ing.minStock.toLocaleString('en-US')} {ing.baseUnit}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="inline-flex items-center justify-center gap-1 w-full">
                            {(['ok', 'low', 'out'] as const).map((st) => (
                              <button
                                key={st}
                                type="button"
                                disabled={!canToggleStatus}
                                onClick={() => void setIngredientKitchenStatus(ing.id, st)}
                                className={`px-2 py-1 rounded-md border text-[11px] font-bold transition cursor-pointer ${
                                  ing.kitchenStatus === st
                                    ? st === 'ok'
                                      ? 'bg-[#14532D] text-white border-[#14532D]'
                                      : st === 'low'
                                        ? 'bg-[#B45309] text-white border-[#B45309]'
                                        : 'bg-red-600 text-white border-red-600'
                                    : 'bg-white text-[#5C665E] border-[#E5DFD3] hover:bg-[#FAF7F2]'
                                }`}
                              >
                                {st === 'ok'
                                  ? tr(language, 'ພ້ອມ', 'OK')
                                  : st === 'low'
                                    ? tr(language, 'ໃກ້ໝົດ', 'Low')
                                    : tr(language, 'ໝົດ', 'Out')}
                              </button>
                            ))}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {canEdit && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openMovement(ing, 'in')}
                                  title={tr(language, 'ຮັບເຂົ້າ / ຊື້ເພີ່ມ', 'Stock In')}
                                  className="p-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-[#14532D] hover:bg-emerald-100 cursor-pointer"
                                >
                                  <ArrowDownCircle className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openMovement(ing, 'out')}
                                  title={tr(language, 'ຈ່າຍອອກ / ໃຊ້ໄປ', 'Stock Out')}
                                  className="p-1.5 rounded-lg border border-amber-200 bg-amber-50 text-[#B45309] hover:bg-amber-100 cursor-pointer"
                                >
                                  <ArrowUpCircle className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setHistDate('');
                                setHistMonth('');
                                setHistType('all');
                                setHistoryIng(ing);
                              }}
                              title={tr(language, 'ເບິ່ງປະຫວັດ', 'View History')}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#E5DFD3] bg-white text-[11px] font-semibold text-[#3E4740] hover:bg-[#FAF7F2] cursor-pointer"
                            >
                              <History className="w-3.5 h-3.5 text-[#14532D]" />
                              <span>{tr(language, 'ປະຫວັດ', 'Log')}</span>
                              {txCount > 0 && <span className="font-mono-num text-[10px] text-[#6B756D]">({txCount})</span>}
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEditModal(ing)}
                                title={tr(language, 'ແກ້ໄຂ', 'Edit')}
                                className="p-1.5 rounded-lg border border-[#E5DFD3] bg-white text-[#1A241E] hover:bg-[#FAF7F2] cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(ing)}
                                title={tr(language, 'ລົບອອກ', 'Delete')}
                                className="p-1.5 rounded-lg border border-[#E5DFD3] bg-white text-red-600 hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'history' ? (
        <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4 space-y-4">
          <div className="flex flex-nowrap items-center gap-2 text-xs overflow-x-auto no-scrollbar">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-4 h-4 text-[#6B756D] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={histSearch}
                onChange={(e) => setHistSearch(e.target.value)}
                placeholder={tr(language, 'ຄົ້ນຫາວັດຖຸດິບ / ຜູ້ຊື້ / ໝາຍເຫດ...', 'Search history...')}
                className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2]"
              />
            </div>
            <input
              type="date"
              value={histDate}
              onChange={(e) => {
                setHistDate(e.target.value);
                if (e.target.value) setHistMonth('');
              }}
              className="px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num shrink-0"
              title={tr(language, 'ກັ່ນຕອງຕາມວັນທີ', 'Filter by date')}
            />
            <input
              type="month"
              value={histMonth}
              onChange={(e) => {
                setHistMonth(e.target.value);
                if (e.target.value) setHistDate('');
              }}
              className="px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num shrink-0"
              title={tr(language, 'ກັ່ນຕອງຕາມເດືອນ', 'Filter by month')}
            />
            <select
              value={histType}
              onChange={(e) => setHistType(e.target.value as 'all' | 'in' | 'out' | 'adjust')}
              className="px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] shrink-0"
            >
              <option value="all">{tr(language, 'ທຸກປະເພດ', 'All types')}</option>
              <option value="in">{tr(language, 'ຊື້ເຂົ້າ', 'In')}</option>
              <option value="out">{tr(language, 'ຈ່າຍອອກ', 'Out')}</option>
              <option value="adjust">{tr(language, 'ປັບຍອດ', 'Adjust')}</option>
            </select>
            {(histDate || histMonth || histType !== 'all' || histSearch) && (
              <button
                type="button"
                onClick={() => {
                  setHistDate('');
                  setHistMonth('');
                  setHistType('all');
                  setHistSearch('');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] text-[#6B756D] hover:bg-[#FAF7F2] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                {tr(language, 'ລ້າງ', 'Clear')}
              </button>
            )}
          </div>

          {renderHistoryTable(globalFilteredTxs, true)}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Usage Report KPIs */}
          <div className="grid grid-cols-4 gap-3">
            <div className="bg-white border border-[#E5DFD3] rounded-2xl p-3.5">
              <div className="text-[11px] font-semibold text-[#6B756D]">
                {tr(language, 'ຕົ້ນທຶນວັດຖຸດິບລວມ (COGS)', 'Total Usage Cost (COGS)')}
              </div>
              <div className="font-mono-num text-lg font-bold text-[#1A241E] mt-0.5">
                {formatMoney(Math.round(usageReport.totalOutCost), baseCurrency)}
              </div>
              <div className="text-[10px] text-[#6B756D]">
                {usageReport.categories.length} {tr(language, 'ໝວດໝູ່', 'categories')}
              </div>
            </div>
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-3.5">
              <div className="text-[11px] font-semibold text-[#14532D]">
                {tr(language, 'ຫັກອັດຕະໂນມັດຈາກຂາຍ POS', 'Auto POS Recipe Sales')}
              </div>
              <div className="font-mono-num text-lg font-bold text-[#14532D] mt-0.5">
                {formatMoney(Math.round(usageReport.saleOutCost), baseCurrency)}
              </div>
              <div className="text-[10px] text-[#4B554E] font-mono-num">
                {usageReport.saleTxCount} {tr(language, 'ລາຍການ', 'entries')}
              </div>
            </div>
            <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-3.5">
              <div className="text-[11px] font-semibold text-[#B45309]">
                {tr(language, 'ຈ່າຍອອກ / ເສຍຫາຍ (ບັນທຶກເອງ)', 'Manual Stock-Out')}
              </div>
              <div className="font-mono-num text-lg font-bold text-[#B45309] mt-0.5">
                {formatMoney(Math.round(usageReport.manualOutCost), baseCurrency)}
              </div>
              <div className="text-[10px] text-[#4B554E] font-mono-num">
                {usageReport.manualTxCount} {tr(language, 'ລາຍການ', 'entries')}
              </div>
            </div>
            <div className="bg-white border border-red-200 rounded-2xl p-3.5">
              <div className="text-[11px] font-semibold text-red-700">
                {tr(language, 'ຄືນສາງຈາກ Void ບິນ', 'Restored from Void')}
              </div>
              <div className="font-mono-num text-lg font-bold text-red-700 mt-0.5">
                {formatMoney(Math.round(usageReport.voidRestoredCost), baseCurrency)}
              </div>
              <div className="text-[10px] text-[#6B756D] font-mono-num">
                {usageReport.voidTxCount} {tr(language, 'ລາຍການ', 'entries')}
              </div>
            </div>
          </div>

          {/* Usage Filters & Category Groups */}
          <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4 space-y-4">
            <div className="flex flex-nowrap items-center gap-2 text-xs overflow-x-auto no-scrollbar">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-4 h-4 text-[#6B756D] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={usageSearch}
                  onChange={(e) => setUsageSearch(e.target.value)}
                  placeholder={tr(language, 'ຄົ້ນຫາວັດຖຸດິບ / ໝວດ / ເລກບິນ...', 'Search ingredient / category / bill...')}
                  className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2]"
                />
              </div>
              <input
                type="date"
                value={usageDate}
                onChange={(e) => {
                  setUsageDate(e.target.value);
                  if (e.target.value) setUsageMonth('');
                }}
                className="px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num shrink-0"
                title={tr(language, 'ກັ່ນຕອງຕາມວັນທີ', 'Filter by date')}
              />
              <input
                type="month"
                value={usageMonth}
                onChange={(e) => {
                  setUsageMonth(e.target.value);
                  if (e.target.value) setUsageDate('');
                }}
                className="px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num shrink-0"
                title={tr(language, 'ກັ່ນຕອງຕາມເດືອນ', 'Filter by month')}
              />
              <select
                value={usageSource}
                onChange={(e) => setUsageSource(e.target.value as 'all' | 'sale' | 'manual')}
                className="px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] shrink-0"
              >
                <option value="all">{tr(language, 'ທຸກແຫຼ່ງທີ່ມາ', 'All sources')}</option>
                <option value="sale">{tr(language, 'ຂາຍ POS (ຫັກຕາມສູດ)', 'POS Sale (Recipe)')}</option>
                <option value="manual">{tr(language, 'ບັນທຶກຈ່າຍອອກເອງ', 'Manual Out')}</option>
              </select>
              {(usageDate || usageMonth || usageSource !== 'all' || usageSearch) && (
                <button
                  type="button"
                  onClick={() => {
                    setUsageDate('');
                    setUsageMonth('');
                    setUsageSource('all');
                    setUsageSearch('');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] text-[#6B756D] hover:bg-[#FAF7F2] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  {tr(language, 'ລ້າງ', 'Clear')}
                </button>
              )}
            </div>

            {usageReport.categories.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#6B756D]">
                {tr(
                  language,
                  'ຍັງບໍ່ມີຂໍ້ມູນການໃຊ້ວັດຖຸດິບໃນຊ່ວງເວລານີ້ (ເມື່ອຊຳລະບິນ POS ທີ່ມີສູດ ຫຼື ຈ່າຍອອກເອງ ຈະສະແດງທີ່ນີ້)',
                  'No ingredient usage found for these filters yet'
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {usageReport.categories.map((cat) => {
                  const isCollapsed = Boolean(collapsedCats[cat.category]);
                  const sharePct =
                    usageReport.totalOutCost > 0
                      ? Math.round((cat.totalCost / usageReport.totalOutCost) * 100)
                      : 0;
                  return (
                    <div key={cat.category} className="border border-[#E5DFD3] rounded-xl overflow-hidden">
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedCats((prev) => ({ ...prev, [cat.category]: !prev[cat.category] }))
                        }
                        className="w-full px-4 py-2.5 bg-[#FAF7F2] hover:bg-[#F2ECE0] flex items-center justify-between gap-2 text-xs cursor-pointer"
                      >
                        <div className="flex items-center gap-2 font-bold text-[#1A241E]">
                          {isCollapsed ? (
                            <ChevronRight className="w-4 h-4 text-[#5C665E]" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-[#14532D]" />
                          )}
                          <span>{cat.category}</span>
                          <span className="font-mono-num text-[11px] font-normal text-[#6B756D]">
                            ({cat.items.length} {tr(language, 'ວັດຖຸດິບ', 'items')} · {cat.txCount}{' '}
                            {tr(language, 'ຄັ້ງ', 'tx')})
                          </span>
                        </div>
                        <div className="font-mono-num font-bold text-[#14532D]">
                          {formatMoney(Math.round(cat.totalCost), baseCurrency)}
                          <span className="text-[10px] text-[#6B756D] font-normal ml-1.5">({sharePct}%)</span>
                        </div>
                      </button>

                      {!isCollapsed && (
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs text-left min-w-[600px]">
                            <thead className="bg-white text-[#5C665E] border-y border-[#F0EAE0]">
                              <tr>
                                <th className="px-3 py-2 w-8">#</th>
                                <th className="px-3 py-2">{tr(language, 'ວັດຖຸດິບ', 'Ingredient')}</th>
                                <th className="px-3 py-2 text-right">{tr(language, 'ຂາຍ POS', 'POS Sale')}</th>
                                <th className="px-3 py-2 text-right">{tr(language, 'ຈ່າຍອອກເອງ', 'Manual')}</th>
                                <th className="px-3 py-2 text-right">{tr(language, 'ລວມໃຊ້', 'Total Used')}</th>
                                <th className="px-3 py-2 text-right">{tr(language, 'ທຽບຫົວໜ່ວຍຊື້', 'Purchase Equiv.')}</th>
                                <th className="px-3 py-2 text-right">{tr(language, 'ມູນຄ່າ COGS', 'COGS Cost')}</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#F0EAE0] bg-white">
                              {cat.items.map((it, idx) => {
                                const purchQty =
                                  Math.round((it.totalQty / Math.max(0.01, it.conversionFactor)) * 100) / 100;
                                return (
                                  <tr key={it.ingredientId} className="hover:bg-[#FAF7F2]/60">
                                    <td className="px-3 py-2 font-mono-num text-[#6B756D]">{idx + 1}</td>
                                    <td className="px-3 py-2">
                                      <div className="font-semibold text-[#1A241E]">{it.name}</div>
                                      <div className="font-mono-num text-[10px] text-[#6B756D]">
                                        {it.sku} · {it.txCount} {tr(language, 'ຄັ້ງ', 'tx')}
                                      </div>
                                    </td>
                                    <td className="px-3 py-2 text-right font-mono-num text-[#14532D] whitespace-nowrap">
                                      {it.saleQty > 0
                                        ? `${(Math.round(it.saleQty * 100) / 100).toLocaleString('en-US')} ${it.baseUnit}`
                                        : '—'}
                                    </td>
                                    <td className="px-3 py-2 text-right font-mono-num text-[#B45309] whitespace-nowrap">
                                      {it.manualQty > 0
                                        ? `${(Math.round(it.manualQty * 100) / 100).toLocaleString('en-US')} ${it.baseUnit}`
                                        : '—'}
                                    </td>
                                    <td className="px-3 py-2 text-right font-mono-num font-bold text-[#1A241E] whitespace-nowrap">
                                      {(Math.round(it.totalQty * 100) / 100).toLocaleString('en-US')} {it.baseUnit}
                                    </td>
                                    <td className="px-3 py-2 text-right font-mono-num text-[#5C665E] whitespace-nowrap">
                                      {it.purchaseUnit !== it.baseUnit
                                        ? `≈ ${purchQty.toLocaleString('en-US')} ${it.purchaseUnit}`
                                        : `${purchQty.toLocaleString('en-US')} ${it.purchaseUnit}`}
                                    </td>
                                    <td className="px-3 py-2 text-right font-mono-num font-bold text-red-700 whitespace-nowrap">
                                      {formatMoney(Math.round(it.totalCost), baseCurrency)}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add / Edit Ingredient Modal */}
      <DraggableModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        storageKey="inventory_item_modal"
        title={
          editingIng
            ? tr(language, 'ແກ້ໄຂວັດຖຸດິບ', 'Edit Ingredient')
            : tr(language, 'ເພີ່ມວັດຖຸດິບໃໝ່', 'Add Ingredient')
        }
      >
        <form onSubmit={handleSave} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">SKU *</label>
              <input
                required
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ໝວດ', 'Category')}</label>
              <input
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ຊື່ວັດຖຸດິບ (ລາວ) *', 'Name (Lao) *')}</label>
              <input
                required
                value={nameLo}
                onChange={(e) => {
                  const nextLo = e.target.value;
                  setName((curEn) => syncEnFromLo(nameLo, nextLo, curEn));
                  setNameLo(nextLo);
                }}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ຊື່ວັດຖຸດິບ (EN · ອັດຕະໂນມັດ)', 'Name (EN · auto)')}</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm bg-[#FAF7F2]"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ຫົວໜ່ວຍນັບ', 'Base Unit')}</label>
              <select
                value={baseUnit}
                onChange={(e) => {
                  const u = e.target.value as 'g' | 'ml' | 'piece';
                  setBaseUnit(u);
                  if (!editingIng) setConversionFactor(u === 'piece' ? 1 : 1000);
                }}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm bg-white"
              >
                <option value="g">g</option>
                <option value="ml">ml</option>
                <option value="piece">piece</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ຫົວໜ່ວຍຊື້', 'Purchase Unit')}</label>
              <select
                value={purchaseUnit}
                onChange={(e) => setPurchaseUnit(e.target.value as 'kg' | 'L' | 'box' | 'bag' | 'piece')}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm bg-white"
              >
                <option value="kg">kg</option>
                <option value="L">L</option>
                <option value="box">box (ແຜງ/ກ່ອງ)</option>
                <option value="bag">bag (ຖົງ)</option>
                <option value="piece">piece (ໜ່ວຍ)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                1 {purchaseUnit} = ? {baseUnit}
              </label>
              <FormattedNumberInput
                min={0.01}
                allowDecimal
                required
                value={conversionFactor}
                onChange={(v) => setConversionFactor(Math.max(0.01, v || 0.01))}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-semibold mb-1">
                {tr(language, 'ຍອດຄົງເຫຼືອ', 'On Hand')} ({baseUnit})
              </label>
              <FormattedNumberInput
                value={initQty}
                onChange={setInitQty}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ແຈ້ງເຕືອນຂັ້ນຕ່ຳ', 'Min Alert')}</label>
              <FormattedNumberInput
                value={minStock}
                onChange={setMinStock}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                {tr(language, 'ຕົ້ນທຶນ/ໜ່ວຍ', 'Cost / Unit')}
              </label>
              <FormattedNumberInput
                value={wacCost}
                onChange={setWacCost}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
              />
            </div>
          </div>
          <button type="submit" className="w-full py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-bold cursor-pointer">
            {tr(language, 'ບັນທຶກ', 'Save Stock Item')}
          </button>
        </form>
      </DraggableModal>

      {/* Stock Movement Modal */}
      <DraggableModal
        open={Boolean(moveIng)}
        onClose={() => setMoveIng(null)}
        storageKey="inventory_movement_modal"
        title={
          moveIng
            ? `${tr(language, 'ເຄື່ອນໄຫວສະຕ໋ອກ', 'Stock Movement')} · ${
                language === 'lo' ? moveIng.nameLo : moveIng.name
              }`
            : ''
        }
      >
        {moveIng && (
          <form onSubmit={handleSaveMovement} className="space-y-3.5">
            <div className="grid grid-cols-3 gap-2 text-xs font-bold">
              {(
                [
                  { id: 'in', label: tr(language, '+ ຊື້ເຂົ້າ', '+ Stock In') },
                  { id: 'out', label: tr(language, '− ຈ່າຍອອກ', '− Stock Out') },
                  { id: 'adjust', label: tr(language, 'ປັບຍອດໃໝ່', 'Set Qty') },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setMoveType(t.id);
                    if (t.id === 'adjust') setMoveUsePurchaseUnit(false);
                  }}
                  className={`py-2 rounded-xl border cursor-pointer ${
                    moveType === t.id
                      ? t.id === 'in'
                        ? 'bg-[#14532D] text-white border-[#14532D]'
                        : t.id === 'out'
                          ? 'bg-red-600 text-white border-red-600'
                          : 'bg-[#B45309] text-white border-[#B45309]'
                      : 'border-[#E5DFD3] text-[#4B554E]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] text-xs flex justify-between">
              <span className="text-[#6B756D]">{tr(language, 'ຍອດປັດຈຸບັນ:', 'Current stock:')}</span>
              <strong className="font-mono-num">
                {(moveIng.branchStocks?.[activeBranchId] ?? 0).toLocaleString('en-US')} {moveIng.baseUnit}
              </strong>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {moveType === 'adjust'
                    ? tr(language, 'ຍອດໃໝ່', 'New Quantity')
                    : tr(language, 'ຈຳນວນ', 'Quantity')}
                </label>
                <FormattedNumberInput
                  value={moveQty}
                  onChange={setMoveQty}
                  className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{tr(language, 'ຫົວໜ່ວຍ', 'Unit')}</label>
                <select
                  disabled={moveType === 'adjust'}
                  value={moveUsePurchaseUnit ? 'purchase' : 'base'}
                  onChange={(e) => setMoveUsePurchaseUnit(e.target.value === 'purchase')}
                  className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm bg-white disabled:opacity-60"
                >
                  <option value="base">{moveIng.baseUnit}</option>
                  {moveIng.purchaseUnit !== moveIng.baseUnit && (
                    <option value="purchase">
                      {moveIng.purchaseUnit} (×{moveIng.conversionFactor} {moveIng.baseUnit})
                    </option>
                  )}
                </select>
              </div>
            </div>

            {moveUsePurchaseUnit && moveType !== 'adjust' && (
              <div className="text-xs text-[#14532D] font-semibold font-mono-num flex items-center gap-1.5">
                <RefreshCw className="w-3.5 h-3.5" />
                = {(moveQty * (moveIng.conversionFactor || 1)).toLocaleString('en-US')} {moveIng.baseUnit}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">{tr(language, 'ວັນທີ', 'Date')}</label>
                <input
                  type="date"
                  required
                  value={moveDate}
                  onChange={(e) => setMoveDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-xs font-mono-num"
                />
              </div>
              {moveType === 'in' && (
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    {tr(language, 'ມູນຄ່າຊື້ລວມ (₭)', 'Total Cost')}
                  </label>
                  <FormattedNumberInput
                    value={moveTotalCost}
                    onChange={setMoveTotalCost}
                    className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm font-bold"
                  />
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ຜູ້ຊື້ / ຜູ້ບັນທຶກ', 'Recorded / Paid By')}</label>
              <input
                value={movePaidBy}
                onChange={(e) => setMovePaidBy(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ໝາຍເຫດ', 'Note')}</label>
              <input
                value={moveNote}
                onChange={(e) => setMoveNote(e.target.value)}
                placeholder={tr(language, 'ຕົວຢ່າງ: ຊື້ຈາກຕະຫຼາດເຊົ້າ', 'e.g. Morning market purchase')}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-bold cursor-pointer"
            >
              {tr(language, 'ບັນທຶກການເຄື່ອນໄຫວ', 'Save Movement')}
            </button>
          </form>
        )}
      </DraggableModal>

      {/* Per-Item History Modal */}
      <DraggableModal
        open={Boolean(historyIng)}
        onClose={() => setHistoryIng(null)}
        storageKey="inventory_item_history"
        maxWidthClass="max-w-4xl"
        title={
          historyIng
            ? `${tr(language, 'ປະຫວັດສະຕ໋ອກ', 'Stock History')} · ${
                language === 'lo' ? historyIng.nameLo : historyIng.name
              }`
            : ''
        }
        subtitle={
          historyIng
            ? `${historyIng.sku} · ${tr(language, 'ຄົງເຫຼືອ', 'On hand')}: ${(
                historyIng.branchStocks?.[activeBranchId] ?? 0
              ).toLocaleString('en-US')} ${historyIng.baseUnit}`
            : undefined
        }
      >
        {historyIng && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={histDate}
                  onChange={(e) => {
                    setHistDate(e.target.value);
                    if (e.target.value) setHistMonth('');
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num"
                />
                <input
                  type="month"
                  value={histMonth}
                  onChange={(e) => {
                    setHistMonth(e.target.value);
                    if (e.target.value) setHistDate('');
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num"
                />
                <select
                  value={histType}
                  onChange={(e) => setHistType(e.target.value as 'all' | 'in' | 'out' | 'adjust')}
                  className="px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2]"
                >
                  <option value="all">{tr(language, 'ທຸກປະເພດ', 'All')}</option>
                  <option value="in">{tr(language, 'ຊື້ເຂົ້າ', 'In')}</option>
                  <option value="out">{tr(language, 'ຈ່າຍອອກ', 'Out')}</option>
                  <option value="adjust">{tr(language, 'ປັບຍອດ', 'Adjust')}</option>
                </select>
                {(histDate || histMonth || histType !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setHistDate('');
                      setHistMonth('');
                      setHistType('all');
                    }}
                    className="px-2 py-1.5 rounded-lg border border-[#E5DFD3] text-[#6B756D] cursor-pointer"
                  >
                    {tr(language, 'ລ້າງ', 'Clear')}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => handleExportHistoryCsv(itemFilteredTxs, `history_${historyIng.sku}`)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#E5DFD3] bg-white font-bold hover:bg-[#FAF7F2] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
            </div>

            {renderHistoryTable(itemFilteredTxs, false)}
          </div>
        )}
      </DraggableModal>

      {/* CSV Import Modal */}
      <DraggableModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        storageKey="inventory_csv_import"
        maxWidthClass="max-w-2xl"
        title={tr(language, 'ນຳເຂົ້າສະຕ໋ອກວັດຖຸດິບ (CSV Import)', 'Import Stock from CSV')}
      >
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3]">
            <span className="text-[#4B554E]">
              {tr(
                language,
                'ຮອງຮັບໄຟລ໌ CSV (UTF-8) — ດາວໂຫຼດແບບຟອມຕົວຢ່າງກ່ອນເພື່ອກອກຂໍ້ມູນງ່າຍ',
                'Supports UTF-8 CSV — download the template for easy formatting.'
              )}
            </span>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-[#E5DFD3] font-bold text-[#14532D] hover:bg-[#EFE9DD] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {tr(language, 'ແບບຟອມ CSV', 'Template')}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setImportMode('add')}
              className={`p-2.5 rounded-xl border text-left cursor-pointer ${
                importMode === 'add' ? 'border-[#14532D] bg-[#14532D]/5 font-bold text-[#14532D]' : 'border-[#E5DFD3]'
              }`}
            >
              <div>+ {tr(language, 'ບວກເພີ່ມຍອດຊື້ເຂົ້າ', 'Add Purchase In')}</div>
              <div className="text-[11px] font-normal text-[#6B756D]">
                {tr(language, 'ເອົາຈຳນວນໃນໄຟລ໌ມາບວກໃສ່ຍອດເກົ່າ + ບັນທຶກປະຫວັດ', 'Adds qty to existing stock & logs In')}
              </div>
            </button>
            <button
              type="button"
              onClick={() => setImportMode('replace')}
              className={`p-2.5 rounded-xl border text-left cursor-pointer ${
                importMode === 'replace' ? 'border-[#B45309] bg-amber-50 font-bold text-[#B45309]' : 'border-[#E5DFD3]'
              }`}
            >
              <div>{tr(language, 'ແທນຍອດຄົງເຫຼືອ', 'Replace Stock Qty')}</div>
              <div className="text-[11px] font-normal text-[#6B756D]">
                {tr(language, 'ຕັ້ງຍອດຄົງເຫຼືອໃໝ່ຕາມໄຟລ໌ CSV', 'Overwrites branch qty from file')}
              </div>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">{tr(language, 'ວັນທີນຳເຂົ້າ/ຊື້', 'Date')}</label>
              <input
                type="date"
                value={importDate}
                onChange={(e) => setImportDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] font-mono-num"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">{tr(language, 'ຜູ້ນຳເຂົ້າ / ຜູ້ຊື້', 'Imported / Paid By')}</label>
              <input
                value={importPaidBy}
                onChange={(e) => setImportPaidBy(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3]"
              />
            </div>
          </div>

          <div>
            <input
              ref={csvFileRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                void handleCsvFileChange(f);
              }}
            />
            <button
              type="button"
              onClick={() => csvFileRef.current?.click()}
              className="w-full py-4 rounded-xl border-2 border-dashed border-[#D6CEC0] bg-[#FAF7F2] hover:border-[#14532D] text-[#3E4740] font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Upload className="w-4 h-4 text-[#14532D]" />
              {importFileName || tr(language, 'ຄລິກເພື່ອເລືອກໄຟລ໌ .csv ຈາກເຄື່ອງ', 'Click to choose a .csv file')}
            </button>
          </div>

          {parsedRows.length > 0 && (
            <div className="space-y-2">
              <div className="font-bold text-[#14532D]">
                {tr(language, `ພົບ ${parsedRows.length} ລາຍການພ້ອມນຳເຂົ້າ:`, `Ready to import ${parsedRows.length} rows:`)}
              </div>
              <div className="max-h-48 overflow-y-auto border border-[#E5DFD3] rounded-xl">
                <table className="w-full text-[11px] text-left">
                  <thead className="bg-[#FAF7F2] border-b border-[#E5DFD3]">
                    <tr>
                      <th className="px-2 py-1.5">#</th>
                      <th className="px-2 py-1.5">SKU</th>
                      <th className="px-2 py-1.5">{tr(language, 'ຊື່', 'Name')}</th>
                      <th className="px-2 py-1.5 text-right">{tr(language, 'ຈຳນວນ', 'Qty')}</th>
                      <th className="px-2 py-1.5">{tr(language, 'ໜ່ວຍ', 'Unit')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0EAE0]">
                    {parsedRows.slice(0, 30).map((r, i) => (
                      <tr key={i}>
                        <td className="px-2 py-1 font-mono-num">{i + 1}</td>
                        <td className="px-2 py-1 font-mono-num">{r.sku || 'Auto'}</td>
                        <td className="px-2 py-1 font-semibold">{r.nameLo}</td>
                        <td className="px-2 py-1 font-mono-num text-right">{r.qty.toLocaleString('en-US')}</td>
                        <td className="px-2 py-1">{r.baseUnit}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={parsedRows.length === 0 || importing}
            onClick={() => void handleConfirmImport()}
            className="w-full py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-bold disabled:opacity-45 cursor-pointer"
          >
            {importing
              ? tr(language, 'ກຳລັງນຳເຂົ້າ...', 'Importing...')
              : tr(language, `ຢືນຢັນນຳເຂົ້າ (${parsedRows.length} ລາຍການ)`, `Confirm Import (${parsedRows.length})`)}
          </button>
        </div>
      </DraggableModal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) void deleteIngredient(deleteTarget.id);
        }}
        danger
        title={tr(language, 'ລົບວັດຖຸດິບ?', 'Delete Ingredient?')}
        message={
          deleteTarget
            ? tr(
                language,
                `ຕ້ອງການລົບ "${deleteTarget.nameLo}" ອອກຈາກລາຍການສະຕ໋ອກຫຼືບໍ່?`,
                `Delete "${deleteTarget.name}" from stock?`
              )
            : ''
        }
      />
    </div>
  );
};
