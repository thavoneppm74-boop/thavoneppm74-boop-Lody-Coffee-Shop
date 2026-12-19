import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  Coffee,
  Download,
  Edit2,
  Flame,
  FolderKanban,
  ListOrdered,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import { Category, ModifierGroup, ModifierOption, Product, StationType } from '../types/cafe';
import { convertFromBase, DEFAULT_EXCHANGE_RATES, formatMoney } from '../utils/cafeMath';
import { STATION_LABELS, tr } from '../constants/i18n';
import { compressImageFile } from '../utils/imageHelper';
import { downloadCsv, downloadExcel, parseCsvText, parseSpreadsheetFile } from '../utils/csvHelper';
import { HorizontalScrollStrip } from './HorizontalScrollStrip';
import { autoSuggestEnFromLo, syncEnFromLo } from '../utils/laoAutoFill';
import {
  BASIL_STIRFRY_IMAGE,
  CROISSANT_IMAGE,
  ICED_LATTE_IMAGE,
  MATCHA_LATTE_IMAGE,
} from '../utils/starterSeed';
import { DraggableModal } from './DraggableModal';
import { FormattedNumberInput } from './FormattedNumberInput';
import { ConfirmModal } from './ConfirmModal';

interface Props {
  onOpenRecipe: (productId: string) => void;
}

const PRESET_PHOTOS = [
  { labelLo: 'ກາເຟ', labelEn: 'Coffee', src: ICED_LATTE_IMAGE },
  { labelLo: 'ຊາຂຽວ', labelEn: 'Matcha', src: MATCHA_LATTE_IMAGE },
  { labelLo: 'ອາຫານ', labelEn: 'Food', src: BASIL_STIRFRY_IMAGE },
  { labelLo: 'ເບເກີຣີ', labelEn: 'Bakery', src: CROISSANT_IMAGE },
];

const QUICK_MOD_PRESETS: Array<{
  labelLo: string;
  labelEn: string;
  group: Omit<ModifierGroup, 'id' | 'createdAt' | 'updatedAt'>;
}> = [
  {
    labelLo: 'ລະດັບຄວາມເພັດ',
    labelEn: 'Spice Level',
    group: {
      name: 'Spice Level',
      nameLo: 'ລະດັບຄວາມເພັດ',
      required: false,
      multiSelect: false,
      options: [
        { id: 'sp_none', name: 'Not spicy', nameLo: 'ບໍ່ເຜັດ', priceDelta: 0 },
        { id: 'sp_mild', name: 'Mild', nameLo: 'ເຜັດໜ້ອຍ', priceDelta: 0 },
        { id: 'sp_med', name: 'Medium', nameLo: 'ເຜັດກາງ', priceDelta: 0 },
        { id: 'sp_hot', name: 'Extra hot', nameLo: 'ເຜັດຫຼາຍ', priceDelta: 0 },
      ],
    },
  },
  {
    labelLo: 'ຂະໜາດຈອກ',
    labelEn: 'Cup Size',
    group: {
      name: 'Cup Size',
      nameLo: 'ຂະໜາດຈອກ',
      required: true,
      multiSelect: false,
      options: [
        { id: 'sz_s', name: 'Small (S)', nameLo: 'ນ້ອຍ (S)', priceDelta: 0 },
        { id: 'sz_m', name: 'Medium (M)', nameLo: 'ກາງ (M)', priceDelta: 5000 },
        { id: 'sz_l', name: 'Large (L)', nameLo: 'ໃຫຍ່ (L)', priceDelta: 10000 },
      ],
    },
  },
  {
    labelLo: 'ລະດັບຄວາມຫວານ',
    labelEn: 'Sweetness',
    group: {
      name: 'Sweetness',
      nameLo: 'ລະດັບຄວາມຫວານ',
      required: true,
      multiSelect: false,
      options: [
        { id: 'sw_0', name: '0% No sugar', nameLo: 'ບໍ່ຫວານ 0%', priceDelta: 0 },
        { id: 'sw_25', name: '25% Less', nameLo: 'ຫວານໜ້ອຍ 25%', priceDelta: 0 },
        { id: 'sw_50', name: '50% Half', nameLo: 'ຫວານກາງ 50%', priceDelta: 0 },
        { id: 'sw_100', name: '100% Normal', nameLo: 'ຫວານປົກກະຕິ 100%', priceDelta: 0 },
      ],
    },
  },
  {
    labelLo: 'ເພີ່ມພິເສດ',
    labelEn: 'Extras',
    group: {
      name: 'Add-ons / Extras',
      nameLo: 'ເພີ່ມພິເສດ',
      required: false,
      multiSelect: true,
      options: [
        { id: 'ex_shot', name: 'Extra Espresso Shot', nameLo: 'ເພີ່ມຊັອດກາເຟ', priceDelta: 10000 },
        { id: 'ex_egg', name: 'Fried Egg', nameLo: 'ເພີ່ມໄຂ່ດາວ', priceDelta: 10000 },
        { id: 'ex_pearl', name: 'Boba Pearls', nameLo: 'ເພີ່ມໄຂ່ມຸກ', priceDelta: 8000 },
      ],
    },
  },
];

export const MenuView: React.FC<Props> = ({ onOpenRecipe }) => {
  const {
    language,
    userProfile,
    settings,
    displayCurrency,
    categories,
    modifierGroups,
    products,
    recipes,
    hasPermission,
    saveProduct,
    deleteProduct,
    importProductsCsv,
    autoGenerateMissingRecipes,
    saveCategory,
    deleteCategory,
    saveModifierGroup,
    deleteModifierGroup,
    importModifierGroupsCsv,
  } = useCafe();

  const isOwner = userProfile?.role === 'owner';
  const canEdit = isOwner || hasPermission('menu', 'edit');
  const canCreate = canEdit || hasPermission('menu', 'create');
  const canDelete = isOwner || hasPermission('menu', 'delete');

  const [subTab, setSubTab] = useState<'list' | 'manage'>('list');
  const [catFilter, setCatFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState<{ msg: string; tone: 'success' | 'error' } | null>(null);
  const [savingProd, setSavingProd] = useState(false);
  const [prodError, setProdError] = useState<string | null>(null);

  // Product modal
  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [editProd, setEditProd] = useState<Product | null>(null);
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [nameLo, setNameLo] = useState('');
  const [descLo, setDescLo] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id || '');
  const [station, setStation] = useState<StationType>('bar');
  const [price, setPrice] = useState(35000);
  const [cost, setCost] = useState(12000);
  const [prepMinutes, setPrepMinutes] = useState(3);
  const [imageUrl, setImageUrl] = useState('');
  const [uploadingImg, setUploadingImg] = useState(false);
  const [modIds, setModIds] = useState<string[]>([]);
  const [showOnline, setShowOnline] = useState(true);
  const [isActive, setIsActive] = useState(true);
  const imgFileRef = useRef<HTMLInputElement | null>(null);

  // Category modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editCat, setEditCat] = useState<Category | null>(null);
  const [catName, setCatName] = useState('');
  const [catNameLo, setCatNameLo] = useState('');
  const [catSortOrder, setCatSortOrder] = useState(1);
  const [catActive, setCatActive] = useState(true);

  // Modifier Group modal
  const [modModalOpen, setModModalOpen] = useState(false);
  const [editMod, setEditMod] = useState<ModifierGroup | null>(null);
  const [modNameLo, setModNameLo] = useState('');
  const [modName, setModName] = useState('');
  const [modRequired, setModRequired] = useState(false);
  const [modMulti, setModMulti] = useState(false);
  const [modOptions, setModOptions] = useState<ModifierOption[]>([]);

  // CSV Import modal
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvMode, setCsvMode] = useState<'add' | 'upsert'>('upsert');
  const [csvFileName, setCsvFileName] = useState('');
  const [csvRows, setCsvRows] = useState<
    Array<{
      sku: string;
      nameLo: string;
      name: string;
      categoryName: string;
      station: StationType;
      price: number;
      cost: number;
      prepMinutes?: number;
      descriptionLo?: string;
      showOnline?: boolean;
      isActive?: boolean;
    }>
  >([]);
  const [csvImporting, setCsvImporting] = useState(false);
  const [generatingRecipes, setGeneratingRecipes] = useState(false);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);
  const csvFileRef = useRef<HTMLInputElement | null>(null);

  // Modifiers CSV Import modal
  const [modCsvOpen, setModCsvOpen] = useState(false);
  const [modCsvMode, setModCsvMode] = useState<'add' | 'upsert'>('upsert');
  const [modCsvFileName, setModCsvFileName] = useState('');
  const [modCsvGroups, setModCsvGroups] = useState<
    Array<{
      nameLo: string;
      name: string;
      required: boolean;
      multiSelect: boolean;
      options: Array<{ nameLo: string; name: string; priceDelta: number }>;
    }>
  >([]);
  const [modCsvImporting, setModCsvImporting] = useState(false);
  const modCsvFileRef = useRef<HTMLInputElement | null>(null);

  const handleQuickToggle = async (p: Product, field: 'showOnline' | 'isActive') => {
    if (!canEdit) return;
    const key = `${p.id}_${field}`;
    setTogglingKey(key);
    try {
      await saveProduct({
        id: p.id,
        sku: p.sku,
        name: p.name,
        nameLo: p.nameLo,
        descriptionLo: p.descriptionLo || p.description || undefined,
        description: p.description || p.descriptionLo || undefined,
        categoryId: p.categoryId,
        station: p.station,
        price: p.price,
        cost: p.cost,
        prepMinutes: p.prepMinutes || 3,
        imageUrl: p.imageUrl || undefined,
        modifierGroupIds: p.modifierGroupIds || [],
        showOnline: field === 'showOnline' ? !p.showOnline : p.showOnline,
        isActive: field === 'isActive' ? !p.isActive : p.isActive,
      });
      if (field === 'showOnline') {
        showNotice(
          !p.showOnline
            ? tr(language, `ເປີດຂາຍອອນລາຍ: ${p.nameLo}`, `Online enabled: ${p.name}`)
            : tr(language, `ປິດຂາຍອອນລາຍ: ${p.nameLo}`, `Online hidden: ${p.name}`)
        );
      } else {
        showNotice(
          !p.isActive
            ? tr(language, `ເປີດຂາຍ: ${p.nameLo}`, `Activated: ${p.name}`)
            : tr(language, `ປິດຂາຍ: ${p.nameLo}`, `Disabled: ${p.name}`)
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isPerm = msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied');
      showNotice(
        isPerm
          ? tr(
              language,
              'ບັນຊີນີ້ບໍ່ມີສິດແກ້ໄຂເມນູ — ກະລຸນາໃຫ້ເຈົ້າຂອງຮ້ານເປີດສິດ Menu (ແກ້ໄຂ) ໃນໜ້າ Team & Access',
              'No permission to edit menu — ask the owner to enable Menu (Edit) in Team & Access'
            )
          : tr(language, 'ບໍ່ສາມາດອັບເດດສະຖານະເມນູໄດ້', 'Failed to update menu status'),
        'error'
      );
    } finally {
      setTogglingKey(null);
    }
  };

  const missingRecipesCount = useMemo(() => {
    const recIds = new Set(recipes.map((r) => r.productId));
    return products.filter((p) => !recIds.has(p.id)).length;
  }, [products, recipes]);

  const handleAutoGenMissing = async () => {
    if (missingRecipesCount === 0 || generatingRecipes) return;
    setGeneratingRecipes(true);
    try {
      const count = await autoGenerateMissingRecipes();
      showNotice(
        tr(
          language,
          `ສ້າງຄູ່ມືສູດອັດຕະໂນມັດສຳເລັດ ${count} ເມນູ!`,
          `Auto-generated ${count} recipe guides!`
        )
      );
    } finally {
      setGeneratingRecipes(false);
    }
  };

  // Confirm delete modal
  const [deleteConfirm, setDeleteConfirm] = useState<
    | { kind: 'product'; item: Product }
    | { kind: 'category'; item: Category }
    | { kind: 'modifier'; item: ModifierGroup }
    | null
  >(null);

  const rates = settings?.exchangeRates || DEFAULT_EXCHANGE_RATES;
  const baseCurrency = settings?.baseCurrency || 'LAK';
  const formatDisp = (amt: number) =>
    formatMoney(convertFromBase(amt, displayCurrency, rates, baseCurrency), displayCurrency);

  const showNotice = (msg: string, tone: 'success' | 'error' = 'success') => {
    setNotice({ msg, tone });
    setTimeout(() => setNotice(null), tone === 'error' ? 5000 : 3200);
  };

  const sortedCategories = useMemo(
    () => categories.slice().sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0)),
    [categories]
  );

  // Group filtered products by Category for numbered vertical list
  const groupedProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const visibleProducts = products.filter((p) => {
      if (catFilter !== 'all' && p.categoryId !== catFilter) return false;
      if (!q) return true;
      return (
        p.nameLo.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
      );
    });

    const groups: Array<{ category: Category | null; items: Product[] }> = [];
    const catIds = new Set(sortedCategories.map((c) => c.id));
    for (const c of sortedCategories) {
      if (catFilter !== 'all' && c.id !== catFilter) continue;
      const items = visibleProducts
        .filter((p) => p.categoryId === c.id)
        .sort((a, b) => a.sku.localeCompare(b.sku));
      if (items.length > 0 || (catFilter === c.id && !q)) {
        groups.push({ category: c, items });
      }
    }
    const orphanItems = visibleProducts.filter((p) => !catIds.has(p.categoryId));
    if (orphanItems.length > 0) {
      groups.push({ category: null, items: orphanItems });
    }
    return groups;
  }, [products, sortedCategories, catFilter, search]);

  const openNewProduct = (defaultCatId?: string) => {
    setEditProd(null);
    setProdError(null);
    setSku(`MN-${String(products.length + 1).padStart(2, '0')}`);
    setName('');
    setNameLo('');
    setDescLo('');
    const candidateCat = defaultCatId || (catFilter !== 'all' ? catFilter : '');
    const validCat = sortedCategories.some((c) => c.id === candidateCat)
      ? candidateCat
      : sortedCategories[0]?.id || '';
    setCategoryId(validCat);
    setStation('bar');
    setPrice(35000);
    setCost(12000);
    setPrepMinutes(3);
    setImageUrl('');
    setModIds([]);
    setShowOnline(true);
    setIsActive(true);
    setProdModalOpen(true);
  };

  const openEditProduct = (p: Product) => {
    setEditProd(p);
    setProdError(null);
    setSku(p.sku);
    setName(p.name);
    setNameLo(p.nameLo);
    setDescLo(p.descriptionLo || p.description || '');
    const validCat = sortedCategories.some((c) => c.id === p.categoryId)
      ? p.categoryId
      : sortedCategories[0]?.id || p.categoryId;
    setCategoryId(validCat);
    setStation(p.station);
    setPrice(p.price);
    setCost(p.cost);
    setPrepMinutes(p.prepMinutes || 3);
    setImageUrl(p.imageUrl || '');
    setModIds(p.modifierGroupIds || []);
    setShowOnline(p.showOnline);
    setIsActive(p.isActive);
    setProdModalOpen(true);
  };

  const handleImagePick = async (file: File | undefined) => {
    if (!file) return;
    setUploadingImg(true);
    try {
      const dataUrl = await compressImageFile(file, 480, 0.78);
      setImageUrl(dataUrl);
    } catch {
      showNotice(tr(language, 'ບໍ່ສາມາດໂຫຼດຮູບພາບໄດ້', 'Failed to read image file'), 'error');
    } finally {
      setUploadingImg(false);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingProd) return;
    if ((editProd && !canEdit) || (!editProd && !canCreate)) {
      setProdError(
        tr(
          language,
          'ບໍ່ມີສິດບັນທຶກເມນູ (Permission denied) — ກະລຸນາໃຫ້ເຈົ້າຂອງຮ້ານເປີດສິດ Menu (ສ້າງ/ແກ້ໄຂ) ໃນໜ້າ Team & Access',
          'Missing permission to save menu item — ask the owner to enable Menu (Create/Edit) in Team & Access.'
        )
      );
      return;
    }
    const trimmedLo = nameLo.trim();
    const trimmedEn = name.trim();
    if (!trimmedLo && !trimmedEn) {
      setProdError(tr(language, 'ກະລຸນາປ້ອນຊື່ເມນູກ່ອນບັນທຶກ', 'Please enter a menu item name.'));
      return;
    }
    setProdError(null);
    setSavingProd(true);
    try {
      const resolvedCatId = sortedCategories.some((c) => c.id === categoryId)
        ? categoryId
        : sortedCategories[0]?.id || categoryId;
      await saveProduct({
        id: editProd?.id,
        sku: sku.trim() || `MN-${String(products.length + 1).padStart(2, '0')}`,
        name: trimmedEn || trimmedLo,
        nameLo: trimmedLo || trimmedEn,
        descriptionLo: descLo.trim() || undefined,
        description: descLo.trim() || undefined,
        categoryId: resolvedCatId,
        station,
        price: Number.isFinite(Number(price)) ? Math.max(0, Number(price)) : 0,
        cost: Number.isFinite(Number(cost)) ? Math.max(0, Number(cost)) : 0,
        prepMinutes: Number.isFinite(Number(prepMinutes)) ? Math.min(180, Math.max(1, Math.round(Number(prepMinutes)))) : 3,
        imageUrl: imageUrl.trim() || undefined,
        modifierGroupIds: modIds,
        showOnline,
        isActive,
      });
      setProdModalOpen(false);
      showNotice(
        editProd
          ? tr(language, 'ບັນທຶກການແກ້ໄຂເມນູສຳເລັດ!', 'Menu item updated!')
          : tr(language, 'ເພີ່ມເມນູ & ສ້າງສູດອັດຕະໂນມັດສຳເລັດ!', 'Menu added & recipe auto-generated!')
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isPerm = msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied');
      setProdError(
        isPerm
          ? tr(
              language,
              'ບໍ່ມີສິດບັນທຶກເມນູ (Permission denied) — ກະລຸນາໃຫ້ເຈົ້າຂອງຮ້ານກວດສອບສິດ Menu (ສ້າງ/ແກ້ໄຂ) ຂອງບັນຊີນີ້ໃນໜ້າ Team & Access',
              'Missing permission to save menu item — ask the owner to enable Menu (Create/Edit) in Team & Access.'
            )
          : tr(language, 'ບັນທຶກເມນູບໍ່ສຳເລັດ — ກະລຸນາກວດສອບຂໍ້ມູນແລ້ວລອງໃໝ່', 'Failed to save menu item. Please check fields and try again.')
      );
    } finally {
      setSavingProd(false);
    }
  };

  const openCategoryModal = (existing?: Category) => {
    if (existing) {
      setEditCat(existing);
      setCatNameLo(existing.nameLo);
      setCatName(existing.name);
      setCatSortOrder(existing.sortOrder || 1);
      setCatActive(existing.isActive);
    } else {
      setEditCat(null);
      setCatNameLo('');
      setCatName('');
      setCatSortOrder(sortedCategories.length + 1);
      setCatActive(true);
    }
    setCatModalOpen(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catNameLo.trim() && !catName.trim()) return;
    if ((editCat && !canEdit) || (!editCat && !canCreate)) {
      showNotice(tr(language, 'ບໍ່ມີສິດບັນທຶກໝວດໝູ່', 'Missing permission to save category.'), 'error');
      return;
    }
    try {
      await saveCategory({
        id: editCat?.id,
        name: catName.trim() || catNameLo.trim(),
        nameLo: catNameLo.trim() || catName.trim(),
        sortOrder: catSortOrder,
        isActive: catActive,
      });
      setCatModalOpen(false);
      showNotice(tr(language, 'ບັນທຶກໝວດໝູ່ສຳເລັດ!', 'Category saved!'));
    } catch {
      showNotice(tr(language, 'ບັນທຶກໝວດໝູ່ບໍ່ສຳເລັດ — ກະລຸນາກວດສອບສິດ', 'Failed to save category.'), 'error');
    }
  };

  const moveCategoryOrder = async (idx: number, dir: -1 | 1) => {
    if (!canEdit) return;
    const swapIdx = idx + dir;
    if (swapIdx < 0 || swapIdx >= sortedCategories.length) return;
    const a = sortedCategories[idx];
    const b = sortedCategories[swapIdx];
    try {
      await Promise.all([
        saveCategory({ id: a.id, name: a.name, nameLo: a.nameLo, sortOrder: swapIdx + 1, isActive: a.isActive }),
        saveCategory({ id: b.id, name: b.name, nameLo: b.nameLo, sortOrder: idx + 1, isActive: b.isActive }),
      ]);
    } catch {
      showNotice(tr(language, 'ບໍ່ສາມາດຈັດລຳດັບໝວດໝູ່ໄດ້', 'Failed to reorder categories.'), 'error');
    }
  };

  const openModifierModal = (existing?: ModifierGroup) => {
    if (existing) {
      setEditMod(existing);
      setModNameLo(existing.nameLo);
      setModName(existing.name);
      setModRequired(existing.required);
      setModMulti(existing.multiSelect);
      setModOptions(existing.options.map((o) => ({ ...o })));
    } else {
      setEditMod(null);
      setModNameLo('');
      setModName('');
      setModRequired(false);
      setModMulti(false);
      setModOptions([
        { id: `opt_${Date.now()}_1`, nameLo: '', name: '', priceDelta: 0 },
        { id: `opt_${Date.now()}_2`, nameLo: '', name: '', priceDelta: 0 },
      ]);
    }
    setModModalOpen(true);
  };

  const handleSaveModifier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modNameLo.trim() && !modName.trim()) return;
    const cleanedOptions = modOptions
      .filter((o) => o.nameLo.trim() || o.name.trim())
      .map((o, idx) => ({
        id: o.id || `opt_${Date.now()}_${idx}`,
        nameLo: (o.nameLo || o.name).trim(),
        name: (o.name || o.nameLo).trim(),
        priceDelta: Math.max(0, Number(o.priceDelta) || 0),
      }));
    if ((editMod && !canEdit) || (!editMod && !canCreate)) {
      showNotice(tr(language, 'ບໍ່ມີສິດບັນທຶກຕົວເລືອກປັບແຕ່ງ', 'Missing permission to save modifier group.'), 'error');
      return;
    }
    try {
      await saveModifierGroup({
        id: editMod?.id,
        nameLo: modNameLo.trim() || modName.trim(),
        name: modName.trim() || modNameLo.trim(),
        required: modRequired,
        multiSelect: modMulti,
        options: cleanedOptions,
      });
      setModModalOpen(false);
      showNotice(tr(language, 'ບັນທຶກຕົວເລືອກປັບແຕ່ງສຳເລັດ!', 'Modifier group saved!'));
    } catch {
      showNotice(tr(language, 'ບັນທຶກຕົວເລືອກປັບແຕ່ງບໍ່ສຳເລັດ — ກະລຸນາກວດສອບສິດ', 'Failed to save modifier group.'), 'error');
    }
  };

  const handleExportMenuCsv = () => {
    const catById = new Map(categories.map((c) => [c.id, c]));
    const headers = ['no', 'sku', 'nameLo', 'name', 'category', 'station', 'price', 'cost', 'prepMinutes', 'descriptionLo', 'showOnline', 'isActive'];
    const rows = products
      .slice()
      .sort((a, b) => a.categoryId.localeCompare(b.categoryId) || a.sku.localeCompare(b.sku))
      .map((p, idx) => [
        idx + 1,
        p.sku,
        p.nameLo,
        p.name,
        catById.get(p.categoryId)?.nameLo || p.categoryId,
        p.station,
        p.price,
        p.cost,
        p.prepMinutes ?? 3,
        p.descriptionLo || p.description || '',
        p.showOnline ? 'true' : 'false',
        p.isActive ? 'true' : 'false',
      ]);
    downloadCsv(`menu_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  const handleDownloadMenuTemplate = () => {
    const headers = ['sku', 'nameLo', 'name', 'category', 'station', 'price', 'cost', 'prepMinutes', 'descriptionLo', 'showOnline', 'isActive'];
    const rows = [
      ['CF-09', 'ອາເມຣິກາໂນ່ນ້ຳໝາກພ້າວ', 'Coconut Americano', 'ກາເຟ', 'bar', 38000, 12000, 3, 'ກາເຟສົດຜະສົມນ້ຳໝາກພ້າວຫອມ', 'true', 'true'],
      ['FD-09', 'ເຂົ້າຜັດໄຂ່ກຸ້ງ', 'Shrimp Fried Rice', 'ອາຫານ', 'kitchen', 55000, 22000, 8, 'ເຂົ້າຜັດຮ້ອນໆພ້ອມກຸ້ງສົດ', 'true', 'true'],
    ];
    downloadCsv('menu_import_template.csv', headers, rows);
  };

  const handleCsvPick = async (file: File | undefined) => {
    if (!file) return;
    setCsvFileName(file.name);
    const text = await file.text();
    const { rows } = parseCsvText(text);
    const mapped = rows
      .map((r) => {
        const nameLoVal = r.namelo || r['name_lo'] || r['ຊື່ເມນູ'] || r.name || '';
        const nameVal = r.name || r['name_en'] || nameLoVal;
        const stRaw = (r.station || 'kitchen').toLowerCase();
        const st: StationType =
          stRaw === 'bar' || stRaw === 'ບາ'
            ? 'bar'
            : stRaw === 'dessert' || stRaw === 'ຂອງຫວານ'
              ? 'dessert'
              : 'kitchen';
        const parseBool = (v: string | undefined, def: boolean) => {
          if (!v) return def;
          const l = v.toLowerCase();
          if (l === 'false' || l === '0' || l === 'no') return false;
          return true;
        };
        return {
          sku: r.sku || '',
          nameLo: nameLoVal,
          name: nameVal,
          categoryName: r.category || r.categoryid || r['ໝວດໝູ່'] || '',
          station: st,
          price: Number((r.price || r['ລາຄາ'] || '0').replace(/,/g, '')) || 0,
          cost: Number((r.cost || r['ຕົ້ນທຶນ'] || '0').replace(/,/g, '')) || 0,
          prepMinutes: Number(r.prepminutes || r['prep_minutes'] || '3') || 3,
          descriptionLo: r.descriptionlo || r.description || undefined,
          showOnline: parseBool(r.showonline || r['show_online'], true),
          isActive: parseBool(r.isactive || r['is_active'], true),
        };
      })
      .filter((r) => r.nameLo.trim().length > 0);
    setCsvRows(mapped);
  };

  const handleConfirmCsvImport = async () => {
    if (csvRows.length === 0) return;
    setCsvImporting(true);
    try {
      const res = await importProductsCsv(csvRows, csvMode);
      setCsvOpen(false);
      setCsvRows([]);
      setCsvFileName('');
      showNotice(
        tr(
          language,
          `ນຳເຂົ້າເມນູສຳເລັດ: ເພີ່ມໃໝ່ ${res.created} · ອັບເດດ ${res.updated} · ຂ້າມ ${res.skipped} · ສ້າງສູດໂອໂຕ ${res.recipesCreated} ສູດ`,
          `Menu imported: ${res.created} created, ${res.updated} updated, ${res.skipped} skipped, ${res.recipesCreated} recipes auto-created`
        )
      );
    } finally {
      setCsvImporting(false);
    }
  };

  const handleExportModifiersCsv = () => {
    const hasLaoScript = (s: string) => /[\u0E80-\u0EFF]/.test(s);
    const headers = [
      'ລຳດັບ / No.',
      'ຫົວຂໍ້ (ລາວ) / Group Title (LA)',
      'ຫົວຂໍ້ (ອັງກິດ) / Group Title (EN)',
      'ບັງຄັບເລືອກ / Required (true/false)',
      'ເລືອກໄດ້ຫຼາຍອັນ / Multi-Select (true/false)',
      'ຕົວເລືອກ (ລາວ) / Option Name (LA)',
      'ຕົວເລືອກ (ອັງກິດ) / Option Name (EN)',
      'ລາຄາເພີ່ມ (₭) / Extra Price (LAK)',
    ];
    const rows: Array<Array<unknown>> = [];
    let rowNo = 1;
    modifierGroups.forEach((g) => {
      const gLo = (g.nameLo || g.name || '').trim();
      const rawGEn = (g.name || '').trim();
      const gEn =
        rawGEn && !hasLaoScript(rawGEn)
          ? rawGEn
          : autoSuggestEnFromLo(gLo) || rawGEn || gLo;

      if (!g.options || g.options.length === 0) {
        rows.push([
          rowNo++,
          gLo,
          gEn,
          g.required ? 'true' : 'false',
          g.multiSelect ? 'true' : 'false',
          '',
          '',
          0,
        ]);
        return;
      }

      g.options.forEach((opt) => {
        const oLo = (opt.nameLo || opt.name || '').trim();
        const rawOEn = (opt.name || '').trim();
        const oEn =
          rawOEn && !hasLaoScript(rawOEn)
            ? rawOEn
            : autoSuggestEnFromLo(oLo) || rawOEn || oLo;

        rows.push([
          rowNo++,
          gLo,
          gEn,
          g.required ? 'true' : 'false',
          g.multiSelect ? 'true' : 'false',
          oLo,
          oEn,
          Number(opt.priceDelta ?? 0) || 0,
        ]);
      });
    });
    downloadExcel(
      `modifiers_${new Date().toISOString().slice(0, 10)}.xlsx`,
      'Modifiers',
      headers,
      rows,
      {
        colWidths: [14, 28, 28, 28, 30, 28, 28, 26],
        numberCols: [0, 7],
      }
    );
  };

  const handleDownloadModifiersTemplate = () => {
    const headers = [
      'ລຳດັບ / No.',
      'ຫົວຂໍ້ (ລາວ) / Group Title (LA)',
      'ຫົວຂໍ້ (ອັງກິດ) / Group Title (EN)',
      'ບັງຄັບເລືອກ / Required (true/false)',
      'ເລືອກໄດ້ຫຼາຍອັນ / Multi-Select (true/false)',
      'ຕົວເລືອກ (ລາວ) / Option Name (LA)',
      'ຕົວເລືອກ (ອັງກິດ) / Option Name (EN)',
      'ລາຄາເພີ່ມ (₭) / Extra Price (LAK)',
    ];
    const rows = [
      [1, 'ຂະໜາດຈອກ', 'Cup Size', 'true', 'false', 'ນ້ອຍ (S)', 'Small (S)', 0],
      [2, 'ຂະໜາດຈອກ', 'Cup Size', 'true', 'false', 'ກາງ (M)', 'Medium (M)', 5000],
      [3, 'ຂະໜາດຈອກ', 'Cup Size', 'true', 'false', 'ໃຫຍ່ (L)', 'Large (L)', 10000],
      [4, 'ລະດັບຄວາມຫວານ', 'Sweetness', 'true', 'false', 'ບໍ່ຫວານ 0%', '0% No Sugar', 0],
      [5, 'ລະດັບຄວາມຫວານ', 'Sweetness', 'true', 'false', 'ຫວານໜ້ອຍ 25%', '25% Less Sweet', 0],
      [6, 'ລະດັບຄວາມຫວານ', 'Sweetness', 'true', 'false', 'ຫວານກາງ 50%', '50% Half Sweet', 0],
      [7, 'ລະດັບຄວາມຫວານ', 'Sweetness', 'true', 'false', 'ຫວານປົກກະຕິ 100%', '100% Normal', 0],
      [8, 'ເພີ່ມພິເສດ', 'Add-ons / Extras', 'false', 'true', 'ເພີ່ມຊັອດກາເຟ', 'Extra Espresso Shot', 10000],
      [9, 'ເພີ່ມພິເສດ', 'Add-ons / Extras', 'false', 'true', 'ເພີ່ມໄຂ່ມຸກ', 'Boba Pearls', 8000],
    ];
    downloadExcel('modifiers_import_template.xlsx', 'Modifiers', headers, rows, {
      colWidths: [14, 28, 28, 28, 30, 28, 28, 26],
      numberCols: [0, 7],
    });
  };

  const handleModCsvPick = async (file: File | undefined) => {
    if (!file) return;
    setModCsvFileName(file.name);
    const { rows } = await parseSpreadsheetFile(file);
    const parseBool = (v: string | undefined, def: boolean) => {
      if (!v) return def;
      const l = v.trim().toLowerCase();
      if (
        l === 'false' ||
        l === '0' ||
        l === 'no' ||
        l === 'n' ||
        l === 'ບໍ່' ||
        l === 'ບໍ່ບັງຄັບ' ||
        l === 'ບໍ່ໄດ້'
      ) {
        return false;
      }
      if (
        l === 'true' ||
        l === '1' ||
        l === 'yes' ||
        l === 'y' ||
        l === 'ແມ່ນ' ||
        l === 'ບັງຄັບ' ||
        l === 'ໄດ້'
      ) {
        return true;
      }
      return def;
    };

    const pickVal = (
      row: Record<string, string>,
      exactKeys: string[],
      predicate?: (key: string) => boolean
    ): string => {
      for (const k of exactKeys) {
        if (row[k] !== undefined && row[k] !== '') return row[k];
      }
      if (predicate) {
        for (const [k, v] of Object.entries(row)) {
          if (v !== '' && predicate(k)) return v;
        }
      }
      return '';
    };

    const groupedMap = new Map<
      string,
      {
        nameLo: string;
        name: string;
        required: boolean;
        multiSelect: boolean;
        options: Array<{ nameLo: string; name: string; priceDelta: number }>;
      }
    >();

    let lastGroup: { nameLo: string; name: string; required: boolean; multiSelect: boolean } | null =
      null;

    rows.forEach((r) => {
      const rawGroupLo = pickVal(
        r,
        [
          'ຫົວຂໍ້(ລາວ)/grouptitle(la)',
          'groupnamelo',
          'group_name_lo',
          'namelo',
          'name_lo',
          'ຊື່ກຸ່ມ',
          'ກຸ່ມ',
          'group',
        ],
        (k) =>
          (k.includes('ຫົວຂໍ້') && k.includes('ລາວ')) ||
          (k.includes('grouptitle') && k.includes('(la)')) ||
          (k.includes('groupname') && k.includes('lo'))
      );
      const rawGroupEn = pickVal(
        r,
        [
          'ຫົວຂໍ້(ອັງກິດ)/grouptitle(en)',
          'groupnameen',
          'groupname',
          'group_name_en',
          'nameen',
          'name_en',
          'name',
        ],
        (k) =>
          (k.includes('ຫົວຂໍ້') && k.includes('ອັງກິດ')) ||
          (k.includes('grouptitle') && k.includes('(en)')) ||
          (k.includes('groupname') && k.includes('en'))
      );

      const rawOptLo = pickVal(
        r,
        [
          'ຕົວເລືອກ(ລາວ)/optionname(la)',
          'optionnamelo',
          'option_name_lo',
          'optionlo',
          'option_lo',
          'ຕົວເລືອກ',
          'option',
        ],
        (k) =>
          (k.includes('ຕົວເລືອກ') && k.includes('ລາວ')) ||
          (k.includes('optionname') && k.includes('(la)')) ||
          (k.includes('optionname') && k.includes('lo'))
      );
      const rawOptEn = pickVal(
        r,
        [
          'ຕົວເລືອກ(ອັງກິດ)/optionname(en)',
          'optionnameen',
          'optionname',
          'option_name_en',
          'optionen',
          'option_en',
        ],
        (k) =>
          (k.includes('ຕົວເລືອກ') && k.includes('ອັງກິດ')) ||
          (k.includes('optionname') && k.includes('(en)')) ||
          (k.includes('optionname') && k.includes('en'))
      );

      let gLo = (rawGroupLo || rawGroupEn).trim();
      let gEn = (rawGroupEn || autoSuggestEnFromLo(gLo) || gLo).trim();

      const reqStr = pickVal(
        r,
        ['ບັງຄັບເລືອກ/required(true/false)', 'required', 'ບັງຄັບ'],
        (k) => k.includes('required') || k.includes('ບັງຄັບ')
      );
      const multiStr = pickVal(
        r,
        ['ເລືອກໄດ້ຫຼາຍອັນ/multi-select(true/false)', 'multiselect', 'multi_select', 'ຫຼາຍອັນ'],
        (k) => k.includes('multiselect') || k.includes('multi-select') || k.includes('ຫຼາຍອັນ')
      );

      let req = parseBool(reqStr, false);
      let multi = parseBool(multiStr, false);

      if (!gLo && !gEn && (rawOptLo || rawOptEn) && lastGroup) {
        gLo = lastGroup.nameLo;
        gEn = lastGroup.name;
        req = reqStr ? req : lastGroup.required;
        multi = multiStr ? multi : lastGroup.multiSelect;
      }

      if (!gLo && !gEn) return;
      lastGroup = { nameLo: gLo, name: gEn, required: req, multiSelect: multi };

      const key = (gLo || gEn).toLowerCase();
      let groupEntry = groupedMap.get(key);
      if (!groupEntry) {
        groupEntry = {
          nameLo: gLo,
          name: gEn,
          required: req,
          multiSelect: multi,
          options: [],
        };
        groupedMap.set(key, groupEntry);
      } else {
        if (!groupEntry.name && gEn) groupEntry.name = gEn;
        groupEntry.required = groupEntry.required || req;
        groupEntry.multiSelect = groupEntry.multiSelect || multi;
      }

      const oLo = (rawOptLo || rawOptEn).trim();
      const oEn = (rawOptEn || autoSuggestEnFromLo(oLo) || oLo).trim();
      if (!oLo && !oEn) return;

      const priceRaw = pickVal(
        r,
        ['ລາຄາເພີ່ມ(₭)/extraprice(lak)', 'pricedelta', 'price_delta', 'price', 'ລາຄາເພີ່ມ'],
        (k) => k.includes('extraprice') || k.includes('pricedelta') || k.includes('ລາຄາເພີ່ມ')
      );
      const cleanedPrice = priceRaw.replace(/[^\d.-]/g, '').trim();
      const priceDelta = Math.max(0, Number(cleanedPrice) || 0);

      const existsOpt = groupEntry.options.some(
        (o) => o.nameLo.toLowerCase() === oLo.toLowerCase() && o.name.toLowerCase() === oEn.toLowerCase()
      );
      if (!existsOpt) {
        groupEntry.options.push({
          nameLo: oLo,
          name: oEn,
          priceDelta,
        });
      }
    });

    setModCsvGroups(Array.from(groupedMap.values()));
  };

  const handleConfirmModCsvImport = async () => {
    if (modCsvGroups.length === 0) return;
    setModCsvImporting(true);
    try {
      const res = await importModifierGroupsCsv(modCsvGroups, modCsvMode);
      setModCsvOpen(false);
      setModCsvGroups([]);
      setModCsvFileName('');
      showNotice(
        tr(
          language,
          `ນຳເຂົ້າຕົວເລືອກປັບແຕ່ງສຳເລັດ: ເພີ່ມໃໝ່ ${res.created} · ອັບເດດ ${res.updated} · ຂ້າມ ${res.skipped}`,
          `Modifiers imported: ${res.created} created, ${res.updated} updated, ${res.skipped} skipped`
        )
      );
    } catch {
      showNotice(
        tr(language, 'ນຳເຂົ້າຕົວເລືອກບໍ່ສຳເລັດ — ກະລຸນາກວດສອບສິດ', 'Failed to import modifiers.'),
        'error'
      );
    } finally {
      setModCsvImporting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirm) return;
    try {
      if (deleteConfirm.kind === 'product') await deleteProduct(deleteConfirm.item.id);
      else if (deleteConfirm.kind === 'category') await deleteCategory(deleteConfirm.item.id);
      else await deleteModifierGroup(deleteConfirm.item.id);
      setDeleteConfirm(null);
      showNotice(tr(language, 'ລົບຂໍ້ມູນສຳເລັດ!', 'Deleted!'));
    } catch (err) {
      setDeleteConfirm(null);
      const msg = err instanceof Error ? err.message : String(err);
      const isPerm = msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied');
      showNotice(
        isPerm
          ? tr(language, 'ບໍ່ມີສິດລົບລາຍການນີ້ — ກະລຸນາຕິດຕໍ່ເຈົ້າຂອງຮ້ານ', 'Missing permission to delete this item.')
          : tr(language, 'ລົບຂໍ້ມູນບໍ່ສຳເລັດ', 'Failed to delete item.'),
        'error'
      );
    }
  };

  return (
    <div className="space-y-4">
      {notice && (
        <div
          className={`px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2 ${
            notice.tone === 'error' ? 'bg-red-700 text-white' : 'bg-[#14532D] text-white'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice.msg}</span>
        </div>
      )}

      {/* Top Sub-tabs & Actions */}
      <div className="bg-white border border-[#E5DFD3] rounded-2xl p-3.5 flex flex-nowrap items-center justify-between gap-2 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSubTab('list')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'list'
                ? 'bg-[#14532D] text-white border-[#14532D]'
                : 'bg-[#FAF7F2] text-[#4B554E] border-[#E5DFD3]'
            }`}
          >
            <ListOrdered className="w-3.5 h-3.5" />
            {tr(language, `ລາຍການເມນູ (${products.length})`, `Menu List (${products.length})`)}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('manage')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'manage'
                ? 'bg-[#14532D] text-white border-[#14532D]'
                : 'bg-[#FAF7F2] text-[#4B554E] border-[#E5DFD3]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            {tr(
              language,
              `ໝວດໝູ່ (${categories.length}) & ຕົວເລືອກ (${modifierGroups.length})`,
              `Categories (${categories.length}) & Modifiers (${modifierGroups.length})`
            )}
          </button>
        </div>

        <div className="flex flex-nowrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportMenuCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white text-xs font-bold text-[#3E4740] hover:bg-[#FAF7F2] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            CSV Export
          </button>
          {canEdit && (
            <>
              {missingRecipesCount > 0 && (
                <button
                  type="button"
                  disabled={generatingRecipes}
                  onClick={() => void handleAutoGenMissing()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-300 bg-amber-50 text-xs font-bold text-[#92400E] hover:bg-amber-100 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {generatingRecipes
                    ? tr(language, 'ກຳລັງສ້າງສູດ...', 'Generating...')
                    : tr(
                        language,
                        `ສ້າງສູດໂອໂຕ (${missingRecipesCount})`,
                        `Auto-Recipes (${missingRecipesCount})`
                      )}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setCsvRows([]);
                  setCsvFileName('');
                  setCsvOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white text-xs font-bold text-[#B45309] hover:bg-[#FAF7F2] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                CSV Import
              </button>
            </>
          )}
          {canCreate && (
            <button
              type="button"
              onClick={() => openNewProduct()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#114224] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {tr(language, 'ເພີ່ມເມນູໃໝ່', 'Add Menu Item')}
            </button>
          )}
        </div>
      </div>

      {subTab === 'list' ? (
        <div className="space-y-4">
          {/* Search & Horizontal Wheel Category Strip (stacked below search) */}
          <div className="flex flex-col gap-2.5">
            <div className="relative w-full sm:max-w-sm">
              <Search className="w-4 h-4 text-[#6B756D] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tr(language, 'ຄົ້ນຫາຊື່ເມນູ / SKU...', 'Search menu...')}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E5DFD3] bg-white text-xs"
              />
            </div>
            <HorizontalScrollStrip className="flex items-center gap-2 py-0.5 w-full">
              <button
                type="button"
                onClick={() => setCatFilter('all')}
                className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold border whitespace-nowrap transition cursor-pointer ${
                  catFilter === 'all'
                    ? 'bg-[#14532D] text-white border-[#14532D]'
                    : 'bg-white text-[#4B554E] border-[#E5DFD3] hover:bg-[#EFE9DD]'
                }`}
              >
                {tr(language, `ທັງໝົດ (${products.length})`, `All (${products.length})`)}
              </button>
              {sortedCategories.map((c) => {
                const cnt = products.filter((p) => p.categoryId === c.id).length;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCatFilter(c.id)}
                    className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold border whitespace-nowrap transition cursor-pointer ${
                      catFilter === c.id
                        ? 'bg-[#14532D] text-white border-[#14532D]'
                        : 'bg-white text-[#4B554E] border-[#E5DFD3] hover:bg-[#EFE9DD]'
                    }`}
                  >
                    {language === 'lo' ? c.nameLo : c.name} ({cnt})
                  </button>
                );
              })}
            </HorizontalScrollStrip>
          </div>

          {/* Numbered Vertical List Grouped by Category */}
          {groupedProducts.length === 0 ? (
            <div className="bg-white border border-[#E5DFD3] rounded-2xl p-10 text-center text-sm text-[#6B756D]">
              {tr(language, 'ບໍ່ພົບລາຍການເມນູ', 'No menu items found')}
            </div>
          ) : (
            <div className="space-y-4">
              {groupedProducts.map(({ category, items }) => (
                <div
                  key={category?.id || 'uncategorized'}
                  className="bg-white border border-[#E5DFD3] rounded-2xl overflow-hidden"
                >
                  <div className="px-4 py-2.5 bg-[#FAF7F2] border-b border-[#E5DFD3] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-bold text-sm text-[#14532D] truncate">
                        {category
                          ? language === 'lo'
                            ? category.nameLo
                            : category.name
                          : tr(language, 'ຍັງບໍ່ມີໝວດໝູ່', 'Uncategorized')}
                      </span>
                      <span className="font-mono-num text-[11px] font-semibold px-2 py-0.5 rounded bg-white border border-[#E5DFD3] text-[#5C665E]">
                        {items.length} {tr(language, 'ເມນູ', 'items')}
                      </span>
                    </div>
                    {canEdit && category && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openNewProduct(category.id)}
                          className="text-[11px] font-bold text-[#14532D] hover:underline px-2 py-1 cursor-pointer"
                        >
                          + {tr(language, 'ເພີ່ມໃນໝວດນີ້', 'Add here')}
                        </button>
                        <button
                          type="button"
                          onClick={() => openCategoryModal(category)}
                          className="p-1 rounded-lg border border-[#E5DFD3] bg-white text-[#4B554E] hover:bg-[#EFE9DD] cursor-pointer"
                          title={tr(language, 'ແກ້ໄຂໝວດໝູ່', 'Edit category')}
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>

                  {items.length === 0 ? (
                    <div className="py-5 text-center text-xs text-[#6B756D]">
                      {tr(language, 'ຍັງບໍ່ມີເມນູໃນໝວດໝູ່ນີ້', 'No items in this category yet')}
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[780px] border-collapse text-left">
                        <thead>
                          <tr className="bg-[#FAF7F2]/70 border-b border-[#E5DFD3] text-[11px] font-bold text-[#5C665E]">
                            <th className="py-2 pl-4 pr-2 w-10 text-right">#</th>
                            <th className="py-2 px-2">{tr(language, 'ລາຍການເມນູ', 'Menu Item')}</th>
                            <th className="py-2 px-3 text-right whitespace-nowrap w-28">
                              {tr(language, 'ລາຄາຂາຍ', 'Price')}
                            </th>
                            <th className="py-2 px-3 text-right whitespace-nowrap w-28">
                              {tr(language, 'ຕົ້ນທຶນ', 'Cost')}
                            </th>
                            <th className="py-2 px-3 text-right whitespace-nowrap w-32">
                              {tr(language, 'ກຳໄລຂັ້ນຕົ້ນ', 'Gross Profit')}
                            </th>
                            <th className="py-2 px-2 text-center whitespace-nowrap w-24">
                              {tr(language, 'ຂາຍອອນລາຍ', 'Online')}
                            </th>
                            <th className="py-2 px-2 text-center whitespace-nowrap w-24">
                              {tr(language, 'ສະຖານະ', 'Status')}
                            </th>
                            <th className="py-2 pl-2 pr-4 text-right whitespace-nowrap w-32">
                              {tr(language, 'ຈັດການ', 'Actions')}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F0EAE0]">
                          {items.map((p, idx) => {
                            const modLabels = (p.modifierGroupIds || [])
                              .map((id) => modifierGroups.find((g) => g.id === id))
                              .filter(Boolean)
                              .map((g) => (language === 'lo' ? g!.nameLo : g!.name));
                            const priceVal = Number(p.price) || 0;
                            const costVal = Number(p.cost) || 0;
                            const grossProfit = priceVal - costVal;
                            const marginPct = priceVal > 0 ? (grossProfit / priceVal) * 100 : 0;
                            const onlineBusy = togglingKey === `${p.id}_showOnline`;
                            const activeBusy = togglingKey === `${p.id}_isActive`;

                            return (
                              <tr
                                key={p.id}
                                className={`hover:bg-[#FAF7F2]/60 transition ${
                                  !p.isActive ? 'opacity-60 bg-[#FAF7F2]/30' : ''
                                }`}
                              >
                                <td className="py-2.5 pl-4 pr-2 text-right font-mono-num text-xs font-bold text-[#6B756D] align-middle">
                                  {idx + 1}.
                                </td>
                                <td className="py-2.5 px-2 align-middle">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <div className="w-10 h-10 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] overflow-hidden shrink-0">
                                      {p.imageUrl ? (
                                        <img
                                          src={p.imageUrl}
                                          alt={p.name}
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        <div className="w-full h-full flex items-center justify-center text-[#B8AF9E]">
                                          <Coffee className="w-4 h-4" />
                                        </div>
                                      )}
                                    </div>
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="font-bold text-sm text-[#1A241E] truncate max-w-[240px]">
                                          {language === 'lo' ? p.nameLo : p.name}
                                        </span>
                                        <span className="font-mono-num text-[10px] text-[#6B756D]">
                                          {p.sku}
                                        </span>
                                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[#E5DFD3] text-[#14532D]">
                                          {STATION_LABELS[p.station][language]}
                                        </span>
                                      </div>
                                      {modLabels.length > 0 && (
                                        <div className="text-[11px] text-[#6B756D] truncate max-w-[300px] mt-0.5">
                                          {tr(language, 'ຕົວເລືອກ:', 'Options:')} {modLabels.join(' · ')}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap">
                                  <span className="font-mono-num text-sm font-bold text-[#14532D]">
                                    {formatDisp(priceVal)}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap">
                                  <span className="font-mono-num text-xs font-semibold text-[#4B554E]">
                                    {formatDisp(costVal)}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-right align-middle whitespace-nowrap">
                                  <div
                                    className={`font-mono-num text-xs font-bold ${
                                      grossProfit > 0
                                        ? 'text-emerald-700'
                                        : grossProfit < 0
                                          ? 'text-red-600'
                                          : 'text-[#6B756D]'
                                    }`}
                                  >
                                    {grossProfit > 0 ? '+' : ''}
                                    {formatDisp(grossProfit)}
                                  </div>
                                  <div className="font-mono-num text-[10px] text-[#6B756D]">
                                    {priceVal > 0 ? `${marginPct.toFixed(1)}%` : '0.0%'}
                                  </div>
                                </td>
                                <td className="py-2.5 px-2 text-center align-middle whitespace-nowrap">
                                  <button
                                    type="button"
                                    disabled={!canEdit || onlineBusy}
                                    onClick={() => void handleQuickToggle(p, 'showOnline')}
                                    title={
                                      canEdit
                                        ? tr(language, 'ກົດເພື່ອປ່ຽນການຂາຍອອນລາຍ', 'Click to toggle online')
                                        : undefined
                                    }
                                    className={`inline-flex items-center justify-center min-w-[66px] px-2 py-1 rounded-lg border text-[11px] font-bold transition ${
                                      p.showOnline
                                        ? 'bg-emerald-50 border-emerald-200 text-[#14532D]'
                                        : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#6B756D]'
                                    } ${
                                      canEdit
                                        ? 'hover:brightness-95 cursor-pointer disabled:opacity-50'
                                        : 'cursor-default'
                                    }`}
                                  >
                                    {onlineBusy
                                      ? '...'
                                      : p.showOnline
                                        ? tr(language, 'ເປີດ', 'On')
                                        : tr(language, 'ປິດ', 'Off')}
                                  </button>
                                </td>
                                <td className="py-2.5 px-2 text-center align-middle whitespace-nowrap">
                                  <button
                                    type="button"
                                    disabled={!canEdit || activeBusy}
                                    onClick={() => void handleQuickToggle(p, 'isActive')}
                                    title={
                                      canEdit
                                        ? tr(language, 'ກົດເພື່ອປ່ຽນສະຖານະຂາຍ', 'Click to toggle status')
                                        : undefined
                                    }
                                    className={`inline-flex items-center justify-center min-w-[74px] px-2 py-1 rounded-lg border text-[11px] font-bold transition ${
                                      p.isActive
                                        ? 'bg-[#14532D] border-[#14532D] text-white'
                                        : 'bg-red-50 border-red-200 text-red-700'
                                    } ${
                                      canEdit
                                        ? 'hover:brightness-95 cursor-pointer disabled:opacity-50'
                                        : 'cursor-default'
                                    }`}
                                  >
                                    {activeBusy
                                      ? '...'
                                      : p.isActive
                                        ? tr(language, 'ພ້ອມຂາຍ', 'Active')
                                        : tr(language, 'ປິດຂາຍ', 'Off')}
                                  </button>
                                </td>
                                <td className="py-2.5 pl-2 pr-4 text-right align-middle whitespace-nowrap">
                                  <div className="inline-flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => onOpenRecipe(p.id)}
                                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-amber-200 bg-amber-50 text-[11px] font-bold text-[#B45309] hover:bg-amber-100 cursor-pointer"
                                      title={tr(language, 'ຄູ່ມືສູດ', 'Visual Guide')}
                                    >
                                      <BookOpen className="w-3.5 h-3.5" />
                                      <span>
                                        {tr(language, 'ສູດ', 'Guide')}
                                      </span>
                                    </button>
                                    {canEdit && (
                                      <button
                                        type="button"
                                        onClick={() => openEditProduct(p)}
                                        className="p-1.5 rounded-lg border border-[#E5DFD3] bg-white hover:bg-[#FAF7F2] cursor-pointer"
                                        title={tr(language, 'ແກ້ໄຂ', 'Edit')}
                                      >
                                        <Edit2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    {canDelete && (
                                      <button
                                        type="button"
                                        onClick={() => setDeleteConfirm({ kind: 'product', item: p })}
                                        className="p-1.5 rounded-lg border border-[#E5DFD3] bg-white text-red-600 hover:bg-red-50 cursor-pointer"
                                        title={tr(language, 'ລົບ', 'Delete')}
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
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
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Categories & Modifiers Manager */
        <div className="grid grid-cols-2 gap-5">
          {/* Categories Card */}
          <div className="bg-white border border-[#E5DFD3] rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-base text-[#1A241E]">
                <FolderKanban className="w-5 h-5 text-[#14532D]" />
                {tr(language, 'ໝວດໝູ່ເມນູ', 'Menu Categories')} ({sortedCategories.length})
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => openCategoryModal()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#14532D] text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {tr(language, 'ເພີ່ມໝວດໝູ່', 'Add Category')}
                </button>
              )}
            </div>

            <div className="divide-y divide-[#F0EAE0]">
              {sortedCategories.map((c, idx) => {
                const cnt = products.filter((p) => p.categoryId === c.id).length;
                return (
                  <div key={c.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono-num font-bold text-[#6B756D] w-5 text-right">{idx + 1}.</span>
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-[#1A241E] truncate">
                          {c.nameLo} <span className="text-xs font-normal text-[#6B756D]">({c.name})</span>
                        </div>
                        <div className="text-[11px] text-[#6B756D]">
                          {cnt} {tr(language, 'ເມນູ', 'items')} ·{' '}
                          {c.isActive ? tr(language, 'ເປີດໃຊ້', 'Active') : tr(language, 'ປິດ', 'Hidden')}
                        </div>
                      </div>
                    </div>
                    {canEdit && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => void moveCategoryOrder(idx, -1)}
                          className="p-1 rounded border border-[#E5DFD3] disabled:opacity-30 hover:bg-[#FAF7F2] cursor-pointer"
                          title={tr(language, 'ເລື່ອນຂຶ້ນ', 'Move up')}
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === sortedCategories.length - 1}
                          onClick={() => void moveCategoryOrder(idx, 1)}
                          className="p-1 rounded border border-[#E5DFD3] disabled:opacity-30 hover:bg-[#FAF7F2] cursor-pointer"
                          title={tr(language, 'ເລື່ອນລົງ', 'Move down')}
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openCategoryModal(c)}
                          className="p-1.5 rounded border border-[#E5DFD3] hover:bg-[#FAF7F2] cursor-pointer"
                          title={tr(language, 'ແກ້ໄຂ', 'Edit')}
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setDeleteConfirm({ kind: 'category', item: c })}
                            className="p-1.5 rounded border border-[#E5DFD3] text-red-600 hover:bg-red-50 cursor-pointer"
                            title={tr(language, 'ລົບ', 'Delete')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Modifiers Card */}
          <div className="bg-white border border-[#E5DFD3] rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-base text-[#1A241E]">
                <SlidersHorizontal className="w-5 h-5 text-[#B45309]" />
                {tr(language, 'ຕົວເລືອກປັບແຕ່ງ (Modifiers)', 'Modifier Groups')} ({modifierGroups.length})
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleExportModifiersCsv}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#E5DFD3] bg-white text-xs font-bold text-[#3E4740] hover:bg-[#FAF7F2] cursor-pointer"
                  title={tr(language, 'ສົ່ງອອກ Excel (.xlsx) ແຍກຄໍລຳ ລາວ + ອັງກິດ', 'Export Modifiers to Excel (.xlsx) with LA + EN columns')}
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Excel
                </button>
                {canCreate && (
                  <button
                    type="button"
                    onClick={() => {
                      setModCsvGroups([]);
                      setModCsvFileName('');
                      setModCsvOpen(true);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#E5DFD3] bg-white text-xs font-bold text-[#14532D] hover:bg-[#FAF7F2] cursor-pointer"
                    title={tr(language, 'ນຳເຂົ້າຈາກ Excel (.xlsx) ຫຼື CSV (ລາວ + ອັງກິດ)', 'Import Modifiers from Excel (.xlsx) or CSV (LA + EN)')}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Import
                  </button>
                )}
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => openModifierModal()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#14532D] text-white text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {tr(language, 'ສ້າງຕົວເລືອກ', 'Add Group')}
                  </button>
                )}
              </div>
            </div>

            {canEdit && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-[#6B756D] font-semibold mr-1">
                  {tr(language, 'ເພີ່ມດ່ວນ:', 'Quick presets:')}
                </span>
                {QUICK_MOD_PRESETS.map((preset) => (
                  <button
                    key={preset.labelEn}
                    type="button"
                    onClick={async () => {
                      await saveModifierGroup(preset.group);
                      showNotice(
                        tr(language, `ເພີ່ມ "${preset.labelLo}" ສຳເລັດ!`, `Added "${preset.labelEn}"!`)
                      );
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] hover:bg-[#EFE9DD] font-semibold text-[#3E4740] cursor-pointer"
                  >
                    <Flame className="w-3 h-3 text-[#B45309]" />
                    + {language === 'lo' ? preset.labelLo : preset.labelEn}
                  </button>
                ))}
              </div>
            )}

            {modifierGroups.length === 0 ? (
              <p className="text-xs text-[#6B756D] py-6 text-center">
                {tr(language, 'ຍັງບໍ່ມີຕົວເລືອກປັບແຕ່ງ', 'No modifier groups yet')}
              </p>
            ) : (
              <div className="space-y-2.5">
                {modifierGroups.map((g, idx) => (
                  <div key={g.id} className="p-3 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-sm text-[#1A241E]">
                          {idx + 1}. {language === 'lo' ? g.nameLo : g.name}
                        </div>
                        <div className="text-[11px] text-[#6B756D]">
                          {g.required ? tr(language, 'ບັງຄັບເລືອກ', 'Required') : tr(language, 'ບໍ່ບັງຄັບ', 'Optional')} ·{' '}
                          {g.multiSelect
                            ? tr(language, 'ເລືອກໄດ້ຫຼາຍອັນ', 'Multi-select')
                            : tr(language, 'ເລືອກໄດ້ 1 ອັນ', 'Single-select')}
                        </div>
                      </div>
                      {canEdit && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openModifierModal(g)}
                            className="p-1.5 rounded-lg border border-[#E5DFD3] bg-white hover:bg-[#EFE9DD] cursor-pointer"
                            title={tr(language, 'ແກ້ໄຂ', 'Edit')}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleteConfirm({ kind: 'modifier', item: g })}
                              className="p-1.5 rounded-lg border border-[#E5DFD3] bg-white text-red-600 hover:bg-red-50 cursor-pointer"
                              title={tr(language, 'ລົບ', 'Delete')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {g.options.map((o) => (
                        <span
                          key={o.id}
                          className="px-2 py-0.5 rounded-md bg-white border border-[#E5DFD3] text-[11px] text-[#3E4740]"
                        >
                          {language === 'lo' ? o.nameLo : o.name}
                          {o.priceDelta > 0 && (
                            <span className="font-mono-num text-[#B45309] font-semibold ml-1">
                              +{formatDisp(o.priceDelta)}
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add / Edit Menu Product Modal */}
      <DraggableModal
        open={prodModalOpen}
        onClose={() => setProdModalOpen(false)}
        storageKey="menu_product_modal"
        title={editProd ? tr(language, 'ແກ້ໄຂເມນູ', 'Edit Menu Item') : tr(language, 'ເພີ່ມເມນູໃໝ່', 'Add Menu Item')}
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSaveProduct} className="space-y-3.5">
          {/* File Browser Photo Picker (no URL text input) */}
          <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] flex flex-wrap items-center gap-3.5">
            <div className="w-20 h-20 rounded-xl bg-white border border-[#E5DFD3] overflow-hidden shrink-0 flex items-center justify-center">
              {imageUrl ? (
                <img src={imageUrl} alt={nameLo || name} className="w-full h-full object-cover" />
              ) : (
                <Coffee className="w-6 h-6 text-[#B8AF9E]" />
              )}
            </div>
            <div className="flex-1 min-w-[200px] space-y-2">
              <input
                ref={imgFileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  void handleImagePick(f);
                }}
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={uploadingImg}
                  onClick={() => imgFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14532D] text-white text-xs font-bold hover:bg-[#114224] cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {uploadingImg
                    ? tr(language, 'ກຳລັງຍໍ້ຮູບ...', 'Compressing...')
                    : tr(language, 'ເລືອກຮູບຈາກເຄື່ອງ', 'Browse Image')}
                </button>
                {imageUrl && (
                  <button
                    type="button"
                    onClick={() => setImageUrl('')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-white text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    {tr(language, 'ລ້າງຮູບ', 'Clear')}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-[#6B756D]">{tr(language, 'ຮູບຕົວຢ່າງ:', 'Presets:')}</span>
                {PRESET_PHOTOS.map((pr) => (
                  <button
                    key={pr.labelEn}
                    type="button"
                    onClick={() => setImageUrl(pr.src)}
                    className={`px-2 py-0.5 rounded border cursor-pointer ${
                      imageUrl === pr.src
                        ? 'border-[#14532D] bg-[#14532D]/10 text-[#14532D] font-bold'
                        : 'border-[#E5DFD3] bg-white text-[#4B554E]'
                    }`}
                  >
                    {language === 'lo' ? pr.labelLo : pr.labelEn}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">SKU *</label>
              <input
                required
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ໝວດໝູ່', 'Category')}</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-xs bg-white"
              >
                {sortedCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {language === 'lo' ? c.nameLo : c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ສະເຕຊັນ', 'Station')}</label>
              <select
                value={station}
                onChange={(e) => setStation(e.target.value as StationType)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-xs bg-white"
              >
                <option value="bar">{STATION_LABELS.bar[language]}</option>
                <option value="kitchen">{STATION_LABELS.kitchen[language]}</option>
                <option value="dessert">{STATION_LABELS.dessert[language]}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ຊື່ເມນູ (ລາວ) *', 'Name (Lao) *')}</label>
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
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ຊື່ເມນູ (EN · ອັດຕະໂນມັດ)', 'Name (EN · auto)')}</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm bg-[#FAF7F2]"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ລາຄາຂາຍ', 'Price')}</label>
              <FormattedNumberInput
                value={price}
                onChange={setPrice}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ຕົ້ນທຶນຄາດຄະເນ', 'Est. Cost')}</label>
              <FormattedNumberInput
                value={cost}
                onChange={setCost}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ເວລາກຽມ (ນາທີ)', 'Prep (min)')}</label>
              <FormattedNumberInput
                min={1}
                max={180}
                allowDecimal={false}
                value={prepMinutes}
                onChange={(v) => setPrepMinutes(Math.max(1, Math.round(v || 1)))}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">{tr(language, 'ລາຍລະອຽດສັ້ນ', 'Description')}</label>
            <input
              value={descLo}
              onChange={(e) => setDescLo(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-xs"
            />
          </div>

          {/* Customizable Modifiers inside Add/Edit Menu modal */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold">
                {tr(
                  language,
                  'ຕົວເລືອກປັບແຕ່ງ (ຂະໜາດຈອກ / ຄວາມຫວານ / ຄວາມເພັດ / ເພີ່ມພິເສດ)',
                  'Modifier Groups'
                )}
              </label>
              <button
                type="button"
                onClick={() => openModifierModal()}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#14532D] hover:underline cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                {tr(language, 'ເພີ່ມຕົວເລືອກໃໝ່', 'New Group')}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {modifierGroups.map((g) => {
                const checked = modIds.includes(g.id);
                return (
                  <div
                    key={g.id}
                    className={`inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-xl border text-xs ${
                      checked ? 'border-[#14532D] bg-[#14532D]/5 font-semibold' : 'border-[#E5DFD3] bg-white'
                    }`}
                  >
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setModIds((prev) =>
                            prev.includes(g.id) ? prev.filter((x) => x !== g.id) : [...prev, g.id]
                          )
                        }
                      />
                      <span>{language === 'lo' ? g.nameLo : g.name}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => openModifierModal(g)}
                      title={tr(language, 'ແກ້ໄຂກຸ່ມນີ້', 'Edit group')}
                      className="p-0.5 rounded hover:bg-[#EFE9DD] text-[#6B756D] cursor-pointer"
                    >
                      <Edit2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-5 pt-1 text-xs font-semibold">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={showOnline} onChange={(e) => setShowOnline(e.target.checked)} />
              {tr(language, 'ສະແດງໜ້າຮ້ານອອນລາຍ', 'Show Online')}
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
              {tr(language, 'ເປີດຂາຍ', 'Active')}
            </label>
          </div>

          {prodError && (
            <div className="px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-red-800 text-xs font-semibold">
              {prodError}
            </div>
          )}

          <button
            type="submit"
            disabled={uploadingImg || savingProd}
            className="w-full py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
          >
            {savingProd
              ? tr(language, 'ກຳລັງບັນທຶກ...', 'Saving...')
              : tr(language, 'ບັນທຶກເມນູ', 'Save Menu Item')}
          </button>
        </form>
      </DraggableModal>

      {/* Add / Edit Category Modal */}
      <DraggableModal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        storageKey="menu_category_modal"
        title={editCat ? tr(language, 'ແກ້ໄຂໝວດໝູ່', 'Edit Category') : tr(language, 'ເພີ່ມໝວດໝູ່ໃໝ່', 'New Category')}
        maxWidthClass="max-w-sm"
      >
        <form onSubmit={handleSaveCategory} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold mb-1">{tr(language, 'ຊື່ໝວດໝູ່ (ລາວ) *', 'Name (Lao) *')}</label>
            <input
              required
              value={catNameLo}
              onChange={(e) => {
                const nextLo = e.target.value;
                setCatName((curEn) => syncEnFromLo(catNameLo, nextLo, curEn));
                setCatNameLo(nextLo);
              }}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{tr(language, 'ຊື່ໝວດໝູ່ (EN · ອັດຕະໂນມັດ)', 'Name (EN · auto)')}</label>
            <input
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm bg-[#FAF7F2]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{tr(language, 'ລຳດັບການສະແດງ', 'Sort Order')}</label>
            <FormattedNumberInput
              min={1}
              allowDecimal={false}
              value={catSortOrder}
              onChange={(v) => setCatSortOrder(Math.max(1, Math.round(v || 1)))}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input type="checkbox" checked={catActive} onChange={(e) => setCatActive(e.target.checked)} />
            {tr(language, 'ເປີດສະແດງ', 'Active')}
          </label>
          <button type="submit" className="w-full py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-bold cursor-pointer">
            {tr(language, 'ບັນທຶກ', 'Save')}
          </button>
        </form>
      </DraggableModal>

      {/* Add / Edit Modifier Group Modal */}
      <DraggableModal
        open={modModalOpen}
        onClose={() => setModModalOpen(false)}
        storageKey="menu_modifier_modal"
        maxWidthClass="max-w-lg"
        title={
          editMod
            ? tr(language, 'ແກ້ໄຂຕົວເລືອກປັບແຕ່ງ', 'Edit Modifier Group')
            : tr(language, 'ສ້າງຕົວເລືອກປັບແຕ່ງໃໝ່', 'New Modifier Group')
        }
      >
        <form onSubmit={handleSaveModifier} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">
                {tr(language, 'ຊື່ກຸ່ມຕົວເລືອກ (ລາວ) *', 'Group Name (Lao) *')}
              </label>
              <input
                required
                value={modNameLo}
                onChange={(e) => {
                  const nextLo = e.target.value;
                  setModName((curEn) => syncEnFromLo(modNameLo, nextLo, curEn));
                  setModNameLo(nextLo);
                }}
                placeholder="ຕົວຢ່າງ: ລະດັບຄວາມເພັດ"
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                {tr(language, 'ຊື່ກຸ່ມຕົວເລືອກ (EN · ອັດຕະໂນມັດ)', 'Group Name (EN · auto)')}
              </label>
              <input
                value={modName}
                onChange={(e) => setModName(e.target.value)}
                placeholder="e.g. Spice Level"
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm bg-[#FAF7F2]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs font-semibold">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={modRequired} onChange={(e) => setModRequired(e.target.checked)} />
              {tr(language, 'ບັງຄັບເລືອກ (Required)', 'Required')}
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={modMulti} onChange={(e) => setModMulti(e.target.checked)} />
              {tr(language, 'ເລືອກໄດ້ຫຼາຍອັນ (Multi-select)', 'Multi-select')}
            </label>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-[#1A241E]">
                {tr(language, 'ລາຍການຍ່ອຍ & ລາຄາບວກເພີ່ມ', 'Options & Extra Price')}
              </label>
              <button
                type="button"
                onClick={() =>
                  setModOptions((prev) => [
                    ...prev,
                    { id: `opt_${Date.now()}_${prev.length}`, nameLo: '', name: '', priceDelta: 0 },
                  ])
                }
                className="inline-flex items-center gap-1 text-xs font-bold text-[#14532D] hover:underline cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {tr(language, 'ເພີ່ມແຖວ', 'Add Row')}
              </button>
            </div>

            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {modOptions.map((opt, idx) => (
                <div key={opt.id} className="grid grid-cols-12 gap-1.5 items-center">
                  <input
                    value={opt.nameLo}
                    onChange={(e) => {
                      const nextLo = e.target.value;
                      setModOptions((prev) =>
                        prev.map((x, i) =>
                          i === idx
                            ? { ...x, nameLo: nextLo, name: syncEnFromLo(x.nameLo, nextLo, x.name) }
                            : x
                        )
                      );
                    }}
                    placeholder={tr(language, 'ຊື່ລາວ (ເຊັ່ນ: ເຜັດໜ້ອຍ)', 'Lao label')}
                    className="col-span-5 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] text-xs"
                  />
                  <input
                    value={opt.name}
                    onChange={(e) =>
                      setModOptions((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x))
                      )
                    }
                    placeholder="EN"
                    className="col-span-3 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] text-xs bg-[#FAF7F2]"
                  />
                  <div className="col-span-3">
                    <FormattedNumberInput
                      value={opt.priceDelta}
                      onChange={(val) =>
                        setModOptions((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, priceDelta: val } : x))
                        )
                      }
                      className="w-full px-2 py-1.5 rounded-lg border border-[#E5DFD3] text-xs text-right font-mono-num"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setModOptions((prev) => prev.filter((_, i) => i !== idx))}
                    className="col-span-1 p-1 rounded text-red-600 hover:bg-red-50 flex justify-center cursor-pointer"
                    aria-label="Remove option"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            {editMod && canDelete && (
              <button
                type="button"
                onClick={() => {
                  setModModalOpen(false);
                  setDeleteConfirm({ kind: 'modifier', item: editMod });
                }}
                className="px-3.5 py-2.5 rounded-xl border border-red-200 text-red-600 text-xs font-bold hover:bg-red-50 cursor-pointer"
              >
                {tr(language, 'ລົບກຸ່ມນີ້', 'Delete')}
              </button>
            )}
            <button
              type="submit"
              className="flex-1 py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-bold cursor-pointer"
            >
              {tr(language, 'ບັນທຶກຕົວເລືອກ', 'Save Modifier Group')}
            </button>
          </div>
        </form>
      </DraggableModal>

      {/* CSV Import Modal */}
      <DraggableModal
        open={csvOpen}
        onClose={() => setCsvOpen(false)}
        storageKey="menu_csv_import"
        maxWidthClass="max-w-2xl"
        title={tr(language, 'ນຳເຂົ້າລາຍການເມນູ (CSV Import)', 'Import Menu from CSV')}
      >
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3]">
            <span className="text-[#4B554E]">
              {tr(
                language,
                'ນຳເຂົ້າເມນູຈຳນວນຫຼາຍຜ່ານໄຟລ໌ CSV (ສາມາດເພີ່ມຮູບພາບຕາມຫຼັງໄດ້)',
                'Bulk import menu items via UTF-8 CSV (add photos afterwards).'
              )}
            </span>
            <button
              type="button"
              onClick={handleDownloadMenuTemplate}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-[#E5DFD3] font-bold text-[#14532D] hover:bg-[#EFE9DD] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {tr(language, 'ແບບຟອມ CSV', 'Template')}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setCsvMode('upsert')}
              className={`p-2.5 rounded-xl border text-left cursor-pointer ${
                csvMode === 'upsert' ? 'border-[#14532D] bg-[#14532D]/5 font-bold text-[#14532D]' : 'border-[#E5DFD3]'
              }`}
            >
              <div>{tr(language, 'ເພີ່ມໃໝ່ + ອັບເດດ SKU ທີ່ຊ້ຳ', 'Add New & Update Matching SKU')}</div>
            </button>
            <button
              type="button"
              onClick={() => setCsvMode('add')}
              className={`p-2.5 rounded-xl border text-left cursor-pointer ${
                csvMode === 'add' ? 'border-[#B45309] bg-amber-50 font-bold text-[#B45309]' : 'border-[#E5DFD3]'
              }`}
            >
              <div>{tr(language, 'ເພີ່ມສະເພາະເມນູໃໝ່ (ຂ້າມ SKU ເກົ່າ)', 'Add New Only (Skip existing SKU)')}</div>
            </button>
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
                void handleCsvPick(f);
              }}
            />
            <button
              type="button"
              onClick={() => csvFileRef.current?.click()}
              className="w-full py-4 rounded-xl border-2 border-dashed border-[#D6CEC0] bg-[#FAF7F2] hover:border-[#14532D] text-[#3E4740] font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Upload className="w-4 h-4 text-[#14532D]" />
              {csvFileName || tr(language, 'ຄລິກເພື່ອເລືອກໄຟລ໌ .csv', 'Click to select .csv file')}
            </button>
          </div>

          {csvRows.length > 0 && (
            <div className="space-y-2">
              <div className="font-bold text-[#14532D]">
                {tr(language, `ພົບ ${csvRows.length} ເມນູພ້ອມນຳເຂົ້າ:`, `Ready to import ${csvRows.length} items:`)}
              </div>
              <div className="max-h-48 overflow-y-auto border border-[#E5DFD3] rounded-xl">
                <table className="w-full text-[11px] text-left">
                  <thead className="bg-[#FAF7F2] border-b border-[#E5DFD3]">
                    <tr>
                      <th className="px-2 py-1.5">#</th>
                      <th className="px-2 py-1.5">SKU</th>
                      <th className="px-2 py-1.5">{tr(language, 'ຊື່ເມນູ', 'Name')}</th>
                      <th className="px-2 py-1.5">{tr(language, 'ໝວດ', 'Category')}</th>
                      <th className="px-2 py-1.5 text-right">{tr(language, 'ລາຄາ', 'Price')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0EAE0]">
                    {csvRows.slice(0, 30).map((r, i) => (
                      <tr key={i}>
                        <td className="px-2 py-1 font-mono-num">{i + 1}</td>
                        <td className="px-2 py-1 font-mono-num">{r.sku || 'Auto'}</td>
                        <td className="px-2 py-1 font-semibold">{r.nameLo}</td>
                        <td className="px-2 py-1">{r.categoryName || 'Default'}</td>
                        <td className="px-2 py-1 font-mono-num text-right">{formatDisp(r.price)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={csvRows.length === 0 || csvImporting}
            onClick={() => void handleConfirmCsvImport()}
            className="w-full py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-bold disabled:opacity-45 cursor-pointer"
          >
            {csvImporting
              ? tr(language, 'ກຳລັງນຳເຂົ້າ...', 'Importing...')
              : tr(language, `ຢືນຢັນນຳເຂົ້າ (${csvRows.length} ເມນູ)`, `Confirm Import (${csvRows.length})`)}
          </button>
        </div>
      </DraggableModal>

      {/* Modifiers Excel / CSV Import Modal */}
      <DraggableModal
        open={modCsvOpen}
        onClose={() => setModCsvOpen(false)}
        storageKey="modifiers_csv_import"
        maxWidthClass="max-w-2xl"
        title={tr(language, 'ນຳເຂົ້າຕົວເລືອກປັບແຕ່ງ (Excel / CSV Import)', 'Import Modifier Groups from Excel / CSV')}
      >
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3]">
            <span className="text-[#4B554E]">
              {tr(
                language,
                'ຮອງຮັບໄຟລ໌ Excel (.xlsx) ແລະ CSV — ແຍກຄໍລຳ ຫົວຂໍ້ (ລາວ/ອັງກິດ), ຕົວເລືອກ (ລາວ/ອັງກິດ) ແລະ ລາຄາເພີ່ມ ຊັດເຈນ',
                'Supports Excel (.xlsx) & CSV with separate bilingual columns for Group Title (LA/EN), Option (LA/EN), and Extra Price.'
              )}
            </span>
            <button
              type="button"
              onClick={handleDownloadModifiersTemplate}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-[#E5DFD3] font-bold text-[#14532D] hover:bg-[#EFE9DD] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {tr(language, 'ແບບຟອມ Excel (.xlsx)', 'Excel Template')}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setModCsvMode('upsert')}
              className={`p-2.5 rounded-xl border text-left cursor-pointer ${
                modCsvMode === 'upsert' ? 'border-[#14532D] bg-[#14532D]/5 font-bold text-[#14532D]' : 'border-[#E5DFD3]'
              }`}
            >
              <div>{tr(language, 'ເພີ່ມໃໝ່ + ອັບເດດກຸ່ມທີ່ຊື່ຊ້ຳ', 'Add New & Update Matching Group')}</div>
            </button>
            <button
              type="button"
              onClick={() => setModCsvMode('add')}
              className={`p-2.5 rounded-xl border text-left cursor-pointer ${
                modCsvMode === 'add' ? 'border-[#B45309] bg-amber-50 font-bold text-[#B45309]' : 'border-[#E5DFD3]'
              }`}
            >
              <div>{tr(language, 'ເພີ່ມສະເພາະກຸ່ມໃໝ່ (ຂ້າມກຸ່ມເກົ່າ)', 'Add New Only (Skip existing)')}</div>
            </button>
          </div>

          <div>
            <input
              ref={modCsvFileRef}
              type="file"
              accept=".xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                void handleModCsvPick(f);
              }}
            />
            <button
              type="button"
              onClick={() => modCsvFileRef.current?.click()}
              className="w-full py-4 rounded-xl border-2 border-dashed border-[#D6CEC0] bg-[#FAF7F2] hover:border-[#14532D] text-[#3E4740] font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Upload className="w-4 h-4 text-[#14532D]" />
              {modCsvFileName || tr(language, 'ຄລິກເພື່ອເລືອກໄຟລ໌ .xlsx ຫຼື .csv', 'Click to select .xlsx or .csv file')}
            </button>
          </div>

          {modCsvGroups.length > 0 && (
            <div className="space-y-2">
              <div className="font-bold text-[#14532D]">
                {tr(
                  language,
                  `ພົບ ${modCsvGroups.length} ກຸ່ມຕົວເລືອກພ້ອມນຳເຂົ້າ:`,
                  `Ready to import ${modCsvGroups.length} modifier groups:`
                )}
              </div>
              <div className="max-h-56 overflow-y-auto border border-[#E5DFD3] rounded-xl">
                <table className="w-full text-[11px] text-left">
                  <thead className="bg-[#FAF7F2] border-b border-[#E5DFD3]">
                    <tr>
                      <th className="px-2 py-1.5">#</th>
                      <th className="px-2 py-1.5">{tr(language, 'ຊື່ກຸ່ມ (ລາວ / ອັງກິດ)', 'Group (LA / EN)')}</th>
                      <th className="px-2 py-1.5">{tr(language, 'ເງື່ອນໄຂ', 'Rule')}</th>
                      <th className="px-2 py-1.5">{tr(language, 'ຕົວເລືອກ (ລາວ / ອັງກິດ)', 'Options (LA / EN)')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0EAE0]">
                    {modCsvGroups.slice(0, 30).map((g, i) => (
                      <tr key={`${g.nameLo}_${i}`}>
                        <td className="px-2 py-1.5 font-mono-num align-top">{i + 1}</td>
                        <td className="px-2 py-1.5 align-top">
                          <div className="font-semibold text-[#1A241E]">{g.nameLo}</div>
                          <div className="text-[10px] text-[#5C665E]">{g.name}</div>
                        </td>
                        <td className="px-2 py-1.5 align-top text-[10px] text-[#5C665E]">
                          <div>{g.required ? tr(language, 'ບັງຄັບ', 'Required') : tr(language, 'ບໍ່ບັງຄັບ', 'Optional')}</div>
                          <div>{g.multiSelect ? tr(language, 'ຫຼາຍອັນ', 'Multi') : tr(language, '1 ອັນ', 'Single')}</div>
                        </td>
                        <td className="px-2 py-1.5 align-top">
                          <div className="font-semibold text-[#14532D] mb-0.5">
                            {g.options.length} {tr(language, 'ຕົວເລືອກ', 'options')}
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {g.options.slice(0, 4).map((o, oi) => (
                              <span
                                key={oi}
                                className="px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[#E5DFD3] text-[10px]"
                              >
                                {o.nameLo} / {o.name}
                                {o.priceDelta > 0 ? ` (+${formatDisp(o.priceDelta)})` : ''}
                              </span>
                            ))}
                            {g.options.length > 4 && (
                              <span className="text-[10px] text-[#6B756D]">+{g.options.length - 4}</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={modCsvGroups.length === 0 || modCsvImporting}
            onClick={() => void handleConfirmModCsvImport()}
            className="w-full py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-bold disabled:opacity-45 cursor-pointer"
          >
            {modCsvImporting
              ? tr(language, 'ກຳລັງນຳເຂົ້າ...', 'Importing...')
              : tr(language, `ຢືນຢັນນຳເຂົ້າ (${modCsvGroups.length} ກຸ່ມ)`, `Confirm Import (${modCsvGroups.length} groups)`)}
          </button>
        </div>
      </DraggableModal>

      <ConfirmModal
        open={Boolean(deleteConfirm)}
        onClose={() => setDeleteConfirm(null)}
        onConfirm={() => void handleConfirmDelete()}
        danger
        title={tr(language, 'ຢືນຢັນການລົບ?', 'Confirm Delete?')}
        message={
          deleteConfirm?.kind === 'product'
            ? tr(
                language,
                `ຕ້ອງການລົບເມນູ "${deleteConfirm.item.nameLo}" ອອກຈາກລະບົບຫຼືບໍ່?`,
                `Delete menu item "${deleteConfirm.item.name}"?`
              )
            : deleteConfirm?.kind === 'category'
              ? tr(
                  language,
                  `ຕ້ອງການລົບໝວດໝູ່ "${deleteConfirm.item.nameLo}" ຫຼືບໍ່?`,
                  `Delete category "${deleteConfirm.item.name}"?`
                )
              : deleteConfirm?.kind === 'modifier'
                ? tr(
                    language,
                    `ຕ້ອງການລົບຕົວເລືອກ "${deleteConfirm.item.nameLo}" ຫຼືບໍ່?`,
                    `Delete modifier group "${deleteConfirm.item.name}"?`
                  )
                : ''
        }
      />
    </div>
  );
};
