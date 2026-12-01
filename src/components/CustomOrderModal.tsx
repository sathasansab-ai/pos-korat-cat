// src/components/CustomOrderModal.tsx
import React, { useState, useEffect } from 'react';
import { 
  Scissors, 
  Check, 
  X, 
  Printer, 
  FileText, 
  CheckCircle2, 
  Plus, 
  RotateCcw,
  Calendar,
  Phone,
  User,
  Users,
  Upload,
  Image as ImageIcon,
  Ruler,
  Sparkles,
  Search,
  Truck,
  QrCode,
  Download,
  Trash2,
  Camera,
  CreditCard,
  Banknote,
  Clock
} from 'lucide-react';
import { db } from '../db';
import type { 
  CustomMadeOrder, 
  CustomOrderItem,
  CustomOrderTeamMember,
  StoreSettings, 
  Order, 
  Shift, 
  UserAccount, 
  Customer, 
  GenderType, 
  CustomOrderCategory, 
  CustomOrderMeasurements 
} from '../types';
import { GENDER_CONFIG } from '../types';
import { CloudSync } from '../services/cloudSync';
import { ImageOptimizer } from '../services/imageOptimizer';
import { PromptPayService } from '../services/promptPay';
import { DualMonitorSync } from '../services/dualMonitorSync';
import { BarcodeGenerator } from '../services/barcodeGenerator';
import { MannequinFigure, renderMannequinSvgHtml } from './MannequinFigure';
import { lookupThaiPostalCode } from '../services/thaiPostalCode';
import { CustomOrderReceiptModal } from './CustomOrderReceiptModal';

interface CustomOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  staffName?: string;
  currentUser?: UserAccount | null;
  activeShift?: Shift | null;
  onOpenShiftRequired?: () => void;
  onShiftUpdated?: () => void;
}

const CATEGORY_OPTIONS: { id: CustomOrderCategory; label: string; icon: string }[] = [
  { id: 'SHIRT', label: 'เสื้อ (Shirt/Top)', icon: '👔' },
  { id: 'PANTS', label: 'กางเกง (Pants/Bottom)', icon: '👖' },
  { id: 'SET', label: 'ชุดเซ็ท (เสื้อ + กางเกง)', icon: '✨' },
  { id: 'DRESS', label: 'เดรส / ชุดกระโปรง', icon: '👗' },
  { id: 'JACKET', label: 'แจ็กเก็ต / สูท', icon: '🧥' },
  { id: 'BAG', label: 'กระเป๋าผ้า / ย่าม', icon: '👜' },
  { id: 'HAT', label: 'หมวกแก๊ป / บักเก็ต', icon: '🧢' },
  { id: 'OTHER', label: 'งานสั่งทำอื่นๆ', icon: '✂️' }
];

export const STANDARD_SIZES = ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', 'Free Size'];

export const CustomOrderModal: React.FC<CustomOrderModalProps> = ({
  isOpen,
  onClose,
  staffName,
  currentUser,
  activeShift,
  onOpenShiftRequired,
  onShiftUpdated
}) => {
  // Customer info & Member linking
  const [existingCustomers, setExistingCustomers] = useState<Customer[]>([]);
  const [memberSearchQuery, setMemberSearchQuery] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | undefined>(undefined);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerGender, setCustomerGender] = useState<GenderType>('FEMALE');

  // Multi-item Custom Orders State
  const [orderItems, setOrderItems] = useState<CustomOrderItem[]>([
    {
      id: `item-${Date.now()}-1`,
      categoryType: 'SHIRT',
      itemDescription: 'สั่งตัดเสื้อผ้าไหมลายอัตลักษณ์แมวโคราช x ปักลายฉลุเรือนทอง',
      sizeMode: 'STANDARD',
      standardSize: 'M',
      measurements: {
        chest: '',
        waist: '',
        shoulder: '',
        shirtLength: '',
        armLength: '',
        armHole: '',
        neck: '',
        wrist: '',
        waistPants: '',
        hipsPants: '',
        pantsLength: '',
        thigh: '',
        crotch: '',
        legOpening: '',
        customDimension: ''
      },
      fabricType: 'ผ้าไหมมัดหมี่ทอมือโคราช',
      specialInstructions: 'ปักลายฉลุทองแมวโคราช x เดินตะเข็บคู่ประณีต',
      referenceImageUrl: '',
      qty: 1,
      unitPrice: 3500,
      lineTotal: 3500
    }
  ]);
  const [activeItemIndex, setActiveItemIndex] = useState(0);

  // Group / Team Custom Orders State
  const [orderType, setOrderType] = useState<'INDIVIDUAL' | 'TEAM'>('INDIVIDUAL');
  const [teamName, setTeamName] = useState('');
  const [teamMembers, setTeamMembers] = useState<CustomOrderTeamMember[]>([
    {
      id: `member-${Date.now()}-1`,
      name: '',
      phone: '',
      photoUrl: '',
      notes: '',
      qty: 1,
      unitPrice: 250,
      lineTotal: 250
    }
  ]);

  // Category & Tailoring Measurements (for backwards compat and current active item)
  const [categoryType, setCategoryType] = useState<CustomOrderCategory>('SHIRT');
  const [measurements, setMeasurements] = useState<CustomOrderMeasurements>({
    chest: '',
    waist: '',
    shoulder: '',
    shirtLength: '',
    armLength: '',
    armHole: '',
    neck: '',
    wrist: '',
    waistPants: '',
    hipsPants: '',
    pantsLength: '',
    thigh: '',
    crotch: '',
    legOpening: '',
    customDimension: ''
  });

  // Fabric, Mockup & Order Details
  const [fabricType, setFabricType] = useState('ผ้าไหมมัดหมี่ทอมือโคราช');
  const [specialInstructions, setSpecialInstructions] = useState('ปักลายฉลุทองแมวโคราช x เดินตะเข็บคู่ประณีต');
  const [referenceImageUrl, setReferenceImageUrl] = useState<string>('');
  const [itemDescription, setItemDescription] = useState('สั่งตัดเสื้อผ้าไหมลายอัตลักษณ์แมวโคราช x ปักลายฉลุเรือนทอง');
  const [qty, setQty] = useState(1);
  const [totalPrice, setTotalPrice] = useState(3500);

  // Payment Type: Full (100%) vs Deposit vs Hold (พักไว้/รอราคา)
  const [paymentType, setPaymentType] = useState<'FULL' | 'DEPOSIT' | 'HOLD'>('DEPOSIT');
  const [depositAmount, setDepositAmount] = useState(1750); // 50% default
  const [paymentMethod, setPaymentMethod] = useState<'PROMPTPAY' | 'CASH'>('PROMPTPAY');
  const [deliveryMethod, setDeliveryMethod] = useState<'PICKUP_SHOP' | 'SHIPPING_ADDRESS'>('PICKUP_SHOP');
  const [shippingAddress, setShippingAddress] = useState('');
  const [shippingPostalCode, setShippingPostalCode] = useState('');
  const [shippingProvince, setShippingProvince] = useState('');
  const [shippingDistrict, setShippingDistrict] = useState('');
  const [shippingSubdistrict, setShippingSubdistrict] = useState('');
  const [shippingHouseDetails, setShippingHouseDetails] = useState('');
  const [subdistrictOptions, setSubdistrictOptions] = useState<string[]>([]);

  const handlePostalCodeChange = (zip: string) => {
    setShippingPostalCode(zip);
    const info = lookupThaiPostalCode(zip);
    if (info) {
      setShippingProvince(info.province);
      setShippingDistrict(info.district);
      setShippingSubdistrict(info.subdistrict);
      setSubdistrictOptions(info.subdistricts || [info.subdistrict]);
      const house = shippingHouseDetails.trim();
      const composed = `${house ? `${house} ` : ''}ต.${info.subdistrict} อ.${info.district} จ.${info.province} ${info.zipCode}`.trim();
      setShippingAddress(composed);
    }
  };

  const handleHouseDetailsChange = (house: string) => {
    setShippingHouseDetails(house);
    if (shippingProvince || shippingDistrict || shippingSubdistrict || shippingPostalCode) {
      const parts = [];
      if (house.trim()) parts.push(house.trim());
      if (shippingSubdistrict) parts.push(`ต.${shippingSubdistrict}`);
      if (shippingDistrict) parts.push(`อ.${shippingDistrict}`);
      if (shippingProvince) parts.push(`จ.${shippingProvince}`);
      if (shippingPostalCode) parts.push(shippingPostalCode);
      setShippingAddress(parts.join(' '));
    } else {
      setShippingAddress(house);
    }
  };

  const handleSubdistrictSelect = (sub: string) => {
    setShippingSubdistrict(sub);
    const house = shippingHouseDetails.trim();
    const parts = [];
    if (house) parts.push(house);
    parts.push(`ต.${sub}`);
    if (shippingDistrict) parts.push(`อ.${shippingDistrict}`);
    if (shippingProvince) parts.push(`จ.${shippingProvince}`);
    if (shippingPostalCode) parts.push(shippingPostalCode);
    setShippingAddress(parts.join(' '));
  };

  const updateComposedAddress = (house: string, sub: string, dist: string, prov: string, zip: string) => {
    const parts = [];
    if (house.trim()) parts.push(house.trim());
    if (sub.trim()) parts.push(`ต.${sub.trim()}`);
    if (dist.trim()) parts.push(`อ.${dist.trim()}`);
    if (prov.trim()) parts.push(`จ.${prov.trim()}`);
    if (zip.trim()) parts.push(zip.trim());
    setShippingAddress(parts.join(' '));
  };
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 10); // Default 10 days
    return d.toISOString().slice(0, 10);
  });
  const [notes, setNotes] = useState('');

  // View state: 'FORM' | 'SUCCESS_VIEW'
  const [viewState, setViewState] = useState<'FORM' | 'SUCCESS_VIEW'>('FORM');
  const [savedOrder, setSavedOrder] = useState<CustomMadeOrder | null>(null);
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);
  const [showPantsSection, setShowPantsSection] = useState(false);
  const [showShirtSection, setShowShirtSection] = useState(false);

  // Dynamic PromptPay QR Payload for deposit
  const promptPayPayload = (settings?.promptPayId && depositAmount > 0)
    ? PromptPayService.generatePayload(settings.promptPayId, depositAmount)
    : '';
  const qrImageUrl = promptPayPayload
    ? PromptPayService.getQrImageUrl(promptPayPayload, 260)
    : '';

  const loadData = async () => {
    const [cList, s] = await Promise.all([
      db.customers.toArray(),
      db.settings.get('current_store_settings')
    ]);
    setExistingCustomers(cList);
    if (s) setSettings(s);
  };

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

  const resetForm = () => {
    setSelectedCustomerId(undefined);
    setMemberSearchQuery('');
    setCustomerName('');
    setCustomerPhone('');
    setCustomerGender('FEMALE');
    setCategoryType('SHIRT');
    setMeasurements({
      chest: '',
      waist: '',
      shoulder: '',
      shirtLength: '',
      armLength: '',
      armHole: '',
      neck: '',
      wrist: '',
      waistPants: '',
      hipsPants: '',
      pantsLength: '',
      thigh: '',
      crotch: '',
      legOpening: '',
      customDimension: ''
    });
    setFabricType('ผ้าไหมมัดหมี่ทอมือโคราช');
    setSpecialInstructions('ปักลายฉลุทองแมวโคราช x เดินตะเข็บคู่ประณีต');
    setReferenceImageUrl('');
    setItemDescription('สั่งตัดเสื้อผ้าไหมลายอัตลักษณ์แมวโคราช x ปักลายฉลุเรือนทอง');
    setQty(1);
    setTotalPrice(3500);
    setPaymentType('DEPOSIT');
    setDepositAmount(1750);
    setPaymentMethod('PROMPTPAY');
    setDeliveryMethod('PICKUP_SHOP');
    setShippingAddress('');
    setShippingPostalCode('');
    setShippingProvince('');
    setShippingDistrict('');
    setShippingSubdistrict('');
    setShippingHouseDetails('');
    setSubdistrictOptions([]);
    setNotes('');
    setViewState('FORM');
    setSavedOrder(null);
    setOrderItems([
      {
        id: `item-${Date.now()}-1`,
        categoryType: 'SHIRT',
        itemDescription: 'สั่งตัดเสื้อผ้าไหมลายอัตลักษณ์แมวโคราช x ปักลายฉลุเรือนทอง',
        sizeMode: 'STANDARD',
        standardSize: 'M',
        measurements: {
          chest: '',
          waist: '',
          shoulder: '',
          shirtLength: '',
          armLength: '',
          armHole: '',
          neck: '',
          wrist: '',
          waistPants: '',
          hipsPants: '',
          pantsLength: '',
          thigh: '',
          crotch: '',
          legOpening: '',
          customDimension: ''
        },
        fabricType: 'ผ้าไหมมัดหมี่ทอมือโคราช',
        specialInstructions: 'ปักลายฉลุทองแมวโคราช x เดินตะเข็บคู่ประณีต',
        referenceImageUrl: '',
        qty: 1,
        unitPrice: 3500,
        lineTotal: 3500
      }
    ]);
    setActiveItemIndex(0);
    setOrderType('INDIVIDUAL');
    setTeamName('');
    setTeamMembers([
      {
        id: `member-${Date.now()}-1`,
        name: '',
        phone: '',
        photoUrl: '',
        notes: '',
        qty: 1,
        unitPrice: 250,
        lineTotal: 250
      }
    ]);
  };

  useEffect(() => {
    if (isOpen) {
      loadData();
      resetForm();
    }
  }, [isOpen]);

  // Synchronize Custom Order state with Customer-Facing 2nd Monitor
  useEffect(() => {
    if (!isOpen) return;

    DualMonitorSync.broadcast({
      cart: [],
      subtotal: totalPrice,
      promoDiscount: 0,
      netTotal: depositAmount,
      upsellPrompts: [],
      theme: settings?.customerScreenTheme,
      welcomeTitle: settings?.welcomeTitle,
      welcomeSubtitle: settings?.welcomeSubtitle,
      welcomeImageUrl: settings?.welcomeImageUrl,
      thankYouMessage: settings?.thankYouMessage,
      customOrderPayment: {
        orderNo: savedOrder ? savedOrder.orderNo : 'งานสั่งผลิตใหม่ (New Order)',
        customerName: customerName.trim() || 'ลูกค้าคนสำคัญ',
        customerPhone: customerPhone.trim(),
        itemDescription: itemDescription.trim() || 'สั่งตัดพิเศษ Haute Couture',
        categoryLabel: CATEGORY_OPTIONS.find(c => c.id === categoryType)?.label,
        fabricType: fabricType.trim(),
        totalAmount: totalPrice,
        depositAmount: depositAmount,
        balanceDue: Math.max(0, totalPrice - depositAmount),
        dueDate: dueDate,
        qrImageUrl: paymentType === 'HOLD' ? '' : qrImageUrl,
        promptPayId: settings?.promptPayId,
        paymentMethod: paymentMethod,
        status: paymentType === 'HOLD' ? 'HOLD' : (viewState === 'SUCCESS_VIEW' ? 'DEPOSIT_PAID' : 'PENDING_DEPOSIT')
      }
    });
  }, [
    isOpen,
    customerName,
    customerPhone,
    itemDescription,
    categoryType,
    fabricType,
    totalPrice,
    depositAmount,
    dueDate,
    qrImageUrl,
    settings,
    paymentMethod,
    paymentType,
    viewState,
    savedOrder
  ]);

  // Reset custom order display on dual screen when component unmounts
  useEffect(() => {
    return () => {
      DualMonitorSync.broadcast({
        cart: [],
        subtotal: 0,
        promoDiscount: 0,
        netTotal: 0,
        upsellPrompts: [],
        customOrderPayment: null
      });
    };
  }, []);

  if (!isOpen) return null;

  // Auto-fill member if selected
  const handleSelectMember = (c: Customer) => {
    setSelectedCustomerId(c.id);
    setCustomerName(c.name);
    setCustomerPhone(c.phone);
    if (c.gender) setCustomerGender(c.gender);
    if (c.address) setShippingAddress(c.address);
    setMemberSearchQuery('');
  };

  const handlePriceChange = (val: number) => {
    setTotalPrice(val);
    if (paymentType === 'HOLD') {
      setDepositAmount(0);
    } else if (paymentType === 'FULL') {
      setDepositAmount(val);
    } else {
      setDepositAmount(Math.round(val / 2));
    }
  };

  const handlePaymentTypeToggle = (type: 'FULL' | 'DEPOSIT' | 'HOLD') => {
    setPaymentType(type);
    if (type === 'HOLD') {
      setDepositAmount(0);
    } else if (type === 'FULL') {
      setDepositAmount(totalPrice);
    } else {
      setDepositAmount(Math.round(totalPrice / 2));
    }
  };

  const handleResetPricesToZeroForHold = () => {
    setOrderItems(prev => prev.map(it => ({ ...it, unitPrice: 0, lineTotal: 0 })));
    setTeamMembers(prev => prev.map(m => ({ ...m, unitPrice: 0, lineTotal: 0 })));
    setTotalPrice(0);
    setDepositAmount(0);
  };

  // Multi-item custom order helpers
  const handleAddItem = () => {
    const nextIdx = orderItems.length + 1;
    const newItem: CustomOrderItem = {
      id: `item-${Date.now()}-${nextIdx}`,
      categoryType: 'SHIRT',
      itemDescription: `รายการสั่งตัด #${nextIdx}`,
      sizeMode: 'STANDARD',
      standardSize: 'M',
      measurements: {
        chest: '',
        waist: '',
        shoulder: '',
        shirtLength: '',
        armLength: '',
        armHole: '',
        neck: '',
        wrist: '',
        waistPants: '',
        hipsPants: '',
        pantsLength: '',
        thigh: '',
        crotch: '',
        legOpening: '',
        customDimension: ''
      },
      fabricType: 'ผ้าไหมมัดหมี่ทอมือโคราช',
      specialInstructions: '',
      referenceImageUrl: '',
      qty: 1,
      unitPrice: 1500,
      lineTotal: 1500
    };
    const nextItems = [...orderItems, newItem];
    setOrderItems(nextItems);
    setActiveItemIndex(nextItems.length - 1);
    const newTotal = nextItems.reduce((acc, it) => acc + (it.lineTotal || (it.qty * it.unitPrice)), 0);
    setTotalPrice(newTotal);
    if (paymentType === 'HOLD') {
      setDepositAmount(0);
    } else if (paymentType === 'FULL') {
      setDepositAmount(newTotal);
    } else {
      setDepositAmount(Math.round(newTotal / 2));
    }
  };

  const handleRemoveItem = (index: number) => {
    if (orderItems.length <= 1) {
      alert('คำสั่งผลิตต้องมีอย่างน้อย 1 รายการ');
      return;
    }
    const nextItems = orderItems.filter((_, i) => i !== index);
    setOrderItems(nextItems);
    setActiveItemIndex(Math.max(0, index - 1));
    const newTotal = nextItems.reduce((acc, it) => acc + (it.lineTotal || (it.qty * it.unitPrice)), 0);
    setTotalPrice(newTotal);
    if (paymentType === 'HOLD') {
      setDepositAmount(0);
    } else if (paymentType === 'FULL') {
      setDepositAmount(newTotal);
    } else {
      setDepositAmount(Math.round(newTotal / 2));
    }
  };

  const handleUpdateActiveItem = (updates: Partial<CustomOrderItem>) => {
    setOrderItems(prev => {
      const next = [...prev];
      const cur = next[activeItemIndex];
      if (!cur) return prev;
      const qty = updates.qty !== undefined ? Math.max(1, updates.qty) : cur.qty;
      const unitPrice = updates.unitPrice !== undefined ? Math.max(0, updates.unitPrice) : cur.unitPrice;
      const lineTotal = qty * unitPrice;
      next[activeItemIndex] = {
        ...cur,
        ...updates,
        qty,
        unitPrice,
        lineTotal
      };
      const newTotal = next.reduce((acc, it) => acc + (it.lineTotal || (it.qty * it.unitPrice)), 0);
      setTotalPrice(newTotal);
      if (paymentType === 'HOLD') {
        setDepositAmount(0);
      } else if (paymentType === 'FULL') {
        setDepositAmount(newTotal);
      } else {
        setDepositAmount(Math.round(newTotal / 2));
      }
      return next;
    });
  };

  const updateActiveMeasurement = (key: keyof CustomOrderMeasurements, value: string) => {
    setOrderItems(prev => {
      const next = [...prev];
      const cur = next[activeItemIndex];
      if (!cur) return prev;
      next[activeItemIndex] = {
        ...cur,
        measurements: {
          ...(cur.measurements || {}),
          [key]: value
        }
      };
      return next;
    });
  };

  const handleActivePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const base64 = await ImageOptimizer.resizeAndCompress(file, 800, 800, 0.85);
      handleUpdateActiveItem({ referenceImageUrl: base64 });
    } catch {
      alert('ไม่สามารถประมวลผลรูปภาพได้');
    }
  };

  // Team custom order handlers
  const handleAddTeamMember = () => {
    const nextIdx = teamMembers.length + 1;
    const defaultPrice = teamMembers.length > 0 ? (teamMembers[teamMembers.length - 1].unitPrice || 250) : 250;
    const newMember: CustomOrderTeamMember = {
      id: `member-${Date.now()}-${nextIdx}`,
      name: '',
      phone: '',
      photoUrl: '',
      notes: '',
      qty: 1,
      unitPrice: defaultPrice,
      lineTotal: defaultPrice
    };
    const nextList = [...teamMembers, newMember];
    setTeamMembers(nextList);
    const newTotal = nextList.reduce((acc, m) => acc + (m.lineTotal || (m.qty * m.unitPrice)), 0);
    setTotalPrice(newTotal);
    if (paymentType === 'HOLD') {
      setDepositAmount(0);
    } else if (paymentType === 'FULL') {
      setDepositAmount(newTotal);
    } else {
      setDepositAmount(Math.round(newTotal / 2));
    }
  };

  const handleRemoveTeamMember = (index: number) => {
    if (teamMembers.length <= 1) {
      alert('คำสั่งผลิตแบบเป็นทีมต้องมีสมาชิกอย่างน้อย 1 ท่าน');
      return;
    }
    const nextList = teamMembers.filter((_, i) => i !== index);
    setTeamMembers(nextList);
    const newTotal = nextList.reduce((acc, m) => acc + (m.lineTotal || (m.qty * m.unitPrice)), 0);
    setTotalPrice(newTotal);
    if (paymentType === 'HOLD') {
      setDepositAmount(0);
    } else if (paymentType === 'FULL') {
      setDepositAmount(newTotal);
    } else {
      setDepositAmount(Math.round(newTotal / 2));
    }
  };

  const handleUpdateTeamMember = (index: number, updates: Partial<CustomOrderTeamMember>) => {
    setTeamMembers(prev => {
      const next = [...prev];
      const cur = next[index];
      if (!cur) return prev;
      const qty = updates.qty !== undefined ? Math.max(1, updates.qty) : cur.qty;
      const unitPrice = updates.unitPrice !== undefined ? Math.max(0, updates.unitPrice) : cur.unitPrice;
      const lineTotal = qty * unitPrice;
      next[index] = {
        ...cur,
        ...updates,
        qty,
        unitPrice,
        lineTotal
      };
      const newTotal = next.reduce((acc, m) => acc + (m.lineTotal || (m.qty * m.unitPrice)), 0);
      setTotalPrice(newTotal);
      if (paymentType === 'HOLD') {
        setDepositAmount(0);
      } else if (paymentType === 'FULL') {
        setDepositAmount(newTotal);
      } else {
        setDepositAmount(Math.round(newTotal / 2));
      }
      return next;
    });
  };

  const handleTeamMemberPhotoUpload = async (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const base64 = await ImageOptimizer.resizeAndCompress(file, 900, 900, 0.85);
      handleUpdateTeamMember(index, { photoUrl: base64 });
    } catch {
      alert('ไม่สามารถประมวลผลรูปภาพได้');
    }
  };

  const updateMeasurement = (key: keyof CustomOrderMeasurements, value: string) => {
    updateActiveMeasurement(key, value);
    setMeasurements(prev => ({ ...prev, [key]: value }));
  };

  // Upload mockup / reference fabric photo
  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const base64 = await ImageOptimizer.resizeAndCompress(file, 800, 800, 0.85);
      setReferenceImageUrl(base64);
      handleUpdateActiveItem({ referenceImageUrl: base64 });
    } catch {
      alert('ไม่สามารถประมวลผลรูปภาพได้');
    }
  };

  const handleSaveOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const isHoldOrder = paymentType === 'HOLD';

    if (!isHoldOrder && !activeShift) {
      alert('⚠️ ไม่สามารถรับเงินมัดจำหรือรับชำระเต็มจำนวนได้!\nเนื่องจาก "ยังไม่ได้เปิดกะทำงาน"\n\nกรุณาไปที่เมนู "กะพนักงาน" เพื่อเปิดกะรับเงินก่อนครับ (หรือเลือกโหมด "พักไว้ก่อน / รอราคา" เพื่อบันทึกข้อมูลวัดตัวไว้ก่อนได้)');
      onClose();
      if (onOpenShiftRequired) onOpenShiftRequired();
      return;
    }

    if (!customerName.trim() || !customerPhone.trim()) {
      alert('กรุณากรอกชื่อลูกค้า และเบอร์โทรศัพท์ให้ครบถ้วน');
      return;
    }

    if (!isHoldOrder && totalPrice <= 0) {
      alert('กรุณาระบุยอดเงินสั่งผลิตให้มากกว่า 0 บาท (หรือเลือก "พักไว้ก่อน / รอราคา" หากยังไม่ทราบราคา)');
      return;
    }

    const cashierId = currentUser?.id || activeShift?.cashierId || 'staff';
    const cashierName = currentUser?.name || staffName || activeShift?.cashierName || 'พนักงาน';
    const shiftId = activeShift?.id || '';
    const branch = activeShift?.branch || 'SHOP';

    const orderNo = `CUST-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`;
    
    let newOrder: CustomMadeOrder;
    let effectiveDeposit: number;
    let balanceDue: number;

    if (orderType === 'TEAM') {
      if (!teamName.trim()) {
        alert('กรุณากรอกชื่อทีม / หน่วยงาน (เช่น ทีมเสื้อฮาวายเรือนโคราช)');
        return;
      }
      if (!customerName.trim() || !customerPhone.trim()) {
        alert('กรุณากรอกชื่อผู้ประสานงานหลัก และเบอร์โทรศัพท์สำหรับติดต่อ');
        return;
      }
      const validMembers = teamMembers.filter(m => m.name.trim());
      if (validMembers.length === 0) {
        alert('กรุณาระบุชื่อสมาชิกในทีมอย่างน้อย 1 ท่าน');
        return;
      }
      const teamTotalQty = teamMembers.reduce((sum, m) => sum + (m.qty || 1), 0);
      const teamTotalPrice = teamMembers.reduce((sum, m) => sum + (m.lineTotal || (m.qty * m.unitPrice)), 0);
      if (!isHoldOrder && teamTotalPrice <= 0) {
        alert('ยอดสั่งผลิตรวมต้องมากกว่า 0 บาท (หรือเลือก "พักไว้ก่อน / รอราคา" หากยังไม่ทราบราคา)');
        return;
      }

      effectiveDeposit = isHoldOrder ? 0 : (paymentType === 'FULL' ? teamTotalPrice : depositAmount);
      balanceDue = Math.max(0, teamTotalPrice - effectiveDeposit);

      newOrder = {
        id: `co-${Date.now()}`,
        orderNo,
        createdAt: new Date().toISOString(),
        staffName: cashierName,
        branch,
        customerId: selectedCustomerId,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerGender,
        categoryType: 'SET',
        deliveryMethod,
        shippingAddress: deliveryMethod === 'SHIPPING_ADDRESS' ? shippingAddress.trim() : undefined,
        dueDate,
        itemDescription: `${teamName.trim()} (สั่งตัดทีม ${teamMembers.length} คน รวม ${teamTotalQty} ตัว)`,
        qty: teamTotalQty,
        totalPrice: teamTotalPrice,
        depositAmount: effectiveDeposit,
        balanceDue,
        depositPaymentMethod: paymentMethod,
        status: isHoldOrder ? 'HOLD' : 'PENDING_PRODUCTION',
        notes: notes.trim(),
        paymentType,
        orderType: 'TEAM',
        teamName: teamName.trim(),
        teamMembers: teamMembers
      };
    } else {
      effectiveDeposit = isHoldOrder ? 0 : (paymentType === 'FULL' ? totalPrice : depositAmount);
      balanceDue = Math.max(0, totalPrice - effectiveDeposit);

      const primaryItem = orderItems[0] || {};
      const effectiveCategory = primaryItem.categoryType || 'SHIRT';
      const effectiveDescription = orderItems.length === 1
        ? (primaryItem.itemDescription || 'สั่งตัดพิเศษ')
        : `${primaryItem.itemDescription || 'สั่งตัดพิเศษ'} (รวม ${orderItems.length} รายการ)`;
      const effectiveTotalQty = orderItems.reduce((sum, it) => sum + (it.qty || 1), 0);

      newOrder = {
        id: `co-${Date.now()}`,
        orderNo,
        createdAt: new Date().toISOString(),
        staffName: cashierName,
        branch,
        customerId: selectedCustomerId,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerGender,
        categoryType: effectiveCategory,
        measurements: primaryItem.measurements || measurements,
        referenceImageUrl: primaryItem.referenceImageUrl || referenceImageUrl || undefined,
        fabricType: primaryItem.fabricType || fabricType.trim() || undefined,
        specialInstructions: primaryItem.specialInstructions || specialInstructions.trim() || undefined,
        deliveryMethod,
        shippingAddress: deliveryMethod === 'SHIPPING_ADDRESS' ? shippingAddress.trim() : undefined,
        dueDate,
        itemDescription: effectiveDescription,
        qty: effectiveTotalQty,
        totalPrice,
        depositAmount: effectiveDeposit,
        balanceDue,
        depositPaymentMethod: paymentMethod,
        status: isHoldOrder ? 'HOLD' : 'PENDING_PRODUCTION',
        notes: notes.trim(),
        items: orderItems,
        paymentType,
        orderType: 'INDIVIDUAL',
        sizeMode: primaryItem.sizeMode || 'STANDARD',
        standardSize: primaryItem.standardSize || 'M'
      };
    }

    // 1. บันทึกลงตารางงานสั่งผลิต
    await db.customOrders.add(newOrder);
    CloudSync.pushCustomOrder(newOrder);

    // 2. นำยอดเงินเข้ากะพนักงาน (เฉพาะกรณีที่ไม่ได้ Hold และมีการรับชำระเงินจริง)
    if (!isHoldOrder && effectiveDeposit > 0 && activeShift) {
      const isCash = paymentMethod === 'CASH';
      const updatedShift: Shift = {
        ...activeShift,
        totalCashSales: (activeShift.totalCashSales || 0) + (isCash ? effectiveDeposit : 0),
        totalPromptPaySales: (activeShift.totalPromptPaySales || 0) + (!isCash ? effectiveDeposit : 0),
        totalTransactions: (activeShift.totalTransactions || 0) + 1
      };
      await db.shifts.put(updatedShift);
      CloudSync.pushShift(updatedShift);
      if (onShiftUpdated) onShiftUpdated();

      // 3. สร้างบิลขายลงใน db.orders
      const billItems = newOrder.orderType === 'TEAM' && newOrder.teamMembers && newOrder.teamMembers.length > 0
        ? newOrder.teamMembers.map((m, idx) => ({
            variantId: `custom-team-${newOrder.id}-${idx}`,
            productName: `[สั่งตัดทีม: ${newOrder.teamName}] ${m.name}`,
            sku: `${newOrder.orderNo}-M${idx + 1}`,
            barcode: newOrder.orderNo,
            attributes: {
              'ประเภท': 'สั่งตัดเป็นทีม',
              'สมาชิก': m.name,
              'หมายเหตุ': m.notes || '-'
            },
            qty: m.qty || 1,
            unitPrice: paymentType === 'FULL'
              ? (m.unitPrice || 0)
              : (newOrder.totalPrice > 0 ? Math.round((((m.unitPrice || 0) * (m.qty || 1)) / newOrder.totalPrice) * effectiveDeposit) : 0),
            costPrice: 0,
            lineTotal: paymentType === 'FULL'
              ? (m.lineTotal || (m.qty * m.unitPrice))
              : (newOrder.totalPrice > 0 ? Math.round(((m.lineTotal || (m.qty * m.unitPrice)) / newOrder.totalPrice) * effectiveDeposit) : 0)
          }))
        : orderItems.map((it, idx) => ({
            variantId: `custom-order-${newOrder.id}-${idx}`,
            productName: `[สั่งตัด] ${it.itemDescription || 'รายการสั่งตัด'}${it.sizeMode === 'STANDARD' && it.standardSize ? ` (${it.standardSize})` : ''}`,
            sku: `${newOrder.orderNo}-${idx + 1}`,
            barcode: newOrder.orderNo,
            attributes: {
              'ประเภท': it.categoryType || 'SHIRT',
              'ไซส์': it.sizeMode === 'STANDARD' ? (it.standardSize || 'M') : 'วัดตัวเฉพาะบุคคล',
              'ผ้า': it.fabricType || '-'
            },
            qty: it.qty || 1,
            unitPrice: paymentType === 'FULL'
              ? it.unitPrice
              : (totalPrice > 0 ? Math.round(((it.unitPrice * (it.qty || 1)) / totalPrice) * effectiveDeposit) : 0),
            costPrice: 0,
            lineTotal: paymentType === 'FULL'
              ? it.lineTotal
              : (totalPrice > 0 ? Math.round((it.lineTotal / totalPrice) * effectiveDeposit) : 0)
          }));

      const depositBill: Order = {
        id: `ord-dep-${Date.now()}`,
        localOrderId: `${paymentType === 'FULL' ? 'FULL' : 'DEP'}-${newOrder.orderNo}`,
        timestamp: new Date().toISOString(),
        cashierId: cashierId,
        cashierName: cashierName,
        shiftId: shiftId,
        customerId: selectedCustomerId,
        customerName: newOrder.customerName,
        customerGender,
        branch,
        items: billItems,
        subtotal: effectiveDeposit,
        promoDiscount: 0,
        netTotal: effectiveDeposit,
        payments: [{
          method: paymentMethod === 'CASH' ? 'CASH' : 'PROMPTPAY',
          amount: effectiveDeposit
        }],
        cashReceived: paymentMethod === 'CASH' ? effectiveDeposit : undefined,
        changeGiven: 0,
        status: 'COMPLETED',
        isSynced: false
      };

      await db.orders.add(depositBill);
      CloudSync.pushOrder(depositBill);
    }

    setSavedOrder(newOrder);
    setViewState('SUCCESS_VIEW');
  };

  // สร้างเอกสาร HTML ขนาด A4 มาตรฐาน พร้อมอินโฟกราฟิกหุ่นสัดส่วน และ PromptPay QR ชำระเงิน
  const generateA4Html = (order: CustomMadeOrder) => {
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

    // Dynamic QR for printable A4: For remaining balance due (or deposit/total), hide if HOLD with 0 price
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

    // Code 128 Barcode for quick scanning at POS when customer picks up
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

    const printContent = `
      <!DOCTYPE html>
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
                ผู้ประสานงานหลัก: <b>${order.customerName}</b> | โทร: <b>${order.customerPhone}</b> | จำนวนสมาชิก: <b>${order.teamMembers.length} ท่าน</b> | รวมทั้งสิ้น: <b>${order.qty} ตัว</b>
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
            <b>เงื่อนไขการสั่งผลิต:</b><br>
            1. ทางร้านขอสงวนสิทธิ์การคืนเงินมัดจำกรณีลูกค้ายกเลิกคำสั่งผลิตหลังจากเริ่มกระบวนการตัดเย็บ/พิมพ์ผ้าแล้ว<br>
            2. กรุณานำใบยืนยันการสั่งซื้อฉบับนี้ หรือภาพถ่าย มาแสดงพร้อมชำระยอดค้างชำระในวันมารับสินค้า<br>
            3. หากมีข้อสงสัยหรือต้องการปรับแก้ขนาด กรุณาติดต่อทางร้านล่วงหน้าอย่างน้อย 3 วันทำการ
          </div>

          <table class="signature-table">
            <tr>
              <td>
                <div class="sig-line"></div>
                <div style="font-weight: 700;">( ${order.staffName} )</div>
                <div style="font-size: 10px; color: #64748b;">พนักงานผู้รับคำสั่งผลิต / ช่างวัดตัว</div>
              </td>
              <td>
                <div class="sig-line"></div>
                <div style="font-weight: 700;">( ${order.customerName} )</div>
                <div style="font-size: 10px; color: #64748b;">ลูกค้าผู้สั่งผลิต / ผู้ยืนยันสัดส่วน</div>
              </td>
            </tr>
          </table>
        </body>
      </html>
    `;
    return printContent;
  };

  const handleDownloadA4Document = (order: CustomMadeOrder) => {
    const htmlContent = generateA4Html(order);
    const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ใบสั่งผลิต-${order.orderNo}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handlePrintA4 = (order: CustomMadeOrder) => {
    const htmlContent = generateA4Html(order);
    const w = window.open('', '_blank');
    if (w) {
      w.document.write(htmlContent);
      w.document.close();
      w.focus();
      setTimeout(() => w.print(), 350);
      return;
    }

    // Fallback if popup blocked by browser
    let iframe = document.getElementById('custom-order-print-iframe') as HTMLIFrameElement;
    if (!iframe) {
      iframe = document.createElement('iframe');
      iframe.id = 'custom-order-print-iframe';
      iframe.style.position = 'fixed';
      iframe.style.top = '-9999px';
      iframe.style.left = '-9999px';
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
  };

  const currentItem: CustomOrderItem = orderItems[activeItemIndex] || orderItems[0] || ({
    id: 'item-default',
    categoryType: 'SHIRT',
    itemDescription: 'รายการสั่งตัด #1',
    sizeMode: 'STANDARD',
    standardSize: 'M',
    measurements: {},
    fabricType: '',
    specialInstructions: '',
    referenceImageUrl: '',
    qty: 1,
    unitPrice: 0,
    lineTotal: 0
  } as CustomOrderItem);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto select-none">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl max-w-5xl w-full overflow-hidden text-white my-auto animate-in zoom-in-95 duration-200 flex flex-col max-h-[92vh]">
        
        {/* Header */}
        <div className="p-4 px-6 border-b border-slate-800 flex items-center justify-between bg-slate-950 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400">
              <Scissors className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-white">ระบบงานสั่งตัด / สั่งผลิต Haute Couture &amp; มัดจำ 50%</h3>
              <p className="text-[11px] text-slate-400">บันทึกสัดส่วนวัดตัว พร้อมอินโฟกราฟิกหุ่นลายเส้น และออกใบสั่งตัดขนาด A4</p>
            </div>
          </div>
          <button 
            type="button" 
            onClick={handleClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-xl hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto flex-1">
          
          {viewState === 'SUCCESS_VIEW' && savedOrder ? (
            /* SUCCESS VIEW */
            <div className="space-y-6 text-center py-4">
              {(() => {
                const isHoldSaved = savedOrder.status === 'HOLD' || savedOrder.paymentType === 'HOLD';
                const isFullSaved = !isHoldSaved && (savedOrder.paymentType === 'FULL' || (savedOrder.totalPrice > 0 && savedOrder.depositAmount >= savedOrder.totalPrice));
                return (
                  <>
                    <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto shadow-lg border ${
                      isHoldSaved
                        ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-300'
                        : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400'
                    }`}>
                      {isHoldSaved ? <Clock className="w-8 h-8" /> : <CheckCircle2 className="w-8 h-8" />}
                    </div>

                    <div>
                      <h4 className="text-base font-extrabold text-white">
                        {isHoldSaved
                          ? 'บันทึกพักงานสั่งตัดไว้เรียบร้อย! (ยังไม่คิดเงิน)'
                          : 'บันทึกใบสั่งผลิตสำเร็จเรียบร้อย!'}
                      </h4>
                      <p className="text-xs text-slate-400 mt-1">
                        เลขที่ใบสั่ง: <span className="font-mono font-bold text-amber-400">{savedOrder.orderNo}</span>
                      </p>
                    </div>

                    {/* Order Summary Card */}
                    <div className="p-4 bg-slate-950/80 rounded-2xl border border-slate-800 text-left text-xs space-y-2 max-w-md mx-auto">
                      <div className="flex justify-between">
                        <span className="text-slate-400">ลูกค้า:</span>
                        <span className="font-bold text-white">{savedOrder.customerName} ({savedOrder.customerPhone})</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">ประเภท / รายละเอียด:</span>
                        <span className="font-bold text-slate-200">{savedOrder.itemDescription}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">วันกำหนดนัดรับ:</span>
                        <span className="font-bold text-amber-400">{savedOrder.dueDate}</span>
                      </div>
                      <div className="border-t border-slate-800 pt-2 flex justify-between">
                        <span className="text-slate-400">ยอดรวมทั้งสิ้น:</span>
                        <span className="font-bold text-white font-mono">
                          {savedOrder.totalPrice > 0 ? `฿${savedOrder.totalPrice.toLocaleString()}` : 'รอสรุปราคา'}
                        </span>
                      </div>
                      {isHoldSaved ? (
                        <div className="flex justify-between text-indigo-300 font-bold border-t border-slate-800 pt-1">
                          <span>สถานะการชำระ:</span>
                          <span>⏸️ พักบิลไว้ก่อน (ยังไม่คิดเงินเข้ากะ)</span>
                        </div>
                      ) : isFullSaved ? (
                        <div className="flex justify-between text-emerald-400 font-bold border-t border-slate-800 pt-1">
                          <span>สถานะการชำระ:</span>
                          <span>✓ ชำระเต็มจำนวนแล้ว (100%)</span>
                        </div>
                      ) : (
                        <>
                          <div className="flex justify-between text-emerald-400">
                            <span>มัดจำที่ชำระแล้ว:</span>
                            <span className="font-bold font-mono">฿{savedOrder.depositAmount.toLocaleString()}</span>
                          </div>
                          <div className="flex justify-between text-rose-400 font-bold border-t border-slate-800 pt-1">
                            <span>ยอดค้างชำระคงเหลือ:</span>
                            <span className="font-mono">฿{savedOrder.balanceDue.toLocaleString()}</span>
                          </div>
                        </>
                      )}
                    </div>

                    {/* Notice Card */}
                    <div className={`p-3 rounded-2xl max-w-md mx-auto text-xs flex items-center gap-2.5 text-left border ${
                      isHoldSaved
                        ? 'bg-indigo-950/40 border-indigo-500/30 text-indigo-200'
                        : 'bg-sky-950/40 border-sky-500/30 text-sky-200'
                    }`}>
                      {isHoldSaved ? <Clock className="w-5 h-5 text-indigo-400 flex-shrink-0" /> : <QrCode className="w-5 h-5 text-sky-400 flex-shrink-0" />}
                      <div>
                        {isHoldSaved ? (
                          <>
                            <span className="font-bold text-white">บันทึกข้อมูลวัดตัวไว้ในคิว "พักไว้ / รอราคา" แล้ว</span>
                            <p className="text-[11px] text-indigo-200/80 mt-0.5">
                              เมื่อทราบราคาหรือพร้อมรับเงิน ให้ไปที่ปุ่ม <b>"คิวสั่งตัด/รับของ"</b> &gt; กด <b>"ใส่ราคา &amp; คิดเงินเข้ากะ"</b> เพื่อพิมพ์ใบให้ลูกค้าและคิดเงินรวมกะได้ทันที
                            </p>
                          </>
                        ) : savedOrder.balanceDue > 0 ? (
                          <>
                            <span className="font-bold text-white">ระบบแนบ PromptPay QR ลงในใบสั่งตัด A4 ให้เรียบร้อย</span>
                            <p className="text-[11px] text-sky-300/80 mt-0.5">
                              ลูกค้าสามารถนำเอกสาร A4 นี้มาสแกนจ่ายยอดคงเหลือ (฿{savedOrder.balanceDue.toLocaleString()}) ผ่านมือถือในวันรับสินค้าได้ทันที
                            </p>
                          </>
                        ) : (
                          <>
                            <span className="font-bold text-emerald-300">ชำระเต็มจำนวนเรียบร้อย 100%</span>
                            <p className="text-[11px] text-sky-300/80 mt-0.5">
                              ไม่มียอดค้างชำระในวันรับสินค้า ระบบระบุสถานะชำระครบถ้วนในเอกสาร A4 แล้ว
                            </p>
                          </>
                        )}
                      </div>
                    </div>
                  </>
                );
              })()}

              {/* Print & Download Action Buttons */}
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsReceiptModalOpen(true)}
                  className="w-full sm:w-auto px-6 py-3 bg-gradient-to-r from-sky-600 to-blue-700 hover:from-sky-700 hover:to-blue-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-lg transition active:scale-95"
                >
                  <Printer className="w-4 h-4" />
                  <span>🧾 พิมพ์สลิปใบเสร็จ (58/80mm)</span>
                </button>

                <button
                  type="button"
                  onClick={() => handlePrintA4(savedOrder)}
                  className="w-full sm:w-auto px-6 py-3 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-lg transition active:scale-95"
                >
                  <Printer className="w-4 h-4" />
                  <span>🖨️ พิมพ์ใบสั่งตัด A4</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleDownloadA4Document(savedOrder)}
                  className="w-full sm:w-auto px-5 py-3 bg-slate-800 hover:bg-slate-700 text-emerald-400 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition border border-emerald-500/40"
                >
                  <Download className="w-4 h-4" />
                  <span>📥 บันทึก PDF / HTML ลงเครื่อง</span>
                </button>

                <button
                  type="button"
                  onClick={resetForm}
                  className="w-full sm:w-auto px-5 py-3 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition"
                >
                  <Plus className="w-4 h-4" />
                  <span>+ ออกใบสั่งผลิตใหม่</span>
                </button>
              </div>
            </div>
          ) : (
            /* FORM VIEW */
            <form onSubmit={handleSaveOrder} className="space-y-5">
              {!activeShift && (
                <div className="p-3 bg-rose-500/20 border border-rose-500/50 rounded-xl text-rose-200 text-xs flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-lg">⚠️</span>
                    <div>
                      <div className="font-bold text-white">ยังไม่มีกะพนักงานเปิดอยู่!</div>
                      <div className="text-[11px] text-rose-300">ต้องเปิดกะก่อนหากรับเงินมัดจำ/จ่ายเต็ม (หรือเลือกโหมด <b>"พักไว้ก่อน / รอราคา"</b> เพื่อบันทึกข้อมูลวัดตัวไว้ก่อนได้)</div>
                    </div>
                  </div>
                  {onOpenShiftRequired && (
                    <button
                      type="button"
                      onClick={() => {
                        handleClose();
                        onOpenShiftRequired();
                      }}
                      className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold transition flex-shrink-0"
                    >
                      ไปเปิดกะรับเงิน
                    </button>
                  )}
                </div>
              )}

              {/* Mode Switch: 👤 สั่งตัดรายบุคคล vs 👥 สั่งตัดแบบเป็นทีม (ยกเซ็ท / กลุ่ม) */}
              <div className="grid grid-cols-2 gap-3 p-1.5 bg-slate-950/80 rounded-2xl border border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setOrderType('INDIVIDUAL');
                    const indTotal = orderItems.reduce((acc, it) => acc + (it.lineTotal || (it.qty * it.unitPrice)), 0);
                    setTotalPrice(indTotal);
                    setDepositAmount(paymentType === 'HOLD' ? 0 : paymentType === 'FULL' ? indTotal : Math.round(indTotal / 2));
                  }}
                  className={`py-2.5 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 border ${
                    orderType === 'INDIVIDUAL'
                      ? 'bg-amber-600 text-white border-amber-500 shadow-md ring-2 ring-amber-400/50'
                      : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  <User className="w-4 h-4" />
                  <span>👤 สั่งตัดรายบุคคล (Individual Order)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOrderType('TEAM');
                    const teamTotal = teamMembers.reduce((acc, m) => acc + (m.lineTotal || (m.qty * m.unitPrice)), 0);
                    setTotalPrice(teamTotal);
                    setDepositAmount(paymentType === 'HOLD' ? 0 : paymentType === 'FULL' ? teamTotal : Math.round(teamTotal / 2));
                  }}
                  className={`py-2.5 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 border ${
                    orderType === 'TEAM'
                      ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white border-emerald-500 shadow-md ring-2 ring-emerald-400/50'
                      : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  <Users className="w-4 h-4" />
                  <span>👥 สั่งตัดแบบเป็นทีม / ยกเซ็ท (Group / Team Order)</span>
                </button>
              </div>

              {orderType === 'TEAM' ? (
                /* TEAM ORDER VIEW */
                <div className="space-y-4">
                  {/* Team Header & Coordinator Info Card */}
                  <div className="p-4 bg-slate-950/80 border border-slate-800 rounded-2xl space-y-3">
                    <div className="flex items-center justify-between text-xs pb-2 border-b border-slate-800">
                      <span className="font-bold text-emerald-400 flex items-center gap-1.5">
                        <Users className="w-4 h-4" />
                        <span>ข้อมูลทีม / องค์กร และผู้ประสานงานหลัก:</span>
                      </span>
                      <span className="text-[10px] text-slate-400">
                        * รองรับหลายท่านใน 1 ออเดอร์ พร้อมแนบรูปถ่ายวัดตัวและสรุปยอด
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div className="md:col-span-1">
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">
                          ชื่อทีม / องค์กร / งานสั่งผลิต *
                        </label>
                        <input
                          type="text"
                          required
                          value={teamName}
                          onChange={e => setTeamName(e.target.value)}
                          placeholder="เช่น ทีมเสื้อฮาวายน้ำเงินเรือนโคราช, คณะครู..."
                          className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white focus:ring-1 focus:ring-emerald-500"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">
                          ชื่อผู้ประสานงาน / ผู้สั่งหลัก *
                        </label>
                        <input
                          type="text"
                          required
                          value={customerName}
                          onChange={e => setCustomerName(e.target.value)}
                          placeholder="เช่น คุณวิภาวี (ตัวแทนทีม)"
                          className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">
                          เบอร์โทรศัพท์ผู้ประสานงาน *
                        </label>
                        <input
                          type="tel"
                          required
                          value={customerPhone}
                          onChange={e => setCustomerPhone(e.target.value)}
                          placeholder="08X-XXX-XXXX"
                          className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white font-mono"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">
                          📅 กำหนดส่งมอบ / วันนัดรับสินค้า *
                        </label>
                        <input
                          type="date"
                          required
                          value={dueDate}
                          onChange={e => setDueDate(e.target.value)}
                          className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white font-mono"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">
                          📦 การรับมอบสินค้า
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setDeliveryMethod('PICKUP_SHOP')}
                            className={`py-1.5 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 border ${
                              deliveryMethod === 'PICKUP_SHOP'
                                ? 'bg-emerald-600 text-white border-emerald-500 shadow-md'
                                : 'bg-slate-800 text-slate-400 border-slate-700'
                            }`}
                          >
                            <span>🏪 รับที่หน้าร้าน</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeliveryMethod('SHIPPING_ADDRESS')}
                            className={`py-1.5 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 border ${
                              deliveryMethod === 'SHIPPING_ADDRESS'
                                ? 'bg-emerald-600 text-white border-emerald-500 shadow-md'
                                : 'bg-slate-800 text-slate-400 border-slate-700'
                            }`}
                          >
                            <span>🚚 จัดส่งพัสดุ</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Interactive Team Members Table */}
                  <div className="p-4 bg-slate-950/80 border border-slate-800 rounded-2xl space-y-3">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pb-2 border-b border-slate-800">
                      <div>
                        <h4 className="text-xs font-bold text-white flex items-center gap-2">
                          <span className="text-emerald-400 font-mono text-sm">#</span>
                          <span>ตารางรายชื่อสมาชิก &amp; ข้อมูลวัดตัวรายบุคคล (Team Members List)</span>
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-mono font-bold border border-emerald-500/30">
                            {teamMembers.length} คน
                          </span>
                        </h4>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          กรอกชื่อ, เบอร์โทร, แนบรูปถ่ายสัดส่วนที่ไปวัดตัวมา (พิมพ์ใหญ่ชัดเจนให้ช่างดูได้), ระบุจำนวนและราคา
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={handleAddTeamMember}
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow transition active:scale-95"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>+ เพิ่มสมาชิกในทีม</span>
                      </button>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-900 text-slate-300 font-bold border-b border-slate-800">
                          <tr>
                            <th className="p-2.5 text-center w-10">#</th>
                            <th className="p-2.5 w-44">ชื่อลูกค้า / สมาชิก *</th>
                            <th className="p-2.5 w-32">เบอร์โทร</th>
                            <th className="p-2.5 text-center w-28">แนบรูปวัดตัว</th>
                            <th className="p-2.5 min-w-[200px]">หมายเหตุ / สัดส่วนวัดตัว</th>
                            <th className="p-2.5 text-center w-20">จำนวน</th>
                            <th className="p-2.5 text-right w-24">ราคา/ตัว</th>
                            <th className="p-2.5 text-right w-28">รวมเงิน</th>
                            <th className="p-2.5 text-center w-12">ลบ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60">
                          {teamMembers.map((member, idx) => (
                            <tr key={member.id} className="hover:bg-slate-900/50 transition">
                              <td className="p-2.5 text-center font-bold text-slate-400 font-mono">
                                {idx + 1}
                              </td>
                              <td className="p-2.5">
                                <input
                                  type="text"
                                  required
                                  value={member.name}
                                  onChange={e => handleUpdateTeamMember(idx, { name: e.target.value })}
                                  placeholder="เช่น คุณสามารถ..."
                                  className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
                                />
                              </td>
                              <td className="p-2.5">
                                <input
                                  type="tel"
                                  value={member.phone || ''}
                                  onChange={e => handleUpdateTeamMember(idx, { phone: e.target.value })}
                                  placeholder="08X-XXX-XXXX"
                                  className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white font-mono"
                                />
                              </td>
                              <td className="p-2.5 text-center">
                                {member.photoUrl ? (
                                  <div className="relative inline-block group">
                                    <img
                                      src={member.photoUrl}
                                      alt="Measurement"
                                      className="w-10 h-10 rounded-lg object-cover border border-emerald-400 shadow cursor-pointer mx-auto"
                                      onClick={() => {
                                        const w = window.open('');
                                        w?.document.write(`<img src="${member.photoUrl}" style="max-width:100%;" />`);
                                      }}
                                      title="คลิกเพื่อดูรูปขยาย"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleUpdateTeamMember(idx, { photoUrl: '' })}
                                      className="absolute -top-1.5 -right-1.5 w-4 h-4 bg-rose-600 hover:bg-rose-500 text-white rounded-full text-[10px] flex items-center justify-center font-bold"
                                      title="ลบรูป"
                                    >
                                      ✕
                                    </button>
                                  </div>
                                ) : (
                                  <label className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer text-[11px] font-bold transition">
                                    <Camera className="w-3.5 h-3.5 text-amber-400" />
                                    <span>แนบรูป</span>
                                    <input
                                      type="file"
                                      accept="image/*"
                                      className="hidden"
                                      onChange={e => handleTeamMemberPhotoUpload(idx, e)}
                                    />
                                  </label>
                                )}
                              </td>
                              <td className="p-2.5">
                                <input
                                  type="text"
                                  value={member.notes || ''}
                                  onChange={e => handleUpdateTeamMember(idx, { notes: e.target.value })}
                                  placeholder="เช่น อก 42.5, ยาว 28, ไหล่ 5.5..."
                                  className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
                                />
                              </td>
                              <td className="p-2.5 text-center">
                                <input
                                  type="number"
                                  min={1}
                                  value={member.qty}
                                  onChange={e => handleUpdateTeamMember(idx, { qty: parseInt(e.target.value) || 1 })}
                                  className="w-16 px-2 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white text-center font-mono font-bold"
                                />
                              </td>
                              <td className="p-2.5 text-right">
                                <input
                                  type="number"
                                  min={0}
                                  value={member.unitPrice}
                                  onChange={e => handleUpdateTeamMember(idx, { unitPrice: parseFloat(e.target.value) || 0 })}
                                  className="w-20 px-2 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white text-right font-mono"
                                />
                              </td>
                              <td className="p-2.5 text-right font-mono font-bold text-amber-400">
                                ฿{(member.lineTotal || (member.qty * member.unitPrice)).toLocaleString()}
                              </td>
                              <td className="p-2.5 text-center">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveTeamMember(idx)}
                                  className="p-1 text-slate-500 hover:text-rose-400 rounded-lg transition"
                                  title="ลบแถวสมาชิก"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="bg-slate-900/80 font-bold border-t border-slate-700">
                          <tr>
                            <td colSpan={5} className="p-3 text-right text-slate-300">
                              สรุปรวมทั้งทีม ({teamMembers.length} ท่าน):
                            </td>
                            <td className="p-3 text-center font-mono text-emerald-400">
                              {teamMembers.reduce((s, m) => s + (m.qty || 1), 0)} ตัว
                            </td>
                            <td></td>
                            <td className="p-3 text-right font-mono text-amber-400 text-sm">
                              ฿{teamMembers.reduce((s, m) => s + (m.lineTotal || (m.qty * m.unitPrice)), 0).toLocaleString()}
                            </td>
                            <td></td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>

                    <div className="pt-2 flex justify-start">
                      <button
                        type="button"
                        onClick={handleAddTeamMember}
                        className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition"
                      >
                        <Plus className="w-3.5 h-3.5 text-emerald-400" />
                        <span>+ เพิ่มสมาชิกอีก 1 คน</span>
                      </button>
                    </div>
                  </div>

                  {/* Team Order Payment Section */}
                  <div className="p-4 bg-slate-950/80 border border-slate-800 rounded-2xl space-y-3">
                    <div className="flex items-center justify-between text-xs pb-2 border-b border-slate-800">
                      <span className="font-bold text-amber-400 flex items-center gap-1.5">
                        <CreditCard className="w-3.5 h-3.5" />
                        <span>เงื่อนไขการชำระเงินงานสั่งตัดแบบเป็นทีม:</span>
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Payment Type */}
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">
                          รูปแบบการรับชำระเงิน
                        </label>
                        <div className="grid grid-cols-3 gap-2">
                          <button
                            type="button"
                            onClick={() => handlePaymentTypeToggle('DEPOSIT')}
                            className={`py-2 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1 border ${
                              paymentType === 'DEPOSIT'
                                ? 'bg-amber-600 text-white border-amber-500 shadow-md ring-2 ring-amber-400/40'
                                : 'bg-slate-800 text-slate-400 border-slate-700'
                            }`}
                          >
                            <span>มัดจำ 50%</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePaymentTypeToggle('FULL')}
                            className={`py-2 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1 border ${
                              paymentType === 'FULL'
                                ? 'bg-emerald-600 text-white border-emerald-500 shadow-md ring-2 ring-emerald-400/40'
                                : 'bg-slate-800 text-slate-400 border-slate-700'
                            }`}
                          >
                            <span>จ่ายเต็ม 100%</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePaymentTypeToggle('HOLD')}
                            className={`py-2 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1 border ${
                              paymentType === 'HOLD'
                                ? 'bg-indigo-600 text-white border-indigo-400 shadow-md ring-2 ring-indigo-400/40'
                                : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-indigo-300'
                            }`}
                          >
                            <Clock className="w-3.5 h-3.5" />
                            <span>พักไว้/รอราคา</span>
                          </button>
                        </div>
                      </div>

                      {/* Payment Method */}
                      {paymentType !== 'HOLD' ? (
                        <div>
                          <label className="block text-[11px] font-bold text-slate-300 mb-1">
                            ช่องทางการชำระ
                          </label>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => setPaymentMethod('PROMPTPAY')}
                              className={`py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 border ${
                                paymentMethod === 'PROMPTPAY'
                                  ? 'bg-sky-600 text-white border-sky-500 shadow-md ring-2 ring-sky-400/40'
                                  : 'bg-slate-800 text-slate-400 border-slate-700'
                              }`}
                            >
                              <QrCode className="w-3.5 h-3.5" />
                              <span>PromptPay QR</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setPaymentMethod('CASH')}
                              className={`py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 border ${
                                paymentMethod === 'CASH'
                                  ? 'bg-emerald-600 text-white border-emerald-500 shadow-md ring-2 ring-emerald-400/40'
                                  : 'bg-slate-800 text-slate-400 border-slate-700'
                              }`}
                            >
                              <Banknote className="w-3.5 h-3.5" />
                              <span>เงินสด</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="p-2.5 bg-indigo-950/40 border border-indigo-500/40 rounded-xl flex items-center justify-between gap-2 text-[11px]">
                          <div className="text-indigo-200">
                            <div className="font-bold text-indigo-300">⏸️ พักบิลไว้ก่อน / ยังไม่คิดเงิน</div>
                            <div className="text-[10px] text-indigo-200/80">ยังไม่นับรวมในกะ สามารถกลับมาใส่ราคาและคิดเงินภายหลังได้</div>
                          </div>
                          {totalPrice > 0 && (
                            <button
                              type="button"
                              onClick={handleResetPricesToZeroForHold}
                              className="px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-[10px] font-bold whitespace-nowrap transition shrink-0"
                            >
                              ตั้งราคาเป็น ฿0
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {paymentType !== 'HOLD' && paymentMethod === 'PROMPTPAY' && depositAmount > 0 && (
                      <div className="p-3 bg-slate-900 border border-sky-500/40 rounded-2xl flex flex-col sm:flex-row items-center gap-3.5 shadow-inner">
                        <div className="bg-white p-2 rounded-xl flex-shrink-0 shadow">
                          {qrImageUrl ? (
                            <img
                              src={qrImageUrl}
                              alt="PromptPay QR"
                              className="w-24 h-24 object-contain rounded-lg"
                            />
                          ) : (
                            <div className="w-24 h-24 flex flex-col items-center justify-center text-slate-400 text-center p-1">
                              <QrCode className="w-6 h-6 mb-1 text-slate-300" />
                              <span className="text-[9px]">ไม่พบเลขพร้อมเพย์</span>
                            </div>
                          )}
                        </div>
                        <div className="flex-1 text-center sm:text-left space-y-1">
                          <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 text-[10.5px] font-bold border border-sky-500/40">
                            <QrCode className="w-3 h-3" />
                            <span>สแกนจ่ายค่าทีม ({paymentType === 'FULL' ? 'เต็มจำนวน 100%' : 'มัดจำ 50%'})</span>
                          </div>
                          <div className="text-xs font-bold text-white">
                            ยอดชำระขณะนี้: <span className="font-mono text-emerald-400 text-base font-black">฿{depositAmount.toLocaleString()}</span>
                          </div>
                          <p className="text-[10px] text-slate-400 leading-relaxed">
                            พร้อมเพย์: <b className="font-mono text-slate-200">{settings?.promptPayId || '-'}</b> ({settings?.storeName || 'KORAT CAT'})
                            <br />• หน้าจอลูกค้า (Customer Display) จะแสดงยอดและ QR Code ทันที
                          </p>
                        </div>
                      </div>
                    )}

                    <div className="p-3 bg-slate-900/90 rounded-xl border border-slate-800 flex flex-col sm:flex-row justify-between items-center gap-2">
                      <div className="text-xs">
                        <span className="text-slate-400">ยอดรวมทั้งสิ้น: </span>
                        <span className="font-mono font-bold text-white">
                          {totalPrice > 0 ? `฿${totalPrice.toLocaleString()} บาท` : 'รอสรุปราคา'}
                        </span>
                        <span className="text-slate-500 mx-2">|</span>
                        {paymentType === 'HOLD' ? (
                          <span className="text-indigo-300 font-bold">⏸️ พักไว้ก่อน (ยังไม่คิดเงินเข้ากะ)</span>
                        ) : (
                          <>
                            <span className="text-emerald-400 font-bold">รับชำระมัดจำ/วันนี้: ฿{depositAmount.toLocaleString()} บาท</span>
                            <span className="text-slate-500 mx-2">|</span>
                            <span className="text-rose-400 font-bold">ยอดค้างชำระวันรับของ: ฿{Math.max(0, totalPrice - depositAmount).toLocaleString()} บาท</span>
                          </>
                        )}
                      </div>

                      <button
                        type="submit"
                        className={`w-full sm:w-auto px-6 py-2.5 text-white rounded-xl text-xs font-black flex items-center justify-center gap-2 shadow-lg transition active:scale-95 ${
                          paymentType === 'HOLD'
                            ? 'bg-gradient-to-r from-indigo-600 to-violet-700 hover:from-indigo-700 hover:to-violet-800'
                            : 'bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800'
                        }`}
                      >
                        {paymentType === 'HOLD' ? <Clock className="w-4 h-4" /> : <Check className="w-4 h-4" />}
                        <span>
                          {paymentType === 'HOLD'
                            ? '⏸️ บันทึกพักงานสั่งตัดเป็นทีม (ยังไม่คิดเงิน)'
                            : `บันทึกใบสั่งผลิตแบบเป็นทีม (รับ ฿${depositAmount.toLocaleString()})`}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                /* 2-COLUMN LAYOUT: FORM INPUTS (LEFT) vs LIVE MANNEQUIN INFOGRAPHIC (RIGHT) */
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                
                {/* LEFT COLUMN: 7 Cols */}
                <div className="lg:col-span-7 space-y-4">
                  
                  {/* Member Search / Walk-in Link */}
                  <div className="p-3.5 bg-slate-950/70 border border-slate-800 rounded-2xl space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-amber-300 flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5" />
                        <span>เลือกลูกค้าสมาชิก หรือ กรอกข้อมูลใหม่:</span>
                      </span>
                      {selectedCustomerId && (
                        <span className="text-[10px] text-emerald-400 bg-emerald-950/60 border border-emerald-500/40 px-2 py-0.5 rounded-full font-bold">
                          ✓ ผูกกับสมาชิกแล้ว
                        </span>
                      )}
                    </div>

                    <div className="relative">
                      <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                      <input
                        type="text"
                        placeholder="พิมพ์ค้นหาสมาชิกด้วยเบอร์โทร หรือ ชื่อ..."
                        value={memberSearchQuery}
                        onChange={e => setMemberSearchQuery(e.target.value)}
                        className="w-full pl-8 pr-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white"
                      />
                      {memberSearchQuery && (
                        <div className="absolute left-0 right-0 top-9 z-20 bg-slate-800 border border-slate-700 rounded-xl shadow-xl max-h-36 overflow-y-auto divide-y divide-slate-700 text-xs">
                          {existingCustomers
                            .filter(c => c.name.toLowerCase().includes(memberSearchQuery.toLowerCase()) || c.phone.includes(memberSearchQuery))
                            .map(c => (
                              <div
                                key={c.id}
                                onClick={() => handleSelectMember(c)}
                                className="p-2 hover:bg-slate-700 cursor-pointer flex justify-between items-center"
                              >
                                <span><b>{c.name}</b> ({c.phone})</span>
                                <span className="text-[10px] text-amber-400">{c.tier}</span>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 pt-1">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-0.5">ชื่อ-นามสกุล ลูกค้า *</label>
                        <input
                          type="text"
                          required
                          value={customerName}
                          onChange={e => setCustomerName(e.target.value)}
                          placeholder="เช่น คุณวิภาวี นครราช"
                          className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-0.5">เบอร์โทรศัพท์ *</label>
                        <input
                          type="tel"
                          required
                          value={customerPhone}
                          onChange={e => setCustomerPhone(e.target.value)}
                          placeholder="08X-XXX-XXXX"
                          className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white font-mono"
                        />
                      </div>
                    </div>

                    {/* Gender Selection */}
                    <div className="pt-1">
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">
                        เพศลูกค้า (เลือกเพื่อสลับหุ่นวัดตัวสตรี/บุรุษ):
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {(['FEMALE', 'MALE', 'LGBTQ'] as GenderType[]).map(g => (
                          <button
                            key={g}
                            type="button"
                            onClick={() => setCustomerGender(g)}
                            className={`py-1.5 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 border ${
                              customerGender === g
                                ? 'bg-amber-600 text-white border-amber-500 shadow-md scale-102'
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

                  {/* Multi-Item Management Tabs */}
                  <div className="p-3.5 bg-slate-950/80 border border-slate-800 rounded-2xl space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-amber-300 text-xs flex items-center gap-1.5">
                          <Scissors className="w-4 h-4 text-amber-400" />
                          <span>รายการสินค้าสั่งตัด ({orderItems.length} รายการ):</span>
                        </span>
                        <span className="text-[10px] bg-amber-500/10 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded-full font-bold">
                          1 ลูกค้าสั่งได้หลายชิ้นในใบเดียว
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleAddItem}
                        className="px-3 py-1 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition shadow"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>+ เพิ่มรายการสั่งตัด</span>
                      </button>
                    </div>

                    {/* Tab Strip */}
                    <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
                      {orderItems.map((item, idx) => {
                        const isActive = idx === activeItemIndex;
                        return (
                          <div
                            key={item.id || idx}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-bold cursor-pointer transition flex-shrink-0 ${
                              isActive
                                ? 'bg-amber-500 text-slate-950 border-amber-400 shadow'
                                : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-750'
                            }`}
                            onClick={() => setActiveItemIndex(idx)}
                          >
                            <span>#{idx + 1} {item.itemDescription ? (item.itemDescription.length > 12 ? item.itemDescription.slice(0, 12) + '...' : item.itemDescription) : `รายการ ${idx + 1}`}</span>
                            {item.sizeMode === 'STANDARD' ? (
                              <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-mono ${isActive ? 'bg-black/20 text-slate-950 font-black' : 'bg-slate-700 text-amber-300'}`}>
                                {item.standardSize || 'M'}
                              </span>
                            ) : (
                              <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-mono ${isActive ? 'bg-black/20 text-slate-950 font-black' : 'bg-slate-700 text-sky-300'}`}>
                                วัดตัว
                              </span>
                            )}
                            {orderItems.length > 1 && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRemoveItem(idx);
                                }}
                                className={`p-0.5 rounded hover:bg-rose-600 hover:text-white transition ml-1 ${isActive ? 'text-slate-800' : 'text-slate-400'}`}
                                title="ลบรายการนี้"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Active Item Details */}
                  <div className="p-3.5 bg-slate-950/70 border border-slate-800 rounded-2xl space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                        <span>กำลังแก้ไข: รายการที่ #{activeItemIndex + 1}</span>
                      </div>
                      {orderItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(activeItemIndex)}
                          className="text-[11px] text-rose-400 hover:text-rose-300 flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>ลบรายการนี้</span>
                        </button>
                      )}
                    </div>

                    <div className="space-y-2">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-0.5">ชื่อ / รายละเอียดสินค้าสั่งตัด *</label>
                        <input
                          type="text"
                          required
                          value={currentItem.itemDescription || ''}
                          onChange={e => handleUpdateActiveItem({ itemDescription: e.target.value })}
                          placeholder="เช่น เสื้อสูทผ้าไหมโคราชแขนยาวกระดุมทอง, กางเกงสแล็คเข้าชุด"
                          className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white"
                        />
                      </div>

                      {/* Category Pills */}
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">
                          ประเภทสินค้า:
                        </label>
                        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                          {CATEGORY_OPTIONS.map(cat => (
                            <button
                              key={cat.id}
                              type="button"
                              onClick={() => handleUpdateActiveItem({ categoryType: cat.id })}
                              className={`py-2 px-1 rounded-xl text-xs font-bold transition flex flex-col items-center justify-center gap-1 border ${
                                (currentItem.categoryType || 'SHIRT') === cat.id
                                  ? 'bg-amber-500 text-slate-950 border-amber-400 font-black shadow-md'
                                  : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-750'
                              }`}
                            >
                              <span className="text-base">{cat.icon}</span>
                              <span className="text-[10px] leading-tight text-center">{cat.label.split(' ')[0]}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Sizing Section: Standard Size vs Custom Measurements */}
                  <div className="p-3.5 bg-slate-950/70 border border-slate-800 rounded-2xl space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                        <Ruler className="w-3.5 h-3.5 text-amber-400" />
                        <span>รูปแบบขนาด / ไซส์:</span>
                      </label>
                      <div className="flex bg-slate-800 p-0.5 rounded-xl border border-slate-700 text-xs">
                        <button
                          type="button"
                          onClick={() => handleUpdateActiveItem({ sizeMode: 'STANDARD' })}
                          className={`px-3 py-1 rounded-lg font-bold transition ${
                            (currentItem.sizeMode || 'STANDARD') === 'STANDARD'
                              ? 'bg-amber-600 text-white shadow'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          👕 ไซส์มาตรฐาน (S-4XL)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateActiveItem({ sizeMode: 'CUSTOM' })}
                          className={`px-3 py-1 rounded-lg font-bold transition ${
                            currentItem.sizeMode === 'CUSTOM'
                              ? 'bg-amber-600 text-white shadow'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          📏 วัดตัวตามสัดส่วน (Custom)
                        </button>
                      </div>
                    </div>

                    {/* If STANDARD SIZE */}
                    {(currentItem.sizeMode || 'STANDARD') === 'STANDARD' ? (
                      <div className="space-y-2 pt-1">
                        <div className="text-[11px] text-slate-400">เลือกรหัสไซส์สำเร็จรูป (สะดวก รวดเร็ว ไม่ต้องกรอกสัดส่วนทุกช่อง):</div>
                        <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                          {STANDARD_SIZES.map(sz => (
                            <button
                              key={sz}
                              type="button"
                              onClick={() => handleUpdateActiveItem({ standardSize: sz })}
                              className={`py-2 px-1 rounded-xl text-xs font-black transition border text-center ${
                                (currentItem.standardSize || 'M') === sz
                                  ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-md scale-105'
                                  : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                              }`}
                            >
                              {sz}
                            </button>
                          ))}
                        </div>
                        <p className="text-[10px] text-slate-400 italic">
                          * ไซส์มาตรฐานที่เลือก: <b className="text-amber-300">{currentItem.standardSize || 'M'}</b> (ระบุข้อแนะนำเพิ่มเติมในช่องเทคนิคพิเศษได้)
                        </p>
                      </div>
                    ) : (
                      /* If CUSTOM MEASUREMENTS - แยกสัดส่วนเสื้อ กับ กางเกง ออกจากกันชัดเจน */
                      <div className="space-y-3 pt-1">
                        <div className="text-[10px] text-slate-400">กรอกสัดส่วนการวัดตัว (หน่วย: นิ้ว หรือ ซม.) - ตัวเลขจะขึ้นบนหุ่นขวามือทันที:</div>

                        {/* แจ้งเตือนชุดเซ็ท เสื้อ+กางเกง */}
                        {(currentItem.categoryType === 'SET' || (currentItem.itemDescription && currentItem.itemDescription.includes('เซ็ท'))) && (
                          <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-200 flex items-center gap-2">
                            <span className="text-base">✨</span>
                            <div>
                              <span className="font-bold">รายการนี้คือชุดเซ็ท (เสื้อ + กางเกง):</span> กรุณากรอกสัดส่วนแยกกันตามหมวดเสื้อ และหมวดกางเกงด้านล่าง
                            </div>
                          </div>
                        )}

                        {/* CARD 1: สัดส่วนเสื้อ / ท่อนบน (Shirt / Top) */}
                        {((currentItem.categoryType === 'SET' || (currentItem.categoryType || 'SHIRT') === 'SHIRT' || currentItem.categoryType === 'JACKET' || currentItem.categoryType === 'DRESS' || currentItem.categoryType === 'OTHER') ||
                          Boolean(currentItem.measurements?.chest || currentItem.measurements?.shirtLength || currentItem.measurements?.shoulder || currentItem.measurements?.armLength || currentItem.measurements?.armHole || currentItem.measurements?.waist || currentItem.measurements?.neck || currentItem.measurements?.wrist || currentItem.measurements?.hips) ||
                          showShirtSection) && (
                          <div className="p-3 bg-amber-950/20 border border-amber-500/40 rounded-xl space-y-2">
                            <div className="flex items-center justify-between pb-1.5 border-b border-amber-500/30">
                              <span className="font-bold text-amber-300 text-xs flex items-center gap-1.5">
                                👔 สัดส่วนเสื้อ / ท่อนบน (Shirt / Top)
                              </span>
                              <span className="text-[10px] text-amber-400/80">วัดตัวท่อนบน</span>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                              <div>
                                <label className="block text-[10px] text-amber-200 font-bold mb-0.5">รอบอก (Chest)</label>
                                <input
                                  type="text"
                                  placeholder='เช่น 30" หรือ 36"'
                                  value={currentItem.measurements?.chest || ''}
                                  onChange={e => updateActiveMeasurement('chest', e.target.value)}
                                  className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono font-bold text-xs"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-amber-300 font-extrabold mb-0.5">รอบเอวเสื้อ (Shirt Waist)</label>
                                <input
                                  type="text"
                                  placeholder='เช่น 28"'
                                  value={currentItem.measurements?.waist || ''}
                                  onChange={e => updateActiveMeasurement('waist', e.target.value)}
                                  className="w-full px-2.5 py-1.5 bg-slate-800 border border-amber-500/50 rounded-lg text-amber-200 font-mono font-bold text-xs"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-slate-300 font-bold mb-0.5">ไหล่กว้าง (Shoulder)</label>
                                <input
                                  type="text"
                                  placeholder='เช่น 16"'
                                  value={currentItem.measurements?.shoulder || ''}
                                  onChange={e => updateActiveMeasurement('shoulder', e.target.value)}
                                  className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono font-bold text-xs"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-amber-200 font-bold mb-0.5">ความยาวเสื้อ (Length)</label>
                                <input
                                  type="text"
                                  placeholder='เช่น 16" หรือ 27"'
                                  value={currentItem.measurements?.shirtLength || ''}
                                  onChange={e => updateActiveMeasurement('shirtLength', e.target.value)}
                                  className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono font-bold text-xs"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-slate-300 font-bold mb-0.5">ความยาวแขน (Arm Length)</label>
                                <input
                                  type="text"
                                  placeholder='เช่น 22"'
                                  value={currentItem.measurements?.armLength || ''}
                                  onChange={e => updateActiveMeasurement('armLength', e.target.value)}
                                  className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono font-bold text-xs"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-slate-300 font-bold mb-0.5">รอบวงแขน/ต้นแขน</label>
                                <input
                                  type="text"
                                  placeholder='เช่น 14"'
                                  value={currentItem.measurements?.armHole || ''}
                                  onChange={e => updateActiveMeasurement('armHole', e.target.value)}
                                  className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono font-bold text-xs"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-slate-300 font-bold mb-0.5">รอบคอ (Neck)</label>
                                <input
                                  type="text"
                                  placeholder='เช่น 15"'
                                  value={currentItem.measurements?.neck || ''}
                                  onChange={e => updateActiveMeasurement('neck', e.target.value)}
                                  className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono font-bold text-xs"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-slate-300 font-bold mb-0.5">รอบข้อมือ/ปลายแขน</label>
                                <input
                                  type="text"
                                  placeholder='เช่น 8"'
                                  value={currentItem.measurements?.wrist || ''}
                                  onChange={e => updateActiveMeasurement('wrist', e.target.value)}
                                  className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono font-bold text-xs"
                                />
                              </div>
                            </div>
                          </div>
                        )}

                        {/* CARD 2: สัดส่วนกางเกง / ท่อนล่าง (Pants / Bottom) */}
                        {((currentItem.categoryType === 'SET' || (currentItem.categoryType || 'SHIRT') === 'PANTS' || currentItem.categoryType === 'DRESS' || currentItem.categoryType === 'OTHER') ||
                          Boolean(currentItem.measurements?.waistPants || currentItem.measurements?.pantsLength || currentItem.measurements?.hipsPants || currentItem.measurements?.thigh || currentItem.measurements?.crotch || currentItem.measurements?.legOpening) ||
                          showPantsSection) && (
                          <div className="p-3 bg-emerald-950/20 border border-emerald-500/40 rounded-xl space-y-2">
                            <div className="flex items-center justify-between pb-1.5 border-b border-emerald-500/30">
                              <span className="font-bold text-emerald-300 text-xs flex items-center gap-1.5">
                                👖 สัดส่วนกางเกง / ท่อนล่าง (Pants / Bottom)
                              </span>
                              <span className="text-[10px] text-emerald-400/80">วัดตัวท่อนล่าง</span>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                              <div>
                                <label className="block text-[10px] text-emerald-300 font-extrabold mb-0.5">รอบเอวกางเกง (Pants Waist)</label>
                                <input
                                  type="text"
                                  placeholder='เช่น 19" หรือ 32"'
                                  value={currentItem.measurements?.waistPants || ''}
                                  onChange={e => updateActiveMeasurement('waistPants', e.target.value)}
                                  className="w-full px-2.5 py-1.5 bg-slate-800 border border-emerald-500/50 rounded-lg text-emerald-200 font-mono font-bold text-xs"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-emerald-200 font-bold mb-0.5">ความยาวกางเกง (Length)</label>
                                <input
                                  type="text"
                                  placeholder='เช่น 10" หรือ 38"'
                                  value={currentItem.measurements?.pantsLength || ''}
                                  onChange={e => updateActiveMeasurement('pantsLength', e.target.value)}
                                  className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono font-bold text-xs"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-slate-300 font-bold mb-0.5">รอบสะโพกกางเกง (Hips)</label>
                                <input
                                  type="text"
                                  placeholder='เช่น 38"'
                                  value={currentItem.measurements?.hipsPants || ''}
                                  onChange={e => updateActiveMeasurement('hipsPants', e.target.value)}
                                  className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono font-bold text-xs"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-slate-300 font-bold mb-0.5">รอบต้นขา (Thigh)</label>
                                <input
                                  type="text"
                                  placeholder='เช่น 22"'
                                  value={currentItem.measurements?.thigh || ''}
                                  onChange={e => updateActiveMeasurement('thigh', e.target.value)}
                                  className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono font-bold text-xs"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-slate-300 font-bold mb-0.5">เป้ากางเกง (Crotch)</label>
                                <input
                                  type="text"
                                  placeholder='เช่น 12"'
                                  value={currentItem.measurements?.crotch || ''}
                                  onChange={e => updateActiveMeasurement('crotch', e.target.value)}
                                  className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono font-bold text-xs"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-slate-300 font-bold mb-0.5">ปลายขา (Leg Opening)</label>
                                <input
                                  type="text"
                                  placeholder='เช่น 14"'
                                  value={currentItem.measurements?.legOpening || ''}
                                  onChange={e => updateActiveMeasurement('legOpening', e.target.value)}
                                  className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono font-bold text-xs"
                                />
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Toggle Buttons to add missing section if not already shown */}
                        <div className="flex gap-2">
                          {!showShirtSection && currentItem.categoryType === 'PANTS' && !Boolean(currentItem.measurements?.chest || currentItem.measurements?.shirtLength) && (
                            <button
                              type="button"
                              onClick={() => setShowShirtSection(true)}
                              className="px-3 py-1.5 bg-amber-950/30 hover:bg-amber-900/40 text-amber-300 border border-dashed border-amber-500/40 rounded-xl text-xs font-bold transition flex items-center gap-1.5"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>+ เพิ่มสัดส่วนเสื้อ / ท่อนบน (Shirt)</span>
                            </button>
                          )}
                          {!showPantsSection && (currentItem.categoryType === 'SHIRT' || currentItem.categoryType === 'JACKET') && !Boolean(currentItem.measurements?.waistPants || currentItem.measurements?.pantsLength) && (
                            <button
                              type="button"
                              onClick={() => setShowPantsSection(true)}
                              className="px-3 py-1.5 bg-emerald-950/30 hover:bg-emerald-900/40 text-emerald-300 border border-dashed border-emerald-500/40 rounded-xl text-xs font-bold transition flex items-center gap-1.5"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>+ เพิ่มสัดส่วนกางเกง / ท่อนล่าง (Pants)</span>
                            </button>
                          )}
                        </div>

                        {(currentItem.categoryType === 'BAG' || currentItem.categoryType === 'HAT') && (
                          <div>
                            <label className="block text-[10px] text-slate-400 font-bold mb-0.5">มิติสัดส่วนพิเศษ (กว้าง x ยาว x สูง หรือ รอบศีรษะ)</label>
                            <input
                              type="text"
                              placeholder="เช่น รอบศีรษะ 58 ซม. หรือ กว้าง 40 x สูง 35 ซม."
                              value={currentItem.measurements?.customDimension || ''}
                              onChange={e => updateActiveMeasurement('customDimension', e.target.value)}
                              className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white text-xs"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Fabric, Mockup Attachment & Item Price */}
                  <div className="p-3.5 bg-slate-950/70 border border-slate-800 rounded-2xl space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">ชนิดผ้า / วัสดุที่ใช้:</label>
                        <input
                          type="text"
                          value={currentItem.fabricType || ''}
                          onChange={e => handleUpdateActiveItem({ fabricType: e.target.value })}
                          placeholder="เช่น ผ้าไหมมัดหมี่, คอตตอน Comb 20"
                          className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">เทคนิคพิเศษ / ตำแหน่งปัก:</label>
                        <input
                          type="text"
                          value={currentItem.specialInstructions || ''}
                          onChange={e => handleUpdateActiveItem({ specialInstructions: e.target.value })}
                          placeholder="เช่น ปักด้ายทองที่อกซ้าย, สกรีน DTF ด้านหลัง"
                          className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white"
                        />
                      </div>
                    </div>

                    {/* Photo Upload with Tablet Camera */}
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">
                        แนบรูปตัวอย่างลายผ้า หรือ แบบอ้างอิง (ถ่ายรูปด้วยแท็บเล็ต หรือเลือกรูป):
                      </label>
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <label className="cursor-pointer px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl text-xs text-amber-300 font-bold flex items-center gap-1.5 transition">
                          <Upload className="w-3.5 h-3.5 text-amber-400" />
                          <span>เลือกรูปภาพ</span>
                          <input type="file" accept="image/*" onChange={handleActivePhotoUpload} className="hidden" />
                        </label>

                        <label className="cursor-pointer px-3 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 rounded-xl text-xs text-amber-300 font-bold flex items-center gap-1.5 transition">
                          <Camera className="w-3.5 h-3.5 text-amber-400" />
                          <span>📸 ถ่ายรูปด้วยกล้องแท็บเล็ต</span>
                          <input type="file" accept="image/*" capture="environment" onChange={handleActivePhotoUpload} className="hidden" />
                        </label>

                        {currentItem.referenceImageUrl ? (
                          <div className="relative group">
                            <img
                              src={currentItem.referenceImageUrl}
                              alt="Ref"
                              className="w-12 h-12 rounded-lg object-cover border border-amber-400/60 shadow"
                            />
                            <button
                              type="button"
                              onClick={() => handleUpdateActiveItem({ referenceImageUrl: '' })}
                              className="absolute -top-1.5 -right-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-full p-0.5"
                              title="ลบรูปภาพ"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-500 italic">ยังไม่มีรูปแนบ</span>
                        )}
                      </div>
                    </div>

                    {/* Item Quantity and Unit Price */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-800 text-xs">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">จำนวน (ชิ้น/ชุด):</label>
                        <input
                          type="number"
                          min={1}
                          value={currentItem.qty || 1}
                          onChange={e => handleUpdateActiveItem({ qty: parseInt(e.target.value, 10) || 1 })}
                          className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white font-mono font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">ราคาต่อหน่วย (บาท):</label>
                        <input
                          type="number"
                          min={0}
                          value={currentItem.unitPrice === 0 ? '' : currentItem.unitPrice}
                          onFocus={e => e.target.select()}
                          onChange={e => handleUpdateActiveItem({ unitPrice: parseInt(e.target.value, 10) || 0 })}
                          placeholder="0"
                          className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-amber-400 font-mono font-bold"
                        />
                      </div>
                      <div className="col-span-2 sm:col-span-1">
                        <label className="block text-[11px] font-bold text-slate-400 mb-1">ยอดรวมรายการนี้:</label>
                        <div className="px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-xl text-xs text-emerald-400 font-mono font-bold">
                          ฿{((currentItem.qty || 1) * (currentItem.unitPrice || 0)).toLocaleString()}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Delivery & Due Date */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-[11px] font-bold text-slate-300">วันกำหนดนัดรับสินค้า *</label>
                        {dueDate && (
                          <span className="text-[10px] text-amber-300 font-bold font-mono">
                            {new Date(dueDate).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })}
                          </span>
                        )}
                      </div>
                      <input
                        type="date"
                        required
                        value={dueDate}
                        onChange={e => setDueDate(e.target.value)}
                        className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white font-mono"
                      />
                      {/* Thai Quick Date Presets */}
                      <div className="flex gap-1.5 mt-2 flex-wrap">
                        {[
                          { label: '+3 วัน', days: 3 },
                          { label: '+7 วัน (1 สัปดาห์)', days: 7 },
                          { label: '+14 วัน (2 สัปดาห์)', days: 14 },
                          { label: '+30 วัน (1 เดือน)', days: 30 }
                        ].map(btn => (
                          <button
                            key={btn.days}
                            type="button"
                            onClick={() => {
                              const d = new Date();
                              d.setDate(d.getDate() + btn.days);
                              setDueDate(d.toISOString().slice(0, 10));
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
                        value={deliveryMethod}
                        onChange={e => setDeliveryMethod(e.target.value as any)}
                        className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white font-medium"
                      >
                        <option value="PICKUP_SHOP">🏪 มารับเองที่หน้าร้าน (เรือนโคราชเฉลิมวัฒนา)</option>
                        <option value="SHIPPING_ADDRESS">🚚 จัดส่งพัสดุตามที่อยู่ลูกค้า</option>
                      </select>
                    </div>

                    {deliveryMethod === 'SHIPPING_ADDRESS' && (
                      <div className="sm:col-span-2 p-3.5 bg-slate-900/90 border border-slate-700/80 rounded-2xl space-y-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-amber-300 flex items-center gap-1.5">
                            <Truck className="w-3.5 h-3.5 text-amber-400" />
                            <span>กรอกรหัสไปรษณีย์เพื่อดึง จังหวัด/อำเภอ/ตำบล อัตโนมัติ:</span>
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
                          {/* รหัสไปรษณีย์ */}
                          <div>
                            <label className="block text-[10.5px] font-bold text-amber-300 mb-0.5">📮 รหัสไปรษณีย์ (5 หลัก):</label>
                            <input
                              type="text"
                              maxLength={5}
                              value={shippingPostalCode}
                              onChange={e => handlePostalCodeChange(e.target.value)}
                              placeholder="เช่น 30000"
                              className="w-full px-2.5 py-1.5 bg-slate-800 border border-amber-500/50 rounded-xl text-xs text-white font-mono font-bold focus:ring-1 focus:ring-amber-400"
                            />
                          </div>

                          {/* จังหวัด */}
                          <div>
                            <label className="block text-[10.5px] font-bold text-slate-300 mb-0.5">จังหวัด:</label>
                            <input
                              type="text"
                              value={shippingProvince}
                              onChange={e => {
                                setShippingProvince(e.target.value);
                                updateComposedAddress(shippingHouseDetails, shippingSubdistrict, shippingDistrict, e.target.value, shippingPostalCode);
                              }}
                              placeholder="เช่น นครราชสีมา"
                              className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white"
                            />
                          </div>

                          {/* อำเภอ */}
                          <div>
                            <label className="block text-[10.5px] font-bold text-slate-300 mb-0.5">อำเภอ/เขต:</label>
                            <input
                              type="text"
                              value={shippingDistrict}
                              onChange={e => {
                                setShippingDistrict(e.target.value);
                                updateComposedAddress(shippingHouseDetails, shippingSubdistrict, e.target.value, shippingProvince, shippingPostalCode);
                              }}
                              placeholder="เช่น เมืองนครราชสีมา"
                              className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white"
                            />
                          </div>

                          {/* ตำบล */}
                          <div>
                            <label className="block text-[10.5px] font-bold text-slate-300 mb-0.5">ตำบล/แขวง:</label>
                            {subdistrictOptions.length > 1 ? (
                              <select
                                value={shippingSubdistrict}
                                onChange={e => handleSubdistrictSelect(e.target.value)}
                                className="w-full px-2 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white font-medium"
                              >
                                {subdistrictOptions.map(s => (
                                  <option key={s} value={s}>{s}</option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type="text"
                                value={shippingSubdistrict}
                                onChange={e => {
                                  setShippingSubdistrict(e.target.value);
                                  updateComposedAddress(shippingHouseDetails, e.target.value, shippingDistrict, shippingProvince, shippingPostalCode);
                                }}
                                placeholder="เช่น ในเมือง"
                                className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white"
                              />
                            )}
                          </div>
                        </div>

                        {/* บ้านเลขที่ / ซอย / ถนน */}
                        <div>
                          <label className="block text-[10.5px] font-bold text-slate-300 mb-0.5">
                            🏠 บ้านเลขที่, ซอย, ถนน, หมู่บ้าน, จุดสังเกต (พนักงานกรอกเฉพาะส่วนนี้):
                          </label>
                          <input
                            type="text"
                            value={shippingHouseDetails}
                            onChange={e => handleHouseDetailsChange(e.target.value)}
                            placeholder="เช่น 123/45 ซ.มิตรภาพ 4 ถ.มิตรภาพ หมู่บ้านสุขสบาย"
                            className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white"
                          />
                        </div>

                        {/* ข้อความที่อยู่เต็ม */}
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-400 mb-0.5">
                            ที่อยู่จัดส่งเต็ม (จะแสดงในใบสั่งตัด A4 และสลากพัสดุ):
                          </label>
                          <textarea
                            rows={2}
                            value={shippingAddress}
                            onChange={e => setShippingAddress(e.target.value)}
                            placeholder="บ้านเลขที่ ตำบล อำเภอ จังหวัด รหัสไปรษณีย์..."
                            className="w-full px-3 py-1.5 bg-slate-800/80 border border-slate-700 rounded-xl text-xs text-amber-200 font-mono"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Pricing & Payment Mode */}
                  <div className="p-3.5 bg-slate-950/80 border border-slate-800 rounded-2xl space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <span className="text-xs font-bold text-amber-300">รูปแบบการชำระเงิน:</span>
                      <div className="flex flex-wrap bg-slate-800 p-0.5 rounded-xl border border-slate-700 text-xs gap-0.5">
                        <button
                          type="button"
                          onClick={() => handlePaymentTypeToggle('FULL')}
                          className={`px-2.5 py-1 rounded-lg font-bold transition ${
                            paymentType === 'FULL'
                              ? 'bg-emerald-600 text-white shadow'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          ✓ ชำระเต็มจำนวน 100%
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePaymentTypeToggle('DEPOSIT')}
                          className={`px-2.5 py-1 rounded-lg font-bold transition ${
                            paymentType === 'DEPOSIT'
                              ? 'bg-amber-600 text-white shadow'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          ชำระมัดจำ (Deposit)
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePaymentTypeToggle('HOLD')}
                          className={`px-2.5 py-1 rounded-lg font-bold transition flex items-center gap-1 ${
                            paymentType === 'HOLD'
                              ? 'bg-indigo-600 text-white shadow'
                              : 'text-slate-400 hover:text-indigo-300'
                          }`}
                        >
                          <Clock className="w-3 h-3" />
                          <span>พักไว้/รอราคา (Hold)</span>
                        </button>
                      </div>
                    </div>

                    {paymentType === 'HOLD' && (
                      <div className="p-3 bg-indigo-950/40 border border-indigo-500/40 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs">
                        <div className="text-indigo-200">
                          <div className="font-bold text-indigo-300 flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5" />
                            <span>โหมดพักบิลไว้ก่อน / ยังไม่คิดเงิน (Hold)</span>
                          </div>
                          <p className="text-[11px] text-indigo-200/80 mt-0.5">
                            บันทึกสัดส่วนวัดตัวและรายละเอียดไว้ก่อนได้ แม้ยังไม่ทราบราคา (ใส่ 0 บาทได้) โดยยังไม่นับรวมในกะพนักงาน
                          </p>
                        </div>
                        {totalPrice > 0 && (
                          <button
                            type="button"
                            onClick={handleResetPricesToZeroForHold}
                            className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-[11px] font-bold whitespace-nowrap transition shrink-0"
                          >
                            ตั้งราคาเป็น ฿0 (รอแจ้งราคา)
                          </button>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">
                          ยอดราคาผลิตรวม ({orderItems.length} รายการ){paymentType === 'HOLD' ? ' (ใส่ 0 ได้)' : ' *'}
                        </label>
                        <input
                          type="number"
                          min={paymentType === 'HOLD' ? 0 : 1}
                          required={paymentType !== 'HOLD'}
                          value={totalPrice === 0 ? '' : totalPrice}
                          onFocus={e => e.target.select()}
                          onChange={e => handlePriceChange(parseInt(e.target.value, 10) || 0)}
                          placeholder={paymentType === 'HOLD' ? '0 (รอสรุปราคา)' : '0'}
                          className="w-full px-3.5 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm font-bold font-mono text-amber-400"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">
                          {paymentType === 'HOLD'
                            ? 'ยอดรับชำระวันนี้ (พักบิลไว้ก่อน)'
                            : paymentType === 'FULL'
                            ? 'ยอดชำระเต็มจำนวน (100%) *'
                            : `เงินมัดจำ (แนะนำ 50% = ฿${Math.round(totalPrice / 2).toLocaleString()}) *`}
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={totalPrice}
                          disabled={paymentType === 'HOLD'}
                          required={paymentType !== 'HOLD'}
                          value={paymentType === 'HOLD' ? 0 : (depositAmount === 0 ? '' : depositAmount)}
                          onFocus={e => e.target.select()}
                          onChange={e => setDepositAmount(parseInt(e.target.value, 10) || 0)}
                          placeholder="0"
                          className="w-full px-3.5 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm font-bold font-mono text-emerald-400 disabled:opacity-50"
                        />
                      </div>
                    </div>

                    {paymentType !== 'HOLD' && (
                      <>
                        <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-800">
                          <span className="text-slate-400">
                            ช่องทางชำระเงิน{paymentType === 'FULL' ? '' : 'มัดจำ'}:
                          </span>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => setPaymentMethod('PROMPTPAY')}
                              className={`px-3 py-1 rounded-lg text-xs font-bold transition border ${
                                paymentMethod === 'PROMPTPAY' ? 'bg-sky-600 text-white border-sky-500' : 'bg-slate-800 text-slate-400 border-slate-700'
                              }`}
                            >
                              PromptPay QR
                            </button>
                            <button
                              type="button"
                              onClick={() => setPaymentMethod('CASH')}
                              className={`px-3 py-1 rounded-lg text-xs font-bold transition border ${
                                paymentMethod === 'CASH' ? 'bg-emerald-600 text-white border-emerald-500' : 'bg-slate-800 text-slate-400 border-slate-700'
                              }`}
                            >
                              เงินสด
                            </button>
                          </div>
                        </div>

                        {/* Live PromptPay QR for Deposit/Full payment scanning directly at counter */}
                        {paymentMethod === 'PROMPTPAY' && depositAmount > 0 && (
                          <div className="p-3 bg-slate-900 border border-sky-500/40 rounded-2xl flex flex-col sm:flex-row items-center gap-3.5 shadow-inner">
                            <div className="bg-white p-2 rounded-xl flex-shrink-0 shadow">
                              {qrImageUrl ? (
                                <img
                                  src={qrImageUrl}
                                  alt="PromptPay QR"
                                  className="w-24 h-24 object-contain rounded-lg"
                                />
                              ) : (
                                <div className="w-24 h-24 flex flex-col items-center justify-center text-slate-400 text-center p-1">
                                  <QrCode className="w-6 h-6 mb-1 text-slate-300" />
                                  <span className="text-[9px]">ไม่พบเลขพร้อมเพย์</span>
                                </div>
                              )}
                            </div>
                            <div className="flex-1 text-center sm:text-left space-y-1">
                              <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 text-[10.5px] font-bold border border-sky-500/40">
                                <QrCode className="w-3 h-3" />
                                <span>สแกนจ่าย{paymentType === 'FULL' ? 'เต็มจำนวน 100%' : 'มัดจำ 50%'} ทันที (PromptPay)</span>
                              </div>
                              <div className="text-xs font-bold text-white">
                                ยอดชำระ: <span className="font-mono text-emerald-400 text-sm font-black">฿{depositAmount.toLocaleString()}</span>
                              </div>
                              <p className="text-[10px] text-slate-400 leading-relaxed">
                                {settings?.promptPayId ? (
                                  <>พร้อมเพย์: <b className="font-mono text-slate-200">{settings.promptPayId}</b><br />• สแกนจ่ายที่เคาน์เตอร์นี้ หรือสแกนผ่าน <b>"หน้าจอที่ 2 ของลูกค้า"</b> ได้พร้อมกัน</>
                                ) : (
                                  <span className="text-amber-400">* ยังไม่ได้ตั้งค่าเบอร์พร้อมเพย์ในระบบ (ไปที่ เมนูตั้งค่า)</span>
                                )}
                              </p>
                            </div>
                          </div>
                        )}
                      </>
                    )}

                    <div className="flex items-center justify-between text-xs bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                      <span className={paymentType === 'HOLD' ? 'text-indigo-300 font-bold' : 'text-rose-300 font-bold'}>
                        {paymentType === 'HOLD' ? 'สถานะยอดเงิน:' : 'ยอดค้างชำระเมื่อรับของ:'}
                      </span>
                      <span className={`font-mono font-black text-sm ${paymentType === 'HOLD' ? 'text-indigo-300' : 'text-rose-400'}`}>
                        {paymentType === 'HOLD'
                          ? (totalPrice > 0 ? `พักบิลรอชำระ ฿${totalPrice.toLocaleString()}` : 'รอสรุปราคา (ยังไม่คิดเงิน)')
                          : `฿${Math.max(0, totalPrice - depositAmount).toLocaleString()}`}
                      </span>
                    </div>
                  </div>

                  <div className="pt-2 flex justify-end">
                    <button
                      type="submit"
                      className={`w-full sm:w-auto px-8 py-3 text-white rounded-xl text-xs font-black flex items-center justify-center gap-2 shadow-xl transition active:scale-95 ${
                        paymentType === 'HOLD'
                          ? 'bg-gradient-to-r from-indigo-600 to-violet-700 hover:from-indigo-700 hover:to-violet-800'
                          : 'bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800'
                      }`}
                    >
                      {paymentType === 'HOLD' ? <Clock className="w-4 h-4" /> : <Check className="w-4 h-4" />}
                      <span>
                        {paymentType === 'HOLD'
                          ? '⏸️ บันทึกพักงานสั่งตัดไว้ก่อน (ยังไม่คิดเงิน)'
                          : `บันทึกใบสั่งผลิต${paymentType === 'FULL' ? 'และรับชำระเต็มจำนวน' : 'และรับมัดจำ'} (฿${depositAmount.toLocaleString()})`}
                      </span>
                    </button>
                  </div>
                </div>

                {/* RIGHT COLUMN: 5 Cols - LIVE MANNEQUIN INFOGRAPHIC */}
                <div className="lg:col-span-5 flex flex-col items-center justify-center bg-slate-950/80 border border-slate-800 rounded-3xl p-4 sticky top-0">
                  <div className="w-full flex items-center justify-between pb-2 border-b border-slate-800 text-xs">
                    <span className="font-bold text-amber-400 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>อินโฟกราฟิกหุ่นสัดส่วนสด (Live Silhouette):</span>
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {customerGender === 'FEMALE' ? 'สตรี' : 'บุรุษ'} • รายการ #{activeItemIndex + 1}
                    </span>
                  </div>

                  <div className="w-full py-2 flex items-center justify-center flex-1 min-h-[360px]">
                    <MannequinFigure
                      gender={customerGender}
                      category={currentItem.categoryType || 'SHIRT'}
                      measurements={currentItem.measurements || {}}
                      className="w-full"
                    />
                  </div>

                  {currentItem.referenceImageUrl && (
                    <div className="w-full pt-3 border-t border-slate-800 flex items-center gap-3">
                      <img
                        src={currentItem.referenceImageUrl}
                        alt="Fabric Mockup"
                        className="w-12 h-12 rounded-xl object-cover border border-amber-400/50"
                      />
                      <div className="text-[11px] min-w-0">
                        <div className="font-bold text-slate-200 truncate">ตัวอย่างลายผ้า / แบบอ้างอิง</div>
                        <div className="text-slate-400 text-[10px]">จะพิมพ์แนบลงในใบยืนยัน A4 ให้ด้วย</div>
                      </div>
                    </div>
                  )}
                </div>

              </div>
              )}
            </form>
          )}

        </div>

        {/* Footer */}
        <div className="p-3.5 bg-slate-950 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400 px-6 flex-shrink-0">
          <span>KORAT CAT Haute Couture Atelier</span>
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold transition"
          >
            ปิด
          </button>
        </div>

      </div>

      {savedOrder && settings && (
        <CustomOrderReceiptModal
          isOpen={isReceiptModalOpen}
          order={savedOrder}
          settings={settings}
          paymentPhase={
            savedOrder.status === 'HOLD' || savedOrder.paymentType === 'HOLD'
              ? 'HOLD'
              : savedOrder.paymentType === 'FULL'
              ? 'FULL'
              : 'DEPOSIT'
          }
          paidAmountThisTime={
            savedOrder.status === 'HOLD' || savedOrder.paymentType === 'HOLD'
              ? 0
              : savedOrder.paymentType === 'FULL'
              ? savedOrder.totalPrice
              : savedOrder.depositAmount
          }
          paymentMethodThisTime={savedOrder.depositPaymentMethod}
          onClose={() => setIsReceiptModalOpen(false)}
        />
      )}
    </div>
  );
};
