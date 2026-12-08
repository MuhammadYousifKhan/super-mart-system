import type { Unit } from '@/types/pos';

/**
 * Quantities of loose goods (sold by weight or by rupees) and how they are shown.
 *
 * A loose product is stocked and priced per unit (e.g. sugar at Rs 150 per kg) and sold in any
 * amount: half a kilo is 0.5, 250 g is 0.25, and "Rs 100 of sugar" is 100 / 150 = 0.666667 kg.
 * Quantities keep up to QTY_DECIMALS decimals; money is always rounded to the paisa per line, so
 * a Rs 100 sale comes to exactly Rs 100.
 */

export const QTY_DECIMALS = 6;
const QTY_FACTOR = 10 ** QTY_DECIMALS;

export const round2 = (n: number) => Math.round(n * 100) / 100;

/** A quantity rounded to the precision it is stored with (also removes float noise like 0.30000000004). */
export const roundQty = (n: number) => Math.round(n * QTY_FACTOR) / QTY_FACTOR;

/** Price x quantity for one line, rounded to the paisa. */
export const lineGross = (unitPrice: number, quantity: number) => round2(unitPrice * quantity);

export type UnitKind = 'kg' | 'gram' | 'litre' | 'ml' | 'other';

/** What kind of measure a unit is, from its id (the standard units) or its name. */
export function unitKind(unit: Pick<Unit, 'id' | 'name'> | string | undefined | null): UnitKind {
  if (!unit) return 'other';
  const id = typeof unit === 'string' ? '' : unit.id;
  const name = (typeof unit === 'string' ? unit : unit.name || '').trim().toLowerCase();
  if (id === 'unit-kg' || /^(kg|kgs|kilo|kilos|kilogram|kilograms|kilogramme|kilogrammes)$/.test(name)) return 'kg';
  if (id === 'unit-gram' || /^(g|gm|gms|gram|grams|gramme|grammes)$/.test(name)) return 'gram';
  if (id === 'unit-ltr' || /^(l|ltr|ltrs|litre|litres|liter|liters)$/.test(name)) return 'litre';
  if (id === 'unit-ml' || /^(ml|millilitre|millilitres|milliliter|milliliters)$/.test(name)) return 'ml';
  return 'other';
}

/** Short unit label for prices ("per kg") and quantities: kg, g, L, ml, or the unit's own name. */
export function unitShort(unit: Pick<Unit, 'id' | 'name'> | string | undefined | null): string {
  switch (unitKind(unit)) {
    case 'kg':
      return 'kg';
    case 'gram':
      return 'g';
    case 'litre':
      return 'L';
    case 'ml':
      return 'ml';
    default:
      return (typeof unit === 'string' ? unit : unit?.name || '').trim();
  }
}

/** A number with at most `dp` decimals and no trailing zeros: 1.50 -> "1.5", 2 -> "2". */
export function trimNumber(n: number, dp = 3): string {
  if (!Number.isFinite(n)) return '0';
  const factor = 10 ** dp;
  const rounded = Math.round(n * factor) / factor;
  return rounded.toLocaleString('en-US', { maximumFractionDigits: dp, useGrouping: false });
}

/**
 * A quantity as people say it. Kilograms and litres under one show in grams / millilitres:
 *   0.5 kg -> "500 g", 0.666667 kg -> "667 g", 1.25 kg -> "1.25 kg", 0.25 L -> "250 ml".
 * Without a unit (or a unit that isn't a weight or volume) it is the number plus the unit name.
 */
export function formatQty(quantity: number, unit?: Pick<Unit, 'id' | 'name'> | string | null): string {
  const kind = unitKind(unit);
  const sign = quantity < 0 ? '-' : '';
  const q = Math.abs(quantity);
  if (kind === 'kg' || kind === 'litre') {
    const small = kind === 'kg' ? 'g' : 'ml';
    const big = kind === 'kg' ? 'kg' : 'L';
    if (q > 0 && q < 1) return `${sign}${trimNumber(q * 1000, 0)} ${small}`;
    return `${sign}${trimNumber(q, 3)} ${big}`;
  }
  if (kind === 'gram' || kind === 'ml') return `${sign}${trimNumber(q, 1)} ${kind === 'gram' ? 'g' : 'ml'}`;
  const label = unitShort(unit);
  return label ? `${sign}${trimNumber(q, 3)} ${label}` : `${sign}${trimNumber(q, 3)}`;
}

/**
 * The quantity on a bill line: "500 g" for a loose line (one that keeps its unit name), the plain
 * number otherwise ("2", or "1.5" for an item not in the system sold by the metre).
 */
export function lineQtyLabel(line: { quantity: number; unitName?: string }): string {
  return line.unitName ? formatQty(line.quantity, line.unitName) : trimNumber(line.quantity, 3);
}

/** "Rs 150/kg" style price for a loose line, or the plain price. `money` formats the amount. */
export function linePriceLabel(line: { unitPriceAtSale: number; unitName?: string }, money: (n: number) => string): string {
  return line.unitName ? `${money(line.unitPriceAtSale)}/${unitShort(line.unitName)}` : money(line.unitPriceAtSale);
}

/**
 * Whether a quantity is acceptable: any amount above zero (up to QTY_DECIMALS decimals) when the
 * item is sold loose, otherwise a whole number of at least 1.
 */
export function isValidQty(quantity: number, loose: boolean): boolean {
  if (!Number.isFinite(quantity) || quantity <= 0) return false;
  if (!loose) return Number.isInteger(quantity);
  return Math.abs(roundQty(quantity) - quantity) < 1e-9;
}

/**
 * The weight (or other quantity) a rupee amount buys: Rs 100 of sugar at Rs 150/kg is 0.666667 kg.
 * Chosen so that price x quantity, rounded to the paisa, is exactly the amount asked for.
 */
export function qtyFromAmount(amount: number, unitPrice: number): number {
  if (!(amount > 0) || !(unitPrice > 0)) return 0;
  const target = round2(amount);
  const q = roundQty(target / unitPrice);
  if (lineGross(unitPrice, q) === target) return q;
  // Very high prices: nudge by the smallest step until the rounded line total matches.
  for (const step of [1, -1, 2, -2, 3, -3]) {
    const candidate = roundQty(q + step / QTY_FACTOR);
    if (candidate > 0 && lineGross(unitPrice, candidate) === target) return candidate;
  }
  return q;
}

/** Reads a typed quantity; null when it is not a usable number. Accepts "0.5", ".5", "1,5". */
export function parseQty(text: string): number | null {
  const cleaned = text.trim().replace(',', '.');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** Quantities compared at stored precision (stock after several loose sales can carry float noise). */
export const qtyAtLeast = (have: number, need: number) => roundQty(have) + 1e-9 >= roundQty(need);

/** Pieces in a sale for the cart badge: a loose line (500 g of sugar) or an item not in the system counts as one. */
export const cartPieceCount = (cart: Array<{ quantity: number; isCustom?: boolean; product: { soldLoose?: boolean } }>) =>
  cart.reduce((sum, item) => sum + (item.isCustom || item.product.soldLoose ? 1 : item.quantity), 0);
