// src/pages/SettingsPage.tsx
import React, { useState, useEffect } from 'react';
import { 
  Settings, 
  Store, 
  UserCheck, 
  Shield, 
  Receipt, 
  Database, 
  Save, 
  Plus, 
  Trash2, 
  Download, 
  Upload, 
  CheckCircle2,
  KeyRound,
  QrCode,
  Image as ImageIcon,
  Tv,
  Percent,
  AlertTriangle,
  RotateCcw,
  Eye,
  EyeOff,
  ExternalLink,
  Printer
} from 'lucide-react';
import { db } from '../db';
import type { StoreSettings, UserAccount, CustomerScreenTheme, CustomerSlideItem, UserRole } from '../types';
import { AuthService } from '../services/auth';
import { ImageOptimizer } from '../services/imageOptimizer';
import { CloudSync } from '../services/cloudSync';
import { DualMonitorSync } from '../services/dualMonitorSync';
import { ThermalPrinterService } from '../services/thermalPrinter';

const DEFAULT_PROMO_SLIDES: CustomerSlideItem[] = [
  {
    id: 'heritage',
    tag: 'HERITAGE BOUTIQUE • ผสานอัตลักษณ์เมืองโคราช',
    badgeColor: 'AMBER',
    layoutMode: 'SPLIT',
    title: 'KORAT CAT x เรือนโคราชเฉลิมวัฒนา',
    subtitle: 'ผสานศิลปวัฒนธรรมเรือนโคราชเฉลิมวัฒนา และแฟชั่นอัตลักษณ์แมวสีสวาด',
    description: 'งานหัตถศิลป์ทรงคุณค่า เอกลักษณ์เมืองนครราชสีมา เสื้อยืดพรีเมียมลิมิเต็ด ลายฉลุทองคำประณีต สกรีน DTF & Flex นูนเมทัลลิกชั้นสูง',
    highlight1: '✨ สกรีน DTF สีสวาดทองคำ ลิขสิทธิ์แท้',
    highlight2: '🏛️ มนต์เสน่ห์ศิลปวัฒนธรรมเรือนโคราชเฉลิมวัฒนา',
    highlight3: '🧵 เส้นใย Premium Comb Cotton 100% สวมใส่สบาย'
  },
  {
    id: 'mix_match',
    tag: 'SPECIAL PRIVILEGE • เซ็ตสุดคุ้ม',
    badgeColor: 'EMERALD',
    layoutMode: 'SPLIT',
    title: 'โปรโมชั่นพิเศษ "Mix & Match 3 ชิ้น ฿1,000"',
    subtitle: 'จับคู่ความคุ้มค่า ซื้อเสื้อยืดหรือของที่ระลึก 3 ชิ้น ประหยัดทันที 170 บาท',
    description: 'สามารถเลือกคละสี คละไซส์ (S, M, L, XL, 2XL) และคละลายพิมพ์ฉลุได้ตามใจชอบ ระบบจะคำนวณราคาโปรโมชั่นให้อัตโนมัติที่หน้าเคาน์เตอร์',
    highlight1: '🏷️ คละสี คละไซส์ คละลายพิมพ์ได้อิสระ',
    highlight2: '⚡ ระบบคำนวณส่วนลดให้อัตโนมัติบนหน้าจอ',
    highlight3: '🎁 เหมาะสำหรับเป็นของขวัญและของฝากพรีเมียม'
  },
  {
    id: 'digital_pass',
    tag: 'VIP MEMBERSHIP • บัตรสมาชิกดิจิทัล',
    badgeColor: 'SKY',
    layoutMode: 'SPLIT',
    title: 'Digital Wisdom Pass สมาชิกทรงเกียรติ',
    subtitle: 'สมัครสมาชิกฟรีเพียงแจ้งเบอร์โทรศัพท์ รับส่วนลด 5% - 10% ทุกยอดซื้อ',
    description: 'ยกระดับประสบการณ์ช้อปปิ้งสู่ระดับ Luxury บัตรสมาชิกดิจิทัล SILVER, GOLD และ BLACK WISDOM สแกน QR บัตรเก็บไว้ในสมาร์ทโฟนได้ทันที',
    highlight1: '💎 บัตรสมาชิกดิจิทัลหรูหรา สแกน QR เก็บเข้ามือถือได้',
    highlight2: '🎁 รับส่วนลด 5% สำหรับ GOLD และ 10% สำหรับ BLACK WISDOM',
    highlight3: '🎨 สิทธิ์เข้าร่วมกิจกรรม Workshop หัตถศิลป์เรือนโคราชฟรี'
  },
  {
    id: 'custom_made',
    tag: 'HAUTE COUTURE SERVICES • งานสั่งตัด',
    badgeColor: 'PURPLE',
    layoutMode: 'SPLIT',
    title: 'บริการสั่งตัดเย็บ & สกรีนสั่งผลิตพิเศษ',
    subtitle: 'รับทำเสื้อทีม ลายปักประณีต และของที่ระลึกองค์กร วางมัดจำเพียง 50%',
    description: 'สร้างสรรค์ชิ้นงานเฉพาะบุคคลโดยกลุ่มวิสาหกิจชุมชนหัตถศิลป์โคราช พร้อมออกใบสั่งผลิตดิจิทัลและนัดรับสินค้าได้ที่หน้าร้าน',
    highlight1: '✂️ งานปักตราสัญลักษณ์ และงานสกรีนตามแบบเฉพาะคุณ',
    highlight2: '📜 ใบสั่งผลิตและใบรับมัดจำดิจิทัลพร้อมกำหนดวันนัดรับ',
    highlight3: '🏪 นัดรับสินค้าได้ที่หน้าร้านเรือนโคราช หรือจัดส่งถึงบ้าน'
  }
];

interface SettingsPageProps {
  currentUser: UserAccount;
  onSettingsUpdated: () => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  currentUser,
  onSettingsUpdated
}) => {
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [ownerName, setOwnerName] = useState('');
  const [ownerPin, setOwnerPin] = useState('');
  const [showOwnerPin, setShowOwnerPin] = useState(false);
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);

  // New Staff Modal
  const [isStaffModalOpen, setIsStaffModalOpen] = useState(false);
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffPin, setNewStaffPin] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<UserRole>('CASHIER');

  // Storage Stats
  const [dbStats, setDbStats] = useState({ orders: 0, customers: 0, variants: 0, shifts: 0, customOrders: 0, transfers: 0 });
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Factory Reset Modal
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [resetPin, setResetPin] = useState('');
  const [resetConfirmWord, setResetConfirmWord] = useState('');
  const [resetOrders, setResetOrders] = useState(true);
  const [resetShifts, setResetShifts] = useState(true);
  const [resetCustomOrders, setResetCustomOrders] = useState(true);
  const [resetTransfers, setResetTransfers] = useState(true);
  const [resetCustomers, setResetCustomers] = useState(false);
  const [resetCloud, setResetCloud] = useState(true);
  const [resetError, setResetError] = useState('');

  const [syncStatusText, setSyncStatusText] = useState<string>('');

  const persistAndBroadcastSettings = async (newSettings: StoreSettings) => {
    setSettings(newSettings);
    await db.settings.put(newSettings);
    DualMonitorSync.broadcastSettings(newSettings);
    setSyncStatusText('⚡ ซิงค์ภาพและข้อมูลไปยังจอฝั่งลูกค้าเรียบร้อยแล้ว (อัปเดตทันที)');
    setTimeout(() => setSyncStatusText(''), 4000);

    // Sync to Supabase Cloud in background for cross-device/tablets
    CloudSync.pushStoreSettings(newSettings).catch(err => console.warn('Cloud sync background error', err));
  };

  const loadData = async () => {
    if (navigator.onLine) {
      await CloudSync.pullStoreSettings().catch(() => {});
    }
    const s = await db.settings.get('current_store_settings');
    if (s) {
      const slides = (s.customSlides && s.customSlides.length > 0)
        ? s.customSlides
        : DEFAULT_PROMO_SLIDES;

      // Ensure defaults for all optional or newly added fields
      const loaded: StoreSettings = {
        ...s,
        customSlides: slides,
        vatType: s.vatType || 'NONE',
        vatRate: s.vatRate ?? 7,
        taxInvoiceTitle: s.taxInvoiceTitle || 'ใบกำกับภาษี / ใบเสร็จรับเงิน (ต้นฉบับ)',
        customerScreenTheme: s.customerScreenTheme || 'BLACK_GOLD',
        welcomeTitle: s.welcomeTitle || 'ยินดีต้อนรับสู่ KORAT CAT',
        welcomeSubtitle: s.welcomeSubtitle || 'สินค้าแฟชั่นอัตลักษณ์แมวโคราช x เรือนโคราชเฉลิมวัฒนา จะแสดงขึ้นที่นี่เมื่อสแกนบาร์โค้ด',
        welcomeImageUrl: s.welcomeImageUrl || '',
        thankYouMessage: s.thankYouMessage || 'ขอบคุณที่อุดหนุน KORAT CAT x เรือนโคราชเฉลิมวัฒนา',
        showStockQuantityOnPos: s.showStockQuantityOnPos ?? false,
        goldPointsThreshold: s.goldPointsThreshold ?? 50,
        goldSpentThreshold: s.goldSpentThreshold ?? 5000,
        goldDiscountPercent: s.goldDiscountPercent ?? 5,
        goldPrivilegeText: s.goldPrivilegeText || 'สิทธิพิเศษ: ส่วนลด 5% ทุกยอดซื้อ + รับแต้มสะสมพิเศษ',
        blackWisdomPointsThreshold: s.blackWisdomPointsThreshold ?? 150,
        blackWisdomSpentThreshold: s.blackWisdomSpentThreshold ?? 15000,
        blackWisdomDiscountPercent: s.blackWisdomDiscountPercent ?? 10,
        blackWisdomPrivilegeText: s.blackWisdomPrivilegeText || 'สิทธิพิเศษ: ส่วนลด 10% ทุกยอดซื้อ + เชิญร่วมกิจกรรม Workshop ฟรี'
      };
      setSettings(loaded);

      // If customSlides were missing in storage, backfill them immediately
      if (!s.customSlides || s.customSlides.length === 0) {
        await db.settings.put(loaded);
        DualMonitorSync.broadcastSettings(loaded);
      }
    }

    const u = await db.users.toArray();
    setUsers(u);

    const owner = u.find(x => x.role === 'OWNER');
    if (owner) {
      setOwnerName(owner.name);
      setOwnerPin(owner.pin);
    }

    const [ordersCount, custCount, varCount, shiftCount, coCount, transCount] = await Promise.all([
      db.orders.count(),
      db.customers.count(),
      db.variants.count(),
      db.shifts.count(),
      db.customOrders.count(),
      db.transfers.count()
    ]);
    setDbStats({ orders: ordersCount, customers: custCount, variants: varCount, shifts: shiftCount, customOrders: coCount, transfers: transCount });
  };

  useEffect(() => {
    loadData();
  }, []);

  // Upload Logo from local file
  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !settings) return;
    try {
      const base64 = await ImageOptimizer.resizeAndCompress(file, 400, 400, 0.9);
      const updated: StoreSettings = { ...settings, logoUrl: base64, updatedAt: new Date().toISOString() };
      await persistAndBroadcastSettings(updated);
    } catch {
      alert('ไม่สามารถประมวลผลไฟล์รูปภาพได้');
    }
  };

  // Upload Welcome Graphic / Poster from local file
  const handleWelcomeImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !settings) return;
    try {
      const base64 = await ImageOptimizer.resizeAndCompress(file, 800, 600, 0.82);
      const updated: StoreSettings = { ...settings, welcomeImageUrl: base64, updatedAt: new Date().toISOString() };
      await persistAndBroadcastSettings(updated);
    } catch {
      alert('ไม่สามารถประมวลผลไฟล์รูปภาพได้');
    }
  };

  // Upload Slide Poster / Image from local file
  const handleSlideImageUpload = async (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !settings) return;
    try {
      const base64 = await ImageOptimizer.resizeAndCompress(file, 800, 600, 0.82);
      const currentSlides = settings.customSlides && settings.customSlides.length > 0 
        ? [...settings.customSlides] 
        : [...DEFAULT_PROMO_SLIDES];
      while (currentSlides.length <= index) {
        currentSlides.push({ ...DEFAULT_PROMO_SLIDES[currentSlides.length] || DEFAULT_PROMO_SLIDES[0], id: `slide-${Date.now()}-${currentSlides.length}` });
      }
      currentSlides[index] = { ...currentSlides[index], imageUrl: base64 };
      const updated: StoreSettings = { ...settings, customSlides: currentSlides, updatedAt: new Date().toISOString() };
      await persistAndBroadcastSettings(updated);
    } catch {
      alert('ไม่สามารถประมวลผลไฟล์รูปภาพได้');
    }
  };

  const handleSetAllSlidesFullImage = async () => {
    if (!settings) return;
    const currentSlides = settings.customSlides && settings.customSlides.length > 0 
      ? [...settings.customSlides] 
      : [...DEFAULT_PROMO_SLIDES];
    const updated = currentSlides.map(s => ({ ...s, layoutMode: 'FULL_IMAGE' as const }));
    const newSettings: StoreSettings = { ...settings, customSlides: updated, screensaverMode: 'FULL_POSTER', updatedAt: new Date().toISOString() };
    await persistAndBroadcastSettings(newSettings);
  };

  const handleSetAllSlidesSplit = async () => {
    if (!settings) return;
    const currentSlides = settings.customSlides && settings.customSlides.length > 0 
      ? [...settings.customSlides] 
      : [...DEFAULT_PROMO_SLIDES];
    const updated = currentSlides.map(s => ({ ...s, layoutMode: 'SPLIT' as const }));
    const newSettings: StoreSettings = { ...settings, customSlides: updated, screensaverMode: 'SLIDESHOW', updatedAt: new Date().toISOString() };
    await persistAndBroadcastSettings(newSettings);
  };

  const handleUpdateSlideField = async (index: number, field: keyof CustomerSlideItem, value: any) => {
    if (!settings) return;
    const currentSlides = settings.customSlides && settings.customSlides.length > 0 
      ? [...settings.customSlides] 
      : [...DEFAULT_PROMO_SLIDES];
    if (currentSlides[index]) {
      currentSlides[index] = { ...currentSlides[index], [field]: value };
      const updated: StoreSettings = { ...settings, customSlides: currentSlides, updatedAt: new Date().toISOString() };
      await persistAndBroadcastSettings(updated);
    }
  };

  const handleAddSlide = async () => {
    if (!settings) return;
    const currentSlides = settings.customSlides && settings.customSlides.length > 0 
      ? [...settings.customSlides] 
      : [...DEFAULT_PROMO_SLIDES];
    const newSlide: CustomerSlideItem = {
      id: `slide-${Date.now()}`,
      tag: 'NEW PROMOTION • โปรโมชั่นใหม่',
      badgeColor: 'AMBER',
      layoutMode: 'SPLIT',
      title: 'โปรโมชั่นพิเศษต้อนรับลูกค้า',
      subtitle: 'สิทธิพิเศษและข้อเสนอประจำสัปดาห์',
      description: 'กรอกรายละเอียดข้อเสนอ หรือโปรโมชั่นของร้านเพื่อดึงดูดความสนใจของลูกค้าที่เคาน์เตอร์',
      highlight1: '✨ ไฮไลต์จุดเด่นข้อที่ 1',
      highlight2: '🏷️ ไฮไลต์จุดเด่นข้อที่ 2',
      highlight3: '🎁 ไฮไลต์จุดเด่นข้อที่ 3'
    };
    const updated = [...currentSlides, newSlide];
    const newSettings: StoreSettings = { ...settings, customSlides: updated, updatedAt: new Date().toISOString() };
    await persistAndBroadcastSettings(newSettings);
    setActiveSlideIndex(updated.length - 1);
  };

  const handleDeleteSlide = async (index: number) => {
    if (!settings) return;
    const currentSlides = settings.customSlides && settings.customSlides.length > 0 
      ? [...settings.customSlides] 
      : [...DEFAULT_PROMO_SLIDES];
    if (currentSlides.length <= 1) {
      alert('ต้องมีสไลด์โฆษณาอย่างน้อย 1 สไลด์');
      return;
    }
    const updated = currentSlides.filter((_, i) => i !== index);
    const newSettings: StoreSettings = { ...settings, customSlides: updated, updatedAt: new Date().toISOString() };
    await persistAndBroadcastSettings(newSettings);
    setActiveSlideIndex(Math.max(0, index - 1));
  };

  const handleResetSlidesToDefault = async () => {
    if (!settings) return;
    if (confirm('ต้องการรีเซ็ตสไลด์โฆษณาทั้งหมดกลับเป็นค่าเริ่มต้นอัตลักษณ์โคราช 4 สไลด์หรือไม่?')) {
      const newSettings: StoreSettings = { ...settings, customSlides: [...DEFAULT_PROMO_SLIDES], updatedAt: new Date().toISOString() };
      await persistAndBroadcastSettings(newSettings);
      setActiveSlideIndex(0);
    }
  };

  const handleSaveStoreSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;

    // Update Owner Name and PIN
    const owner = users.find(x => x.role === 'OWNER');
    if (owner) {
      await db.users.update(owner.id, {
        name: ownerName.trim(),
        pin: ownerPin.trim()
      });
      // Update session if current user is owner
      if (currentUser.role === 'OWNER') {
        AuthService.setCurrentUser({ ...currentUser, name: ownerName.trim(), pin: ownerPin.trim() });
      }
    }

    const allCurrentUsers = await db.users.toArray();
    const newSettings: StoreSettings = { 
      ...settings, 
      ownerName: ownerName.trim(),
      ownerPin: ownerPin.trim(),
      staffAccounts: allCurrentUsers,
      updatedAt: new Date().toISOString() 
    };
    await persistAndBroadcastSettings(newSettings);
    CloudSync.pushStoreSettings(newSettings).catch(() => {});

    setSaveSuccess(true);
    // Auto-scroll smoothly to top so user sees the top view
    window.scrollTo({ top: 0, behavior: 'smooth' });
    const mainEl = document.querySelector('main');
    if (mainEl) mainEl.scrollTo({ top: 0, behavior: 'smooth' });

    setTimeout(() => setSaveSuccess(false), 3500);
    onSettingsUpdated();
    loadData();
  };

  // Add Cashier or Inventory Staff
  const handleAddStaff = async () => {
    if (!newStaffName.trim() || !newStaffPin.trim()) {
      alert('กรุณากรอกชื่อและรหัส PIN ของพนักงาน');
      return;
    }

    const newStaff: UserAccount = {
      id: `usr-${newStaffRole.toLowerCase()}-${Date.now()}`,
      name: newStaffName.trim(),
      role: newStaffRole,
      pin: newStaffPin.trim(),
      isActive: true
    };

    await db.users.add(newStaff);
    const updatedUsers = await db.users.toArray();
    if (settings) {
      const updatedSettings: StoreSettings = { 
        ...settings, 
        staffAccounts: updatedUsers, 
        updatedAt: new Date().toISOString() 
      };
      await persistAndBroadcastSettings(updatedSettings);
      CloudSync.pushStoreSettings(updatedSettings).catch(() => {});
    }
    setNewStaffName('');
    setNewStaffPin('');
    setNewStaffRole('CASHIER');
    setIsStaffModalOpen(false);
    loadData();
  };

  const handleDeleteStaff = async (id: string) => {
    if (confirm('คุณแน่ใจว่าต้องการลบพนักงานคนนี้?')) {
      await db.users.delete(id);
      const updatedUsers = await db.users.toArray();
      if (settings) {
        const updatedSettings: StoreSettings = { 
          ...settings, 
          staffAccounts: updatedUsers, 
          updatedAt: new Date().toISOString() 
        };
        await persistAndBroadcastSettings(updatedSettings);
        CloudSync.pushStoreSettings(updatedSettings).catch(() => {});
      }
      loadData();
    }
  };

  // Full Database JSON Backup Export (รวมทุกตาราง 100% สต็อก, บิล, กะ, สั่งตัด, พาร์ทไทม์)
  const handleExportBackup = async () => {
    const [
      allSettings, 
      allUsers, 
      allProducts, 
      allVariants, 
      allPromos, 
      allCustomers, 
      allOrders, 
      allShifts,
      allCustomOrders,
      allTransfers,
      allConsignors,
      allSettlements,
      allPtStaff,
      allPtAttendance
    ] = await Promise.all([
      db.settings.toArray(),
      db.users.toArray(),
      db.products.toArray(),
      db.variants.toArray(),
      db.promotions.toArray(),
      db.customers.toArray(),
      db.orders.toArray(),
      db.shifts.toArray(),
      db.customOrders.toArray(),
      db.transfers.toArray(),
      db.consignors.toArray(),
      db.settlements.toArray(),
      db.partTimeStaff.toArray(),
      db.partTimeAttendance.toArray()
    ]);

    const backupData = {
      version: '3.0',
      timestamp: new Date().toISOString(),
      store: allSettings[0]?.storeName,
      data: {
        settings: allSettings,
        users: allUsers,
        products: allProducts,
        variants: allVariants,
        promotions: allPromos,
        customers: allCustomers,
        orders: allOrders,
        shifts: allShifts,
        customOrders: allCustomOrders,
        transfers: allTransfers,
        consignors: allConsignors,
        settlements: allSettlements,
        partTimeStaff: allPtStaff,
        partTimeAttendance: allPtAttendance
      }
    };

    const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `POS_Korat_Cat_Full_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Restore Database from JSON
  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const json = JSON.parse(evt.target?.result as string);
        if (!json.data) throw new Error('โครงสร้างไฟล์ไม่ถูกต้อง');

        if (confirm(`คำเตือน: การกู้คืนข้อมูลจะนำเข้าข้อมูลและอัปเดตระบบ\n(พบข้อมูลยอดขาย: ${json.data.orders?.length || 0} บิล, กะ: ${json.data.shifts?.length || 0} กะ)\n\nยืนยันนำเข้าข้อมูลลงในเครื่องนี้หรือไม่?`)) {
          if (json.data.settings?.length) await db.settings.bulkPut(json.data.settings);
          if (json.data.users?.length) await db.users.bulkPut(json.data.users);
          if (json.data.products?.length) await db.products.bulkPut(json.data.products);
          if (json.data.variants?.length) await db.variants.bulkPut(json.data.variants);
          if (json.data.promotions?.length) await db.promotions.bulkPut(json.data.promotions);
          if (json.data.customers?.length) await db.customers.bulkPut(json.data.customers);
          if (json.data.orders?.length) await db.orders.bulkPut(json.data.orders);
          if (json.data.shifts?.length) await db.shifts.bulkPut(json.data.shifts);
          if (json.data.customOrders?.length) await db.customOrders.bulkPut(json.data.customOrders);
          if (json.data.transfers?.length) await db.transfers.bulkPut(json.data.transfers);
          if (json.data.consignors?.length) await db.consignors.bulkPut(json.data.consignors);
          if (json.data.settlements?.length) await db.settlements.bulkPut(json.data.settlements);
          if (json.data.partTimeStaff?.length) await db.partTimeStaff.bulkPut(json.data.partTimeStaff);
          if (json.data.partTimeAttendance?.length) await db.partTimeAttendance.bulkPut(json.data.partTimeAttendance);

          alert('✅ กู้คืนข้อมูลสำเร็จเรียบร้อย! ระบบอัปเดตยอดขายและข้อมูลทั้งหมดให้ตรงกันแล้ว');
          loadData();
          onSettingsUpdated();
        }
      } catch (err: any) {
        alert('เกิดข้อผิดพลาดในการกู้คืน: ' + err.message);
      }
    };
    reader.readAsText(file);
  };

  // Factory Reset Action (Clears Orders and Shifts for Grand Opening)
  const handlePerformReset = async () => {
    setResetError('');
    if (resetPin !== ownerPin) {
      setResetError('รหัส PIN แอดมินไม่ถูกต้อง');
      return;
    }
    if (resetConfirmWord.trim().toUpperCase() !== 'RESET') {
      setResetError('กรุณาพิมพ์คำว่า RESET ให้ถูกต้องเพื่อยืนยัน');
      return;
    }

    try {
      if (resetOrders) await db.orders.clear();
      if (resetShifts) await db.shifts.clear();
      if (resetTransfers) await db.transfers.clear();
      if (resetCustomOrders) await db.customOrders.clear();
      if (resetCustomers) await db.customers.clear();

      const resetTimestamp = new Date().toISOString();
      const resetScope: string[] = [];
      if (resetOrders) resetScope.push('orders');
      if (resetShifts) resetScope.push('shifts');
      if (resetTransfers) resetScope.push('transfers');
      if (resetCustomOrders) resetScope.push('customOrders');
      if (resetCustomers) resetScope.push('customers');

      if (settings) {
        const updatedSettings: StoreSettings = {
          ...settings,
          lastResetTimestamp: resetTimestamp,
          lastResetScope: resetScope,
          updatedAt: resetTimestamp
        };
        await db.settings.put(updatedSettings);
        localStorage.setItem('pos_last_applied_reset', resetTimestamp);
        await CloudSync.pushStoreSettings(updatedSettings).catch(() => {});
      }

      if (resetCloud) {
        try {
          await CloudSync.resetCloudData();
        } catch (cErr) {
          console.warn('Could not reset cloud data:', cErr);
        }
      }

      AuthService.logout();
      alert('ล้างข้อมูลส่วนที่เลือกเรียบร้อยแล้ว!\n(ระบบบันทึกสถานะลง Cloud เรียบร้อย เพื่อให้เครื่องอื่นล้างข้อมูลทดสอบตามทันที)\n\nระบบจะออกจากระบบเพื่อเตรียมพร้อมสำหรับการเปิดร้านจริง');
      window.location.reload();
    } catch (err: any) {
      setResetError('เกิดข้อผิดพลาดในการล้างข้อมูล: ' + err.message);
    }
  };

  const handleTestPrintSlip = () => {
    if (!settings) return;
    const dummyEl = document.createElement('div');
    dummyEl.id = 'printable-test-thermal-slip';
    dummyEl.style.padding = '0';
    dummyEl.style.fontFamily = 'monospace';
    dummyEl.innerHTML = `
      <div style="text-align: center; border-bottom: 1px dashed #000; padding-bottom: 6px; margin-bottom: 6px;">
        <div style="font-weight: 900; font-size: 14px; text-transform: uppercase;">${settings.storeName || 'KORAT CAT'}</div>
        <div style="font-size: 10px;">${settings.subTitle || 'เรือนโคราชเฉลิมวัฒนา'}</div>
        <div style="font-size: 9px; margin-top: 2px;">โทร: ${settings.phone || '-'} | Tax: ${settings.taxId || '-'}</div>
        <div style="font-size: 10px; font-weight: bold; margin-top: 4px; background: #eee; padding: 2px;">=== สลิปทดสอบเครื่องพิมพ์ (TEST) ===</div>
      </div>
      <div style="font-size: 10.5px; border-bottom: 1px dashed #000; padding-bottom: 6px; margin-bottom: 6px;">
        <div style="display: flex; justify-content: space-between;"><span>เลขที่บิล:</span><b>TEST-9999</b></div>
        <div style="display: flex; justify-content: space-between;"><span>วันที่:</span><span>${new Date().toLocaleString('th-TH')}</span></div>
        <div style="display: flex; justify-content: space-between;"><span>ขนาดกระดาษ:</span><b>${settings.printerPaperWidth || '80mm'}</b></div>
      </div>
      <div style="font-size: 10.5px; border-bottom: 1px dashed #000; padding-bottom: 6px; margin-bottom: 6px;">
        <div style="font-weight: bold; margin-bottom: 2px;">เสื้อยืดลิมิเต็ด KORAT CAT (L)</div>
        <div style="display: flex; justify-content: space-between;"><span>1 ชิ้น x @490</span><b>฿490</b></div>
        <div style="font-weight: bold; margin-top: 4px; margin-bottom: 2px;">หมวกแก๊ปปักลายฉลุทอง (F)</div>
        <div style="display: flex; justify-content: space-between;"><span>1 ชิ้น x @350</span><b>฿350</b></div>
      </div>
      <div style="font-size: 11px; border-bottom: 1px dashed #000; padding-bottom: 6px; margin-bottom: 6px;">
        <div style="display: flex; justify-content: space-between;"><span>ยอดรวม:</span><b>฿840</b></div>
        <div style="display: flex; justify-content: space-between; font-size: 13px; font-weight: 900; margin-top: 4px;"><span>ยอดสุทธิ (NET):</span><b>฿840</b></div>
      </div>
      <div style="text-align: center; font-size: 9px; padding-top: 4px;">
        ✓ ทดสอบความกว้างและการตัดกระดาษสำเร็จ<br/>หากขอบซ้าย/ขวาพอดี ถือว่าพร้อมใช้งาน 100%
      </div>
    `;
    document.body.appendChild(dummyEl);
    ThermalPrinterService.printElement(dummyEl, {
      paperWidth: settings.printerPaperWidth || '80mm',
      title: 'ทดสอบพิมพ์สลิป'
    });
    setTimeout(() => dummyEl.remove(), 2500);
  };

  if (!settings) return null;

  return (
    <div className="p-4 sm:p-6 max-w-5xl mx-auto space-y-8 pb-16 relative">
      {/* FLOATING SUCCESS TOAST (Always visible on screen when saved) */}
      {saveSuccess && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-50 bg-emerald-600 text-white px-6 py-3.5 rounded-2xl shadow-2xl flex items-center gap-3 font-bold text-sm border-2 border-emerald-400 animate-in slide-in-from-top duration-300">
          <CheckCircle2 className="w-5 h-5 text-white animate-bounce" />
          <span>✓ บันทึกการตั้งค่าระบบเรียบร้อยแล้ว! หน้าจอและระบบอัปเดตทันที</span>
        </div>
      )}

      {/* Page Title */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-black text-slate-900 flex items-center gap-2">
            <Settings className="w-5 h-5 text-amber-600" />
            <span>ตั้งค่าระบบร้านค้าและหน้าจอ</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            ปรับแต่งข้อมูลร้านค้า อัตลักษณ์แบรนด์ จอฝั่งลูกค้า ภาษีมูลค่าเพิ่ม สลิปใบเสร็จ และสิทธิ์พนักงาน
          </p>
        </div>

        {saveSuccess && (
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold animate-in fade-in duration-200">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>บันทึกการตั้งค่าเรียบร้อย</span>
          </div>
        )}
      </div>

      <form onSubmit={handleSaveStoreSettings} className="space-y-6">
        {/* Section 1: Store Branding & Identity */}
        <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs space-y-5">
          <div className="flex items-center space-x-2 border-b border-slate-100 pb-3">
            <Store className="w-4 h-4 text-amber-600" />
            <h2 className="text-sm font-bold text-slate-900">ข้อมูลร้านค้าและอัตลักษณ์แบรนด์</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-bold text-slate-700 mb-1">ชื่อร้านหลัก</label>
              <input
                type="text"
                value={settings.storeName}
                onChange={e => setSettings({ ...settings, storeName: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 focus:bg-white focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none transition-all"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">ชื่อโครงการ หรือชื่อรอง</label>
              <input
                type="text"
                value={settings.subTitle}
                onChange={e => setSettings({ ...settings, subTitle: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:bg-white focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none transition-all"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">สโลแกนและคำอธิบายร้าน</label>
              <input
                type="text"
                value={settings.tagline}
                onChange={e => setSettings({ ...settings, tagline: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:bg-white focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none transition-all"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">ที่อยู่สาขาหรือหน้าร้าน</label>
              <input
                type="text"
                value={settings.address}
                onChange={e => setSettings({ ...settings, address: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:bg-white focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none transition-all"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">เบอร์โทรศัพท์ติดต่อ</label>
              <input
                type="text"
                value={settings.phone}
                onChange={e => setSettings({ ...settings, phone: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums text-slate-800 focus:bg-white focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none transition-all"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">เลขประจำตัวผู้เสียภาษี 13 หลัก</label>
              <input
                type="text"
                value={settings.taxId}
                onChange={e => setSettings({ ...settings, taxId: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums text-slate-800 focus:bg-white focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none transition-all"
              />
            </div>

            {/* Store Logo Uploader */}
            <div className="md:col-span-2">
              <label className="block font-bold text-slate-700 mb-1.5">
                รูปภาพโลโก้ร้าน (แสดงที่แถบเมนูด้านบน จอฝั่งลูกค้า และหัวสลิปใบเสร็จ)
              </label>
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-4 bg-slate-50/70 border border-slate-200 rounded-2xl">
                {settings.logoUrl ? (
                  <div className="relative group flex-shrink-0">
                    <img
                      src={settings.logoUrl}
                      alt="Store Logo Preview"
                      className="w-20 h-20 rounded-2xl object-cover border-2 border-amber-500 shadow-sm bg-white"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 24 24" fill="none" stroke="%23f59e0b" stroke-width="2"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setSettings({ ...settings, logoUrl: '' })}
                      className="absolute -top-2 -right-2 w-6 h-6 bg-rose-600 hover:bg-rose-700 text-white rounded-full flex items-center justify-center shadow text-xs font-bold transition active:scale-95"
                      title="ลบโลโก้และใช้ไอคอนเริ่มต้น"
                      aria-label="ลบรูปภาพโลโก้ร้าน"
                    >
                      ✕
                    </button>
                  </div>
                ) : (
                  <div className="w-20 h-20 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col items-center justify-center text-amber-800 flex-shrink-0 font-bold">
                    <span className="text-xl font-black font-mono">KC</span>
                    <span className="text-[9px] mt-0.5">ไอคอนเริ่มต้น</span>
                  </div>
                )}

                <div className="space-y-2 flex-1 w-full">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 active:scale-95 text-white font-bold rounded-xl text-xs cursor-pointer inline-flex items-center gap-1.5 shadow-sm transition">
                      <Upload className="w-3.5 h-3.5" />
                      <span>เลือกไฟล์ภาพโลโก้ (PNG, JPG)</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleLogoUpload}
                        className="hidden"
                      />
                    </label>

                    {settings.logoUrl && (
                      <button
                        type="button"
                        onClick={() => setSettings({ ...settings, logoUrl: '' })}
                        className="px-3 py-2 bg-slate-200/80 hover:bg-slate-300 active:scale-95 text-slate-700 rounded-xl text-xs font-semibold transition"
                      >
                        ใช้ไอคอนเริ่มต้น (KC)
                      </button>
                    )}
                  </div>

                  <div className="text-[11px] text-slate-400">
                    บันทึกภาพลงในเบราว์เซอร์ ใช้งานได้ตลอดเวลาแม้ไม่มีอินเทอร์เน็ต
                  </div>
                  <input
                    type="text"
                    value={settings.logoUrl || ''}
                    onChange={e => setSettings({ ...settings, logoUrl: e.target.value })}
                    placeholder="หรือวางลิงก์รูปภาพโดยตรง เช่น https://..."
                    className="w-full p-2 bg-white border border-slate-200 rounded-xl text-xs font-mono focus:ring-1 focus:ring-amber-500 outline-none"
                  />
                </div>
              </div>
            </div>

            {/* POS Display Preferences */}
            <div className="md:col-span-2 p-3.5 bg-slate-50/70 rounded-xl border border-slate-200/70 flex items-center justify-between">
              <div>
                <div className="font-bold text-slate-800 text-xs">
                  แสดงจำนวนสต็อกคงเหลือบนการ์ดสินค้าในหน้าขาย
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  หากปิด (แนะนำ): การ์ดสินค้าจะแสดงเฉพาะชื่อและราคา เหมาะกับร้านแฟชั่นบูทีคเรียบหรู (ระบบยังคงบล็อคเมื่อสินค้าหมด 0 ชิ้น)
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer flex-shrink-0 ml-4">
                <input
                  type="checkbox"
                  checked={settings.showStockQuantityOnPos ?? false}
                  onChange={e => setSettings({ ...settings, showStockQuantityOnPos: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-600"></div>
              </label>
            </div>

            {/* Allow Negative Stock Toggle */}
            <div className="md:col-span-2 p-3.5 bg-slate-50/70 rounded-xl border border-slate-200/70 flex items-center justify-between">
              <div>
                <div className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                  <span>อนุญาตให้ขายสินค้าสต็อกติดลบได้</span>
                  <span className="text-[10px] bg-amber-100 text-amber-900 px-2 py-0.5 rounded-full font-bold">ยืดหยุ่น</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  เปิดตัวเลือกนี้เมื่อ: สินค้าจริงมาถึงหน้าร้านแล้วแต่ฝ่ายสต็อกยังคีย์รับเข้าไม่ทัน ระบบจะยอมให้คิดเงินได้เพื่อไม่ให้เสียโอกาสปิดการขาย
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer flex-shrink-0 ml-4">
                <input
                  type="checkbox"
                  checked={settings.allowNegativeStock ?? false}
                  onChange={e => setSettings({ ...settings, allowNegativeStock: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-600"></div>
              </label>
            </div>
          </div>
        </div>

        {/* Section 2: Customer Facing Display & Themes */}
        <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs space-y-5">
          <div className="flex items-center space-x-2 border-b border-slate-100 pb-3">
            <Tv className="w-4 h-4 text-amber-600" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                หน้าจอฝั่งลูกค้าและธีมสี
              </h2>
              <p className="text-[11px] text-slate-400">
                ปรับเปลี่ยนรูปภาพต้อนรับกลางจอ ข้อความ และโทนสีระดับลักชัวรีบูทีคสำหรับจัดแสดงหน้าร้าน
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
            {/* Theme Selector */}
            <div className="md:col-span-2">
              <label className="block font-bold text-slate-700 mb-2">
                เลือกธีมสีหน้าจอฝั่งลูกค้า
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  {
                    id: 'BLACK_GOLD' as CustomerScreenTheme,
                    name: 'Black & Gold',
                    desc: 'เรียบหรู คมเข้ม Haute Couture',
                    bg: 'bg-slate-950 border-amber-500/50 text-amber-400 ring-2 ring-amber-500/50'
                  },
                  {
                    id: 'BROWN_GOLD' as CustomerScreenTheme,
                    name: 'เรือนโคราช ไม้สักทอง',
                    desc: 'อัตลักษณ์เรือนโคราชเฉลิมวัฒนา',
                    bg: 'bg-[#24150e] border-amber-600/70 text-amber-300 ring-2 ring-amber-500/50'
                  },
                  {
                    id: 'WHITE_GOLD' as CustomerScreenTheme,
                    name: 'Royal Ivory & Gold',
                    desc: 'ขาวงาช้าง สะอาด สว่าง นุ่มนวล',
                    bg: 'bg-stone-50 border-amber-400 text-amber-900 ring-2 ring-amber-400/50'
                  },
                  {
                    id: 'EMERALD_GOLD' as CustomerScreenTheme,
                    name: 'มรกตทอง มรดกโคราช',
                    desc: 'เขียวมรกตทอง ธรรมชาติและงานคราฟต์',
                    bg: 'bg-[#042017] border-emerald-500/60 text-emerald-300 ring-2 ring-emerald-500/50'
                  }
                ].map(t => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSettings({ ...settings, customerScreenTheme: t.id })}
                    className={`p-3.5 rounded-xl border text-left transition relative flex flex-col justify-between h-24 active:scale-95 duration-150 ${
                      settings.customerScreenTheme === t.id
                        ? `${t.bg} shadow-sm font-bold`
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    <div>
                      <div className="font-bold text-xs">{t.name}</div>
                      <div className="text-[10px] opacity-75 mt-0.5 line-clamp-2">{t.desc}</div>
                    </div>
                    {settings.customerScreenTheme === t.id && (
                      <span className="text-[10px] font-bold text-amber-400 self-end">✓ ใช้งานอยู่</span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {/* Global Screensaver Mode Selection */}
            <div className="md:col-span-2 p-4 bg-slate-50/70 rounded-xl border border-slate-200/70 space-y-2">
              <label className="block font-bold text-slate-800 text-xs">
                รูปแบบหน้าจอขณะพักสายตา
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => persistAndBroadcastSettings({ ...settings, screensaverMode: 'FULL_POSTER', updatedAt: new Date().toISOString() })}
                  className={`p-3.5 rounded-xl border text-left transition flex items-center gap-3 active:scale-95 duration-150 ${
                    settings.screensaverMode === 'FULL_POSTER'
                      ? 'bg-white border-amber-500 text-slate-900 shadow-sm font-bold ring-2 ring-amber-400/40'
                      : 'bg-white/80 border-slate-200 text-slate-600 hover:bg-white'
                  }`}
                >
                  <span className="text-2xl">🖼️</span>
                  <div>
                    <div className="font-bold text-xs text-slate-900">โปสเตอร์เต็มจอ (แนะนำ)</div>
                    <div className="text-[11px] text-slate-500 font-normal mt-0.5">
                      แสดงรูปภาพแบนเนอร์เต็มจอ ไร้กล่องข้อความบดบัง สวยงามระดับลักชัวรี
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => persistAndBroadcastSettings({ ...settings, screensaverMode: 'SLIDESHOW', updatedAt: new Date().toISOString() })}
                  className={`p-3.5 rounded-xl border text-left transition flex items-center gap-3 active:scale-95 duration-150 ${
                    (settings.screensaverMode || 'SLIDESHOW') === 'SLIDESHOW'
                      ? 'bg-white border-amber-500 text-slate-900 shadow-sm font-bold ring-2 ring-amber-400/40'
                      : 'bg-white/80 border-slate-200 text-slate-600 hover:bg-white'
                  }`}
                >
                  <span className="text-2xl">📑</span>
                  <div>
                    <div className="font-bold text-xs text-slate-900">สไลด์โชว์หมุนเวียนข้อมูล</div>
                    <div className="text-[11px] text-slate-500 font-normal mt-0.5">
                      หมุนเวียนโปรโมชั่นและงานสั่งตัด พร้อม 3 ไฮไลต์จุดเด่น
                    </div>
                  </div>
                </button>
              </div>
            </div>

            {/* Welcome Poster / Crest Uploader */}
            <div className="md:col-span-2">
              <label className="block font-bold text-slate-700 mb-1.5">
                ภาพต้อนรับหรือโปสเตอร์แบรนด์กลางจอ (แสดงเต็มจอในโหมดโปสเตอร์)
              </label>
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-4 bg-slate-50/70 border border-slate-200 rounded-2xl">
                {settings.welcomeImageUrl ? (
                  <div className="relative group flex-shrink-0">
                    <img
                      src={settings.welcomeImageUrl}
                      alt="Welcome Graphic Preview"
                      className="w-24 h-24 rounded-2xl object-cover border-2 border-amber-500 shadow-sm bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => setSettings({ ...settings, welcomeImageUrl: '' })}
                      className="absolute -top-2 -right-2 w-6 h-6 bg-rose-600 hover:bg-rose-700 active:scale-95 text-white rounded-full flex items-center justify-center shadow text-xs font-bold transition"
                      title="ลบภาพและใช้โลโก้ร้านแทน"
                      aria-label="ลบรูปภาพต้อนรับ"
                    >
                      ✕
                    </button>
                  </div>
                ) : (
                  <div className="w-24 h-24 rounded-2xl bg-amber-50/60 border border-amber-200 flex flex-col items-center justify-center text-amber-800 flex-shrink-0 text-center p-2">
                    <ImageIcon className="w-7 h-7 text-amber-600 mb-1" />
                    <span className="text-[9px] font-bold">ใช้โลโก้ / ตราสัญลักษณ์</span>
                  </div>
                )}

                <div className="space-y-2 flex-1 w-full">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 active:scale-95 text-white font-bold rounded-xl text-xs cursor-pointer inline-flex items-center gap-1.5 shadow-sm transition">
                      <Upload className="w-3.5 h-3.5" />
                      <span>อัปโหลดภาพโปสเตอร์ (PNG, JPG)</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleWelcomeImageUpload}
                        className="hidden"
                      />
                    </label>

                    {settings.welcomeImageUrl && (
                      <button
                        type="button"
                        onClick={() => setSettings({ ...settings, welcomeImageUrl: '' })}
                        className="px-3 py-2 bg-slate-200/80 hover:bg-slate-300 active:scale-95 text-slate-700 rounded-xl text-xs font-semibold transition"
                      >
                        ใช้โลโก้ร้านแทน
                      </button>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    ภาพนี้จะแสดงกลางจอฝั่งลูกค้าขณะพักสายตาหรือยังไม่ได้เริ่มสแกนสินค้า
                  </div>
                  <input
                    type="text"
                    value={settings.welcomeImageUrl || ''}
                    onChange={e => setSettings({ ...settings, welcomeImageUrl: e.target.value })}
                    placeholder="หรือวางลิงก์รูปภาพโดยตรง เช่น https://..."
                    className="w-full p-2 bg-white border border-slate-200 rounded-xl text-xs font-mono focus:ring-1 focus:ring-amber-500 outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Welcome Title */}
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                ข้อความหัวข้อต้อนรับ
              </label>
              <input
                type="text"
                value={settings.welcomeTitle}
                onChange={e => setSettings({ ...settings, welcomeTitle: e.target.value })}
                placeholder="เช่น ยินดีต้อนรับสู่ KORAT CAT x เรือนโคราชเฉลิมวัฒนา"
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 focus:bg-white focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none transition-all"
              />
            </div>

            {/* Welcome Subtitle */}
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                ข้อความคำบรรยายต้อนรับ
              </label>
              <input
                type="text"
                value={settings.welcomeSubtitle}
                onChange={e => setSettings({ ...settings, welcomeSubtitle: e.target.value })}
                placeholder="เช่น สินค้าแฟชั่นอัตลักษณ์แมวโคราช จะแสดงขึ้นที่นี่เมื่อสแกนบาร์โค้ด"
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:bg-white focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none transition-all"
              />
            </div>

            {/* Thank You Message */}
            <div className="md:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">
                ข้อความขอบคุณหลังชำระเงินสำเร็จ
              </label>
              <input
                type="text"
                value={settings.thankYouMessage}
                onChange={e => setSettings({ ...settings, thankYouMessage: e.target.value })}
                placeholder="เช่น ขอบคุณที่อุดหนุน KORAT CAT x เรือนโคราชเฉลิมวัฒนา ขอให้มีความสุขในการสวมใส่"
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:bg-white focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none transition-all"
              />
            </div>

            {/* Custom Promo Slides Manager */}
            <div className="md:col-span-2 pt-4 border-t border-slate-100 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <label className="block font-bold text-slate-900 text-xs flex items-center gap-1.5">
                    <span>เนื้อหาและภาพสไลด์โฆษณา</span>
                  </label>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    แก้ไขข้อความหัวข้อ คำบรรยาย รูปภาพ และไฮไลต์ของแต่ละสไลด์บนจอฝั่งลูกค้าขณะพักจอ
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.open('/display', '_blank', 'width=1200,height=800')}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold flex items-center gap-1 transition"
                    title="เปิดหน้าจอฝั่งลูกค้าในหน้าต่างใหม่เพื่อดูผลลัพธ์ทันที"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>เปิดดูจอฝั่งลูกค้า</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleResetSlidesToDefault}
                    className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-600 rounded-xl text-xs font-semibold flex items-center gap-1 transition"
                    title="คืนค่ากลับเป็นสไลด์อัตลักษณ์โคราช 4 สไลด์เริ่มต้น"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>คืนค่าเริ่มต้น</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleAddSlide}
                    className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 active:scale-95 text-white rounded-xl text-xs font-bold flex items-center gap-1 shadow-sm transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>เพิ่มสไลด์</span>
                  </button>
                </div>
              </div>

              {/* Sync Status Banner */}
              {syncStatusText && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs font-bold flex items-center gap-2 animate-in fade-in duration-200">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                  <span>{syncStatusText}</span>
                </div>
              )}

              {/* Slide Tabs Navigation */}
              {(() => {
                const slides = settings.customSlides && settings.customSlides.length > 0 
                  ? settings.customSlides 
                  : DEFAULT_PROMO_SLIDES;
                const curSlide = slides[activeSlideIndex] || slides[0];

                return (
                  <div className="bg-slate-50/70 rounded-xl p-4 border border-slate-200/80 space-y-4">
                    {/* Tabs & Quick Action Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/70">
                      <div className="flex flex-wrap gap-1.5">
                        {slides.map((s, idx) => (
                          <button
                            key={s.id || idx}
                            type="button"
                            onClick={() => setActiveSlideIndex(idx)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 active:scale-95 duration-150 ${
                              activeSlideIndex === idx
                                ? 'bg-amber-600 text-white shadow-xs'
                                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            <span>สไลด์ {idx + 1}:</span>
                            <span className="truncate max-w-[120px] font-normal">{s.title || `สไลด์ ${idx + 1}`}</span>
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-1.5 text-[11px]">
                        <button
                          type="button"
                          onClick={handleSetAllSlidesFullImage}
                          className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-lg font-bold flex items-center gap-1 transition active:scale-95"
                          title="ปรับทุกสไลด์ให้แสดงเฉพาะรูปภาพเต็มกรอบ 100%"
                        >
                          <span>🖼️ ทุกสไลด์เป็นภาพเต็มจอ</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleSetAllSlidesSplit}
                          className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg font-medium flex items-center gap-1 transition active:scale-95"
                          title="ปรับทุกสไลด์เป็นแบบข้อความ + ภาพ"
                        >
                          <span>📝 เป็นข้อความ+ภาพ</span>
                        </button>
                      </div>
                    </div>

                    {/* Active Slide Form Fields */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Layout Mode Selector */}
                      <div className="md:col-span-2 p-3 bg-white rounded-xl border border-slate-200/80">
                        <label className="block font-bold text-slate-800 text-xs mb-1.5">
                          รูปแบบการแสดงผลของสไลด์ที่ {activeSlideIndex + 1}
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => handleUpdateSlideField(activeSlideIndex, 'layoutMode', 'SPLIT')}
                            className={`p-3 rounded-xl border text-left transition flex items-center gap-3 active:scale-95 duration-150 ${
                              (curSlide.layoutMode || 'SPLIT') === 'SPLIT'
                                ? 'bg-amber-50/50 border-amber-500 text-slate-900 font-bold ring-1 ring-amber-400'
                                : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-white'
                            }`}
                          >
                            <span className="text-xl">📝</span>
                            <div>
                              <div className="font-bold text-xs">กล่องภาพพร้อมข้อความ</div>
                              <div className="text-[10px] text-slate-500 font-normal">กล่องภาพด้านซ้าย พร้อมหัวข้อ คำบรรยาย และ 3 ไฮไลต์</div>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleUpdateSlideField(activeSlideIndex, 'layoutMode', 'FULL_IMAGE')}
                            className={`p-3 rounded-xl border text-left transition flex items-center gap-3 active:scale-95 duration-150 ${
                              curSlide.layoutMode === 'FULL_IMAGE'
                                ? 'bg-amber-50/50 border-amber-500 text-slate-900 font-bold ring-1 ring-amber-400'
                                : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-white'
                            }`}
                          >
                            <span className="text-xl">🖼️</span>
                            <div>
                              <div className="font-bold text-xs">ภาพโปสเตอร์เต็มกรอบ</div>
                              <div className="text-[10px] text-slate-500 font-normal">แสดงภาพแบนเนอร์เต็มพื้นที่ ไม่มีกล่องข้อความบดบัง</div>
                            </div>
                          </button>
                        </div>
                      </div>

                      {/* Image / Poster for this slide */}
                      <div className="md:col-span-2 p-3 bg-white rounded-xl border border-slate-200/80 flex flex-col sm:flex-row items-start sm:items-center gap-4">
                        {curSlide.imageUrl ? (
                          <div className="relative group flex-shrink-0">
                            <img
                              src={curSlide.imageUrl}
                              alt="Slide Poster"
                              className="w-24 h-24 rounded-xl object-contain border border-amber-300 bg-slate-900 p-1"
                            />
                            <button
                              type="button"
                              onClick={() => handleUpdateSlideField(activeSlideIndex, 'imageUrl', '')}
                              className="absolute -top-2 -right-2 w-6 h-6 bg-rose-600 text-white rounded-full flex items-center justify-center text-xs font-bold shadow transition active:scale-95"
                              title="ลบภาพสไลด์นี้"
                              aria-label="ลบรูปภาพสไลด์"
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <div className="w-24 h-24 rounded-xl bg-slate-100 border border-slate-200 flex flex-col items-center justify-center text-slate-400 text-center p-2 flex-shrink-0">
                            <ImageIcon className="w-6 h-6 mb-1 text-slate-300" />
                            <span className="text-[9px]">ใช้โลโก้ร้านแทน</span>
                          </div>
                        )}

                        <div className="space-y-1.5 flex-1 w-full text-xs">
                          <div className="font-bold text-slate-700">
                            {curSlide.layoutMode === 'FULL_IMAGE'
                              ? `รูปภาพโปสเตอร์ของสไลด์ที่ ${activeSlideIndex + 1} (แสดงเต็มกรอบบนจอฝั่งลูกค้า)`
                              : `รูปภาพประกอบสไลด์ที่ ${activeSlideIndex + 1}`}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 active:scale-95 text-white font-bold rounded-xl text-xs cursor-pointer inline-flex items-center gap-1.5 shadow-sm transition">
                              <Upload className="w-3.5 h-3.5" />
                              <span>{curSlide.layoutMode === 'FULL_IMAGE' ? 'อัปโหลดภาพโปสเตอร์เต็มกรอบ (PNG, JPG)' : 'อัปโหลดภาพสำหรับสไลด์นี้ (PNG, JPG)'}</span>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={e => handleSlideImageUpload(activeSlideIndex, e)}
                                className="hidden"
                              />
                            </label>
                            {curSlide.imageUrl && (
                              <button
                                type="button"
                                onClick={() => handleUpdateSlideField(activeSlideIndex, 'imageUrl', '')}
                                className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-600 rounded-xl text-xs font-semibold transition"
                              >
                                ใช้โลโก้เริ่มต้น
                              </button>
                            )}
                          </div>
                          <input
                            type="text"
                            value={curSlide.imageUrl || ''}
                            onChange={e => handleUpdateSlideField(activeSlideIndex, 'imageUrl', e.target.value)}
                            placeholder="หรือวางลิงก์รูปภาพ เช่น https://..."
                            className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:bg-white focus:ring-1 focus:ring-amber-500 outline-none"
                          />
                        </div>
                      </div>

                      {curSlide.layoutMode === 'FULL_IMAGE' && (
                        <div className="md:col-span-2 p-3 bg-amber-50/60 rounded-xl border border-amber-200/80 text-amber-900 text-xs flex items-center gap-2">
                          <span>💡</span>
                          <span>
                            <b>โหมดภาพโปสเตอร์เต็มกรอบ:</b> ระบบจะดึงรูปภาพด้านบนไปขยายแสดงเต็มกรอบสวยงามบนจอที่ 2 โดยไม่ต้องมีกรอบข้อความมาบดบัง
                          </span>
                        </div>
                      )}

                      {/* Tag & Badge Color */}
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          ข้อความป้ายหัวเรื่อง
                        </label>
                        <input
                          type="text"
                          value={curSlide.tag}
                          onChange={e => handleUpdateSlideField(activeSlideIndex, 'tag', e.target.value)}
                          placeholder="เช่น HAUTE COUTURE SERVICES • งานสั่งตัด"
                          className="w-full p-2.5 bg-white border border-slate-200 rounded-xl font-bold text-xs text-slate-900 focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          สีป้ายหัวเรื่อง
                        </label>
                        <select
                          value={curSlide.badgeColor || 'AMBER'}
                          onChange={e => handleUpdateSlideField(activeSlideIndex, 'badgeColor', e.target.value)}
                          className="w-full p-2.5 bg-white border border-slate-200 rounded-xl font-bold text-xs text-slate-800 focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none"
                        >
                          <option value="AMBER">ทองอำพัน (Amber Gold)</option>
                          <option value="PURPLE">ม่วงหรูหรา (Haute Purple)</option>
                          <option value="EMERALD">เขียวมรกต (Emerald Green)</option>
                          <option value="SKY">ฟ้าสดใส (Sky Blue)</option>
                          <option value="ROSE">ชมพูกุหลาบ (Rose Red)</option>
                        </select>
                      </div>

                      {/* Title */}
                      <div className="md:col-span-2">
                        <label className="block font-bold text-slate-700 mb-1">
                          หัวข้อหลักของสไลด์
                        </label>
                        <input
                          type="text"
                          value={curSlide.title}
                          onChange={e => handleUpdateSlideField(activeSlideIndex, 'title', e.target.value)}
                          placeholder="เช่น บริการสั่งตัดเย็บ & สกรีนสั่งผลิตพิเศษ"
                          className="w-full p-2.5 bg-white border border-slate-200 rounded-xl font-bold text-sm text-slate-900 focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none"
                        />
                      </div>

                      {/* Subtitle */}
                      <div className="md:col-span-2">
                        <label className="block font-bold text-slate-700 mb-1">
                          คำโปรยรอง
                        </label>
                        <input
                          type="text"
                          value={curSlide.subtitle}
                          onChange={e => handleUpdateSlideField(activeSlideIndex, 'subtitle', e.target.value)}
                          placeholder="เช่น รับทำเสื้อทีม ลายปักประณีต และของที่ระลึกองค์กร วางมัดจำเพียง 50%"
                          className="w-full p-2.5 bg-white border border-slate-200 rounded-xl font-medium text-xs text-amber-900 focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none"
                        />
                      </div>

                      {/* Description */}
                      <div className="md:col-span-2">
                        <label className="block font-bold text-slate-700 mb-1">
                          คำอธิบายรายละเอียด
                        </label>
                        <textarea
                          rows={2}
                          value={curSlide.description}
                          onChange={e => handleUpdateSlideField(activeSlideIndex, 'description', e.target.value)}
                          placeholder="คำอธิบายเพิ่มเติมเกี่ยวกับสินค้าหรือบริการที่จะแสดงให้ลูกค้าอ่าน..."
                          className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none"
                        />
                      </div>

                      {/* 3 Highlights */}
                      <div className="md:col-span-2 space-y-2">
                        <label className="block font-bold text-slate-700 text-xs">
                          จุดเด่น 3 ข้อด้านล่าง
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            type="text"
                            value={curSlide.highlight1 || ''}
                            onChange={e => handleUpdateSlideField(activeSlideIndex, 'highlight1', e.target.value)}
                            placeholder="เช่น ✂️ งานปักตราสัญลักษณ์"
                            className="p-2 bg-white border border-slate-200 rounded-xl text-xs focus:ring-1 focus:ring-amber-500 outline-none"
                          />
                          <input
                            type="text"
                            value={curSlide.highlight2 || ''}
                            onChange={e => handleUpdateSlideField(activeSlideIndex, 'highlight2', e.target.value)}
                            placeholder="เช่น 📜 ใบสั่งผลิตและใบรับมัดจำดิจิทัล"
                            className="p-2 bg-white border border-slate-200 rounded-xl text-xs focus:ring-1 focus:ring-amber-500 outline-none"
                          />
                          <input
                            type="text"
                            value={curSlide.highlight3 || ''}
                            onChange={e => handleUpdateSlideField(activeSlideIndex, 'highlight3', e.target.value)}
                            placeholder="เช่น 🏪 นัดรับสินค้าที่หน้าร้านเรือนโคราช"
                            className="p-2 bg-white border border-slate-200 rounded-xl text-xs focus:ring-1 focus:ring-amber-500 outline-none"
                          />
                        </div>
                      </div>

                      {/* Delete Slide Button */}
                      {slides.length > 1 && (
                        <div className="md:col-span-2 pt-2 flex justify-end">
                          <button
                            type="button"
                            onClick={() => handleDeleteSlide(activeSlideIndex)}
                            className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 active:scale-95 text-rose-700 rounded-xl text-xs font-bold border border-rose-200 flex items-center gap-1 transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>ลบสไลด์นี้ออก</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>

        {/* Section 3: VAT & Tax Invoices */}
        <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs space-y-4">
          <div className="flex items-center space-x-2 border-b border-slate-100 pb-3">
            <Percent className="w-4 h-4 text-amber-600" />
            <h2 className="text-sm font-bold text-slate-900">
              ระบบภาษีมูลค่าเพิ่มและใบกำกับภาษี
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block font-bold text-slate-700 mb-1">รูปแบบการคิดภาษี VAT</label>
              <select
                value={settings.vatType}
                onChange={e => setSettings({ ...settings, vatType: e.target.value as any })}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 focus:bg-white focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none"
              >
                <option value="NONE">ไม่คิดภาษีมูลค่าเพิ่ม (Non-VAT)</option>
                <option value="INCLUSIVE">รวมภาษีในราคาสินค้าแล้ว (Inclusive VAT 7%)</option>
                <option value="EXCLUSIVE">คิดภาษีแยกเพิ่มต่างหาก (Exclusive VAT +7%)</option>
              </select>
              <span className="text-[11px] text-slate-400 mt-1 block">
                ร้านค้าทั่วไปมักใช้ "รวมในราคาแล้ว" เพื่อให้ราคาป้ายตรงกับที่ลูกค้าจ่ายจริง
              </span>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">อัตราภาษีมูลค่าเพิ่ม (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={settings.vatRate}
                onChange={e => setSettings({ ...settings, vatRate: parseFloat(e.target.value) || 0 })}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums font-bold text-slate-900 focus:bg-white focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">หัวเอกสารใบกำกับภาษี</label>
              <input
                type="text"
                value={settings.taxInvoiceTitle}
                onChange={e => setSettings({ ...settings, taxInvoiceTitle: e.target.value })}
                placeholder="เช่น ใบกำกับภาษี / ใบเสร็จรับเงิน (ต้นฉบับ)"
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:bg-white focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none"
              />
            </div>
          </div>
        </div>

        {/* Section 4: PromptPay Settings (For Customer Screen QR) */}
        <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs space-y-4">
          <div className="flex items-center space-x-2 border-b border-slate-100 pb-3">
            <QrCode className="w-4 h-4 text-emerald-600" />
            <h2 className="text-sm font-bold text-slate-900">
              การชำระเงิน พร้อมเพย์ QR และเครื่องพิมพ์สลิป
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                หมายเลข PromptPay (เบอร์มือถือ หรือเลขประจำตัวผู้เสียภาษี 13 หลัก)
              </label>
              <input
                type="text"
                value={settings.promptPayId}
                onChange={e => setSettings({ ...settings, promptPayId: e.target.value })}
                placeholder="เช่น 0819998888 หรือ 0305566001234"
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums font-bold text-emerald-700 text-sm focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none"
              />
              <span className="text-[11px] text-slate-400 mt-1 block">
                ระบบจะนำเลขนี้ไปคำนวณสร้าง QR Code พร้อมราคาสุทธิขึ้นจอฝั่งลูกค้าทันที
              </span>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">ขนาดกระดาษเครื่องพิมพ์สลิปความร้อน</label>
              <div className="flex gap-2">
                <select
                  value={settings.printerPaperWidth}
                  onChange={e => {
                    const w = e.target.value as any;
                    setSettings({ ...settings, printerPaperWidth: w });
                    ThermalPrinterService.setStoredPaperWidth(w);
                  }}
                  className="flex-1 p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:bg-white focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none"
                >
                  <option value="80mm">80 มม. (มาตรฐานเครื่องพิมพ์สลิปหน้ากว้าง - EasyPrint / Epson / POS-80)</option>
                  <option value="58mm">58 มม. (เครื่องพิมพ์สลิปพกพา - Xprinter / POS-58)</option>
                </select>
                <button
                  type="button"
                  onClick={handleTestPrintSlip}
                  className="px-3.5 py-2.5 bg-slate-900 hover:bg-slate-800 active:scale-95 text-amber-400 font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-sm transition flex-shrink-0"
                  title="ทดสอบสั่งพิมพ์สลิปจริงไปยังเครื่องพิมพ์ เพื่อตรวจเช็คความกว้างและการตัดกระดาษ"
                >
                  <Printer className="w-4 h-4 text-amber-400" />
                  <span>พิมพ์สลิปทดสอบ</span>
                </button>
              </div>
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-[11px] text-slate-600 mt-2 leading-relaxed">
                <strong className="text-slate-800">คำแนะนำตั้งค่าเครื่องพิมพ์ (Print Preview):</strong>
                <ul className="list-disc list-inside mt-0.5 space-y-0.5 font-medium">
                  <li><strong>Margins:</strong> เลือก "ไม่มี" (None) เสมอ เพื่อไม่ให้สลิปตกขอบ</li>
                  <li><strong>Headers and footers:</strong> เอาติ๊กถูกออก เพื่อไม่ให้มีวันที่หรือลิงก์เว็บไซต์ติดมา</li>
                  <li><strong>Scale:</strong> เลือก "100%" (หรือพอดีหน้ากระดาษ)</li>
                </ul>
              </div>
            </div>

            {/* Auto Print Receipt Option */}
            <div className="md:col-span-2 p-3.5 bg-slate-50/70 rounded-xl border border-slate-200/70 flex items-center justify-between">
              <div>
                <div className="font-bold text-slate-800 text-xs flex items-center gap-2">
                  <span>พิมพ์สลิปใบเสร็จอัตโนมัติทันทีเมื่อยืนยันชำระเงิน</span>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                    settings.autoPrintReceiptOnComplete ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                  }`}>
                    {settings.autoPrintReceiptOnComplete ? 'เปิดใช้งาน' : 'ปิด'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  เมื่อเปิด: หลังยืนยันการชำระเงินระบบจะส่งพิมพ์สลิปทันทีโดยไม่ต้องกดยืนยันซ้ำ
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer flex-shrink-0 ml-4">
                <input
                  type="checkbox"
                  checked={settings.autoPrintReceiptOnComplete ?? false}
                  onChange={e => setSettings({ ...settings, autoPrintReceiptOnComplete: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-600"></div>
              </label>
            </div>
          </div>
        </div>

        {/* Section 5: Receipt Customization */}
        <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs space-y-4">
          <div className="flex items-center space-x-2 border-b border-slate-100 pb-3">
            <Receipt className="w-4 h-4 text-amber-600" />
            <h2 className="text-sm font-bold text-slate-900">ข้อความหัวและท้ายใบเสร็จ</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-bold text-slate-700 mb-1">ข้อความส่วนหัวใบเสร็จ</label>
              <textarea
                rows={3}
                value={settings.receiptHeader}
                onChange={e => setSettings({ ...settings, receiptHeader: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">ข้อความส่วนท้ายใบเสร็จ (เงื่อนไขและนโยบายเปลี่ยนสินค้า)</label>
              <textarea
                rows={3}
                value={settings.receiptFooter}
                onChange={e => setSettings({ ...settings, receiptFooter: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none"
              />
            </div>
          </div>
        </div>

        {/* Section 6: Owner Identity & PIN */}
        <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs space-y-4">
          <div className="flex items-center space-x-2 border-b border-slate-100 pb-3">
            <Shield className="w-4 h-4 text-amber-600" />
            <h2 className="text-sm font-bold text-slate-900">
              บัญชีแอดมินเจ้าของร้าน
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-bold text-slate-700 mb-1">ชื่อเจ้าของร้าน (แสดงในระบบ)</label>
              <input
                type="text"
                value={ownerName}
                onChange={e => setOwnerName(e.target.value)}
                placeholder="เช่น คุณนพดล (เจ้าของร้าน)"
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 focus:bg-white focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">รหัส PIN แอดมินหลัก (4-12 ตัวอักษร/ตัวเลข)</label>
              <div className="relative">
                <input
                  type={showOwnerPin ? 'text' : 'password'}
                  maxLength={12}
                  value={ownerPin}
                  onChange={e => setOwnerPin(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums text-center text-sm font-bold tracking-widest pr-10 focus:bg-white focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowOwnerPin(!showOwnerPin)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label={showOwnerPin ? 'ซ่อนรหัส PIN' : 'แสดงรหัส PIN'}
                >
                  {showOwnerPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <span className="text-[11px] text-slate-400 mt-1 block">
                รหัสนี้ใช้สลับเข้าสิทธิ์เจ้าของร้าน อนุมัติยกเลิกบิล และยืนยันการตั้งค่าขั้นสูง
              </span>
            </div>
          </div>
        </div>

        {/* Save Button */}
        <div className="flex justify-end">
          <button
            type="submit"
            className={`px-7 py-3 text-white font-bold rounded-xl text-xs shadow-md flex items-center gap-2 transition duration-200 ${
              saveSuccess 
                ? 'bg-emerald-600 ring-2 ring-emerald-300' 
                : 'bg-amber-600 hover:bg-amber-700 active:scale-95'
            }`}
          >
            {saveSuccess ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-white animate-bounce" />
                <span>บันทึกการตั้งค่าสำเร็จ</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                <span>บันทึกการตั้งค่าทั้งหมด</span>
              </>
            )}
          </button>
        </div>
      </form>

      {/* Section 7: Staff & Role Management */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center space-x-2">
            <UserCheck className="w-4 h-4 text-emerald-600" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                รายชื่อพนักงานและการจัดการสิทธิ์
              </h2>
              <p className="text-[11px] text-slate-400">
                เพิ่มพนักงาน กำหนดหน้าที่ (แคชเชียร์หน้าร้าน หรือผู้ดูแลสต็อก) พร้อมรหัส PIN ประจำตัว
              </p>
            </div>
          </div>
          <button
            onClick={() => setIsStaffModalOpen(true)}
            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-xl text-xs font-bold flex items-center gap-1 shadow-sm transition"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>เพิ่มพนักงาน</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
          {users
            .filter(u => u.pin !== ownerPin)
            .map(staff => (
              <div
                key={staff.id}
                className="p-3.5 bg-slate-50/70 rounded-xl border border-slate-200/70 flex items-center justify-between"
              >
                <div>
                  <div className="font-bold text-xs text-slate-800 flex items-center gap-1.5">
                    <span>{staff.name}</span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                      staff.role === 'INVENTORY'
                        ? 'bg-amber-100 text-amber-900 border border-amber-300'
                        : staff.role === 'OWNER'
                        ? 'bg-purple-100 text-purple-900 border border-purple-300'
                        : 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                    }`}>
                      {staff.role === 'INVENTORY' ? '📦 สต็อกสินค้า' : staff.role === 'OWNER' ? '👑 แอดมิน' : '🛒 แคชเชียร์'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">PIN: •••• ({staff.pin})</div>
                </div>
                <button
                  onClick={() => handleDeleteStaff(staff.id)}
                  className="p-1 text-slate-400 hover:text-rose-600 rounded transition active:scale-95"
                  title="ลบพนักงาน"
                  aria-label={`ลบพนักงาน ${staff.name}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
        </div>
      </div>

      {/* Section 8: Data Storage Location & Full Backup */}
      <div className="bg-slate-950 text-white rounded-2xl p-6 shadow-sm space-y-4 border border-slate-800">
        <div className="flex items-center space-x-2 border-b border-slate-800 pb-3">
          <Database className="w-4 h-4 text-amber-400" />
          <h2 className="text-sm font-bold text-white">
            การสำรองและกู้คืนข้อมูล
          </h2>
        </div>

        <p className="text-xs text-slate-400 leading-relaxed">
          ระบบทำงานแบบ <b>Offline-First</b> บันทึกข้อมูลทั้งหมด (ยอดขาย, สต็อก, ลูกค้าสมาชิก, กะแคชเชียร์) ไว้ในเบราว์เซอร์อย่างปลอดภัย 100% สามารถสำรองข้อมูล (Backup) ออกมาเป็นไฟล์ JSON ได้ตลอดเวลา
        </p>

        {/* Database Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-1">
          <div className="p-3 bg-slate-900 rounded-xl text-center border border-slate-800/80">
            <span className="text-[10px] text-slate-400 uppercase tracking-wider">ยอดขายในระบบ</span>
            <div className="text-lg font-bold font-mono tabular-nums text-emerald-400 mt-0.5">{dbStats.orders} บิล</div>
          </div>
          <div className="p-3 bg-slate-900 rounded-xl text-center border border-slate-800/80">
            <span className="text-[10px] text-slate-400 uppercase tracking-wider">สมาชิกสะสมแต้ม</span>
            <div className="text-lg font-bold font-mono tabular-nums text-sky-400 mt-0.5">{dbStats.customers} คน</div>
          </div>
          <div className="p-3 bg-slate-900 rounded-xl text-center border border-slate-800/80">
            <span className="text-[10px] text-slate-400 uppercase tracking-wider">ตัวเลือกในคลัง</span>
            <div className="text-lg font-bold font-mono tabular-nums text-amber-400 mt-0.5">{dbStats.variants} รายการ</div>
          </div>
          <div className="p-3 bg-slate-900 rounded-xl text-center border border-slate-800/80">
            <span className="text-[10px] text-slate-400 uppercase tracking-wider">บันทึกกะพนักงาน</span>
            <div className="text-lg font-bold font-mono tabular-nums text-purple-400 mt-0.5">{dbStats.shifts} กะ</div>
          </div>
        </div>

        {/* Backup Actions */}
        <div className="flex flex-wrap gap-2.5 pt-1">
          <button
            onClick={handleExportBackup}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-sm transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>ดาวน์โหลดไฟล์สำรองข้อมูล (Full Backup JSON)</span>
          </button>

          <label className="px-4 py-2 bg-slate-900 hover:bg-slate-800 active:scale-95 text-slate-200 border border-slate-750 font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer transition">
            <Upload className="w-3.5 h-3.5" />
            <span>กู้คืนข้อมูลจากไฟล์ JSON</span>
            <input
              type="file"
              accept=".json"
              onChange={handleImportBackup}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {/* Section 9: DANGER ZONE - Factory Reset before Grand Opening */}
      <div className="bg-rose-50/60 border border-rose-200/80 rounded-2xl p-6 shadow-xs space-y-4">
        <div className="flex items-center space-x-2 border-b border-rose-200/70 pb-3">
          <AlertTriangle className="w-4 h-4 text-rose-600" />
          <div>
            <h2 className="text-sm font-bold text-rose-900">
              ล้างข้อมูลทดสอบเพื่อเปิดร้านจริง
            </h2>
            <p className="text-[11px] text-rose-600">
              ใช้สำหรับล้างยอดขายและประวัติกะที่เกิดจากการทดสอบ ก่อนนำระบบไปเปิดใช้งานจริงหน้าร้าน
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="text-xs text-rose-800 leading-relaxed max-w-xl">
            เมื่อกดล้างข้อมูล ระบบจะลบเฉพาะ <b>ยอดขาย (Orders)</b> และ <b>บันทึกกะ (Shifts)</b> ทั้งหมด<br />
            ✨ <b>สิ่งที่ไม่หาย:</b> สินค้าในคลัง (Products/Variants), ข้อมูลร้าน, รายชื่อพนักงาน และรายชื่อสมาชิก
          </div>

          <button
            type="button"
            onClick={() => setIsResetModalOpen(true)}
            className="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 active:scale-95 text-white font-bold rounded-xl text-xs flex items-center gap-2 shadow-sm transition flex-shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>ล้างยอดขายและกะเพื่อเปิดร้านจริง</span>
          </button>
        </div>
      </div>

      {/* Modal: Add Staff with Role */}
      {isStaffModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4">
            <h3 className="font-bold text-base text-slate-800 flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-emerald-600" />
              <span>เพิ่มพนักงาน & กำหนดหน้าที่รับผิดชอบ</span>
            </h3>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">หน้าที่รับผิดชอบ / สิทธิ์การใช้งาน *</label>
              <select
                value={newStaffRole}
                onChange={e => setNewStaffRole(e.target.value as UserRole)}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold"
              >
                <option value="CASHIER">🛒 พนักงานแคชเชียร์ / หน้าร้าน (POS + กะ)</option>
                <option value="INVENTORY">📦 เจ้าหน้าที่สต็อกสินค้า (จัดการสต็อก + ฝากขาย + โอนย้าย)</option>
                <option value="OWNER">👑 แอดมิน / ผู้ช่วยผู้จัดการ (เข้าได้ทุกเมนู)</option>
              </select>
              <span className="text-[10px] text-slate-500 mt-1 block">
                {newStaffRole === 'INVENTORY'
                  ? '✓ ดูแลและลงข้อมูลเฉพาะคลังสินค้าและสต็อก ไม่สามารถคิดเงินขายหน้าร้านได้'
                  : newStaffRole === 'CASHIER'
                  ? '✓ คิดเงินหน้าร้าน POS และเปิด-ปิดกะพนักงาน'
                  : '✓ มีสิทธิ์ดูแลทุกเมนูของร้าน'}
              </span>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">ชื่อพนักงาน *</label>
              <input
                type="text"
                value={newStaffName}
                onChange={e => setNewStaffName(e.target.value)}
                placeholder="เช่น น้องสมชาย (สต็อก) หรือ น้องมุก (แคชเชียร์)"
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">รหัส PIN ประจำตัว (4-12 ตัวเลข) *</label>
              <input
                type="text"
                maxLength={12}
                value={newStaffPin}
                onChange={e => setNewStaffPin(e.target.value)}
                placeholder="เช่น 7788"
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono text-center font-bold text-sm tracking-widest"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsStaffModalOpen(false)}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handleAddStaff}
                className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow"
              >
                บันทึกพนักงาน
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Factory Reset Confirmation */}
      {isResetModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4 border-2 border-rose-500">
            <div className="flex items-center space-x-3 text-rose-600 pb-2 border-b border-rose-100">
              <AlertTriangle className="w-7 h-7 flex-shrink-0" />
              <div>
                <h3 className="font-extrabold text-base text-slate-900">
                  ยืนยันการล้างข้อมูลทดสอบ (Factory Reset)
                </h3>
                <p className="text-xs text-rose-600">
                  การกระทำนี้จะล้างประวัติการขายและกะทั้งหมดเพื่อเตรียมเปิดร้านจริง
                </p>
              </div>
            </div>

            <div className="bg-rose-50 p-3.5 rounded-xl text-xs text-rose-800 space-y-2">
              <p className="font-bold text-rose-950">เลือกส่วนของข้อมูลที่ต้องการล้าง:</p>
              
              <div className="space-y-1.5 pl-1">
                <label className="flex items-center gap-2 cursor-pointer font-bold text-rose-900">
                  <input
                    type="checkbox"
                    checked={resetOrders}
                    onChange={e => setResetOrders(e.target.checked)}
                    className="rounded text-rose-600 focus:ring-rose-500 w-4 h-4"
                  />
                  <span>บิลการขายทดสอบทั้งหมด ({dbStats.orders} บิล)</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer font-bold text-rose-900">
                  <input
                    type="checkbox"
                    checked={resetShifts}
                    onChange={e => setResetShifts(e.target.checked)}
                    className="rounded text-rose-600 focus:ring-rose-500 w-4 h-4"
                  />
                  <span>บันทึกเปิด-ปิดกะพนักงานทั้งหมด ({dbStats.shifts} กะ)</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer font-bold text-purple-900">
                  <input
                    type="checkbox"
                    checked={resetCustomOrders}
                    onChange={e => setResetCustomOrders(e.target.checked)}
                    className="rounded text-purple-600 focus:ring-purple-500 w-4 h-4"
                  />
                  <span>✂️ ใบสั่งผลิต & เงินมัดจำทดสอบ ({dbStats.customOrders} รายการ)</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer font-bold text-teal-900">
                  <input
                    type="checkbox"
                    checked={resetTransfers}
                    onChange={e => setResetTransfers(e.target.checked)}
                    className="rounded text-teal-600 focus:ring-teal-500 w-4 h-4"
                  />
                  <span>🚚 ประวัติการโอนย้ายสต็อกทดสอบ ({dbStats.transfers} ใบ)</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer font-bold text-amber-900">
                  <input
                    type="checkbox"
                    checked={resetCustomers}
                    onChange={e => setResetCustomers(e.target.checked)}
                    className="rounded text-amber-600 focus:ring-amber-500 w-4 h-4"
                  />
                  <span>👥 รายชื่อสมาชิกที่ทดลองสมัคร ({dbStats.customers} คน)</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer font-bold text-indigo-900 pt-1 border-t border-rose-200">
                  <input
                    type="checkbox"
                    checked={resetCloud}
                    onChange={e => setResetCloud(e.target.checked)}
                    className="rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4"
                  />
                  <span>☁️ ล้างข้อมูลทดสอบส่วนที่เลือกบน Cloud (Supabase) ด้วย</span>
                </label>
              </div>

              <p className="pt-1.5 text-[11px] text-slate-600 border-t border-rose-200">
                ✨ ข้อมูลสินค้าในคลัง ({dbStats.variants} รายการ) และบัญชีพนักงานจะ <b>ยังคงอยู่ครบถ้วน ไม่ถูกลบ</b>
              </p>
            </div>

            {resetError && (
              <div className="p-2.5 bg-rose-100 text-rose-800 rounded-xl text-xs font-bold text-center">
                {resetError}
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  1. ใส่รหัส PIN แอดมินเจ้าของร้านเพื่อยืนยันสิทธิ์
                </label>
                <input
                  type="password"
                  value={resetPin}
                  onChange={e => setResetPin(e.target.value)}
                  placeholder="รหัส PIN แอดมิน"
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono text-center font-bold tracking-widest text-sm"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  2. พิมพ์คำว่า <span className="font-mono text-rose-600 font-black">RESET</span> เพื่อยืนยัน
                </label>
                <input
                  type="text"
                  value={resetConfirmWord}
                  onChange={e => setResetConfirmWord(e.target.value)}
                  placeholder="RESET"
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono text-center font-bold tracking-widest text-rose-700 text-sm"
                />
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setIsResetModalOpen(false);
                  setResetPin('');
                  setResetConfirmWord('');
                  setResetError('');
                }}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handlePerformReset}
                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shadow-lg"
              >
                ยืนยันล้างข้อมูล
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
