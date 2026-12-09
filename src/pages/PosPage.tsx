// src/pages/PosPage.tsx
import React, { useState, useEffect, useRef } from 'react';
import { 
  Search, 
  Barcode, 
  Trash2, 
  Plus, 
  Minus, 
  PauseCircle, 
  PlayCircle, 
  CreditCard, 
  Banknote, 
  QrCode, 
  Receipt, 
  Sparkles, 
  User, 
  UserPlus,
  CheckCircle2, 
  RotateCcw,
  Printer,
  Phone,
  MessageSquare,
  Percent,
  FileText,
  SlidersHorizontal,
  ChevronDown,
  Tag,
  Eye,
  EyeOff,
  Scissors,
  Gift,
  RefreshCw,
  History,
  ShoppingBag,
  Clock,
  CalendarDays
} from 'lucide-react';
import { db } from '../db';
import type { 
  ProductVariant, 
  CartItem, 
  UserAccount, 
  Shift, 
  Order, 
  Customer,
  StoreSettings,
  FreeGiftTier,
  SalesChannel,
  GenderType,
  AgeRangeType,
  NationalityType,
  CustomMadeOrder
} from '../types';
import { DEFAULT_PRODUCT_CATEGORIES, SALES_CHANNEL_CONFIG, GENDER_CONFIG, AGE_RANGE_CONFIG, THAI_PROVINCES, FOREIGN_COUNTRIES } from '../types';
import { PromotionEngine } from '../services/promotionEngine';
import { DualMonitorSync } from '../services/dualMonitorSync';
import { AuthService } from '../services/auth';
import { SoundEffects } from '../services/soundEffects';
import { PinModal } from '../components/PinModal';
import { ReceiptModal } from '../components/ReceiptModal';
import { TaxInvoiceModal } from '../components/TaxInvoiceModal';
import { SlipAuditModal } from '../components/SlipAuditModal';
import { DigitalPassModal } from '../components/DigitalPassModal';
import { CustomOrderModal } from '../components/CustomOrderModal';
import { CustomOrderQueueModal } from '../components/CustomOrderQueueModal';
import { ProductExchangeModal } from '../components/ProductExchangeModal';
import { QuotationModal } from '../components/QuotationModal';
import { PartTimeAttendanceModal } from '../components/PartTimeAttendanceModal';
import { BackdatedSaleModal } from '../components/BackdatedSaleModal';
import { SearchableSelect } from '../components/SearchableSelect';
import { CloudSync } from '../services/cloudSync';
import { BarcodeScannerHelper } from '../services/barcodeScannerHelper';
import { ThermalPrinterService } from '../services/thermalPrinter';

interface PosPageProps {
  currentUser: UserAccount;
  activeShift: Shift | null;
  onOpenShiftRequired: () => void;
  onShiftUpdated?: () => void;
}

export const PosPage: React.FC<PosPageProps> = ({
  currentUser,
  activeShift,
  onOpenShiftRequired,
  onShiftUpdated
}) => {
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<ProductVariant[]>([]);
  const [allVariants, setAllVariants] = useState<ProductVariant[]>([]);
  const [quickItems, setQuickItems] = useState<ProductVariant[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [sortMode, setSortMode] = useState<'ALL' | 'BEST_SELLER'>('ALL');
  const [salesStats, setSalesStats] = useState<Record<string, number>>({});
  const [totalSoldSum, setTotalSoldSum] = useState<number>(0);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [heldBills, setHeldBills] = useState<{ id: string; time: string; cart: CartItem[]; customer?: Customer; totalAmount?: number }[]>([]);
  const [isHeldBillsModalOpen, setIsHeldBillsModalOpen] = useState(false);
  const [holdBillNotice, setHoldBillNotice] = useState<string | null>(null);
  const [stockNotice, setStockNotice] = useState<string | null>(null);
  const [showCatalogGrid, setShowCatalogGrid] = useState<boolean>(() => {
    const saved = localStorage.getItem('pos_show_catalog_grid');
    return saved !== null ? saved === 'true' : true;
  });
  
  // Member & Customer Live Search
  const [customerSearchQuery, setCustomerSearchQuery] = useState('');
  const [customerSearchResults, setCustomerSearchResults] = useState<Customer[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [isRegisterMemberOpen, setIsRegisterMemberOpen] = useState(false);
  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regContactChannel, setRegContactChannel] = useState('');
  const [regAddress, setRegAddress] = useState('');
  const [regGender, setRegGender] = useState<GenderType>('UNSPECIFIED');
  const [regAgeRange, setRegAgeRange] = useState<AgeRangeType>('UNSPECIFIED');
  const [regNationalityType, setRegNationalityType] = useState<NationalityType>('THAI');
  const [regProvince, setRegProvince] = useState<string>('นครราชสีมา');
  const [regCountry, setRegCountry] = useState<string>('จีน (China 🇨🇳)');
  const [customerGender, setCustomerGender] = useState<GenderType>('UNSPECIFIED');
  const [customerAgeRange, setCustomerAgeRange] = useState<AgeRangeType>('UNSPECIFIED');
  const [customerNationality, setCustomerNationality] = useState<NationalityType>('THAI');
  const [customerProvince, setCustomerProvince] = useState<string>('นครราชสีมา');
  const [customerCountry, setCustomerCountry] = useState<string>('จีน (China 🇨🇳)');
  const [newlyRegisteredCustomer, setNewlyRegisteredCustomer] = useState<Customer | null>(null);
  const [isDigitalPassOpen, setIsDigitalPassOpen] = useState(false);
  const [isExchangeModalOpen, setIsExchangeModalOpen] = useState(false);
  const [exchangeInitialOrder, setExchangeInitialOrder] = useState<Order | null>(null);
  const [isQuotationModalOpen, setIsQuotationModalOpen] = useState(false);
  const [isPartTimeModalOpen, setIsPartTimeModalOpen] = useState(false);
  const [activePartTimeCount, setActivePartTimeCount] = useState(0);
  const [isBackdatedSaleOpen, setIsBackdatedSaleOpen] = useState(false);

  // Sales Channel State (Default: หน้าร้าน STORE_FRONT)
  const [salesChannel, setSalesChannel] = useState<SalesChannel>('STORE_FRONT');
  const [onlineOrderRef, setOnlineOrderRef] = useState<string>('');

  // Custom Discount Modal State
  const [isDiscountModalOpen, setIsDiscountModalOpen] = useState(false);
  const [discountType, setDiscountType] = useState<'PERCENT' | 'AMOUNT'>('PERCENT');
  const [discountValue, setDiscountValue] = useState<number>(0);
  const [discountReason, setDiscountReason] = useState<string>('');

  // Payment Modal State
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [paymentMode, setPaymentMode] = useState<'CASH' | 'PROMPTPAY' | 'SPLIT'>('CASH');
  const [cashTendered, setCashTendered] = useState<string>('');
  const [splitCashAmount, setSplitCashAmount] = useState<number>(0);
  const [splitPromptPayAmount, setSplitPromptPayAmount] = useState<number>(0);
  
  // Receipt & Tax Invoice Modals
  const [completedOrder, setCompletedOrder] = useState<Order | null>(null);
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);
  const [isTaxInvoiceModalOpen, setIsTaxInvoiceModalOpen] = useState(false);
  const [isStandaloneTaxInvoice, setIsStandaloneTaxInvoice] = useState(false);

  // Recent Orders / Slip Audit Modal (Cashier can view/reprint or issue retroactive/standalone tax invoice anytime)
  const [isRecentOrdersModalOpen, setIsRecentOrdersModalOpen] = useState(false);
  const [isCustomOrderModalOpen, setIsCustomOrderModalOpen] = useState(false);
  const [isCustomOrderQueueOpen, setIsCustomOrderQueueOpen] = useState(false);
  const [selectedCustomOrderForPickup, setSelectedCustomOrderForPickup] = useState<CustomMadeOrder | null>(null);
  const [activeCustomOrdersCount, setActiveCustomOrdersCount] = useState(0);
  const [urgentDueCustomOrders, setUrgentDueCustomOrders] = useState<{ order: CustomMadeOrder; daysLeft: number }[]>([]);

  // Custom Price / Non-Catalog Item Modal (F7)
  const [isCustomItemModalOpen, setIsCustomItemModalOpen] = useState(false);
  const [customItemName, setCustomItemName] = useState('');
  const [customItemPrice, setCustomItemPrice] = useState<string>('');
  const [customItemQty, setCustomItemQty] = useState<number>(1);
  const [customItemCategory, setCustomItemCategory] = useState<string>('บริการ/สั่งพิเศษ');

  // Upgrade 3: Customer History & Favorite Sizes Modal
  const [isCustomerHistoryOpen, setIsCustomerHistoryOpen] = useState(false);
  const [customerOrdersHistory, setCustomerOrdersHistory] = useState<Order[]>([]);
  const [customerFavSummary, setCustomerFavSummary] = useState<{
    favSizes: string[];
    favCategories: string[];
    totalSpent: number;
    totalOrders: number;
  } | null>(null);

  // Security Override
  const [isPinModalOpen, setIsPinModalOpen] = useState(false);
  const [pinAction, setPinAction] = useState<'VOID_BILL' | null>(null);

  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const justPaidRef = useRef(false);

  const loadQuickData = async () => {
    // 1. Calculate actual sales count per variant from real completed orders
    const completedOrders = await db.orders.where({ status: 'COMPLETED' }).toArray();
    const variantSalesCount: Record<string, number> = {};
    let totalSold = 0;

    completedOrders.forEach(ord => {
      ord.items.forEach(it => {
        variantSalesCount[it.variantId] = (variantSalesCount[it.variantId] || 0) + it.qty;
        totalSold += it.qty;
      });
    });
    setSalesStats(variantSalesCount);
    setTotalSoldSum(totalSold);

    // 2. Fetch all active variants
    const items = await db.variants.filter(v => v.isActive !== false).toArray();
    setAllVariants(items);

    // 3. Count active custom tailoring orders (not completed and not cancelled) & detect 3-day upcoming due dates
    try {
      const activeList = await db.customOrders
        .filter(co => co.status !== 'COMPLETED' && co.status !== 'CANCELLED')
        .toArray();
      setActiveCustomOrdersCount(activeList.length);

      const nowLocal = new Date();
      const todayMs = Date.UTC(nowLocal.getFullYear(), nowLocal.getMonth(), nowLocal.getDate());
      const urgentList = activeList
        .map(co => {
          if (!co.dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(co.dueDate)) return null;
          const [dy, dm, dd] = co.dueDate.split('-').map(Number);
          const dueMs = Date.UTC(dy, dm - 1, dd);
          const daysLeft = Math.round((dueMs - todayMs) / 86400000);
          return daysLeft <= 3 ? { order: co, daysLeft } : null;
        })
        .filter((x): x is { order: CustomMadeOrder; daysLeft: number } => x !== null)
        .sort((a, b) => a.daysLeft - b.daysLeft);
      setUrgentDueCustomOrders(urgentList);
    } catch {
      // ignore
    }

    // 4. Count active checked-in part-time staff
    try {
      const ptCount = await db.partTimeAttendance
        .filter(att => (att.status === 'CHECKED_IN' || att.status === 'CLOCKED_IN') && !att.checkOutTime)
        .count();
      setActivePartTimeCount(ptCount);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    db.settings.get('current_store_settings').then(s => {
      if (s) setSettings(s);
    });

    loadQuickData();
  }, []);

  // Filter & Sort Quick Items dynamically
  useEffect(() => {
    let list = [...allVariants];
    if (selectedCategory !== 'ALL') {
      list = list.filter(v => v.category === selectedCategory);
    }
    if (sortMode === 'BEST_SELLER') {
      list.sort((a, b) => (salesStats[b.id] || 0) - (salesStats[a.id] || 0));
    }
    setQuickItems(list);
  }, [allVariants, selectedCategory, sortMode, salesStats]);

  // Customer Live Search
  useEffect(() => {
    if (!customerSearchQuery.trim()) {
      setCustomerSearchResults([]);
      return;
    }
    const q = customerSearchQuery.trim().toLowerCase();
    db.customers
      .filter(c => c.phone.includes(q) || c.name.toLowerCase().includes(q))
      .limit(6)
      .toArray()
      .then(setCustomerSearchResults);
  }, [customerSearchQuery]);

  // Product Search filter
  useEffect(() => {
    if (!searchTerm.trim()) {
      setSearchResults([]);
      return;
    }
    const q = searchTerm.toLowerCase();
    db.variants
      .filter(v => 
        v.isActive && (
          v.barcode.includes(q) || 
          v.sku.toLowerCase().includes(q) || 
          v.productName.toLowerCase().includes(q)
        )
      )
      .limit(8)
      .toArray()
      .then(setSearchResults);
  }, [searchTerm]);

  // Global Barcode Scanner Listener:
  // Catches rapid scanner keystrokes (< 90ms) even if focus was outside the input field
  // Automatically decodes Thai keyboard input (e.g. "คคถจๅจจๅ" -> "88501001")
  useEffect(() => {
    let scanBuffer = '';
    let lastKeyTime = Date.now();

    const handleKeyDown = async (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      const isInput = activeEl?.tagName === 'INPUT' || activeEl?.tagName === 'TEXTAREA';

      // If user is already in the main search input, let standard form submit handle it
      if (activeEl === barcodeInputRef.current) return;
      // If typing in another modal input (e.g. member phone, custom discount), ignore
      if (isInput) return;

      const now = Date.now();
      const char = e.key;

      if (char === 'Enter' || char === 'Tab') {
        if (scanBuffer.length >= 3) {
          e.preventDefault();
          const scanned = scanBuffer.trim();
          scanBuffer = '';

          const result = await BarcodeScannerHelper.findMatch(scanned);

          if (result.type === 'MEMBER' && result.customer) {
            setSelectedCustomer(result.customer);
            SoundEffects.playSuccess();
            return;
          }

          if (result.type === 'CUSTOM_ORDER' && result.customOrder) {
            SoundEffects.playSuccess();
            setSelectedCustomOrderForPickup(result.customOrder);
            setIsCustomOrderQueueOpen(true);
            return;
          }

          if (result.type === 'ORDER_RECEIPT' && result.order) {
            SoundEffects.playSuccess();
            setExchangeInitialOrder(result.order);
            setIsExchangeModalOpen(true);
            return;
          }

          if (result.type === 'PRODUCT' && result.variant) {
            addToCart(result.variant);
            return;
          }

          SoundEffects.playWarning();
          const thaiHint = result.resolvedCode !== scanned ? `(แปลงจากแป้นไทย: ${result.resolvedCode})` : '';
          setStockNotice(`ไม่พบสินค้าสำหรับรหัส: "${scanned}" ${thaiHint}`);
          setTimeout(() => setStockNotice(null), 3500);
        }
        scanBuffer = '';
        return;
      }

      // If interval is longer than 140ms, it's slow manual human typing, discard buffer
      if (now - lastKeyTime > 140) {
        scanBuffer = '';
      }

      if (char.length === 1) {
        scanBuffer += char;
        lastKeyTime = now;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Upgrade 3: Open Customer History & Favorite Sizes Summary
  const handleOpenCustomerHistory = async (customer: Customer) => {
    const orders = await db.orders
      .filter(o => o.customerId === customer.id || o.customerName === customer.name)
      .reverse()
      .sortBy('timestamp');

    const completed = orders.filter(o => o.status === 'COMPLETED');
    const totalSpent = completed.reduce((sum, o) => sum + (o.netTotal || 0), 0);
    const sizeCounts: Record<string, number> = {};
    const catCounts: Record<string, number> = {};

    completed.forEach(o => {
      o.items.forEach(it => {
        const size = it.attributes?.['ไซส์'] || it.attributes?.['Size'] || it.attributes?.['ขนาด'];
        if (size) sizeCounts[size] = (sizeCounts[size] || 0) + it.qty;
        const cat = it.attributes?.['หมวดหมู่'] || it.category;
        if (cat) catCounts[cat] = (catCounts[cat] || 0) + it.qty;
      });
    });

    const topSizes = Object.entries(sizeCounts)
      .sort((a, b) => b[1] - a[1])
      .map(entry => `${entry[0]} (${entry[1]} ชิ้น)`)
      .slice(0, 4);

    const topCats = Object.entries(catCounts)
      .sort((a, b) => b[1] - a[1])
      .map(entry => entry[0])
      .slice(0, 3);

    setCustomerOrdersHistory(completed);
    setCustomerFavSummary({
      favSizes: topSizes,
      favCategories: topCats,
      totalSpent,
      totalOrders: completed.length
    });
    setIsCustomerHistoryOpen(true);
  };

  const handleBarcodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = searchTerm.trim();
    if (!raw) return;

    // 1. Resolve match using BarcodeScannerHelper (handles both English and Thai keyboard layout)
    const result = await BarcodeScannerHelper.findMatch(raw);

    if (result.type === 'MEMBER' && result.customer) {
      setSelectedCustomer(result.customer);
      SoundEffects.playSuccess();
      setSearchTerm('');
      return;
    }

    if (result.type === 'CUSTOM_ORDER' && result.customOrder) {
      SoundEffects.playSuccess();
      setSelectedCustomOrderForPickup(result.customOrder);
      setIsCustomOrderQueueOpen(true);
      setSearchTerm('');
      return;
    }

    if (result.type === 'ORDER_RECEIPT' && result.order) {
      SoundEffects.playSuccess();
      setExchangeInitialOrder(result.order);
      setIsExchangeModalOpen(true);
      setSearchTerm('');
      return;
    }

    if (result.type === 'PRODUCT' && result.variant) {
      addToCart(result.variant);
      setSearchTerm('');
      return;
    }

    if (searchResults.length === 1) {
      addToCart(searchResults[0]);
      setSearchTerm('');
      return;
    }

    SoundEffects.playWarning();
    const thaiHint = result.resolvedCode !== raw ? ` (แปลงจากแป้นพิมพ์ไทย: "${result.resolvedCode}")` : '';
    setStockNotice(`ไม่พบสินค้าสำหรับรหัสหรือบาร์โค้ด: "${raw}"${thaiHint}`);
    setTimeout(() => setStockNotice(null), 3500);
  };

  const addToCart = async (variant: ProductVariant) => {
    // 1. Fetch fresh stock quantity from database to avoid stale data
    let fresh = await db.variants.get(variant.id);
    if (!fresh && variant.barcode) {
      fresh = await db.variants.where({ barcode: variant.barcode }).first();
    }
    if (!fresh && variant.sku) {
      fresh = await db.variants.where({ sku: variant.sku }).first();
    }
    const target = fresh || variant;
    const targetId = target.id;
    const targetSku = (target.sku || '').trim().toLowerCase();
    const availableStock = target.stockQuantity ?? 0;

    // 2. Out of Stock check (Respects Upgrade 4: allowNegativeStock setting)
    if (availableStock <= 0) {
      if (!settings?.allowNegativeStock) {
        SoundEffects.playWarning();
        setStockNotice(`สินค้า "${target.productName}" หมดสต็อกแล้ว (คงเหลือ 0 ชิ้น) ไม่สามารถเพิ่มลงบิลได้`);
        setTimeout(() => setStockNotice(null), 4000);
        return;
      } else {
        setStockNotice(`⚠️ ขายตัดสต็อกติดลบ: "${target.productName}" (โหมด Allow Negative Stock เปิดอยู่)`);
        setTimeout(() => setStockNotice(null), 3000);
      }
    }

    // 3. Exceeds Stock check
    const existing = cart.find(item => 
      item.variantId === targetId || 
      (targetSku && (item.sku || '').trim().toLowerCase() === targetSku)
    );
    const currentQtyInCart = existing ? existing.qty : 0;

    if (currentQtyInCart + 1 > availableStock) {
      if (!settings?.allowNegativeStock) {
        SoundEffects.playWarning();
        setStockNotice(`สินค้า "${target.productName}" มีในสต็อกเพียง ${availableStock} ชิ้น (ในบิลมีครบ ${currentQtyInCart} ชิ้นแล้ว ไม่สามารถเพิ่มเกินได้)`);
        setTimeout(() => setStockNotice(null), 4000);
        return;
      }
    }

    SoundEffects.playBeep();
    setCart(prev => {
      const idx = prev.findIndex(item => 
        item.variantId === targetId || 
        (targetSku && (item.sku || '').trim().toLowerCase() === targetSku)
      );
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx].qty += 1;
        return copy;
      }
      return [
        ...prev,
        {
          variantId: targetId,
          productName: target.productName,
          sku: target.sku,
          barcode: target.barcode,
          imageUrl: target.imageUrl,
          attributes: target.attributes,
          category: target.category,
          costPrice: target.costPrice,
          unitPrice: target.salePrice,
          qty: 1,
          isConsignment: target.isConsignment,
          vendorId: target.vendorId,
          vendorName: target.vendorName,
          gpPercent: target.gpPercent,
          vendorPayoutPrice: target.vendorPayoutPrice
        }
      ];
    });
  };

  const updateQty = async (variantId: string, delta: number) => {
    if (delta > 0) {
      let fresh = await db.variants.get(variantId);
      const existing = cart.find(item => item.variantId === variantId);
      if (!fresh && existing?.sku) {
        fresh = await db.variants.where({ sku: existing.sku }).first();
      }
      const availableStock = fresh ? (fresh.stockQuantity ?? 0) : (existing ? 0 : 999);
      const currentQty = existing ? existing.qty : 0;

      if (currentQty + delta > availableStock) {
        if (!settings?.allowNegativeStock) {
          SoundEffects.playWarning();
          setStockNotice(`สินค้า "${existing?.productName || ''}" ในคลังมีเพียง ${availableStock} ชิ้น ไม่สามารถเพิ่มเกินจำนวนนี้ได้`);
          setTimeout(() => setStockNotice(null), 4000);
          return;
        }
      }
    }

    SoundEffects.playBeep();
    setCart(prev => {
      return prev
        .map(item => {
          if (item.variantId === variantId) {
            const newQty = item.qty + delta;
            return newQty > 0 ? { ...item, qty: newQty } : null;
          }
          return item;
        })
        .filter(Boolean) as CartItem[];
    });
  };

  const removeItem = (variantId: string) => {
    setCart(prev => prev.filter(i => i.variantId !== variantId));
  };

  // Run Promotion Engine Calculation
  const [promotions, setPromotions] = useState<any[]>([]);
  useEffect(() => {
    db.promotions.where({ isActive: true }).toArray().then(setPromotions);
  }, []);

  const promoResult = PromotionEngine.calculate(cart, promotions, !!selectedCustomer);

  // Free Gift With Purchase (GWP) Calculation based on cart subtotal
  const activeGiftTiers = (settings?.freeGiftTiers || []).filter(t => t.isActive);
  const eligibleGiftTiers = activeGiftTiers.filter(t => promoResult.netTotal >= t.minSpend).sort((a, b) => b.minSpend - a.minSpend);
  const currentBestGift = eligibleGiftTiers[0] || null;
  const nextGiftTier = activeGiftTiers.filter(t => promoResult.netTotal < t.minSpend).sort((a, b) => a.minSpend - b.minSpend)[0] || null;
  const isCurrentGiftInCart = currentBestGift ? cart.some(i => i.isFreeGift && i.variantId === currentBestGift.giftVariantId) : false;

  const handleAddFreeGiftToCart = async (tier: FreeGiftTier) => {
    const v = await db.variants.get(tier.giftVariantId);
    if (!v) {
      alert('ไม่พบข้อมูลสินค้าของสมนาคุณนี้ในสต็อก');
      return;
    }
    const giftItem: CartItem = {
      variantId: v.id,
      productName: `🎁 [ของสมนาคุณ] ${tier.giftProductName}`,
      sku: tier.giftSku || v.sku,
      barcode: tier.giftBarcode || v.barcode,
      imageUrl: v.imageUrl,
      attributes: v.attributes || {},
      category: v.category,
      costPrice: v.costPrice,
      unitPrice: 0,
      qty: tier.giftQty || 1,
      isFreeGift: true
    };
    setCart(prev => [...prev.filter(i => !i.isFreeGift), giftItem]);
    SoundEffects.playSuccess();
  };

  // Member Tier Privilege Discount (configurable via Settings / Members page)
  const memberTier = selectedCustomer?.tier || 'SILVER';
  const goldDiscountPct = settings?.goldDiscountPercent ?? 5;
  const blackWisdomDiscountPct = settings?.blackWisdomDiscountPercent ?? 10;

  let memberDiscountPercent = 0;
  if (selectedCustomer) {
    if (memberTier === 'BLACK_WISDOM') memberDiscountPercent = blackWisdomDiscountPct;
    else if (memberTier === 'GOLD') memberDiscountPercent = goldDiscountPct;
  }
  const memberDiscountAmount = memberDiscountPercent > 0
    ? Math.round((promoResult.netTotal * memberDiscountPercent) / 100)
    : 0;

  // Calculate Custom Discount
  let customDiscountAmount = 0;
  if (discountValue > 0) {
    const baseForDiscount = Math.max(0, promoResult.netTotal - memberDiscountAmount);
    if (discountType === 'PERCENT') {
      customDiscountAmount = (baseForDiscount * discountValue) / 100;
    } else {
      customDiscountAmount = Math.min(baseForDiscount, discountValue);
    }
  }

  // Calculate Tax (VAT)
  const afterDiscountTotal = Math.max(0, promoResult.netTotal - memberDiscountAmount - customDiscountAmount);
  const vatRate = settings?.vatRate || 7;
  let vatAmount = 0;
  let preTaxAmount = afterDiscountTotal;
  let finalNetTotal = afterDiscountTotal;

  if (settings?.vatType === 'EXCLUSIVE') {
    vatAmount = (afterDiscountTotal * vatRate) / 100;
    finalNetTotal = afterDiscountTotal + vatAmount;
  } else if (settings?.vatType === 'INCLUSIVE') {
    preTaxAmount = (afterDiscountTotal * 100) / (100 + vatRate);
    vatAmount = afterDiscountTotal - preTaxAmount;
    finalNetTotal = afterDiscountTotal;
  }

  // Broadcast to Customer-Facing Dual Screen
  useEffect(() => {
    // If an order was just completed and cart is being cleared, preserve the Thank You screen
    if (justPaidRef.current && cart.length === 0) return;
    if (cart.length > 0) {
      justPaidRef.current = false;
    }

    DualMonitorSync.broadcast({
      cart,
      subtotal: promoResult.originalSubtotal,
      promoDiscount: promoResult.discountTotal,
      memberDiscount: memberDiscountAmount,
      memberTier: selectedCustomer ? memberTier : undefined,
      customDiscount: customDiscountAmount,
      vatAmount,
      netTotal: finalNetTotal,
      upsellPrompts: promoResult.upsellPrompts,
      lastScannedItem: cart.length > 0 ? cart[cart.length - 1].productName : undefined,
      isCheckoutStep: isPaymentModalOpen,
      theme: settings?.customerScreenTheme,
      welcomeTitle: settings?.welcomeTitle,
      welcomeSubtitle: settings?.welcomeSubtitle,
      welcomeImageUrl: settings?.welcomeImageUrl,
      thankYouMessage: settings?.thankYouMessage
    });
  }, [cart, promoResult.originalSubtotal, promoResult.discountTotal, memberDiscountAmount, memberTier, customDiscountAmount, finalNetTotal, settings, isPaymentModalOpen]);

  // Hold Bill
  const handleHoldBill = () => {
    if (cart.length === 0) return;
    const newBill = {
      id: `HOLD-${Date.now().toString().slice(-4)}`,
      time: new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }),
      cart: [...cart],
      customer: selectedCustomer || undefined,
      totalAmount: finalNetTotal
    };
    setHeldBills(prev => [newBill, ...prev]);
    setCart([]);
    setSelectedCustomer(null);
    setDiscountValue(0);
    SoundEffects.playHold();
    setHoldBillNotice(`พักบิล ${newBill.id} สำเร็จแล้ว (มีบิลที่พักไว้ ${heldBills.length + 1} บิล)`);
    setTimeout(() => setHoldBillNotice(null), 3500);
  };

  const handleRecallBill = (billId: string) => {
    const target = heldBills.find(b => b.id === billId);
    if (!target) return;
    setCart(target.cart);
    setSelectedCustomer(target.customer || null);
    setHeldBills(prev => prev.filter(b => b.id !== billId));
    setIsHeldBillsModalOpen(false);
    SoundEffects.playBeep();
  };

  const handleDeleteHeldBill = (billId: string) => {
    setHeldBills(prev => prev.filter(b => b.id !== billId));
  };

  // Keyboard Shortcuts (F6: พักบิล, F7: ขายใส่ราคาเอง, F8: เปิดบิลที่พักไว้, F9: ชำระเงิน)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F6') {
        e.preventDefault();
        handleHoldBill();
      } else if (e.key === 'F7') {
        e.preventDefault();
        setIsCustomItemModalOpen(prev => !prev);
      } else if (e.key === 'F8') {
        e.preventDefault();
        setIsHeldBillsModalOpen(prev => !prev);
      } else if (e.key === 'F9') {
        e.preventDefault();
        if (cart.length > 0 && !isPaymentModalOpen) {
          openCheckout();
        }
      } else if (
        !isPaymentModalOpen &&
        !isCustomItemModalOpen &&
        !isDiscountModalOpen &&
        !isRegisterMemberOpen &&
        !isReceiptModalOpen &&
        !isTaxInvoiceModalOpen &&
        !isRecentOrdersModalOpen &&
        !isCustomOrderModalOpen &&
        !isPinModalOpen &&
        barcodeInputRef.current &&
        document.activeElement !== barcodeInputRef.current &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        // Smart Barcode Scanner Catch: If gun scans while cursor is elsewhere, snap focus to input immediately
        if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
          barcodeInputRef.current.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    cart, 
    isPaymentModalOpen, 
    isCustomItemModalOpen, 
    isDiscountModalOpen, 
    isRegisterMemberOpen, 
    isReceiptModalOpen, 
    isTaxInvoiceModalOpen, 
    isRecentOrdersModalOpen, 
    isCustomOrderModalOpen, 
    isPinModalOpen, 
    heldBills, 
    finalNetTotal, 
    selectedCustomer, 
    activeShift
  ]);

  const handleAddCustomItem = (e: React.FormEvent) => {
    e.preventDefault();
    let price = parseFloat(customItemPrice) || 0;
    if (price <= 0) {
      alert('กรุณากรอกราคาที่ถูกต้อง (มากกว่า 0 บาท)');
      return;
    }
    const name = customItemName.trim() || 'สินค้ากำหนดราคาเอง / ค่าบริการ';
    let qty = Math.max(1, customItemQty);

    // Guard against swapping Price and Quantity inputs
    if (price === 1 && qty >= 10) {
      const confirmSwap = confirm(
        `⚠️ แจ้งเตือนความผิดพลาดที่อาจเกิดขึ้น:\n` +
        `คุณระบุ "ราคาต่อหน่วย = 1 บาท" และ "จำนวน = ${qty} ชิ้น" สำหรับ "${name}"\n\n` +
        `คุณต้องการสลับเป็น:\n` +
        `• ราคา: ${qty.toLocaleString()} บาท\n` +
        `• จำนวน: 1 ชิ้น\n` +
        `ใช่หรือไม่? (แนะนำให้กด [OK] หากตั้งใจขาย 1 ชิ้น ในราคา ${qty} บาท)`
      );
      if (confirmSwap) {
        price = qty;
        qty = 1;
        setCustomItemPrice(price.toString());
        setCustomItemQty(1);
      } else {
        const doubleConfirm = confirm(`ยืนยันจะขาย ${name} ในราคาชิ้นละ 1 บาท จำนวน ${qty} ชิ้น จริงหรือไม่?`);
        if (!doubleConfirm) return;
      }
    } else if (qty >= 50) {
      const confirmLargeQty = confirm(`⚠️ คุณกำลังระบุจำนวนมากถึง ${qty} ชิ้น กรุณายืนยันว่าไม่ใช่การใส่ราคาในช่องจำนวน`);
      if (!confirmLargeQty) return;
    }

    const customId = `custom-${Date.now()}`;
    const customSku = `CUSTOM-${Date.now().toString().slice(-4)}`;

    SoundEffects.playBeep();
    setCart(prev => [
      ...prev,
      {
        variantId: customId,
        sku: customSku,
        barcode: customSku,
        productName: name,
        category: customItemCategory,
        attributes: {},
        costPrice: 0,
        unitPrice: price,
        qty: qty
      }
    ]);

    setIsCustomItemModalOpen(false);
    setCustomItemName('');
    setCustomItemPrice('');
    setCustomItemQty(1);
  };

  const requestVoidBill = () => {
    if (cart.length === 0) return;
    if (AuthService.isOwner()) {
      setCart([]);
      setSelectedCustomer(null);
      setDiscountValue(0);
    } else {
      setPinAction('VOID_BILL');
      setIsPinModalOpen(true);
    }
  };

  const handlePinOverride = async (pin: string) => {
    const isValid = await AuthService.verifyOwnerPin(pin);
    if (isValid) {
      if (pinAction === 'VOID_BILL') {
        setCart([]);
        setSelectedCustomer(null);
        setDiscountValue(0);
      }
      setIsPinModalOpen(false);
      setPinAction(null);
    } else {
      alert('รหัสแอดมินเจ้าของร้านไม่ถูกต้อง!');
    }
  };

  // Register New Member
  const handleRegisterMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regName.trim() || !regPhone.trim()) {
      alert('กรุณากรอกชื่อและเบอร์โทรศัพท์');
      return;
    }

    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const memberCode = `KCAT-${randomSuffix}`;

    const newCust: Customer = {
      id: `cust-${Date.now()}`,
      memberCode,
      tier: 'SILVER', // New members start at entry tier
      name: regName.trim(),
      phone: regPhone.trim(),
      gender: regGender,
      ageRange: regAgeRange,
      nationalityType: regNationalityType,
      province: regNationalityType === 'THAI' ? (regProvince || 'นครราชสีมา') : undefined,
      country: regNationalityType === 'FOREIGNER' ? (regCountry || 'จีน (China 🇨🇳)') : undefined,
      contactChannel: regContactChannel.trim() || undefined,
      address: regAddress.trim() || undefined,
      rewardPoints: 0,
      totalSpent: 0,
      createdAt: new Date().toISOString()
    };

    await db.customers.add(newCust);
    setSelectedCustomer(newCust);
    if (regGender !== 'UNSPECIFIED') setCustomerGender(regGender);
    if (regAgeRange !== 'UNSPECIFIED') setCustomerAgeRange(regAgeRange);
    setCustomerNationality(regNationalityType);
    if (regNationalityType === 'THAI') setCustomerProvince(regProvince || 'นครราชสีมา');
    if (regNationalityType === 'FOREIGNER') setCustomerCountry(regCountry || 'จีน (China 🇨🇳)');
    setNewlyRegisteredCustomer(newCust);
    setIsRegisterMemberOpen(false);
    setCustomerSearchQuery('');
    setRegName('');
    setRegPhone('');
    setRegGender('UNSPECIFIED');
    setRegAgeRange('UNSPECIFIED');
    setRegNationalityType('THAI');
    setRegProvince('นครราชสีมา');
    setRegCountry('จีน (China 🇨🇳)');
    setRegContactChannel('');
    setRegAddress('');
    SoundEffects.playSuccess();
    // Open the luxury Digital Pass modal right away
    setIsDigitalPassOpen(true);
  };

  // Open Checkout Modal
  const openCheckout = () => {
    if (!activeShift) {
      alert('กรุณาเปิดกะก่อนทำการคิดเงิน');
      onOpenShiftRequired();
      return;
    }
    if (selectedCustomer) {
      if (selectedCustomer.gender) setCustomerGender(selectedCustomer.gender);
      if (selectedCustomer.ageRange) setCustomerAgeRange(selectedCustomer.ageRange);
      if (selectedCustomer.nationalityType) setCustomerNationality(selectedCustomer.nationalityType);
      if (selectedCustomer.province) setCustomerProvince(selectedCustomer.province);
      if (selectedCustomer.country) setCustomerCountry(selectedCustomer.country);
    } else {
      // Default non-member:
      setCustomerNationality('THAI');
      setCustomerProvince('นครราชสีมา');
    }
    setPaymentMode('CASH');
    setCashTendered(finalNetTotal.toString());
    setSplitCashAmount(Math.round(finalNetTotal / 2));
    setSplitPromptPayAmount(finalNetTotal - Math.round(finalNetTotal / 2));
    setIsPaymentModalOpen(true);
  };

  // Finalize Checkout with ACCURATE Cash vs Transfer tracking
  const handleCompleteOrder = async () => {
    if (!activeShift) {
      alert('กรุณาเปิดกะก่อนทำการคิดเงิน');
      return;
    }
    if (isSubmittingOrder) return; // Prevent double clicks / repeated deductions

    let finalPayments: { method: 'CASH' | 'PROMPTPAY'; amount: number }[] = [];
    let cashRcv = 0;
    let change = 0;

    if (paymentMode === 'CASH') {
      const val = parseFloat(cashTendered) || 0;
      if (val < finalNetTotal) {
        alert('ยอดเงินสดที่รับมาไม่เพียงพอ');
        return;
      }
      cashRcv = val;
      change = val - finalNetTotal;
      finalPayments = [{ method: 'CASH', amount: finalNetTotal }];
    } else if (paymentMode === 'PROMPTPAY') {
      // 100% Transfer payment
      cashRcv = 0;
      change = 0;
      finalPayments = [{ method: 'PROMPTPAY', amount: finalNetTotal }];
    } else {
      // Split payment
      if (splitCashAmount + splitPromptPayAmount < finalNetTotal) {
        alert('ยอดชำระรวมยังไม่ครบตามยอดสุทธิ');
        return;
      }
      cashRcv = splitCashAmount;
      change = 0;
      finalPayments = [
        { method: 'CASH', amount: splitCashAmount },
        { method: 'PROMPTPAY', amount: splitPromptPayAmount }
      ];
    }

    try {
      setIsSubmittingOrder(true);

      const order: Order = {
        id: `ord-${Date.now()}`,
        localOrderId: `KCAT-${Date.now().toString().slice(-6)}`,
        timestamp: new Date().toISOString(),
        cashierId: currentUser.id,
        cashierName: currentUser.name,
        shiftId: activeShift.id,
        customerId: selectedCustomer?.id,
        customerName: selectedCustomer?.name,
        items: cart.map(i => {
          const lineTotal = i.unitPrice * i.qty;
          const gp = i.gpPercent ?? 0;
          const storeRevenue = i.isConsignment ? Math.round(lineTotal * (gp / 100)) : lineTotal;
          const vendorPayout = i.isConsignment ? lineTotal - storeRevenue : 0;
          return {
            variantId: i.variantId,
            productName: i.productName,
            sku: i.sku,
            category: i.category,
            imageUrl: i.imageUrl,
            attributes: i.attributes,
            qty: i.qty,
            unitPrice: i.unitPrice,
            costPrice: i.costPrice,
            lineTotal,
            isConsignment: i.isConsignment,
            vendorId: i.vendorId,
            vendorName: i.vendorName,
            gpPercent: i.gpPercent,
            storeRevenue,
            vendorPayout,
            isFreeGift: i.isFreeGift
          };
        }),
        subtotal: promoResult.originalSubtotal,
        promoDiscount: promoResult.discountTotal,
        
        memberDiscountAmount: memberDiscountAmount > 0 ? memberDiscountAmount : undefined,
        memberTier: selectedCustomer ? memberTier : undefined,

        customDiscountType: discountValue > 0 ? discountType : undefined,
        customDiscountValue: discountValue > 0 ? discountValue : undefined,
        customDiscountAmount: customDiscountAmount > 0 ? customDiscountAmount : undefined,
        customDiscountReason: discountReason || undefined,

        vatType: settings?.vatType,
        vatRate: settings?.vatRate,
        preTaxAmount,
        vatAmount,

        netTotal: finalNetTotal,
        payments: finalPayments,
        cashReceived: cashRcv,
        changeGiven: change,
        salesChannel: salesChannel,
        onlineOrderRef: salesChannel !== 'STORE_FRONT' && onlineOrderRef.trim() ? onlineOrderRef.trim() : undefined,
        customerGender: customerGender !== 'UNSPECIFIED' ? customerGender : (selectedCustomer?.gender || 'UNSPECIFIED'),
        customerAgeRange: customerAgeRange !== 'UNSPECIFIED' ? customerAgeRange : (selectedCustomer?.ageRange || 'UNSPECIFIED'),
        customerNationality: selectedCustomer?.nationalityType || customerNationality || 'THAI',
        customerProvince: (selectedCustomer?.nationalityType === 'THAI' || (!selectedCustomer?.nationalityType && customerNationality === 'THAI'))
          ? (selectedCustomer?.province || customerProvince || 'นครราชสีมา')
          : undefined,
        customerCountry: (selectedCustomer?.nationalityType === 'FOREIGNER' || (!selectedCustomer?.nationalityType && customerNationality === 'FOREIGNER'))
          ? (selectedCustomer?.country || customerCountry || 'จีน (China 🇨🇳)')
          : undefined,
        status: 'COMPLETED',
        isSynced: false
      };

      // 1. Save to Database
      await db.orders.add(order);

      // Async Sync to Supabase Cloud
      CloudSync.pushOrder(order);

      // 2. Cut Inventory Stock Strictly (Deduct from Total Stock and Shop/Warehouse Stock)
      for (const item of cart) {
        if (item.variantId.startsWith('custom-')) continue;

        let v = await db.variants.get(item.variantId);
        if (!v && item.barcode) {
          v = await db.variants.where({ barcode: item.barcode }).first();
        }
        if (!v && item.sku) {
          v = await db.variants.where({ sku: item.sku }).first();
        }

        if (v) {
          const currentTotal = Number(v.stockQuantity || 0);
          const currentShop = v.shopStock !== undefined ? Number(v.shopStock) : currentTotal;
          const currentWh = Number(v.warehouseStock || 0);

          // Deduct from total stock strictly
          const newTotal = Math.max(0, currentTotal - item.qty);

          // Deduct from shop stock first, overflow from warehouse stock
          let newShop = currentShop;
          let newWh = currentWh;
          if (newShop >= item.qty) {
            newShop = newShop - item.qty;
          } else {
            const remainder = item.qty - newShop;
            newShop = 0;
            newWh = Math.max(0, newWh - remainder);
          }

          const updatedVariant: ProductVariant = {
            ...v,
            stockQuantity: newTotal,
            shopStock: newShop,
            warehouseStock: newWh,
            lastModifiedBy: `ขายบิล ${order.localOrderId} (${currentUser?.name || 'แคชเชียร์'})`,
            updatedAt: new Date().toISOString()
          };

          await db.variants.put(updatedVariant);
          CloudSync.pushVariant(updatedVariant).catch(() => {});
        }
      }
      // Immediately reload all active variants to re-render POS grid & search in real-time
      const freshAll = await db.variants.filter(v => v.isActive !== false).toArray();
      setAllVariants(freshAll);

      // 3. Update Shift Totals (Separating Cash vs Transfer accurately!)
      // ออเดอร์ออนไลน์ (TikTok, Shopee, Lazada, LINE ฯลฯ) ตัดเฉพาะสต็อกสินค้าหน้าร้านเท่านั้น
      // "ไม่นำยอดเงินรวมเข้าในกะหน้าร้าน" เพื่อป้องกันไม่ให้เงินในลิ้นชักขาดตอนปิดกะ
      const isOnlineSale = salesChannel !== 'STORE_FRONT';
      const cashPortion = isOnlineSale ? 0 : (finalPayments.find(p => p.method === 'CASH')?.amount || 0);
      const promptPayPortion = isOnlineSale ? 0 : (finalPayments.find(p => p.method === 'PROMPTPAY')?.amount || 0);

      await db.shifts.update(activeShift.id, {
        totalCashSales: (activeShift.totalCashSales || 0) + cashPortion,
        totalPromptPaySales: (activeShift.totalPromptPaySales || 0) + promptPayPortion,
        totalTransactions: (activeShift.totalTransactions || 0) + 1
      });
      db.shifts.get(activeShift.id).then(s => {
        if (s) CloudSync.pushShift(s).catch(() => {});
      }).catch(() => {});
      if (onShiftUpdated) onShiftUpdated();

      // 4. Update Customer Reward Points & Auto Tier Progression
      if (selectedCustomer) {
        const earnedPoints = Math.floor(finalNetTotal / 100);
        const newPoints = (selectedCustomer.rewardPoints || 0) + earnedPoints;
        const newSpent = (selectedCustomer.totalSpent || 0) + finalNetTotal;

        // Auto Tier Progression based on store settings:
        const bwSpent = settings?.blackWisdomSpentThreshold ?? 15000;
        const bwPoints = settings?.blackWisdomPointsThreshold ?? 150;
        const goldSpent = settings?.goldSpentThreshold ?? 5000;
        const goldPoints = settings?.goldPointsThreshold ?? 50;

        let newTier = selectedCustomer.tier || 'SILVER';
        if (newSpent >= bwSpent || newPoints >= bwPoints) {
          newTier = 'BLACK_WISDOM';
        } else if (newSpent >= goldSpent || newPoints >= goldPoints) {
          if (newTier !== 'BLACK_WISDOM') {
            newTier = 'GOLD';
          }
        }

        await db.customers.update(selectedCustomer.id, {
          rewardPoints: newPoints,
          totalSpent: newSpent,
          tier: newTier
        });
      }

      // 5. Broadcast Completed State & Thank You to Customer Screen
      justPaidRef.current = true;
      setTimeout(() => {
        justPaidRef.current = false;
      }, 10000);

      DualMonitorSync.broadcast({
        cart: [],
        subtotal: 0,
        promoDiscount: 0,
        memberDiscount: 0,
        netTotal: 0,
        upsellPrompts: [],
        isPaid: true,
        changeGiven: change,
        cashReceived: cashRcv,
        thankYouMessage: settings?.thankYouMessage,
        theme: settings?.customerScreenTheme
      });

      setCompletedOrder(order);
      setIsPaymentModalOpen(false);
      // Play celebratory payment success chime
      SoundEffects.playSuccess();
      // Always open the Thermal Receipt modal directly by default
      setIsReceiptModalOpen(true);

      // Auto-Print: ถ้าผู้ใช้เปิดใช้งานตัวเลือก "พิมพ์อัตโนมัติ" ในการตั้งค่า
      if (settings?.autoPrintReceiptOnComplete) {
        setTimeout(() => {
          ThermalPrinterService.printElement('printable-thermal-receipt', {
            paperWidth: settings.printerPaperWidth || '58mm',
            title: `สลิปใบเสร็จ-${order.localOrderId}`
          });
        }, 350);
      }

      setCart([]);
      setSelectedCustomer(null);
      setCustomerGender('UNSPECIFIED');
      setCustomerAgeRange('UNSPECIFIED');
      setCustomerNationality('THAI');
      setCustomerProvince('นครราชสีมา');
      setCustomerCountry('จีน (China 🇨🇳)');
      setDiscountValue(0);
      setDiscountReason('');
      setSalesChannel('STORE_FRONT');
      setOnlineOrderRef('');
      loadQuickData();
    } catch (err) {
      console.error('Checkout error:', err);
      alert('เกิดข้อผิดพลาดในการบันทึกคำสั่งซื้อ: ' + (err as Error).message);
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  const handleOpenRecentOrders = () => {
    setIsRecentOrdersModalOpen(true);
  };

  return (
    <div className="flex h-[calc(100dvh-61px)] overflow-hidden bg-slate-100 no-print">
      {/* LEFT: Product Catalog & Quick Keys (60%) */}
      <div className="flex-1 flex flex-col p-3 sm:p-4 overflow-hidden border-r border-slate-200 no-print">
        {/* Omni Search & Barcode input (Split into 2 clean responsive rows) */}
        <form onSubmit={handleBarcodeSubmit} className="flex flex-col gap-2 mb-2.5">
          {/* Row 1: Full-width spacious Search & Barcode Gun Input */}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Barcode className="absolute left-3.5 top-3.5 w-5 h-5 text-amber-500" />
              <input
                ref={barcodeInputRef}
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="ยิงบาร์โค้ดสินค้า / บัตรสมาชิก / พิมพ์ชื่อหรือ SKU..."
                autoFocus
                className="w-full pl-11 pr-32 py-2.5 sm:py-3 bg-white rounded-2xl border border-slate-300 shadow-xs focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono text-xs sm:text-sm"
              />
              {/* Reassuring Barcode Status Indicator */}
              <div 
                title="ระบบตรวจจับบาร์โค้ดอัตโนมัติ สแกนได้ทันทีแม้อยู่ภาษาไทย (Auto TH/EN Keyboard Translation)"
                className="absolute right-2.5 top-2 sm:top-2.5 flex items-center gap-1 px-2.5 py-1 bg-emerald-50 text-emerald-800 rounded-xl text-[10px] font-bold border border-emerald-200 shadow-xs select-none"
              >
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span className="hidden sm:inline">สแกนเนอร์พร้อม</span>
                <span className="sm:hidden">พร้อม</span>
              </div>
            </div>
            <button
              type="submit"
              className="px-5 bg-slate-900 hover:bg-slate-800 active:scale-95 text-amber-400 rounded-2xl font-bold flex items-center gap-1.5 shadow transition text-xs sm:text-sm flex-shrink-0"
            >
              <Search className="w-4 h-4" />
              <span>ค้นหา</span>
            </button>
          </div>

          {/* Row 2: Quick Action Buttons (Harmonious Boutique Palette, Touch Friendly) */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleOpenRecentOrders}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 active:scale-95 text-slate-800 border border-slate-300 rounded-xl font-bold flex items-center gap-1 shadow-2xs transition text-xs whitespace-nowrap"
              title="ตรวจสอบสลิปย้อนหลัง ค้นหาตามเลขบิล ชื่อลูกค้า หรือพิมพ์ซ้ำ/ออกใบกำกับภาษี"
            >
              <Receipt className="w-3.5 h-3.5 text-amber-600" />
              <span>สลิป/บิลย้อนหลัง</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCompletedOrder(null);
                setIsStandaloneTaxInvoice(true);
                setIsTaxInvoiceModalOpen(true);
              }}
              className="px-3 py-1.5 bg-white hover:bg-amber-50 active:scale-95 text-amber-900 border border-amber-300 rounded-xl font-bold flex items-center gap-1 shadow-2xs transition text-xs whitespace-nowrap"
              title="ออกใบกำกับภาษีเต็มรูปขนาด A4 แยกต่างหาก (โดยไม่ต้องอิงบิลหน้าร้านเดิม)"
            >
              <FileText className="w-3.5 h-3.5 text-amber-600" />
              <span>ออกใบกำกับภาษีแยก</span>
            </button>

            {/* Backdated Sale Button for Admin */}
            <button
              type="button"
              onClick={() => setIsBackdatedSaleOpen(true)}
              className="px-3 py-1.5 bg-gradient-to-r from-amber-700 to-amber-800 hover:from-amber-800 hover:to-amber-900 active:scale-95 text-amber-200 border border-amber-600/50 rounded-xl font-bold flex items-center gap-1 shadow-2xs transition text-xs whitespace-nowrap"
              title="บันทึกยอดขายย้อนหลัง (สำหรับแอดมิน/เจ้าของร้าน ตั้งแต่วันที่ 11/11 เป็นต้นมา)"
            >
              <CalendarDays className="w-3.5 h-3.5 text-amber-300" />
              <span>บันทึกขายย้อนหลัง</span>
            </button>

            <button
              type="button"
              onClick={() => setIsCustomItemModalOpen(true)}
              className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 active:scale-95 text-amber-300 border border-slate-800 rounded-xl font-bold flex items-center gap-1 shadow-2xs transition text-xs whitespace-nowrap"
              title="ขายสินค้ากำหนดราคาเอง / ค่าจัดส่ง / บริการพิเศษ (กด F7)"
            >
              <Plus className="w-3.5 h-3.5 text-amber-400" />
              <span>ใส่ราคาเอง (F7)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (!activeShift) {
                  alert('⚠️ ไม่สามารถรับออเดอร์สั่งผลิตหรือรับเงินมัดจำได้!\nเนื่องจาก "ยังไม่ได้เปิดกะทำงาน"\n\nกรุณาไปที่เมนู "กะพนักงาน" เพื่อเปิดกะรับเงินก่อนครับ เพื่อให้ระบบบันทึกยอดเงินเข้าลิ้นชักและระบุพนักงานผู้รับผิดชอบได้อย่างถูกต้อง');
                  if (onOpenShiftRequired) onOpenShiftRequired();
                  return;
                }
                setIsCustomOrderModalOpen(true);
              }}
              className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 active:scale-95 text-white rounded-xl font-bold flex items-center gap-1 shadow-xs transition text-xs whitespace-nowrap"
              title="ออกใบสั่งผลิตงานสั่งทำ / สั่งตัดเย็บ / งานโหล และรับเงินมัดจำ 50%"
            >
              <Scissors className="w-3.5 h-3.5 text-amber-200" />
              <span>สั่งตัด/มัดจำ</span>
            </button>

            {/* Custom Tailoring & Production Queue / Pickup Button */}
            <button
              type="button"
              onClick={() => {
                setSelectedCustomOrderForPickup(null);
                setIsCustomOrderQueueOpen(true);
              }}
              className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 shadow-xs transition text-xs whitespace-nowrap border active:scale-95 ${
                activeCustomOrdersCount > 0
                  ? 'bg-amber-100 hover:bg-amber-200 text-amber-950 border-amber-400 ring-2 ring-amber-400/30'
                  : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300'
              }`}
              title="ติดตามคิวงานสั่งตัด, สแกนบาร์โค้ดใบสั่ง, และรับของชำระเงินส่วนที่เหลือ"
            >
              <Scissors className="w-3.5 h-3.5 text-amber-700" />
              <span>คิวสั่งตัด/รับของ</span>
              {activeCustomOrdersCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-slate-950 font-black text-[10px]">
                  {activeCustomOrdersCount}
                </span>
              )}
              {urgentDueCustomOrders.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-rose-600 text-white font-black text-[10px] animate-pulse">
                  🔔 ≤3 วัน: {urgentDueCustomOrders.length}
                </span>
              )}
            </button>

            {/* Staff Attendance & Wage Calculator Button (Full-Time & Part-Time) */}
            <button
              type="button"
              onClick={() => setIsPartTimeModalOpen(true)}
              className="px-3 py-1.5 bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 active:scale-95 text-white rounded-xl font-bold flex items-center gap-1.5 shadow-xs transition text-xs whitespace-nowrap"
              title="ลงเวลาเข้า-ออกงานพนักงาน (พนักงานประจำ 2 คน + พาร์ทไทม์ ฿40/ชม.) และคำนวณค่าจ้าง"
            >
              <Clock className="w-3.5 h-3.5 text-teal-200" />
              <span>ลงเวลาพนักงาน</span>
              {activePartTimeCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-emerald-300 text-emerald-950 font-black text-[10px] animate-pulse">
                  {activePartTimeCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setIsExchangeModalOpen(true)}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 active:scale-95 text-slate-700 border border-slate-300 rounded-xl font-bold flex items-center gap-1 shadow-2xs transition text-xs whitespace-nowrap"
              title="เปลี่ยนหรือคืนสินค้าตามเงื่อนไขภายใน 7 วัน (สลับไซส์/แบบ พร้อมตัดและเพิ่มสต็อกอัตโนมัติ)"
            >
              <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
              <span>เปลี่ยน/คืน 7 วัน</span>
            </button>

            <button
              type="button"
              onClick={() => setIsQuotationModalOpen(true)}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 active:scale-95 text-slate-700 border border-slate-300 rounded-xl font-bold flex items-center gap-1 shadow-2xs transition text-xs whitespace-nowrap"
              title="ออกใบเสนอราคาขนาด A4 พิมพ์เอกสาร บันทึก PDF หรือส่งอีเมลให้ลูกค้า"
            >
              <FileText className="w-3.5 h-3.5 text-slate-500" />
              <span>ใบเสนอราคา (A4)</span>
            </button>

            <button
              type="button"
              onClick={() => setIsHeldBillsModalOpen(true)}
              className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1 transition active:scale-95 text-xs whitespace-nowrap border ${
                heldBills.length > 0
                  ? 'bg-amber-100 border-amber-400 text-amber-950 shadow-sm animate-pulse'
                  : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300'
              }`}
              title="บิลที่พักไว้ (กด F8 เพื่อเปิดดู)"
            >
              <PauseCircle className="w-3.5 h-3.5 text-amber-600" />
              <span>พักบิล ({heldBills.length})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const next = !showCatalogGrid;
                setShowCatalogGrid(next);
                localStorage.setItem('pos_show_catalog_grid', String(next));
              }}
              className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1 transition active:scale-95 text-xs whitespace-nowrap border ${
                !showCatalogGrid
                  ? 'bg-amber-500 hover:bg-amber-600 text-slate-950 border-amber-400 shadow-sm'
                  : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300'
              }`}
              title="สลับโหมด: แสดงตารางรูปภาพสินค้า หรือซ่อนเพื่อเน้นยิงสแกนบาร์โค้ดหน้าจอคลีน (โหมดโปร)"
            >
              {!showCatalogGrid ? (
                <>
                  <Eye className="w-3.5 h-3.5 text-slate-950" />
                  <span>โหมดสแกนบาร์โค้ด</span>
                </>
              ) : (
                <>
                  <EyeOff className="w-3.5 h-3.5 text-slate-600" />
                  <span>แสดงตารางสินค้า</span>
                </>
              )}
            </button>
          </div>
        </form>

        {/* 3-Day Upcoming Custom Order Due Date Alert Bar (แจ้งเตือนตามช่าง/โรงงาน) */}
        {urgentDueCustomOrders.length > 0 && (
          <div className="mb-2 p-2.5 px-3 bg-gradient-to-r from-orange-50 via-amber-50 to-rose-50 border border-orange-300 text-orange-950 text-xs rounded-xl shadow-xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="px-2 py-0.5 bg-rose-600 text-white rounded-lg font-black text-[10.5px] animate-pulse">
                🔔 แจ้งเตือนคิวสั่งตัดใกล้นัดรับ (≤3 วัน): {urgentDueCustomOrders.length} คิว
              </span>
              {urgentDueCustomOrders.slice(0, 3).map(({ order: co, daysLeft }) => {
                const dueLabel = co.dueDate
                  ? new Date(co.dueDate).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })
                  : '-';
                return (
                  <button
                    key={co.id}
                    type="button"
                    onClick={() => {
                      setSelectedCustomOrderForPickup(null);
                      setIsCustomOrderQueueOpen(true);
                    }}
                    className={`px-2 py-0.5 rounded-lg text-[10.5px] font-bold border transition ${
                      daysLeft < 0
                        ? 'bg-rose-100 text-rose-900 border-rose-300 hover:bg-rose-200'
                        : daysLeft === 0
                        ? 'bg-amber-200 text-amber-950 border-amber-400 hover:bg-amber-300'
                        : 'bg-white text-orange-900 border-orange-300 hover:bg-orange-100'
                    }`}
                  >
                    {co.customerName} (นัดรับ {dueLabel} • {daysLeft < 0 ? `เลย ${Math.abs(daysLeft)} วัน` : daysLeft === 0 ? 'วันนี้!' : `อีก ${daysLeft} วัน`})
                  </button>
                );
              })}
              {urgentDueCustomOrders.length > 3 && (
                <span className="text-[10.5px] font-bold text-orange-800">
                  +{urgentDueCustomOrders.length - 3} คิว...
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedCustomOrderForPickup(null);
                setIsCustomOrderQueueOpen(true);
              }}
              className="px-2.5 py-1 bg-orange-600 hover:bg-orange-700 text-white rounded-lg text-[11px] font-bold transition shadow-2xs whitespace-nowrap"
            >
              เปิดดูคิวตามช่าง ➔
            </button>
          </div>
        )}

        {/* Stock Warning Toast Notification */}
        {stockNotice && (
          <div className="mb-2 p-3 bg-rose-600 text-white font-bold text-xs rounded-xl shadow-lg flex items-center justify-between animate-in slide-in-from-top duration-200">
            <span className="flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-white animate-spin" />
              <span>{stockNotice}</span>
            </span>
            <button
              type="button"
              onClick={() => setStockNotice(null)}
              className="px-2 py-0.5 bg-white/20 hover:bg-white/30 text-white rounded-lg text-[11px] font-bold transition"
            >
              ✕ ปิด
            </button>
          </div>
        )}

        {/* Hold Bill Toast Notification */}
        {holdBillNotice && (
          <div className="mb-2 p-2.5 bg-amber-500 text-white font-bold text-xs rounded-xl shadow-md flex items-center justify-between animate-in fade-in">
            <span className="flex items-center gap-1.5">
              <PauseCircle className="w-4 h-4" />
              <span>{holdBillNotice}</span>
            </span>
            <button
              type="button"
              onClick={() => setIsHeldBillsModalOpen(true)}
              className="px-2 py-0.5 bg-white text-amber-950 rounded-lg text-[11px] font-bold hover:bg-amber-50"
            >
              ดูบิลที่พัก (F8)
            </button>
          </div>
        )}

        {/* Live Search Results Dropdown */}
        {searchResults.length > 0 && (
          <div className="bg-white rounded-2xl border border-amber-300 shadow-xl mb-3 max-h-56 overflow-y-auto divide-y divide-slate-100">
            {searchResults.map(item => {
              const isOut = item.stockQuantity <= 0;
              return (
                <div
                  key={item.id}
                  onClick={() => {
                    addToCart(item);
                    if (!isOut) setSearchTerm('');
                  }}
                  className={`p-3 flex items-center justify-between cursor-pointer transition gap-3 ${
                    isOut ? 'bg-rose-50/70 hover:bg-rose-100/70 opacity-80' : 'hover:bg-amber-50/60'
                  }`}
                >
                  <div className="flex items-center space-x-3 min-w-0">
                    {item.imageUrl ? (
                      <img src={item.imageUrl} alt="" className="w-12 h-12 rounded-xl object-cover border border-slate-200" />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center">
                        <Tag className="w-5 h-5 text-slate-400" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 text-xs truncate flex items-center gap-1.5">
                        <span>{item.productName}</span>
                        {isOut && (
                          <span className="px-1.5 py-0.5 bg-rose-600 text-white text-[9px] font-bold rounded">
                            สินค้าหมด
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        SKU: {item.sku} | Barcode: {item.barcode}
                      </div>
                    </div>
                  </div>

                  <div className="text-right flex-shrink-0">
                    <div className="text-amber-700 font-extrabold text-sm">฿{item.salePrice.toLocaleString()}</div>
                    {(isOut || settings?.showStockQuantityOnPos) && (
                      <div className={`text-[10px] font-bold font-mono ${isOut ? 'text-rose-600' : 'text-slate-500'}`}>
                        {isOut ? 'หมดสต็อก (0)' : `คงเหลือ ${item.stockQuantity} ชิ้น`}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Quick Keys / Product Catalog Grid or Minimalist Pro Scanner Mode */}
        {!showCatalogGrid ? (
          /* MINIMALIST PRO SCANNER MODE (หน้าจอคลีน สเปเชียลตี้สำหรับแคชเชียร์มือโปร ยิงบาร์โค้ดอย่างเดียว) */
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-white/70 rounded-3xl border border-dashed border-slate-300 backdrop-blur-xs select-none animate-in fade-in">
            <div className="w-24 h-24 rounded-3xl bg-amber-500/10 border-2 border-amber-500/30 flex items-center justify-center text-amber-600 mb-4 shadow-inner">
              <Barcode className="w-12 h-12 animate-pulse" />
            </div>
            <h3 className="text-base font-black text-slate-800 tracking-wider uppercase">
              โหมดสแกนเนอร์ความเร็วสูง (Pro Minimalist Mode)
            </h3>
            <p className="text-xs text-slate-500 mt-1.5 max-w-md leading-relaxed">
              หน้าจอสะอาดตา เหมาะกับร้านบูทีคหรูหรา ยิงบาร์โค้ดป้ายห้อยสินค้า สแกนบัตรสมาชิก หรือพิมพ์ค้นหาด้านบนได้ทันที
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2 text-xs font-mono font-bold text-slate-700">
              <span className="px-3 py-1.5 bg-slate-100 rounded-xl border border-slate-200">
                ⚡ F6: พักบิลด่วน
              </span>
              <span className="px-3 py-1.5 bg-slate-100 rounded-xl border border-slate-200">
                ⚡ F8: บิลที่พักไว้
              </span>
              <span className="px-3 py-1.5 bg-slate-100 rounded-xl border border-slate-200">
                ⚡ F9: เปิดชำระเงิน
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowCatalogGrid(true);
                localStorage.setItem('pos_show_catalog_grid', 'true');
              }}
              className="mt-6 text-xs text-amber-700 hover:text-amber-800 underline font-semibold flex items-center gap-1.5 transition"
            >
              <Eye className="w-4 h-4" />
              <span>ต้องการดูตารางรูปภาพสินค้าแคตตาล็อก? คลิกเพื่อเปิดตารางสินค้า</span>
            </button>
          </div>
        ) : (
          /* STANDARD CATALOG GRID */
          <div className="flex-1 overflow-y-auto flex flex-col">
            {/* Header & Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2 pb-2 border-b border-slate-200">
              <div>
                <h2 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                  <span>
                    {sortMode === 'BEST_SELLER' && totalSoldSum > 0
                      ? `🏆 สินค้าขายดีประจำร้าน (ตามยอดขายจริง ${totalSoldSum} ชิ้น)`
                      : '🛍️ รายการสินค้าพร้อมขายหน้าร้าน (คอลเลกชันเฉลิมวัฒนา)'}
                  </span>
                  <span className="text-[10px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full font-bold">
                    {quickItems.length} รายการ
                  </span>
                </h2>
                {sortMode === 'BEST_SELLER' && totalSoldSum === 0 && (
                  <p className="text-[10px] text-amber-700 mt-0.5 italic">
                    *ยังไม่มียอดขายจริงในระบบ ระบบจึงแสดงรายการสินค้าตามแคตตาล็อกเริ่มต้น
                  </p>
                )}
              </div>

              {/* Sort Mode Button */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSortMode(prev => prev === 'ALL' ? 'BEST_SELLER' : 'ALL')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1 border ${
                    sortMode === 'BEST_SELLER'
                      ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-sm'
                      : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                  }`}
                >
                  <span>🏆</span>
                  <span>{sortMode === 'BEST_SELLER' ? 'กำลังเรียง: ยอดขายจริง' : 'เรียงตามยอดขายจริง'}</span>
                </button>
              </div>
            </div>

            {/* Category Filter Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-2 text-xs no-scrollbar">
              <button
                type="button"
                onClick={() => setSelectedCategory('ALL')}
                className={`px-3 py-1 rounded-xl font-bold whitespace-nowrap transition ${
                  selectedCategory === 'ALL'
                    ? 'bg-slate-900 text-amber-400 shadow-sm'
                    : 'bg-white text-slate-600 hover:bg-slate-200 border border-slate-200'
                }`}
              >
                ทั้งหมด ({allVariants.length})
              </button>
              {DEFAULT_PRODUCT_CATEGORIES.slice(0, 5).map(cat => {
                const count = allVariants.filter(v => v.category === cat).length;
                if (count === 0) return null;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3 py-1 rounded-xl font-bold whitespace-nowrap transition ${
                      selectedCategory === cat
                        ? 'bg-slate-900 text-amber-400 shadow-sm'
                        : 'bg-white text-slate-600 hover:bg-slate-200 border border-slate-200'
                    }`}
                  >
                    {cat} ({count})
                  </button>
                );
              })}
            </div>

            {/* Grid of Product Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 flex-1 overflow-y-auto">
              {quickItems.map((item) => {
                const isOut = item.stockQuantity <= 0;
                const isLowStock = !isOut && item.stockQuantity <= item.minStockAlert;
                const soldQty = salesStats[item.id] || 0;

                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      if (isOut && !settings?.allowNegativeStock) {
                        SoundEffects.playWarning();
                        setStockNotice(`สินค้า "${item.productName}" หมดสต็อกแล้ว (คงเหลือ 0 ชิ้น) ไม่สามารถเพิ่มลงบิลได้`);
                        setTimeout(() => setStockNotice(null), 3500);
                        return;
                      }
                      addToCart(item);
                    }}
                    className={`bg-white hover:border-amber-500 active:scale-95 border rounded-2xl p-2.5 flex flex-col justify-between text-left shadow-xs transition group h-36 relative overflow-hidden ${
                      isOut && !settings?.allowNegativeStock ? 'border-rose-300 opacity-60 cursor-not-allowed' : 'border-slate-200'
                    }`}
                  >
                    {isOut && !settings?.allowNegativeStock && (
                      <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-[0.5px] z-10 flex flex-col items-center justify-center text-white p-2 text-center">
                        <span className="px-2 py-1 bg-rose-600 rounded-lg text-[10px] font-black tracking-wider uppercase shadow">
                          สินค้าหมดสต็อก
                        </span>
                        {settings?.showStockQuantityOnPos && (
                          <span className="text-[9px] text-slate-200 mt-1">คลัง: 0 ชิ้น</span>
                        )}
                      </div>
                    )}
                    {isOut && settings?.allowNegativeStock && (
                      <div className="absolute top-2 left-2 z-10 px-2 py-0.5 bg-amber-500 text-slate-950 font-black text-[9px] rounded-full shadow">
                        ⚡ ขายติดลบได้
                      </div>
                    )}

                    {/* Best seller sold count badge */}
                    {soldQty > 0 && (
                      <div className="absolute top-2 right-2 z-10 px-2 py-0.5 bg-amber-500 text-slate-950 font-black text-[9px] rounded-full shadow-md flex items-center gap-0.5">
                        <span>🏆</span>
                        <span>ขายแล้ว {soldQty}</span>
                      </div>
                    )}

                    <div className="flex gap-2">
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt=""
                          className="w-12 h-12 rounded-xl object-cover border border-slate-200 flex-shrink-0 group-hover:scale-105 transition"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center flex-shrink-0">
                          <Tag className="w-5 h-5 text-slate-400" />
                        </div>
                      )}
                      <div className="min-w-0 pr-6">
                        <div className="text-[9px] font-mono text-slate-400 truncate">{item.sku}</div>
                        <div className="font-bold text-slate-900 text-xs line-clamp-2 leading-tight mt-0.5">
                          {item.productName}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-end justify-between mt-2 pt-2 border-t border-slate-100">
                      <span className="text-amber-700 font-extrabold text-sm">
                        ฿{item.salePrice.toLocaleString()}
                      </span>
                      {(isOut || isLowStock || settings?.showStockQuantityOnPos) && (
                        <span className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${
                          isOut 
                            ? 'bg-rose-100 text-rose-800 font-extrabold' 
                            : isLowStock 
                            ? 'bg-amber-100 text-amber-900 font-bold border border-amber-300' 
                            : 'bg-slate-100 text-slate-600'
                        }`}>
                          {isOut ? 'หมด (0)' : isLowStock ? `ใกล้หมด: ${item.stockQuantity}` : `คลัง: ${item.stockQuantity}`}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Upsell Prompt Notification Box */}
        {promoResult.upsellPrompts.length > 0 && (
          <div className="mt-3 bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-300 rounded-2xl p-3 flex items-center space-x-2.5 text-amber-900 shadow-sm animate-bounce">
            <Sparkles className="w-5 h-5 text-amber-500 flex-shrink-0" />
            <div className="text-xs font-semibold leading-relaxed">
              {promoResult.upsellPrompts[0]}
            </div>
          </div>
        )}
      </div>

      {/* RIGHT: Cart, Member Selector, Calculations & Payments (Responsive width for tablets, laptops & desktops) */}
      <div className="w-[320px] md:w-[350px] lg:w-[380px] xl:w-[420px] 2xl:w-[460px] flex-shrink-0 bg-white flex flex-col shadow-xl no-print">
        {/* Customer & Member Live Dropdown Selector */}
        <div className="p-3 bg-slate-50 border-b border-slate-200 relative">
          {selectedCustomer ? (
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <div className="w-8 h-8 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center font-bold text-xs">
                  <User className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <span>{selectedCustomer.name}</span>
                    <span className="text-[9px] bg-amber-200 text-amber-900 px-1 rounded font-bold">MEMBER</span>
                  </div>
                  <div className="text-[11px] text-amber-700 font-mono">
                    แต้มสะสม: {selectedCustomer.rewardPoints} pt | โทร: {selectedCustomer.phone}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1">
                {/* Upgrade 3: Customer History & Favorite Sizes Button */}
                <button
                  type="button"
                  onClick={() => handleOpenCustomerHistory(selectedCustomer)}
                  className="px-2 py-1 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-lg text-[10px] font-bold transition flex items-center gap-1"
                  title="ดูประวัติการซื้อย้อนหลัง และไซส์เสื้อ/กางเกงที่ลูกค้าชอบซื้อ"
                >
                  <History className="w-3 h-3 text-slate-600" />
                  <span>ประวัติ & ไซส์</span>
                </button>
                <button 
                  type="button"
                  onClick={() => {
                    setNewlyRegisteredCustomer(selectedCustomer);
                    setIsDigitalPassOpen(true);
                  }}
                  className="px-2 py-1 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded-lg text-[10px] font-bold transition flex items-center gap-1"
                  title="ดูบัตร Digital Pass เพื่อส่งขึ้นหน้าจอลูกค้า"
                >
                  <Sparkles className="w-3 h-3 text-amber-700" />
                  <span>บัตรดิจิทัล</span>
                </button>
                <button 
                  onClick={() => setSelectedCustomer(null)}
                  className="text-xs text-slate-400 hover:text-rose-600 font-semibold p-1"
                >
                  เปลี่ยน
                </button>
              </div>
            </div>
          ) : (
            <div className="relative">
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <User className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    value={customerSearchQuery}
                    onChange={e => setCustomerSearchQuery(e.target.value)}
                    placeholder="พิมพ์เบอร์โทร หรือ ชื่อสมาชิก..."
                    className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-mono focus:ring-1 focus:ring-amber-500 outline-none"
                  />
                </div>
                <button
                  onClick={() => setIsRegisterMemberOpen(true)}
                  className="px-2.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold flex items-center gap-1 shadow-xs transition flex-shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>+ สมัคร</span>
                </button>
              </div>

              {/* Customer Search Dropdown Results */}
              {customerSearchResults.length > 0 && (
                <div className="absolute left-0 right-0 top-10 mt-1 bg-white border border-amber-300 rounded-2xl shadow-2xl z-30 max-h-48 overflow-y-auto divide-y divide-slate-100">
                  {customerSearchResults.map(c => (
                    <div
                      key={c.id}
                      onClick={() => {
                        setSelectedCustomer(c);
                        if (c.gender) setCustomerGender(c.gender);
                        if (c.ageRange) setCustomerAgeRange(c.ageRange);
                        setCustomerSearchQuery('');
                        setCustomerSearchResults([]);
                      }}
                      className="p-2.5 hover:bg-amber-50 cursor-pointer flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-bold text-slate-800">{c.name}</div>
                        <div className="text-[11px] text-slate-400 font-mono">โทร: {c.phone} {c.contactChannel ? `(${c.contactChannel})` : ''}</div>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded font-mono font-bold">
                          {c.rewardPoints} pt
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Held Bills Tabs */}
        {heldBills.length > 0 && (
          <div className="px-3 py-2 bg-amber-50 border-b border-amber-200 flex items-center gap-1.5 overflow-x-auto text-xs">
            <span className="text-amber-800 font-semibold flex items-center gap-1">
              <PauseCircle className="w-3.5 h-3.5 text-amber-600" /> ค้างบิล:
            </span>
            {heldBills.map(b => (
              <button
                key={b.id}
                onClick={() => handleRecallBill(b.id)}
                className="px-2 py-1 bg-amber-200 hover:bg-amber-300 text-amber-900 rounded-lg font-mono flex items-center gap-1"
              >
                <span>{b.id} ({b.time})</span>
                <PlayCircle className="w-3 h-3 text-amber-700" />
              </button>
            ))}
          </div>
        )}

        {/* Free Gift With Purchase (GWP) Alert Banner */}
        {currentBestGift && (
          <div className="p-2.5 bg-gradient-to-r from-rose-50 via-pink-50 to-rose-50 border-b border-rose-200 flex items-center justify-between gap-2 animate-in slide-in-from-top duration-200">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-rose-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                <Gift className="w-4 h-4 animate-bounce" />
              </div>
              <div className="text-[11px] min-w-0">
                <div className="font-bold text-rose-900 truncate">
                  สิทธิ์ของสมนาคุณ (ครบ ฿{currentBestGift.minSpend.toLocaleString()})
                </div>
                <div className="text-[10px] text-rose-700 truncate font-semibold">
                  รับฟรี: {currentBestGift.giftProductName}
                </div>
              </div>
            </div>

            {isCurrentGiftInCart ? (
              <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 text-[10px] font-bold rounded-lg shrink-0">
                ✓ ใส่ในบิลแล้ว
              </span>
            ) : (
              <button
                type="button"
                onClick={() => handleAddFreeGiftToCart(currentBestGift)}
                className="px-2.5 py-1 bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-700 hover:to-pink-700 text-white text-[11px] font-black rounded-lg shadow-sm transition active:scale-95 shrink-0"
              >
                + รับของแถม (฿0)
              </button>
            )}
          </div>
        )}

        {/* Motivation to reach next gift tier */}
        {!currentBestGift && nextGiftTier && promoResult.netTotal > 0 && (
          <div className="px-3 py-1.5 bg-rose-50/70 border-b border-rose-100 flex items-center gap-1.5 text-[10.5px] text-rose-800">
            <Sparkles className="w-3 h-3 text-rose-500 shrink-0" />
            <span className="truncate">
              ซื้อเพิ่มอีก <b>฿{(nextGiftTier.minSpend - promoResult.netTotal).toLocaleString()}</b> เพื่อรับฟรี <b>[{nextGiftTier.giftProductName}]</b>
            </span>
          </div>
        )}

        {/* Cart Item List with Thumbnail */}
        <div className="flex-1 overflow-y-auto p-3 divide-y divide-slate-100">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-slate-400 py-12">
              <Barcode className="w-12 h-12 stroke-[1.2] text-slate-300 mb-2" />
              <p className="text-sm font-medium">ยังไม่มีรายการสินค้าในบิล</p>
              <p className="text-xs text-slate-400">ยิงบาร์โค้ดหรือแตะเลือกจากรายการด้านซ้าย</p>
            </div>
          ) : (
            cart.map((item) => (
              <div key={item.variantId} className="py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center space-x-2.5 min-w-0 flex-1">
                  {item.imageUrl ? (
                    <img src={item.imageUrl} alt="" className="w-10 h-10 rounded-lg object-cover border border-slate-200 flex-shrink-0" />
                  ) : (
                    <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center flex-shrink-0">
                      <Tag className="w-4 h-4 text-slate-400" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <h4 className="text-xs font-bold text-slate-800 truncate">{item.productName}</h4>
                      {item.isFreeGift && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded font-black bg-rose-100 text-rose-800 border border-rose-300 flex-shrink-0 animate-pulse">
                          🎁 ของแถมฟรี
                        </span>
                      )}
                      {item.isConsignment && (
                        <span className="text-[9px] px-1 py-0.2 rounded font-bold bg-amber-100 text-amber-900 border border-amber-300 flex-shrink-0">
                          ฝากขาย
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono">
                      {item.isFreeGift ? (
                        <span className="font-bold text-rose-600">ของสมนาคุณ (฿0) x {item.qty}</span>
                      ) : (
                        `฿${item.unitPrice.toLocaleString()} x ${item.qty}`
                      )}
                    </div>
                    {/* Upgrade 1: Live Low-Stock & Warehouse Indicator on Cart Item */}
                    {(() => {
                      const vMatch = allVariants.find(v => v.id === item.variantId || (item.sku && v.sku === item.sku));
                      if (!vMatch) return null;
                      const shopQty = vMatch.shopStock ?? vMatch.stockQuantity ?? 0;
                      const whQty = vMatch.warehouseStock ?? 0;
                      const alertLimit = vMatch.minStockAlert || 2;
                      if (shopQty <= 0) {
                        return (
                          <div className="text-[9.5px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded mt-0.5 inline-flex items-center gap-1">
                            <span>❌ สต็อกหน้าร้าน: 0 (ติดลบ)</span>
                            {whQty > 0 && <span className="text-slate-600 font-normal">| ในโกดังมี {whQty}</span>}
                          </div>
                        );
                      }
                      if (shopQty <= alertLimit) {
                        return (
                          <div className="text-[9.5px] font-bold text-amber-800 bg-amber-50 border border-amber-300 px-1.5 py-0.5 rounded mt-0.5 inline-flex items-center gap-1 animate-pulse">
                            <span>⚠️ เหลือ {shopQty} ชิ้นสุดท้ายหน้าร้าน</span>
                            {whQty > 0 && <span className="text-amber-950 font-normal">(ในโกดังมี {whQty})</span>}
                          </div>
                        );
                      }
                      return null;
                    })()}
                  </div>
                </div>

                <div className="flex items-center space-x-1 flex-shrink-0">
                  {!item.isFreeGift && (
                    <>
                      <button
                        type="button"
                        onClick={() => updateQty(item.variantId, -1)}
                        aria-label={`ลดจำนวน ${item.productName}`}
                        className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-90 flex items-center justify-center text-slate-700 font-bold transition shadow-2xs"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-7 text-center font-mono font-bold text-xs sm:text-sm tabular-nums text-slate-900">{item.qty}</span>
                      <button
                        type="button"
                        onClick={() => updateQty(item.variantId, 1)}
                        aria-label={`เพิ่มจำนวน ${item.productName}`}
                        className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-90 flex items-center justify-center text-slate-700 font-bold transition shadow-2xs"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  {item.isFreeGift && (
                    <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 font-bold text-[10px]">
                      1 ชิ้น (ฟรี)
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => removeItem(item.variantId)}
                    aria-label={`ลบรายการ ${item.productName}`}
                    className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl hover:bg-rose-50 active:scale-90 text-slate-400 hover:text-rose-600 flex items-center justify-center ml-1 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className={`w-16 text-right font-mono font-bold text-xs ${item.isFreeGift ? 'text-rose-600 font-black' : 'text-slate-900'}`}>
                  {item.isFreeGift ? '฿0' : `฿${(item.unitPrice * item.qty).toLocaleString()}`}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Sales Channel Selector (ช่องทางการขาย: หน้าร้าน vs ออเดอร์ออนไลน์ TikTok, Shopee, LINE) */}
        <div className="px-3 py-2 bg-slate-50 border-t border-slate-200">
          <div className="flex items-center justify-between gap-1 mb-1.5">
            <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
              <span>ช่องทางการขาย:</span>
            </span>
            <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${SALES_CHANNEL_CONFIG[salesChannel].badgeClass}`}>
              {SALES_CHANNEL_CONFIG[salesChannel].icon} {SALES_CHANNEL_CONFIG[salesChannel].label}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1 text-[11px] font-bold">
            {(['STORE_FRONT', 'TIKTOK', 'LINE', 'SHOPEE', 'LAZADA', 'OTHER_ONLINE'] as const).map(ch => {
              const cfg = SALES_CHANNEL_CONFIG[ch];
              const isSelected = salesChannel === ch;
              return (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setSalesChannel(ch)}
                  className={`px-1.5 py-1 rounded-lg border text-center transition flex items-center justify-center gap-1 text-[10.5px] ${
                    isSelected 
                      ? 'bg-amber-600 text-white border-amber-600 shadow-xs' 
                      : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                  title={cfg.label}
                >
                  <span>{cfg.icon}</span>
                  <span className="truncate">{cfg.label.split(' ')[0]}</span>
                </button>
              );
            })}
          </div>

          {/* Optional Online Order Reference Input if online channel is active */}
          {salesChannel !== 'STORE_FRONT' && (
            <div className="mt-1.5 flex items-center gap-1.5 animate-in fade-in">
              <span className="text-[10px] font-bold text-amber-900 bg-amber-100 px-1.5 py-0.5 rounded flex-shrink-0">
                เลขออเดอร์/พัสดุ:
              </span>
              <input
                type="text"
                value={onlineOrderRef}
                onChange={e => setOnlineOrderRef(e.target.value)}
                placeholder="เช่น #TK-98214, Shopee Order ID..."
                className="w-full text-xs px-2 py-1 bg-white border border-amber-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500 font-mono"
              />
            </div>
          )}
        </div>

        {/* Calculation Summary & Custom Discount Button */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 space-y-1.5 text-xs">
          <div className="flex justify-between text-slate-600">
            <span>ยอดรวม ({cart.reduce((s, i) => s + i.qty, 0)} ชิ้น):</span>
            <span className="font-mono">฿{promoResult.originalSubtotal.toLocaleString()}</span>
          </div>

          {promoResult.discountTotal > 0 && (
            <div className="flex justify-between text-emerald-700 font-bold">
              <span className="flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-emerald-600" /> ส่วนลดโปรโมชั่น:
              </span>
              <span className="font-mono">-฿{promoResult.discountTotal.toLocaleString()}</span>
            </div>
          )}

          {/* Member Tier Privilege Discount line */}
          {memberDiscountAmount > 0 && selectedCustomer && (
            <div className="flex justify-between text-amber-800 font-bold bg-amber-50 px-2 py-1 rounded-lg border border-amber-200">
              <span className="flex items-center gap-1 text-[11px]">
                <Sparkles className="w-3 h-3 text-amber-600" />
                <span>ส่วนลดบัตรสมาชิก ({memberTier === 'BLACK_WISDOM' ? 'BLACK WISDOM 10%' : 'GOLD HERITAGE 5%'}):</span>
              </span>
              <span className="font-mono text-xs">-฿{memberDiscountAmount.toLocaleString()}</span>
            </div>
          )}

          {/* Custom Discount line */}
          <div className="flex justify-between items-center text-slate-600">
            <button
              onClick={() => setIsDiscountModalOpen(true)}
              className="text-amber-700 hover:underline flex items-center gap-1 font-semibold"
            >
              <Percent className="w-3 h-3" />
              <span>{discountValue > 0 ? `ส่วนลดพิเศษ (${discountType === 'PERCENT' ? `${discountValue}%` : `฿${discountValue}`})` : '+ ให้ส่วนลดเพิ่มเติม'}</span>
            </button>
            <span className="font-mono font-bold text-rose-600">
              {customDiscountAmount > 0 ? `-฿${customDiscountAmount.toLocaleString()}` : '-'}
            </span>
          </div>

          {/* VAT breakdown if enabled */}
          {settings?.vatType !== 'NONE' && (
            <div className="flex justify-between text-slate-500 pt-1 border-t border-slate-200 text-[11px]">
              <span>ภาษีมูลค่าเพิ่ม VAT ({settings?.vatRate}% {settings?.vatType === 'INCLUSIVE' ? 'รวมในราคา' : 'คิดเพิ่ม'}):</span>
              <span className="font-mono">฿{vatAmount.toFixed(2)}</span>
            </div>
          )}

          <div className="flex justify-between items-baseline pt-2 border-t border-slate-200">
            <span className="text-sm font-bold text-slate-800">ยอดชำระสุทธิ:</span>
            <span className="text-2xl font-black text-amber-600 font-mono">
              ฿{finalNetTotal.toLocaleString()}
            </span>
          </div>
        </div>

        {/* Bottom Actions */}
        <div className="p-3 bg-white border-t border-slate-200 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={handleHoldBill}
            disabled={cart.length === 0}
            className="py-3 bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold rounded-xl text-xs flex flex-col items-center justify-center disabled:opacity-40 transition relative"
            title="พักบิลปัจจุบันเพื่อรับลูกค้ารายอื่นก่อน (คีย์ลัด F6)"
          >
            <PauseCircle className="w-4 h-4 mb-0.5 text-amber-600" />
            <span>พักบิล (F6)</span>
            {heldBills.length > 0 && (
              <span className="absolute -top-1.5 -right-1 px-1.5 py-0.5 bg-amber-600 text-white text-[9px] rounded-full font-bold shadow-xs">
                {heldBills.length}
              </span>
            )}
          </button>

          <button
            onClick={requestVoidBill}
            disabled={cart.length === 0}
            className="py-3 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold rounded-xl text-xs flex flex-col items-center justify-center disabled:opacity-40 transition"
          >
            <RotateCcw className="w-4 h-4 mb-0.5" />
            <span>ยกเลิกบิล</span>
          </button>

          <button
            type="button"
            onClick={openCheckout}
            disabled={cart.length === 0}
            className="py-3.5 bg-amber-600 hover:bg-amber-700 active:scale-95 text-white font-black rounded-2xl text-sm flex items-center justify-center space-x-1.5 shadow-lg shadow-amber-600/20 disabled:opacity-40 transition"
          >
            <span>ชำระเงิน</span>
          </button>
        </div>
      </div>

      {/* CUSTOM DISCOUNT MODAL */}
      {isDiscountModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm p-6 space-y-4">
            <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
              <Percent className="w-5 h-5 text-amber-600" />
              <span>กำหนดส่วนลดเพิ่มเติม</span>
            </h3>

            <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setDiscountType('PERCENT')}
                className={`flex-1 py-2 rounded-lg transition ${discountType === 'PERCENT' ? 'bg-white shadow text-amber-800' : 'text-slate-600'}`}
              >
                ลดเป็นเปอร์เซ็นต์ (%)
              </button>
              <button
                type="button"
                onClick={() => setDiscountType('AMOUNT')}
                className={`flex-1 py-2 rounded-lg transition ${discountType === 'AMOUNT' ? 'bg-white shadow text-amber-800' : 'text-slate-600'}`}
              >
                ลดเป็นบาท (฿)
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {discountType === 'PERCENT' ? 'จำนวนเปอร์เซ็นต์ (%)' : 'จำนวนเงินบาท (฿)'}
              </label>
              <input
                type="number"
                min={0}
                max={discountType === 'PERCENT' ? 100 : finalNetTotal}
                value={discountValue === 0 ? '' : discountValue}
                onFocus={e => e.target.select()}
                onChange={e => setDiscountValue(parseFloat(e.target.value) || 0)}
                placeholder="0"
                className="w-full text-xl font-mono font-bold p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                autoFocus
              />
            </div>

            {/* Quick Percent Presets */}
            {discountType === 'PERCENT' && (
              <div className="flex gap-2">
                {[5, 10, 15, 20].map(p => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setDiscountValue(p)}
                    className="flex-1 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold rounded-lg text-xs"
                  >
                    {p}%
                  </button>
                ))}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">เหตุผลของส่วนลด</label>
              <input
                type="text"
                value={discountReason}
                onChange={e => setDiscountReason(e.target.value)}
                placeholder="เช่น ส่วนลดลูกค้าคนพิเศษ, ผู้บริหารอนุมัติ..."
                className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl text-xs"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setDiscountValue(0);
                  setDiscountReason('');
                  setIsDiscountModalOpen(false);
                }}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold"
              >
                ยกเลิกส่วนลด
              </button>
              <button
                type="button"
                onClick={() => setIsDiscountModalOpen(false)}
                className="flex-1 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold shadow"
              >
                ตกลง
              </button>
            </div>
          </div>
        </div>
      )}

      {/* THREE-WAY PAYMENT MODAL (100% Cash / 100% Transfer / Split) */}
      {isPaymentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col border border-slate-200">
            <div className="bg-slate-950 text-white p-4 flex items-center justify-between border-b border-slate-800">
              <h3 className="font-bold text-base flex items-center gap-2">
                <Receipt className="w-5 h-5 text-amber-400" />
                <span>ชำระเงิน / ยอดสุทธิ ฿{finalNetTotal.toLocaleString()}</span>
              </h3>
              <button onClick={() => setIsPaymentModalOpen(false)} className="text-slate-400 hover:text-white">✕</button>
            </div>

            <div className="p-5 space-y-4">
              {/* Sales Channel Selector (หน้าร้าน vs ออเดอร์ออนไลน์ TikTok/Shopee/LINE) */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <span>📦 ช่องทางจำหน่าย:</span>
                  </label>
                  {salesChannel !== 'STORE_FRONT' ? (
                    <span className="text-[10px] bg-purple-100 text-purple-800 font-bold px-2 py-0.5 rounded-full border border-purple-200 animate-pulse">
                      ✓ ออเดอร์ออนไลน์ (ตัดสต็อกอย่างเดียว ไม่นับเงินเข้ากะ)
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-500 font-semibold">
                      (คิดเงินเข้ากะหน้าร้านตามปกติ)
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5 text-xs font-bold">
                  {[
                    { id: 'STORE_FRONT' as SalesChannel, label: '🏪 หน้าร้าน', desc: 'เงินสด/โอนเข้ากะ' },
                    { id: 'TIKTOK' as SalesChannel, label: '🎵 TikTok', desc: 'ตัดสต็อก (รอโอน)' },
                    { id: 'SHOPEE' as SalesChannel, label: '🛒 Shopee', desc: 'ตัดสต็อก (รอโอน)' },
                    { id: 'LAZADA' as SalesChannel, label: '🛍️ Lazada', desc: 'ตัดสต็อก (รอโอน)' },
                    { id: 'LINE' as SalesChannel, label: '💬 LINE', desc: 'ตัดสต็อก (รอโอน)' },
                    { id: 'FACEBOOK' as SalesChannel, label: '📘 Facebook', desc: 'ตัดสต็อก (รอโอน)' },
                    { id: 'OTHER_ONLINE' as SalesChannel, label: '🌐 ออนไลน์อื่นๆ', desc: 'ตัดสต็อก (รอโอน)' }
                  ].map(ch => {
                    const isSelected = salesChannel === ch.id;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => {
                          setSalesChannel(ch.id);
                          if (ch.id !== 'STORE_FRONT') {
                            setPaymentMode('PROMPTPAY');
                            setCashTendered('0');
                          }
                        }}
                        className={`p-2 rounded-xl border text-center transition flex flex-col items-center justify-center gap-0.5 active:scale-95 ${
                          isSelected
                            ? ch.id === 'STORE_FRONT'
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                              : 'bg-purple-600 text-white border-purple-600 shadow-sm'
                            : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        <span className="text-xs font-black">{ch.label}</span>
                        <span className="text-[9px] opacity-80 font-normal">{ch.desc}</span>
                      </button>
                    );
                  })}
                </div>

                {salesChannel !== 'STORE_FRONT' && (
                  <div className="pt-1.5 space-y-1.5 animate-in slide-in-from-top-1">
                    <input
                      type="text"
                      value={onlineOrderRef}
                      onChange={e => setOnlineOrderRef(e.target.value)}
                      placeholder="🔍 ใส่เลขออเดอร์ออนไลน์ / เลขพัสดุ (เช่น TT-8891 หรือ TH1234567)"
                      className="w-full px-3 py-1.5 bg-white border border-purple-200 rounded-xl text-xs font-mono placeholder:text-slate-400 focus:ring-2 focus:ring-purple-400 outline-none"
                    />
                    <div className="p-2.5 bg-purple-50/80 border border-purple-200 rounded-xl text-[11px] text-purple-900 leading-relaxed">
                      💡 <b>ระบบกะและการเงิน:</b> ระบบจะตัดสต็อกหน้าร้านทันที แต่ <b>ยอดเงิน ฿{finalNetTotal.toLocaleString()} จะไม่ถูกนับรวมเข้ากะหน้าร้าน</b> ทำให้ตอนปิดกะพนักงานส่งเงินตามเงินสดในลิ้นชักได้ตรงเป๊ะ ไม่ติดลบ/ไม่ขาด โดยยอดนี้จะถูกบันทึกเป็น <b>"ลูกหนี้การค้า (AR) รอแพลตฟอร์มโอนเงินเข้าบัญชี"</b>
                    </div>
                  </div>
                )}
              </div>

              {/* 3 DISTINCT PAYMENT BUTTONS */}
              {salesChannel === 'STORE_FRONT' ? (
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMode('CASH');
                      setCashTendered(finalNetTotal.toString());
                    }}
                    className={`py-3 px-2 rounded-2xl border text-center transition flex flex-col items-center justify-center gap-1 ${
                      paymentMode === 'CASH'
                        ? 'border-amber-500 bg-amber-50 text-amber-900 font-bold ring-2 ring-amber-400'
                        : 'border-slate-200 text-slate-600 bg-slate-50 hover:bg-slate-100'
                    }`}
                  >
                    <Banknote className="w-5 h-5 text-emerald-600" />
                    <span className="text-xs">เงินสดเต็มจำนวน</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMode('PROMPTPAY');
                      setCashTendered('0');
                    }}
                    className={`py-3 px-2 rounded-2xl border text-center transition flex flex-col items-center justify-center gap-1 ${
                      paymentMode === 'PROMPTPAY'
                        ? 'border-sky-500 bg-sky-50 text-sky-900 font-bold ring-2 ring-sky-400'
                        : 'border-slate-200 text-slate-600 bg-slate-50 hover:bg-slate-100'
                    }`}
                  >
                    <QrCode className="w-5 h-5 text-sky-600" />
                    <span className="text-xs">สแกน QR เต็มจำนวน</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMode('SPLIT');
                      setSplitCashAmount(Math.round(finalNetTotal / 2));
                      setSplitPromptPayAmount(finalNetTotal - Math.round(finalNetTotal / 2));
                    }}
                    className={`py-3 px-2 rounded-2xl border text-center transition flex flex-col items-center justify-center gap-1 ${
                      paymentMode === 'SPLIT'
                        ? 'border-purple-500 bg-purple-50 text-purple-900 font-bold ring-2 ring-purple-400'
                        : 'border-slate-200 text-slate-600 bg-slate-50 hover:bg-slate-100'
                    }`}
                  >
                    <SlidersHorizontal className="w-5 h-5 text-purple-600" />
                    <span className="text-xs">แบ่งชำระ (สด + โอน)</span>
                  </button>
                </div>
              ) : (
                <div className="p-3 bg-purple-50 border border-purple-300 rounded-2xl text-center space-y-1">
                  <div className="text-xs font-extrabold text-purple-900 flex items-center justify-center gap-1.5">
                    <span>📦 โหมดจัดส่งพัสดุออนไลน์ ({SALES_CHANNEL_CONFIG[salesChannel]?.label || salesChannel})</span>
                  </div>
                  <div className="text-[11px] text-purple-700">
                    ลูกค้าระบบออนไลน์ชำระเงินผ่านแพลตฟอร์มแล้ว (ยอดสุทธิ ฿{finalNetTotal.toLocaleString()} ไม่นับเข้าเงินส่งกะ)
                  </div>
                </div>
              )}

              {/* CASH MODE */}
              {paymentMode === 'CASH' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      เงินสดที่ได้รับจากลูกค้า (บาท) *เข้าลิ้นชักเงินสด
                    </label>
                    <input
                      type="number"
                      value={cashTendered}
                      onFocus={e => e.target.select()}
                      onChange={e => setCashTendered(e.target.value)}
                      placeholder="0"
                      className="w-full text-2xl font-mono font-bold text-slate-900 px-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none"
                      autoFocus
                    />
                  </div>

                  {/* Quick Cash Buttons */}
                  <div className="flex gap-2">
                    {[100, 500, 1000].map(amt => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setCashTendered(amt.toString())}
                        className="flex-1 py-2 bg-slate-100 hover:bg-slate-200 text-xs font-mono font-bold rounded-lg text-slate-700"
                      >
                        ฿{amt}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setCashTendered(finalNetTotal.toString())}
                      className="flex-1 py-2 bg-amber-100 text-amber-800 hover:bg-amber-200 text-xs font-bold rounded-lg"
                    >
                      พอดี
                    </button>
                  </div>

                  <div className="p-3 bg-amber-50 rounded-xl flex justify-between items-center border border-amber-200">
                    <span className="text-xs font-bold text-amber-900">เงินทอนที่ต้องคืนลูกค้า:</span>
                    <span className="text-2xl font-black font-mono text-amber-700">
                      ฿{Math.max(0, (parseFloat(cashTendered) || 0) - finalNetTotal).toLocaleString()}
                    </span>
                  </div>
                </div>
              )}

              {/* 100% PROMPTPAY TRANSFER MODE */}
              {paymentMode === 'PROMPTPAY' && (
                <div className="p-4 bg-sky-50 border border-sky-200 rounded-2xl text-center space-y-2">
                  <div className="flex items-center justify-center gap-2 text-sky-900 font-bold text-sm">
                    <QrCode className="w-5 h-5 text-sky-600" />
                    <span>ชำระผ่าน PromptPay QR เต็มจำนวน (100%)</span>
                  </div>
                  <p className="text-xs text-slate-600">
                    ลูกค้าสแกน QR Code หน้าจอลูกค้าแล้วยอดเงิน <b>฿{finalNetTotal.toLocaleString()}</b> จะบันทึกเป็นยอดเงินโอนเข้าบัญชี (ไม่คำนวณเข้าลิ้นชักเงินสด)
                  </p>
                </div>
              )}

              {/* SPLIT PAYMENT MODE */}
              {paymentMode === 'SPLIT' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      ส่วนที่ 1: รับเงินสด (บาท) *เข้าลิ้นชัก
                    </label>
                    <input
                      type="number"
                      value={splitCashAmount === 0 ? '' : splitCashAmount}
                      onFocus={e => e.target.select()}
                      onChange={e => {
                        const val = parseFloat(e.target.value) || 0;
                        setSplitCashAmount(val);
                        setSplitPromptPayAmount(Math.max(0, finalNetTotal - val));
                      }}
                      placeholder="0"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      ส่วนที่ 2: สแกน PromptPay QR (บาท) *เข้าบัญชี
                    </label>
                    <input
                      type="number"
                      value={splitPromptPayAmount === 0 ? '' : splitPromptPayAmount}
                      onFocus={e => e.target.select()}
                      onChange={e => {
                        const val = parseFloat(e.target.value) || 0;
                        setSplitPromptPayAmount(val);
                        setSplitCashAmount(Math.max(0, finalNetTotal - val));
                      }}
                      placeholder="0"
                      className="w-full px-3 py-2 bg-amber-50 border border-amber-200 rounded-xl font-mono font-bold text-amber-800 text-sm"
                    />
                  </div>
                </div>
              )}

              {/* Customer Demographics Quick Selector (เพศ, ช่วงอายุ, สัญชาติ & ถิ่นที่อยู่) */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-800 flex items-center gap-1.5">
                    <span>📊 ข้อมูลประชากร & ถิ่นที่อยู่ลูกค้า:</span>
                  </span>
                  {selectedCustomer ? (
                    <span className="text-[10px] text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full font-bold">
                      สมาชิก: {selectedCustomer.name}
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-500 font-semibold">
                      (ค่าเริ่มต้น: ไทย / โคราช)
                    </span>
                  )}
                </div>

                {/* Gender Options */}
                <div className="grid grid-cols-4 gap-1.5 text-xs font-bold">
                  {(['FEMALE', 'MALE', 'LGBTQ', 'UNSPECIFIED'] as const).map(g => {
                    const cfg = GENDER_CONFIG[g];
                    const isSelected = customerGender === g;
                    return (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setCustomerGender(g)}
                        className={`py-1.5 px-1 rounded-xl border text-center transition flex items-center justify-center gap-1 ${
                          isSelected
                            ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                            : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        <span>{cfg.icon}</span>
                        <span>{cfg.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Age Range 5-year Options */}
                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1 font-bold text-slate-700">
                    <span>ช่วงอายุลูกค้า (Age Range):</span>
                    <span className="text-amber-800 font-mono text-[10px]">
                      {customerAgeRange !== 'UNSPECIFIED' ? AGE_RANGE_CONFIG[customerAgeRange].label : '👤 ยังไม่ระบุ'}
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1 text-[10.5px] font-bold">
                    {(['UNDER_18', '18_24', '25_29', '30_34', '35_39', '40_44', '45_49', '50_54', '55_59', '60_PLUS'] as const).map(a => {
                      const cfg = AGE_RANGE_CONFIG[a];
                      const isSelected = customerAgeRange === a;
                      return (
                        <button
                          key={a}
                          type="button"
                          onClick={() => setCustomerAgeRange(a)}
                          className={`py-1.5 px-0.5 rounded-lg border text-center transition ${
                            isSelected
                              ? 'bg-amber-600 text-white border-amber-600 font-black shadow-xs ring-2 ring-amber-400/40'
                              : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {cfg.short}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Nationality & Origin Quick Selector */}
                <div className="pt-2 border-t border-slate-200 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold">
                    <span className="text-slate-700 flex items-center gap-1">
                      <span>📍 สัญชาติ/ถิ่นที่อยู่:</span>
                      <span className="text-amber-800 font-mono">
                        {customerNationality === 'THAI' ? `🇹🇭 ${customerProvince}` : `🌏 ${customerCountry.split(' ')[0]}`}
                      </span>
                    </span>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setCustomerNationality('THAI');
                          setCustomerProvince('นครราชสีมา');
                        }}
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition border ${
                          customerNationality === 'THAI'
                            ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        🇹🇭 ไทย
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCustomerNationality('FOREIGNER');
                          setCustomerCountry('จีน (China 🇨🇳)');
                        }}
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition border ${
                          customerNationality === 'FOREIGNER'
                            ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        🌏 ต่างชาติ
                      </button>
                    </div>
                  </div>

                  {customerNationality === 'THAI' ? (
                    <div className="space-y-1.5">
                      {/* Quick Origin Pills for Thai */}
                      <div className="flex flex-wrap gap-1">
                        {[
                          { label: '★ โคราช', value: 'นครราชสีมา' },
                          { label: 'กทม.', value: 'กรุงเทพมหานคร' },
                          { label: 'ขอนแก่น', value: 'ขอนแก่น' },
                          { label: 'บุรีรัมย์', value: 'บุรีรัมย์' },
                          { label: 'ชัยภูมิ', value: 'ชัยภูมิ' },
                          { label: 'สุรินทร์', value: 'สุรินทร์' }
                        ].map(p => (
                          <button
                            key={p.value}
                            type="button"
                            onClick={() => setCustomerProvince(p.value)}
                            className={`px-2 py-1 rounded-lg text-[10.5px] font-bold transition border ${
                              customerProvince === p.value
                                ? 'bg-amber-100 text-amber-900 border-amber-400 font-black shadow-xs'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                      {/* Searchable input for 77 provinces */}
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-slate-400 whitespace-nowrap">จังหวัด:</span>
                        <SearchableSelect
                          value={customerProvince}
                          onChange={val => setCustomerProvince(val)}
                          options={THAI_PROVINCES}
                          pinnedOption="นครราชสีมา"
                          pinnedLabel="★ นครราชสีมา (คนโคราช / ท้องถิ่น)"
                          placeholder="🔍 พิมพ์ค้นหาจังหวัด..."
                          className="flex-1"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {/* Quick Origin Pills for Foreign Tourists */}
                      <div className="flex flex-wrap gap-1">
                        {[
                          { label: 'จีน 🇨🇳', value: 'จีน (China 🇨🇳)' },
                          { label: 'ยุโรป 🇪🇺', value: 'ยุโรป (Europe 🇪🇺)' },
                          { label: 'ญี่ปุ่น 🇯🇵', value: 'ญี่ปุ่น (Japan 🇯🇵)' },
                          { label: 'เกาหลี 🇰🇷', value: 'เกาหลีใต้ (South Korea 🇰🇷)' },
                          { label: 'สหรัฐฯ 🇺🇸', value: 'สหรัฐอเมริกา/แคนาดา (USA/Canada 🇺🇸🇨🇦)' },
                          { label: 'อาเซียน 🇱🇦', value: 'ลาว (Laos 🇱🇦)' }
                        ].map(c => (
                          <button
                            key={c.value}
                            type="button"
                            onClick={() => setCustomerCountry(c.value)}
                            className={`px-2 py-1 rounded-lg text-[10.5px] font-bold transition border ${
                              customerCountry === c.value
                                ? 'bg-amber-100 text-amber-900 border-amber-400 font-black shadow-xs'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {c.label}
                          </button>
                        ))}
                      </div>
                      {/* Searchable input for foreign countries */}
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-slate-400 whitespace-nowrap">ประเทศ:</span>
                        <SearchableSelect
                          value={customerCountry}
                          onChange={val => setCustomerCountry(val)}
                          options={FOREIGN_COUNTRIES}
                          placeholder="🔍 พิมพ์ค้นหาประเทศ..."
                          className="flex-1"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={handleCompleteOrder}
                disabled={isSubmittingOrder}
                className={`w-full py-3.5 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800 text-white font-bold rounded-2xl shadow-lg transition flex items-center justify-center gap-2 ${
                  isSubmittingOrder ? 'opacity-60 cursor-not-allowed' : ''
                }`}
              >
                {isSubmittingOrder ? (
                  <>
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span className="text-base">กำลังบันทึกการขายและตัดสต็อก...</span>
                  </>
                ) : (
                  <>
                    <Printer className="w-5 h-5" />
                    <span className="text-base">บันทึกการขายและพิมพ์สลิปใบเสร็จ</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* REGISTER MEMBER MODAL */}
      {isRegisterMemberOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md p-6 space-y-4">
            <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-amber-600" />
              <span>สมัครสมาชิกใหม่ (KORAT CAT BOUTIQUE)</span>
            </h3>

            <form onSubmit={handleRegisterMember} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">ชื่อ-นามสกุล *</label>
                <input
                  type="text"
                  required
                  value={regName}
                  onChange={e => setRegName(e.target.value)}
                  placeholder="เช่น คุณวิภาวี นครราช"
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                  autoFocus
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">เบอร์โทรศัพท์ (ใช้เป็นรหัสค้นหาหลัก) *</label>
                <input
                  type="tel"
                  required
                  value={regPhone}
                  onChange={e => setRegPhone(e.target.value)}
                  placeholder="เช่น 0812345678"
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono text-sm"
                />
              </div>

              {/* Gender & Age Range */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">เพศ (Gender)</label>
                  <select
                    value={regGender}
                    onChange={e => setRegGender(e.target.value as GenderType)}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-800 text-xs"
                  >
                    <option value="UNSPECIFIED">👤 ไม่ระบุ</option>
                    <option value="FEMALE">👩 หญิง</option>
                    <option value="MALE">👨 ชาย</option>
                    <option value="LGBTQ">🌈 LGBTQ+</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">ช่วงอายุ</label>
                  <select
                    value={regAgeRange}
                    onChange={e => setRegAgeRange(e.target.value as AgeRangeType)}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-800 text-xs"
                  >
                    <option value="UNSPECIFIED">ไม่ระบุ</option>
                    <option value="UNDER_18">ต่ำกว่า 18 ปี</option>
                    <option value="18_24">18 - 24 ปี</option>
                    <option value="25_29">25 - 29 ปี</option>
                    <option value="30_34">30 - 34 ปี</option>
                    <option value="35_39">35 - 39 ปี</option>
                    <option value="40_44">40 - 44 ปี</option>
                    <option value="45_49">45 - 49 ปี</option>
                    <option value="50_54">50 - 54 ปี</option>
                    <option value="55_59">55 - 59 ปี</option>
                    <option value="60_PLUS">60 ปีขึ้นไป</option>
                  </select>
                </div>
              </div>

              {/* สัญชาติและถิ่นที่อยู่ (Demographics & Origin) */}
              <div className="p-3 bg-amber-50/50 rounded-2xl border border-amber-200/60 space-y-2">
                <label className="block font-bold text-slate-800 text-xs">
                  สัญชาติและถิ่นที่อยู่ (Origin)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRegNationalityType('THAI')}
                    className={`py-1.5 px-2 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition border ${
                      regNationalityType === 'THAI'
                        ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span>🇹🇭</span>
                    <span>ชาวไทย (Thai)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRegNationalityType('FOREIGNER')}
                    className={`py-1.5 px-2 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition border ${
                      regNationalityType === 'FOREIGNER'
                        ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span>🌏</span>
                    <span>ต่างชาติ (Foreigner)</span>
                  </button>
                </div>

                {regNationalityType === 'THAI' ? (
                  <div>
                    <label className="block font-semibold text-slate-700 text-xs mb-1">
                      จังหวัดที่พำนัก/ภูมิลำเนา (ค่าเริ่มต้น: นครราชสีมา)
                    </label>
                    <SearchableSelect
                      value={regProvince}
                      onChange={val => setRegProvince(val)}
                      options={THAI_PROVINCES}
                      pinnedOption="นครราชสีมา"
                      pinnedLabel="★ นครราชสีมา (คนโคราช / ท้องถิ่น)"
                      placeholder="🔍 พิมพ์ค้นหาจังหวัด เช่น เชียงใหม่, ขอนแก่น..."
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block font-semibold text-slate-700 text-xs mb-1">
                      ประเทศ / ภูมิภาค (Country / Region)
                    </label>
                    <SearchableSelect
                      value={regCountry}
                      onChange={val => setRegCountry(val)}
                      options={FOREIGN_COUNTRIES}
                      placeholder="🔍 พิมพ์ค้นหาประเทศ เช่น จีน, ญี่ปุ่น, สหรัฐ..."
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  ช่องทางติดต่อเพิ่มเติม (LINE ID / Facebook / IG / Email)
                </label>
                <input
                  type="text"
                  value={regContactChannel}
                  onChange={e => setRegContactChannel(e.target.value)}
                  placeholder="เช่น LINE: @vip_cat, FB: Wipavee..."
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">ที่อยู่ (ถ้ามี / สำหรับจัดส่งของขวัญ)</label>
                <textarea
                  rows={2}
                  value={regAddress}
                  onChange={e => setRegAddress(e.target.value)}
                  placeholder="บ้านเลขที่ ตำบล อำเภอ จังหวัด..."
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsRegisterMemberOpen(false)}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-semibold"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold shadow"
                >
                  ยืนยันการสมัคร
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* THERMAL RECEIPT MODAL */}
      {settings && (
        <ReceiptModal
          isOpen={isReceiptModalOpen}
          order={completedOrder}
          settings={settings}
          onClose={() => setIsReceiptModalOpen(false)}
          onOpenTaxInvoice={() => {
            setIsReceiptModalOpen(false);
            setIsStandaloneTaxInvoice(false);
            setIsTaxInvoiceModalOpen(true);
          }}
        />
      )}

      {/* FULL TAX INVOICE MODAL (Supports attached order & standalone mode) */}
      {settings && (
        <TaxInvoiceModal
          isOpen={isTaxInvoiceModalOpen}
          order={completedOrder}
          isStandalone={isStandaloneTaxInvoice}
          settings={settings}
          currentUser={currentUser}
          onClose={() => {
            setIsTaxInvoiceModalOpen(false);
            setIsStandaloneTaxInvoice(false);
          }}
          onSaved={() => {
            loadQuickData();
          }}
        />
      )}

      {/* SLIP AUDIT & RETROACTIVE TAX INVOICE MODAL */}
      {settings && (
        <SlipAuditModal
          isOpen={isRecentOrdersModalOpen}
          settings={settings}
          currentUser={currentUser}
          onClose={() => setIsRecentOrdersModalOpen(false)}
          onOpenReceipt={(ord) => {
            setCompletedOrder(ord);
            setIsReceiptModalOpen(true);
          }}
          onOpenTaxInvoice={(ord) => {
            setCompletedOrder(ord);
            setIsStandaloneTaxInvoice(false);
            setIsTaxInvoiceModalOpen(true);
          }}
          onOpenStandaloneTaxInvoice={() => {
            setCompletedOrder(null);
            setIsStandaloneTaxInvoice(true);
            setIsTaxInvoiceModalOpen(true);
          }}
        />
      )}

      {/* HELD BILLS MODAL (บิลที่พักไว้) */}
      {isHeldBillsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="p-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <PauseCircle className="w-5 h-5 text-amber-400" />
                <h3 className="font-bold text-sm">รายการบิลที่พักไว้ (Held Bills)</h3>
                <span className="text-xs bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded-full font-mono font-bold">
                  {heldBills.length} บิล
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsHeldBillsModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <div className="p-4 overflow-y-auto divide-y divide-slate-100 flex-1">
              {heldBills.length === 0 ? (
                <div className="text-center py-12 text-slate-400 text-xs space-y-2">
                  <div className="w-12 h-12 bg-slate-100 text-slate-400 rounded-2xl flex items-center justify-center mx-auto">
                    <PauseCircle className="w-6 h-6 text-slate-400" />
                  </div>
                  <p className="font-semibold text-slate-600">ไม่มีบิลที่พักไว้ในขณะนี้</p>
                  <p className="text-[11px] text-slate-400">
                    ขณะคิดเงินหน้าร้าน สามารถกดปุ่ม "พักบิล" หรือกดคีย์ลัด <b>F6</b> เพื่อพักบิลให้ลูกค้ารายอื่นก่อนได้
                  </p>
                </div>
              ) : (
                heldBills.map(b => {
                  const billSubtotal = b.cart.reduce((s, i) => s + i.unitPrice * i.qty, 0);
                  const itemCount = b.cart.reduce((s, i) => s + i.qty, 0);
                  return (
                    <div key={b.id} className="py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 px-2 rounded-xl transition">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-amber-900 bg-amber-100 px-2 py-0.5 rounded-md text-xs">
                            {b.id}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            เวลาพัก: {b.time} น. ({itemCount} ชิ้น)
                          </span>
                          {b.customer && (
                            <span className="text-[11px] bg-slate-100 text-slate-800 px-1.5 py-0.5 rounded font-medium flex items-center gap-1">
                              <User className="w-3 h-3 text-slate-500" /> {b.customer.name}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1 max-w-md truncate">
                          {b.cart.map(i => `${i.productName} (x${i.qty})`).join(', ')}
                        </div>
                        <div className="text-xs font-mono font-extrabold text-amber-800 mt-0.5">
                          ฿{billSubtotal.toLocaleString()}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDeleteHeldBill(b.id)}
                          className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition"
                          title="ลบบิลนี้ทิ้ง"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRecallBill(b.id)}
                          className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow transition"
                        >
                          <PlayCircle className="w-4 h-4" />
                          <span>เรียกคืนบิล (คิดเงินต่อ)</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="p-3 bg-slate-50 border-t border-slate-200 text-right no-print">
              <button
                type="button"
                onClick={() => setIsHeldBillsModalOpen(false)}
                className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded-xl text-xs transition"
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Digital Wisdom Pass Modal */}
      {isDigitalPassOpen && newlyRegisteredCustomer && (
        <DigitalPassModal
          isOpen={isDigitalPassOpen}
          customer={newlyRegisteredCustomer}
          settings={settings}
          onClose={() => {
            setIsDigitalPassOpen(false);
          }}
        />
      )}

      {/* Owner PIN Modal for Void Bill */}
      <PinModal
        isOpen={isPinModalOpen}
        title="ต้องใช้สิทธิ์เจ้าของร้าน (Owner PIN)"
        subtitle="พนักงานไม่สามารถยกเลิกบิลได้ กรุณาให้เจ้าของร้านใส่ PIN ยืนยัน"
        onSuccess={handlePinOverride}
        onClose={() => { setIsPinModalOpen(false); setPinAction(null); }}
      />

      {/* Custom Made Order & 50% Deposit Modal */}
      <CustomOrderModal
        isOpen={isCustomOrderModalOpen}
        onClose={() => {
          setIsCustomOrderModalOpen(false);
          loadQuickData();
        }}
        staffName={currentUser?.name || 'พนักงาน'}
        currentUser={currentUser}
        activeShift={activeShift}
        onOpenShiftRequired={onOpenShiftRequired}
        onShiftUpdated={() => {
          loadQuickData();
          if (onShiftUpdated) onShiftUpdated();
        }}
      />

      {/* Custom Tailoring & Production Queue / Pickup Modal */}
      <CustomOrderQueueModal
        isOpen={isCustomOrderQueueOpen}
        onClose={() => {
          setIsCustomOrderQueueOpen(false);
          setSelectedCustomOrderForPickup(null);
          loadQuickData();
        }}
        currentUser={currentUser}
        activeShift={activeShift}
        settings={settings}
        onOpenShiftRequired={onOpenShiftRequired}
        onShiftUpdated={() => {
          loadQuickData();
          if (onShiftUpdated) onShiftUpdated();
        }}
        onOpenNewCustomOrder={() => {
          setIsCustomOrderQueueOpen(false);
          setIsCustomOrderModalOpen(true);
        }}
        initialSelectedOrder={selectedCustomOrderForPickup}
      />

      {/* Custom Price / Non-Catalog Item Modal */}
      {isCustomItemModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl p-6 w-full max-w-md shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-teal-100 text-teal-800 rounded-xl">
                  <Plus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 text-base">ขายสินค้าใส่ราคาเอง (Manual Price)</h3>
                  <p className="text-xs text-slate-500">สำหรับสินค้าไม่มีในระบบ, ค่าจัดส่ง หรือบริการสั่งพิเศษ</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCustomItemModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1.5"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddCustomItem} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  ชื่อสินค้า / รายการ *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={customItemName}
                  onChange={e => setCustomItemName(e.target.value)}
                  placeholder="เช่น ค่าจัดส่งด่วน, งานซ่อม, เสื้อสั่งทำพิเศษ"
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    ราคาต่อหน่วย (บาท) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={customItemPrice}
                    onFocus={e => e.target.select()}
                    onChange={e => setCustomItemPrice(e.target.value)}
                    placeholder="0.00"
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono font-bold text-teal-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    จำนวน (ชิ้น/ครั้ง) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={customItemQty === 0 ? '' : customItemQty}
                    onFocus={e => e.target.select()}
                    onChange={e => setCustomItemQty(parseInt(e.target.value, 10) || 0)}
                    placeholder="1"
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono text-center font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  หมวดหมู่
                </label>
                <select
                  value={customItemCategory}
                  onChange={e => setCustomItemCategory(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs"
                >
                  <option value="บริการ/สั่งพิเศษ">บริการ / สั่งพิเศษ</option>
                  <option value="ค่าจัดส่งพัสดุ">ค่าจัดส่งพัสดุ</option>
                  <option value="ของที่ระลึกพิเศษ">ของที่ระลึกพิเศษ</option>
                  <option value="สินค้าทั่วไป">สินค้าทั่วไป</option>
                </select>
              </div>

              <div className="p-3 bg-teal-50 border border-teal-200 rounded-xl text-xs text-teal-900 font-semibold flex justify-between">
                <span>ยอดรวมรายการนี้:</span>
                <span className="font-bold font-mono text-sm">
                  ฿{(((parseFloat(customItemPrice) || 0) * customItemQty)).toLocaleString()}
                </span>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCustomItemModalOpen(false)}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-xs"
                >
                  ยกเลิก (Esc)
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-bold text-xs shadow-md transition"
                >
                  + เพิ่มลงบิล (Enter)
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PRODUCT EXCHANGE & RETURN MODAL */}
      <ProductExchangeModal
        isOpen={isExchangeModalOpen}
        onClose={() => {
          setIsExchangeModalOpen(false);
          setExchangeInitialOrder(null);
        }}
        currentUser={currentUser}
        activeShift={activeShift}
        settings={settings}
        initialOrder={exchangeInitialOrder}
        onExchangeSuccess={() => {
          loadQuickData();
          if (onShiftUpdated) onShiftUpdated();
        }}
      />

      {/* A4 PRICE QUOTATION MODAL */}
      <QuotationModal
        isOpen={isQuotationModalOpen}
        onClose={() => setIsQuotationModalOpen(false)}
        currentUser={currentUser}
        settings={settings}
        initialCart={cart}
        onLoadToCart={(items) => {
          setCart(items);
          SoundEffects.playSuccess();
        }}
      />

      {/* PART-TIME STAFF ATTENDANCE & PAYROLL MODAL */}
      <PartTimeAttendanceModal
        isOpen={isPartTimeModalOpen}
        onClose={() => setIsPartTimeModalOpen(false)}
        currentUser={currentUser}
        activeShift={activeShift}
        onAttendanceChanged={loadQuickData}
      />

      {/* BACKDATED SALE MODAL */}
      <BackdatedSaleModal
        isOpen={isBackdatedSaleOpen}
        onClose={() => setIsBackdatedSaleOpen(false)}
        currentUser={currentUser}
        onSaleSaved={() => {
          loadQuickData();
        }}
      />

      {/* Upgrade 3: Customer History & Favorite Sizes Modal */}
      {isCustomerHistoryOpen && selectedCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
            {/* Header */}
            <div className="p-4 sm:p-5 bg-gradient-to-r from-slate-900 via-slate-800 to-amber-950 text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-amber-500/20 border border-amber-500/50 flex items-center justify-center text-amber-300">
                  <User className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-extrabold text-base text-amber-300">
                      {selectedCustomer.name}
                    </h3>
                    <span className="text-[10px] bg-amber-400 text-slate-950 px-2 py-0.5 rounded-full font-black uppercase tracking-wide">
                      {selectedCustomer.tier || 'MEMBER'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 mt-0.5 font-mono">
                    โทร: {selectedCustomer.phone} | เพศ: {GENDER_CONFIG[selectedCustomer.gender || 'FEMALE'].label}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCustomerHistoryOpen(false)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white text-sm"
              >
                ✕
              </button>
            </div>

            {/* VIP Insights & Favorite Sizes Card */}
            <div className="p-4 bg-amber-50/70 border-b border-amber-200/80">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3 text-center">
                <div className="bg-white p-2.5 rounded-xl border border-amber-200 shadow-xs">
                  <div className="text-[10px] text-slate-500 font-bold">ยอดซื้อสะสมรวม</div>
                  <div className="text-sm font-black font-mono text-amber-700 mt-0.5">
                    ฿{(customerFavSummary?.totalSpent || 0).toLocaleString()}
                  </div>
                </div>
                <div className="bg-white p-2.5 rounded-xl border border-amber-200 shadow-xs">
                  <div className="text-[10px] text-slate-500 font-bold">จำนวนครั้งที่ซื้อ</div>
                  <div className="text-sm font-black font-mono text-slate-800 mt-0.5">
                    {customerFavSummary?.totalOrders || 0} บิล
                  </div>
                </div>
                <div className="bg-white p-2.5 rounded-xl border border-amber-200 shadow-xs">
                  <div className="text-[10px] text-slate-500 font-bold">แต้มสะสมปัจจุบัน</div>
                  <div className="text-sm font-black font-mono text-emerald-600 mt-0.5">
                    {selectedCustomer.rewardPoints || 0} pt
                  </div>
                </div>
                <div className="bg-white p-2.5 rounded-xl border border-amber-200 shadow-xs">
                  <div className="text-[10px] text-slate-500 font-bold">ส่วนลดตามระดับ</div>
                  <div className="text-sm font-black font-mono text-purple-700 mt-0.5">
                    {selectedCustomer.tier === 'BLACK_WISDOM' ? 'ลด 10%' : selectedCustomer.tier === 'GOLD' ? 'ลด 5%' : 'สะสมแต้ม'}
                  </div>
                </div>
              </div>

              {/* Proactive Selling Insight (ไซส์ประจำตัว) */}
              <div className="bg-white p-3 rounded-2xl border border-amber-300 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                <div className="text-xs">
                  <div className="font-extrabold text-amber-900 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-amber-600" />
                    <span>ข้อมูลไซส์ประจำตัวสำหรับพนักงานขายแนะนำสินค้า:</span>
                  </div>
                  <div className="text-slate-700 mt-1 flex flex-wrap gap-1.5 text-[11px]">
                    <span className="font-bold text-slate-500">ไซส์ที่เคยซื้อ:</span>
                    {customerFavSummary?.favSizes && customerFavSummary.favSizes.length > 0 ? (
                      customerFavSummary.favSizes.map((s, idx) => (
                        <span key={idx} className="bg-amber-100 text-amber-950 font-bold px-2 py-0.5 rounded-md border border-amber-300">
                          👕 {s}
                        </span>
                      ))
                    ) : (
                      <span className="text-slate-400 italic">ยังไม่มีข้อมูลไซส์ (เพิ่งเปิดบิล)</span>
                    )}
                  </div>
                </div>
                {customerFavSummary?.favCategories && customerFavSummary.favCategories.length > 0 && (
                  <div className="text-[11px] text-slate-500 bg-slate-50 px-2.5 py-1 rounded-xl border border-slate-200 shrink-0">
                    หมวดโปรด: <b>{customerFavSummary.favCategories.join(', ')}</b>
                  </div>
                )}
              </div>
            </div>

            {/* Orders History List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              <h4 className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-500" />
                <span>ประวัติการสั่งซื้อย้อนหลัง ({customerOrdersHistory.length} รายการล่าสุด)</span>
              </h4>

              {customerOrdersHistory.length === 0 ? (
                <div className="py-8 text-center text-slate-400 text-xs">
                  ลูกค้ารายนี้ยังไม่มีประวัติการซื้อในระบบ
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                  {customerOrdersHistory.map((order) => (
                    <div key={order.id} className="p-3 bg-white hover:bg-slate-50/80 transition text-xs">
                      <div className="flex items-center justify-between font-mono mb-1.5">
                        <span className="font-bold text-slate-800">
                          {order.localOrderId || order.id}
                        </span>
                        <span className="text-[11px] text-slate-400 font-sans">
                          {new Date(order.timestamp).toLocaleDateString('th-TH', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric'
                          })} {new Date(order.timestamp).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })} น.
                        </span>
                      </div>

                      <div className="space-y-1 mb-2">
                        {order.items.map((it, idx) => {
                          const sizeAttr = it.attributes?.['ไซส์'] || it.attributes?.['Size'] || it.attributes?.['ขนาด'];
                          const colorAttr = it.attributes?.['สี'] || it.attributes?.['Color'];
                          return (
                            <div key={idx} className="flex justify-between items-center text-slate-600 text-[11.5px]">
                              <span className="truncate pr-2">
                                • {it.productName} x {it.qty}
                                {(sizeAttr || colorAttr) && (
                                  <span className="ml-1 text-[10px] text-amber-800 bg-amber-50 px-1.5 py-0.2 rounded border border-amber-200">
                                    {sizeAttr && `ไซส์ ${sizeAttr}`} {colorAttr && `สี ${colorAttr}`}
                                  </span>
                                )}
                              </span>
                              <span className="font-mono text-slate-700 shrink-0">฿{it.lineTotal.toLocaleString()}</span>
                            </div>
                          );
                        })}
                      </div>

                      <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 text-[11px]">
                        <span className="text-slate-400">
                          ช่องทาง: {order.payments.map(p => p.method === 'CASH' ? 'เงินสด' : 'PromptPay').join(', ')}
                        </span>
                        <span className="font-bold text-amber-700 font-mono text-xs">
                          ยอดรวม: ฿{order.netTotal.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="p-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setIsCustomerHistoryOpen(false)}
                className="px-5 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold transition"
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
