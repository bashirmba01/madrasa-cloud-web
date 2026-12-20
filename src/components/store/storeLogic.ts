import { StoreCartItem, StoreProduct, StoreSale } from '../../types';

/**
 * Pure store POS math/validation (Group C sweep).
 *
 * Defects this module exists to prevent:
 * - Discount input accepted negatives (total = subtotal - (-500) inflated
 *   the bill) and discounts above the subtotal were stored raw, so the
 *   saved sale read `discount: 1000, subtotal: 500, total: 0`.
 * - Variant identity used `size || color` but compared against size only:
 *   color-only variants never merged, same-size/different-color wrongly did.
 * - Quantity edits checked a single cart line against stock instead of the
 *   total across all lines of the same product (2x oversell).
 * - Receipt numbers `REC-${Date.now().slice(-6)}` repeated every ~16.7 min.
 * - Variant stock decrement matched `variant.size === "Size Color"` and so
 *   never fired when a color was present.
 */

export function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/** Composite variant identity: size AND color (empty string when absent). */
export function variantKey(v?: { size?: string; color?: string } | null): string {
  return `${String(v?.size || '').trim()}|${String(v?.color || '').trim()}`;
}

export function variantLabel(v?: { size?: string; color?: string } | null): string {
  return [v?.size, v?.color].map((s) => String(s || '').trim()).filter(Boolean).join(' ');
}

/** Does a stored variant match the sale item's variant label/key? */
export function variantMatches(
  variant: { size?: string; color?: string; barcode?: string },
  itemVariantLabel: string | undefined,
  itemBarcode?: string
): boolean {
  if (itemBarcode && variant.barcode && variant.barcode === itemBarcode) return true;
  const label = String(itemVariantLabel || '').trim();
  if (!label) return false;
  if (variantLabel(variant) === label) return true;
  // Legacy sales stored only the size; accept an exact size-only match.
  return !!variant.size && !variant.color && variant.size === label;
}

export function unitPriceFor(item: StoreCartItem): number {
  const v = item.selectedVariant?.price;
  return Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : Number(item.product.salePrice) || 0;
}

export function lineTotal(item: StoreCartItem): number {
  return round2(unitPriceFor(item) * (Number(item.qty) || 0));
}

export function cartSubtotal(cart: StoreCartItem[]): number {
  return round2((cart || []).reduce((s, i) => s + lineTotal(i), 0));
}

/** Discount is always clamped into [0, subtotal]; NaN/negative become 0. */
export function clampDiscount(discount: number, subtotal: number): number {
  const d = Number(discount);
  const sub = Math.max(0, Number(subtotal) || 0);
  if (!Number.isFinite(d) || d <= 0) return 0;
  return round2(Math.min(d, sub));
}

export interface CartTotals {
  subtotal: number;
  discount: number; // clamped value that must be stored on the sale
  total: number;
}

export function cartTotals(cart: StoreCartItem[], discountInput: number): CartTotals {
  const subtotal = cartSubtotal(cart);
  const discount = clampDiscount(discountInput, subtotal);
  return { subtotal, discount, total: round2(subtotal - discount) };
}

/** Total quantity of one product across every cart line (all variants). */
export function cartQtyForProduct(cart: StoreCartItem[], productId: string): number {
  return (cart || [])
    .filter((i) => i.product.id === productId)
    .reduce((s, i) => s + (Number(i.qty) || 0), 0);
}

export interface StockCheck {
  ok: boolean;
  shortfalls: { productId: string; productName: string; requested: number; available: number }[];
}

/**
 * Revalidate a cart against CURRENT product stock (the cart holds a stale
 * product snapshot from when the item was added).
 */
export function checkCartStock(cart: StoreCartItem[], products: StoreProduct[]): StockCheck {
  const byId = new Map((products || []).map((p) => [p.id, p]));
  const shortfalls: StockCheck['shortfalls'] = [];
  const seen = new Set<string>();
  for (const item of cart || []) {
    const pid = item.product.id;
    if (seen.has(pid)) continue;
    seen.add(pid);
    const fresh = byId.get(pid);
    const available = fresh ? Number(fresh.stockQty) || 0 : 0;
    const requested = cartQtyForProduct(cart, pid);
    if (!fresh || requested > available) {
      shortfalls.push({
        productId: pid,
        productName: fresh?.name || item.product.name,
        requested,
        available,
      });
    }
  }
  return { ok: shortfalls.length === 0, shortfalls };
}

/** Immutable add: merges with an existing line only on exact variant match. */
export function addToCart(cart: StoreCartItem[], item: StoreCartItem): StoreCartItem[] {
  const key = variantKey(item.selectedVariant);
  const idx = (cart || []).findIndex(
    (i) => i.product.id === item.product.id && variantKey(i.selectedVariant) === key
  );
  if (idx === -1) return [...(cart || []), { ...item }];
  return cart.map((i, j) => (j === idx ? { ...i, qty: i.qty + item.qty } : i));
}

/**
 * Immutable quantity change. Returns the new cart, or null when the change
 * would exceed the product's stock across all lines.
 */
export function setLineQty(
  cart: StoreCartItem[],
  index: number,
  qty: number,
  stockFor: (productId: string) => number
): StoreCartItem[] | null {
  const line = (cart || [])[index];
  if (!line) return null;
  const next = Math.max(0, Math.floor(Number(qty) || 0));
  const others = cartQtyForProduct(cart, line.product.id) - (Number(line.qty) || 0);
  if (others + next > stockFor(line.product.id)) return null;
  if (next === 0) return cart.filter((_, j) => j !== index);
  return cart.map((i, j) => (j === index ? { ...i, qty: next } : i));
}

/**
 * Collision-resistant receipt number: base36 timestamp + random suffix,
 * checked against existing receipts (old scheme cycled every ~16.7 min).
 */
export function uniqueReceiptNo(
  existing: Pick<StoreSale, 'receiptNo'>[],
  now: number = Date.now(),
  rand: () => number = Math.random
): string {
  const taken = new Set((existing || []).map((s) => s.receiptNo));
  for (let attempt = 0; attempt < 50; attempt++) {
    const suffix = Math.floor(rand() * 36 ** 4).toString(36).toUpperCase().padStart(4, '0');
    const candidate = `REC-${now.toString(36).toUpperCase()}${attempt > 0 ? attempt : ''}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `REC-${now.toString(36).toUpperCase()}-${Math.floor(rand() * 1e9)}`;
}

export interface ProductFormInput {
  name: string;
  barcode?: string;
  salePrice: string | number;
  costPrice: string | number;
  stockQty: string | number;
}

export function validateProductForm(
  input: ProductFormInput,
  existingBarcodes: string[]
): { ok: boolean; errors: string[]; value?: { name: string; barcode: string; salePrice: number; costPrice: number; stockQty: number } } {
  const errors: string[] = [];
  const name = String(input.name || '').trim();
  if (!name) errors.push('Product name is required.');

  const salePrice = Number(input.salePrice);
  if (!Number.isFinite(salePrice)) errors.push('Sale price must be a number.');
  else if (salePrice <= 0) errors.push('Sale price must be greater than 0.');

  const costPrice = Number(input.costPrice);
  if (!Number.isFinite(costPrice)) errors.push('Cost price must be a number.');
  else if (costPrice < 0) errors.push('Cost price cannot be negative.');

  const stockQty = Number(input.stockQty);
  if (!Number.isFinite(stockQty)) errors.push('Opening stock must be a number.');
  else if (!Number.isInteger(stockQty) || stockQty < 0) errors.push('Opening stock must be a whole number of 0 or more.');

  const barcode = String(input.barcode || '').trim();
  if (barcode && (existingBarcodes || []).some((b) => String(b).trim().toLowerCase() === barcode.toLowerCase())) {
    errors.push(`Barcode ${barcode} is already used by another product.`);
  }

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    errors,
    value: { name, barcode, salePrice: round2(salePrice), costPrice: round2(costPrice), stockQty },
  };
}

/** Generate a barcode that is not already taken (old 4-digit random collided). */
export function uniqueBarcode(existingBarcodes: string[], rand: () => number = Math.random): string {
  const taken = new Set((existingBarcodes || []).map((b) => String(b).trim().toLowerCase()));
  for (let i = 0; i < 100; i++) {
    const candidate = `BC${Math.floor(100000 + rand() * 900000)}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  return `BC${Date.now()}`;
}
