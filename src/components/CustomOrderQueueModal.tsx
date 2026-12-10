// src/components/CustomOrderQueueModal.tsx
import React, { useState, useEffect } from 'react';
import { 
  Scissors, 
  Search, 
  CheckCircle2, 
  Clock, 
  AlertTriangle, 
  Printer, 
  X, 
  ChevronRight, 
  Phone, 
  User, 
  Users,
  Calendar, 
  CreditCard, 
  Banknote, 
  QrCode, 
  Layers, 
  Plus, 
  Sparkles, 
  Check, 
  Eye, 
  Truck,
  RefreshCw,
  FileText,
  Download,
  Edit3,
  DollarSign,
  TrendingUp,
  Trash2,
  Bell,
  PackageCheck,
  RotateCcw,
  LayoutGrid,
  List,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { db } from '../db';
import type { 
  CustomMadeOrder, 
  CustomOrderItem,
  CustomOrderTeamMember,
  StoreSettings, 
  Shift, 
  UserAccount, 
  Order,
  GenderType,
  CustomOrderMeasurements
} from '../types';
import { GENDER_CONFIG } from '../types';
import { CloudSync } from '../services/cloudSync';
import { PromptPayService } from '../services/promptPay';
import { DualMonitorSync } from '../services/dualMonitorSync';
import { BarcodeGenerator } from '../services/barcodeGenerator';
import { SoundEffects } from '../services/soundEffects';
import { renderMannequinSvgHtml } from './MannequinFigure';
import { lookupThaiPostalCode } from '../services/thaiPostalCode';
import { CustomOrderReceiptModal } from './CustomOrderReceiptModal';

const CATEGORY_OPTIONS = [
  { id: 'SHIRT', label: 'เสื้อ (Shirt)', icon: '👔' },
  { id: 'PANTS', label: 'กางเกง (Pants)', icon: '👖' },
  { id: 'SET', label: 'ชุดเซ็ท (เสื้อ + กางเกง)', icon: '✨' },
  { id: 'DRESS', label: 'เดรส / ชุดกระโปรง', icon: '👗' },
  { id: 'JACKET', label: 'สูท / แจ็กเก็ต', icon: '🧥' },
  { id: 'BAG', label: 'กระเป๋าผ้าไหม', icon: '👜' },
  { id: 'HAT', label: 'หมวก / อื่นๆ', icon: '🧢' },
  { id: 'OTHER', label: 'งานสั่งตัดอื่นๆ', icon: '✂️' }
];

function getLocalYmd(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDaysUntilDue(dueDate?: string): number | null {
  if (!dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return null;
  const [ty, tm, td] = getLocalYmd().split('-').map(Number);
  const [dy, dm, dd] = dueDate.split('-').map(Number);
  const todayMs = Date.UTC(ty, tm - 1, td);
  const dueMs = Date.UTC(dy, dm - 1, dd);
  return Math.round((dueMs - todayMs) / 86400000);
}

interface CustomOrderQueueModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser?: UserAccount | null;
  activeShift?: Shift | null;
  settings?: StoreSettings | null;
  onOpenShiftRequired?: () => void;
  onShiftUpdated?: () => void;
  onOpenNewCustomOrder?: () => void;
  initialSelectedOrder?: CustomMadeOrder | null;
}

export const CustomOrderQueueModal: React.FC<CustomOrderQueueModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  activeShift,
  settings,
  onOpenShiftRequired,
  onShiftUpdated,
  onOpenNewCustomOrder,
  initialSelectedOrder
}) => {
  const [orders, setOrders] = useState<CustomMadeOrder[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'DUE_SOON' | 'HOLD' | 'PENDING_PRODUCTION' | 'IN_PRODUCTION' | 'READY_FOR_PICKUP' | 'COMPLETED' | 'AR'>('ALL');
  const [viewMode, setViewMode] = useState<'LIST' | 'CARD'>(() => {
    const saved = localStorage.getItem('pos_custom_queue_view');
    return saved === 'CARD' ? 'CARD' : 'LIST';
  });
  const [showUrgentList, setShowUrgentList] = useState(false);
  const [showCompletedBottom, setShowCompletedBottom] = useState(false);
  
  // Settlement modal state (when customer picks up and pays balance due)
  const [selectedOrderForSettlement, setSelectedOrderForSettlement] = useState<CustomMadeOrder | null>(null);
  const [settlementPaymentMethod, setSettlementPaymentMethod] = useState<'PROMPTPAY' | 'CASH'>('PROMPTPAY');
  const [cashTendered, setCashTendered] = useState<string>('');
  const [isSubmittingSettlement, setIsSubmittingSettlement] = useState(false);
  const [settlementSuccessOrder, setSettlementSuccessOrder] = useState<CustomMadeOrder | null>(null);

  // Thermal Receipt Modal state
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);
  const [receiptOrder, setReceiptOrder] = useState<CustomMadeOrder | null>(null);
  const [receiptPhase, setReceiptPhase] = useState<'DEPOSIT' | 'FINAL_PICKUP' | 'FULL' | 'HOLD'>('DEPOSIT');

  // Delete Order modal state
  const [orderToDelete, setOrderToDelete] = useState<CustomMadeOrder | null>(null);
  const [isDeletingOrder, setIsDeletingOrder] = useState(false);

  // Edit Order modal state
  const [editingOrder, setEditingOrder] = useState<CustomMadeOrder | null>(null);
  const [editCustomerName, setEditCustomerName] = useState('');
  const [editCustomerPhone, setEditCustomerPhone] = useState('');
  const [editCustomerGender, setEditCustomerGender] = useState<GenderType>('FEMALE');
  const [editDueDate, setEditDueDate] = useState('');
  const [editDeliveryMethod, setEditDeliveryMethod] = useState<'PICKUP_SHOP' | 'SHIPPING_ADDRESS'>('PICKUP_SHOP');
  const [editShippingAddress, setEditShippingAddress] = useState('');
  const [editShippingPostalCode, setEditShippingPostalCode] = useState('');
  const [editShippingProvince, setEditShippingProvince] = useState('');
  const [editShippingDistrict, setEditShippingDistrict] = useState('');
  const [editShippingSubdistrict, setEditShippingSubdistrict] = useState('');
  const [editShippingHouseDetails, setEditShippingHouseDetails] = useState('');
  const [editSubdistrictOptions, setEditSubdistrictOptions] = useState<string[]>([]);
  const [editItemDescription, setEditItemDescription] = useState('');
  const [editFabricType, setEditFabricType] = useState('');
  const [editSpecialInstructions, setEditSpecialInstructions] = useState('');
  const [editSizeMode, setEditSizeMode] = useState<'STANDARD' | 'CUSTOM'>('STANDARD');
  const [editStandardSize, setEditStandardSize] = useState('M');
  const [editMeasurements, setEditMeasurements] = useState<CustomOrderMeasurements>({});
  const [editOrderItems, setEditOrderItems] = useState<CustomOrderItem[]>([]);
  const [editTeamMembers, setEditTeamMembers] = useState<CustomOrderTeamMember[]>([]);
  const [editBulkTeamPrice, setEditBulkTeamPrice] = useState<string>('');
  const [editTotalPrice, setEditTotalPrice] = useState<number>(0);
  const [editDepositAmount, setEditDepositAmount] = useState<number>(0);
  const [editPaymentAction, setEditPaymentAction] = useState<'HOLD' | 'DEPOSIT' | 'FULL'>('HOLD');
  const [editPaymentMethod, setEditPaymentMethod] = useState<'PROMPTPAY' | 'CASH'>('PROMPTPAY');
  const [editCashTendered, setEditCashTendered] = useState<string>('');
  const [isSavingEditedOrder, setIsSavingEditedOrder] = useState(false);
  const [editPaymentSuccessOrder, setEditPaymentSuccessOrder] = useState<CustomMadeOrder | null>(null);
  const [editNotes, setEditNotes] = useState('');

  const updateEditMeasurement = (field: keyof CustomOrderMeasurements, val: string) => {
    setEditMeasurements(prev => ({ ...prev, [field]: val }));
  };

  const hasOrderAlreadyPaidDeposit = (order: CustomMadeOrder | null) => {
    if (!order) return false;
    return (order.depositAmount || 0) > 0 && order.status !== 'HOLD' && order.paymentType !== 'HOLD';
  };

  const handleStartEditOrder = (order: CustomMadeOrder, preferredAction?: 'HOLD' | 'DEPOSIT' | 'FULL') => {
    setEditingOrder(order);
    setEditCustomerName(order.customerName);
    setEditCustomerPhone(order.customerPhone);
    setEditCustomerGender(order.customerGender || 'FEMALE');
    setEditDueDate(order.dueDate || '');
    setEditDeliveryMethod(order.deliveryMethod);
    setEditShippingAddress(order.shippingAddress || '');
    setEditItemDescription(order.itemDescription);
    setEditFabricType(order.fabricType || '');
    setEditSpecialInstructions(order.specialInstructions || '');
    setEditSizeMode(order.sizeMode || 'STANDARD');
    setEditStandardSize(order.standardSize || 'M');
    setEditMeasurements(order.measurements || order.items?.[0]?.measurements || {});

    const clonedItems: CustomOrderItem[] = (order.items && order.items.length > 0)
      ? order.items.map(it => ({ ...it, measurements: it.measurements ? { ...it.measurements } : undefined }))
      : [];
    setEditOrderItems(clonedItems);

    const clonedMembers: CustomOrderTeamMember[] = (order.teamMembers && order.teamMembers.length > 0)
      ? order.teamMembers.map(m => ({ ...m }))
      : [];
    setEditTeamMembers(clonedMembers);
    setEditBulkTeamPrice('');

    setEditTotalPrice(order.totalPrice);
    setEditNotes(order.notes || '');

    const alreadyPaid = hasOrderAlreadyPaidDeposit(order);
    if (alreadyPaid) {
      setEditPaymentAction(order.paymentType === 'FULL' ? 'FULL' : 'DEPOSIT');
      setEditDepositAmount(order.depositAmount);
    } else {
      const action = preferredAction || (order.status === 'HOLD' || order.paymentType === 'HOLD' ? 'HOLD' : 'DEPOSIT');
      setEditPaymentAction(action);
      if (action === 'FULL') {
        setEditDepositAmount(order.totalPrice);
      } else if (action === 'DEPOSIT') {
        setEditDepositAmount(Math.round(order.totalPrice / 2));
      } else {
        setEditDepositAmount(0);
      }
      setEditPaymentMethod(order.depositPaymentMethod || 'PROMPTPAY');
      setEditCashTendered(order.totalPrice > 0 ? String(action === 'FULL' ? order.totalPrice : Math.round(order.totalPrice / 2)) : '');
    }

    setEditShippingPostalCode('');
    setEditShippingProvince('');
    setEditShippingDistrict('');
    setEditShippingSubdistrict('');
    setEditShippingHouseDetails(order.shippingAddress || '');
    setEditSubdistrictOptions([]);
  };

  const syncEditTotalsFromNewTotal = (newTotal: number) => {
    setEditTotalPrice(newTotal);
    if (!hasOrderAlreadyPaidDeposit(editingOrder)) {
      if (editPaymentAction === 'FULL') {
        setEditDepositAmount(newTotal);
      } else if (editPaymentAction === 'DEPOSIT') {
        setEditDepositAmount(Math.round(newTotal / 2));
      } else {
        setEditDepositAmount(0);
      }
    }
  };

  const handleUpdateEditOrderItem = (idx: number, updates: Partial<CustomOrderItem>) => {
    setEditOrderItems(prev => {
      const next = [...prev];
      const cur = next[idx];
      if (!cur) return prev;
      const qty = updates.qty !== undefined ? Math.max(1, updates.qty) : (cur.qty || 1);
      const unitPrice = updates.unitPrice !== undefined ? Math.max(0, updates.unitPrice) : (cur.unitPrice || 0);
      const lineTotal = qty * unitPrice;
      next[idx] = { ...cur, ...updates, qty, unitPrice, lineTotal };
      const newTotal = next.reduce((s, it) => s + (it.lineTotal ?? (it.qty * it.unitPrice)), 0);
      syncEditTotalsFromNewTotal(newTotal);
      if (idx === 0 && updates.itemDescription !== undefined && next.length === 1) {
        setEditItemDescription(updates.itemDescription);
      }
      return next;
    });
  };

  const handleUpdateEditTeamMember = (idx: number, updates: Partial<CustomOrderTeamMember>) => {
    setEditTeamMembers(prev => {
      const next = [...prev];
      const cur = next[idx];
      if (!cur) return prev;
      const qty = updates.qty !== undefined ? Math.max(1, updates.qty) : (cur.qty || 1);
      const unitPrice = updates.unitPrice !== undefined ? Math.max(0, updates.unitPrice) : (cur.unitPrice || 0);
      const lineTotal = qty * unitPrice;
      next[idx] = { ...cur, ...updates, qty, unitPrice, lineTotal };
      const newTotal = next.reduce((s, m) => s + (m.lineTotal ?? (m.qty * m.unitPrice)), 0);
      syncEditTotalsFromNewTotal(newTotal);
      return next;
    });
  };

  const handleApplyBulkTeamPrice = () => {
    const p = Math.max(0, parseFloat(editBulkTeamPrice) || 0);
    setEditTeamMembers(prev => {
      const next = prev.map(m => ({
        ...m,
        unitPrice: p,
        lineTotal: (m.qty || 1) * p
      }));
      const newTotal = next.reduce((s, m) => s + m.lineTotal, 0);
      syncEditTotalsFromNewTotal(newTotal);
      return next;
    });
  };

  const handleEditPaymentActionChange = (action: 'HOLD' | 'DEPOSIT' | 'FULL') => {
    setEditPaymentAction(action);
    if (action === 'HOLD') {
      setEditDepositAmount(0);
    } else if (action === 'FULL') {
      setEditDepositAmount(editTotalPrice);
      setEditCashTendered(editTotalPrice > 0 ? String(editTotalPrice) : '');
    } else {
      const half = Math.round(editTotalPrice / 2);
      setEditDepositAmount(half);
      setEditCashTendered(half > 0 ? String(half) : '');
    }
  };

  const handleEditPostalCodeChange = (zip: string) => {
    setEditShippingPostalCode(zip);
    const info = lookupThaiPostalCode(zip);
    if (info) {
      setEditShippingProvince(info.province);
      setEditShippingDistrict(info.district);
      setEditShippingSubdistrict(info.subdistrict);
      setEditSubdistrictOptions(info.subdistricts || [info.subdistrict]);
      const house = editShippingHouseDetails.trim();
      const composed = `${house ? `${house} ` : ''}ต.${info.subdistrict} อ.${info.district} จ.${info.province} ${info.zipCode}`.trim();
      setEditShippingAddress(composed);
    }
  };

  const handleEditHouseDetailsChange = (house: string) => {
    setEditShippingHouseDetails(house);
    if (editShippingProvince || editShippingDistrict || editShippingSubdistrict || editShippingPostalCode) {
      const parts = [];
      if (house.trim()) parts.push(house.trim());
      if (editShippingSubdistrict) parts.push(`ต.${editShippingSubdistrict}`);
      if (editShippingDistrict) parts.push(`อ.${editShippingDistrict}`);
      if (editShippingProvince) parts.push(`จ.${editShippingProvince}`);
      if (editShippingPostalCode) parts.push(editShippingPostalCode);
      setEditShippingAddress(parts.join(' '));
    } else {
      setEditShippingAddress(house);
    }
  };

  const handleEditSubdistrictSelect = (sub: string) => {
    setEditShippingSubdistrict(sub);
    const house = editShippingHouseDetails.trim();
    const parts = [];
    if (house) parts.push(house);
    parts.push(`ต.${sub}`);
    if (editShippingDistrict) parts.push(`อ.${editShippingDistrict}`);
    if (editShippingProvince) parts.push(`จ.${editShippingProvince}`);
    if (editShippingPostalCode) parts.push(editShippingPostalCode);
    setEditShippingAddress(parts.join(' '));
  };

  const updateEditComposedAddress = (house: string, sub: string, dist: string, prov: string, zip: string) => {
    const parts = [];
    if (house.trim()) parts.push(house.trim());
    if (sub.trim()) parts.push(`ต.${sub.trim()}`);
    if (dist.trim()) parts.push(`อ.${dist.trim()}`);
    if (prov.trim()) parts.push(`จ.${prov.trim()}`);
    if (zip.trim()) parts.push(zip.trim());
    setEditShippingAddress(parts.join(' '));
  };

  const handleSaveEditedOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOrder) return;

    const alreadyPaid = hasOrderAlreadyPaidDeposit(editingOrder);
    const isCollectingPaymentNow = !alreadyPaid && (editPaymentAction === 'DEPOSIT' || editPaymentAction === 'FULL');

    if (!editCustomerName.trim() || !editCustomerPhone.trim()) {
      alert('กรุณากรอกชื่อลูกค้า และเบอร์โทรศัพท์ให้ครบถ้วน');
      return;
    }

    if ((alreadyPaid || isCollectingPaymentNow) && editTotalPrice <= 0) {
      alert('กรุณาระบุยอดเงินสั่งผลิตรวมให้มากกว่า 0 บาท');
      return;
    }

    const effectiveDeposit = alreadyPaid
      ? editDepositAmount
      : isCollectingPaymentNow
      ? (editPaymentAction === 'FULL' ? editTotalPrice : editDepositAmount)
      : 0;

    if (isCollectingPaymentNow) {
      if (effectiveDeposit <= 0) {
        alert('กรุณาระบุยอดเงินรับชำระมากกว่า 0 บาท (หรือเลือก "พักไว้ก่อน / ยังไม่คิดเงิน")');
        return;
      }
      if (!activeShift) {
        alert('⚠️ ไม่สามารถรับชำระเงินและบันทึกยอดเข้ากะได้!\nเนื่องจาก "ยังไม่ได้เปิดกะทำงาน"\n\nกรุณาเปิดกะรับเงินก่อนครับ');
        if (onOpenShiftRequired) onOpenShiftRequired();
        return;
      }
    }

    setIsSavingEditedOrder(true);
    try {
      const effectiveBalanceDue = Math.max(0, editTotalPrice - effectiveDeposit);

      const isTeamOrder = editingOrder.orderType === 'TEAM' || editTeamMembers.length > 0;
      const updatedTeamQty = isTeamOrder
        ? editTeamMembers.reduce((s, m) => s + (m.qty || 1), 0)
        : (editOrderItems.length > 0
            ? editOrderItems.reduce((s, it) => s + (it.qty || 1), 0)
            : (editingOrder.qty || 1));

      let updatedItems: CustomOrderItem[] | undefined = editingOrder.items;
      if (!isTeamOrder) {
        if (editOrderItems.length > 0) {
          updatedItems = editOrderItems.map((it, idx) =>
            idx === 0
              ? {
                  ...it,
                  itemDescription: editOrderItems.length === 1 ? editItemDescription.trim() : it.itemDescription,
                  sizeMode: editSizeMode,
                  standardSize: editSizeMode === 'STANDARD' ? editStandardSize : undefined,
                  measurements: editSizeMode === 'CUSTOM' ? editMeasurements : undefined,
                  fabricType: editFabricType.trim() || undefined,
                  specialInstructions: editSpecialInstructions.trim() || undefined,
                  unitPrice: editOrderItems.length === 1 ? Math.round(editTotalPrice / (it.qty || 1)) : it.unitPrice,
                  lineTotal: editOrderItems.length === 1 ? editTotalPrice : (it.qty || 1) * (it.unitPrice || 0)
                }
              : it
          );
        } else {
          updatedItems = [{
            id: 'item-1',
            categoryType: editingOrder.categoryType || 'SHIRT',
            itemDescription: editItemDescription.trim(),
            sizeMode: editSizeMode,
            standardSize: editSizeMode === 'STANDARD' ? editStandardSize : undefined,
            measurements: editSizeMode === 'CUSTOM' ? editMeasurements : undefined,
            fabricType: editFabricType.trim() || undefined,
            specialInstructions: editSpecialInstructions.trim() || undefined,
            qty: editingOrder.qty || 1,
            unitPrice: Math.round(editTotalPrice / (editingOrder.qty || 1)),
            lineTotal: editTotalPrice
          }];
        }
      }

      const nextStatus: CustomMadeOrder['status'] = alreadyPaid
        ? editingOrder.status
        : isCollectingPaymentNow
        ? (editingOrder.status === 'HOLD' ? 'PENDING_PRODUCTION' : editingOrder.status)
        : 'HOLD';

      const nextPaymentType: CustomMadeOrder['paymentType'] = alreadyPaid
        ? editingOrder.paymentType
        : editPaymentAction;

      const updatedOrder: CustomMadeOrder = {
        ...editingOrder,
        customerName: editCustomerName.trim(),
        customerPhone: editCustomerPhone.trim(),
        customerGender: editCustomerGender,
        dueDate: editDueDate,
        deliveryMethod: editDeliveryMethod,
        shippingAddress: editDeliveryMethod === 'SHIPPING_ADDRESS' ? editShippingAddress.trim() : undefined,
        itemDescription: isTeamOrder
          ? `${editingOrder.teamName || editItemDescription.trim()} (สั่งตัดทีม ${editTeamMembers.length} คน รวม ${updatedTeamQty} ตัว)`
          : editItemDescription.trim(),
        fabricType: editFabricType.trim() || undefined,
        specialInstructions: editSpecialInstructions.trim() || undefined,
        sizeMode: editSizeMode,
        standardSize: editSizeMode === 'STANDARD' ? editStandardSize : undefined,
        measurements: editSizeMode === 'CUSTOM' ? editMeasurements : undefined,
        qty: updatedTeamQty,
        totalPrice: editTotalPrice,
        depositAmount: effectiveDeposit,
        balanceDue: effectiveBalanceDue,
        depositPaymentMethod: isCollectingPaymentNow ? editPaymentMethod : editingOrder.depositPaymentMethod,
        paymentType: nextPaymentType,
        status: nextStatus,
        notes: editNotes.trim(),
        items: updatedItems,
        teamMembers: isTeamOrder ? editTeamMembers : editingOrder.teamMembers
      };

      await db.customOrders.put(updatedOrder);
      CloudSync.pushCustomOrder(updatedOrder);

      if (isCollectingPaymentNow && activeShift && effectiveDeposit > 0) {
        const cashierId = currentUser?.id || activeShift.cashierId;
        const cashierName = currentUser?.name || activeShift.cashierName;
        const shiftId = activeShift.id;
        const isCash = editPaymentMethod === 'CASH';

        const updatedShift: Shift = {
          ...activeShift,
          totalCashSales: (activeShift.totalCashSales || 0) + (isCash ? effectiveDeposit : 0),
          totalPromptPaySales: (activeShift.totalPromptPaySales || 0) + (!isCash ? effectiveDeposit : 0),
          totalTransactions: (activeShift.totalTransactions || 0) + 1
        };
        await db.shifts.put(updatedShift);
        CloudSync.pushShift(updatedShift);
        if (onShiftUpdated) onShiftUpdated();

        const billItems = isTeamOrder && editTeamMembers.length > 0
          ? editTeamMembers.map((m, idx) => ({
              variantId: `custom-team-${updatedOrder.id}-${idx}`,
              productName: `[สั่งตัดทีม: ${updatedOrder.teamName || updatedOrder.customerName}] ${m.name || `สมาชิก #${idx + 1}`}`,
              sku: `${updatedOrder.orderNo}-M${idx + 1}`,
              barcode: updatedOrder.orderNo,
              attributes: {
                'ประเภท': 'สั่งตัดเป็นทีม',
                'สมาชิก': m.name || '-',
                'หมายเหตุ': m.notes || '-'
              },
              qty: m.qty || 1,
              unitPrice: editPaymentAction === 'FULL'
                ? (m.unitPrice || 0)
                : (editTotalPrice > 0 ? Math.round((((m.unitPrice || 0) * (m.qty || 1)) / editTotalPrice) * effectiveDeposit) : 0),
              costPrice: 0,
              lineTotal: editPaymentAction === 'FULL'
                ? (m.lineTotal || (m.qty * m.unitPrice))
                : (editTotalPrice > 0 ? Math.round(((m.lineTotal || (m.qty * m.unitPrice)) / editTotalPrice) * effectiveDeposit) : 0)
            }))
          : (updatedItems || []).map((it, idx) => ({
              variantId: `custom-order-${updatedOrder.id}-${idx}`,
              productName: `[สั่งตัด] ${it.itemDescription || updatedOrder.itemDescription}${it.sizeMode === 'STANDARD' && it.standardSize ? ` (${it.standardSize})` : ''}`,
              sku: `${updatedOrder.orderNo}-${idx + 1}`,
              barcode: updatedOrder.orderNo,
              attributes: {
                'ประเภท': it.categoryType || 'SHIRT',
                'ไซส์': it.sizeMode === 'STANDARD' ? (it.standardSize || 'M') : 'วัดตัวเฉพาะบุคคล',
                'ผ้า': it.fabricType || '-'
              },
              qty: it.qty || 1,
              unitPrice: editPaymentAction === 'FULL'
                ? (it.unitPrice || 0)
                : (editTotalPrice > 0 ? Math.round((((it.unitPrice || 0) * (it.qty || 1)) / editTotalPrice) * effectiveDeposit) : 0),
              costPrice: 0,
              lineTotal: editPaymentAction === 'FULL'
                ? (it.lineTotal || 0)
                : (editTotalPrice > 0 ? Math.round(((it.lineTotal || 0) / editTotalPrice) * effectiveDeposit) : 0)
            }));

        const depositBill: Order = {
          id: `ord-dep-${Date.now()}`,
          localOrderId: `${editPaymentAction === 'FULL' ? 'FULL' : 'DEP'}-${updatedOrder.orderNo}`,
          timestamp: new Date().toISOString(),
          cashierId,
          cashierName,
          shiftId,
          customerId: updatedOrder.customerId,
          customerName: updatedOrder.customerName,
          customerGender: updatedOrder.customerGender,
          branch: activeShift.branch || 'SHOP',
          items: billItems,
          subtotal: effectiveDeposit,
          promoDiscount: 0,
          netTotal: effectiveDeposit,
          payments: [{
            method: isCash ? 'CASH' : 'PROMPTPAY',
            amount: effectiveDeposit
          }],
          cashReceived: isCash ? (parseFloat(editCashTendered) || effectiveDeposit) : undefined,
          changeGiven: isCash ? Math.max(0, (parseFloat(editCashTendered) || effectiveDeposit) - effectiveDeposit) : 0,
          status: 'COMPLETED',
          isSynced: false
        };

        await db.orders.add(depositBill);
        CloudSync.pushOrder(depositBill);

        SoundEffects.playSuccess();
        setEditingOrder(null);
        setEditPaymentSuccessOrder(updatedOrder);
        await loadOrders();
      } else {
        SoundEffects.playSuccess();
        setEditingOrder(null);
        await loadOrders();
        alert(
          !alreadyPaid && editPaymentAction === 'HOLD'
            ? `⏸️ บันทึกข้อมูลใบสั่งตัด ${updatedOrder.orderNo} (พักไว้ / รอชำระ) เรียบร้อยแล้ว`
            : 'บันทึกการแก้ไขข้อมูลใบสั่งตัดเรียบร้อยแล้ว'
        );
      }
    } catch (err: any) {
      console.error('Failed to save edited custom order', err);
      alert(`เกิดข้อผิดพลาดในการบันทึก: ${err.message}`);
    } finally {
      setIsSavingEditedOrder(false);
    }
  };

  // Measurement detail modal
  const [viewingMeasurementOrder, setViewingMeasurementOrder] = useState<CustomMadeOrder | null>(null);

  const loadOrders = async () => {
    const list = await db.customOrders.reverse().toArray();
    setOrders(list);
  };

  useEffect(() => {
    if (isOpen) {
      loadOrders();
      if (initialSelectedOrder) {
        setSelectedOrderForSettlement(initialSelectedOrder);
      }
    } else {
      setSelectedOrderForSettlement(null);
      setSettlementSuccessOrder(null);
      setEditPaymentSuccessOrder(null);
      setEditingOrder(null);
      setViewingMeasurementOrder(null);
      setSearchTerm('');
    }
  }, [isOpen, initialSelectedOrder]);

  // Synchronize with Customer-Facing Dual Screen during edit-order payment
  useEffect(() => {
    if (!isOpen || !editingOrder) return;
    if (hasOrderAlreadyPaidDeposit(editingOrder)) return;
    if (editPaymentAction === 'HOLD') return;

    const payAmount = editPaymentAction === 'FULL' ? editTotalPrice : editDepositAmount;
    const promptPayPayload = (settings?.promptPayId && payAmount > 0)
      ? PromptPayService.generatePayload(settings.promptPayId, payAmount)
      : '';
    const qrImageUrl = promptPayPayload
      ? PromptPayService.getQrImageUrl(promptPayPayload, 260)
      : '';

    DualMonitorSync.broadcast({
      cart: [],
      subtotal: editTotalPrice,
      promoDiscount: 0,
      netTotal: payAmount,
      upsellPrompts: [],
      theme: settings?.customerScreenTheme,
      welcomeTitle: settings?.welcomeTitle,
      welcomeSubtitle: settings?.welcomeSubtitle,
      welcomeImageUrl: settings?.welcomeImageUrl,
      thankYouMessage: settings?.thankYouMessage,
      customOrderPayment: {
        orderNo: editingOrder.orderNo,
        customerName: editCustomerName.trim() || editingOrder.customerName,
        customerPhone: editCustomerPhone.trim() || editingOrder.customerPhone,
        itemDescription: editItemDescription.trim() || editingOrder.itemDescription,
        totalAmount: editTotalPrice,
        depositAmount: payAmount,
        balanceDue: Math.max(0, editTotalPrice - payAmount),
        dueDate: editDueDate || editingOrder.dueDate,
        qrImageUrl: qrImageUrl,
        promptPayId: settings?.promptPayId,
        paymentMethod: editPaymentMethod,
        status: 'PENDING_DEPOSIT'
      }
    });
  }, [
    isOpen,
    editingOrder,
    editPaymentAction,
    editPaymentMethod,
    editTotalPrice,
    editDepositAmount,
    editCustomerName,
    editCustomerPhone,
    editItemDescription,
    editDueDate,
    settings
  ]);

  // Synchronize with Customer-Facing Dual Screen during balance settlement
  useEffect(() => {
    if (!isOpen || !selectedOrderForSettlement) return;

    const balanceDue = selectedOrderForSettlement.balanceDue;
    const promptPayPayload = (settings?.promptPayId && balanceDue > 0)
      ? PromptPayService.generatePayload(settings.promptPayId, balanceDue)
      : '';
    const qrImageUrl = promptPayPayload
      ? PromptPayService.getQrImageUrl(promptPayPayload, 260)
      : '';

    DualMonitorSync.broadcast({
      cart: [],
      subtotal: selectedOrderForSettlement.totalPrice,
      promoDiscount: 0,
      netTotal: balanceDue,
      upsellPrompts: [],
      theme: settings?.customerScreenTheme,
      welcomeTitle: settings?.welcomeTitle,
      welcomeSubtitle: settings?.welcomeSubtitle,
      welcomeImageUrl: settings?.welcomeImageUrl,
      thankYouMessage: settings?.thankYouMessage,
      customOrderPayment: {
        orderNo: selectedOrderForSettlement.orderNo,
        customerName: selectedOrderForSettlement.customerName,
        customerPhone: selectedOrderForSettlement.customerPhone,
        itemDescription: `รับสินค้า: ${selectedOrderForSettlement.itemDescription}`,
        totalAmount: selectedOrderForSettlement.totalPrice,
        depositAmount: balanceDue, // Show balance due as current payment
        balanceDue: 0,
        dueDate: selectedOrderForSettlement.dueDate,
        qrImageUrl: qrImageUrl,
        promptPayId: settings?.promptPayId,
        paymentMethod: settlementPaymentMethod,
        status: settlementSuccessOrder ? 'DEPOSIT_PAID' : 'PENDING_DEPOSIT'
      }
    });
  }, [isOpen, selectedOrderForSettlement, settlementPaymentMethod, settlementSuccessOrder, settings]);

  if (!isOpen) return null;

  const handleClose = () => {
    DualMonitorSync.broadcast({
      cart: [],
      subtotal: 0,
      promoDiscount: 0,
      netTotal: 0,
      upsellPrompts: [],
      customOrderPayment: null
    });
    onClose();
  };

  // AR (Accounts Receivable / ลูกหนี้การค้า) & 3-Day Due Date Alert calculations (Local Thai Date)
  const todayStr = getLocalYmd();
  const totalArAmount = orders
    .filter(o => o.balanceDue > 0 && o.status !== 'CANCELLED' && o.status !== 'HOLD')
    .reduce((sum, o) => sum + o.balanceDue, 0);
  const totalArCount = orders.filter(o => o.balanceDue > 0 && o.status !== 'CANCELLED' && o.status !== 'HOLD').length;
  const overdueArCount = orders.filter(o => o.balanceDue > 0 && o.status !== 'CANCELLED' && o.status !== 'HOLD' && o.dueDate && o.dueDate < todayStr).length;

  // Active (undelivered) queue & 3-day upcoming due-date reminder
  const activeQueueOrders = orders.filter(o => o.status !== 'COMPLETED' && o.status !== 'CANCELLED');
  const dueSoonOrders = activeQueueOrders
    .filter(o => {
      const diff = getDaysUntilDue(o.dueDate);
      return diff !== null && diff <= 3;
    })
    .sort((a, b) => (getDaysUntilDue(a.dueDate) ?? 999) - (getDaysUntilDue(b.dueDate) ?? 999));

  const overdueQueueCount = dueSoonOrders.filter(o => (getDaysUntilDue(o.dueDate) ?? 99) < 0).length;
  const dueTodayQueueCount = dueSoonOrders.filter(o => getDaysUntilDue(o.dueDate) === 0).length;
  const dueWithin3DaysCount = dueSoonOrders.filter(o => {
    const d = getDaysUntilDue(o.dueDate);
    return d !== null && d >= 1 && d <= 3;
  }).length;

  // Filter & Sort orders (Active undelivered sorted by nearest due date; Completed always pushed to bottom)
  const sortActiveByUrgency = (a: CustomMadeOrder, b: CustomMadeOrder) => {
    const da = getDaysUntilDue(a.dueDate);
    const dbVal = getDaysUntilDue(b.dueDate);
    if (da !== null && dbVal !== null && da !== dbVal) return da - dbVal;
    if (da !== null && dbVal === null) return -1;
    if (da === null && dbVal !== null) return 1;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  };

  const filteredOrders = orders
    .filter(o => {
      if (statusFilter === 'AR') {
        if (o.balanceDue <= 0 || o.status === 'CANCELLED' || o.status === 'HOLD') return false;
      } else if (statusFilter === 'ACTIVE') {
        if (o.status === 'COMPLETED' || o.status === 'CANCELLED') return false;
      } else if (statusFilter === 'DUE_SOON') {
        if (o.status === 'COMPLETED' || o.status === 'CANCELLED') return false;
        const diff = getDaysUntilDue(o.dueDate);
        if (diff === null || diff > 3) return false;
      } else if (statusFilter !== 'ALL' && o.status !== statusFilter) {
        return false;
      }
      if (!searchTerm.trim()) return true;
      const q = searchTerm.trim().toLowerCase();
      return (
        o.orderNo.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerPhone.includes(q) ||
        o.itemDescription.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      const aDone = a.status === 'COMPLETED' ? 1 : 0;
      const bDone = b.status === 'COMPLETED' ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone; // คิวยังไม่ส่งมอบขึ้นด้านบน, เสร็จเรียบร้อยลงด้านล่างเสมอ
      if (aDone === 0) return sortActiveByUrgency(a, b);
      // Completed sorted newest delivered/created first
      const aTime = new Date(a.finalPaidAt || a.createdAt).getTime();
      const bTime = new Date(b.finalPaidAt || b.createdAt).getTime();
      return bTime - aTime;
    });

  const filteredActiveList = filteredOrders.filter(o => o.status !== 'COMPLETED');
  const filteredCompletedList = filteredOrders.filter(o => o.status === 'COMPLETED');

  // Status counts
  const activeQueueCount = activeQueueOrders.length;
  const holdCount = orders.filter(o => o.status === 'HOLD').length;
  const pendingCount = orders.filter(o => o.status === 'PENDING_PRODUCTION').length;
  const inProdCount = orders.filter(o => o.status === 'IN_PRODUCTION').length;
  const readyCount = orders.filter(o => o.status === 'READY_FOR_PICKUP').length;
  const completedCount = orders.filter(o => o.status === 'COMPLETED').length;

  // Quick Status Transition
  const handleUpdateStatus = async (orderId: string, newStatus: CustomMadeOrder['status']) => {
    const target = orders.find(o => o.id === orderId);
    if (!target) return;
    const updated: CustomMadeOrder = {
      ...target,
      status: newStatus,
      ...(newStatus === 'COMPLETED' && !target.finalPaidAt ? { finalPaidAt: new Date().toISOString() } : {})
    };
    await db.customOrders.put(updated);
    CloudSync.pushCustomOrder(updated);
    SoundEffects.playBeep();
    await loadOrders();
    if (onShiftUpdated) onShiftUpdated();
  };

  // Mark Paid Order as Delivered / Received by Customer (ตัดคิวออกจากคิวค้างและย้ายลงด้านล่าง)
  const handleMarkAsDelivered = async (order: CustomMadeOrder) => {
    const isShipping = order.deliveryMethod === 'SHIPPING_ADDRESS';
    const actionLabel = isShipping ? 'จัดส่งสินค้าให้ลูกค้าแล้ว' : 'ลูกค้ารับสินค้าแล้ว / ส่งมอบเรียบร้อย';
    const ok = confirm(
      `✅ ยืนยันสถานะ "${actionLabel}" ใช่หรือไม่?\n\n` +
      `• เลขที่สั่งตัด: ${order.orderNo}\n` +
      `• ลูกค้า: ${order.customerName}\n` +
      `• รายการ: ${order.itemDescription}\n\n` +
      `รายการนี้จะถูกติดแท็ก "✓ เสร็จเรียบร้อย (ส่งมอบแล้ว)" ตัดออกจากคิวคงค้าง และย้ายลงด้านล่างทันที`
    );
    if (!ok) return;

    const updated: CustomMadeOrder = {
      ...order,
      status: 'COMPLETED',
      finalPaidAt: order.finalPaidAt || new Date().toISOString()
    };
    await db.customOrders.put(updated);
    CloudSync.pushCustomOrder(updated);
    SoundEffects.playSuccess();
    await loadOrders();
    if (onShiftUpdated) onShiftUpdated();
  };

  // Undo Accidental Completion (ย้อนกลับเข้าคิวพร้อมรับ)
  const handleRevertCompleted = async (order: CustomMadeOrder) => {
    const ok = confirm(`ต้องการย้อนสถานะออเดอร์ ${order.orderNo} (${order.customerName}) กลับไปเป็น "พร้อมรับสินค้า" ในคิวงานหรือไม่?`);
    if (!ok) return;
    const updated: CustomMadeOrder = {
      ...order,
      status: 'READY_FOR_PICKUP'
    };
    await db.customOrders.put(updated);
    CloudSync.pushCustomOrder(updated);
    SoundEffects.playBeep();
    await loadOrders();
    if (onShiftUpdated) onShiftUpdated();
  };

  // Delete Custom Order & Revert Payments from Active/Past Shifts & Sales Ledger
  const handleConfirmDeleteOrder = async (order: CustomMadeOrder) => {
    setIsDeletingOrder(true);
    try {
      // 1. ค้นหาบิลขายที่เกี่ยวข้องใน db.orders ทั้งหมด
      const relatedOrders = await db.orders.filter(o => 
        o.localOrderId === `DEP-${order.orderNo}` ||
        o.localOrderId === `FULL-${order.orderNo}` ||
        o.localOrderId === `FIN-${order.orderNo}` ||
        Boolean(o.localOrderId && o.localOrderId.includes(order.orderNo)) ||
        Boolean(o.items && o.items.some((it: any) => it.barcode === order.orderNo || it.sku?.startsWith(order.orderNo)))
      ).toArray();

      let totalDeductedCash = 0;
      let totalDeductedPromptPay = 0;
      const deletedBillOrderIds: string[] = [];

      if (relatedOrders.length > 0) {
        for (const ord of relatedOrders) {
          deletedBillOrderIds.push(ord.id);
          if (ord.localOrderId) deletedBillOrderIds.push(ord.localOrderId);

          let ordCash = 0;
          let ordPromptPay = 0;
          if (ord.payments && ord.payments.length > 0) {
            for (const p of ord.payments) {
              if (p.method === 'CASH') ordCash += (p.amount || 0);
              else ordPromptPay += (p.amount || 0);
            }
          } else {
            if (ord.cashReceived && ord.cashReceived > 0) ordCash += (ord.netTotal || 0);
            else ordPromptPay += (ord.netTotal || 0);
          }

          totalDeductedCash += ordCash;
          totalDeductedPromptPay += ordPromptPay;

          if (ord.shiftId) {
            const shift = (activeShift && activeShift.id === ord.shiftId)
              ? activeShift
              : await db.shifts.get(ord.shiftId);
            
            if (shift) {
              const updatedShift: Shift = {
                ...shift,
                totalCashSales: Math.max(0, (shift.totalCashSales || 0) - ordCash),
                totalPromptPaySales: Math.max(0, (shift.totalPromptPaySales || 0) - ordPromptPay),
                totalTransactions: Math.max(0, (shift.totalTransactions || 0) - 1)
              };
              await db.shifts.put(updatedShift);
              CloudSync.pushShift(updatedShift).catch(() => {});
            }
          }

          // ลบบิลขายออกจากระบบในเครื่องและ Cloud
          await db.orders.delete(ord.id);
          CloudSync.deleteOrder(ord.id, ord.localOrderId).catch(() => {});
        }
      } else {
        // Fallback: หากไม่พบบิลใน db.orders แต่ order มีบันทึกมัดจำหรือยอดชำระไว้ และมีกะเปิดอยู่
        if (activeShift) {
          let depCash = 0;
          let depPromptPay = 0;
          if (order.depositAmount > 0) {
            if (order.depositPaymentMethod === 'CASH') depCash += order.depositAmount;
            else depPromptPay += order.depositAmount;
          }
          if ((order.finalPaidAmount || 0) > 0) {
            if (order.finalPaymentMethod === 'CASH') depCash += (order.finalPaidAmount || 0);
            else depPromptPay += (order.finalPaidAmount || 0);
          }

          if (depCash > 0 || depPromptPay > 0) {
            const updatedShift: Shift = {
              ...activeShift,
              totalCashSales: Math.max(0, (activeShift.totalCashSales || 0) - depCash),
              totalPromptPaySales: Math.max(0, (activeShift.totalPromptPaySales || 0) - depPromptPay),
              totalTransactions: Math.max(0, (activeShift.totalTransactions || 0) - 1)
            };
            await db.shifts.put(updatedShift);
            CloudSync.pushShift(updatedShift).catch(() => {});
            totalDeductedCash += depCash;
            totalDeductedPromptPay += depPromptPay;
          }
        }
      }

      // 2. ลบใบสั่งผลิตออกจากระบบในเครื่องและ Cloud
      await db.customOrders.delete(order.id);
      CloudSync.deleteCustomOrder(order.id, order.orderNo).catch(() => {});

      // 3. บันทึก Tombstone ใน StoreSettings
      const s = await db.settings.get('current_store_settings');
      if (s) {
        const nextDelCO = Array.from(new Set([...(s.deletedCustomOrderIds || []), order.id, order.orderNo]));
        const nextDelOrd = Array.from(new Set([...(s.deletedOrderIds || []), ...deletedBillOrderIds]));
        const updatedSettings: StoreSettings = {
          ...s,
          deletedCustomOrderIds: nextDelCO,
          deletedOrderIds: nextDelOrd,
          updatedAt: new Date().toISOString()
        };
        await db.settings.put(updatedSettings);
        CloudSync.pushStoreSettings(updatedSettings).catch(() => {});
      }

      SoundEffects.playSuccess();
      setOrderToDelete(null);
      await loadOrders();
      if (onShiftUpdated) onShiftUpdated();

      alert(`✅ ลบออเดอร์ ${order.orderNo} สำเร็จเรียบร้อย!\n` +
        (totalDeductedCash > 0 || totalDeductedPromptPay > 0
          ? `• หักเงินสดออกจากกะ: ฿${totalDeductedCash.toLocaleString()} บาท\n` +
            `• หักเงินโอน/พร้อมเพย์ออกจากกะ: ฿${totalDeductedPromptPay.toLocaleString()} บาท\n` +
            `• ปรับปรุงกะแคชเชียร์และลบบิลออกจากยอดขายรวมเรียบร้อย`
          : `• ไม่มียอดเงินที่ถูกบันทึกในกะ`));
    } catch (err: any) {
      console.error('Failed to delete custom order', err);
      alert(`เกิดข้อผิดพลาดในการลบ: ${err.message}`);
    } finally {
      setIsDeletingOrder(false);
    }
  };

  // Confirm Final Balance Settlement & Deliver Item
  const handleConfirmSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrderForSettlement) return;

    if (!activeShift) {
      alert('⚠️ ไม่สามารถรับชำระยอดคงเหลือหรือส่งมอบสินค้าได้!\nเนื่องจาก "ยังไม่ได้เปิดกะทำงาน"\n\nกรุณาเปิดกะก่อนรับเงิน เพื่อให้ระบบรวมยอดเงินเข้าลิ้นชักอย่างถูกต้อง');
      if (onOpenShiftRequired) onOpenShiftRequired();
      return;
    }

    const order = selectedOrderForSettlement;
    const balanceDue = order.balanceDue;
    const isCash = settlementPaymentMethod === 'CASH';

    setIsSubmittingSettlement(true);

    try {
      const cashierId = currentUser?.id || activeShift.cashierId;
      const cashierName = currentUser?.name || activeShift.cashierName;
      const shiftId = activeShift.id;

      // 1. Update Custom Order to COMPLETED
      const updatedOrder: CustomMadeOrder = {
        ...order,
        balanceDue: 0,
        status: 'COMPLETED',
        finalPaymentMethod: settlementPaymentMethod,
        finalPaidAmount: balanceDue,
        finalPaidAt: new Date().toISOString()
      };
      await db.customOrders.put(updatedOrder);
      CloudSync.pushCustomOrder(updatedOrder);

      // 2. Add collected balance to shift totals
      if (balanceDue > 0) {
        const updatedShift: Shift = {
          ...activeShift,
          totalCashSales: (activeShift.totalCashSales || 0) + (isCash ? balanceDue : 0),
          totalPromptPaySales: (activeShift.totalPromptPaySales || 0) + (!isCash ? balanceDue : 0),
          totalTransactions: (activeShift.totalTransactions || 0) + 1
        };
        await db.shifts.put(updatedShift);
        CloudSync.pushShift(updatedShift);
        if (onShiftUpdated) onShiftUpdated();

        // 3. Record order bill in db.orders for accounting and sales reports
        const settlementBill: Order = {
          id: `ord-fin-${Date.now()}`,
          localOrderId: `FIN-${order.orderNo}`,
          timestamp: new Date().toISOString(),
          cashierId,
          cashierName,
          shiftId,
          customerId: order.customerId,
          customerName: order.customerName,
          customerGender: order.customerGender,
          items: [{
            variantId: `custom-settle-${order.id}`,
            productName: `ชำระยอดคงเหลือรับสินค้า: ${order.itemDescription}`,
            sku: order.orderNo,
            attributes: {
              'ประเภท': order.categoryType || 'สั่งตัดพิเศษ',
              'ลูกค้า': order.customerName,
              'โทร': order.customerPhone,
              'ยอดสั่งผลิตเต็ม': `฿${order.totalPrice.toLocaleString()}`,
              'มัดจำที่จ่ายแล้ว': `฿${order.depositAmount.toLocaleString()}`,
              'สถานะ': 'ส่งมอบสินค้า & ชำระครบถ้วน 100%'
            },
            qty: order.qty,
            unitPrice: balanceDue,
            costPrice: 0,
            lineTotal: balanceDue
          }],
          subtotal: balanceDue,
          promoDiscount: 0,
          netTotal: balanceDue,
          payments: [{
            method: settlementPaymentMethod,
            amount: balanceDue
          }],
          cashReceived: isCash ? (parseFloat(cashTendered) || balanceDue) : undefined,
          changeGiven: isCash ? Math.max(0, (parseFloat(cashTendered) || balanceDue) - balanceDue) : 0,
          status: 'COMPLETED',
          isSynced: false
        };

        await db.orders.add(settlementBill);
        CloudSync.pushOrder(settlementBill);
      }

      SoundEffects.playSuccess();
      setSettlementSuccessOrder(updatedOrder);
      await loadOrders();
    } catch (err) {
      console.error('Failed to complete custom order settlement', err);
      alert('เกิดข้อผิดพลาดในการบันทึก กรุณาลองใหม่อีกครั้ง');
    } finally {
      setIsSubmittingSettlement(false);
    }
  };

  // Print Completed Work Order & Receipt (A4)
  const handlePrintCompletedA4 = (order: CustomMadeOrder) => {
    const isFem = order.customerGender === 'FEMALE';
    const meas = order.measurements || {};
    const orderBarcodeDataUrl = BarcodeGenerator.generateDataUrl(order.orderNo, { height: 40, showText: false });

    const measurementRows: string[] = [];
    if (meas.chest) measurementRows.push(`<tr><td>รอบอก</td><td class="bold">${meas.chest}</td></tr>`);
    if (meas.waist || meas.waistPants) measurementRows.push(`<tr><td>รอบเอว</td><td class="bold">${meas.waist || meas.waistPants}</td></tr>`);
    if (meas.hips || meas.hipsPants) measurementRows.push(`<tr><td>รอบสะโพก</td><td class="bold">${meas.hips || meas.hipsPants}</td></tr>`);
    if (meas.shoulder) measurementRows.push(`<tr><td>ไหล่กว้าง</td><td class="bold">${meas.shoulder}</td></tr>`);
    if (meas.shirtLength) measurementRows.push(`<tr><td>ความยาวเสื้อ</td><td class="bold">${meas.shirtLength}</td></tr>`);
    if (meas.armLength) measurementRows.push(`<tr><td>ความยาวแขน</td><td class="bold">${meas.armLength}</td></tr>`);
    if (meas.pantsLength) measurementRows.push(`<tr><td>ความยาวกางเกง</td><td class="bold">${meas.pantsLength}</td></tr>`);

    const printContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <title>ใบเสร็จรับเงิน & ส่งมอบสินค้า Haute Couture - ${order.orderNo}</title>
          <style>
            @page { size: A4 portrait; margin: 12mm 15mm; }
            * { box-sizing: border-box; }
            body { font-family: 'Sarabun', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 12px; line-height: 1.5; color: #1e293b; margin: 0; padding: 0; }
            .header-table { width: 100%; border-bottom: 2px solid #15803d; padding-bottom: 12px; margin-bottom: 15px; }
            .brand-title { font-size: 18px; font-weight: 800; color: #15803d; text-transform: uppercase; }
            .brand-sub { font-size: 10px; color: #64748b; margin-top: 1px; }
            .doc-title { font-size: 15px; font-weight: 800; color: #0f172a; text-align: right; }
            .doc-no { font-family: monospace; font-size: 12px; font-weight: bold; color: #15803d; text-align: right; }
            
            .info-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 14px; margin-bottom: 15px; }
            table.items-table { width: 100%; border-collapse: collapse; margin-bottom: 15px; }
            table.items-table th, table.items-table td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
            table.items-table th { background: #f1f5f9; font-weight: 700; color: #334155; }
            
            .paid-stamp { border: 3px solid #16a34a; color: #16a34a; font-size: 16px; font-weight: 900; text-transform: uppercase; padding: 6px 14px; border-radius: 8px; display: inline-block; transform: rotate(-5deg); margin-top: 5px; }
            .summary-table { width: 100%; border-collapse: collapse; font-size: 12px; }
            .summary-table td { padding: 5px 8px; }
            .total-row { border-top: 1.5px solid #0f172a; border-bottom: 2px solid #0f172a; font-size: 13px; }
            .signature-table { width: 100%; margin-top: 40px; border-collapse: collapse; }
            .signature-table td { width: 50%; text-align: center; vertical-align: bottom; }
            .sig-line { border-bottom: 1px solid #64748b; width: 80%; margin: 40px auto 6px auto; }
          </style>
        </head>
        <body>
          <table class="header-table">
            <tr>
              <td style="vertical-align: top;">
                <div class="brand-title">${settings?.storeName || 'KORAT CAT x เรือนโคราชเฉลิมวัฒนา'}</div>
                <div class="brand-sub">${settings?.subTitle || 'Haute Couture & Heritage Craft Boutique'}</div>
                <div style="font-size: 10.5px; color: #475569; margin-top: 3px;">
                  ที่อยู่: ${settings?.address || 'เรือนโคราชเฉลิมวัฒนา จ.นครราชสีมา'} | โทร: ${settings?.phone || '044-XXXXXX'}
                </div>
              </td>
              <td style="vertical-align: top; text-align: right;">
                <div class="doc-title">ใบเสร็จรับเงิน & ใบส่งมอบสินค้า</div>
                <div class="doc-title" style="font-size: 11px; font-weight: normal; color: #16a34a;">(COMPLETED ORDER RECEIPT)</div>
                <div class="doc-no">เลขที่: ${order.orderNo}</div>
                <div style="font-size: 11px; color: #64748b;">วันที่ส่งมอบ: ${new Date().toLocaleDateString('th-TH')}</div>
                <div style="margin-top: 4px; display: flex; justify-content: flex-end;">
                  <img src="${orderBarcodeDataUrl}" style="height: 36px; width: 140px; object-fit: contain;" alt="Order Barcode" />
                </div>
              </td>
            </tr>
          </table>

          <div class="info-box">
            <div style="display: flex; justify-content: space-between;">
              <div>
                <b>ลูกค้าผู้รับสินค้า:</b> ${order.customerName} (${order.customerPhone})<br>
                <b>การรับมอบ:</b> ${order.deliveryMethod === 'PICKUP_SHOP' ? 'รับสินค้าเรียบร้อยที่หน้าร้าน' : 'จัดส่งพัสดุ: ' + (order.shippingAddress || '')}
              </div>
              <div style="text-align: right;">
                <div class="paid-stamp">✓ ชำระครบถ้วน 100%</div>
              </div>
            </div>
          </div>

          <table class="items-table">
            <thead>
              <tr>
                <th style="width: 35px; text-align: center;">ลำดับ</th>
                <th>รายละเอียดสินค้าสั่งผลิต</th>
                <th style="width: 60px; text-align: center;">จำนวน</th>
                <th style="width: 100px; text-align: right;">รวมเงิน (บาท)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="text-align: center;">1</td>
                <td>
                  <div style="font-weight: 700; color: #0f172a;">${order.itemDescription}</div>
                  <div style="font-size: 10px; color: #64748b; margin-top: 2px;">ชนิดผ้า: ${order.fabricType || '-'} | นัดรับ: ${order.dueDate}</div>
                </td>
                <td style="text-align: center; font-weight: 700;">${order.qty} ชิ้น</td>
                <td style="text-align: right; font-weight: 700;">฿${order.totalPrice.toLocaleString()}</td>
              </tr>
            </tbody>
          </table>

          <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">
            <tr>
              <td style="width: 50%; vertical-align: top;">
                <div style="background: #f0fdf4; border: 1.5px solid #bbf7d0; border-radius: 8px; padding: 10px; font-size: 11px; color: #166534;">
                  <b>ประวัติการชำระเงิน:</b><br>
                  • เงินมัดจำ (50%): ฿${order.depositAmount.toLocaleString()} (${order.depositPaymentMethod === 'PROMPTPAY' ? 'พร้อมเพย์ QR' : 'เงินสด'})<br>
                  • ยอดคงเหลือวันรับของ: ฿${(order.finalPaidAmount ?? order.balanceDue).toLocaleString()} (${order.finalPaymentMethod === 'PROMPTPAY' ? 'พร้อมเพย์ QR' : 'เงินสด'})<br>
                  <b>สถานะ: ส่งมอบและชำระครบถ้วนสมบูรณ์แล้ว</b>
                </div>
              </td>
              <td style="width: 50%; vertical-align: top; padding-left: 20px;">
                <table class="summary-table">
                  <tr>
                    <td>ยอดรวมทั้งสิ้น (Total):</td>
                    <td style="text-align: right; font-weight: 700;">฿${order.totalPrice.toLocaleString()}</td>
                  </tr>
                  <tr style="color: #15803d;">
                    <td>มัดจำที่ชำระแล้ว:</td>
                    <td style="text-align: right; font-weight: 700;">฿${order.depositAmount.toLocaleString()}</td>
                  </tr>
                  <tr style="color: #15803d;">
                    <td>ชำระยอดคงเหลือวันรับของ:</td>
                    <td style="text-align: right; font-weight: 700;">฿${(order.finalPaidAmount ?? order.balanceDue).toLocaleString()}</td>
                  </tr>
                  <tr class="total-row" style="color: #15803d;">
                    <td style="font-weight: 800;">ยอดค้างชำระคงเหลือ (Balance Due):</td>
                    <td style="text-align: right; font-weight: 800;">฿0 (ครบถ้วน)</td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>

          <table class="signature-table">
            <tr>
              <td>
                <div class="sig-line"></div>
                <div style="font-weight: 700;">( ${order.staffName} )</div>
                <div style="font-size: 10px; color: #64748b;">พนักงานผู้ส่งมอบสินค้า / แคชเชียร์</div>
              </td>
              <td>
                <div class="sig-line"></div>
                <div style="font-weight: 700;">( ${order.customerName} )</div>
                <div style="font-size: 10px; color: #64748b;">ลูกค้าผู้รับสินค้า / ตรวจรับของเรียบร้อย</div>
              </td>
            </tr>
          </table>
        </body>
      </html>
    `;

    const w = window.open('', '_blank');
    if (w) {
      w.document.write(printContent);
      w.document.close();
      w.focus();
      setTimeout(() => w.print(), 350);
    }
  };

  // Generate A4 Work Order HTML
  const generateWorkOrderA4Html = (order: CustomMadeOrder) => {
    const isFem = order.customerGender === 'FEMALE';
    const itemsList: CustomOrderItem[] = order.items && order.items.length > 0 ? order.items : [{
      id: 'item-1',
      categoryType: order.categoryType || 'SHIRT',
      itemDescription: order.itemDescription,
      sizeMode: order.sizeMode || 'STANDARD',
      standardSize: order.standardSize,
      measurements: order.measurements,
      fabricType: order.fabricType,
      specialInstructions: order.specialInstructions,
      referenceImageUrl: order.referenceImageUrl,
      qty: order.qty,
      unitPrice: Math.round(order.totalPrice / (order.qty || 1)),
      lineTotal: order.totalPrice
    }];
    const firstCustomItem = itemsList.find(it => it.sizeMode === 'CUSTOM') || itemsList[0];
    const meas = firstCustomItem.measurements || order.measurements || {};
    const hasMeasurements = Boolean(
      meas.chest || meas.waist || meas.waistPants || meas.hips || meas.hipsPants ||
      meas.shoulder || meas.shirtLength || meas.armLength || meas.pantsLength ||
      meas.thigh || meas.crotch || meas.legOpening || meas.customDimension
    );

    const isHoldOrder = order.status === 'HOLD' || order.paymentType === 'HOLD';
    const printAmount = isHoldOrder
      ? (order.totalPrice > 0 ? order.totalPrice : 0)
      : (order.balanceDue > 0 ? order.balanceDue : (order.depositAmount > 0 ? order.depositAmount : order.totalPrice));
    const printPromptPayPayload = (!isHoldOrder && settings?.promptPayId && printAmount > 0)
      ? PromptPayService.generatePayload(settings.promptPayId, printAmount)
      : '';
    const printQrUrl = printPromptPayPayload
      ? PromptPayService.getQrImageUrl(printPromptPayPayload, 260)
      : '';

    const orderBarcodeDataUrl = BarcodeGenerator.generateDataUrl(order.orderNo, { height: 40, showText: false });

    // Generate Measurement rows - แยกสัดส่วนเสื้อ กับ กางเกง ออกจากกันอย่างชัดเจน ป้องกันการจำสลับ
    const shirtRows: string[] = [];
    const pantsRows: string[] = [];
    const otherRows: string[] = [];

    if (meas.chest) shirtRows.push(`<tr><td>รอบอก (Chest)</td><td class="bold">${meas.chest}</td></tr>`);
    if (meas.shirtLength) shirtRows.push(`<tr><td>ความยาวเสื้อ (Length)</td><td class="bold">${meas.shirtLength}</td></tr>`);
    if (meas.shoulder) shirtRows.push(`<tr><td>ไหล่กว้าง (Shoulder)</td><td class="bold">${meas.shoulder}</td></tr>`);
    if (meas.armLength) shirtRows.push(`<tr><td>ความยาวแขน (Arm Length)</td><td class="bold">${meas.armLength}</td></tr>`);
    if (meas.armHole) shirtRows.push(`<tr><td>รอบวงแขน/ต้นแขน (Armhole)</td><td class="bold">${meas.armHole}</td></tr>`);
    if (meas.waist) shirtRows.push(`<tr><td>รอบเอวเสื้อ (Shirt Waist)</td><td class="bold">${meas.waist}</td></tr>`);
    if (meas.neck) shirtRows.push(`<tr><td>รอบคอ (Neck)</td><td class="bold">${meas.neck}</td></tr>`);
    if (meas.wrist) shirtRows.push(`<tr><td>รอบปลายแขน/ข้อมือ (Wrist)</td><td class="bold">${meas.wrist}</td></tr>`);
    if (meas.hips) shirtRows.push(`<tr><td>สะโพก/ชายเสื้อ (Hips)</td><td class="bold">${meas.hips}</td></tr>`);

    if (meas.waistPants) pantsRows.push(`<tr><td>รอบเอวกางเกง (Pants Waist)</td><td class="bold">${meas.waistPants}</td></tr>`);
    if (meas.pantsLength) pantsRows.push(`<tr><td>ความยาวกางเกง (Length)</td><td class="bold">${meas.pantsLength}</td></tr>`);
    if (meas.hipsPants) pantsRows.push(`<tr><td>รอบสะโพกกางเกง (Hips)</td><td class="bold">${meas.hipsPants}</td></tr>`);
    if (meas.thigh) pantsRows.push(`<tr><td>รอบต้นขา (Thigh)</td><td class="bold">${meas.thigh}</td></tr>`);
    if (meas.crotch) pantsRows.push(`<tr><td>เป้ากางเกง (Crotch)</td><td class="bold">${meas.crotch}</td></tr>`);
    if (meas.legOpening) pantsRows.push(`<tr><td>ปลายขากางเกง (Leg Opening)</td><td class="bold">${meas.legOpening}</td></tr>`);

    if (meas.customDimension) otherRows.push(`<tr><td>มิติสัดส่วนพิเศษ</td><td class="bold">${meas.customDimension}</td></tr>`);

    return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8">
    <title>ใบสั่งผลิตและวัดตัว Haute Couture - ${order.orderNo}</title>
    <style>
      @page { size: A4 portrait; margin: 6mm 10mm; }
      * { box-sizing: border-box; }
      body { font-family: 'Sarabun', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 11px; line-height: 1.35; color: #1e293b; margin: 0; padding: 0; }
      @media print {
        html, body { height: 100%; max-height: 297mm; overflow: hidden; page-break-after: avoid; page-break-inside: avoid; }
      }
      .header-table { width: 100%; border-bottom: 2px solid #b45309; padding-bottom: 6px; margin-bottom: 8px; }
      .brand-title { font-size: 15px; font-weight: 800; color: #78350f; text-transform: uppercase; }
      .brand-sub { font-size: 9px; color: #64748b; margin-top: 1px; }
      .doc-title { font-size: 13px; font-weight: 800; color: #0f172a; text-align: right; }
      .doc-no { font-family: monospace; font-size: 11px; font-weight: bold; color: #b45309; text-align: right; }
      
      .info-grid { width: 100%; margin-bottom: 8px; }
      .info-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 6px 10px; font-size: 10.5px; }
      .info-box h4 { margin: 0 0 4px 0; font-size: 10px; color: #475569; text-transform: uppercase; border-bottom: 1px solid #e2e8f0; padding-bottom: 2px; }
      
      .tailoring-grid { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
      .tailoring-grid td { vertical-align: top; }

      .measurement-table { width: 100%; border-collapse: collapse; font-size: 10px; }
      .measurement-table th, .measurement-table td { border: 1px solid #cbd5e1; padding: 3px 6px; text-align: left; }
      .measurement-table th { background: #f1f5f9; font-weight: 700; color: #334155; }
      .bold { font-weight: bold; color: #b45309; }

      .mannequin-container { width: 100%; text-align: center; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 6px; padding: 4px; }
      .media-photo { max-height: 130px; width: 100%; object-fit: contain; border-radius: 4px; display: block; margin: 0 auto; }
      .media-caption { font-size: 9px; font-weight: 700; color: #475569; margin-top: 3px; border-top: 1px dashed #e2e8f0; padding-top: 2px; }
      
      table.items-table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
      table.items-table th, table.items-table td { border: 1px solid #cbd5e1; padding: 4px 6px; text-align: left; }
      table.items-table th { background: #f1f5f9; font-weight: 700; color: #334155; font-size: 10px; }
      
      .summary-table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
      .summary-table td { padding: 3px 6px; }
      .total-row { border-top: 1.5px solid #0f172a; border-bottom: 2px solid #0f172a; font-size: 11.5px; }

      .terms { font-size: 9px; color: #64748b; background: #fffbeb; border-left: 3px solid #f59e0b; padding: 5px 8px; margin-bottom: 8px; border-radius: 0 4px 4px 0; line-height: 1.3; }
      
      .signature-table { width: 100%; margin-top: 10px; border-collapse: collapse; }
      .signature-table td { width: 50%; text-align: center; vertical-align: bottom; padding: 0 15px; }
      .sig-line { border-bottom: 1px solid #64748b; width: 75%; margin: 22px auto 4px auto; }
      .size-badge { background: #fef3c7; color: #92400e; padding: 2px 6px; border-radius: 4px; font-weight: bold; border: 1px solid #fcd34d; font-size: 10px; }
      .tailoring-badge { background: #e0f2fe; color: #0369a1; padding: 2px 6px; border-radius: 4px; font-weight: bold; border: 1px solid #bae6fd; font-size: 10px; }
    </style>
  </head>
  <body>
    <table class="header-table">
      <tr>
        <td style="vertical-align: top;">
          <div class="brand-title">${settings?.storeName || 'KORAT CAT x เรือนโคราชเฉลิมวัฒนา'}</div>
          <div class="brand-sub">${settings?.subTitle || 'Haute Couture & Heritage Craft Boutique'}</div>
          <div style="font-size: 9.5px; color: #475569; margin-top: 2px;">
            ที่อยู่: ${settings?.address || 'เรือนโคราชเฉลิมวัฒนา จ.นครราชสีมา'} | โทร: ${settings?.phone || '044-XXXXXX'}
          </div>
        </td>
        <td style="vertical-align: top; text-align: right;">
          <div class="doc-title">ใบสั่งผลิต &amp; สัดส่วนสั่งตัดพิเศษ</div>
          <div class="doc-title" style="font-size: 10px; font-weight: normal; color: #64748b;">(CUSTOM TAILORING &amp; WORK ORDER)</div>
          <div class="doc-no">เลขที่: ${order.orderNo}</div>
          <div style="font-size: 10px; color: #64748b;">วันที่: ${new Date(order.createdAt).toLocaleDateString('th-TH')}</div>
          <div style="margin-top: 2px; display: flex; justify-content: flex-end;">
            <img src="${orderBarcodeDataUrl}" style="height: 32px; width: 130px; object-fit: contain;" alt="Order Barcode" />
          </div>
        </td>
      </tr>
    </table>

    <table class="info-grid">
      <tr>
        <td style="width: 50%; padding-right: 6px; vertical-align: top;">
          <div class="info-box">
            <h4>ข้อมูลลูกค้าผู้สั่ง</h4>
            <div><b>ชื่อ-นามสกุล:</b> ${order.customerName} (${GENDER_CONFIG[order.customerGender || 'FEMALE'].label})</div>
            <div><b>เบอร์โทรศัพท์:</b> ${order.customerPhone}</div>
            <div><b>การรับสินค้า:</b> ${order.deliveryMethod === 'PICKUP_SHOP' ? 'มารับเองที่หน้าร้าน (เรือนโคราชเฉลิมวัฒนา)' : 'จัดส่งพัสดุตามที่อยู่'}</div>
            ${order.shippingAddress ? `<div><b>ที่อยู่จัดส่ง:</b> ${order.shippingAddress}</div>` : ''}
          </div>
        </td>
        <td style="width: 50%; padding-left: 6px; vertical-align: top;">
          <div class="info-box">
            <h4>ข้อมูลการผลิตและการนัดหมาย</h4>
            <div><b>ผู้ออกใบสั่ง:</b> ${order.staffName} (สาขาหน้าร้าน)</div>
            <div><b>กำหนดส่งมอบ / นัดรับ:</b> <span style="font-size: 11.5px; font-weight: 800; color: #b45309;">${order.dueDate ? `${new Date(order.dueDate).toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' })} (${order.dueDate.split('-').reverse().join('/')})` : '-'}</span></div>
            <div><b>ประเภทสินค้า:</b> ${CATEGORY_OPTIONS.find(c => c.id === order.categoryType)?.label || 'สั่งตัดพิเศษ'}</div>
            <div><b>สถานะการชำระเงิน:</b> ${isHoldOrder ? '⏸️ พักบิลไว้ก่อน (รอสรุปราคา / ยังไม่คิดเงิน)' : (order.depositPaymentMethod === 'PROMPTPAY' ? 'สแกนโอน PromptPay QR' : 'เงินสด')}</div>
          </div>
        </td>
      </tr>
    </table>

    ${order.orderType === 'TEAM' && order.teamMembers && order.teamMembers.length > 0 ? `
      <!-- TEAM WORK ORDER VIEW -->
      <div style="background: #f0fdf4; border: 1.5px solid #10b981; border-radius: 6px; padding: 6px 10px; margin-bottom: 8px;">
        <div style="font-size: 13px; font-weight: 800; color: #065f46;">
          👥 คำสั่งผลิตและวัดตัวแบบเป็นทีม / องค์กร: ${order.teamName || order.itemDescription}
        </div>
        <div style="font-size: 10px; color: #047857; margin-top: 2px;">
          ผู้ประสานงานหลัก: <b>${order.customerName}</b> | โทร: <b>${order.customerPhone}</b> | สมาชิก: <b>${order.teamMembers.length} ท่าน</b> | รวมทั้งสิ้น: <b>${order.qty} ตัว</b>
        </div>
      </div>

      <table class="items-table" style="margin-bottom: 10px; width: 100%;">
        <thead>
          <tr>
            <th style="width: 28px; text-align: center;">#</th>
            <th style="width: 140px;">ชื่อลูกค้า / สมาชิก</th>
            <th style="width: 90px;">เบอร์โทร</th>
            <th style="width: 48px; text-align: center;">รูปวัดตัว</th>
            <th>สัดส่วนวัดตัว / หมายเหตุ</th>
            <th style="width: 45px; text-align: center;">จำนวน</th>
            <th style="width: 70px; text-align: right;">ราคา/ตัว</th>
            <th style="width: 80px; text-align: right;">รวมเงิน</th>
          </tr>
        </thead>
        <tbody>
          ${order.teamMembers.map((m, idx) => `
            <tr>
              <td style="text-align: center; font-weight: bold; vertical-align: middle;">${idx + 1}</td>
              <td style="font-weight: 700; color: #0f172a; vertical-align: middle;">${m.name}</td>
              <td style="font-family: monospace; font-size: 9.5px; vertical-align: middle;">${m.phone || '-'}</td>
              <td style="text-align: center; padding: 2px; vertical-align: middle;">
                ${m.photoUrl ? `<img src="${m.photoUrl}" style="width: 32px; height: 32px; object-fit: cover; border-radius: 3px; border: 1px solid #cbd5e1;" />` : '<span style="color: #94a3b8; font-size: 8px;">-</span>'}
              </td>
              <td style="font-size: 9.5px; color: #334155; vertical-align: middle;">${m.notes || '-'}</td>
              <td style="text-align: center; font-weight: bold; vertical-align: middle;">${m.qty}</td>
              <td style="text-align: right; font-family: monospace; vertical-align: middle;">฿${m.unitPrice.toLocaleString()}</td>
              <td style="text-align: right; font-weight: 700; font-family: monospace; vertical-align: middle;">฿${m.lineTotal.toLocaleString()}</td>
            </tr>
          `).join('')}
        </tbody>
        <tfoot>
          <tr style="background: #f8fafc; font-weight: bold; border-top: 1.5px solid #0f172a;">
            <td colspan="5" style="text-align: right; padding: 4px 8px; font-size: 10px;">ยอดรวมสมาชิกทั้งทีม: ${order.teamMembers.length} ท่าน</td>
            <td style="text-align: center; font-size: 10.5px;">${order.qty} ตัว</td>
            <td></td>
            <td style="text-align: right; padding: 4px 8px; font-size: 11px; color: #b45309;">฿${order.totalPrice.toLocaleString()}</td>
          </tr>
        </tfoot>
      </table>
    ` : `
    <!-- TAILORING MEASUREMENTS & SPECIFICATIONS -->
    <table class="tailoring-grid">
      <tr>
        ${hasMeasurements ? `
          <!-- กรณีมีสัดส่วนวัดตัวเฉพาะบุคคล: แสดงตารางสัดส่วนด้านซ้าย (แยกเสื้อ/กางเกง) และหุ่นจำลองด้านขวา -->
          <td style="width: 54%; padding-right: 8px; vertical-align: top;">
            <div style="font-weight: 700; font-size: 10.5px; margin-bottom: 4px; color: #0f172a;">
              📐 ตารางสัดส่วนการวัดตัว (Body Measurements):
            </div>

            ${shirtRows.length > 0 && pantsRows.length > 0 ? `
              <!-- แสดงแยกตารางเสื้อ และ กางเกง ออกจากกันอย่างชัดเจน ป้องกันจำสลับ -->
              <table class="measurement-table" style="margin-bottom: 5px;">
                <thead>
                  <tr style="background: #fef3c7; color: #92400e;">
                    <th colspan="2" style="padding: 2.5px 6px; font-weight: 800; font-size: 10px; border: 1px solid #fcd34d;">
                      👔 สัดส่วนเสื้อ / ท่อนบน (SHIRT)
                    </th>
                  </tr>
                  <tr><th style="width: 55%;">จุดวัดสัดส่วน</th><th>ขนาดที่วัดได้</th></tr>
                </thead>
                <tbody>
                  ${shirtRows.join('')}
                </tbody>
              </table>

              <table class="measurement-table" style="margin-bottom: 4px;">
                <thead>
                  <tr style="background: #ecfdf5; color: #065f46;">
                    <th colspan="2" style="padding: 2.5px 6px; font-weight: 800; font-size: 10px; border: 1px solid #a7f3d0;">
                      👖 สัดส่วนกางเกง / ท่อนล่าง (PANTS)
                    </th>
                  </tr>
                  <tr><th style="width: 55%;">จุดวัดสัดส่วน</th><th>ขนาดที่วัดได้</th></tr>
                </thead>
                <tbody>
                  ${pantsRows.join('')}
                </tbody>
              </table>
            ` : shirtRows.length > 0 ? `
              <table class="measurement-table" style="margin-bottom: 4px;">
                <thead>
                  <tr style="background: #fef3c7; color: #92400e;">
                    <th colspan="2" style="padding: 2.5px 6px; font-weight: 800; font-size: 10px; border: 1px solid #fcd34d;">
                      👔 สัดส่วนเสื้อ / ท่อนบน (SHIRT)
                    </th>
                  </tr>
                  <tr><th style="width: 55%;">จุดวัดสัดส่วน</th><th>ขนาดที่วัดได้</th></tr>
                </thead>
                <tbody>
                  ${shirtRows.join('')}
                </tbody>
              </table>
            ` : pantsRows.length > 0 ? `
              <table class="measurement-table" style="margin-bottom: 4px;">
                <thead>
                  <tr style="background: #ecfdf5; color: #065f46;">
                    <th colspan="2" style="padding: 2.5px 6px; font-weight: 800; font-size: 10px; border: 1px solid #a7f3d0;">
                      👖 สัดส่วนกางเกง / ท่อนล่าง (PANTS)
                    </th>
                  </tr>
                  <tr><th style="width: 55%;">จุดวัดสัดส่วน</th><th>ขนาดที่วัดได้</th></tr>
                </thead>
                <tbody>
                  ${pantsRows.join('')}
                </tbody>
              </table>
            ` : ''}

            ${otherRows.length > 0 ? `
              <table class="measurement-table" style="margin-top: 4px;">
                <thead>
                  <tr><th>จุดวัดสัดส่วนพิเศษ</th><th>ขนาด</th></tr>
                </thead>
                <tbody>
                  ${otherRows.join('')}
                </tbody>
              </table>
            ` : ''}

            <div style="margin-top: 5px; font-size: 9.5px;">
              ${order.fabricType ? `<div><b>ชนิดผ้า:</b> ${order.fabricType}</div>` : ''}
              ${order.specialInstructions ? `<div><b>เทคนิค/ตำแหน่งปัก:</b> ${order.specialInstructions}</div>` : ''}
            </div>
          </td>

          <td style="width: 46%; text-align: center; vertical-align: top;">
            <div style="font-weight: 700; font-size: 10.5px; margin-bottom: 4px; color: #0f172a; text-align: left;">
              ${order.referenceImageUrl 
                ? '🎨 ภาพตัวอย่าง &amp; หุ่นสัดส่วน:' 
                : `📐 หุ่นจำลองสัดส่วนวัดตัว (${isFem ? 'สตรี' : 'บุรุษ'}):`}
            </div>

            ${order.referenceImageUrl ? `
              <table style="width: 100%; border-collapse: collapse;">
                <tr>
                  <td style="width: 48%; vertical-align: top; padding-right: 4px;">
                    <div class="mannequin-container" style="padding: 4px; min-height: 140px; display: flex; flex-direction: column; justify-content: space-between;">
                      <img src="${order.referenceImageUrl}" alt="Mockup" class="media-photo" style="max-height: 115px;" />
                      <div class="media-caption">ภาพแบบอ้างอิง / ลายผ้า</div>
                    </div>
                  </td>
                  <td style="width: 52%; vertical-align: top; padding-left: 4px;">
                    <div class="mannequin-container" style="padding: 4px; min-height: 140px;">
                      <div style="font-size: 9.5px; font-weight: bold; color: #334155; margin-bottom: 2px; border-bottom: 1px dashed #e2e8f0; padding-bottom: 2px;">
                        ${isFem ? '👩 หุ่นสตรี (FEMALE)' : '👨 หุ่นบุรุษ (MALE)'}
                      </div>
                      ${renderMannequinSvgHtml(order.customerGender || 'FEMALE', order.categoryType || 'SHIRT', order.measurements || {}, true)}
                    </div>
                  </td>
                </tr>
              </table>
            ` : `
              <div class="mannequin-container" style="padding: 4px;">
                <div style="font-size: 10px; font-weight: bold; color: #334155; margin-bottom: 2px;">
                  ${isFem ? '👩 หุ่นสตรี (FEMALE)' : '👨 หุ่นบุรุษ (MALE)'} - ${order.categoryType === 'PANTS' ? 'สัดส่วนกางเกง' : 'สัดส่วนเสื้อ/สูท'}
                </div>
                <div style="width: 100%; display: flex; justify-content: center; align-items: center;">
                  ${renderMannequinSvgHtml(order.customerGender || 'FEMALE', order.categoryType || 'SHIRT', order.measurements || {}, true)}
                </div>
              </div>
            `}
          </td>
        ` : `
          <!-- กรณีสั่งตัดไซส์มาตรฐาน (ไม่มีข้อมูลวัดตัว): ไม่แสดงหุ่นจำลอง เพื่อให้จัดหน้า A4 ได้พอดี 1 แผ่น -->
          <td style="width: 50%; padding-right: 8px; vertical-align: top;">
            <div class="info-box" style="height: 100%;">
              <h4>รายละเอียดผ้าและเทคนิคการตัดเย็บ</h4>
              <div><b>รูปแบบไซส์:</b> ไซส์มาตรฐานสำเร็จรูป</div>
              ${order.fabricType ? `<div><b>ชนิดผ้า / วัสดุ:</b> ${order.fabricType}</div>` : ''}
              ${order.specialInstructions ? `<div><b>เทคนิคพิเศษ / ตำแหน่งปัก:</b> ${order.specialInstructions}</div>` : ''}
              ${order.notes ? `<div><b>หมายเหตุเพิ่มเติม:</b> ${order.notes}</div>` : ''}
            </div>
          </td>
          <td style="width: 50%; padding-left: 8px; vertical-align: top;">
            <div class="info-box" style="background: #ffffff; border: 1.5px solid #cbd5e1; height: 100%;">
              <div style="font-size: 10.5px; font-weight: 800; color: #0f172a; margin-bottom: 4px; border-bottom: 1px dashed #cbd5e1; padding-bottom: 3px;">
                👕 สเปกงานไซส์มาตรฐานสำเร็จรูป (Standard Size Specification)
              </div>
              <div style="display: flex; align-items: center; gap: 8px; margin: 6px 0;">
                <span style="background: #b45309; color: #ffffff; font-size: 12px; font-weight: 900; padding: 2px 10px; border-radius: 5px;">
                  ไซส์: ${firstCustomItem.standardSize || order.standardSize || 'Free Size'}
                </span>
                <span style="font-size: 10px; color: #64748b;">(ทรงสำเร็จรูปมาตรฐาน ไม่ต้องใช้ข้อมูลวัดตัว)</span>
              </div>
              ${order.referenceImageUrl ? `
                <div style="margin-top: 4px; text-align: center;">
                  <img src="${order.referenceImageUrl}" alt="Mockup" style="max-height: 100px; max-width: 100%; object-fit: contain; border-radius: 4px; border: 1px solid #cbd5e1;" />
                  <div style="font-size: 8.5px; color: #64748b; margin-top: 1px;">ภาพแบบอ้างอิง / ลายผ้า</div>
                </div>
              ` : `
                <div style="font-size: 9.5px; color: #64748b; line-height: 1.35; margin-top: 3px;">
                  ผลิตตามแพทเทิร์นไซส์มาตรฐานห้องเสื้อ KORAT CAT x เรือนโคราชเฉลิมวัฒนา ตรวจสอบขนาดก่อนตัดเย็บจริง
                </div>
              `}
            </div>
          </td>
        `}
      </tr>
    </table>

    <!-- ITEMS & PRICE SUMMARY -->
    <table class="items-table">
      <thead>
        <tr>
          <th style="width: 35px; text-align: center;">ลำดับ</th>
          <th>รายละเอียดงานสั่งผลิต</th>
          <th style="width: 120px; text-align: center;">ไซส์ / รูปแบบ</th>
          <th style="width: 60px; text-align: center;">จำนวน</th>
          <th style="width: 90px; text-align: right;">ราคาต่อหน่วย</th>
          <th style="width: 100px; text-align: right;">รวมเงิน (บาท)</th>
        </tr>
      </thead>
      <tbody>
        ${itemsList.map((item, idx) => `
          <tr>
            <td style="text-align: center; font-weight: bold; vertical-align: top;">${idx + 1}</td>
            <td style="vertical-align: top;">
              <div style="font-weight: 700; color: #0f172a;">${item.itemDescription || 'สั่งตัดพิเศษ'}</div>
              <div style="font-size: 10px; color: #64748b; margin-top: 1px;">
                ${item.fabricType ? `ผ้า: <b>${item.fabricType}</b> ` : ''}
                ${item.specialInstructions ? `| ปัก/เทคนิค: <i>${item.specialInstructions}</i>` : ''}
              </div>
            </td>
            <td style="text-align: center; vertical-align: top;">
              ${item.sizeMode === 'STANDARD' ? `
                <span class="size-badge">ไซส์: ${item.standardSize || 'Free Size'}</span>
              ` : `
                <span class="tailoring-badge">📐 วัดตัวตัดเฉพาะ</span>
              `}
            </td>
            <td style="text-align: center; font-weight: 700; vertical-align: top;">${item.qty || 1} ชิ้น</td>
            <td style="text-align: right; vertical-align: top;">฿${(item.unitPrice || 0).toLocaleString()}</td>
            <td style="text-align: right; font-weight: 700; vertical-align: top;">฿${(item.lineTotal || 0).toLocaleString()}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
    `}

    <table style="width: 100%; border-collapse: collapse; margin-bottom: 15px;">
      <tr>
        <td style="width: 52%; vertical-align: middle; padding-right: 15px;">
          ${isHoldOrder ? `
            <div style="background: #eef2ff; border: 1.5px dashed #6366f1; border-radius: 8px; padding: 10px 12px; font-size: 10.5px; color: #312e81;">
              <div style="font-weight: 800; font-size: 11px; margin-bottom: 3px;">⏸️ พักบิลไว้ก่อน / รอสรุปราคา (HOLD)</div>
              <div>• บันทึกข้อมูลการวัดตัวและรายละเอียดเรียบร้อยแล้ว</div>
              <div>• ยังไม่มีการรับชำระเงิน (สามารถแจ้งราคาและรับชำระภายหลังได้)</div>
            </div>
          ` : printQrUrl ? `
            <div style="background: #f8fafc; border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; display: flex; align-items: center; gap: 12px;">
              <img src="${printQrUrl}" style="width: 90px; height: 90px; object-fit: contain; border-radius: 6px; border: 1px solid #cbd5e1; background: #ffffff; padding: 3px;" alt="PromptPay QR" />
              <div style="flex: 1;">
                <div style="font-weight: 800; font-size: 11px; color: #0f172a;">📱 สแกนชำระเงินผ่าน PromptPay QR</div>
                <div style="font-size: 10px; color: #475569; margin-top: 2px;">
                  ${order.balanceDue > 0 
                    ? `ยอดค้างชำระคงเหลือวันรับของ: <b style="color: #b91c1c; font-size: 11.5px;">฿${order.balanceDue.toLocaleString()}</b>`
                    : `ยอดชำระแล้ว: <b style="color: #15803d; font-size: 11.5px;">฿${order.depositAmount.toLocaleString()}</b>`}
                </div>
                <div style="font-size: 9.5px; color: #64748b; font-family: monospace; margin-top: 2px;">
                  พร้อมเพย์: <b>${settings?.promptPayId || '-'}</b> (${settings?.storeName || 'KORAT CAT'})
                </div>
                <div style="font-size: 8.5px; color: #94a3b8; margin-top: 2px; line-height: 1.3;">
                  * สแกนผ่าน Mobile Banking ได้ทุกธนาคาร ลูกค้าสามารถนำใบนี้มาสแกนจ่ายยอดคงเหลือในวันรับสินค้าได้ทันที
                </div>
              </div>
            </div>
          ` : `
            <div style="background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 8px; padding: 10px; font-size: 10.5px; color: #64748b;">
              <b>ช่องทางชำระเงิน:</b> ${order.depositPaymentMethod === 'PROMPTPAY' ? 'สแกนโอน PromptPay QR' : 'เงินสด'}
            </div>
          `}
        </td>
        <td style="width: 48%; vertical-align: top;">
          <table class="summary-table">
            <tr>
              <td>ยอดรวมทั้งสิ้น (Total):</td>
              <td style="text-align: right; font-weight: 700;">${order.totalPrice > 0 ? `฿${order.totalPrice.toLocaleString()}` : '<span style="color:#4f46e5;">รอสรุปราคา</span>'}</td>
            </tr>
            <tr style="color: ${isHoldOrder ? '#4f46e5' : '#15803d'};">
              <td><b>${isHoldOrder ? '⏸️ พักบิลไว้ (ยังไม่คิดเงิน):' : order.balanceDue <= 0 ? '✓ ชำระเต็มจำนวนแล้ว (100%):' : 'เงินมัดจำที่ชำระแล้ว:'}</b></td>
              <td style="text-align: right; font-weight: 700;">฿${order.depositAmount.toLocaleString()}</td>
            </tr>
            <tr class="total-row" style="color: ${isHoldOrder ? '#4f46e5' : order.balanceDue <= 0 ? '#15803d' : '#b91c1c'};">
              <td style="font-weight: 700;">ยอดค้างชำระคงเหลือ (Balance Due):</td>
              <td style="text-align: right; font-weight: 800;">
                ${isHoldOrder
                  ? (order.totalPrice > 0 ? `฿${order.totalPrice.toLocaleString()} (รอชำระ)` : 'รอสรุปราคา')
                  : (order.balanceDue <= 0 ? '฿0 (ชำระครบถ้วน)' : `฿${order.balanceDue.toLocaleString()}`)}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>

    <div class="terms">
      <b>เงื่อนไขการบริการงานสั่งตัด (Terms of Service):</b><br>
      1. กรุณานำใบสั่งผลิตนี้ หรือภาพถ่ายบาร์โค้ดมาแสดงเมื่อติดต่อรับสินค้าที่หน้าร้าน<br>
      2. กำหนดการรับสินค้าอาจมีการปรับเปลี่ยนเล็กน้อยตามความประณีตของงานช่างศิลป์ ทางร้านจะติดต่อแจ้งล่วงหน้า<br>
      3. สามารถสแกนชำระเงินส่วนที่เหลือผ่าน QR Code บนเอกสารนี้ล่วงหน้าได้ หรือชำระที่เคาน์เตอร์ในวันรับมอบสินค้า
    </div>

    <table class="signature-table">
      <tr>
        <td>
          <div class="sig-line"></div>
          <div style="font-weight: 700;">( ${order.staffName} )</div>
          <div style="font-size: 10px; color: #64748b;">พนักงานผู้รับงานสั่งผลิต</div>
        </td>
        <td>
          <div class="sig-line"></div>
          <div style="font-weight: 700;">( ${order.customerName} )</div>
          <div style="font-size: 10px; color: #64748b;">ลูกค้าผู้สั่งผลิต / ตรวจสอบสัดส่วน</div>
        </td>
      </tr>
    </table>
  </body>
</html>`;
  };

  const handleDownloadWorkOrderA4 = (order: CustomMadeOrder) => {
    try {
      const htmlContent = generateWorkOrderA4Html(order);
      const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ใบสั่งผลิต-${order.orderNo}.html`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Download work order error:', err);
      alert('ไม่สามารถดาวน์โหลดไฟล์ได้');
    }
  };

  const handlePrintWorkOrderA4 = (order: CustomMadeOrder) => {
    const htmlContent = generateWorkOrderA4Html(order);
    const w = window.open('', '_blank');
    if (w) {
      w.document.write(htmlContent);
      w.document.close();
      w.focus();
      setTimeout(() => w.print(), 350);
    } else {
      let iframe = document.getElementById('print-workorder-iframe') as HTMLIFrameElement;
      if (!iframe) {
        iframe = document.createElement('iframe');
        iframe.id = 'print-workorder-iframe';
        iframe.style.position = 'fixed';
        iframe.style.right = '0';
        iframe.style.bottom = '0';
        iframe.style.width = '0px';
        iframe.style.height = '0px';
        iframe.style.border = 'none';
        document.body.appendChild(iframe);
      }
      const doc = iframe.contentWindow?.document;
      if (doc) {
        doc.open();
        doc.write(htmlContent);
        doc.close();
        iframe.contentWindow?.focus();
        setTimeout(() => {
          iframe.contentWindow?.print();
        }, 500);
      }
    }
  };

  const generateTailorPhotoSheetsHtml = (order: CustomMadeOrder, specificMemberId?: string) => {
    const members = (order.teamMembers && order.teamMembers.length > 0)
      ? (specificMemberId ? order.teamMembers.filter(m => m.id === specificMemberId) : order.teamMembers)
      : [];

    if (members.length === 0) {
      return `<html><body><h3 style="font-family: sans-serif; text-align: center; padding: 40px;">ไม่พบข้อมูลสมาชิกในทีม</h3></body></html>`;
    }

    return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8">
    <title>ใบงานวัดตัวช่างตัดเย็บ (รายบุคคล) - ${order.orderNo}</title>
    <style>
      @page { size: A4 portrait; margin: 8mm 12mm; }
      * { box-sizing: border-box; }
      body { font-family: 'Sarabun', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 12px; line-height: 1.4; color: #1e293b; margin: 0; padding: 0; }
      .sheet-page { min-height: 275mm; max-height: 285mm; display: flex; flex-direction: column; justify-content: space-between; page-break-after: always; padding-bottom: 5mm; }
      .sheet-page:last-child { page-break-after: avoid; }
      
      .top-header { border-bottom: 2.5px solid #065f46; padding-bottom: 8px; margin-bottom: 10px; display: flex; justify-content: space-between; align-items: flex-start; }
      .brand-title { font-size: 16px; font-weight: 900; color: #065f46; text-transform: uppercase; }
      .brand-sub { font-size: 10px; color: #64748b; }
      .doc-badge { background: #ecfdf5; color: #065f46; border: 1.5px solid #10b981; padding: 4px 10px; border-radius: 8px; font-weight: 800; font-size: 12px; display: inline-block; }
      
      .member-box { background: #f8fafc; border: 1.5px solid #cbd5e1; border-radius: 10px; padding: 10px 14px; margin-bottom: 12px; }
      .member-grid { display: grid; grid-template-columns: 2fr 1fr; gap: 10px; }
      
      .photo-container { flex: 1; min-height: 180mm; max-height: 200mm; background: #ffffff; border: 2px dashed #94a3b8; border-radius: 12px; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 8px; text-align: center; overflow: hidden; }
      .tailor-photo { max-height: 195mm; max-width: 100%; object-fit: contain; margin: 0 auto; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.08); }
      
      .tailor-signoff { border-top: 1.5px solid #e2e8f0; padding-top: 8px; margin-top: 10px; display: flex; justify-content: space-between; font-size: 11px; color: #475569; }
      .sign-box { border-bottom: 1px dotted #94a3b8; width: 140px; display: inline-block; margin-left: 6px; }
    </style>
  </head>
  <body>
    ${members.map((m, idx) => `
      <div class="sheet-page">
        <div>
          <!-- Header -->
          <div class="top-header">
            <div>
              <div class="brand-title">${settings?.storeName || 'KORAT CAT x เรือนโคราชเฉลิมวัฒนา'}</div>
              <div class="brand-sub">${settings?.subTitle || 'Haute Couture & Heritage Craft Boutique'} | โทร: ${settings?.phone || '044-XXXXXX'}</div>
              <div style="font-size: 11px; color: #475569; margin-top: 2px;">
                👥 ทีม/หน่วยงาน: <b style="color: #0f172a; font-size: 12px;">${order.teamName || order.itemDescription}</b>
              </div>
            </div>
            <div style="text-align: right;">
              <div class="doc-badge">✂️ ใบงานช่างตัดเย็บ (ภาพใหญ่รายบุคคล)</div>
              <div style="font-size: 11px; font-weight: bold; font-family: monospace; color: #065f46; margin-top: 3px;">
                เลขที่: ${order.orderNo} | ลำดับที่: #${idx + 1} / ${members.length}
              </div>
              <div style="font-size: 10px; color: #64748b;">
                วันนัดรับสินค้า: <b style="color: #b45309;">${order.dueDate || '-'}</b>
              </div>
            </div>
          </div>

          <!-- Member Details Box -->
          <div class="member-box">
            <div class="member-grid">
              <div>
                <div style="font-size: 15px; font-weight: 800; color: #0f172a;">
                  👤 ชื่อลูกค้า: ${m.name}
                </div>
                <div style="font-size: 12px; color: #475569; margin-top: 2px;">
                  📞 เบอร์โทรศัพท์: <span style="font-family: monospace; font-weight: bold;">${m.phone || '-'}</span>
                  &nbsp;|&nbsp; ผู้ประสานงาน: ${order.customerName} (${order.customerPhone})
                </div>
                <div style="font-size: 12.5px; font-weight: bold; color: #b45309; margin-top: 4px; background: #fffbeb; padding: 4px 8px; border-radius: 6px; border: 1px solid #fde68a;">
                  📐 ขนาดสัดส่วน / หมายเหตุช่าง: ${m.notes || 'ดูรายละเอียดจากภาพด้านล่าง'}
                </div>
              </div>
              <div style="text-align: right; border-left: 1px solid #e2e8f0; padding-left: 12px;">
                <div style="font-size: 12px; color: #64748b;">จำนวนสั่งตัด:</div>
                <div style="font-size: 20px; font-weight: 900; color: #065f46; font-family: monospace;">
                  ${m.qty} <span style="font-size: 12px; font-weight: normal;">ตัว</span>
                </div>
                <div style="font-size: 11px; font-family: monospace; color: #64748b;">
                  ฿${(m.lineTotal || (m.qty * m.unitPrice)).toLocaleString()} บาท
                </div>
              </div>
            </div>
          </div>

          <!-- Large Measurement Photo -->
          <div class="photo-container">
            ${m.photoUrl ? `
              <img src="${m.photoUrl}" alt="Customer Measurement Photo" class="tailor-photo" />
            ` : `
              <div style="color: #94a3b8; font-size: 13px; font-weight: bold;">
                📷 ไม่มีภาพถ่ายแนบสำหรับสมาชิกท่านนี้<br>
                <span style="font-size: 11px; font-weight: normal; color: #cbd5e1;">(โปรดดูข้อมูลสัดส่วนที่ระบุด้านบน)</span>
              </div>
            `}
          </div>
        </div>

        <!-- Tailor Signoff Footer -->
        <div class="tailor-signoff">
          <div>ช่างผู้ตัดเย็บ: <span class="sign-box"></span></div>
          <div>วันที่ตัดเย็บเสร็จ: <span class="sign-box"></span></div>
          <div>ตรวจรับคุณภาพ QC: <span class="sign-box" style="width: 80px;">[  ] ผ่าน</span></div>
        </div>
      </div>
    `).join('')}
  </body>
</html>`;
  };

  const handlePrintTailorPhotoSheets = (order: CustomMadeOrder, specificMemberId?: string) => {
    const htmlContent = generateTailorPhotoSheetsHtml(order, specificMemberId);
    const w = window.open('', '_blank');
    if (w) {
      w.document.write(htmlContent);
      w.document.close();
      w.focus();
      setTimeout(() => w.print(), 350);
    } else {
      let iframe = document.getElementById('print-workorder-iframe') as HTMLIFrameElement;
      if (!iframe) {
        iframe = document.createElement('iframe');
        iframe.id = 'print-workorder-iframe';
        iframe.style.position = 'fixed';
        iframe.style.right = '0';
        iframe.style.bottom = '0';
        iframe.style.width = '0px';
        iframe.style.height = '0px';
        iframe.style.border = 'none';
        document.body.appendChild(iframe);
      }
      const doc = iframe.contentWindow?.document;
      if (doc) {
        doc.open();
        doc.write(htmlContent);
        doc.close();
        iframe.contentWindow?.focus();
        setTimeout(() => iframe.contentWindow?.print(), 500);
      }
    }
  };

  const handleSwitchViewMode = (mode: 'LIST' | 'CARD') => {
    setViewMode(mode);
    try {
      localStorage.setItem('pos_custom_queue_view', mode);
    } catch {}
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto select-none">
      <div className="bg-slate-50 border border-slate-200 rounded-3xl shadow-2xl max-w-6xl w-full overflow-hidden text-slate-900 my-auto flex flex-col max-h-[92dvh]">
        
        {/* Compact Calm Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-white flex-shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
              <Scissors className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-extrabold text-sm sm:text-base text-slate-900 text-balance">
                  คิวงานสั่งตัด &amp; ส่งมอบสินค้า
                </h3>
                <span className="text-[11px] bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-0.5 rounded-full font-bold tabular-nums">
                  ค้างส่งมอบ {activeQueueCount}
                </span>
                {completedCount > 0 && (
                  <span className="text-[11px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 rounded-full font-bold tabular-nums">
                    เสร็จแล้ว {completedCount}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 truncate">
                เรียงตามวันนัดรับใกล้ที่สุดขึ้นก่อน • สแกนบาร์โค้ดใบ A4 เพื่อค้นหาได้ทันที
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* View Mode Switcher (LIST vs CARD) */}
            <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-bold">
              <button
                type="button"
                onClick={() => handleSwitchViewMode('LIST')}
                className={`px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition duration-150 ${
                  viewMode === 'LIST'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
                title="แสดงแบบรายการแถวแนวนอน (เห็นหลายคิวพร้อมกัน อ่านง่าย)"
              >
                <List className="w-3.5 h-3.5" />
                <span>รายการ</span>
              </button>
              <button
                type="button"
                onClick={() => handleSwitchViewMode('CARD')}
                className={`px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition duration-150 ${
                  viewMode === 'CARD'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
                title="แสดงแบบการ์ด 2 คอลัมน์"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>การ์ด</span>
              </button>
            </div>

            {onOpenNewCustomOrder && (
              <button
                type="button"
                onClick={() => {
                  handleClose();
                  onOpenNewCustomOrder();
                }}
                className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition duration-150 flex items-center gap-1.5 shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>ออกใบสั่งตัดใหม่</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleClose}
              aria-label="ปิดหน้าต่าง"
              title="ปิดหน้าต่าง"
              className="w-9 h-9 flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition duration-150"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Unified Compact Search + Quick Alert Pills + Wrapped Filter Bar */}
        <div className="px-5 py-3 bg-white border-b border-slate-200 space-y-2.5 flex-shrink-0">
          {/* Row 1: Search + Compact Clickable Alert Chips */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="relative w-full lg:w-80">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                autoFocus
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="สแกนบาร์โค้ดใบ A4 / ค้นหาชื่อลูกค้า, เบอร์โทร..."
                className="w-full pl-9 pr-8 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  aria-label="ล้างคำค้นหา"
                  className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700 p-0.5 text-xs"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Compact KPI Alert Chips (Replaces 2 giant permanent banners!) */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {dueSoonOrders.length > 0 && (
                <button
                  type="button"
                  onClick={() => setStatusFilter(statusFilter === 'DUE_SOON' ? 'ALL' : 'DUE_SOON')}
                  className={`px-3 py-1.5 rounded-xl font-bold inline-flex items-center gap-1.5 border transition duration-150 tabular-nums ${
                    statusFilter === 'DUE_SOON'
                      ? 'bg-orange-600 text-white border-orange-600 shadow-xs'
                      : 'bg-orange-50 text-orange-800 border-orange-200 hover:bg-orange-100'
                  }`}
                >
                  <Bell className="w-3.5 h-3.5" />
                  <span>ใกล้นัด ≤3 วัน: {dueSoonOrders.length} คิว</span>
                  {overdueQueueCount > 0 && (
                    <span className={`px-1.5 py-0.2 rounded-md text-[10.5px] font-extrabold ${
                      statusFilter === 'DUE_SOON' ? 'bg-white/20 text-white' : 'bg-rose-600 text-white'
                    }`}>
                      เลยกำหนด {overdueQueueCount}
                    </span>
                  )}
                </button>
              )}

              {totalArAmount > 0 && (
                <button
                  type="button"
                  onClick={() => setStatusFilter(statusFilter === 'AR' ? 'ALL' : 'AR')}
                  className={`px-3 py-1.5 rounded-xl font-bold inline-flex items-center gap-1.5 border transition duration-150 tabular-nums ${
                    statusFilter === 'AR'
                      ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                      : 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
                  }`}
                >
                  <DollarSign className="w-3.5 h-3.5" />
                  <span>ค้างชำระ (AR): ฿{totalArAmount.toLocaleString()}</span>
                  <span className={`text-[10.5px] ${statusFilter === 'AR' ? 'text-rose-100' : 'text-rose-600'}`}>
                    ({totalArCount} ใบ)
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Row 2: Clean Wrapped Status Filter Pills (Never clips off screen!) */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {[
              { id: 'ALL', label: 'ทั้งหมด', count: orders.length },
              { id: 'ACTIVE', label: 'ยังไม่ส่งมอบ', count: activeQueueCount },
              { id: 'HOLD', label: 'พักไว้ / รอราคา', count: holdCount },
              { id: 'PENDING_PRODUCTION', label: 'รอดำเนินการ', count: pendingCount },
              { id: 'IN_PRODUCTION', label: 'กำลังตัดเย็บ', count: inProdCount },
              { id: 'READY_FOR_PICKUP', label: 'พร้อมรับสินค้า', count: readyCount },
              { id: 'COMPLETED', label: 'ส่งมอบแล้ว', count: completedCount }
            ].map(tab => {
              const isSelected = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id as any)}
                  className={`px-3 py-1.5 rounded-xl font-bold transition duration-150 inline-flex items-center gap-1.5 border ${
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className={`text-[10.5px] font-mono px-1.5 py-0.2 rounded-full tabular-nums ${
                    isSelected ? 'bg-white/20 text-white' : 'bg-slate-200/80 text-slate-600'
                  }`}>
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Content Body (Now gets ~75% of modal viewport!) */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4">

          {/* Collapsible Urgent Follow-Up Drawer (Inside scroll area so it never blocks screen space) */}
          {dueSoonOrders.length > 0 && statusFilter !== 'COMPLETED' && (
            <div className="bg-white border border-orange-200 rounded-2xl overflow-hidden shadow-2xs">
              <button
                type="button"
                onClick={() => setShowUrgentList(prev => !prev)}
                className="w-full px-4 py-2.5 bg-orange-50/70 hover:bg-orange-50 flex flex-wrap items-center justify-between gap-2 text-xs transition duration-150"
              >
                <div className="flex flex-wrap items-center gap-2 text-slate-800">
                  <Bell className="w-4 h-4 text-orange-600 shrink-0" />
                  <span className="font-bold">คิวใกล้นัดรับล่วงหน้า 3 วัน (เร่งติดตามช่าง):</span>
                  {overdueQueueCount > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 font-bold text-[11px] tabular-nums">
                      เกินกำหนด {overdueQueueCount}
                    </span>
                  )}
                  {dueTodayQueueCount > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 font-bold text-[11px] tabular-nums">
                      นัดรับวันนี้ {dueTodayQueueCount}
                    </span>
                  )}
                  {dueWithin3DaysCount > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-orange-100 text-orange-800 font-bold text-[11px] tabular-nums">
                      อีก 1–3 วัน {dueWithin3DaysCount}
                    </span>
                  )}
                </div>
                <span className="text-[11px] font-bold text-orange-700 inline-flex items-center gap-1">
                  <span>{showUrgentList ? 'ซ่อนรายชื่อ' : 'ดูรายชื่อเร่งด่วน'}</span>
                  {showUrgentList ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </span>
              </button>

              {showUrgentList && (
                <div className="p-3 bg-white border-t border-orange-100 flex flex-wrap gap-2">
                  {dueSoonOrders.map(uo => {
                    const diff = getDaysUntilDue(uo.dueDate) ?? 0;
                    const dueLabel = uo.dueDate
                      ? new Date(uo.dueDate).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })
                      : '-';
                    return (
                      <button
                        key={uo.id}
                        type="button"
                        onClick={() => setSearchTerm(uo.orderNo)}
                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition duration-150 inline-flex items-center gap-1.5 ${
                          diff < 0
                            ? 'bg-rose-50 text-rose-900 border-rose-200 hover:bg-rose-100'
                            : diff === 0
                            ? 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                            : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                        }`}
                        title="คลิกเพื่อกรองหาคิวนี้ทันที"
                      >
                        <span className="font-mono font-bold text-slate-700">{uo.orderNo}</span>
                        <span className="font-bold">{uo.customerName}</span>
                        <span className="text-slate-500">• {dueLabel}</span>
                        <span className={`px-1.5 py-0.2 rounded font-mono font-bold text-[10px] ${
                          diff < 0 ? 'bg-rose-600 text-white' : diff === 0 ? 'bg-amber-600 text-white' : 'bg-orange-200 text-orange-900'
                        }`}>
                          {diff < 0 ? `เลย ${Math.abs(diff)} วัน` : diff === 0 ? 'วันนี้' : `อีก ${diff} วัน`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {filteredOrders.length === 0 ? (
            <div className="py-16 text-center text-slate-500 bg-white rounded-2xl border border-dashed border-slate-300 space-y-2.5">
              <Scissors className="w-10 h-10 mx-auto text-slate-300" />
              <h4 className="text-sm font-bold text-slate-700">ไม่พบรายการสั่งตัดตามเงื่อนไขที่เลือก</h4>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                ลองเปลี่ยนตัวกรองด้านบน สแกนบาร์โค้ดใบ A4 หรือคลิกปุ่ม "ออกใบสั่งตัดใหม่"
              </p>
            </div>
          ) : (() => {
            const getOrderVisualState = (order: CustomMadeOrder) => {
              const isHold = order.status === 'HOLD' || order.paymentType === 'HOLD';
              const isCompleted = order.status === 'COMPLETED';
              const isPaidFull = !isHold && ((order.totalPrice > 0 && order.balanceDue <= 0) || isCompleted);
              const isReady = order.status === 'READY_FOR_PICKUP';
              const isInProd = order.status === 'IN_PRODUCTION';
              const isShipping = order.deliveryMethod === 'SHIPPING_ADDRESS';
              const daysUntilDue = getDaysUntilDue(order.dueDate);
              const isOverdue = !isCompleted && daysUntilDue !== null && daysUntilDue < 0;
              const isDueToday = !isCompleted && daysUntilDue === 0;
              const isDueWithin3Days = !isCompleted && daysUntilDue !== null && daysUntilDue >= 1 && daysUntilDue <= 3;

              const accentBorder = isCompleted
                ? 'border-l-emerald-500'
                : isOverdue
                ? 'border-l-rose-500'
                : isDueToday || isDueWithin3Days
                ? 'border-l-orange-500'
                : isHold
                ? 'border-l-indigo-500'
                : isReady
                ? 'border-l-purple-500'
                : isInProd
                ? 'border-l-sky-500'
                : 'border-l-amber-500';

              const statusBadgeClass = isCompleted
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : isHold
                ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                : isReady
                ? 'bg-purple-50 text-purple-700 border-purple-200'
                : isInProd
                ? 'bg-sky-50 text-sky-700 border-sky-200'
                : 'bg-amber-50 text-amber-800 border-amber-200';

              const statusLabel = isCompleted
                ? 'ส่งมอบแล้ว'
                : isHold
                ? 'พักไว้ / รอราคา'
                : isReady
                ? 'พร้อมรับสินค้า'
                : isInProd
                ? 'กำลังตัดเย็บ'
                : 'รอดำเนินการ';

              const dueShortText = order.dueDate
                ? new Date(order.dueDate).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' })
                : 'ยังไม่ระบุ';

              const openReceipt = () => {
                setReceiptOrder(order);
                setReceiptPhase(
                  isHold
                    ? 'HOLD'
                    : isCompleted
                    ? 'FINAL_PICKUP'
                    : order.paymentType === 'FULL' || (order.totalPrice > 0 && order.depositAmount >= order.totalPrice)
                    ? 'FULL'
                    : 'DEPOSIT'
                );
                setIsReceiptModalOpen(true);
              };

              const openSettlement = () => {
                setSelectedOrderForSettlement(order);
                setSettlementSuccessOrder(null);
                setSettlementPaymentMethod('PROMPTPAY');
                setCashTendered(order.balanceDue.toString());
              };

              return {
                isHold,
                isCompleted,
                isPaidFull,
                isReady,
                isInProd,
                isShipping,
                daysUntilDue,
                isOverdue,
                isDueToday,
                isDueWithin3Days,
                accentBorder,
                statusBadgeClass,
                statusLabel,
                dueShortText,
                openReceipt,
                openSettlement
              };
            };

            // VIEW 1: Clean Scannable Horizontal Row (LIST) — Fits 5–7 queues per screen effortlessly!
            const renderOrderRow = (order: CustomMadeOrder) => {
              const v = getOrderVisualState(order);
              return (
                <div
                  key={order.id}
                  className={`bg-white border border-slate-200 border-l-4 ${v.accentBorder} rounded-2xl px-4 py-3.5 shadow-2xs hover:border-slate-300 transition duration-150 ${
                    v.isCompleted ? 'opacity-85 bg-slate-50/70' : ''
                  }`}
                >
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
                    {/* Col 1: Due Date & Urgency (2 cols) */}
                    <div className="lg:col-span-2 flex lg:flex-col items-center lg:items-start justify-between gap-1.5 border-b lg:border-b-0 lg:border-r border-slate-100 pb-2 lg:pb-0 lg:pr-3">
                      <div>
                        <div className="text-[10.5px] font-semibold text-slate-400">วันนัดรับ</div>
                        <div className="text-sm font-extrabold text-slate-900 font-mono tabular-nums flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{v.dueShortText}</span>
                        </div>
                      </div>
                      {v.isCompleted ? (
                        <span className="px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-emerald-100 text-emerald-800">
                          ส่งมอบแล้ว
                        </span>
                      ) : v.isOverdue ? (
                        <span className="px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-rose-100 text-rose-800 tabular-nums">
                          เลยกำหนด {Math.abs(v.daysUntilDue!)} วัน
                        </span>
                      ) : v.isDueToday ? (
                        <span className="px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-amber-100 text-amber-900">
                          ครบกำหนดวันนี้
                        </span>
                      ) : v.isDueWithin3Days ? (
                        <span className="px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-orange-100 text-orange-800 tabular-nums">
                          อีก {v.daysUntilDue} วัน (ตามช่าง)
                        </span>
                      ) : v.daysUntilDue !== null ? (
                        <span className="text-[11px] text-slate-500 tabular-nums">
                          อีก {v.daysUntilDue} วัน
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-400">ยังไม่กำหนดวัน</span>
                      )}
                    </div>

                    {/* Col 2: Customer, Order No & Item Summary (5 cols) */}
                    <div className="lg:col-span-5 min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="font-extrabold text-sm text-slate-900">{order.customerName}</span>
                        <a
                          href={`tel:${order.customerPhone}`}
                          className="text-xs font-mono text-slate-500 hover:text-amber-700 inline-flex items-center gap-1 tabular-nums"
                        >
                          <Phone className="w-3 h-3 text-slate-400" />
                          <span>{order.customerPhone}</span>
                        </a>
                        <span className={`text-[10.5px] px-2 py-0.5 rounded-full font-bold border ${v.statusBadgeClass}`}>
                          {v.statusLabel}
                        </span>
                        {(order.orderType === 'TEAM' || (order.teamMembers && order.teamMembers.length > 0)) && (
                          <span className="text-[10.5px] px-2 py-0.5 rounded-full font-bold bg-teal-50 text-teal-700 border border-teal-200 inline-flex items-center gap-1">
                            <Users className="w-3 h-3" />
                            <span>ทีม {order.teamMembers?.length || 0} คน</span>
                          </span>
                        )}
                      </div>

                      <div className="text-xs font-semibold text-slate-700 truncate">
                        {order.itemDescription}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500">
                        <span className="font-mono text-slate-500">{order.orderNo}</span>
                        <span>• {order.qty} ชิ้น</span>
                        {order.sizeMode === 'STANDARD' && (
                          <span className="font-mono font-semibold text-slate-700">
                            ไซส์ {order.standardSize || 'Free'}
                          </span>
                        )}
                        <span>• {v.isShipping ? 'ส่งพัสดุ' : 'รับหน้าร้าน'}</span>
                        <span className="text-slate-400">• โดย {order.staffName}</span>
                      </div>
                    </div>

                    {/* Col 3: Payment Summary (2 cols) */}
                    <div className="lg:col-span-2 flex lg:flex-col items-center lg:items-end justify-between lg:justify-center gap-0.5 border-t lg:border-t-0 border-slate-100 pt-2 lg:pt-0">
                      {v.isHold ? (
                        <>
                          <span className="text-xs font-bold text-indigo-700">พักไว้ / รอคิดเงิน</span>
                          <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                            {order.totalPrice > 0 ? `ยอดประเมิน ฿${order.totalPrice.toLocaleString()}` : 'ยังไม่ระบุราคา'}
                          </span>
                        </>
                      ) : v.isPaidFull ? (
                        <>
                          <span className="text-sm font-extrabold text-emerald-700 font-mono tabular-nums">
                            ✓ ฿{order.totalPrice.toLocaleString()}
                          </span>
                          <span className="text-[11px] text-emerald-600 font-semibold">
                            ชำระครบ ({order.depositPaymentMethod === 'PROMPTPAY' ? 'PromptPay' : 'เงินสด'})
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="text-sm font-extrabold text-rose-700 font-mono tabular-nums">
                            ค้าง ฿{order.balanceDue.toLocaleString()}
                          </span>
                          <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                            รวม ฿{order.totalPrice.toLocaleString()} (มัดจำ ฿{order.depositAmount.toLocaleString()})
                          </span>
                        </>
                      )}
                    </div>

                    {/* Col 4: Status & Primary Action (3 cols) */}
                    <div className="lg:col-span-3 flex flex-col gap-1.5 items-stretch lg:items-end">
                      {/* Primary CTA */}
                      <div className="flex items-center gap-1.5 w-full">
                        {v.isHold ? (
                          <button
                            type="button"
                            onClick={() => handleStartEditOrder(order, 'DEPOSIT')}
                            className="flex-1 py-2 px-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition duration-150"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            <span>ใส่ราคา &amp; รับชำระ</span>
                          </button>
                        ) : order.balanceDue > 0 ? (
                          <button
                            type="button"
                            onClick={v.openSettlement}
                            className="flex-1 py-2 px-3 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition duration-150 tabular-nums"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            <span>ชำระ ฿{order.balanceDue.toLocaleString()} &amp; ส่งมอบ</span>
                          </button>
                        ) : !v.isCompleted ? (
                          <button
                            type="button"
                            onClick={() => handleMarkAsDelivered(order)}
                            className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition duration-150"
                          >
                            <PackageCheck className="w-4 h-4" />
                            <span>{v.isShipping ? 'ยืนยันจัดส่งแล้ว' : 'ยืนยันส่งมอบแล้ว'}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handlePrintCompletedA4(order)}
                            className="flex-1 py-2 px-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition duration-150"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>พิมพ์ใบส่งมอบ A4</span>
                          </button>
                        )}
                      </div>

                      {/* Quiet Utility Action Row (Status step + Icon tools) */}
                      <div className="flex flex-wrap items-center justify-between lg:justify-end gap-1 w-full">
                        {!v.isHold && !v.isCompleted && (
                          <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[10.5px] font-bold mr-auto lg:mr-1">
                            <button
                              type="button"
                              onClick={() => handleUpdateStatus(order.id, 'IN_PRODUCTION')}
                              className={`px-2 py-1 rounded-md transition duration-150 ${
                                v.isInProd ? 'bg-sky-600 text-white' : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              กำลังเย็บ
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateStatus(order.id, 'READY_FOR_PICKUP')}
                              className={`px-2 py-1 rounded-md transition duration-150 ${
                                v.isReady ? 'bg-purple-600 text-white' : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              พร้อมรับ
                            </button>
                          </div>
                        )}

                        {v.isCompleted && (
                          <button
                            type="button"
                            onClick={() => handleRevertCompleted(order)}
                            className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg text-[10.5px] font-bold inline-flex items-center gap-1 mr-auto lg:mr-1 transition duration-150"
                            title="ย้อนสถานะกลับเข้าคิวพร้อมรับ"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>ย้อนคิว</span>
                          </button>
                        )}

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewingMeasurementOrder(order)}
                            aria-label="ดูสัดส่วนวัดตัว"
                            title="ดูสัดส่วนวัดตัว & หุ่นจำลอง"
                            className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg transition duration-150"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStartEditOrder(order)}
                            aria-label="แก้ไขใบสั่งตัด"
                            title="แก้ไขรายละเอียด / ราคา / วันนัดรับ"
                            className="p-1.5 bg-slate-100 hover:bg-sky-100 text-slate-600 hover:text-sky-700 rounded-lg transition duration-150"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePrintWorkOrderA4(order)}
                            aria-label="พิมพ์ใบสั่งตัด A4"
                            title="พิมพ์ใบสั่งตัด (A4)"
                            className="px-2 py-1 bg-slate-100 hover:bg-amber-100 text-slate-700 hover:text-amber-800 rounded-lg text-[10.5px] font-bold inline-flex items-center gap-1 transition duration-150"
                          >
                            <Printer className="w-3 h-3" />
                            <span>A4</span>
                          </button>
                          <button
                            type="button"
                            onClick={v.openReceipt}
                            aria-label="พิมพ์สลิปใบเสร็จ"
                            title="พิมพ์สลิปใบเสร็จ (58/80mm)"
                            className="px-2 py-1 bg-slate-100 hover:bg-sky-100 text-slate-700 hover:text-sky-800 rounded-lg text-[10.5px] font-bold inline-flex items-center gap-1 transition duration-150"
                          >
                            <FileText className="w-3 h-3" />
                            <span>สลิป</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadWorkOrderA4(order)}
                            aria-label="ดาวน์โหลดใบ A4"
                            title="ดาวน์โหลดไฟล์ใบสั่งตัด"
                            className="p-1.5 bg-slate-100 hover:bg-emerald-100 text-slate-600 hover:text-emerald-700 rounded-lg transition duration-150"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setOrderToDelete(order)}
                            aria-label="ลบใบสั่งตัด"
                            title="ลบใบสั่งตัดนี้"
                            className="p-1.5 bg-slate-100 hover:bg-rose-100 text-slate-500 hover:text-rose-700 rounded-lg transition duration-150"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            };

            // VIEW 2: Clean Airy White Card (CARD) — Calm, legible, zero dark neon clutter!
            const renderOrderCard = (order: CustomMadeOrder) => {
              const v = getOrderVisualState(order);
              return (
                <div
                  key={order.id}
                  className={`bg-white rounded-2xl border border-slate-200 border-l-4 ${v.accentBorder} p-4 shadow-2xs flex flex-col justify-between gap-3 transition duration-150 hover:border-slate-300 ${
                    v.isCompleted ? 'opacity-85 bg-slate-50/70' : ''
                  }`}
                >
                  {/* Card Top: Customer + Due Date */}
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-extrabold text-sm text-slate-900 truncate">
                            {order.customerName}
                          </span>
                          <span className={`text-[10.5px] px-2 py-0.5 rounded-full font-bold border ${v.statusBadgeClass}`}>
                            {v.statusLabel}
                          </span>
                          {(order.orderType === 'TEAM' || (order.teamMembers && order.teamMembers.length > 0)) && (
                            <span className="text-[10.5px] px-2 py-0.5 rounded-full font-bold bg-teal-50 text-teal-700 border border-teal-200 inline-flex items-center gap-1">
                              <Users className="w-3 h-3" />
                              <span>ทีม {order.teamMembers?.length || 0} คน</span>
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500 mt-0.5">
                          <span className="font-mono">{order.orderNo}</span>
                          <span>•</span>
                          <a href={`tel:${order.customerPhone}`} className="font-mono hover:text-amber-700 tabular-nums">
                            {order.customerPhone}
                          </a>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-xs font-extrabold font-mono text-slate-900 tabular-nums">
                          นัดรับ {v.dueShortText}
                        </div>
                        {v.isCompleted ? (
                          <span className="text-[10.5px] text-emerald-700 font-bold">✓ ส่งมอบแล้ว</span>
                        ) : v.isOverdue ? (
                          <span className="text-[10.5px] text-rose-700 font-bold tabular-nums">
                            เลยกำหนด {Math.abs(v.daysUntilDue!)} วัน
                          </span>
                        ) : v.isDueToday ? (
                          <span className="text-[10.5px] text-amber-700 font-bold">ครบกำหนดวันนี้</span>
                        ) : v.isDueWithin3Days ? (
                          <span className="text-[10.5px] text-orange-700 font-bold tabular-nums">
                            อีก {v.daysUntilDue} วัน (ตามช่าง)
                          </span>
                        ) : v.daysUntilDue !== null ? (
                          <span className="text-[10.5px] text-slate-400 tabular-nums">อีก {v.daysUntilDue} วัน</span>
                        ) : null}
                      </div>
                    </div>

                    {/* Item & Delivery Box (Soft neutral surface) */}
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 flex items-start gap-2.5">
                      {order.referenceImageUrl ? (
                        <img
                          src={order.referenceImageUrl}
                          alt="แบบอ้างอิง"
                          className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-amber-600 shrink-0">
                          <Scissors className="w-4 h-4" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="font-bold text-slate-900 text-xs truncate">
                          {order.itemDescription}
                        </div>
                        <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-1.5">
                          <span>{order.qty} ชิ้น</span>
                          {order.fabricType && <span>• ผ้า: {order.fabricType}</span>}
                          {order.sizeMode === 'STANDARD' && (
                            <span className="bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.2 rounded font-mono font-bold text-[10px]">
                              ไซส์ {order.standardSize || 'Free'}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {v.isShipping ? `จัดส่งพัสดุ: ${order.shippingAddress || '-'}` : 'รับสินค้าหน้าร้าน'} • โดย {order.staffName}
                        </div>
                      </div>
                    </div>

                    {/* Clean Single-Row Financial Strip */}
                    <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 text-xs">
                      <div className="text-slate-600">
                        {v.isHold ? (
                          <span className="font-bold text-indigo-700">พักบิลไว้รอสรุปราคา</span>
                        ) : v.isPaidFull ? (
                          <span className="font-bold text-emerald-700">
                            ✓ ชำระครบ 100% ({order.depositPaymentMethod === 'PROMPTPAY' ? 'PromptPay' : 'เงินสด'})
                          </span>
                        ) : (
                          <span>
                            รวม <b className="font-mono text-slate-800 tabular-nums">฿{order.totalPrice.toLocaleString()}</b> • มัดจำ{' '}
                            <b className="font-mono text-emerald-700 tabular-nums">฿{order.depositAmount.toLocaleString()}</b>
                          </span>
                        )}
                      </div>
                      <div className="font-mono font-extrabold text-sm tabular-nums shrink-0">
                        {v.isHold ? (
                          <span className="text-indigo-700">
                            {order.totalPrice > 0 ? `฿${order.totalPrice.toLocaleString()}` : '-'}
                          </span>
                        ) : v.isPaidFull ? (
                          <span className="text-emerald-700">฿{order.totalPrice.toLocaleString()}</span>
                        ) : (
                          <span className="text-rose-700">ค้าง ฿{order.balanceDue.toLocaleString()}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Card Footer: Status Step + Clean Actions */}
                  <div className="pt-2.5 border-t border-slate-100 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      {!v.isHold && !v.isCompleted ? (
                        <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[11px] font-bold">
                          <button
                            type="button"
                            onClick={() => handleUpdateStatus(order.id, 'IN_PRODUCTION')}
                            className={`px-2.5 py-1 rounded-md transition duration-150 ${
                              v.isInProd ? 'bg-sky-600 text-white' : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            กำลังตัดเย็บ
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateStatus(order.id, 'READY_FOR_PICKUP')}
                            className={`px-2.5 py-1 rounded-md transition duration-150 ${
                              v.isReady ? 'bg-purple-600 text-white' : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            พร้อมรับ
                          </button>
                        </div>
                      ) : v.isCompleted ? (
                        <button
                          type="button"
                          onClick={() => handleRevertCompleted(order)}
                          className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition duration-150"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>ย้อนเข้าคิว</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-indigo-600 font-semibold">รอคิดเงินเข้ากะ</span>
                      )}

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setViewingMeasurementOrder(order)}
                          aria-label="ดูสัดส่วนวัดตัว"
                          title="ดูสัดส่วนวัดตัว"
                          className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg transition duration-150"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartEditOrder(order)}
                          aria-label="แก้ไขใบสั่งตัด"
                          title="แก้ไขรายละเอียด / ราคา / วันนัดรับ"
                          className="p-1.5 bg-slate-100 hover:bg-sky-100 text-slate-600 hover:text-sky-700 rounded-lg transition duration-150"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePrintWorkOrderA4(order)}
                          className="px-2 py-1 bg-slate-100 hover:bg-amber-100 text-slate-700 hover:text-amber-800 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition duration-150"
                          title="พิมพ์ใบสั่งตัด A4"
                        >
                          <Printer className="w-3 h-3" />
                          <span>A4</span>
                        </button>
                        <button
                          type="button"
                          onClick={v.openReceipt}
                          className="px-2 py-1 bg-slate-100 hover:bg-sky-100 text-slate-700 hover:text-sky-800 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition duration-150"
                          title="พิมพ์สลิปใบเสร็จ"
                        >
                          <FileText className="w-3 h-3" />
                          <span>สลิป</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadWorkOrderA4(order)}
                          aria-label="ดาวน์โหลด A4"
                          title="บันทึกไฟล์ A4"
                          className="p-1.5 bg-slate-100 hover:bg-emerald-100 text-slate-600 hover:text-emerald-700 rounded-lg transition duration-150"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setOrderToDelete(order)}
                          aria-label="ลบใบสั่งตัด"
                          title="ลบใบสั่งตัดนี้"
                          className="p-1.5 bg-slate-100 hover:bg-rose-100 text-slate-500 hover:text-rose-700 rounded-lg transition duration-150"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Single Primary Action */}
                    <div className="flex items-center gap-2">
                      {v.isHold ? (
                        <button
                          type="button"
                          onClick={() => handleStartEditOrder(order, 'DEPOSIT')}
                          className="flex-1 py-2 px-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition duration-150"
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                          <span>ใส่ราคา &amp; รับชำระเข้ากะ</span>
                        </button>
                      ) : order.balanceDue > 0 ? (
                        <button
                          type="button"
                          onClick={v.openSettlement}
                          className="flex-1 py-2 px-3 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition duration-150 tabular-nums"
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                          <span>รับชำระยอดคงเหลือ (฿{order.balanceDue.toLocaleString()}) &amp; ส่งมอบ</span>
                        </button>
                      ) : !v.isCompleted ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleMarkAsDelivered(order)}
                            className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition duration-150"
                          >
                            <PackageCheck className="w-4 h-4" />
                            <span>{v.isShipping ? 'ยืนยันจัดส่งให้ลูกค้าแล้ว (ตัดคิว)' : 'ยืนยันรับสินค้า / ส่งมอบแล้ว (ตัดคิว)'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePrintCompletedA4(order)}
                            aria-label="พิมพ์ใบเสร็จส่งมอบ A4"
                            title="พิมพ์ใบเสร็จส่งมอบ (A4)"
                            className="p-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-xl transition duration-150"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handlePrintCompletedA4(order)}
                          className="flex-1 py-2 px-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition duration-150"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>พิมพ์ใบเสร็จส่งมอบ (A4)</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            };

            const renderOrdersCollection = (list: CustomMadeOrder[]) =>
              viewMode === 'LIST' ? (
                <div className="space-y-2.5">{list.map(renderOrderRow)}</div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">{list.map(renderOrderCard)}</div>
              );

            if (statusFilter === 'ALL') {
              return (
                <div className="space-y-5">
                  {/* Active Undelivered Queue */}
                  {filteredActiveList.length > 0 ? (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between text-xs px-1">
                        <span className="font-bold text-slate-700 flex items-center gap-1.5">
                          <Clock className="w-4 h-4 text-amber-600" />
                          <span>คิวงานที่ยังไม่ส่งมอบ ({filteredActiveList.length} รายการ)</span>
                        </span>
                        <span className="text-[11px] text-slate-400">เรียงตามวันนัดรับใกล้ที่สุดขึ้นก่อน</span>
                      </div>
                      {renderOrdersCollection(filteredActiveList)}
                    </div>
                  ) : (
                    <div className="p-6 bg-emerald-50 border border-emerald-200 rounded-2xl text-center text-xs text-emerald-800 font-bold">
                      ไม่มีคิวงานสั่งตัดค้างส่งมอบในขณะนี้
                    </div>
                  )}

                  {/* Bottom Completed Archive (Collapsed by default to keep workspace focused) */}
                  {filteredCompletedList.length > 0 && (
                    <div className="pt-3 border-t border-slate-200 space-y-2.5">
                      <button
                        type="button"
                        onClick={() => setShowCompletedBottom(prev => !prev)}
                        className="w-full px-4 py-2.5 bg-white hover:bg-emerald-50/50 border border-slate-200 rounded-xl flex items-center justify-between text-xs font-bold text-slate-700 transition duration-150"
                      >
                        <span className="flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          <span>รายการที่ส่งมอบเสร็จเรียบร้อยแล้ว ({filteredCompletedList.length} รายการ)</span>
                        </span>
                        <span className="text-[11px] text-emerald-700 inline-flex items-center gap-1">
                          <span>{showCompletedBottom ? 'ซ่อนรายการ' : 'คลิกดูรายการที่เสร็จแล้ว'}</span>
                          {showCompletedBottom ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </span>
                      </button>

                      {showCompletedBottom && renderOrdersCollection(filteredCompletedList)}
                    </div>
                  )}
                </div>
              );
            }

            return renderOrdersCollection(filteredOrders);
          })()}
        </div>

        {/* Clean Footer */}
        <div className="px-5 py-3 bg-white border-t border-slate-200 flex items-center justify-between text-xs text-slate-500 flex-shrink-0">
          <span>KORAT CAT Atelier Queue Management</span>
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition duration-150"
          >
            ปิดหน้าต่าง
          </button>
        </div>

      </div>

      {/* ======================================================== */}
      {/* 2. MODAL: FINAL PAYMENT & BALANCE DUE SETTLEMENT POPUP   */}
      {/* ======================================================== */}
      {selectedOrderForSettlement && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in zoom-in-95 duration-200">
          <div className="bg-slate-900 border border-amber-500/40 rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden text-white my-auto flex flex-col">
            
            {/* Header */}
            <div className="p-4 px-5 bg-gradient-to-r from-slate-950 via-slate-900 to-amber-950/80 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300">
                  <CreditCard className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-extrabold text-sm text-white">รับชำระยอดค้างชำระ &amp; ส่งมอบสินค้า</h4>
                  <p className="text-[11px] text-amber-300 font-mono">เลขที่สั่ง: {selectedOrderForSettlement.orderNo}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrderForSettlement(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            {/* Content */}
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              
              {settlementSuccessOrder ? (
                /* SUCCESS VIEW */
                <div className="text-center py-4 space-y-4 animate-in zoom-in-95 duration-200">
                  <div className="w-16 h-16 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center mx-auto shadow-lg">
                    <CheckCircle2 className="w-8 h-8" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-white">รับชำระยอดคงเหลือและส่งมอบสำเร็จ!</h3>
                    <p className="text-xs text-slate-300 mt-1">
                      ออเดอร์ <span className="font-mono font-bold text-amber-300">{settlementSuccessOrder.orderNo}</span> ได้รับการบันทึกสถานะเป็น <b>"ชำระครบถ้วน 100%"</b> และรวมยอดเงินเข้ากะพนักงานแล้ว
                    </p>
                  </div>

                  <div className="p-3 bg-slate-950 rounded-2xl border border-slate-800 text-left space-y-1.5 text-xs max-w-sm mx-auto">
                    <div className="flex justify-between">
                      <span className="text-slate-400">ลูกค้า:</span>
                      <span className="font-bold text-white">{settlementSuccessOrder.customerName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">ยอดชำระส่วนที่เหลือ:</span>
                      <span className="font-mono font-bold text-emerald-400">฿{(settlementSuccessOrder.finalPaidAmount || 0).toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">ช่องทางชำระ:</span>
                      <span className="font-bold text-white">{settlementSuccessOrder.finalPaymentMethod === 'PROMPTPAY' ? 'PromptPay QR' : 'เงินสด'}</span>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setReceiptOrder(settlementSuccessOrder);
                        setReceiptPhase('FINAL_PICKUP');
                        setIsReceiptModalOpen(true);
                      }}
                      className="flex-1 py-2.5 px-4 bg-gradient-to-r from-sky-600 to-blue-700 hover:from-sky-700 hover:to-blue-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-md"
                    >
                      <Printer className="w-4 h-4" />
                      <span>🧾 พิมพ์สลิปใบเสร็จ (58/80mm)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePrintCompletedA4(settlementSuccessOrder)}
                      className="flex-1 py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-emerald-300 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border border-emerald-500/30"
                    >
                      <Printer className="w-4 h-4" />
                      <span>🖨️ พิมพ์ใบเสร็จส่งมอบ A4</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedOrderForSettlement(null);
                        setSettlementSuccessOrder(null);
                      }}
                      className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold"
                    >
                      เสร็จสิ้น
                    </button>
                  </div>
                </div>
              ) : (
                /* PAYMENT FORM VIEW */
                <form onSubmit={handleConfirmSettlement} className="space-y-4">
                  {/* Order Overview */}
                  <div className="p-3 bg-slate-950 rounded-2xl border border-slate-800 space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-slate-400">ลูกค้า:</span>
                      <span className="font-bold text-white">{selectedOrderForSettlement.customerName} ({selectedOrderForSettlement.customerPhone})</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">รายการสั่งผลิต:</span>
                      <span className="font-bold text-slate-200 truncate">{selectedOrderForSettlement.itemDescription}</span>
                    </div>
                    <div className="flex justify-between border-t border-slate-800 pt-1.5">
                      <span className="text-slate-400">ยอดสั่งผลิตรวม:</span>
                      <span className="font-mono text-slate-300">฿{selectedOrderForSettlement.totalPrice.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between text-emerald-400">
                      <span>มัดจำ 50% ที่ชำระแล้ว:</span>
                      <span className="font-mono">฿{selectedOrderForSettlement.depositAmount.toLocaleString()}</span>
                    </div>
                  </div>

                  {/* Huge Balance Due Display */}
                  <div className="p-4 bg-rose-500/10 border-2 border-rose-500/40 rounded-2xl text-center space-y-1">
                    <span className="text-[11px] font-bold text-rose-300 uppercase tracking-wider">
                      ยอดเงินที่ต้องเรียกเก็บจากลูกค้าทันที (Balance Due):
                    </span>
                    <div className="text-3xl font-black font-mono text-rose-400">
                      ฿{selectedOrderForSettlement.balanceDue.toLocaleString()}
                    </div>
                  </div>

                  {/* Payment Method Selector */}
                  <div className="space-y-2">
                    <label className="block text-[11px] font-bold text-slate-300">เลือกช่องทางรับเงิน:</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setSettlementPaymentMethod('PROMPTPAY')}
                        className={`py-2.5 px-3 rounded-xl font-bold flex items-center justify-center gap-2 border transition ${
                          settlementPaymentMethod === 'PROMPTPAY'
                            ? 'bg-sky-600 text-white border-sky-400 shadow-md ring-2 ring-sky-400/40'
                            : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-750'
                        }`}
                      >
                        <QrCode className="w-4 h-4" />
                        <span>PromptPay QR</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSettlementPaymentMethod('CASH')}
                        className={`py-2.5 px-3 rounded-xl font-bold flex items-center justify-center gap-2 border transition ${
                          settlementPaymentMethod === 'CASH'
                            ? 'bg-emerald-600 text-white border-emerald-400 shadow-md ring-2 ring-emerald-400/40'
                            : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-750'
                        }`}
                      >
                        <Banknote className="w-4 h-4" />
                        <span>เงินสด (Cash)</span>
                      </button>
                    </div>
                  </div>

                  {/* Method Details: PromptPay vs Cash */}
                  {settlementPaymentMethod === 'PROMPTPAY' ? (
                    <div className="p-3 bg-slate-950 border border-sky-500/40 rounded-2xl flex items-center gap-3">
                      {(() => {
                        const payload = settings?.promptPayId
                          ? PromptPayService.generatePayload(settings.promptPayId, selectedOrderForSettlement.balanceDue)
                          : '';
                        const qrUrl = payload ? PromptPayService.getQrImageUrl(payload, 200) : '';

                        return (
                          <>
                            <div className="bg-white p-1.5 rounded-xl flex-shrink-0 shadow">
                              {qrUrl ? (
                                <img src={qrUrl} alt="PromptPay QR" className="w-20 h-20 object-contain rounded-lg" />
                              ) : (
                                <div className="w-20 h-20 flex items-center justify-center text-slate-400">
                                  <QrCode className="w-8 h-8" />
                                </div>
                              )}
                            </div>
                            <div className="space-y-1">
                              <span className="text-[10px] bg-sky-500/20 text-sky-300 border border-sky-500/40 px-2 py-0.5 rounded-full font-bold">
                                QR ส่งขึ้นหน้าจอที่ 2 ฝั่งลูกค้าแล้ว
                              </span>
                              <div className="font-bold text-white text-xs">
                                สแกนจ่ายยอดคงเหลือ: <span className="font-mono text-emerald-400">฿{selectedOrderForSettlement.balanceDue.toLocaleString()}</span>
                              </div>
                              <p className="text-[10px] text-slate-400">
                                พร้อมเพย์: <b className="font-mono text-slate-200">{settings?.promptPayId || '-'}</b>
                              </p>
                            </div>
                          </>
                        );
                      })()}
                    </div>
                  ) : (
                    <div className="p-3 bg-slate-950 border border-emerald-500/40 rounded-2xl space-y-2.5">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">
                          เงินสดที่รับจากลูกค้า (บาท) *เข้าลิ้นชัก:
                        </label>
                        <input
                          type="number"
                          autoFocus
                          value={cashTendered}
                          onChange={e => setCashTendered(e.target.value)}
                          className="w-full text-lg font-mono font-bold text-emerald-400 px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl"
                        />
                      </div>
                      <div className="flex justify-between items-center bg-slate-900 p-2 rounded-xl text-xs font-bold">
                        <span className="text-slate-400">เงินทอนที่ต้องคืน:</span>
                        <span className="font-mono text-amber-400 text-base">
                          ฿{Math.max(0, (parseFloat(cashTendered) || 0) - selectedOrderForSettlement.balanceDue).toLocaleString()}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Submit Button */}
                  <button
                    type="submit"
                    disabled={isSubmittingSettlement}
                    className="w-full py-3 bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 disabled:opacity-50 text-white rounded-xl text-xs font-black flex items-center justify-center gap-2 shadow-xl transition active:scale-95"
                  >
                    <Check className="w-4 h-4" />
                    <span>✓ ยืนยันรับเงิน ฿{selectedOrderForSettlement.balanceDue.toLocaleString()} &amp; บันทึกส่งมอบสินค้า</span>
                  </button>
                </form>
              )}

            </div>

          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* 3. MODAL: MEASUREMENT & SILHOUETTE DETAIL POPUP           */}
      {/* ======================================================== */}
      {viewingMeasurementOrder && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in zoom-in-95 duration-200">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl max-w-2xl w-full overflow-hidden text-white my-auto flex flex-col max-h-[85vh]">
            <div className="p-4 px-5 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <h4 className="font-bold text-sm text-amber-300">
                สัดส่วนการวัดตัว &amp; แบบอ้างอิง: {viewingMeasurementOrder.orderNo}
              </h4>
              <button
                type="button"
                onClick={() => setViewingMeasurementOrder(null)}
                className="text-slate-400 hover:text-white p-1"
              >
                ✕
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {/* Group / Team Order Detail View */}
              {(viewingMeasurementOrder.orderType === 'TEAM' || (viewingMeasurementOrder.teamMembers && viewingMeasurementOrder.teamMembers.length > 0)) ? (
                <div className="space-y-3">
                  <div className="p-3 bg-emerald-950/40 border border-emerald-500/30 rounded-2xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
                    <div>
                      <div className="font-extrabold text-white text-xs flex items-center gap-1.5">
                        <Users className="w-4 h-4 text-emerald-400" />
                        <span>ทีม/องค์กร: {viewingMeasurementOrder.teamName || viewingMeasurementOrder.itemDescription}</span>
                      </div>
                      <div className="text-[11px] text-emerald-300/80 mt-0.5">
                        ผู้ประสานงาน: {viewingMeasurementOrder.customerName} ({viewingMeasurementOrder.customerPhone}) • สมาชิก {viewingMeasurementOrder.teamMembers?.length || 0} คน • รวม {viewingMeasurementOrder.qty} ตัว
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handlePrintTailorPhotoSheets(viewingMeasurementOrder)}
                      className="px-3 py-1.5 bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow transition active:scale-95 shrink-0"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>🖨️ พิมพ์ใบช่างภาพใหญ่ทุกท่าน ({viewingMeasurementOrder.teamMembers?.length || 0} แผ่น)</span>
                    </button>
                  </div>

                  <div className="bg-slate-950 rounded-2xl border border-slate-800 overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-900 text-slate-300 font-bold border-b border-slate-800">
                        <tr>
                          <th className="p-2.5 text-center w-8">#</th>
                          <th className="p-2.5 w-36">ชื่อสมาชิก</th>
                          <th className="p-2.5 w-28">เบอร์โทร</th>
                          <th className="p-2.5 text-center w-20">รูปวัดตัว</th>
                          <th className="p-2.5">สัดส่วน / หมายเหตุ</th>
                          <th className="p-2.5 text-center w-16">จำนวน</th>
                          <th className="p-2.5 text-right w-24">รวมเงิน</th>
                          <th className="p-2.5 text-center w-24">พิมพ์ใบช่าง</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {viewingMeasurementOrder.teamMembers?.map((m, idx) => (
                          <tr key={m.id || idx} className="hover:bg-slate-900/50">
                            <td className="p-2.5 text-center font-bold text-slate-400 font-mono">{idx + 1}</td>
                            <td className="p-2.5 font-bold text-white">{m.name}</td>
                            <td className="p-2.5 font-mono text-slate-400 text-[11px]">{m.phone || '-'}</td>
                            <td className="p-2.5 text-center">
                              {m.photoUrl ? (
                                <img
                                  src={m.photoUrl}
                                  alt="Member"
                                  className="w-9 h-9 rounded-lg object-cover border border-emerald-400 shadow mx-auto cursor-pointer"
                                  onClick={() => {
                                    const w = window.open('');
                                    w?.document.write(`<img src="${m.photoUrl}" style="max-width:100%;" />`);
                                  }}
                                  title="คลิกเพื่อดูภาพขยาย"
                                />
                              ) : (
                                <span className="text-slate-500 text-[10px]">-</span>
                              )}
                            </td>
                            <td className="p-2.5 text-amber-200/90 font-mono text-[11px]">{m.notes || '-'}</td>
                            <td className="p-2.5 text-center font-bold font-mono">{m.qty} ตัว</td>
                            <td className="p-2.5 text-right font-mono font-bold text-amber-400">
                              ฿{(m.lineTotal || (m.qty * m.unitPrice)).toLocaleString()}
                            </td>
                            <td className="p-2.5 text-center">
                              <button
                                type="button"
                                onClick={() => handlePrintTailorPhotoSheets(viewingMeasurementOrder, m.id)}
                                className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-emerald-400 border border-emerald-500/30 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 mx-auto transition"
                                title="พิมพ์ใบงานวัดตัวภาพใหญ่เฉพาะสมาชิกท่านนี้"
                              >
                                <Printer className="w-3 h-3" />
                                <span>พิมพ์</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}

              {/* Multi-item breakdown if available */}
              {viewingMeasurementOrder.items && viewingMeasurementOrder.items.length > 0 && (
                <div className="p-3 bg-slate-950 rounded-2xl border border-slate-800 space-y-2">
                  <div className="font-bold text-amber-300 text-xs">
                    รายการสินค้าที่สั่งผลิต ({viewingMeasurementOrder.items.length} รายการ):
                  </div>
                  <div className="divide-y divide-slate-800 text-xs">
                    {viewingMeasurementOrder.items.map((it, idx) => (
                      <div key={it.id || idx} className="py-2 flex justify-between items-center">
                        <div>
                          <div className="font-bold text-white">#{idx + 1} {it.itemDescription}</div>
                          <div className="text-[10px] text-slate-400">
                            ผ้า: {it.fabricType || '-'} • {it.specialInstructions ? `ปัก: ${it.specialInstructions} • ` : ''}จำนวน {it.qty} ชิ้น
                          </div>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] px-2 py-0.5 rounded font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                            {it.sizeMode === 'STANDARD' ? `ไซส์ ${it.standardSize || 'Free Size'}` : '📐 วัดตัวตัดเฉพาะ'}
                          </span>
                          <div className="font-mono text-emerald-400 font-bold mt-0.5">
                            ฿{(it.lineTotal || (it.qty * it.unitPrice)).toLocaleString()}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(() => {
                const vm = viewingMeasurementOrder.measurements || {};
                const shirtEntries = [
                  { label: 'รอบอก (Chest)', val: vm.chest },
                  { label: 'ความยาวเสื้อ (Length)', val: vm.shirtLength },
                  { label: 'ไหล่กว้าง (Shoulder)', val: vm.shoulder },
                  { label: 'ความยาวแขน (Arm)', val: vm.armLength },
                  { label: 'รอบวงแขน (Armhole)', val: vm.armHole },
                  { label: 'รอบเอวเสื้อ (Shirt Waist)', val: vm.waist },
                  { label: 'รอบคอ (Neck)', val: vm.neck },
                  { label: 'รอบปลายแขน (Wrist)', val: vm.wrist },
                  { label: 'สะโพก/ชายเสื้อ (Hips)', val: vm.hips },
                ].filter(e => Boolean(e.val));

                const pantsEntries = [
                  { label: 'รอบเอวกางเกง (Pants Waist)', val: vm.waistPants },
                  { label: 'ความยาวกางเกง (Length)', val: vm.pantsLength },
                  { label: 'รอบสะโพกกางเกง (Hips)', val: vm.hipsPants },
                  { label: 'รอบต้นขา (Thigh)', val: vm.thigh },
                  { label: 'เป้ากางเกง (Crotch)', val: vm.crotch },
                  { label: 'ปลายขากางเกง (Leg Opening)', val: vm.legOpening },
                ].filter(e => Boolean(e.val));

                const otherEntries = [
                  { label: 'มิติสัดส่วนพิเศษ', val: vm.customDimension }
                ].filter(e => Boolean(e.val));

                return (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-3">
                      {shirtEntries.length > 0 && (
                        <div className="p-2.5 bg-amber-950/20 border border-amber-500/30 rounded-xl space-y-1">
                          <h6 className="font-bold text-amber-300 text-[11px] pb-1 border-b border-amber-500/20 flex items-center gap-1.5">
                            👔 สัดส่วนเสื้อ / ท่อนบน (Shirt)
                          </h6>
                          {shirtEntries.map(e => (
                            <div key={e.label} className="flex justify-between py-0.5 border-b border-slate-800/40 text-xs">
                              <span className="text-slate-400">{e.label}:</span>
                              <span className="font-bold font-mono text-amber-300">{e.val}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {pantsEntries.length > 0 && (
                        <div className="p-2.5 bg-emerald-950/20 border border-emerald-500/30 rounded-xl space-y-1">
                          <h6 className="font-bold text-emerald-300 text-[11px] pb-1 border-b border-emerald-500/20 flex items-center gap-1.5">
                            👖 สัดส่วนกางเกง / ท่อนล่าง (Pants)
                          </h6>
                          {pantsEntries.map(e => (
                            <div key={e.label} className="flex justify-between py-0.5 border-b border-slate-800/40 text-xs">
                              <span className="text-slate-400">{e.label}:</span>
                              <span className="font-bold font-mono text-emerald-300">{e.val}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {otherEntries.length > 0 && (
                        <div className="p-2.5 bg-slate-800/40 border border-slate-700 rounded-xl space-y-1">
                          {otherEntries.map(e => (
                            <div key={e.label} className="flex justify-between py-0.5 text-xs">
                              <span className="text-slate-400">{e.label}:</span>
                              <span className="font-bold font-mono text-white">{e.val}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {viewingMeasurementOrder.specialInstructions && (
                        <div className="pt-1 text-xs">
                          <span className="text-slate-400 block font-bold">เทคนิค/ตำแหน่งปัก:</span>
                          <span className="text-slate-200">{viewingMeasurementOrder.specialInstructions}</span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col items-center justify-center bg-slate-950 p-3 rounded-2xl border border-slate-800">
                      {viewingMeasurementOrder.referenceImageUrl ? (
                        <div>
                          <img
                            src={viewingMeasurementOrder.referenceImageUrl}
                            alt="Mockup"
                            className="max-h-48 rounded-xl object-contain border border-slate-700 shadow"
                          />
                          <span className="text-[10px] text-slate-400 block text-center mt-1">ภาพแบบอ้างอิงจากลูกค้า</span>
                        </div>
                      ) : (
                        <div className="text-center text-slate-500 py-8">
                          <Scissors className="w-8 h-8 mx-auto opacity-40 mb-1" />
                          <span>ไม่มีรูปแนบ</span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="p-3 bg-slate-950 border-t border-slate-800 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    const o = viewingMeasurementOrder;
                    const isHoldO = o.status === 'HOLD' || o.paymentType === 'HOLD';
                    setReceiptOrder(o);
                    setReceiptPhase(
                      isHoldO ? 'HOLD' :
                      o.status === 'COMPLETED' ? 'FINAL_PICKUP' :
                      (o.paymentType === 'FULL' || (o.totalPrice > 0 && o.depositAmount >= o.totalPrice) ? 'FULL' : 'DEPOSIT')
                    );
                    setIsReceiptModalOpen(true);
                  }}
                  className="px-3 py-1.5 bg-sky-600 hover:bg-sky-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition shadow"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>🧾 พิมพ์สลิป</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const o = viewingMeasurementOrder;
                    setViewingMeasurementOrder(null);
                    handleStartEditOrder(o);
                  }}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-sky-300 rounded-xl text-xs font-bold flex items-center gap-1.5 transition border border-slate-700"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>✏️ แก้ไขข้อมูล</span>
                </button>

                {(viewingMeasurementOrder.status === 'HOLD' || viewingMeasurementOrder.paymentType === 'HOLD') ? (
                  <button
                    type="button"
                    onClick={() => {
                      const o = viewingMeasurementOrder;
                      setViewingMeasurementOrder(null);
                      handleStartEditOrder(o, 'DEPOSIT');
                    }}
                    className="px-3 py-1.5 bg-gradient-to-r from-indigo-600 to-violet-700 hover:from-indigo-700 hover:to-violet-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition shadow"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>💰 ใส่ราคา &amp; คิดเงินเข้ากะ</span>
                  </button>
                ) : viewingMeasurementOrder.balanceDue > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const o = viewingMeasurementOrder;
                      setViewingMeasurementOrder(null);
                      setSelectedOrderForSettlement(o);
                      setSettlementSuccessOrder(null);
                      setSettlementPaymentMethod('PROMPTPAY');
                      setCashTendered(o.balanceDue.toString());
                    }}
                    className="px-3 py-1.5 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition shadow"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>💰 ชำระยอดคงเหลือเข้ากะ (฿{viewingMeasurementOrder.balanceDue.toLocaleString()})</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handlePrintWorkOrderA4(viewingMeasurementOrder)}
                  className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition shadow"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>🖨️ พิมพ์ใบสั่งตัด (A4)</span>
                </button>
                {(viewingMeasurementOrder.orderType === 'TEAM' || (viewingMeasurementOrder.teamMembers && viewingMeasurementOrder.teamMembers.length > 0)) && (
                  <button
                    type="button"
                    onClick={() => handlePrintTailorPhotoSheets(viewingMeasurementOrder)}
                    className="px-3 py-1.5 bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition shadow active:scale-95"
                  >
                    <Scissors className="w-3.5 h-3.5" />
                    <span>✂️ พิมพ์ใบงานช่างภาพใหญ่ ({viewingMeasurementOrder.teamMembers?.length || 0} แผ่น)</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDownloadWorkOrderA4(viewingMeasurementOrder)}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-emerald-400 rounded-xl text-xs font-bold flex items-center gap-1.5 transition border border-emerald-500/40"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>📥 บันทึก PDF / HTML ลงเครื่อง</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const o = viewingMeasurementOrder;
                    setViewingMeasurementOrder(null);
                    setOrderToDelete(o);
                  }}
                  className="px-3 py-1.5 bg-rose-950/80 hover:bg-rose-900 text-rose-300 rounded-xl text-xs font-bold flex items-center gap-1.5 transition border border-rose-800/70"
                  title="ลบงานสั่งตัดนี้ (หักเงินออกจากกะและยอดขายรวม)"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>ลบออเดอร์</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setViewingMeasurementOrder(null)}
                className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold"
              >
                ปิด
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* 4. MODAL: EDIT CUSTOM ORDER POPUP (แก้ไขข้อมูลใบสั่งตัด)   */}
      {/* ======================================================== */}
      {editingOrder && (
        <div className="fixed inset-0 z-70 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in zoom-in-95 duration-200 overflow-y-auto">
          <div className="bg-slate-900 border border-sky-500/40 rounded-3xl shadow-2xl max-w-3xl w-full overflow-hidden text-white my-auto flex flex-col max-h-[90vh]">
            {/* Header */}
            <div className="p-4 px-6 bg-gradient-to-r from-slate-950 via-slate-900 to-sky-950/80 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-sky-500/20 border border-sky-500/40 flex items-center justify-center text-sky-400">
                  <Edit3 className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-extrabold text-sm text-white">แก้ไขข้อมูลใบสั่งผลิต / สั่งตัด</h4>
                  <p className="text-[11px] text-sky-300 font-mono">เลขที่สั่ง: {editingOrder.orderNo}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingOrder(null);
                  DualMonitorSync.broadcast({
                    cart: [],
                    subtotal: 0,
                    promoDiscount: 0,
                    netTotal: 0,
                    upsellPrompts: [],
                    customOrderPayment: null
                  });
                }}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            {/* Form Body */}
            <form onSubmit={handleSaveEditedOrder} className="p-6 overflow-y-auto space-y-4 text-xs">
              {/* Customer Info Section */}
              <div className="p-3.5 bg-slate-950/80 rounded-2xl border border-slate-800 space-y-3">
                <span className="font-bold text-amber-300 block">ข้อมูลลูกค้า:</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 mb-1">ชื่อ-นามสกุล ลูกค้า *</label>
                    <input
                      type="text"
                      required
                      value={editCustomerName}
                      onChange={e => setEditCustomerName(e.target.value)}
                      className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 mb-1">เบอร์โทรศัพท์ *</label>
                    <input
                      type="tel"
                      required
                      value={editCustomerPhone}
                      onChange={e => setEditCustomerPhone(e.target.value)}
                      className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white font-mono"
                    />
                  </div>
                </div>

                {/* Gender */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">เพศลูกค้า:</label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['FEMALE', 'MALE', 'LGBTQ'] as GenderType[]).map(g => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setEditCustomerGender(g)}
                        className={`py-1.5 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 border ${
                          editCustomerGender === g
                            ? 'bg-amber-600 text-white border-amber-500 shadow-md'
                            : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-750'
                        }`}
                      >
                        <span>{GENDER_CONFIG[g].icon}</span>
                        <span>{GENDER_CONFIG[g].label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Garment Details Section */}
              <div className="p-3.5 bg-slate-950/80 rounded-2xl border border-slate-800 space-y-3">
                <span className="font-bold text-amber-300 block">รายละเอียดงานสั่งตัด &amp; สเปก:</span>
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">รายละเอียดสินค้าสั่งตัด:</label>
                  <input
                    type="text"
                    value={editItemDescription}
                    onChange={e => setEditItemDescription(e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 mb-1">ชนิดผ้า / วัสดุ:</label>
                    <input
                      type="text"
                      value={editFabricType}
                      onChange={e => setEditFabricType(e.target.value)}
                      placeholder="เช่น ผ้าไหมมัดหมี่โคราช"
                      className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 mb-1">เทคนิคพิเศษ / ตำแหน่งปัก:</label>
                    <input
                      type="text"
                      value={editSpecialInstructions}
                      onChange={e => setEditSpecialInstructions(e.target.value)}
                      placeholder="เช่น ปักด้ายทองที่อกซ้าย"
                      className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white"
                    />
                  </div>
                </div>

                {/* Sizing Mode & Standard Size */}
                <div className="pt-2 border-t border-slate-800">
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-[11px] font-bold text-slate-300">รูปแบบไซส์:</label>
                    <div className="flex bg-slate-800 p-0.5 rounded-lg border border-slate-700">
                      <button
                        type="button"
                        onClick={() => setEditSizeMode('STANDARD')}
                        className={`px-3 py-0.5 rounded-md text-xs font-bold transition ${
                          editSizeMode === 'STANDARD' ? 'bg-amber-600 text-white' : 'text-slate-400'
                        }`}
                      >
                        ไซส์มาตรฐาน
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditSizeMode('CUSTOM')}
                        className={`px-3 py-0.5 rounded-md text-xs font-bold transition ${
                          editSizeMode === 'CUSTOM' ? 'bg-amber-600 text-white' : 'text-slate-400'
                        }`}
                      >
                        วัดตัวเฉพาะ
                      </button>
                    </div>
                  </div>

                  {editSizeMode === 'STANDARD' && (
                    <div className="flex gap-2 flex-wrap pt-1">
                      {['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', 'Free Size'].map(sz => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => setEditStandardSize(sz)}
                          className={`px-3 py-1 rounded-lg text-xs font-bold border transition ${
                            editStandardSize === sz
                              ? 'bg-amber-500 text-slate-950 border-amber-400'
                              : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                          }`}
                        >
                          {sz}
                        </button>
                      ))}
                    </div>
                  )}

                  {editSizeMode === 'CUSTOM' && (
                    <div className="space-y-3 pt-2 border-t border-slate-800">
                      <div className="text-[10px] text-slate-400">กรอก/แก้ไขสัดส่วนการวัดตัว (แยกเสื้อ และกางเกง ออกจากกันชัดเจน):</div>

                      {/* เสื้อ */}
                      <div className="p-3 bg-amber-950/20 border border-amber-500/30 rounded-xl space-y-2">
                        <div className="text-amber-300 font-bold text-xs flex items-center justify-between pb-1 border-b border-amber-500/20">
                          <span>👔 สัดส่วนเสื้อ / ท่อนบน (Shirt)</span>
                          <span className="text-[10px] text-amber-400/80">วัดตัวท่อนบน</span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                          <div>
                            <label className="block text-[10px] text-amber-200 font-bold mb-0.5">รอบอก (Chest)</label>
                            <input
                              type="text"
                              placeholder='เช่น 30" หรือ 36"'
                              value={editMeasurements.chest || ''}
                              onChange={e => updateEditMeasurement('chest', e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono font-bold text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-amber-300 font-extrabold mb-0.5">รอบเอวเสื้อ (Shirt Waist)</label>
                            <input
                              type="text"
                              placeholder='เช่น 28"'
                              value={editMeasurements.waist || ''}
                              onChange={e => updateEditMeasurement('waist', e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-slate-800 border border-amber-500/50 rounded-lg text-amber-200 font-mono font-bold text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-300 font-bold mb-0.5">ไหล่กว้าง (Shoulder)</label>
                            <input
                              type="text"
                              placeholder='เช่น 16"'
                              value={editMeasurements.shoulder || ''}
                              onChange={e => updateEditMeasurement('shoulder', e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono font-bold text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-amber-200 font-bold mb-0.5">ความยาวเสื้อ (Length)</label>
                            <input
                              type="text"
                              placeholder='เช่น 16" หรือ 27"'
                              value={editMeasurements.shirtLength || ''}
                              onChange={e => updateEditMeasurement('shirtLength', e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono font-bold text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-300 font-bold mb-0.5">ความยาวแขน (Arm Length)</label>
                            <input
                              type="text"
                              placeholder='เช่น 22"'
                              value={editMeasurements.armLength || ''}
                              onChange={e => updateEditMeasurement('armLength', e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono font-bold text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-300 font-bold mb-0.5">รอบวงแขน/ต้นแขน</label>
                            <input
                              type="text"
                              placeholder='เช่น 14"'
                              value={editMeasurements.armHole || ''}
                              onChange={e => updateEditMeasurement('armHole', e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono font-bold text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-300 font-bold mb-0.5">รอบคอ (Neck)</label>
                            <input
                              type="text"
                              placeholder='เช่น 15"'
                              value={editMeasurements.neck || ''}
                              onChange={e => updateEditMeasurement('neck', e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono font-bold text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-300 font-bold mb-0.5">รอบข้อมือ/ปลายแขน</label>
                            <input
                              type="text"
                              placeholder='เช่น 8"'
                              value={editMeasurements.wrist || ''}
                              onChange={e => updateEditMeasurement('wrist', e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono font-bold text-xs"
                            />
                          </div>
                        </div>
                      </div>

                      {/* กางเกง */}
                      <div className="p-3 bg-emerald-950/20 border border-emerald-500/30 rounded-xl space-y-2">
                        <div className="text-emerald-300 font-bold text-xs flex items-center justify-between pb-1 border-b border-emerald-500/20">
                          <span>👖 สัดส่วนกางเกง / ท่อนล่าง (Pants)</span>
                          <span className="text-[10px] text-emerald-400/80">วัดตัวท่อนล่าง</span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                          <div>
                            <label className="block text-[10px] text-emerald-300 font-extrabold mb-0.5">รอบเอวกางเกง (Pants Waist)</label>
                            <input
                              type="text"
                              placeholder='เช่น 19" หรือ 32"'
                              value={editMeasurements.waistPants || ''}
                              onChange={e => updateEditMeasurement('waistPants', e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-slate-800 border border-emerald-500/50 rounded-lg text-emerald-200 font-mono font-bold text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-emerald-200 font-bold mb-0.5">ความยาวกางเกง (Length)</label>
                            <input
                              type="text"
                              placeholder='เช่น 10" หรือ 38"'
                              value={editMeasurements.pantsLength || ''}
                              onChange={e => updateEditMeasurement('pantsLength', e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono font-bold text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-300 font-bold mb-0.5">รอบสะโพกกางเกง (Hips)</label>
                            <input
                              type="text"
                              placeholder='เช่น 38"'
                              value={editMeasurements.hipsPants || ''}
                              onChange={e => updateEditMeasurement('hipsPants', e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono font-bold text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-300 font-bold mb-0.5">รอบต้นขา (Thigh)</label>
                            <input
                              type="text"
                              placeholder='เช่น 22"'
                              value={editMeasurements.thigh || ''}
                              onChange={e => updateEditMeasurement('thigh', e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono font-bold text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-300 font-bold mb-0.5">เป้ากางเกง (Crotch)</label>
                            <input
                              type="text"
                              placeholder='เช่น 12"'
                              value={editMeasurements.crotch || ''}
                              onChange={e => updateEditMeasurement('crotch', e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono font-bold text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-300 font-bold mb-0.5">รอบปลายขา (Leg Opening)</label>
                            <input
                              type="text"
                              placeholder='เช่น 14"'
                              value={editMeasurements.legOpening || ''}
                              onChange={e => updateEditMeasurement('legOpening', e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono font-bold text-xs"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Delivery & Due Date Section */}
              <div className="p-3.5 bg-slate-950/80 rounded-2xl border border-slate-800 space-y-3">
                <span className="font-bold text-amber-300 block">การนัดหมายและการส่งมอบ:</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 mb-1">กำหนดส่งมอบ / วันนัดรับ *</label>
                    <input
                      type="date"
                      required
                      value={editDueDate}
                      onChange={e => setEditDueDate(e.target.value)}
                      className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white font-mono"
                    />
                    <div className="flex gap-1.5 mt-2 flex-wrap">
                      {[
                        { label: '+3 วัน', days: 3 },
                        { label: '+7 วัน', days: 7 },
                        { label: '+14 วัน', days: 14 },
                        { label: '+30 วัน', days: 30 }
                      ].map(btn => (
                        <button
                          key={btn.days}
                          type="button"
                          onClick={() => {
                            const d = new Date();
                            d.setDate(d.getDate() + btn.days);
                            setEditDueDate(d.toISOString().slice(0, 10));
                          }}
                          className="px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 text-[10px] font-bold transition"
                        >
                          {btn.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 mb-1">ช่องทางรับสินค้า *</label>
                    <select
                      value={editDeliveryMethod}
                      onChange={e => setEditDeliveryMethod(e.target.value as any)}
                      className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white font-medium"
                    >
                      <option value="PICKUP_SHOP">🏪 มารับเองที่หน้าร้าน (เรือนโคราชเฉลิมวัฒนา)</option>
                      <option value="SHIPPING_ADDRESS">🚚 จัดส่งพัสดุตามที่อยู่ลูกค้า</option>
                    </select>
                  </div>
                </div>

                {/* Shipping Address with Postal Code Auto-Lookup */}
                {editDeliveryMethod === 'SHIPPING_ADDRESS' && (
                  <div className="p-3 bg-slate-900 border border-slate-700 rounded-xl space-y-2 mt-2">
                    <span className="text-[11px] font-bold text-amber-300 block">
                      📮 ป้อนรหัสไปรษณีย์เพื่อค้นหาที่อยู่อัตโนมัติ:
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-400">รหัสไปรษณีย์:</label>
                        <input
                          type="text"
                          maxLength={5}
                          value={editShippingPostalCode}
                          onChange={e => handleEditPostalCodeChange(e.target.value)}
                          placeholder="เช่น 30000"
                          className="w-full px-2.5 py-1 bg-slate-800 border border-amber-500/50 rounded-lg text-xs text-white font-mono font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400">จังหวัด:</label>
                        <input
                          type="text"
                          value={editShippingProvince}
                          onChange={e => {
                            setEditShippingProvince(e.target.value);
                            updateEditComposedAddress(editShippingHouseDetails, editShippingSubdistrict, editShippingDistrict, e.target.value, editShippingPostalCode);
                          }}
                          className="w-full px-2.5 py-1 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400">อำเภอ/เขต:</label>
                        <input
                          type="text"
                          value={editShippingDistrict}
                          onChange={e => {
                            setEditShippingDistrict(e.target.value);
                            updateEditComposedAddress(editShippingHouseDetails, editShippingSubdistrict, e.target.value, editShippingProvince, editShippingPostalCode);
                          }}
                          className="w-full px-2.5 py-1 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400">ตำบล/แขวง:</label>
                        {editSubdistrictOptions.length > 1 ? (
                          <select
                            value={editShippingSubdistrict}
                            onChange={e => handleEditSubdistrictSelect(e.target.value)}
                            className="w-full px-2 py-1 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
                          >
                            {editSubdistrictOptions.map(s => (
                              <option key={s} value={s}>{s}</option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            value={editShippingSubdistrict}
                            onChange={e => {
                              setEditShippingSubdistrict(e.target.value);
                              updateEditComposedAddress(editShippingHouseDetails, e.target.value, editShippingDistrict, editShippingProvince, editShippingPostalCode);
                            }}
                            className="w-full px-2.5 py-1 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
                          />
                        )}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] text-slate-400">บ้านเลขที่, ซอย, ถนน:</label>
                      <input
                        type="text"
                        value={editShippingHouseDetails}
                        onChange={e => handleEditHouseDetailsChange(e.target.value)}
                        placeholder="เช่น 123/45 ซ.มิตรภาพ 4 ถ.มิตรภาพ"
                        className="w-full px-2.5 py-1 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] text-slate-400">ที่อยู่จัดส่งเต็ม:</label>
                      <textarea
                        rows={2}
                        value={editShippingAddress}
                        onChange={e => setEditShippingAddress(e.target.value)}
                        className="w-full px-2.5 py-1 bg-slate-800 border border-slate-700 rounded-lg text-xs text-amber-200 font-mono"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Team Members / Multi-Item Pricing Section */}
              {(editingOrder.orderType === 'TEAM' || editTeamMembers.length > 0) ? (
                <div className="p-3.5 bg-slate-950/80 rounded-2xl border border-emerald-500/30 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-800">
                    <span className="font-bold text-emerald-300 flex items-center gap-1.5">
                      <Users className="w-4 h-4" />
                      <span>แก้ไขรายการและราคาสมาชิกในทีม ({editTeamMembers.length} ท่าน):</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        value={editBulkTeamPrice}
                        onChange={e => setEditBulkTeamPrice(e.target.value)}
                        placeholder="ราคา/ตัว ทั้งทีม"
                        className="w-28 px-2.5 py-1 bg-slate-800 border border-slate-700 rounded-lg text-xs text-amber-300 font-mono font-bold"
                      />
                      <button
                        type="button"
                        onClick={handleApplyBulkTeamPrice}
                        className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[11px] font-bold whitespace-nowrap transition"
                      >
                        ใช้ราคานี้ทุกแถว
                      </button>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-900 text-slate-300 font-bold border-b border-slate-800">
                        <tr>
                          <th className="p-2 text-center w-8">#</th>
                          <th className="p-2">ชื่อสมาชิก</th>
                          <th className="p-2">สัดส่วน/หมายเหตุ</th>
                          <th className="p-2 text-center w-16">จำนวน</th>
                          <th className="p-2 text-right w-24">ราคา/ตัว</th>
                          <th className="p-2 text-right w-24">รวมเงิน</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {editTeamMembers.map((m, idx) => (
                          <tr key={m.id || idx}>
                            <td className="p-1.5 text-center font-mono text-slate-400">{idx + 1}</td>
                            <td className="p-1.5">
                              <input
                                type="text"
                                value={m.name}
                                onChange={e => handleUpdateEditTeamMember(idx, { name: e.target.value })}
                                className="w-full px-2 py-1 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
                              />
                            </td>
                            <td className="p-1.5">
                              <input
                                type="text"
                                value={m.notes || ''}
                                onChange={e => handleUpdateEditTeamMember(idx, { notes: e.target.value })}
                                className="w-full px-2 py-1 bg-slate-800 border border-slate-700 rounded-lg text-xs text-slate-200"
                              />
                            </td>
                            <td className="p-1.5 text-center">
                              <input
                                type="number"
                                min={1}
                                value={m.qty || 1}
                                onChange={e => handleUpdateEditTeamMember(idx, { qty: parseInt(e.target.value, 10) || 1 })}
                                className="w-14 px-1.5 py-1 bg-slate-800 border border-slate-700 rounded-lg text-xs text-center font-mono text-white"
                              />
                            </td>
                            <td className="p-1.5 text-right">
                              <input
                                type="number"
                                min={0}
                                value={m.unitPrice === 0 ? '' : m.unitPrice}
                                onFocus={e => e.target.select()}
                                onChange={e => handleUpdateEditTeamMember(idx, { unitPrice: parseFloat(e.target.value) || 0 })}
                                placeholder="0"
                                className="w-20 px-2 py-1 bg-slate-800 border border-amber-500/40 rounded-lg text-xs text-right font-mono font-bold text-amber-300"
                              />
                            </td>
                            <td className="p-1.5 text-right font-mono font-bold text-emerald-400">
                              ฿{(m.lineTotal ?? (m.qty * m.unitPrice)).toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : editOrderItems.length > 1 && (
                <div className="p-3.5 bg-slate-950/80 rounded-2xl border border-amber-500/30 space-y-2.5">
                  <span className="font-bold text-amber-300 block">แก้ไขราคาและจำนวนแยกตามรายการ ({editOrderItems.length} รายการ):</span>
                  <div className="space-y-2">
                    {editOrderItems.map((it, idx) => (
                      <div key={it.id || idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-slate-900 p-2 rounded-xl border border-slate-800">
                        <div className="sm:col-span-5">
                          <label className="block text-[10px] text-slate-400 mb-0.5">รายการ #{idx + 1}</label>
                          <input
                            type="text"
                            value={it.itemDescription}
                            onChange={e => handleUpdateEditOrderItem(idx, { itemDescription: e.target.value })}
                            className="w-full px-2.5 py-1 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] text-slate-400 mb-0.5">จำนวน</label>
                          <input
                            type="number"
                            min={1}
                            value={it.qty || 1}
                            onChange={e => handleUpdateEditOrderItem(idx, { qty: parseInt(e.target.value, 10) || 1 })}
                            className="w-full px-2 py-1 bg-slate-800 border border-slate-700 rounded-lg text-xs text-center font-mono text-white"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-[10px] text-slate-400 mb-0.5">ราคา/หน่วย (฿)</label>
                          <input
                            type="number"
                            min={0}
                            value={it.unitPrice === 0 ? '' : it.unitPrice}
                            onFocus={e => e.target.select()}
                            onChange={e => handleUpdateEditOrderItem(idx, { unitPrice: parseFloat(e.target.value) || 0 })}
                            placeholder="0"
                            className="w-full px-2.5 py-1 bg-slate-800 border border-amber-500/40 rounded-lg text-xs text-right font-mono font-bold text-amber-300"
                          />
                        </div>
                        <div className="sm:col-span-2 text-right">
                          <label className="block text-[10px] text-slate-400 mb-0.5">รวม</label>
                          <div className="font-mono font-bold text-emerald-400">
                            ฿{(it.lineTotal ?? (it.qty * it.unitPrice)).toLocaleString()}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Price, Hold Action & Shift Payment Section */}
              {(() => {
                const alreadyPaid = hasOrderAlreadyPaidDeposit(editingOrder);
                const payAmountNow = editPaymentAction === 'FULL' ? editTotalPrice : editDepositAmount;
                const editPromptPayPayload = (!alreadyPaid && editPaymentAction !== 'HOLD' && editPaymentMethod === 'PROMPTPAY' && settings?.promptPayId && payAmountNow > 0)
                  ? PromptPayService.generatePayload(settings.promptPayId, payAmountNow)
                  : '';
                const editQrUrl = editPromptPayPayload
                  ? PromptPayService.getQrImageUrl(editPromptPayPayload, 220)
                  : '';

                return (
                  <div className="p-3.5 bg-slate-950/80 rounded-2xl border border-slate-800 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <span className="font-bold text-amber-300">ยอดเงินและการคิดเงินเข้ากะ:</span>
                      {!alreadyPaid && (
                        <div className="flex flex-wrap bg-slate-800 p-0.5 rounded-xl border border-slate-700 text-[11px] gap-0.5">
                          <button
                            type="button"
                            onClick={() => handleEditPaymentActionChange('HOLD')}
                            className={`px-2.5 py-1 rounded-lg font-bold transition ${
                              editPaymentAction === 'HOLD'
                                ? 'bg-indigo-600 text-white shadow'
                                : 'text-slate-400 hover:text-indigo-300'
                            }`}
                          >
                            ⏸️ พักไว้ก่อน (ยังไม่คิดเงิน)
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEditPaymentActionChange('DEPOSIT')}
                            className={`px-2.5 py-1 rounded-lg font-bold transition ${
                              editPaymentAction === 'DEPOSIT'
                                ? 'bg-amber-600 text-white shadow'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            💳 รับมัดจำ (รวมกะ)
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEditPaymentActionChange('FULL')}
                            className={`px-2.5 py-1 rounded-lg font-bold transition ${
                              editPaymentAction === 'FULL'
                                ? 'bg-emerald-600 text-white shadow'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            ✓ จ่ายเต็ม 100% (รวมกะ)
                          </button>
                        </div>
                      )}
                    </div>

                    {!alreadyPaid && editPaymentAction !== 'HOLD' && !activeShift && (
                      <div className="p-2.5 bg-rose-500/20 border border-rose-500/50 rounded-xl text-rose-200 text-[11px] flex items-center justify-between gap-2">
                        <span>⚠️ ยังไม่ได้เปิดกะทำงาน กรุณาเปิดกะก่อนกดรับชำระเงินเข้ากะ</span>
                        {onOpenShiftRequired && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingOrder(null);
                              handleClose();
                              onOpenShiftRequired();
                            }}
                            className="px-2.5 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded-lg font-bold shrink-0"
                          >
                            เปิดกะ
                          </button>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">
                          ยอดรวมทั้งสิ้น (บาท) {alreadyPaid || editPaymentAction !== 'HOLD' ? '*' : '(ใส่ 0 ได้)'}
                        </label>
                        <input
                          type="number"
                          min={alreadyPaid || editPaymentAction !== 'HOLD' ? 1 : 0}
                          required={alreadyPaid || editPaymentAction !== 'HOLD'}
                          value={editTotalPrice === 0 ? '' : editTotalPrice}
                          onFocus={e => e.target.select()}
                          onChange={e => {
                            const val = parseInt(e.target.value, 10) || 0;
                            syncEditTotalsFromNewTotal(val);
                          }}
                          placeholder="0"
                          className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-amber-400 font-mono font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">
                          {alreadyPaid
                            ? 'เงินมัดจำที่รับเข้ากะแล้ว (บาท)'
                            : editPaymentAction === 'HOLD'
                            ? 'ยอดรับชำระครั้งนี้ (พักบิล)'
                            : editPaymentAction === 'FULL'
                            ? 'ยอดรับชำระเต็ม 100% (บาท) *'
                            : `ยอดรับมัดจำครั้งนี้ (แนะนำ 50% = ฿${Math.round(editTotalPrice / 2).toLocaleString()}) *`}
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={editTotalPrice}
                          disabled={alreadyPaid || editPaymentAction === 'HOLD' || editPaymentAction === 'FULL'}
                          required={editPaymentAction === 'DEPOSIT' && !alreadyPaid}
                          value={editPaymentAction === 'HOLD' && !alreadyPaid ? 0 : (editDepositAmount === 0 ? '' : editDepositAmount)}
                          onFocus={e => e.target.select()}
                          onChange={e => {
                            const val = parseInt(e.target.value, 10) || 0;
                            setEditDepositAmount(val);
                          }}
                          placeholder="0"
                          className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-emerald-400 font-mono font-bold disabled:opacity-60"
                        />
                      </div>
                    </div>

                    {/* Payment Method Selector + QR / Cash when collecting payment on an unpaid/HOLD order */}
                    {!alreadyPaid && editPaymentAction !== 'HOLD' && (
                      <div className="space-y-2.5 pt-2 border-t border-slate-800">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] text-slate-300 font-bold">ช่องทางรับเงินเข้ากะ:</span>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => setEditPaymentMethod('PROMPTPAY')}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition border flex items-center gap-1 ${
                                editPaymentMethod === 'PROMPTPAY' ? 'bg-sky-600 text-white border-sky-400' : 'bg-slate-800 text-slate-400 border-slate-700'
                              }`}
                            >
                              <QrCode className="w-3.5 h-3.5" />
                              <span>PromptPay QR</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditPaymentMethod('CASH')}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition border flex items-center gap-1 ${
                                editPaymentMethod === 'CASH' ? 'bg-emerald-600 text-white border-emerald-400' : 'bg-slate-800 text-slate-400 border-slate-700'
                              }`}
                            >
                              <Banknote className="w-3.5 h-3.5" />
                              <span>เงินสด (เข้าลิ้นชัก)</span>
                            </button>
                          </div>
                        </div>

                        {editPaymentMethod === 'PROMPTPAY' && payAmountNow > 0 && (
                          <div className="p-2.5 bg-slate-900 border border-sky-500/40 rounded-xl flex items-center gap-3">
                            <div className="bg-white p-1.5 rounded-lg shrink-0">
                              {editQrUrl ? (
                                <img src={editQrUrl} alt="PromptPay QR" className="w-20 h-20 object-contain" />
                              ) : (
                                <div className="w-20 h-20 flex items-center justify-center text-slate-400">
                                  <QrCode className="w-8 h-8" />
                                </div>
                              )}
                            </div>
                            <div className="space-y-0.5 text-[11px]">
                              <div className="font-bold text-sky-300">QR แสดงขึ้นหน้าจอที่ 2 ฝั่งลูกค้าแล้ว</div>
                              <div className="font-bold text-white">
                                ยอดรับชำระครั้งนี้: <span className="font-mono text-emerald-400 text-sm">฿{payAmountNow.toLocaleString()}</span>
                              </div>
                              <div className="text-[10px] text-slate-400">
                                พร้อมเพย์: <b className="font-mono text-slate-200">{settings?.promptPayId || '-'}</b>
                              </div>
                            </div>
                          </div>
                        )}

                        {editPaymentMethod === 'CASH' && payAmountNow > 0 && (
                          <div className="p-2.5 bg-slate-900 border border-emerald-500/40 rounded-xl grid grid-cols-2 gap-3 items-center">
                            <div>
                              <label className="block text-[10px] text-slate-400 mb-0.5">รับเงินสดจากลูกค้า (บาท):</label>
                              <input
                                type="number"
                                min={0}
                                value={editCashTendered}
                                onChange={e => setEditCashTendered(e.target.value)}
                                placeholder={String(payAmountNow)}
                                className="w-full px-2.5 py-1 bg-slate-800 border border-slate-700 rounded-lg text-sm font-mono font-bold text-emerald-400"
                              />
                            </div>
                            <div className="text-right">
                              <span className="block text-[10px] text-slate-400">เงินทอน:</span>
                              <span className="font-mono font-black text-amber-400 text-base">
                                ฿{Math.max(0, (parseFloat(editCashTendered) || payAmountNow) - payAmountNow).toLocaleString()}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex justify-between items-center p-2.5 bg-slate-900 rounded-xl border border-slate-800 text-xs">
                      <span className={`font-bold ${!alreadyPaid && editPaymentAction === 'HOLD' ? 'text-indigo-300' : 'text-rose-300'}`}>
                        {!alreadyPaid && editPaymentAction === 'HOLD'
                          ? 'สถานะหลังบันทึก:'
                          : 'ยอดค้างชำระคงเหลือ (Balance Due):'}
                      </span>
                      <span className={`font-mono font-black text-base ${!alreadyPaid && editPaymentAction === 'HOLD' ? 'text-indigo-300' : 'text-rose-400'}`}>
                        {!alreadyPaid && editPaymentAction === 'HOLD'
                          ? (editTotalPrice > 0 ? `พักบิลรอชำระ ฿${editTotalPrice.toLocaleString()}` : 'พักบิลรอสรุปราคา')
                          : `฿${Math.max(0, editTotalPrice - payAmountNow).toLocaleString()}`}
                      </span>
                    </div>
                  </div>
                );
              })()}

              {/* Notes */}
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">หมายเหตุเพิ่มเติม:</label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={e => setEditNotes(e.target.value)}
                  placeholder="เช่น ลูกค้าขอปรับความยาวกระโปรงเพิ่ม 1 นิ้ว..."
                  className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white"
                />
              </div>

              {/* Form Buttons */}
              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  disabled={isSavingEditedOrder}
                  onClick={() => {
                    setEditingOrder(null);
                    DualMonitorSync.broadcast({
                      cart: [],
                      subtotal: 0,
                      promoDiscount: 0,
                      netTotal: 0,
                      upsellPrompts: [],
                      customOrderPayment: null
                    });
                  }}
                  className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition disabled:opacity-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isSavingEditedOrder}
                  className={`px-6 py-2.5 text-white rounded-xl text-xs font-black shadow-lg transition active:scale-95 flex items-center gap-1.5 disabled:opacity-50 ${
                    !hasOrderAlreadyPaidDeposit(editingOrder) && editPaymentAction !== 'HOLD'
                      ? 'bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800'
                      : 'bg-gradient-to-r from-sky-600 to-sky-700 hover:from-sky-700 hover:to-sky-800'
                  }`}
                >
                  <Check className="w-4 h-4" />
                  <span>
                    {isSavingEditedOrder
                      ? 'กำลังบันทึก...'
                      : !hasOrderAlreadyPaidDeposit(editingOrder) && editPaymentAction === 'FULL'
                      ? `✓ บันทึกราคา & รับชำระเต็ม ฿${editTotalPrice.toLocaleString()} รวมกะ`
                      : !hasOrderAlreadyPaidDeposit(editingOrder) && editPaymentAction === 'DEPOSIT'
                      ? `✓ บันทึกราคา & รับมัดจำ ฿${editDepositAmount.toLocaleString()} รวมกะ`
                      : !hasOrderAlreadyPaidDeposit(editingOrder)
                      ? '⏸️ บันทึกข้อมูลพักบิล (ยังไม่คิดเงิน)'
                      : '✓ บันทึกการแก้ไขข้อมูล'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* 4.5 MODAL: POST-EDIT PAYMENT SUCCESS & PRINT SLIP/A4     */}
      {/* ======================================================== */}
      {editPaymentSuccessOrder && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in zoom-in-95 duration-200">
          <div className="bg-slate-900 border border-emerald-500/40 rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden text-white p-6 text-center space-y-4">
            <div className="w-16 h-16 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center mx-auto shadow-lg">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <div>
              <h3 className="text-base font-extrabold text-white">บันทึกราคา &amp; รับชำระเงินเข้ากะสำเร็จ!</h3>
              <p className="text-xs text-slate-300 mt-1">
                ออเดอร์ <span className="font-mono font-bold text-amber-300">{editPaymentSuccessOrder.orderNo}</span> ได้รับการบันทึกรายรับเข้ากะเรียบร้อยแล้ว
              </p>
            </div>

            <div className="p-3.5 bg-slate-950 rounded-2xl border border-slate-800 text-left space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">ลูกค้า:</span>
                <span className="font-bold text-white">{editPaymentSuccessOrder.customerName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">ยอดสั่งผลิตรวม:</span>
                <span className="font-mono font-bold text-white">฿{editPaymentSuccessOrder.totalPrice.toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">ยอดที่รับชำระเข้ากะครั้งนี้:</span>
                <span className="font-mono font-bold text-emerald-400">
                  ฿{editPaymentSuccessOrder.depositAmount.toLocaleString()} ({editPaymentSuccessOrder.depositPaymentMethod === 'PROMPTPAY' ? 'PromptPay QR' : 'เงินสด'})
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-800 pt-1">
                <span className="text-slate-400">ยอดค้างชำระคงเหลือ:</span>
                <span className={`font-mono font-bold ${editPaymentSuccessOrder.balanceDue > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                  {editPaymentSuccessOrder.balanceDue > 0 ? `฿${editPaymentSuccessOrder.balanceDue.toLocaleString()}` : '✓ ชำระครบถ้วน 100%'}
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const o = editPaymentSuccessOrder;
                  setReceiptOrder(o);
                  setReceiptPhase(o.paymentType === 'FULL' || (o.totalPrice > 0 && o.depositAmount >= o.totalPrice) ? 'FULL' : 'DEPOSIT');
                  setIsReceiptModalOpen(true);
                }}
                className="flex-1 py-2.5 px-4 bg-gradient-to-r from-sky-600 to-blue-700 hover:from-sky-700 hover:to-blue-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-md"
              >
                <Printer className="w-4 h-4" />
                <span>🧾 พิมพ์สลิป (58/80mm)</span>
              </button>
              <button
                type="button"
                onClick={() => handlePrintWorkOrderA4(editPaymentSuccessOrder)}
                className="flex-1 py-2.5 px-4 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-md"
              >
                <Printer className="w-4 h-4" />
                <span>🖨️ พิมพ์ใบสั่งตัด A4</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditPaymentSuccessOrder(null);
                  DualMonitorSync.broadcast({
                    cart: [],
                    subtotal: 0,
                    promoDiscount: 0,
                    netTotal: 0,
                    upsellPrompts: [],
                    customOrderPayment: null
                  });
                }}
                className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold"
              >
                เสร็จสิ้น
              </button>
            </div>
          </div>
        </div>
      )}

      {receiptOrder && (
        <CustomOrderReceiptModal
          isOpen={isReceiptModalOpen}
          order={receiptOrder}
          settings={settings}
          paymentPhase={receiptPhase}
          paidAmountThisTime={
            receiptPhase === 'HOLD'
              ? 0
              : receiptPhase === 'FINAL_PICKUP'
              ? (receiptOrder.finalPaidAmount ?? receiptOrder.balanceDue)
              : (receiptPhase === 'FULL' ? receiptOrder.totalPrice : receiptOrder.depositAmount)
          }
          paymentMethodThisTime={
            receiptPhase === 'FINAL_PICKUP'
              ? (receiptOrder.finalPaymentMethod || 'PROMPTPAY')
              : (receiptOrder.depositPaymentMethod || 'PROMPTPAY')
          }
          onClose={() => {
            setIsReceiptModalOpen(false);
            setReceiptOrder(null);
          }}
        />
      )}

      {/* ======================================================== */}
      {/* 5. MODAL: DELETE CUSTOM ORDER CONFIRMATION & CASH REVERT */}
      {/* ======================================================== */}
      {orderToDelete && (
        <div className="fixed inset-0 z-80 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in zoom-in-95 duration-200">
          <div className="bg-slate-900 border-2 border-rose-500/70 rounded-3xl shadow-2xl max-w-md w-full overflow-hidden text-white my-auto flex flex-col">
            
            {/* Header */}
            <div className="p-4 px-5 bg-gradient-to-r from-slate-950 via-slate-900 to-rose-950/80 border-b border-rose-500/30 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400 shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-extrabold text-sm text-white">ยืนยันลบออเดอร์สั่งตัด &amp; หักเงินออกจากกะ</h4>
                  <p className="text-[11px] text-rose-300 font-mono">เลขที่สั่ง: {orderToDelete.orderNo}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={isDeletingOrder}
                onClick={() => setOrderToDelete(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg disabled:opacity-50"
              >
                ✕
              </button>
            </div>

            {/* Content */}
            <div className="p-5 space-y-3.5 text-xs">
              
              {/* Order Info Summary */}
              <div className="p-3.5 bg-slate-950 rounded-2xl border border-slate-800 space-y-1.5">
                <div className="flex justify-between items-baseline">
                  <span className="text-slate-400">ลูกค้า:</span>
                  <span className="font-bold text-white text-right">{orderToDelete.customerName} ({orderToDelete.customerPhone})</span>
                </div>
                <div className="flex justify-between items-baseline">
                  <span className="text-slate-400">รายการ:</span>
                  <span className="font-bold text-amber-300 text-right truncate max-w-[200px]">{orderToDelete.itemDescription}</span>
                </div>
                <div className="flex justify-between items-baseline border-t border-slate-800/80 pt-1.5">
                  <span className="text-slate-400">ยอดสั่งตัดรวม:</span>
                  <span className="font-mono font-bold text-white">฿{orderToDelete.totalPrice.toLocaleString()}</span>
                </div>
                
                {/* Paid breakdown */}
                {orderToDelete.depositAmount > 0 && (
                  <div className="flex justify-between items-baseline text-emerald-400">
                    <span>• เงินมัดจำที่รับแล้ว:</span>
                    <span className="font-mono font-bold">
                      ฿{orderToDelete.depositAmount.toLocaleString()} ({orderToDelete.depositPaymentMethod === 'CASH' ? 'เงินสด' : 'PromptPay'})
                    </span>
                  </div>
                )}
                {(orderToDelete.finalPaidAmount || 0) > 0 && (
                  <div className="flex justify-between items-baseline text-emerald-400">
                    <span>• ยอดคงเหลือรับชำระแล้ว:</span>
                    <span className="font-mono font-bold">
                      ฿{(orderToDelete.finalPaidAmount || 0).toLocaleString()} ({orderToDelete.finalPaymentMethod === 'CASH' ? 'เงินสด' : 'PromptPay'})
                    </span>
                  </div>
                )}
              </div>

              {/* Automatic Reversal Warning */}
              <div className="p-3.5 bg-rose-950/40 border border-rose-500/40 rounded-2xl space-y-2 text-rose-200">
                <div className="font-extrabold text-rose-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>ระบบจะปรับปรุงข้อมูลต่อไปนี้ให้อัตโนมัติ:</span>
                </div>
                <ul className="space-y-1 text-[11px] list-disc list-inside text-rose-300/90 leading-relaxed">
                  <li>
                    <b>หักเงินออกจากกะแคชเชียร์:</b> หักยอดเงินสด/โอน และลดจำนวนบิลในกะ เพื่อให้ยอดเงินในลิ้นชักตรงกับความเป็นจริง
                  </li>
                  <li>
                    <b>ลบบิลขาย (Orders):</b> ลบบิลมัดจำและบิลส่งมอบออกจากประวัติการขาย และรายงานยอดขายรวม
                  </li>
                  <li>
                    <b>ลบออกจาก Cloud:</b> ซิงค์การลบขึ้น Supabase และบันทึกประวัติลบ ป้องกันการดึงข้อมูลกลับมาซ้ำ
                  </li>
                </ul>
              </div>

              {/* Action Buttons */}
              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={isDeletingOrder}
                  onClick={() => setOrderToDelete(null)}
                  className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition disabled:opacity-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={isDeletingOrder}
                  onClick={() => handleConfirmDeleteOrder(orderToDelete)}
                  className="flex-1 py-2.5 bg-gradient-to-r from-rose-600 to-rose-700 hover:from-rose-700 hover:to-rose-800 text-white rounded-xl text-xs font-black shadow-lg transition active:scale-95 disabled:opacity-50 flex items-center justify-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isDeletingOrder ? 'กำลังหักยอดและลบ...' : 'ยืนยันลบออเดอร์และหักเงิน'}</span>
                </button>
              </div>

            </div>
          </div>
        </div>
      )}

    </div>
  );
};
