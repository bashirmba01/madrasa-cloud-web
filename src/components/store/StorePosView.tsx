import React, { useState, useMemo, useEffect } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { dataService } from '../../services/dataService';
import { InlineAdd } from '../common/InlineAdd';
import { StoreProduct, StoreCartItem, StoreSale } from '../../types';
import { 
  ShoppingBag, Search, Plus, Minus, Trash2, Printer, 
  CheckCircle2, CreditCard, Sparkles, Shirt, BookOpen, 
  Pencil, Coffee, X, Receipt, Tag, ArrowRight, UserCheck
} from 'lucide-react';
import { EmptyState } from '../common/EmptyState';
import { formatCurrency, getLocalTodayIso } from '../../utils/formatters';
import {
  cartTotals,
  clampDiscount,
  addToCart,
  setLineQty,
  checkCartStock,
  cartQtyForProduct,
  uniqueReceiptNo,
  validateProductForm,
  uniqueBarcode,
  variantLabel,
  lineTotal,
  unitPriceFor,
} from './storeLogic';

export const StorePosView: React.FC = () => {
  const { t, language } = useLanguage();
  const isUrdu = language === 'ur';
  const settings = dataService.getSettings();
  const students = dataService.getStudents();

  const [products, setProducts] = useState<StoreProduct[]>(() => dataService.getStoreProducts());

  useEffect(() => {
    const syncStore = () => setProducts(dataService.getStoreProducts());
    window.addEventListener('madrasa_db_ready', syncStore);
    return () => window.removeEventListener('madrasa_db_ready', syncStore);
  }, []);
  const [cart, setCart] = useState<StoreCartItem[]>([]);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  // Uniform Variant Modal State
  const [selectedProductForVariant, setSelectedProductForVariant] = useState<StoreProduct | null>(null);

  // Checkout Modal State
  const [checkoutModalOpen, setCheckoutModalOpen] = useState<boolean>(false);
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'StudentAccount' | 'BankTransfer' | 'EasyPaisa'>('Cash');
  const [selectedStudentId, setSelectedStudentId] = useState<number | ''>('');
  const [discountAmount, setDiscountAmount] = useState<number>(0);

  // Active Completed Sale for Printing
  const [activeReceipt, setActiveReceipt] = useState<StoreSale | null>(null);
  const [receiptFormat, setReceiptFormat] = useState<'80mm' | 'a4'>('80mm');

  const [catTick, setCatTick] = useState(0);
  void catTick;
  const customStoreCategories: string[] = Array.isArray(dataService.getSettings().customStoreCategories) ? dataService.getSettings().customStoreCategories! : [];
  const categories = ['all', 'Uniform', 'Syllabus', 'Books', 'Stationery', 'Canteen', ...customStoreCategories.filter((c) => !['Uniform', 'Syllabus', 'Books', 'Stationery', 'Canteen'].includes(c))];

  const filteredProducts = useMemo(() => {
    return products.filter(p => {
      const matchSearch = p.name.toLowerCase().includes(search.toLowerCase()) || 
                          (p.nameUrdu && p.nameUrdu.includes(search)) || 
                          p.barcode.toLowerCase().includes(search.toLowerCase());
      const matchCat = selectedCategory === 'all' || p.category === selectedCategory;
      return matchSearch && matchCat;
    });
  }, [products, search, selectedCategory]);

  // Group C: totals come from tested logic — discount is clamped into
  // [0, subtotal] so negatives can't inflate the bill and the stored
  // discount always reconciles with subtotal/total.
  const totals = useMemo(() => cartTotals(cart, discountAmount), [cart, discountAmount]);
  const cartSubtotal = totals.subtotal;
  const cartTotal = totals.total;
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [productErrors, setProductErrors] = useState<string[]>([]);

  // Add / Restock Product Modal State
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [newProdForm, setNewProdForm] = useState({
    name: '',
    category: 'Books' as StoreProduct['category'],
    barcode: '',
    salePrice: 500,
    costPrice: 350,
    stockQty: 20,
  });
  const [storeNotice, setStoreNotice] = useState<string | null>(null);

  const handleSaveNewProduct = (e: React.FormEvent) => {
    e.preventDefault();
    const existingBarcodes = products.map(p => p.barcode);
    const result = validateProductForm(newProdForm, existingBarcodes);
    if (!result.ok || !result.value) {
      setProductErrors(result.errors);
      return;
    }
    setProductErrors([]);
    const prod: StoreProduct = {
      id: `stp_${Date.now()}`,
      name: result.value.name,
      category: newProdForm.category,
      barcode: result.value.barcode || uniqueBarcode(existingBarcodes),
      salePrice: result.value.salePrice,
      costPrice: result.value.costPrice,
      stockQty: result.value.stockQty,
    };
    dataService.saveStoreProduct(prod);
    if (prod.stockQty > 0 && prod.costPrice > 0) {
      dataService.addTransaction({
        type: 'Expense',
        category: 'Campus Store Purchase',
        amount: Math.round(prod.stockQty * prod.costPrice),
        date: getLocalTodayIso(),
        description: `Store Stock Purchase: ${prod.name} (x${prod.stockQty})`,
        partyName: 'Store Supplier',
      });
    }
    setProducts(dataService.getStoreProducts());
    setProductModalOpen(false);
    setNewProdForm({ name: '', category: 'Books', barcode: '', salePrice: 500, costPrice: 350, stockQty: 20 });
    setStoreNotice(`Added "${prod.name}" with ${prod.stockQty} units in stock.`);
    setTimeout(() => setStoreNotice(null), 3000);
  };

  const handleQuickRestock = (p: StoreProduct, addQty: number = 10) => {
    dataService.saveStoreProduct({ ...p, stockQty: (p.stockQty || 0) + addQty });
    if (p.costPrice > 0) {
      dataService.addTransaction({
        type: 'Expense',
        category: 'Campus Store Purchase',
        amount: Math.round(addQty * p.costPrice),
        date: getLocalTodayIso(),
        description: `Restock: ${p.name} (+${addQty})`,
        partyName: 'Store Supplier',
      });
    }
    setProducts(dataService.getStoreProducts());
    setStoreNotice(`Restocked +${addQty} units of "${p.name}".`);
    setTimeout(() => setStoreNotice(null), 2500);
  };

  const handleAddToCart = (product: StoreProduct, variant?: { size?: string; color?: string; price?: number }) => {
    if ((product.stockQty || 0) <= 0) {
      setStoreNotice(`"${product.name}" is Out of Stock! Click +10 Restock first.`);
      setTimeout(() => setStoreNotice(null), 3000);
      return;
    }
    if (product.variants && product.variants.length > 0 && !variant) {
      setSelectedProductForVariant(product);
      return;
    }

    setCart(prev => {
      // Group C: composite size+color identity (color-only variants used
      // to never merge; same-size different-color wrongly merged), and
      // immutable updates (prev state objects were mutated in place).
      const inCartTotalForProd = cartQtyForProduct(prev, product.id);
      if (inCartTotalForProd >= product.stockQty) {
        setStoreNotice(`Only ${product.stockQty} units of "${product.name}" available in stock.`);
        setTimeout(() => setStoreNotice(null), 2500);
        return prev;
      }
      return addToCart(prev, { product, qty: 1, selectedVariant: variant });
    });

    if (selectedProductForVariant) {
      setSelectedProductForVariant(null);
    }
  };

  const handleUpdateQty = (idx: number, delta: number) => {
    setCart(prev => {
      const item = prev[idx];
      if (!item) return prev;
      // Group C: stock is checked across ALL lines of the product (two
      // variant lines could each pass a per-line check and oversell 2x),
      // against fresh stock rather than the stale cart snapshot.
      const fresh = dataService.getStoreProducts().find(p => p.id === item.product.id);
      const stock = fresh ? Number(fresh.stockQty) || 0 : 0;
      const next = setLineQty(prev, idx, item.qty + delta, () => stock);
      if (next === null) {
        setStoreNotice(`Max available stock for "${item.product.name}" is ${stock} (all variants combined).`);
        setTimeout(() => setStoreNotice(null), 2500);
        return prev;
      }
      return next;
    });
  };

  const handleRemoveFromCart = (idx: number) => {
    setCart(prev => prev.filter((_, i) => i !== idx));
  };

  const handleCompleteSale = () => {
    if (cart.length === 0) return;

    const studentObj = students.find(s => s.id === Number(selectedStudentId));

    // Group C: a StudentAccount (ledger debit) sale with no student
    // selected debited nobody while claiming a ledger entry.
    if (paymentMethod === 'StudentAccount' && !studentObj) {
      setCheckoutError(isUrdu
        ? 'اسٹوڈنٹ لیجر کے لیے طالب علم منتخب کرنا لازمی ہے۔'
        : 'Select the student whose ledger will be debited, or choose another payment method.');
      return;
    }

    // Group C: revalidate against current stock — the cart snapshot can
    // be stale (another sale/restock may have changed quantities).
    const stockCheck = checkCartStock(cart, dataService.getStoreProducts());
    if (!stockCheck.ok) {
      const detail = stockCheck.shortfalls
        .map(s => `${s.productName}: requested ${s.requested}, available ${s.available}`)
        .join('; ');
      setCheckoutError(isUrdu
        ? `اسٹاک ناکافی ہے: ${detail}`
        : `Not enough stock: ${detail}. Adjust the cart and try again.`);
      setProducts(dataService.getStoreProducts());
      return;
    }
    setCheckoutError(null);

    const saleRecord: Omit<StoreSale, 'id'> = {
      receiptNo: uniqueReceiptNo(dataService.getStoreSales()),
      items: cart.map(item => ({
        productId: item.product.id,
        productName: item.product.name,
        category: item.product.category,
        qty: item.qty,
        unitPrice: unitPriceFor(item),
        total: lineTotal(item),
        variant: item.selectedVariant ? variantLabel(item.selectedVariant) || undefined : undefined
      })),
      subtotal: totals.subtotal,
      discount: totals.discount,
      totalAmount: totals.total,
      paymentMethod,
      studentId: studentObj ? studentObj.id : undefined,
      studentName: studentObj ? `${studentObj.fullName} (${studentObj.admissionNo})` : undefined,
      timestamp: new Date().toISOString(),
      cashierName: dataService.getCurrentUser()?.fullName || 'Cashier'
    };

    const saved = dataService.addStoreSale(saleRecord);
    setProducts(dataService.getStoreProducts());
    setActiveReceipt(saved);
    setCart([]);
    setDiscountAmount(0);
    setSelectedStudentId('');
    setCheckoutModalOpen(false);
  };

  return (
    <div className="p-3 sm:p-5 lg:p-6 space-y-6 max-w-[1920px] w-full mx-auto">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl lg:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <ShoppingBag className="w-6 h-6 text-emerald-500" />
            <span>{isUrdu ? 'کیمپس اسٹور و کتب خانہ' : 'Campus Store & POS'}</span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 font-bold">
              Fast Barcode Checkout
            </span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Fast barcode billing for Uniforms (Size Matrix), Syllabus Book Bundles, Stationery, and Canteen.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setProductModalOpen(true)}
            className="px-3.5 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isUrdu ? 'نئی چیز شامل کریں' : 'Add Product'}</span>
          </button>
          <div className="px-3 py-1.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-black flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Instant Cart Sync</span>
          </div>
        </div>
      </div>

      {storeNotice && (
        <div className="p-3 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-800 dark:text-amber-300 text-xs font-bold">
          {storeNotice}
        </div>
      )}

      {/* Main Grid: Left Catalog (2 Cols), Right Cart (1 Col) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Left: Product Catalog */}
        <div className="lg:col-span-2 space-y-4">
          {/* Search & Filter Bar */}
          <div className="glass-card rounded-2xl p-3 flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute inset-y-0 start-3.5 my-auto text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Scan barcode or search by uniform, book, stationery name..."
                className="w-full ps-10 pe-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 text-slate-900 dark:text-white placeholder-slate-400 text-xs focus:outline-none focus:border-emerald-500 font-mono"
              />
            </div>

            <div className="tab-scroll items-center gap-1.5 pb-1 sm:pb-0">
              {categories.map(cat => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black capitalize whitespace-nowrap transition-all ${
                    selectedCategory === cat
                      ? 'bg-emerald-600 text-white font-extrabold shadow-sm border border-emerald-500 scale-102'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700/60'
                  }`}
                >
                  {cat === 'all' ? 'All Items' : cat}
                </button>
              ))}
            </div>
          </div>

          {/* Products Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {filteredProducts.map(p => {
              const hasVariants = p.variants && p.variants.length > 0;
              const isBundle = p.bundleItems && p.bundleItems.length > 0;

              return (
                <div
                  key={p.id}
                  className="glass-card modern-card rounded-3xl p-4.5 border border-slate-200 dark:border-slate-800 hover:border-emerald-500/50 space-y-3 shadow-sm group relative overflow-hidden flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="p-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {p.category === 'Uniform' && <Shirt className="w-4 h-4 text-cyan-500" />}
                          {p.category === 'Syllabus' && <BookOpen className="w-4 h-4 text-emerald-500" />}
                          {p.category === 'Books' && <BookOpen className="w-4 h-4 text-amber-500" />}
                          {p.category === 'Stationery' && <Pencil className="w-4 h-4 text-purple-500" />}
                          {p.category === 'Canteen' && <Coffee className="w-4 h-4 text-rose-500" />}
                        </div>
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 font-mono">
                            {p.category}
                          </span>
                          <h3 className="text-sm font-black text-slate-900 dark:text-white leading-tight">
                            {p.name}
                          </h3>
                        </div>
                      </div>
                      <div className="text-end shrink-0">
                        <div className="text-base font-black text-emerald-600 dark:text-emerald-400 font-mono whitespace-nowrap">
                          {formatCurrency(p.salePrice)}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          Stock: {p.stockQty}
                        </div>
                      </div>
                    </div>

                    {isBundle && (
                      <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-800 dark:text-amber-300">
                        <div className="font-bold flex items-center gap-1 mb-1">
                          <Sparkles className="w-3 h-3" />
                          <span>Complete Syllabus Bundle:</span>
                        </div>
                        <ul className="list-disc list-inside text-[10px] text-slate-600 dark:text-slate-400 space-y-0.5">
                          {p.bundleItems!.slice(0, 3).map((b, i) => (
                            <li key={i}>{b.name} (x{b.qty})</li>
                          ))}
                          {p.bundleItems!.length > 3 && <li>+{p.bundleItems!.length - 3} more items</li>}
                        </ul>
                      </div>
                    )}

                    {hasVariants && (
                      <div className="flex items-center gap-1 flex-wrap">
                        {p.variants!.map((v, idx) => (
                          <span key={idx} className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                            {v.size} {v.price ? `(${formatCurrency(v.price)})` : ''}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 mt-2">
                    <button
                      type="button"
                      onClick={() => handleAddToCart(p)}
                      disabled={(p.stockQty || 0) <= 0}
                      className="flex-1 py-2 px-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs transition-all flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{(p.stockQty || 0) <= 0 ? 'Out of Stock' : hasVariants ? 'Choose Size & Add' : 'Add to Cart / شامل کریں'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickRestock(p, 10)}
                      title="Restock +10 units"
                      className="px-2.5 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-amber-500 hover:text-black text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-[11px] font-black cursor-pointer shrink-0"
                    >
                      +10
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Neon POS Cart Drawer */}
        <div className="glass-card modern-card rounded-3xl p-5 border border-slate-200 dark:border-slate-800 space-y-4 shadow-xl sticky top-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
            <h3 className="font-black text-slate-900 dark:text-white text-base flex items-center gap-2">
              <ShoppingBag className="w-5 h-5 text-emerald-500" />
              <span>Active Cart (بل کارٹ)</span>
            </h3>
            <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              {cart.reduce((s, i) => s + i.qty, 0)} Items
            </span>
          </div>

          {cart.length === 0 ? (
            <EmptyState
              icon={ShoppingBag}
              compact
              title="Cart is empty"
              description="Scan a barcode or tap a product to start billing."
            />
          ) : (
            <div className="space-y-3 max-h-[380px] overflow-y-auto pe-1 custom-scrollbar">
              {cart.map((item, idx) => {
                const itemPrice = item.selectedVariant?.price ?? item.product.salePrice;
                return (
                  <div
                    key={idx}
                    className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <h4 className="font-bold text-slate-900 dark:text-white truncate">
                        {item.product.name}
                      </h4>
                      {item.selectedVariant && (
                        <span className="text-[10px] font-mono text-cyan-600 dark:text-cyan-400 font-semibold">
                          {item.selectedVariant.size} {item.selectedVariant.color}
                        </span>
                      )}
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                        {settings.currency} {itemPrice.toLocaleString()} × {item.qty} = <span className="font-bold text-slate-900 dark:text-white">{settings.currency} {(itemPrice * item.qty).toLocaleString()}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleUpdateQty(idx, -1)}
                        className="p-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-300"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="font-mono font-black px-1 text-slate-900 dark:text-white">{item.qty}</span>
                      <button
                        onClick={() => handleUpdateQty(idx, 1)}
                        className="p-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-300"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <button
                        onClick={() => handleRemoveFromCart(idx)}
                        className="p-1 rounded-lg bg-rose-500/10 text-rose-600 hover:bg-rose-500/25 ms-1"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Cart Pricing Summary */}
          {cart.length > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs">
              <div className="flex justify-between text-slate-500 dark:text-slate-400">
                <span>Subtotal:</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">{settings.currency} {cartSubtotal.toLocaleString()}</span>
              </div>
              <div className="flex justify-between items-center text-slate-500 dark:text-slate-400">
                <span>Discount:</span>
                <input
                  type="number"
                  min="0"
                  max={cartSubtotal}
                  value={discountAmount || ''}
                  onChange={e => setDiscountAmount(clampDiscount(Number(e.target.value) || 0, cartSubtotal))}
                  placeholder="0"
                  className="w-20 px-2 py-1 text-end rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono text-xs focus:outline-none focus:border-emerald-500"
                />
              </div>
              {discountAmount > 0 && totals.discount < discountAmount && (
                <p className="text-[10px] text-amber-600 dark:text-amber-400 font-bold">
                  Discount capped at subtotal ({formatCurrency(totals.discount, settings)}).
                </p>
              )}
              <div className="flex justify-between font-black text-base text-slate-900 dark:text-white pt-2 border-t border-slate-100 dark:border-slate-800">
                <span>Total Payable:</span>
                <span className="font-mono text-emerald-600 dark:text-emerald-400">
                  {formatCurrency(cartTotal, settings)}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setCheckoutModalOpen(true)}
                className="w-full py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 cursor-pointer mt-2"
              >
                <span>Checkout & Print Bill / بل بنائیں</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* --- UNIFORM VARIANT PICKER MODAL --- */}
      {selectedProductForVariant && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="font-black text-slate-900 dark:text-white text-base">Select Uniform Size & Variant</h3>
                <p className="text-xs text-slate-500">{selectedProductForVariant.name}</p>
              </div>
              <button onClick={() => setSelectedProductForVariant(null)} className="text-slate-400 hover:text-slate-900 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              {selectedProductForVariant.variants?.map((v, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => handleAddToCart(selectedProductForVariant, v)}
                  className="w-full p-3 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-emerald-500 flex items-center justify-between text-xs font-bold transition-all hover:bg-emerald-500/5 cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <Tag className="w-4 h-4 text-cyan-500" />
                    <span className="text-slate-900 dark:text-white">{v.size} {v.color ? `(${v.color})` : ''}</span>
                    {v.stock !== undefined && (
                      <span className="text-[10px] font-mono text-slate-400">Stock: {v.stock}</span>
                    )}
                  </div>
                  <div className="font-mono text-emerald-600 dark:text-emerald-400">
                    {formatCurrency(v.price ?? selectedProductForVariant.salePrice, settings)}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* --- CHECKOUT PAYMENT MODAL --- */}
      {checkoutModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-black text-slate-900 dark:text-white text-base flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-emerald-500" />
                <span>Complete Payment / ادائیگی مکمل کریں</span>
              </h3>
              <button onClick={() => setCheckoutModalOpen(false)} className="text-slate-400 hover:text-slate-900 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              {checkoutError && (
                <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 font-bold">
                  {checkoutError}
                </div>
              )}
              {/* Payment Mode Selector */}
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1.5">Payment Method *</label>
                <div className="grid grid-cols-2 gap-2">
                  {(['Cash', 'StudentAccount', 'BankTransfer', 'EasyPaisa'] as const).map(mode => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setPaymentMethod(mode)}
                      className={`p-3 rounded-2xl border text-center font-black transition-all cursor-pointer ${
                        paymentMethod === mode
                          ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {mode === 'Cash' && '💵 Cash Counter'}
                      {mode === 'StudentAccount' && '🎓 Student Ledger Debit'}
                      {mode === 'BankTransfer' && '🏦 Bank Transfer'}
                      {mode === 'EasyPaisa' && '📱 EasyPaisa / JazzCash'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Optional Student Account Selector */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-slate-700 dark:text-slate-300 font-bold">
                    Link to Student / طالب علم کا انتخاب {paymentMethod === 'StudentAccount' ? '(Required for ledger debit *)' : '(Optional)'}
                  </label>
                  <InlineAdd kind="student" label="+ Add Student" onCreated={(s) => setSelectedStudentId(s.id)} />
                </div>
                <select
                  value={selectedStudentId}
                  onChange={e => setSelectedStudentId(e.target.value ? Number(e.target.value) : '')}
                  className="w-full p-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-bold focus:outline-none"
                >
                  <option value="">-- Walk-in / Anonymous Customer --</option>
                  {students.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.admissionNo}: {s.fullName} ({s.fatherName})
                    </option>
                  ))}
                </select>
              </div>

              {/* Total Summary */}
              <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex justify-between items-center">
                <span className="text-slate-700 dark:text-slate-300 font-bold">Total Amount to Pay:</span>
                <span className="font-mono text-xl font-black text-emerald-600 dark:text-emerald-400">
                  {formatCurrency(cartTotal, settings)}
                </span>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCheckoutModalOpen(false)}
                  className="flex-1 py-3 rounded-2xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleCompleteSale}
                  className="flex-1 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm shadow-lg shadow-emerald-500/20"
                >
                  Confirm & Print Slip
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* --- RECEIPT PRINT MODAL --- */}
      {activeReceipt && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 print-modal-container">
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto print:max-h-none print:overflow-visible rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-6 shadow-2xl space-y-4 print-sheet-root">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800 no-print">
              <h3 className="font-black text-slate-900 dark:text-white text-base flex items-center gap-2">
                <Receipt className="w-4 h-4 text-emerald-500" />
                <span>Store Sale Receipt / رسید</span>
              </h3>
              <div className="flex items-center gap-2">
                <select
                  value={receiptFormat}
                  onChange={e => setReceiptFormat(e.target.value as any)}
                  className="px-2 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 border text-xs font-bold"
                >
                  <option value="80mm">80mm Thermal</option>
                  <option value="a4">A4 Slip</option>
                </select>
                <button onClick={() => setActiveReceipt(null)} className="text-slate-400 hover:text-slate-900 dark:hover:text-white">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Printable Receipt Body */}
            <div className={`print-area p-4 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs space-y-3 font-mono ${receiptFormat === '80mm' ? 'max-w-[80mm] mx-auto' : ''}`}>
              <div className="text-center space-y-1 pb-2 border-b border-dashed border-slate-300 dark:border-slate-700">
                <h2 className="font-black text-sm text-slate-900 dark:text-white">{settings.schoolNameEn || settings.madrasaNameEn}</h2>
                <p className="text-[10px] text-slate-500">{settings.address || settings.addressUr}</p>
                <p className="text-[10px] text-slate-500">Tel: {settings.phonePrimary}</p>
                <div className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 pt-1">
                  Receipt #{activeReceipt.receiptNo}
                </div>
                <div className="text-[9px] text-slate-400">{new Date(activeReceipt.timestamp).toLocaleString()}</div>
              </div>

              {activeReceipt.studentName && (
                <div className="text-[10px] text-slate-700 dark:text-slate-300">
                  <span className="font-bold">Customer / Student:</span> {activeReceipt.studentName}
                </div>
              )}

              <div className="space-y-1.5 py-2 border-b border-dashed border-slate-300 dark:border-slate-700">
                {activeReceipt.items.map((item, idx) => (
                  <div key={idx} className="flex justify-between text-[11px]">
                    <span className="truncate max-w-[140px]">{item.productName} {item.variant ? `(${item.variant})` : ''} x{item.qty}</span>
                    <span className="font-bold">{formatCurrency(item.total, settings)}</span>
                  </div>
                ))}
              </div>

              <div className="space-y-1 text-[11px]">
                <div className="flex justify-between text-slate-500">
                  <span>Subtotal:</span>
                  <span>{formatCurrency(activeReceipt.subtotal, settings)}</span>
                </div>
                {activeReceipt.discount > 0 && (
                  <div className="flex justify-between text-rose-500">
                    <span>Discount:</span>
                    <span>-{formatCurrency(activeReceipt.discount, settings)}</span>
                  </div>
                )}
                <div className="flex justify-between font-black text-sm text-slate-900 dark:text-white pt-1 border-t border-slate-300 dark:border-slate-700">
                  <span>Total Paid:</span>
                  <span>{formatCurrency(activeReceipt.totalAmount, settings)}</span>
                </div>
                <div className="text-[9px] text-slate-400 text-center pt-2">
                  Payment Mode: {activeReceipt.paymentMethod} • Cashier: {activeReceipt.cashierName}
                </div>
                <div className="text-[9px] text-center text-slate-400 italic">
                  Thank you for your visit! (شُكْرًا لَكُمْ)
                </div>
              </div>
            </div>

            <div className="flex gap-3 no-print pt-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="w-full py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs transition-all flex items-center justify-center gap-2 shadow-sm"
              >
                <Printer className="w-4 h-4" />
                <span>Print Receipt (پرنٹ کریں)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- ADD STORE PRODUCT MODAL --- */}
      {productModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-black text-slate-900 dark:text-white text-base">
                {isUrdu ? 'نیا اسٹور آئٹم شامل کریں' : 'Add Store Product & Opening Stock'}
              </h3>
              <button onClick={() => setProductModalOpen(false)} className="text-slate-400 hover:text-slate-900 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveNewProduct} className="space-y-3 text-xs">
              {productErrors.length > 0 && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 font-bold space-y-1">
                  {productErrors.map((err, i) => <p key={i}>• {err}</p>)}
                </div>
              )}
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Product Name *</label>
                <input
                  type="text"
                  required
                  value={newProdForm.name}
                  onChange={e => setNewProdForm({ ...newProdForm, name: e.target.value })}
                  placeholder="e.g. Grade 5 Syllabus Bundle"
                  className="w-full p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-bold text-slate-700 dark:text-slate-300">Category</label>
                    <InlineAdd kind="category" settingsKey="customStoreCategories" label="+ Add Category" onCreated={(c) => { setCatTick((t) => t + 1); setNewProdForm({ ...newProdForm, category: c.name }); }} />
                  </div>
                  <select
                    value={newProdForm.category}
                    onChange={e => setNewProdForm({ ...newProdForm, category: e.target.value as any })}
                    className="w-full p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
                  >
                    <option value="Books">Books</option>
                    <option value="Syllabus">Syllabus</option>
                    <option value="Uniform">Uniform</option>
                    <option value="Stationery">Stationery</option>
                    <option value="Canteen">Canteen</option>
                    {customStoreCategories.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Opening Stock *</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={newProdForm.stockQty}
                    onChange={e => setNewProdForm({ ...newProdForm, stockQty: Number(e.target.value) })}
                    className="w-full p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Purchase Cost</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={newProdForm.costPrice}
                    onChange={e => setNewProdForm({ ...newProdForm, costPrice: Number(e.target.value) })}
                    className="w-full p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Sale Price *</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={newProdForm.salePrice}
                    onChange={e => setNewProdForm({ ...newProdForm, salePrice: Number(e.target.value) })}
                    className="w-full p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-emerald-600 dark:text-emerald-400 font-mono font-bold"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Barcode (blank = auto-generate)</label>
                <input
                  type="text"
                  value={newProdForm.barcode}
                  onChange={e => setNewProdForm({ ...newProdForm, barcode: e.target.value })}
                  placeholder="e.g. BC100001"
                  className="w-full p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                />
              </div>
              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => setProductModalOpen(false)} className="flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 font-bold text-slate-600 dark:text-slate-300">Cancel</button>
                <button type="submit" className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black">Save Product</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
