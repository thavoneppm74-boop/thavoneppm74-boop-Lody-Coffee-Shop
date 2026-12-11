import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDownCircle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Coffee,
  Download,
  Edit3,
  Link2,
  Package,
  Plus,
  Search,
  ShoppingCart,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import {
  Ingredient,
  Product,
  RecipeGuide,
  RecipeIngredientLine,
  RecipeStep,
  RecipeVariant,
  StationType,
} from '../types/cafe';
import { formatMoney, formatReadableQty } from '../utils/cafeMath';
import { STATION_LABELS, tr } from '../constants/i18n';
import { syncEnFromLo } from '../utils/laoAutoFill';
import { downloadCsv } from '../utils/csvHelper';
import {
  compareRecipeLineWithStock,
  guessBaseAndPurchaseUnit,
  RecipeStockMatchResult,
} from '../utils/recipeStockMatch';
import { DraggableModal } from './DraggableModal';
import { FormattedNumberInput } from './FormattedNumberInput';
import { HorizontalScrollStrip } from './HorizontalScrollStrip';

interface Props {
  selectedProductId?: string | null;
}

const UNIT_PRESETS: { unit: string; unitLo: string }[] = [
  { unit: 'shots', unitLo: 'ຊັອດ' },
  { unit: 'ml', unitLo: 'ml' },
  { unit: 'pumps', unitLo: 'ປ້ຳ' },
  { unit: 'scoops', unitLo: 'ບ່ວງຕັກ' },
  { unit: 'g', unitLo: 'g' },
  { unit: 'pcs', unitLo: 'ຊິ້ນ/ໜ່ວຍ' },
  { unit: 'ladles', unitLo: 'ຈອງ' },
  { unit: 'tbsp', unitLo: 'ບ່ວງແກງ' },
];

export const RecipesView: React.FC<Props> = ({ selectedProductId }) => {
  const {
    language,
    userProfile,
    activeBranchId,
    branches,
    categories,
    products,
    recipes,
    ingredients,
    hasPermission,
    saveRecipeGuide,
    autoGenerateMissingRecipes,
    saveIngredient,
    recordStockMovement,
    settings,
  } = useCafe();
  const [autoGenBusy, setAutoGenBusy] = useState(false);
  const [autoNotice, setAutoNotice] = useState<string | null>(null);

  // Quick stock action / link modals for recipe vs inventory
  const [quickAddIngLine, setQuickAddIngLine] = useState<RecipeIngredientLine | null>(null);
  const [qaSku, setQaSku] = useState('');
  const [qaNameLo, setQaNameLo] = useState('');
  const [qaName, setQaName] = useState('');
  const [qaCategory, setQaCategory] = useState('Coffee Bar');
  const [qaBaseUnit, setQaBaseUnit] = useState<Ingredient['baseUnit']>('g');
  const [qaPurchaseUnit, setQaPurchaseUnit] = useState<Ingredient['purchaseUnit']>('kg');
  const [qaConversion, setQaConversion] = useState(1000);
  const [qaInitQty, setQaInitQty] = useState(1000);
  const [qaMinStock, setQaMinStock] = useState(300);
  const [qaTotalCost, setQaTotalCost] = useState(0);
  const [qaSaving, setQaSaving] = useState(false);

  const [restockTarget, setRestockTarget] = useState<RecipeStockMatchResult | null>(null);
  const [rsUsePurchaseUnit, setRsUsePurchaseUnit] = useState(true);
  const [rsQty, setRsQty] = useState(1);
  const [rsTotalCost, setRsTotalCost] = useState(0);
  const [rsNote, setRsNote] = useState('');
  const [rsSaving, setRsSaving] = useState(false);

  const [linkTargetLine, setLinkTargetLine] = useState<RecipeIngredientLine | null>(null);
  const [linkIngId, setLinkIngId] = useState('');
  const [linkSaving, setLinkSaving] = useState(false);

  const [stationFilter, setStationFilter] = useState<'all' | StationType>('all');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [activeProductId, setActiveProductId] = useState<string>(
    selectedProductId || products[0]?.id || ''
  );
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [batchMultiplier, setBatchMultiplier] = useState<number>(1);
  const [checkedIngIds, setCheckedIngIds] = useState<Record<string, boolean>>({});
  const [showOwnerCost, setShowOwnerCost] = useState(false);

  // Easy Editor Modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [edPrepMin, setEdPrepMin] = useState(3);
  const [edVessel, setEdVessel] = useState('');
  const [edVesselLo, setEdVesselLo] = useState('');
  const [edYield, setEdYield] = useState('1 Cup');
  const [edYieldLo, setEdYieldLo] = useState('1 ຈອກ');
  const [edGarnish, setEdGarnish] = useState('');
  const [edGarnishLo, setEdGarnishLo] = useState('');
  const [edAllergens, setEdAllergens] = useState('');
  const [edVariants, setEdVariants] = useState<RecipeVariant[]>([]);
  const [edIngredients, setEdIngredients] = useState<RecipeIngredientLine[]>([]);
  const [edSteps, setEdSteps] = useState<RecipeStep[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (selectedProductId) {
      setActiveProductId(selectedProductId);
    } else if (!activeProductId && products.length > 0) {
      setActiveProductId(products[0].id);
    }
  }, [selectedProductId, products, activeProductId]);

  const sortedCategories = useMemo(
    () => categories.slice().sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0)),
    [categories]
  );

  const stationActiveProducts = useMemo(
    () =>
      products.filter((p) => p.isActive && (stationFilter === 'all' || p.station === stationFilter)),
    [products, stationFilter]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stationActiveProducts.filter((p) => {
      if (catFilter !== 'all' && p.categoryId !== catFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.nameLo.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
      );
    });
  }, [stationActiveProducts, catFilter, search]);

  const activeProduct: Product | undefined =
    filteredProducts.find((p) => p.id === activeProductId) ||
    filteredProducts[0] ||
    products.find((p) => p.id === activeProductId);
  const activeGuide: RecipeGuide | undefined = activeProduct
    ? recipes.find((r) => r.productId === activeProduct.id)
    : undefined;

  useEffect(() => {
    setBatchMultiplier(1);
    setCheckedIngIds({});
    setSelectedVariantId(activeGuide?.variants?.[0]?.id || '');
  }, [activeProduct?.id, activeGuide?.id]);

  const activeVariant =
    activeGuide?.variants?.find((v) => v.id === selectedVariantId) || activeGuide?.variants?.[0];
  const combinedScale = (activeVariant?.scaleFactor || 1) * batchMultiplier;
  const canEdit = hasPermission('recipes', 'edit');
  const canEditInventory = userProfile?.role === 'owner' || hasPermission('inventory', 'edit');
  const canAutoGen = canEdit || hasPermission('menu', 'edit');
  const canViewCost = hasPermission('finance', 'view') || hasPermission('settings', 'edit');
  const baseCurrency = settings?.baseCurrency || 'LAK';

  const activeBranch = branches.find((b) => b.id === activeBranchId);
  const activeBranchLabel = activeBranch
    ? language === 'lo'
      ? activeBranch.nameLo
      : activeBranch.name
    : '';

  const stockComparisons = useMemo<RecipeStockMatchResult[]>(() => {
    if (!activeGuide?.ingredients?.length) return [];
    return activeGuide.ingredients.map((line) =>
      compareRecipeLineWithStock(line, combinedScale, ingredients, activeBranchId)
    );
  }, [activeGuide, combinedScale, ingredients, activeBranchId]);

  const stockSummary = useMemo(() => {
    let ready = 0;
    let lowOrOut = 0;
    let notInInventory = 0;
    let minServings: number | null = null;
    for (const c of stockComparisons) {
      if (c.status === 'in_stock') {
        ready++;
        if (c.estimatedServings !== null) {
          minServings = minServings === null ? c.estimatedServings : Math.min(minServings, c.estimatedServings);
        }
      } else if (c.status === 'not_in_inventory') {
        notInInventory++;
      } else {
        lowOrOut++;
        if (c.estimatedServings !== null) {
          minServings = minServings === null ? c.estimatedServings : Math.min(minServings, c.estimatedServings);
        }
      }
    }
    return {
      total: stockComparisons.length,
      ready,
      lowOrOut,
      notInInventory,
      needPurchaseCount: lowOrOut + notInInventory,
      minServings,
    };
  }, [stockComparisons]);

  const openQuickAddIngredient = (line: RecipeIngredientLine) => {
    const unitGuess = guessBaseAndPurchaseUnit(line.unitLabel, line.unitLabelLo);
    const defaultCat =
      activeProduct?.station === 'bar'
        ? 'Coffee Bar'
        : activeProduct?.station === 'dessert'
          ? 'Bakery'
          : 'Kitchen';
    setQuickAddIngLine(line);
    setQaSku(`ING-${String(ingredients.length + 1).padStart(2, '0')}`);
    setQaNameLo(line.nameLo || line.name);
    setQaName(line.name || line.nameLo);
    setQaCategory(defaultCat);
    setQaBaseUnit(unitGuess.baseUnit);
    setQaPurchaseUnit(unitGuess.purchaseUnit);
    setQaConversion(unitGuess.conversionFactor);
    setQaInitQty(unitGuess.baseUnit === 'piece' ? 20 : unitGuess.conversionFactor);
    setQaMinStock(unitGuess.baseUnit === 'piece' ? 5 : Math.round(unitGuess.conversionFactor * 0.3));
    setQaTotalCost(Math.max(0, Math.round((line.lineCost || 0) * 10)));
  };

  const handleSaveQuickAddIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickAddIngLine || !activeGuide || !activeProduct || qaSaving) return;
    setQaSaving(true);
    try {
      const newIngId = `ing_${Date.now().toString(36)}`;
      const safeInitQty = Math.max(0, Number(qaInitQty) || 0);
      const safeMin = Math.max(0, Number(qaMinStock) || 0);
      const wacPerBase =
        safeInitQty > 0 && qaTotalCost > 0
          ? Math.round((qaTotalCost / safeInitQty) * 100) / 100
          : 0;
      await saveIngredient({
        id: newIngId,
        sku: qaSku.trim() || `ING-${ingredients.length + 1}`,
        name: qaName.trim() || qaNameLo.trim(),
        nameLo: qaNameLo.trim() || qaName.trim(),
        category: qaCategory.trim() || 'General',
        baseUnit: qaBaseUnit,
        purchaseUnit: qaPurchaseUnit,
        conversionFactor: Math.max(0.01, Number(qaConversion) || 1),
        minStock: safeMin,
        wacCostPerBaseUnit: wacPerBase,
        branchStocks: { [activeBranchId]: safeInitQty },
        kitchenStatus: safeInitQty <= 0 ? 'out' : safeInitQty <= safeMin ? 'low' : 'ok',
      });

      if (canEdit) {
        await saveRecipeGuide({
          ...activeGuide,
          ingredients: activeGuide.ingredients.map((l) =>
            l.id === quickAddIngLine.id ? { ...l, ingredientId: newIngId } : l
          ),
        });
      }

      setQuickAddIngLine(null);
      setAutoNotice(
        tr(
          language,
          `ເພີ່ມ "${qaNameLo.trim()}" ເຂົ້າສາງວັດຖຸດິບ & ເຊື່ອມກັບສູດແລ້ວ!`,
          `Added "${qaName.trim()}" to inventory & linked to recipe!`
        )
      );
      window.setTimeout(() => setAutoNotice(null), 3500);
    } finally {
      setQaSaving(false);
    }
  };

  const openQuickRestock = (cmp: RecipeStockMatchResult) => {
    if (!cmp.matchedIngredient) return;
    setRestockTarget(cmp);
    setRsUsePurchaseUnit(true);
    setRsQty(1);
    setRsTotalCost(0);
    setRsNote(
      tr(
        language,
        `ຊື້ເພີ່ມຈາກໜ້າສູດ (${activeProduct?.nameLo || ''})`,
        `Restocked from Recipe (${activeProduct?.name || ''})`
      )
    );
  };

  const handleConfirmRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockTarget?.matchedIngredient || rsSaving || rsQty <= 0) return;
    setRsSaving(true);
    try {
      const ing = restockTarget.matchedIngredient;
      const factor = rsUsePurchaseUnit ? ing.conversionFactor || 1 : 1;
      const baseDelta = Math.round(rsQty * factor * 100) / 100;
      await recordStockMovement({
        ingredientId: ing.id,
        branchId: activeBranchId,
        type: 'in',
        source: 'manual',
        qtyDelta: baseDelta,
        totalCost: rsTotalCost > 0 ? rsTotalCost : undefined,
        txDate: new Date().toISOString().slice(0, 10),
        paidByName: userProfile?.displayName || undefined,
        note: rsNote.trim() || undefined,
      });
      setRestockTarget(null);
      setAutoNotice(
        tr(
          language,
          `ຮັບເຂົ້າສະຕ໋ອກ "${ing.nameLo}" +${baseDelta.toLocaleString('en-US')} ${ing.baseUnit} ສຳເລັດ!`,
          `Restocked "${ing.name}" +${baseDelta} ${ing.baseUnit}!`
        )
      );
      window.setTimeout(() => setAutoNotice(null), 3500);
    } finally {
      setRsSaving(false);
    }
  };

  const handleConfirmLinkIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkTargetLine || !activeGuide || !linkIngId || linkSaving) return;
    setLinkSaving(true);
    try {
      await saveRecipeGuide({
        ...activeGuide,
        ingredients: activeGuide.ingredients.map((l) =>
          l.id === linkTargetLine.id ? { ...l, ingredientId: linkIngId } : l
        ),
      });
      setLinkTargetLine(null);
      setAutoNotice(tr(language, 'ເຊື່ອມສ່ວນປະສົມກັບສະຕ໋ອກສຳເລັດ!', 'Linked ingredient to stock!'));
      window.setTimeout(() => setAutoNotice(null), 3000);
    } finally {
      setLinkSaving(false);
    }
  };

  const missingRecipeCount = useMemo(() => {
    const existing = new Set(recipes.map((r) => r.productId));
    return products.filter((p) => !existing.has(p.id)).length;
  }, [products, recipes]);

  const handleAutoGen = async (ids?: string[]) => {
    if (autoGenBusy) return;
    setAutoGenBusy(true);
    try {
      const count = await autoGenerateMissingRecipes(ids);
      if (count > 0) {
        setAutoNotice(
          tr(
            language,
            `ສ້າງຄູ່ມືສູດອັດຕະໂນມັດສຳເລັດ ${count} ເມນູ! ທ່ານສາມາດກົດແກ້ໄຂປັບປະລິມານໄດ້ທຸກເມື່ອ.`,
            `Auto-generated ${count} recipe guide(s)! You can fine-tune portions anytime.`
          )
        );
        window.setTimeout(() => setAutoNotice(null), 3500);
      }
    } finally {
      setAutoGenBusy(false);
    }
  };

  const handleExportRecipesCsv = () => {
    const catById = new Map(categories.map((c) => [c.id, c]));
    const guideByProduct = new Map(recipes.map((r) => [r.productId, r]));
    const headers = [
      '#',
      'SKU',
      tr(language, 'ຊື່ເມນູ (LA)', 'Name (LA)'),
      tr(language, 'ຊື່ເມນູ (EN)', 'Name (EN)'),
      tr(language, 'ໝວດໝູ່', 'Category'),
      tr(language, 'ສະຖານີ', 'Station'),
      tr(language, 'ສະຖານະສູດ', 'Guide Status'),
      tr(language, 'ເວລາກຽມ (ນາທີ)', 'Prep (min)'),
      tr(language, 'ພາຊະນະ', 'Vessel'),
      tr(language, 'ຈຳນວນ/ຊຸດ', 'Yield'),
      tr(language, 'ຂະໜາດ/ຕົວເລືອກ', 'Variants'),
      tr(language, 'ສ່ວນປະສົມ', 'Ingredients'),
      tr(language, 'ຂັ້ນຕອນ', 'Steps'),
      tr(language, 'ໝາຍເຫດຕົກແຕ່ງ', 'Garnish'),
      tr(language, 'ສານກໍ່ພູມແພ້', 'Allergens'),
    ];
    if (canViewCost) {
      headers.push(
        `${tr(language, 'ລາຄາຂາຍ', 'Price')} (${baseCurrency})`,
        `${tr(language, 'ຕົ້ນທຶນສູດ', 'Recipe Cost')} (${baseCurrency})`,
        tr(language, 'ກຳໄລຂັ້ນຕົ້ນ (%)', 'Margin (%)')
      );
    }

    const rows = filteredProducts.map((p, idx) => {
      const cat = catById.get(p.categoryId);
      const g = guideByProduct.get(p.id);
      const variantsText = (g?.variants || [])
        .map((v) => `${language === 'lo' ? v.labelLo : v.label} (×${v.scaleFactor})`)
        .join(' | ');
      const ingsText = (g?.ingredients || [])
        .map(
          (i) =>
            `${language === 'lo' ? i.nameLo : i.name}: ${formatReadableQty(i.qty)} ${
              language === 'lo' ? i.unitLabelLo : i.unitLabel
            }`
        )
        .join(' | ');
      const stepsText = (g?.steps || [])
        .map(
          (s) =>
            `${s.stepNo}. ${language === 'lo' ? s.titleLo : s.title}: ${
              language === 'lo' ? s.instructionLo : s.instruction
            }`
        )
        .join(' | ');

      const row: unknown[] = [
        idx + 1,
        p.sku,
        p.nameLo,
        p.name,
        cat ? (language === 'lo' ? cat.nameLo : cat.name) : '',
        STATION_LABELS[p.station][language],
        g ? tr(language, 'ມີຄູ່ມືສູດ', 'Ready') : tr(language, 'ຍັງບໍ່ມີສູດ', 'Missing'),
        g?.prepMinutes ?? p.prepMinutes ?? '',
        g ? (language === 'lo' ? g.servingVesselLo : g.servingVessel) : '',
        g ? (language === 'lo' ? g.yieldLabelLo : g.yieldLabel) : '',
        variantsText,
        ingsText,
        stepsText,
        g ? (language === 'lo' ? g.garnishNoteLo || g.garnishNote || '' : g.garnishNote || '') : '',
        (g?.allergens || []).join(', '),
      ];

      if (canViewCost) {
        const cost = g?.totalCost ?? p.cost ?? 0;
        const margin = p.price > 0 ? Math.round(((p.price - cost) / p.price) * 100) : 0;
        row.push(p.price, cost, `${margin}%`);
      }
      return row;
    });

    downloadCsv(`recipes_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  const openEditor = () => {
    if (!activeProduct) return;
    setEdPrepMin(activeGuide?.prepMinutes || activeProduct.prepMinutes || 3);
    setEdVessel(activeGuide?.servingVessel || '16oz Clear Cup');
    setEdVesselLo(activeGuide?.servingVesselLo || 'ຈອກໃສ 16oz');
    setEdYield(activeGuide?.yieldLabel || '1 Portion');
    setEdYieldLo(activeGuide?.yieldLabelLo || '1 ຊຸດ');
    setEdGarnish(activeGuide?.garnishNote || '');
    setEdGarnishLo(activeGuide?.garnishNoteLo || '');
    setEdAllergens((activeGuide?.allergens || []).join(', '));
    setEdVariants(
      activeGuide?.variants?.length
        ? activeGuide.variants
        : [{ id: 'v_std', label: 'Standard', labelLo: 'ມາດຕະຖານ', tempTag: 'standard', scaleFactor: 1 }]
    );
    setEdIngredients(
      activeGuide?.ingredients?.length
        ? activeGuide.ingredients
        : [
            {
              id: `ing_${Date.now()}`,
              name: '',
              nameLo: '',
              qty: 1,
              unitLabel: 'shots',
              unitLabelLo: 'ຊັອດ',
              lineCost: 0,
            },
          ]
    );
    setEdSteps(
      activeGuide?.steps?.length
        ? activeGuide.steps
        : [
            {
              stepNo: 1,
              title: 'Step 1',
              titleLo: 'ຂັ້ນຕອນທີ 1',
              instruction: '',
              instructionLo: '',
              durationSec: 30,
            },
          ]
    );
    setEditorOpen(true);
  };

  const handleSaveEditor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProduct) return;
    setSaving(true);
    try {
      const cleanIngs = edIngredients
        .filter((i) => i.nameLo.trim() || i.name.trim())
        .map((i) => ({
          ...i,
          ingredientId: i.ingredientId || undefined,
          name: i.name.trim() || i.nameLo.trim(),
          nameLo: i.nameLo.trim() || i.name.trim(),
          qty: Math.max(0.1, Number(i.qty || 1)),
          lineCost: Math.max(0, Number(i.lineCost || 0)),
        }));
      const cleanSteps = edSteps
        .filter((s) => s.instructionLo.trim() || s.instruction.trim() || s.titleLo.trim())
        .map((s, idx) => ({
          ...s,
          stepNo: idx + 1,
          title: s.title.trim() || s.titleLo.trim() || `Step ${idx + 1}`,
          titleLo: s.titleLo.trim() || s.title.trim() || `ຂັ້ນຕອນທີ ${idx + 1}`,
          instruction: s.instruction.trim() || s.instructionLo.trim(),
          instructionLo: s.instructionLo.trim() || s.instruction.trim(),
        }));
      const computedCost = cleanIngs.reduce((sum, i) => sum + (i.lineCost || 0), 0);

      await saveRecipeGuide({
        id: activeGuide?.id || `rec_${activeProduct.id}`,
        productId: activeProduct.id,
        prepMinutes: edPrepMin,
        servingVessel: edVessel,
        servingVesselLo: edVesselLo,
        yieldLabel: edYield,
        yieldLabelLo: edYieldLo,
        variants: edVariants,
        ingredients: cleanIngs,
        steps: cleanSteps,
        garnishNote: edGarnish || undefined,
        garnishNoteLo: edGarnishLo || undefined,
        allergens: edAllergens
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
        totalCost: computedCost > 0 ? computedCost : activeGuide?.totalCost || activeProduct.cost || 0,
      });
      setEditorOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const unitCostEstimate = activeGuide?.totalCost ?? activeProduct?.cost ?? 0;
  const grossMarginPct =
    activeProduct && activeProduct.price > 0
      ? Math.round(((activeProduct.price - unitCostEstimate) / activeProduct.price) * 100)
      : 0;

  return (
    <div className="space-y-5">
      {autoNotice && (
        <div className="bg-[#14532D] text-white px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{autoNotice}</span>
        </div>
      )}

      {/* Friendly Header Banner */}
      <div className="bg-white border border-[#E5DFD3] rounded-2xl p-3.5 sm:p-4 flex items-center justify-between gap-3 flex-nowrap overflow-x-auto no-scrollbar">
        <div className="min-w-0 shrink-0">
          <h1 className="text-base sm:text-xl font-bold text-[#1A241E] whitespace-nowrap">
            {tr(language, 'ຄູ່ມືສູດອາຫານ & ເຄື່ອງດື່ມແບບເຂົ້າໃຈງ່າຍ', 'Visual Step-by-Step Staff Recipe Guide')}
          </h1>
          <p className="text-xs text-[#5C665E] mt-0.5 whitespace-nowrap">
            {tr(
              language,
              'ສ້າງສູດຕາມຕົວຈິງ (ຊັອດ/ປ້ຳ/ml) ພ້ອມກວດສອບວັດຖຸດິບໃນສາງ & ລາຍການຕ້ອງຊື້ເພີ່ມ.',
              'Real culinary recipe units + live comparison against purchased inventory & shopping needs.'
            )}
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-nowrap shrink-0">
          <button
            type="button"
            onClick={handleExportRecipesCsv}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[#E5DFD3] bg-white text-xs font-bold text-[#3E4740] hover:bg-[#FAF7F2] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {tr(language, 'ສົ່ງອອກ CSV', 'Export CSV')}
          </button>
          {canAutoGen && missingRecipeCount > 0 && (
            <button
              type="button"
              disabled={autoGenBusy}
              onClick={() => void handleAutoGen()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold border border-amber-300 bg-amber-50 text-[#92400E] hover:bg-amber-100 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {autoGenBusy
                ? tr(language, 'ກຳລັງສ້າງສູດ...', 'Generating...')
                : tr(
                    language,
                    `ສ້າງສູດໂອໂຕ (${missingRecipeCount})`,
                    `Auto-Generate (${missingRecipeCount})`
                  )}
            </button>
          )}
          {(['all', 'bar', 'kitchen', 'dessert'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStationFilter(st)}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                stationFilter === st
                  ? 'bg-[#14532D] text-white border-[#14532D]'
                  : 'bg-[#FAF7F2] text-[#4B554E] border-[#E5DFD3]'
              }`}
            >
              {st === 'all' ? tr(language, 'ທັງໝົດ', 'All') : STATION_LABELS[st][language]}
            </button>
          ))}
        </div>
      </div>

      {/* Horizontal Mouse-Wheel Category Filter Bar */}
      <div className="bg-white border border-[#E5DFD3] rounded-2xl px-3.5 py-2.5">
        <HorizontalScrollStrip className="flex items-center gap-2 py-0.5 w-full">
          <button
            type="button"
            onClick={() => setCatFilter('all')}
            className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold border whitespace-nowrap transition cursor-pointer ${
              catFilter === 'all'
                ? 'bg-[#14532D] text-white border-[#14532D]'
                : 'bg-[#FAF7F2] text-[#4B554E] border-[#E5DFD3] hover:bg-[#EFE9DD]'
            }`}
          >
            {tr(
              language,
              `ທັງໝົດ (${stationActiveProducts.length})`,
              `All (${stationActiveProducts.length})`
            )}
          </button>
          {sortedCategories.map((c) => {
            const cnt = stationActiveProducts.filter((p) => p.categoryId === c.id).length;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setCatFilter(c.id)}
                className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold border whitespace-nowrap transition cursor-pointer ${
                  catFilter === c.id
                    ? 'bg-[#14532D] text-white border-[#14532D]'
                    : 'bg-[#FAF7F2] text-[#4B554E] border-[#E5DFD3] hover:bg-[#EFE9DD]'
                }`}
              >
                {language === 'lo' ? c.nameLo : c.name} ({cnt})
              </button>
            );
          })}
        </HorizontalScrollStrip>
      </div>

      {/* Main Split: Left Menu Selector, Right Visual Prep Card */}
      <div className="recipes-split-grid grid grid-cols-12 gap-4 items-start">
        {/* Left: Menu List */}
        <div className="recipes-list-col col-span-4 bg-white border border-[#E5DFD3] rounded-2xl p-3 space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-[#6B756D] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tr(language, 'ຊອກຊື່ເມນູ...', 'Search dish or drink...')}
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] text-xs"
            />
          </div>

          <div className="space-y-2 max-h-[68vh] overflow-y-auto pr-1">
            {filteredProducts.map((p) => {
              const hasGuide = recipes.some((r) => r.productId === p.id);
              const selected = activeProduct?.id === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setActiveProductId(p.id)}
                  className={`w-full p-2.5 rounded-xl border flex items-center gap-3 text-left transition cursor-pointer ${
                    selected
                      ? 'border-[#14532D] bg-[#14532D]/5'
                      : 'border-[#E5DFD3] hover:bg-[#FAF7F2]'
                  }`}
                >
                  <div className="w-12 h-12 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] overflow-hidden shrink-0">
                    {p.imageUrl ? (
                      <img src={p.imageUrl} alt={p.name} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[#8C8476]">
                        <Coffee className="w-4 h-4" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-xs text-[#1A241E] truncate">
                      {language === 'lo' ? p.nameLo : p.name}
                    </div>
                    <div className="text-[11px] text-[#6B756D] mt-0.5 flex items-center gap-2">
                      <span>{STATION_LABELS[p.station][language]}</span>
                      <span>·</span>
                      <span className={hasGuide ? 'text-[#14532D] font-semibold' : 'text-amber-700'}>
                        {hasGuide
                          ? tr(language, '✓ ມີຄູ່ມືສູດ', '✓ Guide ready')
                          : tr(language, '+ ຍັງບໍ່ມີສູດ', '+ Add guide')}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Visual Prep Card */}
        <div className="recipes-detail-col col-span-8 space-y-4">
          {!activeProduct ? (
            <div className="bg-white border border-[#E5DFD3] rounded-2xl p-12 text-center text-sm text-[#6B756D]">
              {tr(language, 'ເລືອກເມນູທາງຊ້າຍເພື່ອເບິ່ງຂັ້ນຕອນການເຮັດ', 'Select a menu item to view prep instructions')}
            </div>
          ) : (
            <div className="bg-white border border-[#E5DFD3] rounded-2xl overflow-hidden">
              {/* Dish Hero Header */}
              <div className="p-4 sm:p-5 bg-[#FAF7F2] border-b border-[#E5DFD3] flex flex-row gap-4 items-center justify-between">
                <div className="flex items-center gap-4">
                  <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl border border-[#E5DFD3] bg-white overflow-hidden shrink-0">
                    {activeProduct.imageUrl ? (
                      <img
                        src={activeProduct.imageUrl}
                        alt={activeProduct.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[#8C8476]">
                        <Coffee className="w-8 h-8" />
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="text-[11px] font-mono-num font-bold uppercase tracking-wider text-[#B45309]">
                      {activeProduct.sku} · {STATION_LABELS[activeProduct.station][language]}
                    </div>
                    <h2 className="text-xl sm:text-2xl font-bold text-[#1A241E] mt-0.5">
                      {language === 'lo' ? activeProduct.nameLo : activeProduct.name}
                    </h2>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-[#4B554E] mt-2">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <Clock className="w-3.5 h-3.5 text-[#14532D]" />
                        {activeGuide?.prepMinutes || activeProduct.prepMinutes || 3}{' '}
                        {tr(language, 'ນາທີ', 'min')}
                      </span>
                      {activeGuide?.servingVesselLo && (
                        <span>
                          · {language === 'lo' ? activeGuide.servingVesselLo : activeGuide.servingVessel}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {canEdit && (
                  <button
                    type="button"
                    onClick={openEditor}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#114224] shrink-0 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    {activeGuide
                      ? tr(language, 'ແກ້ໄຂສູດນີ້', 'Edit Guide')
                      : tr(language, 'ສ້າງຄູ່ມືສູດ', 'Create Guide')}
                  </button>
                )}
              </div>

              {!activeGuide ? (
                <div className="p-10 text-center space-y-3">
                  <BookOpen className="w-10 h-10 mx-auto text-[#B8AF9E]" />
                  <h3 className="font-bold text-base text-[#1A241E]">
                    {tr(language, 'ຍັງບໍ່ທັນໄດ້ເພີ່ມຂັ້ນຕອນການເຮັດສຳລັບເມນູນີ້', 'No step-by-step guide added yet')}
                  </h3>
                  <p className="text-xs text-[#6B756D] max-w-md mx-auto">
                    {tr(
                      language,
                      'ກົດປຸ່ມ "ສ້າງຄູ່ມືສູດ" ເພື່ອໃສ່ສ່ວນປະສົມແບບເຂົ້າໃຈງ່າຍ ແລະ ຂັ້ນຕອນ 1-2-3 ໃຫ້ພະນັກງານເຮັດຕາມ.',
                      'Click Create Guide to add clear portions and 1-2-3 steps for your baristas and cooks.'
                    )}
                  </p>
                  {(canEdit || canAutoGen) && (
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      {canAutoGen && (
                        <button
                          type="button"
                          disabled={autoGenBusy}
                          onClick={() => void handleAutoGen([activeProduct.id])}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#B45309] text-white text-xs font-bold hover:bg-[#92400E] disabled:opacity-50 cursor-pointer"
                        >
                          <Sparkles className="w-4 h-4" />
                          {autoGenBusy
                            ? tr(language, 'ກຳລັງສ້າງ...', 'Generating...')
                            : tr(language, 'ສ້າງສູດໂອໂຕທັນທີ', 'Auto-Generate Guide')}
                        </button>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          onClick={openEditor}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#114224] cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          {tr(language, 'ຂຽນສູດເອງ', 'Create Manually')}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-5 sm:p-6 space-y-6">
                  {/* Size/Temp Switcher + Batch Scale */}
                  <div className="flex items-center justify-between gap-2.5 pb-3.5 border-b border-[#F0EAE0] flex-nowrap overflow-x-auto no-scrollbar">
                    <div className="flex items-center gap-1.5 flex-nowrap shrink-0">
                      {(activeGuide.variants || []).map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => setSelectedVariantId(v.id)}
                          className={`px-2.5 py-1.5 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                            activeVariant?.id === v.id
                              ? 'bg-[#14532D] text-white border-[#14532D]'
                              : 'bg-[#FAF7F2] text-[#4B554E] border-[#E5DFD3]'
                          }`}
                        >
                          {language === 'lo' ? v.labelLo : v.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1 bg-[#FAF7F2] p-1 rounded-xl border border-[#E5DFD3] shrink-0">
                      <span className="text-[11px] font-semibold text-[#5C665E] px-1.5 whitespace-nowrap">
                        {tr(language, 'ຈຳນວນທີ່ເຮັດ:', 'Batch:')}
                      </span>
                      {[1, 2, 5].map((mult) => (
                        <button
                          key={mult}
                          type="button"
                          onClick={() => setBatchMultiplier(mult)}
                          className={`font-mono-num px-2 py-1 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer ${
                            batchMultiplier === mult
                              ? 'bg-[#B45309] text-white'
                              : 'text-[#4B554E] hover:bg-white'
                          }`}
                        >
                          ×{mult}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Ingredients Checklist */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-[#1A241E]">
                        {tr(language, '1. ກຽມສ່ວນປະສົມ (ກົດຕິກເມື່ອຕັກແລ້ວ)', '1. Ingredients Checklist (Tap to check off)')}
                      </h3>
                      <span className="font-mono-num text-xs text-[#6B756D]">
                        {tr(language, `ອັດຕາສ່ວນ ×${formatReadableQty(combinedScale)}`, `Scale ×${formatReadableQty(combinedScale)}`)}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      {activeGuide.ingredients.map((ing) => {
                        const checked = Boolean(checkedIngIds[ing.id]);
                        const scaledQty = ing.qty * combinedScale;
                        return (
                          <button
                            key={ing.id}
                            type="button"
                            onClick={() =>
                              setCheckedIngIds((prev) => ({ ...prev, [ing.id]: !prev[ing.id] }))
                            }
                            className={`p-3 rounded-xl border flex items-center justify-between gap-3 text-left transition cursor-pointer ${
                              checked
                                ? 'bg-emerald-50/70 border-emerald-300 text-[#14532D]'
                                : 'bg-[#FAF7F2] border-[#E5DFD3] hover:border-[#14532D]/40'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <CheckCircle2
                                className={`w-4 h-4 shrink-0 ${
                                  checked ? 'text-[#14532D]' : 'text-[#B8AF9E]'
                                }`}
                              />
                              <span
                                className={`text-xs font-semibold truncate ${
                                  checked ? 'line-through opacity-75' : 'text-[#1A241E]'
                                }`}
                              >
                                {language === 'lo' ? ing.nameLo : ing.name}
                              </span>
                            </div>
                            <span className="font-mono-num text-sm font-bold text-[#14532D] shrink-0">
                              {formatReadableQty(scaledQty)}{' '}
                              <span className="text-xs font-semibold">
                                {language === 'lo' ? ing.unitLabelLo : ing.unitLabel}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Numbered Prep Steps */}
                  <div className="space-y-3">
                    <h3 className="text-sm font-bold text-[#1A241E]">
                      {tr(language, '2. ຂັ້ນຕອນການເຮັດເປັນລຳດັບ', '2. Step-by-Step Preparation')}
                    </h3>
                    <div className="space-y-3">
                      {activeGuide.steps.map((step) => (
                        <div
                          key={step.stepNo}
                          className="p-4 rounded-2xl border border-[#E5DFD3] bg-white flex gap-3.5"
                        >
                          <div className="w-8 h-8 rounded-xl bg-[#14532D] text-white font-mono-num text-sm font-bold flex items-center justify-center shrink-0">
                            {step.stepNo}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <h4 className="font-bold text-sm text-[#1A241E]">
                                {language === 'lo' ? step.titleLo : step.title}
                              </h4>
                              {step.durationSec ? (
                                <span className="font-mono-num text-xs font-semibold text-[#B45309]">
                                  ~{step.durationSec}s
                                </span>
                              ) : null}
                            </div>
                            <p className="text-xs sm:text-sm text-[#3E4740] mt-1 leading-relaxed">
                              {language === 'lo' ? step.instructionLo : step.instruction}
                            </p>
                            {(step.tipLo || step.tip) && (
                              <div className="mt-2 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-1.5">
                                <Sparkles className="w-3.5 h-3.5 text-[#B45309] shrink-0 mt-0.5" />
                                <span>{language === 'lo' ? step.tipLo || step.tip : step.tip || step.tipLo}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Recipe vs Inventory Comparison & Shopping Needs */}
                  <div className="border-t border-[#E5DFD3] pt-4 space-y-3">
                    <div className="flex items-center justify-between gap-3 flex-nowrap">
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-[#1A241E] flex items-center gap-1.5">
                          <Package className="w-4 h-4 text-[#14532D] shrink-0" />
                          <span>
                            {tr(
                              language,
                              `3. ທຽບໃສ່ວັດຖຸດິບທີ່ຊື້ເຂົ້າ (${activeBranchLabel}) & ລາຍການຕ້ອງຊື້ເພີ່ມ`,
                              `3. Recipe vs. Stock Check (${activeBranchLabel}) & Shopping List`
                            )}
                          </span>
                        </h3>
                        <p className="text-[11px] text-[#6B756D] mt-0.5">
                          {tr(
                            language,
                            'ສູດອາຫານສ້າງຕາມສ່ວນປະສົມຕົວຈິງ — ຕາຕະລາງນີ້ທຽບກັບສະຕ໋ອກທີ່ຊື້ເຂົ້າແລ້ວ ເພື່ອບອກວ່າຂາດຫຍັງຕ້ອງຊື້ເພີ່ມ.',
                            'Recipes follow real dish portions — compared here against purchased inventory to show what is ready vs. what to buy.'
                          )}
                        </p>
                      </div>
                      {stockSummary.minServings !== null && (
                        <div
                          className={`px-2.5 py-1 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 ${
                            stockSummary.needPurchaseCount === 0
                              ? 'bg-emerald-50 border-emerald-300 text-[#14532D]'
                              : 'bg-amber-50 border-amber-300 text-[#92400E]'
                          }`}
                        >
                          {tr(
                            language,
                            `ເຮັດໄດ້ ~${stockSummary.minServings} ຊຸດຈາກສະຕ໋ອກທີ່ເຊື່ອມ`,
                            `~${stockSummary.minServings} servings from linked stock`
                          )}
                        </div>
                      )}
                    </div>

                    {/* 3-Box Summary Strip (always 1 row) */}
                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2">
                        <div className="text-[11px] font-semibold text-[#14532D] truncate">
                          {tr(language, 'ມີໃນສະຕ໋ອກພ້ອມໃຊ້', 'Ready in Stock')}
                        </div>
                        <div className="font-mono-num text-base font-bold text-[#14532D] mt-0.5">
                          {stockSummary.ready} / {stockSummary.total}
                        </div>
                      </div>
                      <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2">
                        <div className="text-[11px] font-semibold text-[#92400E] truncate">
                          {tr(language, 'ໃກ້ໝົດ / ໝົດສະຕ໋ອກ', 'Low / Out of Stock')}
                        </div>
                        <div className="font-mono-num text-base font-bold text-[#B45309] mt-0.5">
                          {stockSummary.lowOrOut}
                        </div>
                      </div>
                      <div className="rounded-xl border border-red-200 bg-red-50/60 px-3 py-2">
                        <div className="text-[11px] font-semibold text-red-800 truncate">
                          {tr(language, 'ຍັງບໍ່ມີໃນສາງ (ຕ້ອງຊື້ເພີ່ມ)', 'Missing — Need to Buy')}
                        </div>
                        <div className="font-mono-num text-base font-bold text-red-700 mt-0.5">
                          {stockSummary.notInInventory}
                        </div>
                      </div>
                    </div>

                    {/* Detailed Comparison Table */}
                    <div className="overflow-x-auto border border-[#E5DFD3] rounded-xl">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-[#FAF7F2] text-[#5C665E] border-b border-[#E5DFD3]">
                          <tr>
                            <th className="px-3 py-2">{tr(language, 'ສ່ວນປະສົມໃນສູດ', 'Recipe Ingredient')}</th>
                            <th className="px-3 py-2 whitespace-nowrap">{tr(language, 'ໃຊ້ຕໍ່ຊຸດ', 'Recipe Need')}</th>
                            <th className="px-3 py-2">{tr(language, 'ສະຕ໋ອກທີ່ຊື້ເຂົ້າ', 'Inventory Match')}</th>
                            <th className="px-3 py-2 text-right whitespace-nowrap">{tr(language, 'ຄົງເຫຼືອ', 'On Hand')}</th>
                            <th className="px-3 py-2 text-center whitespace-nowrap">{tr(language, 'ສະຖານະ', 'Status')}</th>
                            <th className="px-3 py-2 text-right whitespace-nowrap">{tr(language, 'ຕ້ອງຊື້ເພີ່ມ / ຈັດການ', 'Action')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F0EAE0] bg-white">
                          {stockComparisons.map((cmp) => {
                            const ing = cmp.matchedIngredient;
                            return (
                              <tr
                                key={cmp.line.id}
                                className={
                                  cmp.status === 'not_in_inventory' || cmp.status === 'out_of_stock'
                                    ? 'bg-red-50/35'
                                    : cmp.status === 'low_stock'
                                      ? 'bg-amber-50/35'
                                      : ''
                                }
                              >
                                <td className="px-3 py-2 font-semibold text-[#1A241E]">
                                  {language === 'lo' ? cmp.line.nameLo : cmp.line.name}
                                </td>
                                <td className="px-3 py-2 font-mono-num whitespace-nowrap text-[#3E4740]">
                                  {formatReadableQty(cmp.scaledQty)}{' '}
                                  {language === 'lo' ? cmp.line.unitLabelLo : cmp.line.unitLabel}
                                  {cmp.neededQtyBase !== null && ing && (
                                    <span className="text-[10px] text-[#6B756D] ml-1">
                                      (~{formatReadableQty(cmp.neededQtyBase)} {ing.baseUnit})
                                    </span>
                                  )}
                                </td>
                                <td className="px-3 py-2">
                                  {ing ? (
                                    <div className="min-w-0">
                                      <div className="font-semibold text-[#14532D] truncate">
                                        {language === 'lo' ? ing.nameLo : ing.name}
                                      </div>
                                      <div className="text-[10px] font-mono-num text-[#6B756D]">
                                        {ing.sku}
                                        {cmp.estimatedServings !== null &&
                                          ` · ~${cmp.estimatedServings} ${tr(language, 'ຊຸດ', 'srv')}`}
                                      </div>
                                    </div>
                                  ) : (
                                    <span className="text-red-700 font-medium">
                                      {tr(language, 'ຍັງບໍ່ມີໃນລາຍການສະຕ໋ອກ', 'Not in Inventory')}
                                    </span>
                                  )}
                                </td>
                                <td className="px-3 py-2 text-right font-mono-num font-bold whitespace-nowrap">
                                  {ing ? (
                                    <span
                                      className={
                                        cmp.status === 'out_of_stock'
                                          ? 'text-red-700'
                                          : cmp.status === 'low_stock'
                                            ? 'text-[#B45309]'
                                            : 'text-[#14532D]'
                                      }
                                    >
                                      {cmp.stockQtyBase.toLocaleString('en-US')} {ing.baseUnit}
                                    </span>
                                  ) : (
                                    <span className="text-[#9A9386]">0</span>
                                  )}
                                </td>
                                <td className="px-3 py-2 text-center whitespace-nowrap">
                                  {cmp.status === 'in_stock' ? (
                                    <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[#14532D] font-bold text-[10px]">
                                      {tr(language, '✓ ມີພ້ອມໃຊ້', '✓ In Stock')}
                                    </span>
                                  ) : cmp.status === 'low_stock' ? (
                                    <span className="px-2 py-0.5 rounded bg-amber-100 border border-amber-300 text-[#92400E] font-bold text-[10px]">
                                      {tr(language, '⚠ ໃກ້ໝົດ · ຊື້ເພີ່ມ', '⚠ Low · Restock')}
                                    </span>
                                  ) : cmp.status === 'out_of_stock' ? (
                                    <span className="px-2 py-0.5 rounded bg-red-100 border border-red-300 text-red-700 font-bold text-[10px]">
                                      {tr(language, '✕ ໝົດສະຕ໋ອກ', '✕ Out of Stock')}
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded bg-red-50 border border-red-200 text-red-700 font-bold text-[10px]">
                                      {tr(language, '🛒 ຕ້ອງຊື້ເຂົ້າສາງ', '🛒 Need to Buy')}
                                    </span>
                                  )}
                                </td>
                                <td className="px-3 py-2 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1">
                                    {ing ? (
                                      <>
                                        {canEditInventory && (
                                          <button
                                            type="button"
                                            onClick={() => openQuickRestock(cmp)}
                                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                                              cmp.status === 'in_stock'
                                                ? 'border border-[#E5DFD3] bg-white text-[#14532D] hover:bg-[#FAF7F2]'
                                                : 'bg-[#B45309] text-white hover:bg-[#92400E]'
                                            }`}
                                          >
                                            <ArrowDownCircle className="w-3 h-3" />
                                            {tr(language, 'ຊື້ເຂົ້າ', 'Restock')}
                                          </button>
                                        )}
                                        {canEdit && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setLinkTargetLine(cmp.line);
                                              setLinkIngId(ing.id);
                                            }}
                                            title={tr(language, 'ປ່ຽນຕົວເຊື່ອມສະຕ໋ອກ', 'Change linked ingredient')}
                                            className="p-1 rounded-lg border border-[#E5DFD3] bg-white text-[#5C665E] hover:bg-[#FAF7F2] cursor-pointer"
                                          >
                                            <Link2 className="w-3 h-3" />
                                          </button>
                                        )}
                                      </>
                                    ) : (
                                      <>
                                        {canEditInventory && (
                                          <button
                                            type="button"
                                            onClick={() => openQuickAddIngredient(cmp.line)}
                                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#14532D] text-white text-[10px] font-bold hover:bg-[#114224] cursor-pointer"
                                          >
                                            <ShoppingCart className="w-3 h-3" />
                                            {tr(language, '+ ຊື້ເພີ່ມເຂົ້າສາງ', '+ Buy / Add Stock')}
                                          </button>
                                        )}
                                        {canEdit && ingredients.length > 0 && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setLinkTargetLine(cmp.line);
                                              setLinkIngId(ingredients[0]?.id || '');
                                            }}
                                            title={tr(language, 'ເຊື່ອມກັບສະຕ໋ອກທີ່ມີແລ້ວ', 'Link existing inventory item')}
                                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#E5DFD3] bg-white text-[#3E4740] text-[10px] font-semibold hover:bg-[#FAF7F2] cursor-pointer"
                                          >
                                            <Link2 className="w-3 h-3" />
                                            {tr(language, 'ເຊື່ອມສາງ', 'Link')}
                                          </button>
                                        )}
                                      </>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Garnish & Allergens */}
                  {(activeGuide.garnishNoteLo ||
                    activeGuide.garnishNote ||
                    (activeGuide.allergens && activeGuide.allergens.length > 0)) && (
                    <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] flex flex-wrap items-center justify-between gap-3 text-xs">
                      {(activeGuide.garnishNoteLo || activeGuide.garnishNote) && (
                        <div className="text-[#3E4740]">
                          <strong className="text-[#14532D]">
                            {tr(language, 'ການຕົກແຕ່ງ & ເສີບ:', 'Serving Tip:')}
                          </strong>{' '}
                          {language === 'lo'
                            ? activeGuide.garnishNoteLo || activeGuide.garnishNote
                            : activeGuide.garnishNote || activeGuide.garnishNoteLo}
                        </div>
                      )}
                      {activeGuide.allergens && activeGuide.allergens.length > 0 && (
                        <div className="inline-flex items-center gap-1.5 text-amber-800 font-semibold">
                          <AlertCircle className="w-3.5 h-3.5" />
                          {tr(language, 'ຂໍ້ຄວນລະວັງແພ້ອາຫານ:', 'Allergens:')} {activeGuide.allergens.join(', ')}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Collapsible Owner Cost Drawer (Hidden by default so staff stay focused) */}
                  {canViewCost && (
                    <div className="border-t border-[#E5DFD3] pt-3">
                      <button
                        type="button"
                        onClick={() => setShowOwnerCost((v) => !v)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6B756D] hover:text-[#1A241E] cursor-pointer"
                      >
                        {showOwnerCost ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        {tr(language, 'ຂໍ້ມູນຕົ້ນທຶນ & ກຳໄລ (ສະເພາະຜູ້ຈັດການ/ເຈົ້າຂອງ)', 'Owner Cost & Margin Summary')}
                      </button>

                      {showOwnerCost && (
                        <div className="mt-3 grid grid-cols-3 gap-3 bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-3.5 text-xs">
                          <div>
                            <div className="text-[#6B756D]">{tr(language, 'ລາຄາຂາຍ', 'Menu Price')}</div>
                            <div className="font-mono-num text-sm font-bold text-[#1A241E] mt-0.5">
                              {formatMoney(activeProduct.price, baseCurrency)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[#6B756D]">{tr(language, 'ຕົ້ນທຶນຕໍ່ຊຸດ', 'Est. Cost')}</div>
                            <div className="font-mono-num text-sm font-bold text-[#B45309] mt-0.5">
                              {formatMoney(unitCostEstimate, baseCurrency)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[#6B756D]">{tr(language, 'ອັດຕາກຳໄລ', 'Gross Margin')}</div>
                            <div className="font-mono-num text-sm font-bold text-[#14532D] mt-0.5">
                              {grossMarginPct}%
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Easy Visual Recipe Editor Modal */}
      <DraggableModal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        storageKey="recipes_editor_modal"
        title={tr(language, 'ແກ້ໄຂຄູ່ມືສູດເຮັດງ່າຍ', 'Edit Visual Recipe Guide')}
        subtitle={activeProduct ? (language === 'lo' ? activeProduct.nameLo : activeProduct.name) : ''}
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleSaveEditor} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ເວລາກຽມ (ນາທີ)', 'Prep Minutes')}</label>
              <FormattedNumberInput
                min={1}
                max={240}
                allowDecimal={false}
                value={edPrepMin}
                onChange={(v) => setEdPrepMin(Math.max(1, Math.round(v || 1)))}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ພາຊະນະໃສ່ (ລາວ)', 'Serving Vessel (Lao)')}</label>
              <input
                value={edVesselLo}
                onChange={(e) => {
                  const nextLo = e.target.value;
                  setEdVessel((curEn) => syncEnFromLo(edVesselLo, nextLo, curEn));
                  setEdVesselLo(nextLo);
                }}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
                placeholder="ຈອກໃສ 16oz"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ພາຊະນະໃສ່ (EN · ອັດຕະໂນມັດ)', 'Serving Vessel (EN · auto)')}</label>
              <input
                value={edVessel}
                onChange={(e) => setEdVessel(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm bg-[#FAF7F2]"
                placeholder="16oz Clear Cup"
              />
            </div>
          </div>

          {/* Ingredients Rows */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold uppercase text-[#5C665E]">
                {tr(language, 'ສ່ວນປະສົມ (ໃຊ້ຫົວໜ່ວຍເຮັດຈິງ)', 'Ingredients (Everyday Units)')}
              </label>
              <button
                type="button"
                onClick={() =>
                  setEdIngredients((prev) => [
                    ...prev,
                    {
                      id: `ing_${Date.now()}_${prev.length}`,
                      name: '',
                      nameLo: '',
                      qty: 1,
                      unitLabel: 'shots',
                      unitLabelLo: 'ຊັອດ',
                      lineCost: 0,
                    },
                  ])
                }
                className="inline-flex items-center gap-1 text-xs font-bold text-[#14532D] hover:underline"
              >
                <Plus className="w-3.5 h-3.5" />
                {tr(language, 'ເພີ່ມສ່ວນປະສົມ', 'Add Ingredient')}
              </button>
            </div>

            <div className="space-y-2">
              {edIngredients.map((ing, idx) => (
                <div key={ing.id} className="bg-[#FAF7F2] p-2.5 rounded-xl border border-[#E5DFD3] space-y-2">
                  <div className="grid grid-cols-12 gap-2 items-center">
                    <input
                      value={ing.nameLo}
                      onChange={(e) => {
                        const nextLo = e.target.value;
                        setEdIngredients((prev) =>
                          prev.map((x, i) =>
                            i === idx
                              ? { ...x, nameLo: nextLo, name: syncEnFromLo(x.nameLo, nextLo, x.name) }
                              : x
                          )
                        );
                      }}
                      placeholder={tr(language, 'ຊື່ສ່ວນປະສົມ (ລາວ)', 'Ingredient name')}
                      className="col-span-4 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-white text-xs"
                    />
                    <FormattedNumberInput
                      min={0.01}
                      allowDecimal
                      value={ing.qty}
                      onChange={(val) =>
                        setEdIngredients((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, qty: val } : x))
                        )
                      }
                      className="col-span-2 px-2 py-1.5 rounded-lg border border-[#E5DFD3] bg-white text-xs text-center"
                    />
                    <select
                      value={ing.unitLabel}
                      onChange={(e) => {
                        const preset = UNIT_PRESETS.find((u) => u.unit === e.target.value);
                        setEdIngredients((prev) =>
                          prev.map((x, i) =>
                            i === idx
                              ? { ...x, unitLabel: e.target.value, unitLabelLo: preset?.unitLo || e.target.value }
                              : x
                          )
                        );
                      }}
                      className="col-span-3 px-2 py-1.5 rounded-lg border border-[#E5DFD3] bg-white text-xs"
                    >
                      {UNIT_PRESETS.map((u) => (
                        <option key={u.unit} value={u.unit}>
                          {u.unitLo} ({u.unit})
                        </option>
                      ))}
                    </select>
                    <FormattedNumberInput
                      value={ing.lineCost || 0}
                      onChange={(val) =>
                        setEdIngredients((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, lineCost: val } : x))
                        )
                      }
                      placeholder="ຕົ້ນທຶນ"
                      className="col-span-2 px-2 py-1.5 rounded-lg border border-[#E5DFD3] bg-white text-xs text-right"
                    />
                    <button
                      type="button"
                      onClick={() => setEdIngredients((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 flex justify-center text-red-600 hover:bg-red-50 p-1.5 rounded-lg"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {ingredients.length > 0 && (
                    <div className="flex items-center gap-2 text-[11px]">
                      <Link2 className="w-3.5 h-3.5 text-[#14532D] shrink-0" />
                      <span className="text-[#5C665E] shrink-0">
                        {tr(language, 'ເຊື່ອມສະຕ໋ອກວັດຖຸດິບ:', 'Inventory Link:')}
                      </span>
                      <select
                        value={ing.ingredientId || ''}
                        onChange={(e) =>
                          setEdIngredients((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, ingredientId: e.target.value || undefined } : x
                            )
                          )
                        }
                        className="flex-1 px-2 py-1 rounded-lg border border-[#E5DFD3] bg-white text-[11px]"
                      >
                        <option value="">
                          {tr(language, '— ຈັບຄູ່ອັດຕະໂນມັດຕາມຊື່ (ຫຼື ຍັງບໍ່ເຊື່ອມ) —', '— Auto-match by name —')}
                        </option>
                        {ingredients.map((stockIng) => (
                          <option key={stockIng.id} value={stockIng.id}>
                            {language === 'lo' ? stockIng.nameLo : stockIng.name} ({stockIng.sku} ·{' '}
                            {(stockIng.branchStocks?.[activeBranchId] ?? 0).toLocaleString('en-US')}{' '}
                            {stockIng.baseUnit})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Step-by-Step Rows */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold uppercase text-[#5C665E]">
                {tr(language, 'ຂັ້ນຕອນການເຮັດ 1-2-3', 'Preparation Steps')}
              </label>
              <button
                type="button"
                onClick={() =>
                  setEdSteps((prev) => [
                    ...prev,
                    {
                      stepNo: prev.length + 1,
                      title: `Step ${prev.length + 1}`,
                      titleLo: `ຂັ້ນຕອນທີ ${prev.length + 1}`,
                      instruction: '',
                      instructionLo: '',
                      durationSec: 20,
                    },
                  ])
                }
                className="inline-flex items-center gap-1 text-xs font-bold text-[#14532D] hover:underline"
              >
                <Plus className="w-3.5 h-3.5" />
                {tr(language, 'ເພີ່ມຂັ້ນຕອນ', 'Add Step')}
              </button>
            </div>

            <div className="space-y-2.5">
              {edSteps.map((st, idx) => (
                <div key={idx} className="p-3 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-num text-xs font-bold text-[#14532D]">
                      {tr(language, `ຂັ້ນຕອນ #${idx + 1}`, `Step #${idx + 1}`)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEdSteps((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-xs text-red-600 hover:underline"
                    >
                      {tr(language, 'ລຶບ', 'Remove')}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      value={st.titleLo}
                      onChange={(e) => {
                        const nextLo = e.target.value;
                        setEdSteps((prev) =>
                          prev.map((x, i) =>
                            i === idx
                              ? { ...x, titleLo: nextLo, title: syncEnFromLo(x.titleLo, nextLo, x.title) }
                              : x
                          )
                        );
                      }}
                      placeholder={tr(language, 'ຫົວຂໍ້ຂັ້ນຕອນ (ເຊັ່ນ: ກົດກາເຟ)', 'Step title')}
                      className="sm:col-span-2 px-3 py-1.5 rounded-lg border border-[#E5DFD3] bg-white text-xs"
                    />
                    <FormattedNumberInput
                      min={0}
                      allowDecimal={false}
                      value={st.durationSec || 0}
                      onChange={(val) =>
                        setEdSteps((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, durationSec: Math.round(val || 0) } : x))
                        )
                      }
                      placeholder="Sec"
                      className="px-3 py-1.5 rounded-lg border border-[#E5DFD3] bg-white text-xs"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={st.instructionLo}
                    onChange={(e) => {
                      const nextLo = e.target.value;
                      setEdSteps((prev) =>
                        prev.map((x, i) =>
                          i === idx
                            ? {
                                ...x,
                                instructionLo: nextLo,
                                instruction: syncEnFromLo(x.instructionLo, nextLo, x.instruction),
                              }
                            : x
                        )
                      );
                    }}
                    placeholder={tr(language, 'ອະທິບາຍວິທີເຮັດແບບເຂົ້າໃຈງ່າຍ...', 'Write simple, clear prep instructions...')}
                    className="w-full px-3 py-1.5 rounded-lg border border-[#E5DFD3] bg-white text-xs"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ຄຳແນະນຳກ່ອນເສີບ', 'Garnish & Serving Tip')}</label>
              <input
                value={edGarnishLo}
                onChange={(e) => setEdGarnishLo(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ສານກໍ່ພູມແພ້ (ຄັ່ນດ້ວຍ ,)', 'Allergens (comma-separated)')}</label>
              <input
                value={edAllergens}
                onChange={(e) => setEdAllergens(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-xs"
                placeholder="Dairy, Egg"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="px-4 py-2 rounded-xl border border-[#E5DFD3] text-xs font-semibold"
            >
              {tr(language, 'ຍົກເລີກ', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#114224]"
            >
              {saving ? tr(language, 'ກຳລັງບັນທຶກ...', 'Saving...') : tr(language, 'ບັນທຶກຄູ່ມືສູດ', 'Save Recipe Guide')}
            </button>
          </div>
        </form>
      </DraggableModal>

      {/* Quick Add Missing Ingredient to Inventory & Link */}
      <DraggableModal
        open={Boolean(quickAddIngLine)}
        onClose={() => setQuickAddIngLine(null)}
        storageKey="recipes_quick_add_ing"
        title={tr(language, 'ເພີ່ມວັດຖຸດິບທີ່ຕ້ອງຊື້ເຂົ້າສາງ', 'Add & Purchase Missing Ingredient')}
        subtitle={quickAddIngLine ? (language === 'lo' ? quickAddIngLine.nameLo : quickAddIngLine.name) : ''}
      >
        <form onSubmit={handleSaveQuickAddIngredient} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">{tr(language, 'ລະຫັດ SKU', 'SKU')}</label>
              <input
                value={qaSku}
                onChange={(e) => setQaSku(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] font-mono-num"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">{tr(language, 'ໝວດວັດຖຸດິບ', 'Category')}</label>
              <input
                value={qaCategory}
                onChange={(e) => setQaCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3]"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">{tr(language, 'ຊື່ວັດຖຸດິບ (ລາວ) *', 'Ingredient Name (LA) *')}</label>
            <input
              required
              value={qaNameLo}
              onChange={(e) => {
                const nextLo = e.target.value;
                setQaName((cur) => syncEnFromLo(qaNameLo, nextLo, cur));
                setQaNameLo(nextLo);
              }}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3]"
            />
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block font-semibold mb-1">{tr(language, 'ຫົວໜ່ວຍໃຊ້ (ສູດ)', 'Base Unit')}</label>
              <select
                value={qaBaseUnit}
                onChange={(e) => setQaBaseUnit(e.target.value as Ingredient['baseUnit'])}
                className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3] bg-white"
              >
                <option value="g">g</option>
                <option value="ml">ml</option>
                <option value="piece">piece</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">{tr(language, 'ຫົວໜ່ວຍຊື້', 'Purchase Unit')}</label>
              <select
                value={qaPurchaseUnit}
                onChange={(e) => setQaPurchaseUnit(e.target.value as Ingredient['purchaseUnit'])}
                className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3] bg-white"
              >
                <option value="kg">kg</option>
                <option value="L">L</option>
                <option value="bag">bag</option>
                <option value="box">box</option>
                <option value="piece">piece</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">{tr(language, 'ອັດຕາແປງ', 'Factor')}</label>
              <FormattedNumberInput
                value={qaConversion}
                min={1}
                onChange={(v) => setQaConversion(Math.max(1, v || 1))}
                className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3]"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block font-semibold mb-1">
                {tr(language, `ຈຳນວນຊື້ເຂົ້າ (${qaBaseUnit})`, `Initial Qty (${qaBaseUnit})`)}
              </label>
              <FormattedNumberInput
                value={qaInitQty}
                min={0}
                onChange={setQaInitQty}
                className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3] font-bold"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">{tr(language, 'ແຈ້ງເຕືອນຂັ້ນຕ່ຳ', 'Min Alert')}</label>
              <FormattedNumberInput
                value={qaMinStock}
                min={0}
                onChange={setQaMinStock}
                className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">{tr(language, `ລາຄາຊື້ (${baseCurrency})`, `Cost (${baseCurrency})`)}</label>
              <FormattedNumberInput
                value={qaTotalCost}
                min={0}
                onChange={setQaTotalCost}
                className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3]"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={qaSaving}
            className="w-full py-2.5 rounded-xl bg-[#14532D] text-white font-bold hover:bg-[#114224] cursor-pointer"
          >
            {qaSaving
              ? tr(language, 'ກຳລັງບັນທຶກ...', 'Saving...')
              : tr(language, 'ບັນທຶກເຂົ້າສະຕ໋ອກ & ເຊື່ອມກັບສູດ', 'Save to Stock & Link Recipe')}
          </button>
        </form>
      </DraggableModal>

      {/* Quick Restock Matched Ingredient */}
      <DraggableModal
        open={Boolean(restockTarget)}
        onClose={() => setRestockTarget(null)}
        storageKey="recipes_quick_restock"
        title={tr(language, 'ຊື້ເຂົ້າ / ເຕີມສະຕ໋ອກວັດຖຸດິບ', 'Restock Recipe Ingredient')}
        subtitle={
          restockTarget?.matchedIngredient
            ? language === 'lo'
              ? restockTarget.matchedIngredient.nameLo
              : restockTarget.matchedIngredient.name
            : ''
        }
      >
        {restockTarget?.matchedIngredient && (
          <form onSubmit={handleConfirmRestock} className="space-y-3.5 text-xs">
            <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] flex justify-between font-mono-num">
              <span>{tr(language, 'ສະຕ໋ອກປັດຈຸບັນ:', 'Current Stock:')}</span>
              <strong>
                {restockTarget.stockQtyBase.toLocaleString('en-US')} {restockTarget.matchedIngredient.baseUnit}
              </strong>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold mb-1">{tr(language, 'ຫົວໜ່ວຍຊື້ເຂົ້າ', 'Unit')}</label>
                <select
                  value={rsUsePurchaseUnit ? 'purchase' : 'base'}
                  onChange={(e) => setRsUsePurchaseUnit(e.target.value === 'purchase')}
                  className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3] bg-white"
                >
                  <option value="purchase">
                    {restockTarget.matchedIngredient.purchaseUnit} (1 = {restockTarget.matchedIngredient.conversionFactor}{' '}
                    {restockTarget.matchedIngredient.baseUnit})
                  </option>
                  <option value="base">{restockTarget.matchedIngredient.baseUnit}</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">{tr(language, 'ຈຳນວນຊື້ເຂົ້າ', 'Qty')}</label>
                <FormattedNumberInput
                  value={rsQty}
                  min={0.1}
                  allowDecimal
                  onChange={setRsQty}
                  className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3] font-bold"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold mb-1">
                {tr(language, `ມູນຄ່າຊື້ລວມ (${baseCurrency})`, `Total Cost (${baseCurrency})`)}
              </label>
              <FormattedNumberInput
                value={rsTotalCost}
                min={0}
                onChange={setRsTotalCost}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">{tr(language, 'ໝາຍເຫດ', 'Note')}</label>
              <input
                value={rsNote}
                onChange={(e) => setRsNote(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3]"
              />
            </div>
            <button
              type="submit"
              disabled={rsSaving || rsQty <= 0}
              className="w-full py-2.5 rounded-xl bg-[#14532D] text-white font-bold hover:bg-[#114224] cursor-pointer"
            >
              {rsSaving ? tr(language, 'ກຳລັງບັນທຶກ...', 'Saving...') : tr(language, 'ຢືນຢັນຮັບເຂົ້າສະຕ໋ອກ', 'Confirm Stock In')}
            </button>
          </form>
        )}
      </DraggableModal>

      {/* Link Existing Stock Item Modal */}
      <DraggableModal
        open={Boolean(linkTargetLine)}
        onClose={() => setLinkTargetLine(null)}
        storageKey="recipes_link_ing"
        title={tr(language, 'ເຊື່ອມສ່ວນປະສົມກັບສະຕ໋ອກໃນສາງ', 'Link Ingredient to Inventory')}
        subtitle={linkTargetLine ? (language === 'lo' ? linkTargetLine.nameLo : linkTargetLine.name) : ''}
      >
        <form onSubmit={handleConfirmLinkIngredient} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-semibold mb-1">
              {tr(language, 'ເລືອກວັດຖຸດິບຈາກສາງ:', 'Select Inventory Ingredient:')}
            </label>
            <select
              value={linkIngId}
              onChange={(e) => setLinkIngId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white"
            >
              {ingredients.map((ing) => (
                <option key={ing.id} value={ing.id}>
                  {language === 'lo' ? ing.nameLo : ing.name} ({ing.sku} ·{' '}
                  {(ing.branchStocks?.[activeBranchId] ?? 0).toLocaleString('en-US')} {ing.baseUnit})
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            disabled={linkSaving || !linkIngId}
            className="w-full py-2.5 rounded-xl bg-[#14532D] text-white font-bold hover:bg-[#114224] cursor-pointer"
          >
            {linkSaving ? tr(language, 'ກຳລັງບັນທຶກ...', 'Saving...') : tr(language, 'ບັນທຶກການເຊື່ອມຕໍ່', 'Save Link')}
          </button>
        </form>
      </DraggableModal>
    </div>
  );
};
