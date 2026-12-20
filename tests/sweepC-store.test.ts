import { describe, it, expect } from 'vitest';
import {
  cartTotals,
  clampDiscount,
  addToCart,
  setLineQty,
  checkCartStock,
  uniqueReceiptNo,
  validateProductForm,
  variantKey,
  variantMatches,
} from '../src/components/store/storeLogic';
import { StoreCartItem, StoreProduct } from '../src/types';

const product = (over: Partial<StoreProduct> = {}): StoreProduct => ({
  id: 'p1',
  name: 'Uniform Shirt',
  category: 'Uniform',
  barcode: 'BC1',
  salePrice: 500,
  costPrice: 300,
  stockQty: 10,
  ...over,
});

const line = (over: Partial<StoreCartItem> = {}): StoreCartItem => ({
  product: product(),
  qty: 1,
  ...over,
});

describe('discount clamping', () => {
  it('discount above subtotal is stored clamped (500 - 1000 -> discount 500, total 0)', () => {
    const t = cartTotals([line()], 1000);
    expect(t.subtotal).toBe(500);
    expect(t.discount).toBe(500);
    expect(t.total).toBe(0);
  });
  it('negative discount cannot inflate the bill', () => {
    const t = cartTotals([line()], -500);
    expect(t.discount).toBe(0);
    expect(t.total).toBe(500);
  });
  it('NaN discount becomes 0', () => {
    expect(clampDiscount(NaN, 500)).toBe(0);
  });
  it('normal discount math: 2 x 500 - 150 = 850', () => {
    expect(cartTotals([line({ qty: 2 })], 150).total).toBe(850);
  });
});

describe('variant identity', () => {
  it('size+color composite key distinguishes colors of the same size', () => {
    expect(variantKey({ size: 'M', color: 'Blue' })).not.toBe(variantKey({ size: 'M', color: 'Red' }));
  });
  it('color-only variants merge with each other', () => {
    const cart = addToCart([line({ selectedVariant: { color: 'Blue' } })], line({ selectedVariant: { color: 'Blue' } }));
    expect(cart).toHaveLength(1);
    expect(cart[0].qty).toBe(2);
  });
  it('same size, different color stays separate lines', () => {
    const cart = addToCart(
      [line({ selectedVariant: { size: 'M', color: 'Blue' } })],
      line({ selectedVariant: { size: 'M', color: 'Red' } })
    );
    expect(cart).toHaveLength(2);
  });
  it('variantMatches finds "M Blue" against the stored variant (old size-only match failed)', () => {
    expect(variantMatches({ size: 'M', color: 'Blue' }, 'M Blue')).toBe(true);
    expect(variantMatches({ size: 'M', color: 'Red' }, 'M Blue')).toBe(false);
  });
});

describe('stock checks across variant lines', () => {
  it('setLineQty blocks oversell across lines of the same product', () => {
    const cart = [
      line({ qty: 6, selectedVariant: { size: 'M', color: 'Blue' } }),
      line({ qty: 4, selectedVariant: { size: 'M', color: 'Red' } }),
    ];
    // Stock 10, already 10 in cart: raising line 2 to 5 must be refused.
    expect(setLineQty(cart, 1, 5, () => 10)).toBeNull();
    const ok = setLineQty(cart, 1, 3, () => 10);
    expect(ok?.[1].qty).toBe(3);
  });
  it('checkCartStock revalidates against fresh stock', () => {
    const cart = [line({ qty: 8 })];
    const fresh = [product({ stockQty: 5 })];
    const r = checkCartStock(cart, fresh);
    expect(r.ok).toBe(false);
    expect(r.shortfalls[0]).toMatchObject({ requested: 8, available: 5 });
  });
});

describe('uniqueReceiptNo', () => {
  it('never repeats an existing receipt', () => {
    const existing = [{ receiptNo: 'REC-X' }];
    const seq = [0.5, 0.25, 0.75];
    let i = 0;
    const rand = () => seq[i++ % seq.length];
    const a = uniqueReceiptNo(existing, 1700000000000, rand);
    const b = uniqueReceiptNo([...existing, { receiptNo: a }], 1700000000000, rand);
    expect(a).not.toBe(b);
    expect(a).not.toBe('REC-X');
  });
});

describe('validateProductForm', () => {
  it('rejects zero/negative sale price and duplicate barcode', () => {
    expect(validateProductForm({ name: 'X', salePrice: 0, costPrice: 0, stockQty: 1 }, []).ok).toBe(false);
    expect(validateProductForm({ name: 'X', barcode: 'BC1', salePrice: 100, costPrice: 0, stockQty: 1 }, ['BC1']).ok).toBe(false);
  });
  it('accepts a valid product and rounds money', () => {
    const r = validateProductForm({ name: 'Notebook', salePrice: '250.999', costPrice: '100', stockQty: '40' }, []);
    expect(r.ok).toBe(true);
    expect(r.value?.salePrice).toBe(251);
  });
});
