// src/components/ProductExchangeModal.tsx
import React, { useState, useEffect, useMemo } from 'react';
import {
  RefreshCw,
  Search,
  CheckCircle2,
  ArrowRight,
  Printer,
  Tag,
  Receipt,
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  History,
  CloudDownload,
  AlertTriangle,
  ScanBarcode,
  RotateCcw
} from 'lucide-react';
import { db } from '../db';
import type {
  Order,
  ProductVariant,
  ProductExchangeRecord,
  UserAccount,
  Shift,
  StoreSettings
} from '../types';
import { CloudSync } from '../services/cloudSync';
import { SoundEffects } from '../services/soundEffects';
import { ThermalPrinterService } from '../services/thermalPrinter';
import { BarcodeScannerHelper } from '../services/barcodeScannerHelper';

interface ProductExchangeModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserAccount | null;
  activeShift: Shift | null;
  settings: StoreSettings | null;
  initialOrder?: Order | null;
  onExchangeSuccess?: () => void;
}

interface NewExchangeCartItem {
  key: string;
  variantId: string;
  productName: string;
  sku: string;
  barcode: string;
  unitPrice: number;
  costPrice: number;
  qty: number;
  maxStock: number;
  isCustomItem?: boolean;
}

function getDaysAgo(iso: string): number {
  const diffMs = Date.now() - new Date(iso).getTime();
  return Math.max(0, Math.floor(diffMs / 86400000));
}

export const ProductExchangeModal: React.FC<ProductExchangeModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  activeShift,
  settings,
  initialOrder = null,
  onExchangeSuccess
}) => {
  const [modalTab, setModalTab] = useState<'EXCHANGE' | 'HISTORY'>('EXCHANGE');

  // Step 1: Order Search State
  const [searchQuery, setSearchQuery] = useState('');
  const [dateScope, setDateScope] = useState<'7DAYS' | 'ALL'>('7DAYS');
  const [allCompletedOrders, setAllCompletedOrders] = useState<Order[]>([]);
  const [allExchanges, setAllExchanges] = useState<ProductExchangeRecord[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [isPullingCloud, setIsPullingCloud] = useState(false);
  const [cloudNotice, setCloudNotice] = useState<string | null>(null);

  // Step 2: Multi-Item Return Selection (key = index in selectedOrder.items -> qty to return)
  const [returnQtyMap, setReturnQtyMap] = useState<Record<number, number>>({});
  const [returnReason, setReturnReason] = useState<string>('ใส่ไม่ได้ / ผิดไซส์ (เปลี่ยนไซส์)');
  const [customReason, setCustomReason] = useState<string>('');

  // Step 3: Multi-Item New / Replacement Cart
  const [allVariants, setAllVariants] = useState<ProductVariant[]>([]);
  const [newSearchQuery, setNewSearchQuery] = useState('');
  const [newCart, setNewCart] = useState<NewExchangeCartItem[]>([]);
  const [showCustomItemForm, setShowCustomItemForm] = useState(false);
  const [customItemName, setCustomItemName] = useState('');
  const [customItemPrice, setCustomItemPrice] = useState('');
  const [customItemQty, setCustomItemQty] = useState(1);

  // Step 4: Payment / Refund & Slip State
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'PROMPTPAY'>('PROMPTPAY');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [completedRecord, setCompletedRecord] = useState<ProductExchangeRecord | null>(null);
  const [historySearch, setHistorySearch] = useState('');

  const loadLocalData = async () => {
    const [orders, variants, exchanges] = await Promise.all([
      db.orders.toArray(),
      db.variants.filter(v => v.isActive !== false).toArray(),
      db.exchanges.toArray()
    ]);

    const completedSorted = orders
      .filter(o => o.status === 'COMPLETED')
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    const exchangesSorted = [...exchanges].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );

    setAllCompletedOrders(completedSorted);
    setAllVariants(variants);
    setAllExchanges(exchangesSorted);
  };

  useEffect(() => {
    if (!isOpen) return;

    setModalTab('EXCHANGE');
    setSelectedOrder(initialOrder || null);
    setReturnQtyMap({});
    setNewCart([]);
    setCompletedRecord(null);
    setSearchQuery('');
    setNewSearchQuery('');
    setDateScope('7DAYS');
    setCloudNotice(null);
    setShowCustomItemForm(false);
    setCustomItemName('');
    setCustomItemPrice('');
    setCustomItemQty(1);
    setReturnReason('ใส่ไม่ได้ / ผิดไซส์ (เปลี่ยนไซส์)');
    setCustomReason('');
    setPaymentMethod('PROMPTPAY');

    loadLocalData();
  }, [isOpen, initialOrder]);

  // Previous exchanges grouped by originalOrderId / originalOrderLocalId
  const exchangesByOrderKey = useMemo(() => {
    const map = new Map<string, ProductExchangeRecord[]>();
    allExchanges.forEach(ex => {
      if (ex.originalOrderId) {
        map.set(ex.originalOrderId, [...(map.get(ex.originalOrderId) || []), ex]);
      }
      if (ex.originalOrderLocalId && ex.originalOrderLocalId !== ex.originalOrderId) {
        map.set(ex.originalOrderLocalId, [...(map.get(ex.originalOrderLocalId) || []), ex]);
      }
    });
    return map;
  }, [allExchanges]);

  // Already returned qty per item (by variantId or sku or productName) for the selectedOrder
  const alreadyReturnedForSelectedOrder = useMemo(() => {
    const map = new Map<string, number>();
    if (!selectedOrder) return map;
    const related = allExchanges.filter(
      ex =>
        (ex.originalOrderId && ex.originalOrderId === selectedOrder.id) ||
        (ex.originalOrderLocalId && ex.originalOrderLocalId === selectedOrder.localOrderId)
    );
    related.forEach(ex => {
      (ex.returnedItems || []).forEach(ri => {
        const key = ri.variantId || ri.sku || ri.productName;
        map.set(key, (map.get(key) || 0) + (ri.qty || 0));
      });
    });
    return map;
  }, [selectedOrder, allExchanges]);

  // Filtered orders matching query (supports Thai-keyboard conversion from barcode scanner!)
  const { filteredOrders, hiddenOlderMatchesCount } = useMemo(() => {
    const nowMs = Date.now();
    const sevenDaysMs = 7 * 86400000;
    const rawQ = searchQuery.trim();
    const convertedQ = BarcodeScannerHelper.convertThaiToEnglish(rawQ).trim();
    const queries = Array.from(
      new Set([rawQ.toLowerCase(), convertedQ.toLowerCase()].filter(Boolean))
    );

    const matchesQuery = (o: Order) => {
      if (queries.length === 0) return true;
      return queries.some(q => {
        const localId = (o.localOrderId || '').toLowerCase();
        const custName = (o.customerName || '').toLowerCase();
        const custId = (o.customerId || '').toLowerCase();
        const cashier = (o.cashierName || '').toLowerCase();
        const onlineRef = (o.onlineOrderRef || '').toLowerCase();
        const itemsMatch = (o.items || []).some(
          i =>
            (i.productName || '').toLowerCase().includes(q) ||
            (i.sku || '').toLowerCase().includes(q)
        );
        return (
          localId.includes(q) ||
          custName.includes(q) ||
          custId.includes(q) ||
          cashier.includes(q) ||
          onlineRef.includes(q) ||
          itemsMatch
        );
      });
    };

    const allMatched = allCompletedOrders.filter(matchesQuery);
    if (dateScope === 'ALL') {
      return { filteredOrders: allMatched.slice(0, 80), hiddenOlderMatchesCount: 0 };
    }

    // In 7DAYS mode: show bills within 7 days, PLUS exact receipt-number match even if > 7 days
    const inSevenDays: Order[] = [];
    let olderHidden = 0;
    for (const o of allMatched) {
      const ageMs = nowMs - new Date(o.timestamp).getTime();
      const isExactReceiptMatch =
        queries.length > 0 &&
        queries.some(q => (o.localOrderId || '').toLowerCase() === q);
      if (ageMs <= sevenDaysMs || isExactReceiptMatch) {
        inSevenDays.push(o);
      } else {
        olderHidden += 1;
      }
    }
    return {
      filteredOrders: inSevenDays.slice(0, 60),
      hiddenOlderMatchesCount: olderHidden
    };
  }, [allCompletedOrders, searchQuery, dateScope]);

  // Filtered variants for Step 3 new/replacement items (supports Thai-keyboard scanner conversion)
  const filteredNewVariants = useMemo(() => {
    const rawQ = newSearchQuery.trim();
    const convertedQ = BarcodeScannerHelper.convertThaiToEnglish(rawQ).trim();
    const queries = Array.from(
      new Set([rawQ.toLowerCase(), convertedQ.toLowerCase()].filter(Boolean))
    );

    return allVariants
      .filter(v => {
        if (queries.length === 0) {
          return (v.stockQuantity || 0) > 0 || Boolean(settings?.allowNegativeStock);
        }
        return queries.some(
          q =>
            (v.productName || '').toLowerCase().includes(q) ||
            (v.sku || '').toLowerCase().includes(q) ||
            (v.barcode || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 25);
  }, [allVariants, newSearchQuery, settings?.allowNegativeStock]);

  if (!isOpen) return null;

  const handlePullOrdersFromCloud = async () => {
    if (!navigator.onLine) {
      setCloudNotice('เครื่องออฟไลน์อยู่ ไม่สามารถดึงข้อมูลจาก Cloud ได้');
      return;
    }
    setIsPullingCloud(true);
    setCloudNotice(null);
    try {
      const res = await CloudSync.pullTransactionsOnly(true);
      await loadLocalData();
      setCloudNotice(res.success ? '✓ ดึงบิลล่าสุดจาก Cloud เรียบร้อยแล้ว' : res.summary);
    } catch (err: any) {
      setCloudNotice(`เกิดข้อผิดพลาด: ${err.message}`);
    } finally {
      setIsPullingCloud(false);
    }
  };

  // Press Enter in receipt search box (e.g. after scanning receipt barcode)
  const handleReceiptSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const rawQ = searchQuery.trim();
    if (!rawQ) return;
    const convertedQ = BarcodeScannerHelper.convertThaiToEnglish(rawQ).trim().toLowerCase();
    const rawLower = rawQ.toLowerCase();

    const exact = allCompletedOrders.find(o => {
      const lid = (o.localOrderId || '').toLowerCase();
      return lid === rawLower || lid === convertedQ;
    });
    if (exact) {
      setSelectedOrder(exact);
      setReturnQtyMap({});
      SoundEffects.playSuccess();
      return;
    }
    if (filteredOrders.length === 1) {
      setSelectedOrder(filteredOrders[0]);
      setReturnQtyMap({});
      SoundEffects.playSuccess();
    }
  };

  // Helper: remaining returnable qty for a line item on selectedOrder
  const getRemainingReturnableQty = (item: Order['items'][0]) => {
    const key = item.variantId || item.sku || item.productName;
    const prevReturned = alreadyReturnedForSelectedOrder.get(key) || 0;
    return Math.max(0, (item.qty || 1) - prevReturned);
  };

  const setItemReturnQty = (idx: number, nextQty: number, maxQty: number) => {
    const clamped = Math.max(0, Math.min(maxQty, nextQty));
    setReturnQtyMap(prev => {
      const next = { ...prev };
      if (clamped === 0) delete next[idx];
      else next[idx] = clamped;
      return next;
    });
  };

  const handleSelectAllReturnItems = () => {
    if (!selectedOrder) return;
    const next: Record<number, number> = {};
    selectedOrder.items.forEach((item, idx) => {
      const rem = getRemainingReturnableQty(item);
      if (rem > 0) next[idx] = rem;
    });
    setReturnQtyMap(next);
  };

  const handleClearReturnItems = () => {
    setReturnQtyMap({});
  };

  // Add catalog variant to Step 3 replacement cart
  const handleAddVariantToNewCart = (v: ProductVariant) => {
    const avail = v.stockQuantity || 0;
    const existing = newCart.find(i => !i.isCustomItem && i.variantId === v.id);
    const currentQty = existing ? existing.qty : 0;

    if (currentQty + 1 > avail && !settings?.allowNegativeStock) {
      SoundEffects.playWarning();
      alert(`สินค้า "${v.productName}" ในสต็อกมีเพียง ${avail} ชิ้น ไม่สามารถเลือกเกินจำนวนนี้ได้`);
      return;
    }

    SoundEffects.playBeep();
    if (existing) {
      setNewCart(prev =>
        prev.map(i => (i.key === existing.key ? { ...i, qty: i.qty + 1 } : i))
      );
    } else {
      setNewCart(prev => [
        ...prev,
        {
          key: v.id,
          variantId: v.id,
          productName: v.productName,
          sku: v.sku,
          barcode: v.barcode,
          unitPrice: v.salePrice,
          costPrice: v.costPrice || 0,
          qty: 1,
          maxStock: avail
        }
      ]);
    }
  };

  // Press Enter in Step 3 product search (barcode scanner support!)
  const handleNewProductSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const rawQ = newSearchQuery.trim();
    if (!rawQ) return;
    const convertedQ = BarcodeScannerHelper.convertThaiToEnglish(rawQ).trim().toLowerCase();
    const rawLower = rawQ.toLowerCase();

    const exact = allVariants.find(
      v =>
        (v.barcode || '').toLowerCase() === rawLower ||
        (v.barcode || '').toLowerCase() === convertedQ ||
        (v.sku || '').toLowerCase() === rawLower ||
        (v.sku || '').toLowerCase() === convertedQ
    );
    if (exact) {
      handleAddVariantToNewCart(exact);
      setNewSearchQuery('');
      return;
    }
    if (filteredNewVariants.length === 1) {
      handleAddVariantToNewCart(filteredNewVariants[0]);
      setNewSearchQuery('');
    }
  };

  const handleUpdateNewCartQty = (key: string, delta: number) => {
    setNewCart(prev => {
      const target = prev.find(i => i.key === key);
      if (!target) return prev;
      const nextQty = target.qty + delta;
      if (nextQty <= 0) return prev.filter(i => i.key !== key);
      if (
        delta > 0 &&
        !target.isCustomItem &&
        nextQty > target.maxStock &&
        !settings?.allowNegativeStock
      ) {
        SoundEffects.playWarning();
        alert(`สินค้า "${target.productName}" มีสต็อกคงเหลือ ${target.maxStock} ชิ้น`);
        return prev;
      }
      return prev.map(i => (i.key === key ? { ...i, qty: nextQty } : i));
    });
  };

  const handleAddCustomNewItem = () => {
    const name = customItemName.trim();
    const price = parseFloat(customItemPrice);
    if (!name) {
      alert('กรุณากรอกชื่อสินค้า เช่น ผ้าเมตร ผ้าทอ 2 หลา');
      return;
    }
    if (isNaN(price) || price < 0) {
      alert('กรุณากรอกราคาต่อหน่วยให้ถูกต้อง');
      return;
    }
    const qty = Math.max(1, customItemQty || 1);
    const id = `CUSTOM-EX-${Date.now()}`;
    setNewCart(prev => [
      ...prev,
      {
        key: id,
        variantId: id,
        productName: name,
        sku: 'CUSTOM',
        barcode: 'CUSTOM',
        unitPrice: price,
        costPrice: 0,
        qty,
        maxStock: 9999,
        isCustomItem: true
      }
    ]);
    setCustomItemName('');
    setCustomItemPrice('');
    setCustomItemQty(1);
    setShowCustomItemForm(false);
    SoundEffects.playBeep();
  };

  // Computed Return & New Lists + Price Difference
  const selectedReturnList = selectedOrder
    ? selectedOrder.items
        .map((item, idx) => ({ item, idx, qty: returnQtyMap[idx] || 0 }))
        .filter(entry => entry.qty > 0)
    : [];

  const totalReturnQty = selectedReturnList.reduce((s, e) => s + e.qty, 0);
  const totalReturnAmount = selectedReturnList.reduce(
    (s, e) => s + (e.item.unitPrice || 0) * e.qty,
    0
  );

  const totalNewQty = newCart.reduce((s, i) => s + i.qty, 0);
  const totalNewAmount = newCart.reduce((s, i) => s + i.unitPrice * i.qty, 0);

  // > 0: ลูกค้าจ่ายเพิ่ม | < 0: ร้านคืนเงิน | 0: เท่ากัน
  const priceDifference = totalNewAmount - totalReturnAmount;
  const isPureReturn = totalReturnQty > 0 && newCart.length === 0;

  // Confirm Exchange / Return
  const handleConfirmExchange = async () => {
    if (!selectedOrder) {
      alert('กรุณาเลือกบิลเดิมของลูกค้าก่อน');
      return;
    }
    if (selectedReturnList.length === 0) {
      alert('กรุณาเลือกสินค้าที่ลูกค้านำมาคืนอย่างน้อย 1 ชิ้น');
      return;
    }

    // Fresh stock check for all new catalog items
    for (const ni of newCart) {
      if (ni.isCustomItem) continue;
      let freshVar = await db.variants.get(ni.variantId);
      if (!freshVar && ni.sku) {
        freshVar = await db.variants.where({ sku: ni.sku }).first();
      }
      const avail = freshVar?.stockQuantity ?? 0;
      if (avail < ni.qty && !settings?.allowNegativeStock) {
        alert(
          `สินค้าใหม่ "${ni.productName}" มีสต็อกเหลือเพียง ${avail} ชิ้น (ต้องการ ${ni.qty} ชิ้น) กรุณาตรวจสอบสต็อกอีกครั้ง`
        );
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      const staffName = currentUser ? currentUser.name : 'แคชเชียร์หน้าร้าน';

      // 1. เพิ่มสต็อกสินค้าที่ลูกค้านำมาคืน (+qty)
      const returnedRecordItems: ProductExchangeRecord['returnedItems'] = [];
      for (const entry of selectedReturnList) {
        const it = entry.item;
        const qty = entry.qty;
        let retVar = it.variantId ? await db.variants.get(it.variantId) : undefined;
        if (!retVar && it.sku && it.sku !== 'CUSTOM') {
          retVar = await db.variants.where({ sku: it.sku }).first();
        }
        if (retVar) {
          const curShop = retVar.shopStock !== undefined ? retVar.shopStock : retVar.stockQuantity;
          const updatedRet: ProductVariant = {
            ...retVar,
            shopStock: curShop + qty,
            stockQuantity: (retVar.stockQuantity || 0) + qty,
            lastModifiedBy: `รับคืนสินค้า +${qty} (${staffName})`,
            updatedAt: nowIso
          };
          await db.variants.put(updatedRet);
          CloudSync.pushVariant(updatedRet).catch(() => {});
        }
        returnedRecordItems.push({
          variantId: it.variantId,
          productName: it.productName,
          sku: it.sku || '',
          barcode: retVar?.barcode || it.sku || '',
          qty,
          unitPrice: it.unitPrice || 0,
          costPrice: it.costPrice ?? retVar?.costPrice ?? 0
        });
      }

      // 2. ตัดสต็อกสินค้าชิ้นใหม่ที่ลูกค้าเปลี่ยน/ซื้อเพิ่ม (-qty)
      const newRecordItems: ProductExchangeRecord['newItems'] = [];
      for (const ni of newCart) {
        let resolvedCost = ni.costPrice || 0;
        if (!ni.isCustomItem) {
          let newVar = await db.variants.get(ni.variantId);
          if (!newVar && ni.sku) {
            newVar = await db.variants.where({ sku: ni.sku }).first();
          }
          if (newVar) {
            resolvedCost = newVar.costPrice || resolvedCost;
            const curTotal = newVar.stockQuantity || 0;
            const curShop = newVar.shopStock !== undefined ? newVar.shopStock : curTotal;
            const curWh = newVar.warehouseStock || 0;

            const updatedTotal = settings?.allowNegativeStock
              ? curTotal - ni.qty
              : Math.max(0, curTotal - ni.qty);

            let updatedShop = curShop;
            let updatedWh = curWh;
            if (updatedShop >= ni.qty) {
              updatedShop -= ni.qty;
            } else {
              const remainder = ni.qty - Math.max(0, updatedShop);
              updatedShop = settings?.allowNegativeStock && curWh <= 0 ? curShop - ni.qty : 0;
              if (curWh > 0) {
                updatedWh = Math.max(0, curWh - remainder);
              }
            }

            const updatedNew: ProductVariant = {
              ...newVar,
              stockQuantity: updatedTotal,
              shopStock: updatedShop,
              warehouseStock: updatedWh,
              lastModifiedBy: `เปลี่ยนสินค้า -${ni.qty} (${staffName})`,
              updatedAt: nowIso
            };
            await db.variants.put(updatedNew);
            CloudSync.pushVariant(updatedNew).catch(() => {});
          }
        }

        newRecordItems.push({
          variantId: ni.variantId,
          productName: ni.productName,
          sku: ni.sku,
          barcode: ni.barcode,
          qty: ni.qty,
          unitPrice: ni.unitPrice,
          costPrice: resolvedCost,
          isCustomItem: ni.isCustomItem
        });
      }

      // 3. บันทึกประวัติการเปลี่ยน/คืนสินค้า (Exchange Record)
      const currentOpenShift =
        activeShift || (await db.shifts.where({ status: 'OPEN' }).last()) || null;

      const returnSummaryText = returnedRecordItems
        .map(r => `${r.productName} x${r.qty}`)
        .join(', ');
      const newSummaryText =
        newRecordItems.length > 0
          ? newRecordItems.map(n => `${n.productName} x${n.qty}`).join(', ')
          : 'คืนสินค้าอย่างเดียว (ไม่รับชิ้นใหม่)';

      const exRecord: ProductExchangeRecord = {
        id: `ex-${Date.now()}`,
        exchangeNo: `EX-${Date.now().toString().slice(-6)}`,
        timestamp: nowIso,
        shiftId: currentOpenShift?.id,
        originalOrderId: selectedOrder.id,
        originalOrderLocalId: selectedOrder.localOrderId,
        cashierId: currentUser?.id || 'cashier',
        cashierName: staffName,
        customerName: selectedOrder.customerName,
        customerPhone: selectedOrder.customerId,
        reason: returnReason === 'อื่นๆ' ? customReason.trim() || 'อื่นๆ' : returnReason,
        returnedItems: returnedRecordItems,
        newItems: newRecordItems,
        priceDifference,
        paymentMethod: priceDifference !== 0 ? paymentMethod : undefined,
        notes: `อ้างอิงบิล ${selectedOrder.localOrderId}: คืน [${returnSummaryText}] ➔ รับ [${newSummaryText}]`
      };

      await db.exchanges.add(exRecord);
      CloudSync.pushExchange(exRecord).catch(() => {});

      // 4. ปรับยอดเงินกะปัจจุบันให้สอดคล้องกับส่วนต่างจริง (ทั้งกรณีจ่ายเพิ่มและคืนเงิน)
      if (priceDifference !== 0 && currentOpenShift) {
        const freshShift = (await db.shifts.get(currentOpenShift.id)) || currentOpenShift;
        let nextCash = freshShift.totalCashSales || 0;
        let nextPromptPay = freshShift.totalPromptPaySales || 0;

        if (paymentMethod === 'CASH') {
          nextCash = nextCash + priceDifference;
        } else {
          nextPromptPay = nextPromptPay + priceDifference;
        }

        const updatedShift: Shift = {
          ...freshShift,
          totalCashSales: nextCash,
          totalPromptPaySales: nextPromptPay,
          totalTransactions: (freshShift.totalTransactions || 0) + 1
        };
        await db.shifts.put(updatedShift);
        CloudSync.pushShift(updatedShift).catch(() => {});
      }

      SoundEffects.playSuccess();
      setCompletedRecord(exRecord);
      await loadLocalData();
      if (onExchangeSuccess) onExchangeSuccess();
    } catch (err: any) {
      alert('เกิดข้อผิดพลาดในการเปลี่ยนคืนสินค้า: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Direct Thermal Printing for Exchange Slip
  const handlePrintExchangeSlip = () => {
    ThermalPrinterService.printElement('printable-exchange-slip', {
      paperWidth: settings?.printerPaperWidth || '80mm',
      title: `ใบเปลี่ยนคืนสินค้า-${completedRecord?.exchangeNo || 'EX'}`
    });
  };

  const filteredHistory = allExchanges.filter(ex => {
    if (!historySearch.trim()) return true;
    const q = historySearch.trim().toLowerCase();
    return (
      (ex.exchangeNo || '').toLowerCase().includes(q) ||
      (ex.originalOrderLocalId || '').toLowerCase().includes(q) ||
      (ex.customerName || '').toLowerCase().includes(q) ||
      (ex.cashierName || '').toLowerCase().includes(q) ||
      (ex.returnedItems || []).some(i => i.productName.toLowerCase().includes(q)) ||
      (ex.newItems || []).some(i => i.productName.toLowerCase().includes(q))
    );
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-4 animate-in fade-in">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-5xl max-h-[94vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-4 bg-gradient-to-r from-indigo-900 via-slate-900 to-indigo-950 text-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 bg-indigo-500/20 text-indigo-300 rounded-xl border border-indigo-400/30">
              <RefreshCw className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-extrabold text-sm sm:text-base flex flex-wrap items-center gap-1.5">
                <span>ระบบเปลี่ยน / คืนสินค้า & ตรวจสลิป (ภายใน 7 วัน)</span>
                <span className="text-[10px] bg-emerald-400/20 text-emerald-200 border border-emerald-400/30 px-2 py-0.5 rounded-full font-bold">
                  AUTO STOCK & ACCOUNTING SYNC
                </span>
              </h2>
              <p className="text-[11px] text-slate-300">
                คืนบวกสต็อก • เปลี่ยนหลายชิ้น/ซื้อเพิ่มตัดสต็อก • คิดส่วนต่างจ่ายเพิ่มหรือคืนเงินอัตโนมัติ (ไม่ลบบิลวันเดิม)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex bg-slate-800/80 p-1 rounded-xl border border-slate-700 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => {
                  setModalTab('EXCHANGE');
                  setCompletedRecord(null);
                }}
                className={`px-3 py-1 rounded-lg transition ${
                  modalTab === 'EXCHANGE'
                    ? 'bg-indigo-500 text-white shadow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                🔄 ทำรายการเปลี่ยน/คืน
              </button>
              <button
                type="button"
                onClick={() => setModalTab('HISTORY')}
                className={`px-3 py-1 rounded-lg transition flex items-center gap-1 ${
                  modalTab === 'HISTORY'
                    ? 'bg-indigo-500 text-white shadow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>ประวัติ ({allExchanges.length})</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-white p-1.5 rounded-lg text-lg font-bold"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-5">
          {/* SUCCESS / REPRINT SLIP VIEW */}
          {completedRecord ? (
            <div className="space-y-4 max-w-md mx-auto text-center animate-in zoom-in-95">
              <div className="w-14 h-14 bg-emerald-100 text-emerald-600 rounded-3xl flex items-center justify-center mx-auto shadow-inner">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-900">
                  {completedRecord.newItems.length === 0
                    ? 'บันทึกการคืนสินค้าและคืนสต็อกสำเร็จ!'
                    : 'บันทึกการเปลี่ยนสินค้าและปรับสต็อกสำเร็จ!'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  สต็อกสินค้า กะปัจจุบัน และรายงานบัญชีวันนี้ถูกปรับตามส่วนต่างเรียบร้อยแล้ว (บิลเดิมไม่ถูกแก้ไข)
                </p>
              </div>

              {/* Printable Exchange/Return Slip */}
              <div
                id="printable-exchange-slip"
                className="p-5 bg-slate-50 rounded-2xl border border-slate-300 text-left font-mono text-xs space-y-2 shadow-xs"
              >
                <div className="text-center font-bold text-sm">
                  {completedRecord.newItems.length === 0
                    ? '=== ใบคืนสินค้า (RETURN SLIP) ==='
                    : '=== ใบเปลี่ยน/คืนสินค้า (EXCHANGE SLIP) ==='}
                </div>
                <div className="text-center text-[10px] text-slate-500 font-sans">
                  {settings?.storeName || 'KORAT CAT x เรือนโคราชเฉลิมวัฒนา'}
                </div>
                <div className="receipt-line my-2 border-t border-dashed border-slate-400" />
                <div className="flex justify-between">
                  <span>เลขที่เอกสาร:</span>
                  <span className="font-bold">{completedRecord.exchangeNo}</span>
                </div>
                <div className="flex justify-between">
                  <span>อ้างอิงบิลเดิม:</span>
                  <span className="font-bold">{completedRecord.originalOrderLocalId || '-'}</span>
                </div>
                <div className="flex justify-between">
                  <span>วันที่/เวลา:</span>
                  <span>{new Date(completedRecord.timestamp).toLocaleString('th-TH')}</span>
                </div>
                <div className="flex justify-between">
                  <span>พนักงาน:</span>
                  <span>{completedRecord.cashierName}</span>
                </div>
                {completedRecord.customerName && (
                  <div className="flex justify-between">
                    <span>ลูกค้า:</span>
                    <span className="font-sans">{completedRecord.customerName}</span>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <span className="shrink-0">สาเหตุ:</span>
                  <span className="font-sans text-right">{completedRecord.reason}</span>
                </div>
                <div className="receipt-line my-2 border-t border-dashed border-slate-400" />

                {/* Returned Items */}
                <div className="text-[11px] font-bold text-rose-700">
                  (-) สินค้าที่ลูกค้านำมาคืน (+เข้าสต็อก รวม {completedRecord.returnedItems.reduce((s, r) => s + r.qty, 0)} ชิ้น):
                </div>
                {completedRecord.returnedItems.map((ri, i) => (
                  <div key={i} className="flex justify-between gap-2 pl-2 text-slate-700">
                    <span className="truncate">
                      {ri.productName} x{ri.qty}
                    </span>
                    <span className="font-bold shrink-0">
                      ฿{(ri.unitPrice * ri.qty).toLocaleString()}
                    </span>
                  </div>
                ))}
                <div className="flex justify-between pl-2 text-[11px] font-bold text-rose-800 pt-0.5">
                  <span>รวมมูลค่าสินค้าคืน:</span>
                  <span>
                    ฿{completedRecord.returnedItems.reduce((s, r) => s + r.unitPrice * r.qty, 0).toLocaleString()}
                  </span>
                </div>

                {/* New Items */}
                {completedRecord.newItems.length > 0 && (
                  <>
                    <div className="text-[11px] font-bold text-emerald-700 mt-2">
                      (+) สินค้าใหม่ที่รับไป (-ตัดสต็อก รวม {completedRecord.newItems.reduce((s, n) => s + n.qty, 0)} ชิ้น):
                    </div>
                    {completedRecord.newItems.map((ni, i) => (
                      <div key={i} className="flex justify-between gap-2 pl-2 text-slate-700">
                        <span className="truncate">
                          {ni.productName} x{ni.qty}
                        </span>
                        <span className="font-bold shrink-0">
                          ฿{(ni.unitPrice * ni.qty).toLocaleString()}
                        </span>
                      </div>
                    ))}
                    <div className="flex justify-between pl-2 text-[11px] font-bold text-emerald-800 pt-0.5">
                      <span>รวมมูลค่าสินค้าใหม่:</span>
                      <span>
                        ฿{completedRecord.newItems.reduce((s, n) => s + n.unitPrice * n.qty, 0).toLocaleString()}
                      </span>
                    </div>
                  </>
                )}

                <div className="receipt-line my-2 border-t border-dashed border-slate-400" />
                <div className="flex justify-between font-bold text-sm">
                  <span>ส่วนต่างสุทธิ:</span>
                  <span>
                    {completedRecord.priceDifference === 0
                      ? '฿0 (ราคาเท่ากัน)'
                      : completedRecord.priceDifference > 0
                      ? `+฿${completedRecord.priceDifference.toLocaleString()} (จ่ายเพิ่ม)`
                      : `-฿${Math.abs(completedRecord.priceDifference).toLocaleString()} (คืนเงิน)`}
                  </span>
                </div>
                {completedRecord.paymentMethod && completedRecord.priceDifference !== 0 && (
                  <div className="flex justify-between text-[11px] text-slate-600">
                    <span>{completedRecord.priceDifference > 0 ? 'ชำระส่วนต่างด้วย:' : 'คืนเงินผ่าน:'}</span>
                    <span className="font-bold">
                      {completedRecord.paymentMethod === 'CASH' ? 'เงินสด' : 'PromptPay (โอน)'}
                    </span>
                  </div>
                )}
                <div className="receipt-line my-3 border-t border-dashed border-slate-400" />
                <div className="text-center text-[10px] text-slate-400 font-sans">
                  ขอบคุณที่ไว้วางใจ KORAT CAT<br />
                  สินค้ารับเปลี่ยนคืนเฉพาะกรณีไม่ผ่านการซัก/ใช้งานภายใน 7 วัน
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setCompletedRecord(null);
                    if (modalTab === 'EXCHANGE') onClose();
                  }}
                  className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-2xl text-xs transition"
                >
                  {modalTab === 'HISTORY' ? 'กลับหน้าประวัติ' : 'เสร็จสิ้น / ปิดหน้าต่าง'}
                </button>
                <button
                  type="button"
                  onClick={handlePrintExchangeSlip}
                  className="flex-1 py-3 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-2xl text-xs shadow-md flex items-center justify-center gap-1.5 transition"
                >
                  <Printer className="w-4 h-4" />
                  <span>พิมพ์ใบเปลี่ยน/คืนสินค้า (สลิป)</span>
                </button>
              </div>
            </div>
          ) : modalTab === 'HISTORY' ? (
            /* HISTORY TAB */
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-700">
                  ประวัติการเปลี่ยน / คืนสินค้าทั้งหมด ({filteredHistory.length} รายการ)
                </div>
                <div className="relative w-full sm:w-72">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    value={historySearch}
                    onChange={e => setHistorySearch(e.target.value)}
                    placeholder="ค้นหาเลข EX-, เลขบิลเดิม KCAT-, ชื่อสินค้า..."
                    className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-300 rounded-xl text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              {filteredHistory.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                  ยังไม่มีประวัติการเปลี่ยนหรือคืนสินค้า
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredHistory.map(ex => {
                    const retTotal = (ex.returnedItems || []).reduce(
                      (s, r) => s + r.unitPrice * r.qty,
                      0
                    );
                    const newTotal = (ex.newItems || []).reduce(
                      (s, n) => s + n.unitPrice * n.qty,
                      0
                    );
                    return (
                      <div
                        key={ex.id}
                        className="p-3.5 bg-white rounded-2xl border border-slate-200 hover:border-indigo-300 transition space-y-2 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-extrabold text-indigo-900">
                              {ex.exchangeNo}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono text-[10.5px] font-bold">
                              อ้างอิง: {ex.originalOrderLocalId || '-'}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              {new Date(ex.timestamp).toLocaleString('th-TH')}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              • โดย {ex.cashierName}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`font-mono font-extrabold px-2 py-0.5 rounded-lg text-xs ${
                                ex.priceDifference > 0
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : ex.priceDifference < 0
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {ex.priceDifference === 0
                                ? 'ส่วนต่าง ฿0'
                                : ex.priceDifference > 0
                                ? `+฿${ex.priceDifference.toLocaleString()} (${ex.paymentMethod === 'CASH' ? 'สด' : 'โอน'})`
                                : `-฿${Math.abs(ex.priceDifference).toLocaleString()} (คืน${ex.paymentMethod === 'PROMPTPAY' ? 'โอน' : 'สด'})`}
                            </span>
                            <button
                              type="button"
                              onClick={() => setCompletedRecord(ex)}
                              className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg font-bold text-[11px] inline-flex items-center gap-1"
                            >
                              <Printer className="w-3 h-3" />
                              <span>ดู/พิมพ์สลิป</span>
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
                          <div className="p-2 bg-rose-50/60 rounded-xl border border-rose-100">
                            <div className="font-bold text-rose-800 mb-0.5">
                              คืนเข้าสต็อก (฿{retTotal.toLocaleString()}):
                            </div>
                            {(ex.returnedItems || []).map((ri, i) => (
                              <div key={i} className="text-slate-700">
                                • {ri.productName} x{ri.qty} (฿{(ri.unitPrice * ri.qty).toLocaleString()})
                              </div>
                            ))}
                          </div>
                          <div className="p-2 bg-emerald-50/60 rounded-xl border border-emerald-100">
                            <div className="font-bold text-emerald-800 mb-0.5">
                              {ex.newItems.length > 0
                                ? `รับชิ้นใหม่ตัดสต็อก (฿${newTotal.toLocaleString()}):`
                                : 'คืนสินค้าอย่างเดียว (ไม่รับชิ้นใหม่)'}
                            </div>
                            {(ex.newItems || []).map((ni, i) => (
                              <div key={i} className="text-slate-700">
                                • {ni.productName} x{ni.qty} (฿{(ni.unitPrice * ni.qty).toLocaleString()})
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* EXCHANGE / RETURN WORKFLOW */
            <>
              {/* STEP 1: ค้นหาและตรวจสลิปเดิมของลูกค้า */}
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3">
                <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-xs text-slate-800 flex items-center gap-1.5">
                      <Receipt className="w-4 h-4 text-indigo-600" />
                      <span>ขั้นตอนที่ 1: สแกนหรือค้นหาบิลเดิมของลูกค้า (ตรวจสลิป)</span>
                    </span>

                    <div className="inline-flex bg-white p-0.5 rounded-lg border border-slate-200 text-[10.5px] font-bold">
                      <button
                        type="button"
                        onClick={() => setDateScope('7DAYS')}
                        className={`px-2 py-0.5 rounded-md transition ${
                          dateScope === '7DAYS'
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        ภายใน 7 วัน
                      </button>
                      <button
                        type="button"
                        onClick={() => setDateScope('ALL')}
                        className={`px-2 py-0.5 rounded-md transition ${
                          dateScope === 'ALL'
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        บิลทั้งหมด ({allCompletedOrders.length})
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
                    <div className="relative flex-1 sm:w-72">
                      <ScanBarcode className="w-3.5 h-3.5 absolute left-3 top-2.5 text-indigo-500" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={e => setSearchQuery(e.target.value)}
                        onKeyDown={handleReceiptSearchKeyDown}
                        placeholder="สแกนบาร์โค้ดสลิป / พิมพ์ KCAT-... / ชื่อสินค้า..."
                        className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={isPullingCloud}
                      onClick={handlePullOrdersFromCloud}
                      className="px-2.5 py-1.5 bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 transition disabled:opacity-50 shrink-0"
                      title="ดึงบิลล่าสุดจาก Cloud หากบิลถูกขายจากเครื่องอื่น"
                    >
                      <CloudDownload className={`w-3.5 h-3.5 ${isPullingCloud ? 'animate-bounce' : ''}`} />
                      <span>{isPullingCloud ? 'กำลังดึง...' : 'ดึงบิลล่าสุด (Cloud)'}</span>
                    </button>
                  </div>
                </div>

                {cloudNotice && (
                  <div className="text-[11px] font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-xl px-3 py-1.5">
                    {cloudNotice}
                  </div>
                )}

                {selectedOrder ? (
                  (() => {
                    const daysAgo = getDaysAgo(selectedOrder.timestamp);
                    const isOverSevenDays = daysAgo > 7;
                    const prevExchanges =
                      exchangesByOrderKey.get(selectedOrder.id) ||
                      exchangesByOrderKey.get(selectedOrder.localOrderId) ||
                      [];
                    return (
                      <div className="p-3.5 bg-indigo-50/90 border border-indigo-300 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-extrabold text-sm text-indigo-950">
                              {selectedOrder.localOrderId}
                            </span>
                            <span
                              className={`text-[10.5px] px-2 py-0.5 rounded-full font-bold ${
                                isOverSevenDays
                                  ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                  : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                              }`}
                            >
                              {isOverSevenDays
                                ? `⚠️ เกินกำหนด 7 วัน (${daysAgo} วันแล้ว)`
                                : `✓ อยู่ในเงื่อนไข 7 วัน (${daysAgo === 0 ? 'ซื้อวันนี้' : `${daysAgo} วันก่อน`})`}
                            </span>
                            {prevExchanges.length > 0 && (
                              <span className="text-[10.5px] bg-rose-100 text-rose-800 border border-rose-200 px-2 py-0.5 rounded-full font-bold">
                                🔄 เคยเปลี่ยน/คืนแล้ว {prevExchanges.length} ครั้ง
                              </span>
                            )}
                            {selectedOrder.customerName && (
                              <span className="text-[10.5px] bg-indigo-200 text-indigo-900 px-2 py-0.5 rounded font-bold">
                                ลูกค้า: {selectedOrder.customerName}
                              </span>
                            )}
                          </div>
                          <div className="text-[11.5px] text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5">
                            <span>
                              วันที่ซื้อ: <b>{new Date(selectedOrder.timestamp).toLocaleString('th-TH')}</b>
                            </span>
                            <span>พนักงาน: {selectedOrder.cashierName}</span>
                            <span>
                              ยอดบิลเดิม: <b className="font-mono text-indigo-900">฿{selectedOrder.netTotal.toLocaleString()}</b> ({selectedOrder.items.reduce((s, i) => s + i.qty, 0)} ชิ้น)
                            </span>
                            <span>
                              ชำระเดิม:{' '}
                              {(selectedOrder.payments || [])
                                .map(p => (p.method === 'CASH' ? 'เงินสด' : 'PromptPay'))
                                .join(', ') || '-'}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedOrder(null);
                            setReturnQtyMap({});
                            setNewCart([]);
                          }}
                          className="text-xs text-indigo-700 hover:text-indigo-950 font-bold underline shrink-0 self-end sm:self-center"
                        >
                          เปลี่ยนบิล
                        </button>
                      </div>
                    );
                  })()
                ) : (
                  <div className="space-y-2">
                    <div className="max-h-56 overflow-y-auto divide-y divide-slate-200 bg-white rounded-xl border border-slate-200">
                      {filteredOrders.length === 0 ? (
                        <div className="p-5 text-center text-xs text-slate-500 space-y-2">
                          <div>ไม่พบบิลการขายที่ตรงกับคำค้นหา "{searchQuery}"</div>
                          {hiddenOlderMatchesCount > 0 && (
                            <button
                              type="button"
                              onClick={() => setDateScope('ALL')}
                              className="px-3 py-1 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded-lg font-bold text-xs"
                            >
                              พบ {hiddenOlderMatchesCount} บิลที่เก่ากว่า 7 วัน — แตะเพื่อแสดง
                            </button>
                          )}
                          <div className="text-[11px] text-slate-400">
                            หากบิลถูกขายจากเครื่องอื่น ให้กดปุ่ม <b>"ดึงบิลล่าสุด (Cloud)"</b> ด้านขวาบน
                          </div>
                        </div>
                      ) : (
                        filteredOrders.map(ord => {
                          const daysAgo = getDaysAgo(ord.timestamp);
                          const prevEx =
                            exchangesByOrderKey.get(ord.id) ||
                            exchangesByOrderKey.get(ord.localOrderId) ||
                            [];
                          return (
                            <div
                              key={ord.id}
                              onClick={() => {
                                setSelectedOrder(ord);
                                setReturnQtyMap({});
                              }}
                              className="p-2.5 hover:bg-indigo-50/70 cursor-pointer flex items-center justify-between gap-2 transition text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-slate-800 flex flex-wrap items-center gap-1.5">
                                  <span className="font-mono text-indigo-900">
                                    {ord.localOrderId}
                                  </span>
                                  <span className="text-[10.5px] text-slate-500 font-normal">
                                    {new Date(ord.timestamp).toLocaleDateString('th-TH')}{' '}
                                    {new Date(ord.timestamp).toLocaleTimeString('th-TH', {
                                      hour: '2-digit',
                                      minute: '2-digit'
                                    })}
                                  </span>
                                  {daysAgo > 7 && (
                                    <span className="text-[9.5px] bg-amber-100 text-amber-900 px-1.5 py-0.2 rounded font-bold">
                                      เกิน 7 วัน ({daysAgo} วัน)
                                    </span>
                                  )}
                                  {prevEx.length > 0 && (
                                    <span className="text-[9.5px] bg-rose-100 text-rose-800 px-1.5 py-0.2 rounded font-bold">
                                      🔄 เคยเปลี่ยน {prevEx.length}
                                    </span>
                                  )}
                                  {ord.customerName && (
                                    <span className="text-[10px] bg-slate-100 text-slate-700 px-1.5 rounded font-medium">
                                      {ord.customerName}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 truncate max-w-xl">
                                  {ord.items.map(i => `${i.productName} (x${i.qty})`).join(', ')}
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <span className="font-mono font-bold text-amber-800">
                                  ฿{ord.netTotal.toLocaleString()}
                                </span>
                                <div className="text-[10px] text-indigo-600 font-bold">
                                  แตะเพื่อเลือก ➔
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    {hiddenOlderMatchesCount > 0 && filteredOrders.length > 0 && (
                      <div className="text-right">
                        <button
                          type="button"
                          onClick={() => setDateScope('ALL')}
                          className="text-[11px] text-amber-700 hover:text-amber-900 font-bold underline"
                        >
                          + แสดงบิลที่เก่ากว่า 7 วันอีก {hiddenOlderMatchesCount} รายการ
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* STEP 2 & STEP 3: Multi-Item Return & Multi-Item New/Add-On */}
              {selectedOrder && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Left Column: Return Items (+Stock) */}
                  <div className="p-4 bg-rose-50/50 rounded-2xl border border-rose-200 space-y-3 flex flex-col">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold text-xs text-rose-900 flex items-center gap-1.5">
                        <ShoppingBag className="w-4 h-4 text-rose-600" />
                        <span>ขั้นตอนที่ 2: เลือกสินค้าที่นำมาคืน (+บวกสต็อก)</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleSelectAllReturnItems}
                          className="px-2 py-0.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[10.5px] font-bold transition"
                        >
                          คืนทั้งบิล
                        </button>
                        {totalReturnQty > 0 && (
                          <button
                            type="button"
                            onClick={handleClearReturnItems}
                            className="px-2 py-0.5 bg-white hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-[10.5px] font-bold transition"
                          >
                            ล้าง
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2 flex-1">
                      {selectedOrder.items.map((item, idx) => {
                        const remQty = getRemainingReturnableQty(item);
                        const chosenQty = returnQtyMap[idx] || 0;
                        const alreadyRet = Math.max(0, (item.qty || 1) - remQty);
                        const isSelected = chosenQty > 0;
                        return (
                          <div
                            key={idx}
                            className={`p-2.5 rounded-xl border transition flex items-center justify-between gap-2 text-xs ${
                              remQty === 0
                                ? 'bg-slate-100 border-slate-200 opacity-60'
                                : isSelected
                                ? 'bg-rose-100/90 border-rose-400 text-rose-950 shadow-xs'
                                : 'bg-white border-slate-200 hover:border-rose-300 text-slate-800'
                            }`}
                          >
                            <div
                              onClick={() => {
                                if (remQty === 0) return;
                                setItemReturnQty(idx, isSelected ? 0 : remQty, remQty);
                              }}
                              className="min-w-0 flex-1 cursor-pointer"
                            >
                              <div className="font-bold truncate">{item.productName}</div>
                              <div className="text-[10.5px] text-slate-500 font-mono">
                                ฿{(item.unitPrice || 0).toLocaleString()}/ชิ้น • ซื้อไป {item.qty} ชิ้น
                                {alreadyRet > 0 && (
                                  <span className="text-rose-600 font-sans font-bold ml-1">
                                    (คืนแล้ว {alreadyRet} / คืนได้อีก {remQty})
                                  </span>
                                )}
                              </div>
                            </div>

                            {remQty > 0 ? (
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setItemReturnQty(idx, chosenQty - 1, remQty)}
                                  disabled={chosenQty <= 0}
                                  className="w-6 h-6 rounded-lg bg-white border border-rose-300 text-rose-700 flex items-center justify-center hover:bg-rose-50 disabled:opacity-40"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <span className="w-7 text-center font-mono font-extrabold text-rose-900">
                                  {chosenQty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setItemReturnQty(idx, chosenQty + 1, remQty)}
                                  disabled={chosenQty >= remQty}
                                  className="w-6 h-6 rounded-lg bg-rose-600 text-white flex items-center justify-center hover:bg-rose-700 disabled:opacity-40"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>
                            ) : (
                              <span className="text-[10px] font-bold text-slate-500 shrink-0">
                                คืนครบแล้ว
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Return Subtotal & Reason */}
                    <div className="pt-2.5 border-t border-rose-200 space-y-2 text-xs">
                      <div className="flex justify-between font-extrabold text-rose-900 bg-rose-100/70 px-3 py-2 rounded-xl">
                        <span>รวมสินค้าที่นำมาคืน ({totalReturnQty} ชิ้น):</span>
                        <span className="font-mono text-sm">฿{totalReturnAmount.toLocaleString()}</span>
                      </div>

                      <div className="space-y-1.5">
                        <label className="block font-bold text-slate-700 text-[11px]">
                          สาเหตุการเปลี่ยน / คืนสินค้า:
                        </label>
                        <select
                          value={returnReason}
                          onChange={e => setReturnReason(e.target.value)}
                          className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold"
                        >
                          <option value="ใส่ไม่ได้ / ผิดไซส์ (เปลี่ยนไซส์)">
                            ใส่ไม่ได้ / ผิดไซส์ (เปลี่ยนไซส์)
                          </option>
                          <option value="ลูกค้าขอเปลี่ยนแบบ / เปลี่ยนสี / เปลี่ยนรายการ">
                            ลูกค้าขอเปลี่ยนแบบ / เปลี่ยนสี / เปลี่ยนรายการ
                          </option>
                          <option value="สินค้าชำรุด / มีตำหนิหลังการซื้อ">
                            สินค้าชำรุด / มีตำหนิหลังการซื้อ
                          </option>
                          <option value="ลูกค้าขอคืนสินค้า (ไม่รับชิ้นใหม่)">
                            ลูกค้าขอคืนสินค้า (ไม่รับชิ้นใหม่)
                          </option>
                          <option value="อื่นๆ">อื่นๆ (ระบุ)</option>
                        </select>
                        {returnReason === 'อื่นๆ' && (
                          <input
                            type="text"
                            value={customReason}
                            onChange={e => setCustomReason(e.target.value)}
                            placeholder="ระบุสาเหตุเพิ่มเติม..."
                            className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs"
                          />
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right Column: New Replacement / Additional Items (-Stock) */}
                  <div className="p-4 bg-emerald-50/50 rounded-2xl border border-emerald-200 space-y-3 flex flex-col">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold text-xs text-emerald-900 flex items-center gap-1.5">
                        <Tag className="w-4 h-4 text-emerald-600" />
                        <span>ขั้นตอนที่ 3: เลือกสินค้าชิ้นใหม่ / ซื้อเพิ่ม (-ตัดสต็อก)</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowCustomItemForm(v => !v)}
                        className="px-2 py-0.5 bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-lg text-[10.5px] font-bold transition"
                      >
                        {showCustomItemForm ? 'ปิดฟอร์มใส่ราคาเอง' : '+ ใส่ราคาเอง (เช่น ผ้าเมตร)'}
                      </button>
                    </div>

                    {/* Quick Manual-Price Item Form */}
                    {showCustomItemForm && (
                      <div className="p-3 bg-white rounded-xl border border-emerald-300 space-y-2 text-xs">
                        <div className="font-bold text-emerald-900 text-[11px]">
                          เพิ่มรายการใส่ราคาเอง (กรณีไม่มีบาร์โค้ด/ผ้าเมตร)
                        </div>
                        <input
                          type="text"
                          value={customItemName}
                          onChange={e => setCustomItemName(e.target.value)}
                          placeholder="ชื่อสินค้า เช่น ผ้าเมตร ผ้าทอ 2 หลา"
                          className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs"
                        />
                        <div className="grid grid-cols-3 gap-2">
                          <input
                            type="number"
                            min="0"
                            value={customItemPrice}
                            onChange={e => setCustomItemPrice(e.target.value)}
                            placeholder="ราคา/หน่วย (฿)"
                            className="col-span-2 px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono font-bold"
                          />
                          <input
                            type="number"
                            min="1"
                            value={customItemQty}
                            onChange={e => setCustomItemQty(parseInt(e.target.value, 10) || 1)}
                            placeholder="จำนวน"
                            className="px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono text-center font-bold"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={handleAddCustomNewItem}
                          className="w-full py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs"
                        >
                          + เพิ่มลงรายการสินค้าใหม่
                        </button>
                      </div>
                    )}

                    {/* Search / Scan New Products */}
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                      <input
                        type="text"
                        value={newSearchQuery}
                        onChange={e => setNewSearchQuery(e.target.value)}
                        onKeyDown={handleNewProductSearchKeyDown}
                        placeholder="สแกนบาร์โค้ด หรือค้นหาชื่อสินค้าใหม่ / ไซส์ / SKU..."
                        className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>

                    {/* Catalog Picker */}
                    <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 bg-white rounded-xl border border-slate-200 text-xs">
                      {filteredNewVariants.length === 0 ? (
                        <div className="p-3.5 text-center text-slate-400 text-[11px]">
                          ไม่พบสินค้าที่ค้นหา หรือสินค้าหมดสต็อก
                        </div>
                      ) : (
                        filteredNewVariants.map(v => {
                          const outOfStock = (v.stockQuantity || 0) <= 0 && !settings?.allowNegativeStock;
                          return (
                            <div
                              key={v.id}
                              onClick={() => !outOfStock && handleAddVariantToNewCart(v)}
                              className={`p-2 flex items-center justify-between gap-2 transition ${
                                outOfStock
                                  ? 'opacity-45 cursor-not-allowed bg-slate-50'
                                  : 'hover:bg-emerald-50/80 cursor-pointer'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-slate-800 truncate">{v.productName}</div>
                                <div className="text-[10px] text-slate-400 font-mono">
                                  SKU: {v.sku} • คงเหลือ: {v.stockQuantity} ชิ้น
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <div className="font-mono font-extrabold text-emerald-800">
                                  ฿{v.salePrice.toLocaleString()}
                                </div>
                                <span className="text-[10px] text-emerald-600 font-bold">
                                  {outOfStock ? 'หมดสต็อก' : '+ เลือก'}
                                </span>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Selected New Items Cart */}
                    <div className="space-y-1.5 flex-1">
                      <div className="flex items-center justify-between text-[11px] font-bold text-emerald-900">
                        <span>รายการสินค้าใหม่ที่เลือกแล้ว ({totalNewQty} ชิ้น):</span>
                        {newCart.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setNewCart([])}
                            className="text-rose-600 hover:underline text-[10.5px]"
                          >
                            ล้างทั้งหมด
                          </button>
                        )}
                      </div>

                      {newCart.length === 0 ? (
                        <div className="p-3 bg-white/80 rounded-xl border border-dashed border-emerald-300 text-[11px] text-slate-500 text-center">
                          ยังไม่ได้เลือกสินค้าใหม่ — หากต้องการ <b>คืนสินค้าอย่างเดียว (คืนเงินลูกค้า)</b> สามารถกดยืนยันด้านล่างได้เลย
                        </div>
                      ) : (
                        <div className="space-y-1.5 max-h-44 overflow-y-auto">
                          {newCart.map(ni => (
                            <div
                              key={ni.key}
                              className="p-2 bg-emerald-100/80 border border-emerald-300 rounded-xl flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="font-bold text-emerald-950 truncate">
                                  {ni.productName}
                                  {ni.isCustomItem && (
                                    <span className="ml-1 text-[9.5px] bg-teal-600 text-white px-1.5 py-0.2 rounded">
                                      ใส่ราคาเอง
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10.5px] text-emerald-800 font-mono">
                                  ฿{ni.unitPrice.toLocaleString()} x {ni.qty} ={' '}
                                  <b>฿{(ni.unitPrice * ni.qty).toLocaleString()}</b>
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleUpdateNewCartQty(ni.key, -1)}
                                  className="w-6 h-6 rounded-lg bg-white border border-emerald-300 text-emerald-800 flex items-center justify-center hover:bg-emerald-50"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <span className="w-6 text-center font-mono font-extrabold text-emerald-950">
                                  {ni.qty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleUpdateNewCartQty(ni.key, 1)}
                                  className="w-6 h-6 rounded-lg bg-emerald-600 text-white flex items-center justify-center hover:bg-emerald-700"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setNewCart(prev => prev.filter(item => item.key !== ni.key))
                                  }
                                  className="p-1 text-rose-500 hover:text-rose-700 ml-0.5"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex justify-between font-extrabold text-emerald-900 bg-emerald-100/80 px-3 py-2 rounded-xl text-xs">
                      <span>รวมมูลค่าสินค้าใหม่ ({totalNewQty} ชิ้น):</span>
                      <span className="font-mono text-sm">฿{totalNewAmount.toLocaleString()}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 4: สรุปส่วนต่าง & ยืนยัน */}
              {selectedOrder && totalReturnQty > 0 && (
                <div className="p-4 bg-slate-900 text-white rounded-2xl space-y-3">
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
                    <div className="space-y-1">
                      <div className="text-[11px] text-slate-400">
                        {isPureReturn
                          ? 'สรุปการคืนสินค้า (คืนสต็อก + คืนเงินลูกค้า):'
                          : 'สรุปการเปลี่ยน/ซื้อเพิ่มสินค้า (คืนสต็อกเก่า + ตัดสต็อกใหม่):'}
                      </div>
                      <div className="text-xs sm:text-sm font-bold flex flex-wrap items-center gap-2">
                        <span className="text-rose-400">
                          คืน {totalReturnQty} ชิ้น (฿{totalReturnAmount.toLocaleString()})
                        </span>
                        <ArrowRight className="w-4 h-4 text-slate-500" />
                        <span className="text-emerald-400">
                          {newCart.length > 0
                            ? `รับใหม่ ${totalNewQty} ชิ้น (฿${totalNewAmount.toLocaleString()})`
                            : 'ไม่รับชิ้นใหม่ (฿0)'}
                        </span>
                      </div>
                      <div className="text-[10.5px] text-slate-400 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
                        <span>
                          บิลเดิม ({selectedOrder.localOrderId}) จะไม่ถูกลบ — ยอดส่วนต่างจะถูกบันทึกลงกะและรายงานของวันนี้แทน
                        </span>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-[11px] text-slate-400">ส่วนต่างสุทธิ:</div>
                      <div className="text-xl font-black font-mono">
                        {priceDifference === 0 ? (
                          <span className="text-emerald-400">฿0 (ราคาเท่ากันพอดี)</span>
                        ) : priceDifference > 0 ? (
                          <span className="text-amber-400">
                            +฿{priceDifference.toLocaleString()} (ลูกค้าจ่ายเพิ่ม)
                          </span>
                        ) : (
                          <span className="text-rose-400">
                            -฿{Math.abs(priceDifference).toLocaleString()} (ร้านคืนเงิน)
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {priceDifference !== 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-300">
                        {priceDifference > 0
                          ? 'ช่องทางรับเงินส่วนต่างเพิ่มจากลูกค้า:'
                          : 'ช่องทางคืนเงินให้ลูกค้า:'}
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('CASH')}
                          className={`px-3 py-1.5 rounded-xl font-bold transition ${
                            paymentMethod === 'CASH'
                              ? 'bg-amber-500 text-slate-950 shadow'
                              : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                          }`}
                        >
                          {priceDifference > 0 ? '💵 รับเงินสด' : '💵 คืนเงินสดจากลิ้นชัก'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('PROMPTPAY')}
                          className={`px-3 py-1.5 rounded-xl font-bold transition ${
                            paymentMethod === 'PROMPTPAY'
                              ? 'bg-sky-500 text-slate-950 shadow'
                              : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                          }`}
                        >
                          {priceDifference > 0
                            ? '📱 สแกน QR (PromptPay)'
                            : '📱 โอนเงินคืน (PromptPay)'}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={onClose}
                      className="py-3 px-5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-2xl text-xs transition"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={handleConfirmExchange}
                      className={`flex-1 py-3 font-extrabold rounded-2xl text-xs sm:text-sm shadow-xl flex items-center justify-center gap-2 transition disabled:opacity-50 ${
                        isPureReturn
                          ? 'bg-gradient-to-r from-rose-600 to-amber-600 hover:from-rose-700 hover:to-amber-700 text-white'
                          : 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white'
                      }`}
                    >
                      {isSubmitting ? (
                        <span>กำลังปรับสต็อกและบันทึก...</span>
                      ) : isPureReturn ? (
                        <>
                          <RotateCcw className="w-4 h-4" />
                          <span>
                            ยืนยันคืนสินค้า (+{totalReturnQty} สต็อก / คืนเงิน ฿{Math.abs(priceDifference).toLocaleString()})
                          </span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-5 h-5" />
                          <span>
                            ยืนยันเปลี่ยนสินค้า (+{totalReturnQty} คืนสต็อก / -{totalNewQty} ตัดสต็อก)
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
