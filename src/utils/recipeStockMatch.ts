import { Ingredient, RecipeIngredientLine } from '../types/cafe';

export type RecipeStockMatchStatus = 'in_stock' | 'low_stock' | 'out_of_stock' | 'not_in_inventory';

export interface RecipeStockMatchResult {
  line: RecipeIngredientLine;
  scaledQty: number;
  matchedIngredient: Ingredient | null;
  stockQtyBase: number;
  neededQtyBase: number | null;
  estimatedServings: number | null;
  status: RecipeStockMatchStatus;
}

function normalizeUnit(u?: string): string {
  return String(u || '').trim().toLowerCase();
}

export function guessBaseAndPurchaseUnit(
  unitLabel?: string,
  unitLabelLo?: string
): {
  baseUnit: Ingredient['baseUnit'];
  purchaseUnit: Ingredient['purchaseUnit'];
  conversionFactor: number;
} {
  const combined = `${normalizeUnit(unitLabel)} ${normalizeUnit(unitLabelLo)}`;
  if (/(ml|ມລ|l|ລິດ|tsp|tbsp|ບ່ວງ|pump|shot|cup|ຈອກ)/i.test(combined)) {
    return { baseUnit: 'ml', purchaseUnit: 'L', conversionFactor: 1000 };
  }
  if (/(g|ກຣາມ|kg|ກິໂລ|oz)/i.test(combined)) {
    return { baseUnit: 'g', purchaseUnit: 'kg', conversionFactor: 1000 };
  }
  return { baseUnit: 'piece', purchaseUnit: 'piece', conversionFactor: 1 };
}

function estimateNeededBaseQty(
  qty: number,
  unitLabel: string | undefined,
  unitLabelLo: string | undefined,
  ing: Ingredient
): number | null {
  if (!Number.isFinite(qty) || qty <= 0) return 0;
  const u = `${normalizeUnit(unitLabel)} ${normalizeUnit(unitLabelLo)}`;
  if (ing.baseUnit === 'g') {
    if (/(kg|ກິໂລ)/i.test(u)) return qty * 1000;
    if (/(tsp|ບ່ວງຊາ)/i.test(u)) return qty * 5;
    if (/(tbsp|ບ່ວງແກງ)/i.test(u)) return qty * 15;
    return qty;
  }
  if (ing.baseUnit === 'ml') {
    if (/(\bl\b|ລິດ|liter)/i.test(u)) return qty * 1000;
    if (/(shot)/i.test(u)) return qty * 30;
    if (/(pump)/i.test(u)) return qty * 10;
    if (/(tsp|ບ່ວງຊາ)/i.test(u)) return qty * 5;
    if (/(tbsp|ບ່ວງແກງ)/i.test(u)) return qty * 15;
    return qty;
  }
  return qty;
}

function findMatchingIngredient(
  line: RecipeIngredientLine,
  ingredients: Ingredient[]
): Ingredient | null {
  if (line.ingredientId) {
    const byId = ingredients.find((i) => i.id === line.ingredientId);
    if (byId) return byId;
  }
  const lineLo = (line.nameLo || '').trim().toLowerCase();
  const lineEn = (line.name || '').trim().toLowerCase();
  return (
    ingredients.find((ing) => {
      const iLo = (ing.nameLo || '').trim().toLowerCase();
      const iEn = (ing.name || '').trim().toLowerCase();
      return (
        (lineLo && (iLo === lineLo || iLo.includes(lineLo) || lineLo.includes(iLo))) ||
        (lineEn && (iEn === lineEn || iEn.includes(lineEn) || lineEn.includes(iEn)))
      );
    }) || null
  );
}

export function compareRecipeLineWithStock(
  line: RecipeIngredientLine,
  combinedScale: number,
  ingredients: Ingredient[],
  branchId: string
): RecipeStockMatchResult {
  const scaledQty = Math.round(line.qty * combinedScale * 100) / 100;
  const matched = findMatchingIngredient(line, ingredients);

  if (!matched) {
    return {
      line,
      scaledQty,
      matchedIngredient: null,
      stockQtyBase: 0,
      neededQtyBase: null,
      estimatedServings: null,
      status: 'not_in_inventory',
    };
  }

  const stockQtyBase = matched.branchStocks?.[branchId] ?? 0;
  const neededQtyBase = estimateNeededBaseQty(scaledQty, line.unitLabel, line.unitLabelLo, matched);
  const estimatedServings =
    neededQtyBase && neededQtyBase > 0 ? Math.floor(stockQtyBase / neededQtyBase) : null;

  let status: RecipeStockMatchStatus = 'in_stock';
  if (matched.kitchenStatus === 'out' || stockQtyBase <= 0) {
    status = 'out_of_stock';
  } else if (
    matched.kitchenStatus === 'low' ||
    (neededQtyBase !== null && stockQtyBase < neededQtyBase) ||
    (matched.minStock > 0 && stockQtyBase <= matched.minStock)
  ) {
    status = 'low_stock';
  }

  return {
    line,
    scaledQty,
    matchedIngredient: matched,
    stockQtyBase,
    neededQtyBase,
    estimatedServings,
    status,
  };
}
