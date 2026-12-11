import { useEffect, useMemo, useState } from 'react';
import { Calculator, Plus, Save, Sparkles, Trash2 } from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import type { Category, Ingredient, Product, RecipeItem } from '../types/cafe';
import { formatMoney, makeId, sortProductsByCategoryAndOrder } from '../utils/cafeMath';
import { FormattedNumberInput } from './FormattedNumberInput';

function buildAutoRecipeDraft(
  product: Product,
  categories: Category[],
  ingredients: Ingredient[],
): { items: RecipeItem[]; totalCost: number; note: string } {
  if (ingredients.length === 0) {
    return { items: [], totalCost: 0, note: '' };
  }

  const cat = categories.find((c) => c.id === product.categoryId);
  const text = `${product.name} ${product.nameLo} ${cat?.name || ''} ${cat?.nameLo || ''}`.toLowerCase();

  const findIng = (patterns: string[]) =>
    ingredients.find((ing) => {
      const hay = `${ing.name} ${ing.nameLo} ${ing.category}`.toLowerCase();
      return patterns.some((p) => hay.includes(p));
    });

  const picked: RecipeItem[] = [];
  const pushIng = (ing: Ingredient | undefined, qty: number) => {
    if (!ing || picked.some((p) => p.ingredientId === ing.id)) return;
    picked.push({
      ingredientId: ing.id,
      ingredientName: ing.name,
      qtyBase: qty,
      baseUnit: ing.baseUnit,
    });
  };

  if (product.station === 'bar' || /coffee|espresso|latte|cappuccino|americano|mocha|tea|matcha|milk|juice|smoothie|soda|drink|ກາເຟ|ຊາ|ລາເຕ້|ມັດຊະ|ນົມ|ນ້ຳ/.test(text)) {
    const isCoffee = /coffee|espresso|latte|cappuccino|americano|mocha|ກາເຟ|ລາເຕ້|ເອສເປຣສ|ຄາປູ|ອາເມຣິກາໂນ|ມັອກຄ່າ/.test(text);
    const isMatcha = /matcha|green tea|ມັດຊະ|ຊາຂຽວ/.test(text);
    const isTea = isMatcha || /tea|thai tea|ຊາ/.test(text);
    const isMilkDrink = /latte|cappuccino|mocha|milk|matcha|caramel|ລາເຕ້|ຄາປູ|ມັອກຄ່າ|ນົມ|ມັດຊະ|ຊາເຢັນ/.test(text);

    if (isCoffee) pushIng(findIng(['coffee', 'bean', 'espresso', 'ກາເຟ']), 18);
    if (isMatcha) pushIng(findIng(['matcha', 'green tea', 'ມັດຊະ', 'ຊາຂຽວ']), 6);
    else if (isTea) pushIng(findIng(['tea', 'ຊາ']), 8);
    if (isMilkDrink) pushIng(findIng(['milk', 'ນົມ']), 150);
    if (/caramel|syrup|vanilla|sweet|honey|mocha|soda|tea|latte|ຄາຣາເມລ|ນ້ຳເຊື່ອມ|ຫວານ/.test(text)) {
      pushIng(findIng(['syrup', 'sugar', 'honey', 'caramel', 'ນ້ຳຕານ', 'ນ້ຳເຊື່ອມ', 'ຄາຣາເມລ']), 20);
    }
    pushIng(findIng(['cup', 'glass', 'lid', 'straw', 'ຈອກ', 'ແກ້ວ', 'ຝາ']), 1);
  } else if (product.station === 'dessert' || /croissant|cake|bread|pastry|bakery|muffin|brownie|toast|tart|cookie|ຄົວຊອງ|ເຄັກ|ຂະໜົມ|ເຂົ້າຈີ່/.test(text)) {
    pushIng(findIng(['flour', 'dough', 'ແປ້ງ']), 80);
    pushIng(findIng(['butter', 'cream', 'milk', 'ເນີຍ', 'ຄຣີມ']), 25);
    pushIng(findIng(['sugar', 'chocolate', 'cocoa', 'ນ້ຳຕານ', 'ຊັອກໂກແລັດ']), 20);
    pushIng(findIng(['egg', 'ໄຂ່']), 1);
    pushIng(findIng(['box', 'bag', 'packaging', 'plate', 'ກ່ອງ', 'ຖົງ', 'ຈານ']), 1);
  } else {
    // Kitchen dish
    if (/chicken|ໄກ່/.test(text)) pushIng(findIng(['chicken', 'meat', 'ໄກ່', 'ຊີ້ນ']), 150);
    else if (/pork|ໝູ/.test(text)) pushIng(findIng(['pork', 'meat', 'ໝູ', 'ຊີ້ນ']), 150);
    else if (/beef|steak|ງົວ|ຊີ້ນ/.test(text)) pushIng(findIng(['beef', 'meat', 'ງົວ', 'ຊີ້ນ']), 150);
    else if (/shrimp|seafood|fish|squid|salmon|ກຸ້ງ|ທະເລ|ປາ|ໝຶກ/.test(text)) {
      pushIng(findIng(['shrimp', 'seafood', 'fish', 'salmon', 'ກຸ້ງ', 'ທະເລ', 'ປາ']), 140);
    } else {
      pushIng(findIng(['chicken', 'pork', 'beef', 'meat', 'mushroom', 'vegetable', 'ໄກ່', 'ໝູ', 'ຊີ້ນ', 'ເຫັດ', 'ຜັກ']), 130);
    }

    if (/rice|fried rice|ເຂົ້າ/.test(text)) pushIng(findIng(['rice', 'ເຂົ້າ']), 180);
    if (/pasta|spaghetti|noodle|pho|ເຝີ|ພາສຕ້າ|ສະປາເກັດຕີ|ໝີ່|ເສັ້ນ/.test(text)) {
      pushIng(findIng(['pasta', 'noodle', 'spaghetti', 'ພາສຕ້າ', 'ເສັ້ນ', 'ໝີ່']), 120);
    }
    if (/cream|cheese|carbonara|ຄຣີມ|ຊີສ/.test(text)) pushIng(findIng(['cream', 'milk', 'butter', 'ຄຣີມ', 'ນົມ', 'ເນີຍ']), 60);
    pushIng(findIng(['oil', 'sauce', 'seasoning', 'herb', 'garlic', 'ນ້ຳມັນ', 'ຊອສ', 'ເຄື່ອງປຸງ', 'ສະໝຸນໄພ']), 20);
    pushIng(findIng(['vegetable', 'onion', 'tomato', 'mushroom', 'lettuce', 'ຜັກ', 'ເຫັດ']), 50);
  }

  // Fallback to station-aligned or first ingredients so every product gets a usable draft
  if (picked.length === 0) {
    const fallback = ingredients.slice(0, Math.min(2, ingredients.length));
    for (const ing of fallback) {
      pushIng(ing, ing.baseUnit === 'piece' ? 1 : ing.baseUnit === 'ml' ? 120 : 50);
    }
  }

  const totalCost = picked.reduce((sum, item) => {
    const ing = ingredients.find((i) => i.id === item.ingredientId);
    return sum + item.qtyBase * (ing?.wacCostPerBaseUnit || 0);
  }, 0);

  return {
    items: picked,
    totalCost: Math.round(totalCost * 100) / 100,
    note: 'Auto-generated standard recipe draft',
  };
}

export function RecipesView() {
  const { lang, can, categories, products, recipes, ingredients, settings, saveRecipe, showToast } = useCafe();
  const canEdit = can('recipes', 'create') || can('recipes', 'edit');

  const orderedProducts = useMemo(
    () => sortProductsByCategoryAndOrder(products, categories),
    [categories, products],
  );

  const [selectedCatId, setSelectedCatId] = useState<string>('all');
  const [selectedProdId, setSelectedProdId] = useState<string>(orderedProducts[0]?.id || '');
  const [draftItems, setDraftItems] = useState<RecipeItem[]>([]);
  const [note, setNote] = useState('');
  const [addIngId, setAddIngId] = useState<string>(ingredients[0]?.id || '');

  const filteredProducts = useMemo(() => {
    if (selectedCatId === 'all') return orderedProducts;
    return orderedProducts.filter((p) => p.categoryId === selectedCatId);
  }, [orderedProducts, selectedCatId]);

  const selectedProduct = useMemo(
    () =>
      filteredProducts.find((p) => p.id === selectedProdId) ||
      filteredProducts[0] ||
      orderedProducts.find((p) => p.id === selectedProdId),
    [filteredProducts, orderedProducts, selectedProdId],
  );

  const currentRecipe = useMemo(
    () => recipes.find((r) => r.productId === selectedProduct?.id),
    [recipes, selectedProduct],
  );

  useEffect(() => {
    if (!selectedProduct) return;
    setSelectedProdId(selectedProduct.id);
    setDraftItems(currentRecipe?.items ? [...currentRecipe.items] : []);
    setNote(currentRecipe?.note || '');
  }, [currentRecipe, selectedProduct?.id]);

  const computedTotalCost = useMemo(() => {
    return draftItems.reduce((sum, item) => {
      const ing = ingredients.find((i) => i.id === item.ingredientId);
      const unitCost = ing?.wacCostPerBaseUnit || 0;
      return sum + item.qtyBase * unitCost;
    }, 0);
  }, [draftItems, ingredients]);

  const grossMarginPct = useMemo(() => {
    if (!selectedProduct || selectedProduct.price <= 0) return 0;
    return Math.round(((selectedProduct.price - computedTotalCost) / selectedProduct.price) * 100);
  }, [computedTotalCost, selectedProduct]);

  const handleAddIngredient = () => {
    const ing = ingredients.find((i) => i.id === addIngId);
    if (!ing) return;
    if (draftItems.some((d) => d.ingredientId === ing.id)) return;
    setDraftItems((prev) => [
      ...prev,
      {
        ingredientId: ing.id,
        ingredientName: ing.name,
        qtyBase: ing.baseUnit === 'piece' ? 1 : 20,
        baseUnit: ing.baseUnit,
      },
    ]);
  };

  const handleSave = async () => {
    if (!selectedProduct) return;
    await saveRecipe({
      id: currentRecipe?.id || makeId('rec'),
      productId: selectedProduct.id,
      items: draftItems,
      totalCost: Math.round(computedTotalCost * 100) / 100,
      note,
    });
  };

  const handleAutoGenerateSingle = async () => {
    if (!selectedProduct) return;
    if (ingredients.length === 0) {
      showToast(lang === 'lo' ? 'ກະລຸນາເພີ່ມວັດຖຸດິບໃນສາງກ່ອນ.' : 'Please add ingredients to inventory first.', 'error');
      return;
    }
    const draft = buildAutoRecipeDraft(selectedProduct, categories, ingredients);
    setDraftItems(draft.items);
    setNote(draft.note);
    await saveRecipe({
      id: currentRecipe?.id || makeId('rec'),
      productId: selectedProduct.id,
      items: draft.items,
      totalCost: draft.totalCost,
      note: draft.note,
    });
  };

  const missingRecipeProducts = useMemo(
    () => orderedProducts.filter((p) => !recipes.some((r) => r.productId === p.id)),
    [orderedProducts, recipes],
  );

  const handleAutoGenerateAllMissing = async () => {
    if (ingredients.length === 0) {
      showToast(lang === 'lo' ? 'ກະລຸນາເພີ່ມວັດຖຸດິບໃນສາງກ່ອນ.' : 'Please add ingredients to inventory first.', 'error');
      return;
    }
    if (missingRecipeProducts.length === 0) {
      showToast(lang === 'lo' ? 'ທຸກເມນູມີສູດຄົບແລ້ວ.' : 'All menu items already have recipes.', 'info');
      return;
    }
    let created = 0;
    for (const prod of missingRecipeProducts) {
      const draft = buildAutoRecipeDraft(prod, categories, ingredients);
      await saveRecipe(
        {
          id: makeId('rec'),
          productId: prod.id,
          items: draft.items,
          totalCost: draft.totalCost,
          note: draft.note,
        },
        { silent: true },
      );
      created++;
    }
    showToast(
      lang === 'lo'
        ? `ສ້າງສູດ ແລະ ຄິດໄລ່ຕົ້ນທຶນອັດຕະໂນມັດສຳເລັດ ${created} ເມນູ`
        : `Auto-generated recipes & costs for ${created} menu items`,
      'success',
    );
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Product Selector List */}
      <div className="lg:col-span-4 bg-white border border-[#E5DFD3] rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E5DFD3] bg-[#FAF7F2] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#1A241E]">
              {lang === 'lo' ? 'ເລືອກເມນູເພື່ອກຳນົດສູດ' : 'Select Menu Item'}
            </h2>
            {canEdit && missingRecipeProducts.length > 0 && (
              <button
                type="button"
                onClick={() => void handleAutoGenerateAllMissing()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#14532D] text-white text-[11px] font-semibold hover:bg-[#166534] cursor-pointer"
              >
                <Sparkles className="w-3 h-3" />
                {lang === 'lo' ? `ສ້າງທຸກເມນູ (${missingRecipeProducts.length})` : `Auto All (${missingRecipeProducts.length})`}
              </button>
            )}
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#526056] mb-1">
              {lang === 'lo' ? 'ເລືອກໝວດໝູ່ສ້າງສູດ' : 'Recipe Category'}
            </label>
            <select
              value={selectedCatId}
              onChange={(e) => {
                const nextCat = e.target.value;
                setSelectedCatId(nextCat);
                const first = (nextCat === 'all' ? orderedProducts : orderedProducts.filter((p) => p.categoryId === nextCat))[0];
                if (first) setSelectedProdId(first.id);
              }}
              className="w-full h-9 px-2.5 rounded-lg border border-[#E5DFD3] bg-white text-xs font-semibold text-[#1A241E]"
            >
              <option value="all">{lang === 'lo' ? 'ທຸກໝວດໝູ່' : 'All Categories'}</option>
              {categories
                .filter((c) => c.isActive)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {lang === 'lo' ? c.nameLo : c.name}
                  </option>
                ))}
            </select>
          </div>
        </div>
        <div className="divide-y divide-[#E5DFD3] max-h-[600px] overflow-y-auto">
          {filteredProducts.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-[#526056]">
              {lang === 'lo' ? 'ບໍ່ມີເມນູໃນໝວດໝູ່ນີ້' : 'No menu items in this category'}
            </div>
          ) : (
            filteredProducts.map((prod) => {
              const hasRecipe = recipes.some((r) => r.productId === prod.id);
              const active = selectedProduct?.id === prod.id;
              const cat = categories.find((c) => c.id === prod.categoryId);
              return (
                <button
                  key={prod.id}
                  type="button"
                  onClick={() => setSelectedProdId(prod.id)}
                  className={`w-full px-4 py-3 text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    active ? 'bg-[#14532D] text-white' : 'hover:bg-[#FAF7F2]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{lang === 'lo' ? prod.nameLo : prod.name}</div>
                    <div className={`text-xs font-mono-num ${active ? 'text-emerald-200' : 'text-[#526056]'}`}>
                      {prod.sku} · {cat ? (lang === 'lo' ? cat.nameLo : cat.name) : ''} · {formatMoney(prod.price, settings.baseCurrency)}
                    </div>
                  </div>
                  <span className={`text-[11px] font-semibold shrink-0 ${active ? 'text-emerald-200' : hasRecipe ? 'text-[#15803D]' : 'text-amber-700'}`}>
                    {hasRecipe ? (lang === 'lo' ? 'ມີສູດ' : 'BOM Set') : lang === 'lo' ? 'ຍັງບໍ່ມີ' : 'No BOM'}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Recipe Builder & Costing */}
      <div className="lg:col-span-8 space-y-4">
        {selectedProduct ? (
          <div className="bg-white border border-[#E5DFD3] rounded-xl p-5 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5DFD3] pb-4">
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-[#1A241E]">
                  {lang === 'lo' ? selectedProduct.nameLo : selectedProduct.name}
                </h2>
                <p className="text-xs text-[#526056]">
                  {lang === 'lo'
                    ? 'ການອັບເດດສູດຈະຄິດໄລ່ຕົ້ນທຶນມາດຕະຖານໃໝ່ ແຕ່ບໍ່ແກ້ໄຂບິນເກົ່າທີ່ປິດແລ້ວ.'
                    : 'Updating recipe recalculates current standard cost without altering closed historical orders.'}
                </p>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => void handleAutoGenerateSingle()}
                    className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#14532D] bg-[#FAF7F2] text-[#14532D] text-xs font-semibold hover:bg-emerald-50 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {lang === 'lo' ? 'ສ້າງສູດ & ຄິດໄລ່ຕົ້ນທຶນອັດຕະໂນມັດ' : 'Auto-Generate Recipe & Cost'}
                  </button>
                )}
              </div>
              <div className="text-right font-mono-num">
                <div className="text-xs text-[#526056]">{lang === 'lo' ? 'ລາຄາຂາຍ' : 'Selling Price'}</div>
                <div className="text-lg font-bold text-[#1A241E]">
                  {formatMoney(selectedProduct.price, settings.baseCurrency)}
                </div>
              </div>
            </div>

            {/* Costing Summary */}
            <div className="grid grid-cols-3 gap-4">
              <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-3.5">
                <div className="text-xs text-[#526056]">{lang === 'lo' ? 'ຕົ້ນທຶນຕໍ່ໜ່ວຍ' : 'Recipe Cost (WAC)'}</div>
                <div className="mt-1 text-lg font-bold font-mono-num text-[#1A241E]">
                  {formatMoney(computedTotalCost, settings.baseCurrency)}
                </div>
              </div>
              <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-3.5">
                <div className="text-xs text-[#526056]">{lang === 'lo' ? 'ກຳໄລຂັ້ນຕົ້ນ / ຈານ' : 'Gross Profit / Unit'}</div>
                <div className="mt-1 text-lg font-bold font-mono-num text-[#15803D]">
                  {formatMoney(selectedProduct.price - computedTotalCost, settings.baseCurrency)}
                </div>
              </div>
              <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-3.5">
                <div className="text-xs text-[#526056]">{lang === 'lo' ? 'ອັດຕາກຳໄລ' : 'Gross Margin'}</div>
                <div className="mt-1 text-lg font-bold font-mono-num text-[#14532D]">{grossMarginPct}%</div>
              </div>
            </div>

            {/* Add Ingredient Row */}
            {canEdit && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={addIngId}
                  onChange={(e) => setAddIngId(e.target.value)}
                  className="flex-1 min-w-[220px] h-9 px-3 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-medium"
                >
                  {ingredients.map((ing) => (
                    <option key={ing.id} value={ing.id}>
                      {lang === 'lo' ? ing.nameLo : ing.name} ({ing.baseUnit} · {formatMoney(ing.wacCostPerBaseUnit, settings.baseCurrency)}/{ing.baseUnit})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleAddIngredient}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-[#14532D] text-[#14532D] text-xs font-semibold hover:bg-emerald-50 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {lang === 'lo' ? 'ເພີ່ມວັດຖຸດິບ' : 'Add Ingredient'}
                </button>
              </div>
            )}

            {/* BOM Table */}
            <div className="overflow-x-auto border border-[#E5DFD3] rounded-xl">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs text-[#526056]">
                    <th className="text-left px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ວັດຖຸດິບ' : 'Ingredient'}</th>
                    <th className="text-right px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ປະລິມານໃຊ້' : 'Qty Used'}</th>
                    <th className="text-right px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ຕົ້ນທຶນ/ໜ່ວຍ' : 'WAC / Unit'}</th>
                    <th className="text-right px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ລວມຕົ້ນທຶນ' : 'Line Cost'}</th>
                    {canEdit && <th className="w-12" />}
                  </tr>
                </thead>
                <tbody>
                  {draftItems.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-xs text-[#526056]">
                        {lang === 'lo' ? 'ຍັງບໍ່ໄດ້ກຳນົດວັດຖຸດິບໃນສູດນີ້.' : 'No ingredients added to this recipe yet.'}
                      </td>
                    </tr>
                  ) : (
                    draftItems.map((item, idx) => {
                      const ing = ingredients.find((i) => i.id === item.ingredientId);
                      const wac = ing?.wacCostPerBaseUnit || 0;
                      const lineCost = item.qtyBase * wac;
                      return (
                        <tr key={item.ingredientId} className="border-b border-[#E5DFD3] last:border-0">
                          <td className="px-4 py-2.5 font-medium text-[#1A241E]">
                            {ing ? (lang === 'lo' ? ing.nameLo : ing.name) : item.ingredientName}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1.5 justify-end">
                              <FormattedNumberInput
                                allowDecimal
                                disabled={!canEdit}
                                value={item.qtyBase}
                                onValueChange={(v) => {
                                  const next = draftItems.map((d, i) =>
                                    i === idx ? { ...d, qtyBase: Number(v) || 0 } : d,
                                  );
                                  setDraftItems(next);
                                }}
                                className="w-20 h-8 px-2 text-right rounded border border-[#E5DFD3] font-mono-num text-xs"
                              />
                              <span className="text-xs text-[#526056] font-mono-num w-10 text-left">{item.baseUnit}</span>
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono-num text-xs text-[#526056]">
                            {formatMoney(wac, settings.baseCurrency)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono-num font-semibold text-[#1A241E]">
                            {formatMoney(lineCost, settings.baseCurrency)}
                          </td>
                          {canEdit && (
                            <td className="px-2 py-2.5 text-center">
                              <button
                                type="button"
                                onClick={() => setDraftItems(draftItems.filter((_, i) => i !== idx))}
                                className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <input
                type="text"
                disabled={!canEdit}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={lang === 'lo' ? 'ໝາຍເຫດການປຸງແຕ່ງ / ສູດ...' : 'Preparation note...'}
                className="flex-1 min-w-[220px] h-9 px-3 rounded-lg border border-[#E5DFD3] text-xs"
              />
              {canEdit && (
                <button
                  type="button"
                  onClick={handleSave}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#14532D] text-white text-xs font-semibold hover:bg-[#166534] cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  {lang === 'lo' ? 'ບັນທຶກສູດ & ອັບເດດຕົ້ນທຶນ' : 'Save Recipe & Sync Cost'}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="bg-white border border-[#E5DFD3] rounded-xl p-10 text-center text-sm text-[#526056]">
            <Calculator className="w-8 h-8 mx-auto mb-2 opacity-50" />
            {lang === 'lo' ? 'ກະລຸນາເລືອກເມນູ' : 'Select a product'}
          </div>
        )}
      </div>
    </div>
  );
}
