// src/components/BackdatedSaleModal.tsx
import React, { useState, useEffect } from 'react';
import { 
  History, 
  Calendar, 
  Clock, 
  ShoppingBag, 
  Search, 
  Plus, 
  Trash2, 
  Check, 
  X, 
  DollarSign, 
  User, 
  Tag, 
  CreditCard, 
  Banknote, 
  QrCode, 
  AlertCircle,
  PackageCheck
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
  UserAccount,
  Customer
} from '../types';
import { SALES_CHANNEL_CONFIG, GENDER_CONFIG, AGE_RANGE_CONFIG } from '../types';
import { CloudSync } from '../services/cloudSync';
import { SoundEffects } from '../services/soundEffects';

interface BackdatedSaleModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser?: UserAccount | null;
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

export const BackdatedSaleModal: React.FC<BackdatedSaleModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onSaleSaved
}) => {
  // Date & Time states (Default to 2026-11-11 12:00)
  const [saleDate, setSaleDate] = useState('2026-11-11');
  const [saleTime, setSaleTime] = useState('14:30');
  
  // Cashier & Staff
  const [cashierName, setCashierName] = useState(currentUser?.name || 'แอดมิน');
  
  // Channel
  const [salesChannel, setSalesChannel] = useState<SalesChannel>('STORE_FRONT');
  const [onlineOrderRef, setOnlineOrderRef] = useState('');

  // Customer & Demographics
  const [customerSearch, setCustomerSearch] = useState('');
  const [existingCustomers, setExistingCustomers] = useState<Customer[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | undefined>();
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerGender, setCustomerGender] = useState<GenderType>('FEMALE');
  const [customerAgeRange, setCustomerAgeRange] = useState<AgeRangeType>('25_29');
  const [customerNationality, setCustomerNationality] = useState<NationalityType>('THAI');
  const [customerProvince, setCustomerProvince] = useState('นครราชสีมา');

  // Products & Cart
  const [allVariants, setAllVariants] = useState<ProductVariant[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [cartItems, setCartItems] = useState<BackdatedCartItem[]>([]);
  
  // Custom non-catalog item input
  const [showCustomItemInput, setShowCustomItemInput] = useState(false);
  const [customItemName, setCustomItemName] = useState('');
  const [customItemPrice, setCustomItemPrice] = useState('350');
  const [customItemQty, setCustomItemQty] = useState(1);

  // Payment & Inventory
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodType>('PROMPTPAY');
  const [deductStock, setDeductStock] = useState(false);
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      Promise.all([
        db.variants.filter(v => v.isActive !== false).toArray(),
        db.customers.toArray()
      ]).then(([vars, custs]) => {
        setAllVariants(vars);
        setExistingCustomers(custs);
      });
    }
  }, [isOpen]);

  if (!isOpen) return null;

  // Add catalog item to backdated cart
  const handleAddToCart = (v: ProductVariant) => {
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

  // Search filtered variants
  const filteredVariants = productSearch.trim()
    ? allVariants.filter(v => 
        v.productName.toLowerCase().includes(productSearch.toLowerCase()) ||
        v.sku.toLowerCase().includes(productSearch.toLowerCase()) ||
        v.barcode?.includes(productSearch)
      ).slice(0, 10)
    : [];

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

    setIsSaving(true);
    try {
      const combinedDateTime = new Date(`${saleDate}T${saleTime || '12:00'}:00`);
      const isoTimestamp = combinedDateTime.toISOString();
      const datePart = saleDate.replace(/-/g, '');
      const randSuffix = Math.floor(1000 + Math.random() * 9000);
      const localOrderId = `BKD-${datePart}-${randSuffix}`;

      const newOrder: Order = {
        id: `ord-bkd-${Date.now()}-${randSuffix}`,
        localOrderId,
        timestamp: isoTimestamp,
        cashierId: currentUser?.id || 'admin',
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
        branch: 'SHOP',
        payments: [{
          method: paymentMethod,
          amount: netTotal
        }],
        cashReceived: paymentMethod === 'CASH' ? netTotal : undefined,
        changeGiven: 0,
        status: 'COMPLETED',
        isSynced: false
      };

      // 1. Save order to IndexedDB
      await db.orders.add(newOrder);

      // 2. Deduct stock if user chose to
      if (deductStock) {
        for (const it of cartItems) {
          if (!it.variantId.startsWith('custom-')) {
            const variant = await db.variants.get(it.variantId);
            if (variant) {
              const updatedQty = Math.max(0, (variant.stockQuantity || 0) - it.qty);
              await db.variants.update(variant.id, { stockQuantity: updatedQty });
            }
          }
        }
      }

      // 3. Push to cloud
      CloudSync.pushOrder(newOrder);
      SoundEffects.playSuccess();

      if (onSaleSaved) {
        onSaleSaved(newOrder);
      }

      alert(`✅ บันทึกยอดขายย้อนหลังสำเร็จ!\nเลขที่บิล: ${localOrderId}\nวันที่: ${saleDate} ${saleTime}\nยอดรวม: ฿${netTotal.toLocaleString()}`);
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
      <div className="bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl max-w-4xl w-full overflow-hidden text-white my-auto animate-in zoom-in-95 duration-200 flex flex-col max-h-[92vh]">
        
        {/* Header */}
        <div className="p-4 px-6 border-b border-slate-800 flex items-center justify-between bg-slate-950 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-white flex items-center gap-2">
                <span>บันทึกข้อมูลการขายย้อนหลัง (Backdated Sales Entry)</span>
                <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded-full font-bold">
                  สิทธิ์แอดมิน / เจ้าของร้าน
                </span>
              </h3>
              <p className="text-[11px] text-slate-400">
                ลงบันทึกบิลขายย้อนหลังตั้งแต่วันเปิดร้าน (11/11/2026 เป็นต้นมา) เพื่อให้ยอดขายและรายงานรายเดือนถูกต้องสมบูรณ์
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

        {/* Content Body */}
        <form onSubmit={handleSave} className="p-6 overflow-y-auto flex-1 space-y-4">
          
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

          {/* Section 3: Product Search & Cart */}
          <div className="p-4 bg-slate-950/80 border border-slate-800 rounded-2xl space-y-3">
            <div className="flex items-center justify-between text-xs pb-2 border-b border-slate-800">
              <span className="font-bold text-amber-400 flex items-center gap-1.5">
                <ShoppingBag className="w-4 h-4" />
                <span>3. รายการสินค้าที่ขาย ({cartItems.length} รายการ)</span>
              </span>
              <button
                type="button"
                onClick={() => setShowCustomItemInput(prev => !prev)}
                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-amber-300 rounded-lg text-[11px] font-bold transition flex items-center gap-1 border border-slate-700"
              >
                <Plus className="w-3 h-3" />
                <span>+ เพิ่มสินค้านอกแคตตาล็อก/บริการ</span>
              </button>
            </div>

            {/* Custom Item Quick Form */}
            {showCustomItemInput && (
              <div className="p-3 bg-amber-950/30 border border-amber-500/40 rounded-xl space-y-2 text-xs">
                <div className="font-bold text-amber-300">ระบุสินค้ากำหนดราคาเอง:</div>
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

            {/* Search Catalog */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="พิมพ์ค้นหาสินค้าจากแคตตาล็อก (ชื่อ, SKU, บาร์โค้ด)..."
                value={productSearch}
                onChange={e => setProductSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white"
              />
              {filteredVariants.length > 0 && (
                <div className="absolute left-0 right-0 top-9 z-20 bg-slate-800 border border-slate-700 rounded-xl shadow-xl max-h-48 overflow-y-auto divide-y divide-slate-700 text-xs">
                  {filteredVariants.map(v => (
                    <div
                      key={v.id}
                      onClick={() => handleAddToCart(v)}
                      className="p-2.5 hover:bg-slate-700 cursor-pointer flex justify-between items-center transition"
                    >
                      <div>
                        <div className="font-bold text-white">{v.productName}</div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          SKU: {v.sku} | คงเหลือ: {v.stockQuantity} ชิ้น
                        </div>
                      </div>
                      <div className="font-mono font-bold text-amber-400 text-sm">
                        ฿{v.salePrice.toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Cart Table */}
            {cartItems.length > 0 ? (
              <div className="overflow-x-auto border border-slate-800 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900 text-slate-300 font-bold border-b border-slate-800">
                    <tr>
                      <th className="p-2.5">รายการสินค้า</th>
                      <th className="p-2.5 text-center w-24">จำนวน</th>
                      <th className="p-2.5 text-right w-28">ราคา/หน่วย</th>
                      <th className="p-2.5 text-right w-28">รวมเงิน</th>
                      <th className="p-2.5 text-center w-12">ลบ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {cartItems.map((item, idx) => (
                      <tr key={idx} className="hover:bg-slate-900/50">
                        <td className="p-2.5">
                          <div className="font-bold text-white">{item.productName}</div>
                          <div className="text-[10px] text-slate-400 font-mono">{item.sku}</div>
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
                    ))}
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
                ยังไม่มีสินค้าในบิล — ค้นหาด้านบน หรือกดปุ่ม "+ เพิ่มสินค้านอกแคตตาล็อก"
              </div>
            )}
          </div>

          {/* Section 4: Payment & Inventory Stock Deduction Option */}
          <div className="p-4 bg-slate-950/80 border border-slate-800 rounded-2xl space-y-3">
            <div className="text-xs font-bold text-amber-400 flex items-center gap-1.5 pb-2 border-b border-slate-800">
              <CreditCard className="w-4 h-4" />
              <span>4. วิธีการชำระเงิน และการตัดสต็อกสินค้า</span>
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
                    ? 'bg-amber-950/30 border-amber-500/50 text-amber-200' 
                    : 'bg-slate-900 border-slate-800 text-slate-400'
                }`}>
                  <input
                    type="checkbox"
                    checked={deductStock}
                    onChange={e => setDeductStock(e.target.checked)}
                    className="mt-0.5 rounded text-amber-600 focus:ring-amber-500"
                  />
                  <div>
                    <div className="font-bold text-white text-xs">หักลดจำนวนสต็อกในคลังทันที</div>
                    <div className="text-[10.5px] text-slate-400 mt-0.5">
                      (หากสต็อกปัจจุบันถูกนับตรงกับของจริงหน้าร้านแล้ว ไม่ต้องติ๊กช่องนี้)
                    </div>
                  </div>
                </label>
              </div>
            </div>
          </div>

          {/* Action Footer */}
          <div className="p-4 bg-slate-950 rounded-2xl border border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="text-xs">
              <span className="text-slate-400">สรุปยอดขายย้อนหลัง: </span>
              <span className="font-bold text-white font-mono text-base text-amber-400">
                ฿{netTotal.toLocaleString()}
              </span>
              <span className="text-slate-500 ml-2">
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
                className="flex-1 sm:flex-initial px-6 py-2.5 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800 disabled:opacity-50 text-white rounded-xl text-xs font-black shadow-lg transition active:scale-95 flex items-center justify-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>{isSaving ? 'กำลังบันทึก...' : `✓ ยืนยันบันทึกยอดขายย้อนหลัง (฿${netTotal.toLocaleString()})`}</span>
              </button>
            </div>
          </div>

        </form>

      </div>
    </div>
  );
};
