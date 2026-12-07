// src/components/BackdatedSaleModal.tsx
import React, { useState, useEffect, useMemo } from 'react';
import { 
  History, 
  Calendar, 
  ShoppingBag, 
  Search, 
  Plus, 
  Trash2, 
  Check, 
  X, 
  User, 
  CreditCard, 
  Banknote, 
  QrCode, 
  AlertCircle,
  PackageCheck,
  Image as ImageIcon,
  Edit3,
  StickyNote,
  ZoomIn,
  ChevronDown,
  ChevronUp,
  Eye
} from 'lucide-react';
import { db } from '../db';
import type { 
  Order, 
  ProductVariant, 
  SalesChannel, 
  PaymentMethodType, 
  GenderType, 
  AgeRangeType, 
  NationalityType, 
  UserAccount
} from '../types';
import { SALES_CHANNEL_CONFIG, GENDER_CONFIG, AGE_RANGE_CONFIG } from '../types';
import { CloudSync } from '../services/cloudSync';
import { SoundEffects } from '../services/soundEffects';

export function isBackdatedOrder(order: Order): boolean {
  return Boolean(
    order.isBackdated ||
    (order.localOrderId && order.localOrderId.startsWith('BKD-')) ||
    (order.shiftId && order.shiftId.startsWith('SHIFT-BACKDATED-'))
  );
}

function toLocalDateStr(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '2026-11-11';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toLocalTimeStr(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '12:00';
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${min}`;
}

interface BackdatedSaleModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser?: UserAccount | null;
  editingOrder?: Order | null;
  onSaleSaved?: (order: Order) => void;
}

interface BackdatedCartItem {
  variantId: string;
  productName: string;
  sku: string;
  category?: string;
  imageUrl?: string;
  attributes: Record<string, string>;
  qty: number;
  unitPrice: number;
  costPrice: number;
  lineTotal: number;
}

const QUICK_NOTE_TAGS = [
  'ลงยอดย้อนหลังวันเปิดร้าน',
  'ตัดสต็อกย้อนหลัง',
  'แยกสต็อกล็อตเก่า',
  'บิลจดมือหน้าร้าน'
];

export const BackdatedSaleModal: React.FC<BackdatedSaleModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  editingOrder = null,
  onSaleSaved
}) => {
  // Active editing order (either passed via prop or chosen from existing list)
  const [activeEditOrder, setActiveEditOrder] = useState<Order | null>(null);
  const [existingBackdatedOrders, setExistingBackdatedOrders] = useState<Order[]>([]);
  const [showExistingPicker, setShowExistingPicker] = useState(false);

  // Date & Time states
  const [saleDate, setSaleDate] = useState('2026-11-11');
  const [saleTime, setSaleTime] = useState('14:30');
  
  // Cashier & Staff
  const [cashierName, setCashierName] = useState(currentUser?.name || 'แอดมิน');
  
  // Channel
  const [salesChannel, setSalesChannel] = useState<SalesChannel>('STORE_FRONT');
  const [onlineOrderRef, setOnlineOrderRef] = useState('');

  // Customer & Demographics
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | undefined>();
  const [customerName, setCustomerName] = useState('');
  const [customerGender, setCustomerGender] = useState<GenderType>('FEMALE');
  const [customerAgeRange, setCustomerAgeRange] = useState<AgeRangeType>('25_29');
  const [customerNationality, setCustomerNationality] = useState<NationalityType>('THAI');
  const [customerProvince, setCustomerProvince] = useState('นครราชสีมา');

  // Products & Cart
  const [allVariants, setAllVariants] = useState<ProductVariant[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [selectedCatFilter, setSelectedCatFilter] = useState<string>('ALL');
  const [showVisualCatalog, setShowVisualCatalog] = useState(false);
  const [previewVariant, setPreviewVariant] = useState<{
    productName: string;
    sku: string;
    imageUrl: string;
    salePrice?: number;
    shopStock?: number;
    warehouseStock?: number;
    variantObj?: ProductVariant;
  } | null>(null);
  const [cartItems, setCartItems] = useState<BackdatedCartItem[]>([]);
  
  // Custom non-catalog item input
  const [showCustomItemInput, setShowCustomItemInput] = useState(false);
  const [customItemName, setCustomItemName] = useState('');
  const [customItemPrice, setCustomItemPrice] = useState('350');
  const [customItemQty, setCustomItemQty] = useState(1);

  // Payment, Stock & Notes
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodType>('PROMPTPAY');
  const [deductStock, setDeductStock] = useState(false);
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const resetFormForNew = () => {
    setActiveEditOrder(null);
    setSaleDate('2026-11-11');
    setSaleTime('14:30');
    setCashierName(currentUser?.name || 'แอดมิน');
    setSalesChannel('STORE_FRONT');
    setOnlineOrderRef('');
    setSelectedCustomerId(undefined);
    setCustomerName('');
    setCustomerGender('FEMALE');
    setCustomerAgeRange('25_29');
    setCustomerNationality('THAI');
    setCustomerProvince('นครราชสีมา');
    setCartItems([]);
    setProductSearch('');
    setSelectedCatFilter('ALL');
    setShowVisualCatalog(false);
    setPaymentMethod('PROMPTPAY');
    setDeductStock(false);
    setNotes('');
  };

  const loadOrderIntoForm = (ord: Order, variantsList: ProductVariant[]) => {
    const variantMap = new Map<string, ProductVariant>();
    variantsList.forEach(v => variantMap.set(v.id, v));

    setActiveEditOrder(ord);
    setSaleDate(toLocalDateStr(ord.timestamp));
    setSaleTime(toLocalTimeStr(ord.timestamp));
    setCashierName(ord.cashierName || currentUser?.name || 'แอดมิน');
    setSalesChannel(ord.salesChannel || 'STORE_FRONT');
    setOnlineOrderRef(ord.onlineOrderRef || '');
    setSelectedCustomerId(ord.customerId);
    setCustomerName(ord.customerName || '');
    setCustomerGender(ord.customerGender || 'FEMALE');
    setCustomerAgeRange(ord.customerAgeRange || '25_29');
    setCustomerNationality(ord.customerNationality || 'THAI');
    setCustomerProvince(ord.customerProvince || 'นครราชสีมา');

    const hydratedItems: BackdatedCartItem[] = (ord.items || []).map(it => {
      const liveVar = variantMap.get(it.variantId);
      return {
        variantId: it.variantId,
        productName: it.productName,
        sku: it.sku,
        category: it.category || liveVar?.category,
        imageUrl: it.imageUrl || liveVar?.imageUrl,
        attributes: it.attributes || liveVar?.attributes || {},
        qty: it.qty,
        unitPrice: it.unitPrice,
        costPrice: it.costPrice || liveVar?.costPrice || 0,
        lineTotal: it.lineTotal
      };
    });
    setCartItems(hydratedItems);
    setPaymentMethod(ord.payments?.[0]?.method || 'PROMPTPAY');
    setDeductStock(ord.isStockDeducted === true);
    setNotes(ord.backdatedNote || '');
    setShowExistingPicker(false);
  };

  useEffect(() => {
    if (isOpen) {
      Promise.all([
        db.variants.filter(v => v.isActive !== false).toArray(),
        db.orders.toArray()
      ]).then(([vars, allOrds]) => {
        setAllVariants(vars);
        const bkdList = allOrds
          .filter(o => o.status === 'COMPLETED' && isBackdatedOrder(o))
          .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
        setExistingBackdatedOrders(bkdList);

        if (editingOrder) {
          loadOrderIntoForm(editingOrder, vars);
        } else {
          resetFormForNew();
        }
      });
    }
  }, [isOpen, editingOrder]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    allVariants.forEach(v => {
      if (v.category) set.add(v.category);
    });
    return Array.from(set);
  }, [allVariants]);

  const filteredVariants = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q && !showVisualCatalog && selectedCatFilter === 'ALL') return [];

    return allVariants
      .filter(v => {
        if (selectedCatFilter !== 'ALL' && v.category !== selectedCatFilter) return false;
        if (!q) return true;
        const attrStr = Object.values(v.attributes || {}).join(' ').toLowerCase();
        return (
          v.productName.toLowerCase().includes(q) ||
          v.sku.toLowerCase().includes(q) ||
          (v.barcode || '').toLowerCase().includes(q) ||
          attrStr.includes(q) ||
          (v.category || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 30);
  }, [allVariants, productSearch, selectedCatFilter, showVisualCatalog]);

  if (!isOpen) return null;

  // Add catalog item to backdated cart
  const handleAddToCart = (v: ProductVariant) => {
    SoundEffects.playBeep();
    setCartItems(prev => {
      const existing = prev.find(item => item.variantId === v.id);
      if (existing) {
        return prev.map(item => 
          item.variantId === v.id 
            ? { ...item, qty: item.qty + 1, lineTotal: (item.qty + 1) * item.unitPrice }
            : item
        );
      }
      return [
        ...prev,
        {
          variantId: v.id,
          productName: v.productName,
          sku: v.sku,
          category: v.category,
          imageUrl: v.imageUrl,
          attributes: v.attributes || {},
          qty: 1,
          unitPrice: v.salePrice,
          costPrice: v.costPrice || 0,
          lineTotal: v.salePrice
        }
      ];
    });
    setProductSearch('');
  };

  // Add custom manual item
  const handleAddCustomItem = () => {
    if (!customItemName.trim()) {
      alert('กรุณากรอกชื่อสินค้า');
      return;
    }
    let price = parseFloat(customItemPrice) || 0;
    let qty = Math.max(1, customItemQty);

    // Guard against swapping Price and Quantity inputs
    if (price === 1 && qty >= 10) {
      const confirmSwap = confirm(
        `⚠️ แจ้งเตือนความผิดพลาดที่อาจเกิดขึ้น:\n` +
        `คุณระบุ "ราคาต่อหน่วย = 1 บาท" และ "จำนวน = ${qty} ชิ้น" สำหรับ "${customItemName.trim()}"\n\n` +
        `คุณต้องการสลับเป็น:\n` +
        `• ราคา: ${qty.toLocaleString()} บาท\n` +
        `• จำนวน: 1 ชิ้น\n` +
        `ใช่หรือไม่? (แนะนำให้กด [OK] หากตั้งใจบันทึก 1 ชิ้น ในราคา ${qty} บาท)`
      );
      if (confirmSwap) {
        price = qty;
        qty = 1;
        setCustomItemPrice(price.toString());
        setCustomItemQty(1);
      } else {
        const doubleConfirm = confirm(`ยืนยันจะขายในราคาชิ้นละ 1 บาท จำนวน ${qty} ชิ้น จริงหรือไม่?`);
        if (!doubleConfirm) return;
      }
    } else if (qty >= 50) {
      const confirmLargeQty = confirm(`⚠️ คุณกำลังระบุจำนวนมากถึง ${qty} ชิ้น กรุณายืนยันว่าไม่ใช่การใส่ราคาในช่องจำนวน`);
      if (!confirmLargeQty) return;
    }

    const newItem: BackdatedCartItem = {
      variantId: `custom-bkd-${Date.now()}`,
      productName: customItemName.trim(),
      sku: 'CUSTOM-ITEM',
      category: 'สินค้าสั่งพิเศษ/ย้อนหลัง',
      attributes: { 'รายการ': 'บันทึกย้อนหลัง' },
      qty,
      unitPrice: price,
      costPrice: 0,
      lineTotal: qty * price
    };
    setCartItems(prev => [...prev, newItem]);
    setCustomItemName('');
    setCustomItemPrice('350');
    setCustomItemQty(1);
    setShowCustomItemInput(false);
  };

  const handleUpdateItemQty = (idx: number, newQty: number) => {
    if (newQty <= 0) {
      setCartItems(prev => prev.filter((_, i) => i !== idx));
      return;
    }
    setCartItems(prev => prev.map((it, i) => 
      i === idx ? { ...it, qty: newQty, lineTotal: newQty * it.unitPrice } : it
    ));
  };

  const handleUpdateItemPrice = (idx: number, newPrice: number) => {
    setCartItems(prev => prev.map((it, i) => 
      i === idx ? { ...it, unitPrice: newPrice, lineTotal: it.qty * newPrice } : it
    ));
  };

  const handleRemoveItem = (idx: number) => {
    setCartItems(prev => prev.filter((_, i) => i !== idx));
  };

  // Calculations
  const subtotal = cartItems.reduce((acc, it) => acc + it.lineTotal, 0);
  const netTotal = subtotal;
  const catalogItemsCount = cartItems.filter(it => !it.variantId.startsWith('custom-')).length;
  const undeductedBackdatedCount = existingBackdatedOrders.filter(o => o.isStockDeducted !== true).length;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cartItems.length === 0) {
      alert('กรุณาเลือกสินค้าอย่างน้อย 1 รายการ');
      return;
    }
    if (!saleDate) {
      alert('กรุณาระบุวันที่ขาย');
      return;
    }

    if (deductStock && catalogItemsCount === 0) {
      const proceed = confirm(
        '⚠️ รายการในบิลนี้เป็น "สินค้านอกแคตตาล็อก" ทั้งหมด (ไม่ได้เลือกจากสต็อกในระบบ)\n' +
        'หากต้องการตัดสต็อกสินค้าจริง กรุณากดยกเลิกแล้วเลือกสินค้าจากแคตตาล็อก (ที่มีภาพสินค้า) แทน\n\n' +
        'ต้องการบันทึกต่อโดยไม่ตัดสต็อกหรือไม่?'
      );
      if (!proceed) return;
    }

    setIsSaving(true);
    try {
      const combinedDateTime = new Date(`${saleDate}T${saleTime || '12:00'}:00`);
      const isoTimestamp = combinedDateTime.toISOString();
      const datePart = saleDate.replace(/-/g, '');
      const randSuffix = Math.floor(1000 + Math.random() * 9000);

      const isEdit = Boolean(activeEditOrder);
      const localOrderId = isEdit && activeEditOrder
        ? activeEditOrder.localOrderId
        : `BKD-${datePart}-${randSuffix}`;

      const orderId = isEdit && activeEditOrder
        ? activeEditOrder.id
        : `ord-bkd-${Date.now()}-${randSuffix}`;

      const finalOrder: Order = {
        ...(activeEditOrder || {}),
        id: orderId,
        localOrderId,
        timestamp: isoTimestamp,
        cashierId: activeEditOrder?.cashierId || currentUser?.id || 'admin',
        cashierName: cashierName.trim() || 'แอดมิน',
        shiftId: `SHIFT-BACKDATED-${datePart}`,
        customerId: selectedCustomerId,
        customerName: customerName.trim() || undefined,
        customerGender,
        customerAgeRange,
        customerNationality,
        customerProvince: customerNationality === 'THAI' ? customerProvince : undefined,
        salesChannel,
        onlineOrderRef: onlineOrderRef.trim() || undefined,
        items: cartItems.map(it => ({
          variantId: it.variantId,
          productName: it.productName,
          sku: it.sku,
          category: it.category,
          imageUrl: it.imageUrl,
          attributes: it.attributes,
          qty: it.qty,
          unitPrice: it.unitPrice,
          costPrice: it.costPrice,
          lineTotal: it.lineTotal
        })),
        subtotal,
        promoDiscount: 0,
        netTotal,
        branch: activeEditOrder?.branch || 'SHOP',
        payments: [{
          method: paymentMethod,
          amount: netTotal
        }],
        cashReceived: paymentMethod === 'CASH' ? netTotal : undefined,
        changeGiven: 0,
        status: 'COMPLETED',
        isSynced: false,
        isBackdated: true,
        isStockDeducted: deductStock && catalogItemsCount > 0,
        backdatedNote: notes.trim() || undefined
      };

      // 1. Safe Stock Reconciliation (handles New, Edit undeducted->deducted, Edit qty delta, and Un-deduct)
      const oldDeductMap = new Map<string, number>();
      if (isEdit && activeEditOrder && activeEditOrder.isStockDeducted === true) {
        for (const oldIt of activeEditOrder.items || []) {
          if (oldIt.variantId && !oldIt.variantId.startsWith('custom-')) {
            oldDeductMap.set(oldIt.variantId, (oldDeductMap.get(oldIt.variantId) || 0) + oldIt.qty);
          }
        }
      }

      const newDeductMap = new Map<string, number>();
      if (deductStock) {
        for (const newIt of cartItems) {
          if (newIt.variantId && !newIt.variantId.startsWith('custom-')) {
            newDeductMap.set(newIt.variantId, (newDeductMap.get(newIt.variantId) || 0) + newIt.qty);
          }
        }
      }

      const affectedVariantIds = new Set<string>([
        ...Array.from(oldDeductMap.keys()),
        ...Array.from(newDeductMap.keys())
      ]);

      let stockChangedCount = 0;
      const nowIso = new Date().toISOString();
      for (const vid of affectedVariantIds) {
        const oldQty = oldDeductMap.get(vid) || 0;
        const newQty = newDeductMap.get(vid) || 0;
        const delta = newQty - oldQty; // > 0 means deduct more; < 0 means restore stock
        if (delta === 0) continue;

        const variant = await db.variants.get(vid);
        if (variant) {
          const curShop = variant.shopStock ?? (variant.stockQuantity || 0);
          const curWh = variant.warehouseStock ?? 0;
          const nextShop = Math.max(0, curShop - delta);
          const nextTotal = Math.max(0, nextShop + curWh);
          const updatedVariant: ProductVariant = {
            ...variant,
            shopStock: nextShop,
            stockQuantity: nextTotal,
            updatedAt: nowIso
          };
          await db.variants.put(updatedVariant);
          CloudSync.pushVariant(updatedVariant).catch(() => {});
          stockChangedCount++;
        }
      }

      // 2. Save order to IndexedDB (put handles both add & edit cleanly)
      await db.orders.put(finalOrder);

      // 3. Push to cloud
      CloudSync.pushOrder(finalOrder).catch(() => {});
      SoundEffects.playSuccess();

      if (onSaleSaved) {
        onSaleSaved(finalOrder);
      }

      const stockMsg = finalOrder.isStockDeducted
        ? `\n📦 สถานะสต็อก: ตัดสต็อกเรียบร้อย (${stockChangedCount > 0 ? `ปรับปรุง ${stockChangedCount} รายการ` : 'คงเดิม'})`
        : '\n📦 สถานะสต็อก: ยังไม่ตัดสต็อก';

      alert(
        `✅ ${isEdit ? 'แก้ไขบิลขายย้อนหลังสำเร็จ!' : 'บันทึกยอดขายย้อนหลังสำเร็จ!'}\n` +
        `เลขที่บิล: ${localOrderId}\n` +
        `วันที่: ${saleDate} เวลา ${saleTime} น.\n` +
        `ยอดรวม: ฿${netTotal.toLocaleString()}` +
        stockMsg
      );
      onClose();
    } catch (err: any) {
      console.error('Failed to save backdated sale', err);
      alert(`เกิดข้อผิดพลาดในการบันทึก: ${err.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto select-none">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl max-w-5xl w-full overflow-hidden text-white my-auto animate-in zoom-in-95 duration-200 flex flex-col max-h-[93vh]">
        
        {/* Header */}
        <div className="p-4 px-6 border-b border-slate-800 flex items-center justify-between bg-slate-950 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-2xl border flex items-center justify-center ${
              activeEditOrder
                ? 'bg-sky-500/20 border-sky-500/40 text-sky-400'
                : 'bg-amber-500/20 border-amber-500/40 text-amber-400'
            }`}>
              {activeEditOrder ? <Edit3 className="w-5 h-5" /> : <History className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-white flex flex-wrap items-center gap-2">
                <span>
                  {activeEditOrder
                    ? `แก้ไขบิลขายย้อนหลัง (${activeEditOrder.localOrderId})`
                    : 'บันทึกข้อมูลการขายย้อนหลัง (Backdated Sales Entry)'}
                </span>
                <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded-full font-bold">
                  🕒 แท็ก: ลงย้อนหลังอัตโนมัติ
                </span>
                {activeEditOrder && (
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${
                    activeEditOrder.isStockDeducted
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                  }`}>
                    {activeEditOrder.isStockDeducted ? '📦 ตัดสต็อกแล้ว' : '⚠️ ยังไม่ได้ตัดสต็อก'}
                  </span>
                )}
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                ลงบันทึกหรือแก้ไขบิลขายย้อนหลัง ปรับวันที่ เปลี่ยนสินค้าพร้อมดูภาพ และสั่งตัดสต็อกได้อย่างปลอดภัย
              </p>
            </div>
          </div>
          <button 
            type="button" 
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-xl hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Existing Backdated Orders Quick Picker Bar */}
        {existingBackdatedOrders.length > 0 && (
          <div className="px-6 py-2.5 bg-slate-900/95 border-b border-slate-800 flex-shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowExistingPicker(prev => !prev)}
                className="flex items-center gap-2 text-xs font-bold text-amber-300 hover:text-amber-200 transition"
              >
                <History className="w-3.5 h-3.5" />
                <span>
                  รายการบิลย้อนหลังที่เคยลงไว้ ({existingBackdatedOrders.length} บิล)
                </span>
                {undeductedBackdatedCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40 text-[10px]">
                    ยังไม่ตัดสต็อก {undeductedBackdatedCount} บิล
                  </span>
                )}
                {showExistingPicker ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>

              {activeEditOrder && (
                <button
                  type="button"
                  onClick={resetFormForNew}
                  className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 rounded-lg text-[11px] font-bold transition flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>สลับไปสร้างบิลย้อนหลังใหม่</span>
                </button>
              )}
            </div>

            {showExistingPicker && (
              <div className="mt-2.5 max-h-44 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950 divide-y divide-slate-800 text-xs">
                {existingBackdatedOrders.map(ord => {
                  const isSelected = activeEditOrder?.id === ord.id;
                  return (
                    <div
                      key={ord.id}
                      onClick={() => loadOrderIntoForm(ord, allVariants)}
                      className={`p-2.5 px-3 flex flex-wrap items-center justify-between gap-2 cursor-pointer transition ${
                        isSelected ? 'bg-sky-950/60 border-l-4 border-sky-400' : 'hover:bg-slate-800/70'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-mono text-[11px] text-amber-300 font-bold shrink-0">
                          {new Date(ord.timestamp).toLocaleDateString('th-TH', { day: '2-digit', month: 'short', year: '2-digit' })}
                        </span>
                        <span className="font-mono font-bold text-white shrink-0">{ord.localOrderId}</span>
                        <span className="text-slate-400 truncate max-w-[260px]">
                          {ord.items.map(i => `${i.productName} (x${i.qty})`).join(', ')}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          ord.isStockDeducted
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                        }`}>
                          {ord.isStockDeducted ? '📦 ตัดสต็อกแล้ว' : '⚠️ ยังไม่ตัดสต็อก'}
                        </span>
                        <span className="font-mono font-bold text-emerald-400">
                          ฿{ord.netTotal.toLocaleString()}
                        </span>
                        <span className="px-2 py-0.5 bg-sky-600/20 text-sky-300 border border-sky-500/40 rounded-lg text-[10px] font-bold">
                          แก้ไข
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Content Body */}
        <form onSubmit={handleSave} className="p-6 overflow-y-auto flex-1 space-y-4">
          
          {/* Edit Mode Stock Reminder Banner */}
          {activeEditOrder && activeEditOrder.isStockDeducted !== true && (
            <div className="p-3.5 bg-amber-950/40 border border-amber-500/50 rounded-2xl flex items-start gap-3 text-xs">
              <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div className="text-amber-100 leading-relaxed">
                <div className="font-bold text-amber-300">
                  กำลังแก้ไขบิลย้อนหลังที่ยังไม่ได้ตัดสต็อก ({activeEditOrder.localOrderId})
                </div>
                <div className="text-[11px] text-amber-200/90 mt-0.5">
                  สามารถแก้ไขวันที่ขาย เปลี่ยนรายการสินค้าให้ตรงกับสต็อกในแคตตาล็อก (ดูภาพประกอบเพื่อป้องกันเลือกผิด) แล้วติ๊กช่อง <b>"หักลดจำนวนสต็อกในคลังทันที"</b> ด้านล่างแล้วกดบันทึกเพื่อตัดสต็อกได้เลยครับ
                </div>
              </div>
            </div>
          )}

          {/* Section 1: Date, Time, Cashier, Channel */}
          <div className="p-4 bg-slate-950/80 border border-slate-800 rounded-2xl space-y-3">
            <div className="text-xs font-bold text-amber-400 flex items-center gap-1.5 pb-2 border-b border-slate-800">
              <Calendar className="w-4 h-4" />
              <span>1. วันที่ขาย, เวลา และช่องทางการขาย</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  📅 วันที่ขายย้อนหลัง *
                </label>
                <input
                  type="date"
                  required
                  value={saleDate}
                  onChange={e => setSaleDate(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  ⏰ เวลาขาย *
                </label>
                <input
                  type="time"
                  required
                  value={saleTime}
                  onChange={e => setSaleTime(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  👤 ผู้ขาย / แคชเชียร์ *
                </label>
                <input
                  type="text"
                  required
                  value={cashierName}
                  onChange={e => setCashierName(e.target.value)}
                  placeholder="เช่น น้องแป้ง หรือ แอดมิน"
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  🏪 ช่องทางการขาย
                </label>
                <select
                  value={salesChannel}
                  onChange={e => setSalesChannel(e.target.value as SalesChannel)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white"
                >
                  {(Object.keys(SALES_CHANNEL_CONFIG) as SalesChannel[]).map(ch => (
                    <option key={ch} value={ch}>
                      {SALES_CHANNEL_CONFIG[ch].icon} {SALES_CHANNEL_CONFIG[ch].label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {salesChannel !== 'STORE_FRONT' && (
              <div className="pt-1">
                <label className="block text-[11px] font-bold text-indigo-300 mb-1">
                  📦 เลขออเดอร์ออนไลน์ / เลขพัสดุอ้างอิง (ถ้ามี)
                </label>
                <input
                  type="text"
                  value={onlineOrderRef}
                  onChange={e => setOnlineOrderRef(e.target.value)}
                  placeholder="เช่น TT-576891234 / เลขพัสดุ"
                  className="w-full sm:w-80 px-3 py-1.5 bg-slate-800 border border-indigo-500/40 rounded-xl text-xs text-white font-mono"
                />
              </div>
            )}
          </div>

          {/* Section 2: Customer Demographics (Tags for Reports) */}
          <div className="p-4 bg-slate-950/80 border border-slate-800 rounded-2xl space-y-3">
            <div className="flex items-center justify-between text-xs pb-2 border-b border-slate-800">
              <span className="font-bold text-amber-400 flex items-center gap-1.5">
                <User className="w-4 h-4" />
                <span>2. ข้อมูลลูกค้า &amp; สถิติประชากรศาสตร์ (Demographics)</span>
              </span>
              <span className="text-[10px] text-slate-400">
                * ช่วยให้รายงานสถิติช่วงอายุและเพศในหน้า Reports แสดงข้อมูลสมบูรณ์
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  ชื่อลูกค้า (เว้นว่างได้ถ้าเป็น Walk-in)
                </label>
                <input
                  type="text"
                  value={customerName}
                  onChange={e => setCustomerName(e.target.value)}
                  placeholder="เช่น ลูกค้าหน้าร้าน / คุณวิภาวี"
                  className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  เพศลูกค้า
                </label>
                <div className="grid grid-cols-4 gap-1">
                  {(['FEMALE', 'MALE', 'LGBTQ', 'UNSPECIFIED'] as GenderType[]).map(g => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setCustomerGender(g)}
                      className={`py-1.5 text-[11px] font-bold rounded-lg border transition ${
                        customerGender === g
                          ? 'bg-amber-600 text-white border-amber-500 shadow-xs'
                          : 'bg-slate-800 text-slate-300 border-slate-700'
                      }`}
                    >
                      {GENDER_CONFIG[g].label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  ช่วงอายุลูกค้า (เลือกเพื่อเข้ากราฟสถิติ)
                </label>
                <select
                  value={customerAgeRange}
                  onChange={e => setCustomerAgeRange(e.target.value as AgeRangeType)}
                  className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white font-mono"
                >
                  {(['UNDER_18', '18_24', '25_29', '30_34', '35_39', '40_44', '45_49', '50_54', '55_59', '60_PLUS', 'UNSPECIFIED'] as AgeRangeType[]).map(a => (
                    <option key={a} value={a}>
                      {AGE_RANGE_CONFIG[a].label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Section 3: Visual Product Search & Cart */}
          <div className="p-4 bg-slate-950/80 border border-slate-800 rounded-2xl space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs pb-2 border-b border-slate-800">
              <span className="font-bold text-amber-400 flex items-center gap-1.5">
                <ShoppingBag className="w-4 h-4" />
                <span>3. ค้นหาและเลือกรายการสินค้า (แสดงภาพสต็อกเพื่อป้องกันเลือกผิด)</span>
                <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-200 font-mono text-[10px]">
                  {cartItems.length} รายการ
                </span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowVisualCatalog(prev => !prev)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition flex items-center gap-1 border ${
                    showVisualCatalog
                      ? 'bg-amber-600 text-white border-amber-500'
                      : 'bg-slate-800 hover:bg-slate-700 text-sky-300 border-slate-700'
                  }`}
                >
                  <Eye className="w-3 h-3" />
                  <span>{showVisualCatalog ? 'ซ่อนรายการภาพทั้งหมด' : 'เปิดดูสต็อกพร้อมภาพทั้งหมด'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowCustomItemInput(prev => !prev)}
                  className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-amber-300 rounded-lg text-[11px] font-bold transition flex items-center gap-1 border border-slate-700"
                >
                  <Plus className="w-3 h-3" />
                  <span>+ สินค้านอกแคตตาล็อก</span>
                </button>
              </div>
            </div>

            {/* Custom Item Quick Form */}
            {showCustomItemInput && (
              <div className="p-3 bg-amber-950/30 border border-amber-500/40 rounded-xl space-y-2 text-xs">
                <div className="font-bold text-amber-300">ระบุสินค้ากำหนดราคาเอง (ไม่ผูกสต็อกในคลัง):</div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <div className="sm:col-span-2">
                    <input
                      type="text"
                      placeholder="ชื่อสินค้า / งานบริการ เช่น เสื้อฮาวายสั่งตัดพิเศษ"
                      value={customItemName}
                      onChange={e => setCustomItemName(e.target.value)}
                      className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
                    />
                  </div>
                  <div>
                    <input
                      type="number"
                      placeholder="ราคาต่อหน่วย"
                      value={customItemPrice}
                      onChange={e => setCustomItemPrice(e.target.value)}
                      className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white font-mono"
                    />
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={1}
                      placeholder="จำนวน"
                      value={customItemQty}
                      onChange={e => setCustomItemQty(parseInt(e.target.value) || 1)}
                      className="w-16 px-2 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white text-center font-mono"
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomItem}
                      className="flex-1 px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-bold"
                    >
                      เพิ่ม
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Search Catalog + Category Filter */}
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="พิมพ์ค้นหาสินค้า (ชื่อ, SKU, บาร์โค้ด, สี, ไซส์) เพื่อดูภาพและเลือกตัดสต็อก..."
                  value={productSearch}
                  onChange={e => setProductSearch(e.target.value)}
                  className="w-full pl-9 pr-8 py-2 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white focus:border-amber-500 outline-none"
                />
                {productSearch && (
                  <button
                    type="button"
                    onClick={() => setProductSearch('')}
                    className="absolute right-2.5 top-2 text-slate-400 hover:text-white text-xs"
                  >
                    ✕
                  </button>
                )}
              </div>
              <select
                value={selectedCatFilter}
                onChange={e => {
                  setSelectedCatFilter(e.target.value);
                  if (e.target.value !== 'ALL') setShowVisualCatalog(true);
                }}
                className="sm:w-52 px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white"
              >
                <option value="ALL">หมวดหมู่: ทั้งหมด ({allVariants.length})</option>
                {categories.map(cat => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>

            {/* Visual Search Results Grid with Product Photos */}
            {filteredVariants.length > 0 && (
              <div className="bg-slate-900 border border-amber-500/30 rounded-2xl p-2.5 max-h-72 overflow-y-auto space-y-1.5">
                <div className="text-[10.5px] text-amber-300/90 font-bold px-1 flex items-center justify-between">
                  <span>📸 ผลการค้นหา ({filteredVariants.length} รายการ) — กดที่รูปเพื่อขยายดู หรือกดที่รายการเพื่อเพิ่มเข้าบิล</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {filteredVariants.map(v => {
                    const shopQty = v.shopStock ?? v.stockQuantity ?? 0;
                    const whQty = v.warehouseStock ?? 0;
                    const attrEntries = Object.entries(v.attributes || {}).filter(([, val]) => val && String(val).trim() !== '');
                    return (
                      <div
                        key={v.id}
                        className="p-2 bg-slate-800/90 hover:bg-slate-700/90 border border-slate-700 hover:border-amber-400/60 rounded-xl flex items-center gap-3 transition group"
                      >
                        {/* Thumbnail Photo with Zoom */}
                        <div
                          onClick={(ev) => {
                            ev.stopPropagation();
                            if (v.imageUrl) {
                              setPreviewVariant({
                                productName: v.productName,
                                sku: v.sku,
                                imageUrl: v.imageUrl,
                                salePrice: v.salePrice,
                                shopStock: shopQty,
                                warehouseStock: whQty,
                                variantObj: v
                              });
                            }
                          }}
                          className={`relative w-16 h-16 rounded-xl overflow-hidden bg-slate-950 border border-slate-600 flex items-center justify-center shrink-0 ${
                            v.imageUrl ? 'cursor-zoom-in' : ''
                          }`}
                          title={v.imageUrl ? 'คลิกเพื่อขยายดูภาพสต็อก' : 'ไม่มีรูปภาพสินค้า'}
                        >
                          {v.imageUrl ? (
                            <>
                              <img
                                src={v.imageUrl}
                                alt={v.productName}
                                className="w-full h-full object-cover"
                              />
                              <div className="absolute bottom-0.5 right-0.5 p-0.5 bg-black/70 rounded text-amber-300 opacity-85 group-hover:opacity-100">
                                <ZoomIn className="w-3 h-3" />
                              </div>
                            </>
                          ) : (
                            <div className="flex flex-col items-center text-slate-500">
                              <ImageIcon className="w-5 h-5" />
                              <span className="text-[8px] mt-0.5">ไม่มีรูป</span>
                            </div>
                          )}
                        </div>

                        {/* Info + Select Button */}
                        <div
                          onClick={() => handleAddToCart(v)}
                          className="flex-1 min-w-0 cursor-pointer"
                        >
                          <div className="font-bold text-white text-xs leading-snug line-clamp-2">
                            {v.productName}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono truncate mt-0.5">
                            SKU: {v.sku}
                          </div>
                          {attrEntries.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {attrEntries.slice(0, 3).map(([k, val]) => (
                                <span key={k} className="px-1.5 py-0.2 bg-slate-900 text-slate-300 rounded text-[9.5px] border border-slate-700">
                                  {val}
                                </span>
                              ))}
                            </div>
                          )}
                          <div className="flex items-center justify-between mt-1.5">
                            <span className={`text-[10px] font-mono font-bold ${
                              shopQty <= 0 ? 'text-rose-400' : 'text-emerald-400'
                            }`}>
                              หน้าร้าน: {shopQty} | โกดัง: {whQty}
                            </span>
                            <span className="font-mono font-black text-amber-400 text-xs">
                              ฿{v.salePrice.toLocaleString()}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleAddToCart(v)}
                          className="px-2.5 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-[11px] font-bold shrink-0 shadow-xs active:scale-95 transition"
                        >
                          + เลือก
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Cart Table with Photos */}
            {cartItems.length > 0 ? (
              <div className="overflow-x-auto border border-slate-800 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900 text-slate-300 font-bold border-b border-slate-800">
                    <tr>
                      <th className="p-2.5">ภาพ &amp; รายการสินค้า</th>
                      <th className="p-2.5 text-center w-24">จำนวน</th>
                      <th className="p-2.5 text-right w-28">ราคา/หน่วย</th>
                      <th className="p-2.5 text-right w-28">รวมเงิน</th>
                      <th className="p-2.5 text-center w-12">ลบ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {cartItems.map((item, idx) => {
                      const isCatalog = !item.variantId.startsWith('custom-');
                      return (
                        <tr key={idx} className="hover:bg-slate-900/50">
                          <td className="p-2.5">
                            <div className="flex items-center gap-2.5">
                              <div
                                onClick={() => {
                                  if (item.imageUrl) {
                                    setPreviewVariant({
                                      productName: item.productName,
                                      sku: item.sku,
                                      imageUrl: item.imageUrl,
                                      salePrice: item.unitPrice
                                    });
                                  }
                                }}
                                className={`w-11 h-11 rounded-lg overflow-hidden bg-slate-950 border border-slate-700 flex items-center justify-center shrink-0 ${
                                  item.imageUrl ? 'cursor-zoom-in' : ''
                                }`}
                                title={item.imageUrl ? 'คลิกเพื่อขยายดูภาพ' : ''}
                              >
                                {item.imageUrl ? (
                                  <img
                                    src={item.imageUrl}
                                    alt={item.productName}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <ImageIcon className="w-4 h-4 text-slate-600" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="font-bold text-white flex flex-wrap items-center gap-1.5">
                                  <span>{item.productName}</span>
                                  {isCatalog ? (
                                    <span className="px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[9.5px] font-bold">
                                      📦 ผูกสต็อก
                                    </span>
                                  ) : (
                                    <span className="px-1.5 py-0.2 rounded bg-slate-700 text-slate-300 text-[9.5px]">
                                      นอกแคตตาล็อก
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-400 font-mono">{item.sku}</div>
                              </div>
                            </div>
                          </td>
                          <td className="p-2.5 text-center">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleUpdateItemQty(idx, item.qty - 1)}
                                className="w-6 h-6 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold"
                              >
                                -
                              </button>
                              <span className="w-8 text-center font-mono font-bold text-white">{item.qty}</span>
                              <button
                                type="button"
                                onClick={() => handleUpdateItemQty(idx, item.qty + 1)}
                                className="w-6 h-6 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold"
                              >
                                +
                              </button>
                            </div>
                          </td>
                          <td className="p-2.5 text-right">
                            <input
                              type="number"
                              min={0}
                              value={item.unitPrice}
                              onChange={e => handleUpdateItemPrice(idx, parseFloat(e.target.value) || 0)}
                              className="w-20 px-2 py-1 bg-slate-800 border border-slate-700 rounded text-right font-mono text-xs text-white"
                            />
                          </td>
                          <td className="p-2.5 text-right font-mono font-bold text-amber-400">
                            ฿{item.lineTotal.toLocaleString()}
                          </td>
                          <td className="p-2.5 text-center">
                            <button
                              type="button"
                              onClick={() => handleRemoveItem(idx)}
                              className="p-1 text-slate-500 hover:text-rose-400 transition"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-slate-900/90 font-bold border-t border-slate-700">
                    <tr>
                      <td colSpan={3} className="p-2.5 text-right text-slate-300">ยอดรวมสุทธิ:</td>
                      <td className="p-2.5 text-right font-mono font-bold text-amber-400 text-sm">
                        ฿{netTotal.toLocaleString()}
                      </td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            ) : (
              <div className="py-6 text-center text-slate-500 text-xs border border-dashed border-slate-800 rounded-xl">
                ยังไม่มีสินค้าในบิล — พิมพ์ค้นหาด้านบน หรือกด "เปิดดูสต็อกพร้อมภาพทั้งหมด" เพื่อเลือกสินค้าพร้อมเช็คภาพ
              </div>
            )}
          </div>

          {/* Section 4: Payment, Inventory Stock Deduction & Backdated Note */}
          <div className="p-4 bg-slate-950/80 border border-slate-800 rounded-2xl space-y-3">
            <div className="text-xs font-bold text-amber-400 flex items-center gap-1.5 pb-2 border-b border-slate-800">
              <CreditCard className="w-4 h-4" />
              <span>4. วิธีการชำระเงิน, การตัดสต็อก และหมายเหตุบิลย้อนหลัง</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1.5">
                  ช่องทางการรับเงินย้อนหลัง
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('PROMPTPAY')}
                    className={`py-2 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 border ${
                      paymentMethod === 'PROMPTPAY'
                        ? 'bg-sky-600 text-white border-sky-500 shadow-md ring-2 ring-sky-400/40'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>โอน/QR</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('CASH')}
                    className={`py-2 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 border ${
                      paymentMethod === 'CASH'
                        ? 'bg-emerald-600 text-white border-emerald-500 shadow-md ring-2 ring-emerald-400/40'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}
                  >
                    <Banknote className="w-3.5 h-3.5" />
                    <span>เงินสด</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('CREDIT_CARD')}
                    className={`py-2 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 border ${
                      paymentMethod === 'CREDIT_CARD'
                        ? 'bg-purple-600 text-white border-purple-500 shadow-md ring-2 ring-purple-400/40'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>บัตรเครดิต</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1.5">
                  📦 การตัดสต็อกสินค้าในระบบ
                </label>
                <label className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition ${
                  deductStock 
                    ? 'bg-amber-950/40 border-amber-500/60 text-amber-200' 
                    : 'bg-slate-900 border-slate-800 text-slate-400'
                }`}>
                  <input
                    type="checkbox"
                    checked={deductStock}
                    onChange={e => setDeductStock(e.target.checked)}
                    className="mt-0.5 rounded text-amber-600 focus:ring-amber-500"
                  />
                  <div>
                    <div className="font-bold text-white text-xs flex items-center gap-1.5">
                      <PackageCheck className="w-3.5 h-3.5 text-amber-400" />
                      <span>หักลดจำนวนสต็อกหน้าร้านทันที</span>
                    </div>
                    <div className="text-[10.5px] text-slate-400 mt-0.5">
                      {activeEditOrder?.isStockDeducted
                        ? 'บิลนี้ตัดสต็อกแล้ว (ระบบจะปรับเฉพาะส่วนต่างหากเปลี่ยนสินค้า/จำนวน)'
                        : 'ติ๊กช่องนี้เพื่อตัดสต็อกหน้าร้านจริงตามรายการที่เลือกจากแคตตาล็อก'}
                    </div>
                  </div>
                </label>
              </div>
            </div>

            {/* Backdated Note Input + Quick Chips */}
            <div className="pt-1 space-y-1.5 text-xs">
              <label className="block text-[11px] font-bold text-amber-300 flex items-center gap-1">
                <StickyNote className="w-3.5 h-3.5" />
                <span>หมายเหตุ / แท็กบันทึกย้อนหลัง (แสดงในหน้ารายงานและสมุดบัญชี)</span>
              </label>
              <input
                type="text"
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="เช่น ลงย้อนหลังวันที่ 11 พ.ย. / ตัดสต็อกล็อตเก่า / จดบิลมือ..."
                className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white focus:border-amber-500 outline-none"
              />
              <div className="flex flex-wrap gap-1.5">
                {QUICK_NOTE_TAGS.map(tag => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setNotes(prev => (prev ? `${prev} • ${tag}` : tag))}
                    className="px-2 py-0.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-amber-300 border border-slate-700 rounded-lg text-[10px] transition"
                  >
                    + {tag}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Action Footer */}
          <div className="p-4 bg-slate-950 rounded-2xl border border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="text-xs">
              <span className="text-slate-400">
                {activeEditOrder ? 'สรุปยอดแก้ไขบิลย้อนหลัง: ' : 'สรุปยอดขายย้อนหลัง: '}
              </span>
              <span className="font-bold font-mono text-base text-amber-400">
                ฿{netTotal.toLocaleString()}
              </span>
              <span className="text-slate-400 ml-2">
                (วันที่ {saleDate} เวลา {saleTime} น.)
              </span>
            </div>

            <div className="flex gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 sm:flex-initial px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={isSaving || cartItems.length === 0}
                className={`flex-1 sm:flex-initial px-6 py-2.5 disabled:opacity-50 text-white rounded-xl text-xs font-black shadow-lg transition active:scale-95 flex items-center justify-center gap-1.5 ${
                  activeEditOrder
                    ? 'bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500'
                    : 'bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800'
                }`}
              >
                <Check className="w-4 h-4" />
                <span>
                  {isSaving
                    ? 'กำลังบันทึก...'
                    : activeEditOrder
                    ? `✓ บันทึกการแก้ไข${deductStock ? ' & ตัดสต็อก' : ''} (฿${netTotal.toLocaleString()})`
                    : `✓ ยืนยันบันทึกยอดขายย้อนหลัง (฿${netTotal.toLocaleString()})`}
                </span>
              </button>
            </div>
          </div>

        </form>
      </div>

      {/* Image Zoom Lightbox Modal (ป้องกันกดเลือกสต็อกผิด) */}
      {previewVariant && (
        <div
          onClick={() => setPreviewVariant(null)}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 animate-in fade-in"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-slate-900 border border-slate-700 rounded-3xl max-w-md w-full overflow-hidden shadow-2xl"
          >
            <div className="p-3.5 px-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <div className="min-w-0">
                <div className="font-bold text-white text-xs truncate">{previewVariant.productName}</div>
                <div className="text-[10px] font-mono text-slate-400">{previewVariant.sku}</div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewVariant(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-950 flex items-center justify-center">
              <img
                src={previewVariant.imageUrl}
                alt={previewVariant.productName}
                className="max-h-80 w-auto rounded-2xl object-contain border border-slate-800 shadow-lg"
              />
            </div>
            <div className="p-3.5 px-4 bg-slate-900 border-t border-slate-800 flex items-center justify-between gap-2 text-xs">
              <div>
                {previewVariant.salePrice !== undefined && (
                  <div className="font-mono font-black text-amber-400 text-sm">
                    ฿{previewVariant.salePrice.toLocaleString()}
                  </div>
                )}
                {previewVariant.shopStock !== undefined && (
                  <div className="text-[10.5px] text-emerald-400 font-mono">
                    หน้าร้าน: {previewVariant.shopStock} | โกดัง: {previewVariant.warehouseStock ?? 0}
                  </div>
                )}
              </div>
              <div className="flex gap-2">
                {previewVariant.variantObj && (
                  <button
                    type="button"
                    onClick={() => {
                      handleAddToCart(previewVariant.variantObj!);
                      setPreviewVariant(null);
                    }}
                    className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white font-bold rounded-xl text-xs transition"
                  >
                    + เลือกสินค้านี้เข้าบิล
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewVariant(null)}
                  className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold rounded-xl text-xs transition"
                >
                  ปิด
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
