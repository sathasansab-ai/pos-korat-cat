// src/pages/ShiftPage.tsx
import React, { useState, useEffect } from 'react';
import { Clock, Banknote, ShieldAlert, CheckCircle2, History, AlertTriangle, QrCode, Printer, Calculator, RefreshCw } from 'lucide-react';
import { db } from '../db';
import type { Shift, UserAccount, Order, ProductExchangeRecord } from '../types';
import { CloudSync } from '../services/cloudSync';
import { ThermalPrinterService } from '../services/thermalPrinter';
import { PartTimeAttendanceModal } from '../components/PartTimeAttendanceModal';

interface ShiftComputedSummary {
  cashSales: number;
  promptPaySales: number;
  onlineSales: number;
  onlineCount: number;
  txCount: number;
  exchangeCount: number;
  exchangeNetDiff: number;
  soldItems: { productName: string; sku: string; qty: number; totalRevenue: number }[];
}

/**
 * สูตรคำนวณยอดขายและรายการสินค้าของกะจากบิลจริง (Single Source of Truth)
 * จับคู่ทั้งจาก shiftId และช่วงเวลาเปิด-ปิดกะ [startTime, endTime] (ยกเว้นบิลลงย้อนหลัง BKD-)
 * เพื่อไม่ให้ยอดเงินบนใบสรุปกะเป็น ฿0 เมื่อ shiftId ไม่ตรงหรือกดปิดกะเร็ว
 */
function calculateShiftSummary(
  shift: Shift,
  allOrders: Order[],
  allExchanges: ProductExchangeRecord[]
): ShiftComputedSummary {
  const start = new Date(shift.startTime).getTime();
  const end = shift.endTime ? new Date(shift.endTime).getTime() : Date.now();

  const shiftOrders = allOrders.filter(o => {
    if (o.status !== 'COMPLETED') return false;
    if (o.shiftId && o.shiftId === shift.id) return true;
    const isBackdated = Boolean(
      o.isBackdated ||
      (o.localOrderId && o.localOrderId.startsWith('BKD-')) ||
      (o.shiftId && o.shiftId.startsWith('SHIFT-BACKDATED-'))
    );
    if (isBackdated) return false;
    const t = new Date(o.timestamp).getTime();
    return t >= start && t <= end;
  });

  const shiftExchanges = allExchanges.filter(ex => {
    if (ex.shiftId && ex.shiftId === shift.id) return true;
    const t = new Date(ex.timestamp).getTime();
    return t >= start && t <= end;
  });

  let cash = 0;
  let promptpay = 0;
  let onlineSales = 0;
  let onlineCount = 0;
  const itemMap = new Map<string, { productName: string; sku: string; qty: number; totalRevenue: number }>();

  shiftOrders.forEach(o => {
    const isOnline = Boolean(o.salesChannel && o.salesChannel !== 'STORE_FRONT');
    if (isOnline) {
      onlineSales += (o.netTotal || 0);
      onlineCount += 1;
    } else if (o.payments && o.payments.length > 0) {
      o.payments.forEach(p => {
        if (p.method === 'CASH') cash += (p.amount || 0);
        else promptpay += (p.amount || 0);
      });
    } else if ((o.netTotal || 0) > 0) {
      if ((o.cashReceived || 0) > 0) cash += (o.netTotal || 0);
      else promptpay += (o.netTotal || 0);
    }

    (o.items || []).forEach(it => {
      const key = it.variantId || it.sku || it.productName;
      const prev = itemMap.get(key) || { productName: it.productName, sku: it.sku || '', qty: 0, totalRevenue: 0 };
      prev.qty += it.qty;
      prev.totalRevenue += it.lineTotal !== undefined ? it.lineTotal : (it.unitPrice * it.qty);
      itemMap.set(key, prev);
    });
  });

  let exchangeNetDiff = 0;
  shiftExchanges.forEach(ex => {
    exchangeNetDiff += (ex.priceDifference || 0);
    if (ex.priceDifference > 0) {
      if (ex.paymentMethod === 'CASH') cash += ex.priceDifference;
      else promptpay += ex.priceDifference;
    } else if (ex.priceDifference < 0) {
      if (ex.paymentMethod === 'PROMPTPAY') promptpay += ex.priceDifference;
      else cash += ex.priceDifference;
    }

    ex.returnedItems?.forEach(ret => {
      const key = ret.variantId || ret.sku || ret.productName;
      const prev = itemMap.get(key) || { productName: ret.productName, sku: ret.sku || '', qty: 0, totalRevenue: 0 };
      prev.qty = Math.max(0, prev.qty - ret.qty);
      prev.totalRevenue = Math.max(0, prev.totalRevenue - (ret.unitPrice * ret.qty));
      itemMap.set(key, prev);
    });
    ex.newItems?.forEach(newItem => {
      const key = newItem.variantId || newItem.sku || newItem.productName;
      const prev = itemMap.get(key) || { productName: newItem.productName, sku: newItem.sku || '', qty: 0, totalRevenue: 0 };
      prev.qty += newItem.qty;
      prev.totalRevenue += newItem.unitPrice * newItem.qty;
      itemMap.set(key, prev);
    });
  });

  return {
    cashSales: cash,
    promptPaySales: promptpay,
    onlineSales,
    onlineCount,
    txCount: shiftOrders.length + shiftExchanges.length,
    exchangeCount: shiftExchanges.length,
    exchangeNetDiff,
    soldItems: Array.from(itemMap.values()).filter(it => it.qty > 0)
  };
}

function formatShiftDuration(startTime: string, endTime?: string): string {
  const s = new Date(startTime).getTime();
  const e = endTime ? new Date(endTime).getTime() : Date.now();
  const diffMins = Math.max(0, Math.floor((e - s) / 60000));
  const hrs = Math.floor(diffMins / 60);
  const mins = diffMins % 60;
  if (hrs === 0) return `${mins} นาที`;
  return `${hrs} ชม. ${mins} นาที`;
}

interface ShiftPageProps {
  currentUser: UserAccount;
  activeShift: Shift | null;
  onShiftUpdated: () => void;
}

export const ShiftPage: React.FC<ShiftPageProps> = ({
  currentUser,
  activeShift,
  onShiftUpdated
}) => {
  const [startingCash, setStartingCash] = useState<string>('1000');
  const [closingCash, setClosingCash] = useState<string>('');
  const [closingNotes, setClosingNotes] = useState<string>('');
  const [isClosingShift, setIsClosingShift] = useState(false);
  const [printedShift, setPrintedShift] = useState<Shift | null>(null);
  const [isPartTimeModalOpen, setIsPartTimeModalOpen] = useState(false);

  // Live real-time shift stats queried directly from actual orders
  const [liveShift, setLiveShift] = useState<Shift | null>(activeShift);
  const [liveCashSales, setLiveCashSales] = useState(0);
  const [livePromptPaySales, setLivePromptPaySales] = useState(0);
  const [liveOnlineSales, setLiveOnlineSales] = useState(0);
  const [liveOnlineCount, setLiveOnlineCount] = useState(0);
  const [liveTxCount, setLiveTxCount] = useState(0);
  const [pastShifts, setPastShifts] = useState<Shift[]>([]);
  const [allOpenShifts, setAllOpenShifts] = useState<Shift[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [liveSoldItems, setLiveSoldItems] = useState<{ productName: string; sku: string; qty: number; totalRevenue: number }[]>([]);
  const [printedShiftItems, setPrintedShiftItems] = useState<{ productName: string; sku: string; qty: number; totalRevenue: number }[]>([]);
  const [printedShiftCashSales, setPrintedShiftCashSales] = useState<number | null>(null);
  const [printedShiftPromptPaySales, setPrintedShiftPromptPaySales] = useState<number | null>(null);
  const [printedShiftOnlineSales, setPrintedShiftOnlineSales] = useState(0);
  const [printedShiftOnlineCount, setPrintedShiftOnlineCount] = useState(0);
  const [printedShiftExchangeCount, setPrintedShiftExchangeCount] = useState(0);
  const [printedShiftExchangeNetDiff, setPrintedShiftExchangeNetDiff] = useState(0);

  // Automatically load exact sales & items for the selected shift when printing/inspecting
  useEffect(() => {
    if (!printedShift) {
      setPrintedShiftItems([]);
      setPrintedShiftCashSales(null);
      setPrintedShiftPromptPaySales(null);
      setPrintedShiftOnlineSales(0);
      setPrintedShiftOnlineCount(0);
      setPrintedShiftExchangeCount(0);
      setPrintedShiftExchangeNetDiff(0);
      return;
    }
    Promise.all([
      db.orders.toArray(),
      db.exchanges.toArray()
    ]).then(([allOrders, allExchanges]) => {
      const stats = calculateShiftSummary(printedShift, allOrders, allExchanges);
      setPrintedShiftItems(stats.soldItems);
      setPrintedShiftCashSales(stats.cashSales);
      setPrintedShiftPromptPaySales(stats.promptPaySales);
      setPrintedShiftOnlineSales(stats.onlineSales);
      setPrintedShiftOnlineCount(stats.onlineCount);
      setPrintedShiftExchangeCount(stats.exchangeCount);
      setPrintedShiftExchangeNetDiff(stats.exchangeNetDiff);

      // ซ่อมยอดกะที่เคยถูกบันทึกเป็น 0 ทั้งที่มีบิลขายจริงในกะ (เช่น กะวันที่ 8/12/2569)
      const savedTotal = (printedShift.totalCashSales || 0) + (printedShift.totalPromptPaySales || 0);
      const actualTotal = stats.cashSales + stats.promptPaySales;
      if (savedTotal === 0 && actualTotal > 0) {
        const expected = printedShift.startingCash + stats.cashSales;
        const actualCash = printedShift.closingCashActual ?? expected;
        const healed: Shift = {
          ...printedShift,
          totalCashSales: stats.cashSales,
          totalPromptPaySales: stats.promptPaySales,
          totalTransactions: stats.txCount,
          closingCashExpected: expected,
          cashDifference: actualCash - expected
        };
        db.shifts.put(healed).then(() => {
          CloudSync.pushShift(healed).catch(() => {});
          setPrintedShift(healed);
        }).catch(() => {});
      }
    });
  }, [printedShift?.id, printedShift?.endTime]);

  const loadPastShifts = async () => {
    const [list, openList, allOrders, allExchanges] = await Promise.all([
      db.shifts.orderBy('startTime').reverse().limit(10).toArray(),
      db.shifts.where({ status: 'OPEN' }).toArray(),
      db.orders.toArray(),
      db.exchanges.toArray()
    ]);

    // Auto-heal any closed shifts whose saved totals were 0 despite having real completed orders in that shift window
    const healedList: Shift[] = [];
    for (const s of list) {
      const savedTotal = (s.totalCashSales || 0) + (s.totalPromptPaySales || 0);
      if (s.status === 'CLOSED' && savedTotal === 0) {
        const stats = calculateShiftSummary(s, allOrders, allExchanges);
        if (stats.cashSales + stats.promptPaySales > 0) {
          const expected = s.startingCash + stats.cashSales;
          const actualCash = s.closingCashActual ?? expected;
          const healed: Shift = {
            ...s,
            totalCashSales: stats.cashSales,
            totalPromptPaySales: stats.promptPaySales,
            totalTransactions: stats.txCount,
            closingCashExpected: expected,
            cashDifference: actualCash - expected
          };
          await db.shifts.put(healed);
          CloudSync.pushShift(healed).catch(() => {});
          healedList.push(healed);
          continue;
        }
      }
      healedList.push(s);
    }

    setPastShifts(healedList);
    setAllOpenShifts(openList);
  };

  const refreshLiveShift = async (syncFromCloud = false) => {
    setIsRefreshing(true);
    try {
      // โหลดจากเครื่องหน้าร้านทันที (0 Egress) — ดึงจาก Cloud เฉพาะเมื่อกดปุ่ม "รีเฟรชยอดเงิน (Cloud)"
      if (syncFromCloud && navigator.onLine) {
        await CloudSync.pullTransactionsOnly(true).catch(() => {});
      }
    } finally {
      setIsRefreshing(false);
    }

    const shift = (await db.shifts.where({ status: 'OPEN' }).last()) || activeShift;
    setLiveShift(shift || null);
    await loadPastShifts();

    if (shift) {
      const [allOrders, allExchanges] = await Promise.all([
        db.orders.toArray(),
        db.exchanges.toArray()
      ]);
      const stats = calculateShiftSummary(shift, allOrders, allExchanges);
      setLiveCashSales(stats.cashSales);
      setLivePromptPaySales(stats.promptPaySales);
      setLiveOnlineSales(stats.onlineSales);
      setLiveOnlineCount(stats.onlineCount);
      setLiveTxCount(stats.txCount);
      setLiveSoldItems(stats.soldItems);
    } else {
      setLiveSoldItems([]);
      setLiveCashSales(0);
      setLivePromptPaySales(0);
      setLiveOnlineSales(0);
      setLiveOnlineCount(0);
      setLiveTxCount(0);
    }
  };

  useEffect(() => {
    refreshLiveShift(false);
  }, [activeShift]);

  // Open Shift
  const handleOpenShift = async () => {
    const floatAmount = parseFloat(startingCash) || 0;
    const newShift: Shift = {
      id: `shift-${Date.now()}`,
      cashierId: currentUser.id,
      cashierName: currentUser.name,
      startTime: new Date().toISOString(),
      startingCash: floatAmount,
      totalCashSales: 0,
      totalPromptPaySales: 0,
      totalCreditSales: 0,
      totalTransactions: 0,
      status: 'OPEN'
    };

    await db.shifts.add(newShift);
    await CloudSync.pushShift(newShift);
    onShiftUpdated();
    refreshLiveShift(false);
  };

  const currentShift = liveShift || activeShift;
  const expectedCashInDrawer = currentShift ? currentShift.startingCash + liveCashSales : 0;
  const countedCash = parseFloat(closingCash) || 0;
  const liveDifference = countedCash - expectedCashInDrawer;

  // Close Shift (คำนวณยอดขายสดจากฐานข้อมูลใหม่ทุกครั้งก่อนบันทึก เพื่อป้องกันยอดเป็น 0 จาก race condition หรือ shiftId คลาดเคลื่อน)
  const handleCloseShift = async () => {
    if (!currentShift) return;

    const endIso = new Date().toISOString();
    const [allOrders, allExchanges] = await Promise.all([
      db.orders.toArray(),
      db.exchanges.toArray()
    ]);
    const finalStats = calculateShiftSummary({ ...currentShift, endTime: endIso }, allOrders, allExchanges);

    const actual = parseFloat(closingCash) || 0;
    const expected = currentShift.startingCash + finalStats.cashSales;
    const diff = actual - expected;

    const updated: Shift = {
      ...currentShift,
      totalCashSales: finalStats.cashSales,
      totalPromptPaySales: finalStats.promptPaySales,
      totalTransactions: finalStats.txCount,
      endTime: endIso,
      closingCashExpected: expected,
      closingCashActual: actual,
      cashDifference: diff,
      notes: closingNotes,
      status: 'CLOSED'
    };

    await db.shifts.update(currentShift.id, updated);
    await CloudSync.pushShift(updated);

    setPrintedShift(updated);
    setIsClosingShift(false);
    setClosingCash('');
    setClosingNotes('');
    onShiftUpdated();
    refreshLiveShift(false);
  };

  const handlePrintSlip = () => {
    const printEl = document.getElementById('printable-shift-handover');
    if (!printEl) {
      window.print();
      return;
    }

    try {
      const existingFrame = document.getElementById('print-shift-iframe');
      if (existingFrame) existingFrame.remove();

      const printFrame = document.createElement('iframe');
      printFrame.id = 'print-shift-iframe';
      printFrame.style.position = 'fixed';
      printFrame.style.right = '0';
      printFrame.style.bottom = '0';
      printFrame.style.width = '0';
      printFrame.style.height = '0';
      printFrame.style.border = '0';
      document.body.appendChild(printFrame);

      const frameDoc = printFrame.contentWindow?.document;
      if (!frameDoc) {
        window.print();
        return;
      }

      const styles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
        .map(el => el.outerHTML)
        .join('\n');

      frameDoc.open();
      frameDoc.write(`
        <!DOCTYPE html>
        <html>
          <head>
            <title>ใบสรุปส่งมอบกะ - ${printedShift?.cashierName || 'Shift'}</title>
            ${styles}
            <style>
              @page { size: A4 portrait; margin: 12mm 15mm; }
              * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
              body { 
                background: #ffffff !important; 
                color: #000000 !important; 
                padding: 10px !important; 
                margin: 0 !important; 
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                display: flex;
                justify-content: center;
              }
              #printable-shift-handover { 
                width: 100% !important; 
                max-width: 520px !important; 
                border: 2px solid #0f172a !important; 
                border-radius: 16px !important; 
                padding: 28px !important; 
                background: #ffffff !important; 
                font-size: 13px !important; 
                line-height: 1.6 !important;
                box-shadow: none !important; 
                margin: 0 auto !important;
              }
              .no-print { display: none !important; }
            </style>
          </head>
          <body>
            ${printEl.outerHTML}
          </body>
        </html>
      `);
      frameDoc.close();

      setTimeout(() => {
        printFrame.contentWindow?.focus();
        printFrame.contentWindow?.print();
      }, 350);
    } catch (e) {
      window.print();
    }
  };

  const handlePrintThermalSlip = () => {
    ThermalPrinterService.printElement('printable-shift-handover', {
      title: `ใบสรุปส่งมอบกะ-${printedShift?.cashierName || 'Shift'}`
    });
  };

  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between no-print">
        <div>
          <h1 className="text-xl font-black text-slate-900 flex items-center gap-2">
            <Clock className="w-6 h-6 text-amber-500" />
            <span>ระบบจัดการกะ & ตรวจนับเงินสดแคชเชียร์ (Shift Control)</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            คำนวณแยกยอดเงินสดในลิ้นชัก และยอดโอน PromptPay บัญชีธนาคารอย่างแม่นยำ ป้องกันเงินผิดพลาด
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsPartTimeModalOpen(true)}
            className="px-3.5 py-1.5 bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow transition"
            title="จัดการเวลาเข้า-ออกงานและสรุปค่าจ้างพนักงาน (พนักงานประจำ + พาร์ทไทม์ ฿40/ชม.)"
          >
            <Clock className="w-3.5 h-3.5 text-teal-200" />
            <span>⏰ บันทึกเวลา & ค่าจ้างพนักงาน</span>
          </button>

          {currentShift && (
            <button
              type="button"
              onClick={() => refreshLiveShift(true)}
              disabled={isRefreshing}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>{isRefreshing ? 'กำลังดึงยอด...' : 'รีเฟรชยอดเงิน (Cloud)'}</span>
            </button>
          )}
        </div>
      </div>

      {/* REMOTE SHIFT MONITOR BANNER (แสดงกะที่เปิดอยู่ทั้งหมดในระบบจาก Cloud) */}
      {allOpenShifts.length > 0 && (
        <div className="bg-gradient-to-r from-emerald-950/80 via-slate-900 to-teal-950/80 border border-emerald-500/40 rounded-3xl p-5 shadow-lg text-white space-y-3 no-print">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
              <h3 className="font-bold text-sm text-emerald-300">
                สถานะกะที่กำลังเปิดให้บริการอยู่ในระบบขณะนี้ ({allOpenShifts.length} กะ)
              </h3>
            </div>
            <span className="text-[11px] text-slate-400">
              {currentUser.role === 'OWNER' ? '🌟 สิทธิ์เจ้าของร้าน (ติดตามยอดขายเรียลไทม์จากบ้าน)' : 'กะที่กำลังทำงาน'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {allOpenShifts.map(s => {
              const isCurrentSessionShift = currentShift?.id === s.id;
              const durationStr = formatShiftDuration(s.startTime);
              return (
                <div
                  key={s.id}
                  className={`p-3.5 rounded-2xl border transition ${
                    isCurrentSessionShift
                      ? 'bg-emerald-900/30 border-emerald-500/60'
                      : 'bg-slate-950/60 border-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-white">{s.cashierName}</span>
                        {isCurrentSessionShift ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500 text-slate-950 font-black text-[10px]">
                            เครื่องนี้
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-teal-500/20 text-teal-300 border border-teal-500/40 text-[10px] font-bold">
                            สาขา {s.branch || 'หน้าร้าน'}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        เปิดกะเมื่อ: {new Date(s.startTime).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })} น. ({durationStr})
                      </p>
                    </div>

                    <div className="text-right">
                      <span className="text-[10px] text-slate-400 block">เงินทอนตั้งต้น</span>
                      <span className="font-mono font-bold text-xs text-amber-300">฿{s.startingCash.toLocaleString()}</span>
                    </div>
                  </div>

                  <div className="mt-2.5 pt-2 border-t border-slate-800/80 flex items-center justify-between text-xs">
                    <div>
                      <span className="text-slate-400 text-[10.5px]">ยอดเงินสด: </span>
                      <span className="font-mono font-bold text-emerald-400">฿{(s.totalCashSales || 0).toLocaleString()}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 text-[10.5px]">พร้อมเพย์: </span>
                      <span className="font-mono font-bold text-teal-400">฿{(s.totalPromptPaySales || 0).toLocaleString()}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 text-[10.5px]">บิล: </span>
                      <span className="font-mono font-bold text-white">{s.totalTransactions || 0}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Active Shift Card or Open Shift Form */}
      {currentShift ? (
        <div className="bg-white rounded-3xl p-6 shadow-sm border border-amber-200 no-print">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <span className="px-3 py-1 bg-emerald-100 text-emerald-800 text-xs font-bold rounded-full inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                กำลังเปิดกะใช้งาน
              </span>
              <h2 className="text-lg font-bold text-slate-900 mt-2">
                ผู้รับผิดชอบกะ: {currentShift.cashierName}
              </h2>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs">
                <span className="text-slate-500">
                  เริ่มกะเวลา: {new Date(currentShift.startTime).toLocaleString('th-TH')}
                </span>
                <span className="text-teal-800 font-bold flex items-center gap-1 bg-teal-50 px-2.5 py-0.5 rounded-lg border border-teal-200">
                  <Clock className="w-3.5 h-3.5 text-teal-600" />
                  ระยะเวลาในกะ: {formatShiftDuration(currentShift.startTime)}
                </span>
                <span className="text-[11px] text-slate-400">
                  (พนักงานประจำตามกะ — ไม่คิดค่าจ้างรายชั่วโมง)
                </span>
              </div>
            </div>
            <button
              onClick={() => {
                refreshLiveShift();
                setIsClosingShift(true);
              }}
              className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-sm shadow transition"
            >
              ตรวจนับและปิดกะ
            </button>
          </div>

          {/* Current Shift Stats - Clearly Separating Cash vs Transfer */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-4">
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200">
              <span className="text-xs text-slate-500 font-semibold">1. เงินทอนตั้งต้น (Float)</span>
              <div className="text-lg font-bold font-mono text-slate-900 mt-1">
                ฿{currentShift.startingCash.toLocaleString()}
              </div>
              <span className="text-[10px] text-slate-400">เงินก้นลิ้นชักตอนเปิดกะ</span>
            </div>

            <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-200">
              <span className="text-xs text-emerald-800 font-semibold flex items-center gap-1">
                <Banknote className="w-3.5 h-3.5" /> 2. ยอดขายเงินสดรวม
              </span>
              <div className="text-lg font-bold font-mono text-emerald-700 mt-1">
                +฿{liveCashSales.toLocaleString()}
              </div>
              <span className="text-[10px] text-emerald-600">เงินสดที่รับเพิ่มเข้าลิ้นชัก</span>
            </div>

            <div className="p-4 bg-sky-50 rounded-2xl border border-sky-200">
              <span className="text-xs text-sky-800 font-semibold flex items-center gap-1">
                <QrCode className="w-3.5 h-3.5" /> ยอดขาย PromptPay
              </span>
              <div className="text-lg font-bold font-mono text-sky-700 mt-1">
                ฿{livePromptPaySales.toLocaleString()}
              </div>
              <span className="text-[10px] text-sky-600">เข้าบัญชีธนาคาร (ไม่เข้าลิ้นชัก)</span>
            </div>

            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200">
              <span className="text-xs text-slate-500 font-semibold">จำนวนบิลที่ขายได้</span>
              <div className="text-lg font-bold font-mono text-slate-800 mt-1">
                {liveTxCount} บิล
              </div>
              <span className="text-[10px] text-slate-400">
                รวมยอดขาย: ฿{(liveCashSales + livePromptPaySales).toLocaleString()}
              </span>
            </div>
          </div>

          {liveOnlineCount > 0 && (
            <div className="mt-4 p-3.5 bg-indigo-50 border border-indigo-200 rounded-2xl flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="text-xl">📦</span>
                <div>
                  <span className="text-xs font-bold text-indigo-900">
                    มียอดขายออนไลน์จัดส่งในกะนี้: {liveOnlineCount} ออเดอร์ (ยอดรวม ฿{liveOnlineSales.toLocaleString()})
                  </span>
                  <p className="text-[10px] text-indigo-700 mt-0.5">
                    *ตัดสต็อกหน้าร้านแล้ว • บันทึกเข้าลูกหนี้การค้าแพลตฟอร์ม (AR) • ไม่คิดรวมในเงินสดลิ้นชักหน้าร้าน เพื่อไม่ให้เงินกะขาด
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 bg-indigo-100 text-indigo-800 rounded-lg text-xs font-mono font-bold">
                ฿{liveOnlineSales.toLocaleString()}
              </span>
            </div>
          )}

          <div className="mt-4 p-4 bg-amber-50 rounded-2xl border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                <Banknote className="w-4 h-4 text-amber-700" />
                <span>รวมเงินสดที่ต้องมีในลิ้นชัก ณ ขณะนี้ (Expected Cash):</span>
              </span>
              <p className="text-[11px] text-amber-800 mt-0.5">
                คำนวณจาก: เงินทอนตั้งต้น (฿{currentShift.startingCash.toLocaleString()}) + ยอดขายสดสุทธิ (+฿{liveCashSales.toLocaleString()})
              </p>
            </div>
            <div className="text-right">
              <span className="text-2xl font-black font-mono text-amber-800">
                ฿{expectedCashInDrawer.toLocaleString()}
              </span>
              <span className="text-[10px] text-slate-500 block">(*ไม่นับรวมยอดโอน PromptPay)</span>
            </div>
          </div>

          {/* Detailed Itemized Sales in this Shift */}
          <div className="mt-6 pt-5 border-t border-slate-200">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-black text-slate-800 flex items-center gap-2">
                <span>📦 รายการสินค้าที่ขายไปในกะนี้</span>
                <span className="text-xs bg-amber-100 text-amber-800 px-2.5 py-0.5 rounded-full font-bold">
                  {liveSoldItems.reduce((s, i) => s + i.qty, 0)} ชิ้น
                </span>
              </h3>
              <span className="text-xs text-slate-500 font-mono">
                {liveSoldItems.length} รายการ
              </span>
            </div>

            {liveSoldItems.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-400 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                ยังไม่มีการขายสินค้าในกะนี้
              </div>
            ) : (
              <div className="bg-slate-50 rounded-2xl border border-slate-200 overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-slate-100 text-slate-600 font-bold border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3 text-left">ลำดับ</th>
                      <th className="py-2.5 px-3 text-left">รายการสินค้า</th>
                      <th className="py-2.5 px-3 text-left">SKU</th>
                      <th className="py-2.5 px-3 text-right">จำนวน (ชิ้น)</th>
                      <th className="py-2.5 px-3 text-right">ยอดรวม (บาท)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {liveSoldItems.map((item, idx) => (
                      <tr key={idx} className="hover:bg-amber-50/50 transition">
                        <td className="py-2 px-3 text-slate-400 font-mono">{idx + 1}</td>
                        <td className="py-2 px-3 font-semibold text-slate-800">{item.productName}</td>
                        <td className="py-2 px-3 text-slate-500 font-mono text-[11px]">{item.sku}</td>
                        <td className="py-2 px-3 text-right font-black font-mono text-slate-900">{item.qty}</td>
                        <td className="py-2 px-3 text-right font-black font-mono text-amber-700">฿{item.totalRevenue.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-200/60 font-bold border-t border-slate-300">
                    <tr>
                      <td colSpan={3} className="py-2.5 px-3 text-slate-700">รวมสินค้าที่ขายทั้งหมดในกะ</td>
                      <td className="py-2.5 px-3 text-right font-black font-mono text-slate-900">
                        {liveSoldItems.reduce((s, i) => s + i.qty, 0)} ชิ้น
                      </td>
                      <td className="py-2.5 px-3 text-right font-black font-mono text-amber-900">
                        ฿{liveSoldItems.reduce((s, i) => s + i.totalRevenue, 0).toLocaleString()}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-3xl p-6 shadow-sm border border-slate-200 max-w-lg mx-auto no-print">
          <div className="text-center mb-6">
            <div className="w-12 h-12 bg-amber-100 text-amber-600 rounded-2xl flex items-center justify-center mx-auto mb-2">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-bold text-slate-900">ยังไม่มีการเปิดกะ</h2>
            <p className="text-xs text-slate-500">กรุณาระบุเงินทอนตั้งต้นเพื่อเริ่มรับชำระเงินหน้าร้าน</p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                พนักงานผู้เปิดกะ
              </label>
              <input
                type="text"
                value={currentUser.name}
                disabled
                className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-xl text-xs text-slate-600 font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                เงินทอนตั้งต้นในลิ้นชัก (บาท)
              </label>
              <input
                type="number"
                value={startingCash}
                onFocus={e => e.target.select()}
                onChange={e => setStartingCash(e.target.value)}
                placeholder="0"
                className="w-full text-xl font-mono font-bold px-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none"
              />
            </div>

            <button
              onClick={handleOpenShift}
              className="w-full py-3.5 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-2xl shadow-lg transition flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="w-5 h-5" />
              <span>ยืนยันเปิดกะและเริ่มขาย</span>
            </button>
          </div>
        </div>
      )}

      {/* CLOSE SHIFT CALCULATOR MODAL */}
      {isClosingShift && currentShift && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md p-6 space-y-4">
            <h3 className="font-bold text-lg text-slate-900 flex items-center gap-2">
              <Calculator className="w-5 h-5 text-amber-600" />
              <span>ปิดกะและตรวจนับเงินสดในลิ้นชัก</span>
            </h3>

            {/* Shift Breakdown */}
            <div className="p-4 bg-slate-50 rounded-2xl text-xs space-y-2.5 border border-slate-200">
              <div className="text-[11px] font-bold text-slate-700 uppercase tracking-wide">
                สูตรคำนวณเงินสดที่ต้องมีในลิ้นชัก:
              </div>

              <div className="p-3 bg-amber-50/80 rounded-xl border border-amber-200 text-amber-950 font-mono space-y-1">
                <div className="flex justify-between">
                  <span>(ก) เงินทอนตั้งต้น (Float):</span>
                  <span className="font-bold">฿{currentShift.startingCash.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-emerald-800">
                  <span>(ข) + ยอดขายเงินสดในกะ:</span>
                  <span className="font-bold">+฿{liveCashSales.toLocaleString()}</span>
                </div>
                <div className="flex justify-between pt-1 border-t border-amber-300 font-bold text-sm text-slate-900">
                  <span>= ยอดรวมในลิ้นชักที่ต้องนับได้ (ก + ข):</span>
                  <span className="text-amber-700 text-base">฿{expectedCashInDrawer.toLocaleString()}</span>
                </div>
              </div>

              <div className="flex justify-between text-sky-800 pt-1 text-[11px]">
                <span className="flex items-center gap-1">
                  <QrCode className="w-3.5 h-3.5 text-sky-600" />
                  <span>ยอดโอน PromptPay (เข้าบัญชีธนาคาร ไม่เข้าลิ้นชัก):</span>
                </span>
                <span className="font-mono font-bold">฿{livePromptPaySales.toLocaleString()}</span>
              </div>
            </div>

            {/* Input actual counted cash */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold text-slate-800">
                  ใส่ยอดเงินสดที่นับได้จริงจากลิ้นชัก (บาท) *
                </label>
                <button
                  type="button"
                  onClick={() => setClosingCash(expectedCashInDrawer.toString())}
                  className="px-2.5 py-1 bg-amber-100 hover:bg-amber-200 text-amber-900 text-[11px] font-bold rounded-lg transition"
                >
                  ⚡ นับได้ตรงพอดี (฿{expectedCashInDrawer.toLocaleString()})
                </button>
              </div>

              <input
                type="number"
                value={closingCash}
                onFocus={e => e.target.select()}
                onChange={e => setClosingCash(e.target.value)}
                placeholder={`กรอกยอดรวม เช่น ${expectedCashInDrawer}`}
                autoFocus
                className="w-full text-2xl font-mono font-bold px-4 py-2.5 bg-slate-50 border-2 border-amber-400 rounded-2xl outline-none focus:bg-white"
              />
              <span className="text-[11px] text-slate-500 mt-1 block">
                * ต้องนับรวมทั้งเงินทอนเดิม ({currentShift.startingCash.toLocaleString()} บ.) + เงินสดที่ขายได้ ({liveCashSales.toLocaleString()} บ.)
              </span>
            </div>

            {/* Real-Time Live Variance Calculation */}
            {closingCash !== '' && (
              <div className={`p-3.5 rounded-2xl border flex items-center justify-between text-xs font-bold ${
                liveDifference === 0
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                  : liveDifference < 0
                  ? 'bg-rose-50 border-rose-300 text-rose-800'
                  : 'bg-amber-50 border-amber-300 text-amber-800'
              }`}>
                <span>ผลต่างการตรวจนับ:</span>
                <span className="text-base font-mono">
                  {liveDifference === 0 
                    ? '✓ ยอดตรงพอดี ครบถ้วน (0 บาท)' 
                    : liveDifference > 0 
                    ? `+฿${liveDifference.toLocaleString()} (เงินเกิน)` 
                    : `-฿${Math.abs(liveDifference).toLocaleString()} (เงินขาด)`}
                </span>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">หมายเหตุส่งต่อกะ / ส่งเงิน</label>
              <textarea
                value={closingNotes}
                onChange={e => setClosingNotes(e.target.value)}
                placeholder="เช่น ส่งเงินให้เจ้าของร้าน 450 บาท เหลือก้นลิ้นชัก 1,000 บาท..."
                rows={2}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs outline-none"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsClosingShift(false)}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-xs transition"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handleCloseShift}
                disabled={closingCash === ''}
                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white font-bold rounded-xl text-xs shadow transition"
              >
                ยืนยันปิดกะ
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PRINTABLE SHIFT HANDOVER REPORT SLIP (ใบปิดกะ / ส่งมอบกะ เดิมที่สมบูรณ์) */}
      {printedShift && (
        <div className="bg-white rounded-3xl p-6 border border-emerald-200 shadow-sm space-y-3">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 no-print">
            <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              <span>สรุปปิดกะสำเร็จแล้ว! ต้องการพิมพ์ใบส่งมอบกะหรือไม่?</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPrintedShift(null)}
                className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition"
              >
                ปิด
              </button>
              <button
                type="button"
                onClick={handlePrintThermalSlip}
                className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-amber-400 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow transition"
                title="พิมพ์สลิปส่งมอบกะสำหรับเครื่องพิมพ์ความร้อนใบเสร็จ (EasyPrint / Xprinter)"
              >
                <Printer className="w-3.5 h-3.5 text-amber-400" />
                <span>🖨️ สลิปความร้อน (58/80mm)</span>
              </button>
              <button
                type="button"
                onClick={handlePrintSlip}
                className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow transition"
                title="พิมพ์รายงานสรุปส่งมอบกะขนาด A4 พร้อมช่องลงชื่อผู้ส่งและผู้รับกะ"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>📄 ใบส่งมอบกะ (A4)</span>
              </button>
            </div>
          </div>

          <div
            id="printable-shift-handover"
            className="text-xs font-mono p-6 bg-slate-50 rounded-2xl space-y-1.5 max-w-sm mx-auto border border-slate-200"
          >
            <div className="text-center font-bold text-sm uppercase tracking-wide">=== ใบสรุปส่งมอบกะแคชเชียร์ ===</div>
            <div className="text-center text-[10px] text-slate-500 font-sans">KORAT CAT x เรือนโคราชเฉลิมวัฒนา</div>
            <div className="receipt-line my-2 border-t border-dashed border-slate-400" />
            <div>แคชเชียร์: {printedShift.cashierName}</div>
            <div>เปิดกะ: {new Date(printedShift.startTime).toLocaleString('th-TH')}</div>
            <div>ปิดกะ: {printedShift.endTime ? new Date(printedShift.endTime).toLocaleString('th-TH') : '-'}</div>
            <div>ระยะเวลากะ: {formatShiftDuration(printedShift.startTime, printedShift.endTime)} (พนักงานประจำ)</div>
            <div className="receipt-line my-2 border-t border-dashed border-slate-400" />
            <div className="flex justify-between">
              <span>เงินทอนตั้งต้น (Float):</span>
              <span>฿{printedShift.startingCash.toLocaleString()}</span>
            </div>
            <div className="flex justify-between">
              <span>ยอดขายเงินสด:</span>
              <span>฿{(printedShiftCashSales ?? printedShift.totalCashSales ?? 0).toLocaleString()}</span>
            </div>
            <div className="flex justify-between text-sky-700">
              <span>ยอดขาย PromptPay (เข้าบัญชี):</span>
              <span>฿{(printedShiftPromptPaySales ?? printedShift.totalPromptPaySales ?? 0).toLocaleString()}</span>
            </div>
            <div className="flex justify-between font-bold">
              <span>ยอดขายหน้าร้านรวมกะนี้:</span>
              <span>฿{((printedShiftCashSales ?? printedShift.totalCashSales ?? 0) + (printedShiftPromptPaySales ?? printedShift.totalPromptPaySales ?? 0)).toLocaleString()}</span>
            </div>
            {printedShiftExchangeCount > 0 && (
              <div className="flex justify-between text-[10.5px] text-indigo-700 font-semibold">
                <span>รวมปรับยอดเปลี่ยน/คืน ({printedShiftExchangeCount} รายการ):</span>
                <span>
                  {printedShiftExchangeNetDiff > 0
                    ? `+฿${printedShiftExchangeNetDiff.toLocaleString()}`
                    : printedShiftExchangeNetDiff < 0
                    ? `-฿${Math.abs(printedShiftExchangeNetDiff).toLocaleString()}`
                    : '฿0'}
                </span>
              </div>
            )}
            {((printedShiftOnlineSales || (printedShift.id === currentShift?.id ? liveOnlineSales : 0)) > 0) && (
              <div className="pt-1 mt-1 border-t border-dotted border-slate-300">
                <div className="flex justify-between text-indigo-700">
                  <span>ยอดจัดส่งออนไลน์ (ตัดสต็อก):</span>
                  <span>฿{(printedShiftOnlineSales || (printedShift.id === currentShift?.id ? liveOnlineSales : 0)).toLocaleString()} ({(printedShiftOnlineCount || (printedShift.id === currentShift?.id ? liveOnlineCount : 0))} ออเดอร์)</span>
                </div>
                <div className="text-[9px] text-slate-500 italic">
                  *ยอดออนไลน์ตัดสต็อกหน้าร้านแล้ว เงินเข้าบัญชีแพลตฟอร์ม ไม่รวมในเงินส่งมอบกะ
                </div>
              </div>
            )}

            {/* Itemized list of products sold in this shift */}
            {(printedShiftItems.length > 0 ? printedShiftItems : (printedShift.id === currentShift?.id ? liveSoldItems : [])).length > 0 && (
              <>
                <div className="receipt-line my-2 border-t border-dashed border-slate-400" />
                <div className="font-bold text-[10.5px]">
                  --- รายการสินค้าที่ขายไปในกะนี้ (รวม {(printedShiftItems.length > 0 ? printedShiftItems : (printedShift.id === currentShift?.id ? liveSoldItems : [])).reduce((s, i) => s + i.qty, 0)} ชิ้น) ---
                </div>
                <div className="space-y-1 my-1">
                  {(printedShiftItems.length > 0 ? printedShiftItems : (printedShift.id === currentShift?.id ? liveSoldItems : [])).map((it, idx) => (
                    <div key={idx} className="flex justify-between text-[10px]">
                      <span className="truncate pr-2">{idx + 1}. {it.productName}</span>
                      <span className="shrink-0 font-bold font-mono">x{it.qty} = ฿{it.totalRevenue.toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </>
            )}

            <div className="receipt-line my-2 border-t border-dashed border-slate-400" />
            <div className="flex justify-between font-bold">
              <span>รวมเงินสดที่ต้องมีในลิ้นชัก:</span>
              <span>฿{(printedShift.closingCashExpected || 0).toLocaleString()}</span>
            </div>
            <div className="flex justify-between font-bold">
              <span>เงินสดที่นับได้จริง:</span>
              <span>฿{(printedShift.closingCashActual || 0).toLocaleString()}</span>
            </div>
            <div className="flex justify-between font-bold text-amber-800">
              <span>ผลต่าง (ขาด/เกิน):</span>
              <span>
                {(printedShift.cashDifference || 0) === 0
                  ? '✓ ยอดตรงพอดี (0)'
                  : (printedShift.cashDifference || 0) > 0
                  ? `+฿${(printedShift.cashDifference || 0).toLocaleString()} (เงินเกิน)`
                  : `-฿${Math.abs(printedShift.cashDifference || 0).toLocaleString()} (เงินขาด)`}
              </span>
            </div>
            {printedShift.notes && (
              <div className="mt-2 text-[10px] text-slate-600 bg-white p-2 rounded border border-slate-200">
                หมายเหตุ: {printedShift.notes}
              </div>
            )}
            <div className="border-b border-dashed border-slate-400 my-3"></div>
            <div className="grid grid-cols-2 gap-4 text-center text-[10px] pt-4 font-sans text-slate-700">
              <div>
                ลงชื่อ............................<br />
                ( ผู้ส่งมอบกะ )
              </div>
              <div>
                ลงชื่อ............................<br />
                ( ผู้รับมอบกะ / แอดมิน )
              </div>
            </div>
          </div>
        </div>
      )}
      {/* RECENT SHIFTS HISTORY TABLE */}
      <div className="bg-white rounded-3xl p-6 shadow-sm border border-slate-200 no-print space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-5 h-5 text-amber-600" />
            <h3 className="font-bold text-base text-slate-900">
              ประวัติการเปิด-ปิดกะล่าสุด ({pastShifts.length} รายการล่าสุด)
            </h3>
          </div>
          <button
            type="button"
            onClick={loadPastShifts}
            className="text-xs text-amber-700 hover:text-amber-800 font-semibold flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" /> รีเฟรชประวัติ
          </button>
        </div>

        {pastShifts.length === 0 ? (
          <div className="text-center py-8 text-slate-400 text-xs">
            ยังไม่มีประวัติการเปิดกะในระบบ
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-bold uppercase border-b border-slate-200">
                <tr>
                  <th className="p-3">สถานะ</th>
                  <th className="p-3">แคชเชียร์</th>
                  <th className="p-3">เวลาเปิดกะ</th>
                  <th className="p-3">เวลาปิดกะ</th>
                  <th className="p-3 text-center">ระยะเวลากะ</th>
                  <th className="p-3 text-right">เงินทอนตั้งต้น</th>
                  <th className="p-3 text-right">ยอดขายสด</th>
                  <th className="p-3 text-right">ยอดขายโอน</th>
                  <th className="p-3 text-right">เงินนับได้จริง</th>
                  <th className="p-3 text-right">ผลต่าง</th>
                  <th className="p-3 text-center">ใบส่งมอบ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pastShifts.map(s => {
                  const diff = s.cashDifference || 0;
                  return (
                    <tr key={s.id} className="hover:bg-slate-50 transition">
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          s.status === 'OPEN'
                            ? 'bg-emerald-100 text-emerald-800 animate-pulse'
                            : 'bg-slate-100 text-slate-600'
                        }`}>
                          {s.status === 'OPEN' ? '🟢 กำลังเปิดกะ' : '🔒 ปิดกะแล้ว'}
                        </span>
                      </td>
                      <td className="p-3 font-bold text-slate-800">{s.cashierName}</td>
                      <td className="p-3 text-slate-500">{new Date(s.startTime).toLocaleString('th-TH')}</td>
                      <td className="p-3 text-slate-500">{s.endTime ? new Date(s.endTime).toLocaleString('th-TH') : '-'}</td>
                      <td className="p-3 text-center font-bold text-teal-700">
                        {formatShiftDuration(s.startTime, s.endTime)}
                      </td>
                      <td className="p-3 text-right font-mono">฿{s.startingCash.toLocaleString()}</td>
                      <td className="p-3 text-right font-mono text-emerald-700 font-bold">฿{(s.totalCashSales || 0).toLocaleString()}</td>
                      <td className="p-3 text-right font-mono text-sky-700">฿{(s.totalPromptPaySales || 0).toLocaleString()}</td>
                      <td className="p-3 text-right font-mono font-bold">
                        {s.closingCashActual !== undefined ? `฿${s.closingCashActual.toLocaleString()}` : '-'}
                      </td>
                      <td className="p-3 text-right font-mono font-bold">
                        {s.closingCashActual !== undefined ? (
                          <span className={diff < 0 ? 'text-rose-600' : diff > 0 ? 'text-amber-600' : 'text-emerald-600'}>
                            {diff > 0 ? `+฿${diff.toLocaleString()}` : diff < 0 ? `-฿${Math.abs(diff).toLocaleString()}` : '✓ พอดี (0)'}
                          </span>
                        ) : '-'}
                      </td>
                      <td className="p-3 text-center">
                        <button
                          type="button"
                          onClick={() => setPrintedShift(s)}
                          className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 border border-amber-200"
                        >
                          <Printer className="w-3 h-3" /> พิมพ์ A4
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* PART-TIME ATTENDANCE & PAYROLL MODAL */}
      <PartTimeAttendanceModal
        isOpen={isPartTimeModalOpen}
        onClose={() => setIsPartTimeModalOpen(false)}
        currentUser={currentUser}
        activeShift={activeShift}
      />
    </div>
  );
};
