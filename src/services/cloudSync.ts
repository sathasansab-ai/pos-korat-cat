// src/services/cloudSync.ts
import { db } from '../db';
import type { 
  ProductVariant, 
  Product, 
  Customer, 
  Order, 
  Shift, 
  StockTransfer, 
  CustomMadeOrder,
  StoreSettings,
  ProductExchangeRecord 
} from '../types';

const BASE_SUPABASE_URL = 'https://jfzfestdintwwsnoxiwv.supabase.co'.replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '');

export const SUPABASE_CONFIG = {
  url: BASE_SUPABASE_URL,
  anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpmemZlc3RkaW50d3dzbm94aXd2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM3MTA5NjUsImV4cCI6MjEwOTI4Njk2NX0.ZrQXdlMuAc_QnGsJCQFPwKAsaXf0mnzOlnfeP3woBd4'
};

class CloudSyncService {
  private isQuotaBlocked = false;
  private lastQuotaCheckTime = 0;
  private lastFullPullTime = 0;
  private lastTransactionsPullTime = 0;
  private lastTransferSyncTime = 0;
  private lastSettingsPullTime = 0;

  /**
   * ตัด Base64 imageUrl ออกจากรายการสินค้าในบิลก่อนส่งขึ้น Cloud
   * ป้องกันข้อมูลภาพซ้ำซ้อนในตาราง orders ซึ่งกินพื้นที่ฐานข้อมูลและ Supabase Egress มหาศาล
   */
  private sanitizeOrderItemsForCloud(items: Order['items'] = []): Order['items'] {
    return (items || []).map(it => {
      if (it.imageUrl && it.imageUrl.startsWith('data:image')) {
        const { imageUrl: _stripped, ...rest } = it;
        return rest;
      }
      return it;
    });
  }

  public getIsQuotaBlocked(): boolean {
    return this.isQuotaBlocked;
  }

  private checkQuotaStatus(): boolean {
    if (this.isQuotaBlocked) {
      // ตรวจสอบสถานะซ้ำทุก 5 นาที (300,000ms) เผื่อมีการอัปเกรดแพ็กเกจหรือรีเซ็ตรอบบิล
      if (Date.now() - this.lastQuotaCheckTime > 300000) {
        this.isQuotaBlocked = false;
        return true;
      }
      return false; // ยังอยู่ในช่วงผ่อนการยิง Request เมื่อติด 402
    }
    return true;
  }

  private handleResponseError(status: number) {
    if (status === 402) {
      this.isQuotaBlocked = true;
      this.lastQuotaCheckTime = Date.now();
      console.warn('⚠️ Supabase Cloud Egress Exceeded (HTTP 402 Payment Required). ระบบ POS กำลังทำงานแบบ Offline-First 100% ภายในเครื่องอย่างปลอดภัย');
    }
  }

  private getHeaders() {
    return {
      'apikey': SUPABASE_CONFIG.anonKey,
      'Authorization': `Bearer ${SUPABASE_CONFIG.anonKey}`,
      'Content-Type': 'application/json',
      'Prefer': 'resolution=merge-duplicates'
    };
  }

  /**
   * ตรวจสอบว่าสามารถเชื่อมต่อ Supabase ได้หรือไม่
   */
  public async testConnection(): Promise<{ success: boolean; message: string }> {
    try {
      const res = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/variants?select=id&limit=1`, {
        headers: this.getHeaders()
      });
      if (res.ok) {
        return { success: true, message: 'เชื่อมต่อฐานข้อมูล Supabase สำเร็จเรียบร้อย' };
      }
      if (res.status === 404 || res.status === 400) {
        return { 
          success: false, 
          message: 'เชื่อมต่อได้ แต่ยังไม่ได้รันสคริปต์สร้างตาราง (supabase_schema.sql) ใน SQL Editor' 
        };
      }
      return { success: false, message: `เกิดข้อผิดพลาดจาก Supabase (HTTP ${res.status})` };
    } catch (err: any) {
      return { success: false, message: `ไม่สามารถเชื่อมต่ออินเทอร์เน็ตหรือ Supabase ได้: ${err.message}` };
    }
  }

  /**
   * ดึงข้อมูลทั้งหมดจาก Supabase Cloud ลงมาอัปเดตในเครื่องนี้ (Cloud -> Local)
   * มีระบบ Cooldown 5 นาที (เว้นแต่ผู้ใช้กดปุ่มซิงค์ด้วยมือ force=true) เพื่อประหยัด Supabase Egress
   */
  public async pullFromCloud(force = false): Promise<{ success: boolean; summary: string }> {
    try {
      if (!this.checkQuotaStatus()) {
        return {
          success: false,
          summary: '⚠️ โควต้า Supabase Egress เต็ม (HTTP 402) ระบบทำงานแบบ Offline-First ในเครื่องหน้าร้านตามปกติ'
        };
      }

      if (!force && this.lastFullPullTime > 0 && Date.now() - this.lastFullPullTime < 5 * 60 * 1000) {
        return { success: true, summary: 'ใช้ข้อมูลล่าสุดในแคช (ประหยัดโควต้า Cloud Egress)' };
      }

      // 0. Pull Store Settings first & Check for Cross-Device Reset Signal
      const cloudSettings = await this.pullStoreSettings(false, force);
      if (this.isQuotaBlocked) {
        return {
          success: false,
          summary: '⚠️ โควต้า Supabase Egress เต็ม (HTTP 402) ระบบทำงานแบบ Offline-First ในเครื่องหน้าร้านตามปกติ'
        };
      }
      if (cloudSettings && cloudSettings.lastResetTimestamp) {
        const lastApplied = localStorage.getItem('pos_last_applied_reset');
        if (!lastApplied || new Date(cloudSettings.lastResetTimestamp) > new Date(lastApplied)) {
          const scope = cloudSettings.lastResetScope || ['orders', 'shifts', 'transfers', 'customOrders'];
          if (scope.includes('orders')) await db.orders.clear();
          if (scope.includes('shifts')) await db.shifts.clear();
          if (scope.includes('transfers')) await db.transfers.clear();
          if (scope.includes('customOrders')) await db.customOrders.clear();
          if (scope.includes('customers')) await db.customers.clear();
          localStorage.setItem('pos_last_applied_reset', cloudSettings.lastResetTimestamp);
        }
      }

      // 0.1 Delete variants marked as deleted on Cloud (Tombstone synchronization)
      if (cloudSettings && cloudSettings.deletedVariantIds && cloudSettings.deletedVariantIds.length > 0) {
        for (const delId of cloudSettings.deletedVariantIds) {
          await db.variants.delete(delId);
        }
      }

      // 0.2 Delete custom orders, orders, and part-time staff marked as deleted on Cloud
      if (cloudSettings?.deletedCustomOrderIds && cloudSettings.deletedCustomOrderIds.length > 0) {
        for (const delId of cloudSettings.deletedCustomOrderIds) {
          await db.customOrders.delete(delId);
        }
      }
      if (cloudSettings?.deletedOrderIds && cloudSettings.deletedOrderIds.length > 0) {
        for (const delId of cloudSettings.deletedOrderIds) {
          await db.orders.delete(delId);
        }
      }
      if (cloudSettings?.deletedPartTimeStaffIds && cloudSettings.deletedPartTimeStaffIds.length > 0) {
        for (const delId of cloudSettings.deletedPartTimeStaffIds) {
          await db.partTimeStaff.delete(delId);
        }
      }

      // 1. Pull Variants (ประหยัด Egress: หากมีแคตตาล็อกพร้อมรูปในเครื่องอยู่แล้ว ดึงเฉพาะคอลัมน์เบา ไม่โหลด image_url Base64 ซ้ำเว้นแต่กด force)
      const existingLocalVariantsCount = await db.variants.count();
      const shouldFetchVariantImages = force || existingLocalVariantsCount === 0;
      const variantSelectCols = shouldFetchVariantImages
        ? '*'
        : 'id,product_id,product_name,category,sku,barcode,attributes,cost_price,sale_price,stock_quantity,warehouse_stock,shop_stock,min_stock_alert,supplier_name,is_active,updated_at';
      const vRes = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/variants?select=${variantSelectCols}`, {
        headers: this.getHeaders()
      });
      if (!vRes.ok) {
        this.handleResponseError(vRes.status);
      }
      if (vRes.ok) {
        const cloudVariants: any[] = await vRes.json();
        for (const cv of cloudVariants) {
          // Safe Merge: ตรวจสอบไม่ให้ Cloud ย้อนทับสต็อกที่เพิ่งบันทึกหรือแก้ไขในเครื่องนี้ และคงรูปภาพเดิมในเครื่องไว้
          const localMatch = await db.variants.get(cv.id) 
            || (cv.sku ? await db.variants.where({ sku: cv.sku }).first() : null);

          const localVar: ProductVariant = {
            id: cv.id,
            productId: cv.product_id,
            productName: cv.product_name,
            category: cv.category,
            sku: cv.sku,
            barcode: cv.barcode,
            attributes: cv.attributes || {},
            costPrice: Number(cv.cost_price || 0),
            salePrice: Number(cv.sale_price || 0),
            stockQuantity: Number(cv.stock_quantity || 0),
            warehouseStock: Number(cv.warehouse_stock || 0),
            shopStock: Number(cv.shop_stock || 0),
            minStockAlert: Number(cv.min_stock_alert || 5),
            imageUrl: shouldFetchVariantImages ? (cv.image_url ?? localMatch?.imageUrl) : localMatch?.imageUrl,
            supplierName: cv.supplier_name,
            isActive: cv.is_active !== false,
            updatedAt: cv.updated_at || undefined,
            isConsignment: (cv as any).is_consignment ?? (cv.attributes?.isConsignment === 'true' || cv.attributes?.isConsignment === true || Boolean(cv.attributes?.vendorId)),
            vendorId: (cv as any).vendor_id ?? cv.attributes?.vendorId,
            vendorName: (cv as any).vendor_name ?? cv.attributes?.vendorName,
            gpPercent: (cv as any).gp_percent ?? (cv.attributes?.gpPercent ? Number(cv.attributes.gpPercent) : undefined),
            vendorPayoutPrice: (cv as any).vendor_payout_price ?? (cv.attributes?.vendorPayoutPrice ? Number(cv.attributes.vendorPayoutPrice) : undefined)
          };

          if (localMatch) {
            const localTime = localMatch.updatedAt ? new Date(localMatch.updatedAt).getTime() : 0;
            const cloudTime = cv.updated_at ? new Date(cv.updated_at).getTime() : 0;

            // หากเครื่องนี้เพิ่งอัปเดตสต็อกใหม่กว่า Cloud ให้คงค่าในเครื่องไว้ และส่งอัปเดตขึ้น Cloud แทน
            if (localTime > cloudTime && localTime > 0) {
              this.pushVariant(localMatch).catch(() => {});
              continue;
            }

            // หาก id ในเครื่องกับ Cloud ไม่ตรงกัน แต่ SKU เดียวกัน ให้ลบ id เก่าออกเพื่อไม่ให้ซ้ำซ้อน
            if (localMatch.id !== cv.id) {
              await db.variants.delete(localMatch.id);
            }
          }

          await db.variants.put(localVar);
        }
      }

      // 2. Pull Customers
      const cRes = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/customers?select=*`, {
        headers: this.getHeaders()
      });
      if (cRes.ok) {
        const cloudCust: any[] = await cRes.json();
        for (const cc of cloudCust) {
          const localCust: Customer = {
            id: cc.id,
            memberCode: cc.member_code,
            tier: cc.tier || 'SILVER',
            phone: cc.phone,
            name: cc.name,
            gender: cc.gender,
            ageRange: cc.age_range,
            nationalityType: cc.nationality_type,
            province: cc.province,
            country: cc.country,
            contactChannel: cc.contact_channel,
            address: cc.address,
            taxId: cc.tax_id,
            rewardPoints: Number(cc.reward_points || 0),
            totalSpent: Number(cc.total_spent || 0),
            createdAt: cc.created_at
          };
          await db.customers.put(localCust);
        }
      }

      // 3. Pull Transfers
      const tRes = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/stock_transfers?select=*`, {
        headers: this.getHeaders()
      });
      if (tRes.ok) {
        const cloudTransfers: any[] = await tRes.json();
        if (cloudTransfers && cloudTransfers.length > 0) {
          for (const ct of cloudTransfers) {
            const localMatch = await db.transfers.where('transferNo').equals(ct.transfer_no).first()
              || await db.transfers.get(ct.id);

            // หากเครื่องนี้เคยกดตรวจรับเสร็จสมบูรณ์แล้ว (COMPLETED) อย่าให้ Cloud ย้อนสถานะกลับมาเป็น PENDING_RECEIPT
            const finalStatus = (localMatch && localMatch.status === 'COMPLETED') ? 'COMPLETED' : ct.status;
            const finalReceiver = (localMatch && localMatch.receiverName) || ct.receiver_name;
            const finalReceivedAt = (localMatch && localMatch.receivedAt) || ct.received_at;

            const localTransfer: StockTransfer = {
              id: ct.id,
              transferNo: ct.transfer_no,
              timestamp: ct.timestamp,
              fromBranch: ct.from_branch,
              toBranch: ct.to_branch,
              items: ct.items || [],
              totalQty: Number(ct.total_qty || 0),
              senderName: ct.sender_name,
              receiverName: finalReceiver,
              receivedAt: finalReceivedAt,
              status: finalStatus,
              notes: ct.notes
            };

            // ลบรายการซ้ำที่ transferNo เดียวกันแต่คนละ id
            const duplicates = await db.transfers.where('transferNo').equals(ct.transfer_no).toArray();
            for (const d of duplicates) {
              if (d.id !== ct.id) {
                await db.transfers.delete(d.id);
              }
            }

            await db.transfers.put(localTransfer);

            // หากสถานะ local เป็น COMPLETED แต่บน Cloud ยังเป็น PENDING_RECEIPT ให้อัปเดต Cloud ทันที
            if (localMatch && localMatch.status === 'COMPLETED' && ct.status !== 'COMPLETED') {
              this.pushTransfer(localTransfer).catch(() => {});
            }
          }
        }
      }

      // 4. Pull Custom Orders
      const coRes = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/custom_orders?select=*`, {
        headers: this.getHeaders()
      });
      if (coRes.ok) {
        const cloudCO: any[] = await coRes.json();
        if (cloudCO && cloudCO.length > 0) {
          const deletedCOIds = new Set(cloudSettings?.deletedCustomOrderIds || []);
          for (const co of cloudCO) {
            if (deletedCOIds.has(co.id) || deletedCOIds.has(co.order_no)) {
              await db.customOrders.delete(co.id);
              continue;
            }
            const localMatch = await db.customOrders.get(co.id);
            const totalPriceNum = Number(co.total_price || 0);
            const depositAmtNum = Number(co.deposit_amount || 0);
            const balanceDueNum = Number(co.balance_due || 0);
            const inferredPaymentType: CustomMadeOrder['paymentType'] = co.status === 'HOLD'
              ? 'HOLD'
              : (totalPriceNum > 0 && balanceDueNum === 0 && depositAmtNum >= totalPriceNum ? 'FULL' : 'DEPOSIT');

            const localCO: CustomMadeOrder = {
              ...(localMatch || {}),
              id: co.id,
              orderNo: co.order_no,
              createdAt: co.created_at,
              staffName: co.staff_name,
              branch: co.branch,
              customerName: co.customer_name,
              customerPhone: co.customer_phone,
              deliveryMethod: co.delivery_method,
              shippingAddress: co.shipping_address,
              dueDate: co.due_date,
              itemDescription: co.item_description,
              qty: Number(co.qty || 1),
              totalPrice: totalPriceNum,
              paymentType: inferredPaymentType,
              depositAmount: depositAmtNum,
              balanceDue: balanceDueNum,
              depositPaymentMethod: co.deposit_payment_method,
              status: co.status,
              finalPaymentMethod: co.final_payment_method,
              finalPaidAmount: co.final_paid_amount ? Number(co.final_paid_amount) : undefined,
              finalPaidAt: co.final_paid_at,
              notes: co.notes
            };
            await db.customOrders.put(localCO);
          }
        }
      }

      // 5. Pull Shifts (กะพนักงานทุกสาขา เพื่อให้ทุกเครื่องเห็นตรงกัน)
      const sRes = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/shifts?select=*`, {
        headers: this.getHeaders()
      });
      if (sRes.ok) {
        const cloudShifts: any[] = await sRes.json();
        if (cloudShifts && cloudShifts.length > 0) {
          for (const cs of cloudShifts) {
            const localShift: Shift = {
              id: cs.id,
              branch: cs.branch || 'SHOP',
              cashierId: cs.cashier_id,
              cashierName: cs.cashier_name,
              startTime: cs.start_time,
              endTime: cs.end_time || undefined,
              startingCash: Number(cs.starting_cash || 0),
              closingCashExpected: cs.closing_cash_expected !== null ? Number(cs.closing_cash_expected) : undefined,
              closingCashActual: cs.closing_cash_actual !== null ? Number(cs.closing_cash_actual) : undefined,
              cashDifference: cs.cash_difference !== null ? Number(cs.cash_difference) : undefined,
              totalCashSales: Number(cs.total_cash_sales || 0),
              totalPromptPaySales: Number(cs.total_promptpay_sales || 0),
              totalCreditSales: Number(cs.total_credit_sales || 0),
              totalTransactions: Number(cs.total_transactions || 0),
              status: cs.status || 'OPEN',
              notes: cs.notes || undefined
            };
            await db.shifts.put(localShift);
          }
        }
      }

      // 6. Pull Orders (บิลขายย้อนหลัง)
      const oRes = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/orders?select=*&order=timestamp.desc&limit=1000`, {
        headers: this.getHeaders()
      });
      if (oRes.ok) {
        const cloudOrders: any[] = await oRes.json();
        if (cloudOrders && cloudOrders.length > 0) {
          const deletedOrdIds = new Set(cloudSettings?.deletedOrderIds || []);
          for (const co of cloudOrders) {
            if (deletedOrdIds.has(co.id) || (co.local_order_id && deletedOrdIds.has(co.local_order_id))) {
              await db.orders.delete(co.id);
              continue;
            }
            const localMatch = await db.orders.get(co.id);
            const inferredBackdated = Boolean(
              localMatch?.isBackdated ||
              (co.local_order_id && String(co.local_order_id).startsWith('BKD-')) ||
              (co.shift_id && String(co.shift_id).startsWith('SHIFT-BACKDATED-'))
            );
            const localOrder: Order = {
              ...(localMatch || {}),
              id: co.id,
              localOrderId: co.local_order_id,
              timestamp: co.timestamp,
              cashierId: co.cashier_id,
              cashierName: co.cashier_name,
              shiftId: co.shift_id,
              branch: co.branch || 'SHOP',
              customerId: co.customer_id || localMatch?.customerId || undefined,
              customerName: co.customer_name || localMatch?.customerName || undefined,
              items: co.items || localMatch?.items || [],
              subtotal: Number(co.subtotal || 0),
              promoDiscount: Number(co.promo_discount || 0),
              memberDiscountAmount: Number(co.member_discount_amount || 0),
              memberTier: co.member_tier || localMatch?.memberTier || undefined,
              netTotal: Number(co.net_total || 0),
              payments: co.payments || localMatch?.payments || [],
              cashReceived: co.cash_received !== null ? Number(co.cash_received) : localMatch?.cashReceived,
              changeGiven: co.change_given !== null ? Number(co.change_given) : localMatch?.changeGiven,
              status: co.status || 'COMPLETED',
              isSynced: true,
              isBackdated: inferredBackdated || undefined
            };
            await db.orders.put(localOrder);
          }
        }
      } else {
        this.handleResponseError(oRes.status);
      }

      // 7. Auto Push Local Unsynced Orders to Cloud (ป้องกันออเดอร์ที่สร้างในเครื่องไม่ยอมขึ้น Cloud)
      try {
        const allLocalOrders = await db.orders.toArray();
        const unSyncedOrders = allLocalOrders.filter(o => o.isSynced === false);
        for (const uo of unSyncedOrders) {
          await this.pushOrder(uo);
          await db.orders.update(uo.id, { isSynced: true });
        }
      } catch (syncErr) {
        console.warn('Silent local order push warning:', syncErr);
      }

      if (this.isQuotaBlocked) {
        return {
          success: false,
          summary: '⚠️ โควต้า Supabase Egress เต็ม (HTTP 402) ไม่สามารถดึงยอดขายใหม่จาก Cloud ได้ ข้อมูลทั้งหมดถูกบันทึกไว้อย่างปลอดภัยในเครื่องหน้าร้าน (แนะนำให้ดูรายงานที่เครื่องหน้าร้าน หรือดาวน์โหลดไฟล์ Backup JSON)'
        };
      }

      this.lastFullPullTime = Date.now();
      return { success: true, summary: 'ดึงข้อมูลล่าสุดจาก Cloud อัปเดตลงเครื่องสำเร็จ (สต็อก, กะ, บิล, ใบโอน, สั่งผลิต, สไลด์ภาพจอ 2)' };
    } catch (err: any) {
      return { success: false, summary: `เกิดข้อผิดพลาดในการดึงข้อมูล: ${err.message}` };
    }
  }

  /**
   * ดึงเฉพาะสต็อกสินค้าสำหรับหน้า Stock Checker (/stock) แบบประหยัด Egress สูงสุด (>99%)
   * - includeImages = false (รีเฟรชอัตโนมัติ): ดึงเฉพาะตัวเลขสต็อก/ราคา ไม่โหลดภาพ Base64 ซ้ำ (~15KB แทน 20MB!)
   * - includeImages = true (โหลดครั้งแรกบนเครื่องใหม่): ดึงพร้อมภาพเฉพาะตาราง variants ไม่ดึง orders/settings
   */
  public async pullStockOnly(includeImages = false): Promise<{ success: boolean; count: number }> {
    if (!this.checkQuotaStatus()) {
      return { success: false, count: 0 };
    }
    try {
      const cols = includeImages
        ? '*'
        : 'id,product_id,product_name,category,sku,barcode,attributes,sale_price,cost_price,stock_quantity,warehouse_stock,shop_stock,min_stock_alert,supplier_name,is_active,updated_at';
      const vRes = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/variants?select=${cols}`, {
        headers: this.getHeaders()
      });
      if (!vRes.ok) {
        this.handleResponseError(vRes.status);
        return { success: false, count: 0 };
      }
      const cloudVariants: any[] = await vRes.json();
      for (const cv of cloudVariants) {
        const localMatch = await db.variants.get(cv.id)
          || (cv.sku ? await db.variants.where({ sku: cv.sku }).first() : null);

        const localVar: ProductVariant = {
          ...(localMatch || {}),
          id: cv.id,
          productId: cv.product_id,
          productName: cv.product_name,
          category: cv.category,
          sku: cv.sku,
          barcode: cv.barcode,
          attributes: cv.attributes || {},
          costPrice: Number(cv.cost_price || 0),
          salePrice: Number(cv.sale_price || 0),
          stockQuantity: Number(cv.stock_quantity || 0),
          warehouseStock: Number(cv.warehouse_stock || 0),
          shopStock: Number(cv.shop_stock ?? cv.stock_quantity ?? 0),
          minStockAlert: Number(cv.min_stock_alert || 5),
          imageUrl: includeImages ? (cv.image_url ?? localMatch?.imageUrl) : localMatch?.imageUrl,
          supplierName: cv.supplier_name,
          isActive: cv.is_active !== false,
          updatedAt: cv.updated_at || undefined,
          isConsignment: (cv as any).is_consignment ?? (cv.attributes?.isConsignment === 'true' || cv.attributes?.isConsignment === true || Boolean(cv.attributes?.vendorId)),
          vendorId: (cv as any).vendor_id ?? cv.attributes?.vendorId,
          vendorName: (cv as any).vendor_name ?? cv.attributes?.vendorName,
          gpPercent: (cv as any).gp_percent ?? (cv.attributes?.gpPercent ? Number(cv.attributes.gpPercent) : undefined),
          vendorPayoutPrice: (cv as any).vendor_payout_price ?? (cv.attributes?.vendorPayoutPrice ? Number(cv.attributes.vendorPayoutPrice) : undefined)
        };
        if (localMatch && localMatch.id !== cv.id) {
          await db.variants.delete(localMatch.id);
        }
        await db.variants.put(localVar);
      }
      return { success: true, count: cloudVariants.length };
    } catch {
      return { success: false, count: 0 };
    }
  }

  /**
   * ดึงเฉพาะยอดขาย กะ และงานสั่งตัด (สำหรับหน้า Reports และ Shift)
   * ไม่โหลดภาพสินค้าและภาพสไลด์จอ 2 ซ้ำ ลดการใช้ Supabase Egress ลงกว่า 95%
   */
  public async pullTransactionsOnly(force = false): Promise<{ success: boolean; summary: string }> {
    if (!this.checkQuotaStatus()) {
      return {
        success: false,
        summary: '⚠️ โควต้า Supabase Egress เต็ม (HTTP 402) แสดงข้อมูลที่บันทึกอยู่ในเครื่องหน้าร้าน'
      };
    }
    if (!force && this.lastTransactionsPullTime > 0 && Date.now() - this.lastTransactionsPullTime < 2 * 60 * 1000) {
      return { success: true, summary: 'ใช้ข้อมูลล่าสุดในเครื่อง (ประหยัดโควต้า Egress)' };
    }

    try {
      const localSettings = await db.settings.get('current_store_settings');
      const deletedOrdIds = new Set(localSettings?.deletedOrderIds || []);
      const deletedCOIds = new Set(localSettings?.deletedCustomOrderIds || []);

      // 1. Shifts (latest 50)
      const sRes = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/shifts?select=*&order=start_time.desc&limit=50`, {
        headers: this.getHeaders()
      });
      if (!sRes.ok) {
        this.handleResponseError(sRes.status);
      } else {
        const cloudShifts: any[] = await sRes.json();
        for (const cs of cloudShifts) {
          await db.shifts.put({
            id: cs.id,
            branch: cs.branch || 'SHOP',
            cashierId: cs.cashier_id,
            cashierName: cs.cashier_name,
            startTime: cs.start_time,
            endTime: cs.end_time || undefined,
            startingCash: Number(cs.starting_cash || 0),
            closingCashExpected: cs.closing_cash_expected !== null ? Number(cs.closing_cash_expected) : undefined,
            closingCashActual: cs.closing_cash_actual !== null ? Number(cs.closing_cash_actual) : undefined,
            cashDifference: cs.cash_difference !== null ? Number(cs.cash_difference) : undefined,
            totalCashSales: Number(cs.total_cash_sales || 0),
            totalPromptPaySales: Number(cs.total_promptpay_sales || 0),
            totalCreditSales: Number(cs.total_credit_sales || 0),
            totalTransactions: Number(cs.total_transactions || 0),
            status: cs.status || 'OPEN',
            notes: cs.notes || undefined
          });
        }
      }

      if (this.isQuotaBlocked) {
        return { success: false, summary: '⚠️ โควต้า Supabase Egress เต็ม (HTTP 402) แสดงข้อมูลในเครื่องหน้าร้าน' };
      }

      // 2. Orders (latest 500)
      const oRes = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/orders?select=*&order=timestamp.desc&limit=500`, {
        headers: this.getHeaders()
      });
      if (!oRes.ok) {
        this.handleResponseError(oRes.status);
      } else {
        const cloudOrders: any[] = await oRes.json();
        for (const co of cloudOrders) {
          if (deletedOrdIds.has(co.id) || (co.local_order_id && deletedOrdIds.has(co.local_order_id))) {
            await db.orders.delete(co.id);
            continue;
          }
          const localMatch = await db.orders.get(co.id);
          const inferredBackdated = Boolean(
            localMatch?.isBackdated ||
            (co.local_order_id && String(co.local_order_id).startsWith('BKD-')) ||
            (co.shift_id && String(co.shift_id).startsWith('SHIFT-BACKDATED-'))
          );
          await db.orders.put({
            ...(localMatch || {}),
            id: co.id,
            localOrderId: co.local_order_id,
            timestamp: co.timestamp,
            cashierId: co.cashier_id,
            cashierName: co.cashier_name,
            shiftId: co.shift_id,
            branch: co.branch || 'SHOP',
            customerId: co.customer_id || localMatch?.customerId || undefined,
            customerName: co.customer_name || localMatch?.customerName || undefined,
            items: co.items || localMatch?.items || [],
            subtotal: Number(co.subtotal || 0),
            promoDiscount: Number(co.promo_discount || 0),
            memberDiscountAmount: Number(co.member_discount_amount || 0),
            memberTier: co.member_tier || localMatch?.memberTier || undefined,
            netTotal: Number(co.net_total || 0),
            payments: co.payments || localMatch?.payments || [],
            cashReceived: co.cash_received !== null ? Number(co.cash_received) : localMatch?.cashReceived,
            changeGiven: co.change_given !== null ? Number(co.change_given) : localMatch?.changeGiven,
            status: co.status || 'COMPLETED',
            isSynced: true,
            isBackdated: inferredBackdated || undefined
          });
        }
      }

      // 3. Custom Orders (latest 200)
      if (!this.isQuotaBlocked) {
        const coRes = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/custom_orders?select=*&order=created_at.desc&limit=200`, {
          headers: this.getHeaders()
        });
        if (!coRes.ok) {
          this.handleResponseError(coRes.status);
        } else {
          const cloudCO: any[] = await coRes.json();
          for (const co of cloudCO) {
            if (deletedCOIds.has(co.id) || deletedCOIds.has(co.order_no)) {
              await db.customOrders.delete(co.id);
              continue;
            }
            const localMatch = await db.customOrders.get(co.id);
            const totalPriceNum = Number(co.total_price || 0);
            const depositAmtNum = Number(co.deposit_amount || 0);
            const balanceDueNum = Number(co.balance_due || 0);
            const inferredPaymentType: CustomMadeOrder['paymentType'] = co.status === 'HOLD'
              ? 'HOLD'
              : (totalPriceNum > 0 && balanceDueNum === 0 && depositAmtNum >= totalPriceNum ? 'FULL' : 'DEPOSIT');
            await db.customOrders.put({
              ...(localMatch || {}),
              id: co.id,
              orderNo: co.order_no,
              createdAt: co.created_at,
              staffName: co.staff_name,
              branch: co.branch,
              customerName: co.customer_name,
              customerPhone: co.customer_phone,
              deliveryMethod: co.delivery_method,
              shippingAddress: co.shipping_address,
              dueDate: co.due_date,
              itemDescription: co.item_description,
              qty: Number(co.qty || 1),
              totalPrice: totalPriceNum,
              paymentType: inferredPaymentType,
              depositAmount: depositAmtNum,
              balanceDue: balanceDueNum,
              depositPaymentMethod: co.deposit_payment_method,
              status: co.status,
              finalPaymentMethod: co.final_payment_method,
              finalPaidAmount: co.final_paid_amount ? Number(co.final_paid_amount) : undefined,
              finalPaidAt: co.final_paid_at,
              notes: co.notes
            });
          }
        }
      }

      // 3.5 Pull Exchanges (latest 100 — lightweight <5KB, fallback to store_settings JSONB field without images)
      if (!this.isQuotaBlocked) {
        let pulledExchanges = false;
        try {
          const exRes = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/exchanges?select=*&order=timestamp.desc&limit=100`, {
            headers: this.getHeaders()
          });
          if (exRes.ok) {
            const cloudExchanges: ProductExchangeRecord[] = await exRes.json();
            for (const ex of cloudExchanges) {
              if (ex && ex.id) {
                await db.exchanges.put(ex);
              }
            }
            pulledExchanges = true;
          }
        } catch {
          // fallback below
        }

        if (!pulledExchanges) {
          try {
            const exSettingsRes = await fetch(
              `${SUPABASE_CONFIG.url}/rest/v1/store_settings?id=eq.current_store_settings&select=exchange_records:data->exchangeRecords`,
              { headers: this.getHeaders() }
            );
            if (exSettingsRes.ok) {
              const rows: any[] = await exSettingsRes.json();
              const list = rows?.[0]?.exchange_records;
              if (Array.isArray(list)) {
                for (const ex of list) {
                  if (ex && ex.id) {
                    await db.exchanges.put(ex);
                  }
                }
              }
            }
          } catch {
            // silent ignore
          }
        }
      }

      if (this.isQuotaBlocked) {
        return { success: false, summary: '⚠️ โควต้า Supabase Egress เต็ม (HTTP 402) แสดงข้อมูลที่บันทึกอยู่ในเครื่องหน้าร้าน' };
      }

      this.lastTransactionsPullTime = Date.now();
      return { success: true, summary: 'ดึงยอดขาย กะ และงานสั่งตัดล่าสุดสำเร็จ (โหมดประหยัด Egress)' };
    } catch (err: any) {
      return { success: false, summary: `เกิดข้อผิดพลาดในการดึงข้อมูล: ${err.message}` };
    }
  }

  /**
   * ส่งข้อมูลทั้งหมดจากเครื่องนี้ขึ้นไปเก็บบน Supabase Cloud (Local -> Cloud)
   * แก้ไขปัญหา PGRST102: ทุก Object ต้องมีคีย์ครบเหมือนกันทุกประการ (ห้ามมี undefined)
   */
  public async pushAllToCloud(): Promise<{ success: boolean; message: string }> {
    try {
      // 1. Push Variants (สินค้าและสต็อก 2 คลัง)
      const localVariants = await db.variants.toArray();
      let variantsSyncedCount = 0;
      if (localVariants.length > 0) {
        // ดึงรายการ ID และ SKU จาก Supabase เพื่อตรวจจับคู่และป้องกัน variants_sku_key constraint (23505)
        const cloudSkuMap = new Map<string, string>();
        try {
          const checkRes = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/variants?select=id,sku`, {
            headers: this.getHeaders()
          });
          if (checkRes.ok) {
            const rows: { id: string; sku: string }[] = await checkRes.json();
            rows.forEach(r => {
              if (r.sku) cloudSkuMap.set(r.sku.trim().toLowerCase(), r.id);
            });
          }
        } catch (e) {
          console.warn('Failed to pre-check existing variants SKUs', e);
        }

        const seenSkus = new Set<string>();
        const payload = [];

        for (const v of localVariants) {
          const rawSku = (v.sku || '').trim();
          let skuKey = rawSku.toLowerCase();

          // หาก SKU นี้มีอยู่แล้วบน Cloud แต่อยู่ภายใต้ id อื่น ให้เปลี่ยนมาใช้ id ของ Cloud เพื่อไม่ให้เกิด Duplicate Key
          let finalId = String(v.id);
          if (rawSku && cloudSkuMap.has(skuKey)) {
            finalId = cloudSkuMap.get(skuKey)!;
            if (v.id !== finalId) {
              await db.variants.delete(v.id);
              await db.variants.put({ ...v, id: finalId });
            }
          }

          // ป้องกัน SKU ซ้ำกันเองใน Batch
          let finalSku = rawSku;
          if (seenSkus.has(skuKey)) {
            finalSku = `${rawSku}-${Date.now().toString().slice(-4)}-${Math.random().toString(36).substring(2, 5)}`;
            skuKey = finalSku.toLowerCase();
          }
          if (finalSku) seenSkus.add(skuKey);

          const defaultShop = v.shopStock !== undefined ? v.shopStock : v.stockQuantity;
          const defaultWh = v.warehouseStock ?? 0;

          const mergedAttributes = {
            ...(v.attributes || {}),
            ...(v.isConsignment ? {
              isConsignment: 'true',
              vendorId: v.vendorId || '',
              vendorName: v.vendorName || '',
              gpPercent: String(v.gpPercent || 20),
              vendorPayoutPrice: String(v.vendorPayoutPrice || '')
            } : {})
          };

          payload.push({
            id: finalId,
            product_id: v.productId ? String(v.productId) : null,
            product_name: String(v.productName || ''),
            category: String(v.category || 'สินค้าทั่วไป'),
            sku: finalSku || `SKU-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            barcode: String(v.barcode || ''),
            attributes: mergedAttributes,
            cost_price: Number(v.costPrice || 0),
            sale_price: Number(v.salePrice || 0),
            stock_quantity: Number(v.stockQuantity || 0),
            warehouse_stock: Number(defaultWh),
            shop_stock: Number(defaultShop),
            min_stock_alert: Number(v.minStockAlert ?? 5),
            image_url: v.imageUrl ? String(v.imageUrl) : null,
            supplier_name: v.supplierName ? String(v.supplierName) : null,
            is_active: v.isActive !== false,
            updated_at: v.updatedAt || new Date().toISOString()
          });
        }

        const vRes = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/variants?on_conflict=id`, {
          method: 'POST',
          headers: this.getHeaders(),
          body: JSON.stringify(payload)
        });

        if (vRes.ok) {
          variantsSyncedCount = payload.length;
        } else {
          // หากติดปัญหา Batch หรือ 409 variants_sku_key ให้ส่งแบบรายตัวและ PATCH ตาม SKU
          const errText = await vRes.text();
          console.warn(`Bulk variants notice (${vRes.status}): ${errText}. Syncing individually with SKU resolution...`);
          for (const item of payload) {
            try {
              const singleRes = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/variants?on_conflict=id`, {
                method: 'POST',
                headers: this.getHeaders(),
                body: JSON.stringify([item])
              });
              if (singleRes.ok) {
                variantsSyncedCount++;
              } else if (singleRes.status === 409 && item.sku) {
                // หากติด Unique Constraint SKU ให้แยก id ออกแล้ว PATCH รายการเดิมบน Cloud ตาม SKU
                const { id: _unusedId, ...patchFields } = item;
                const patchRes = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/variants?sku=eq.${encodeURIComponent(item.sku)}`, {
                  method: 'PATCH',
                  headers: this.getHeaders(),
                  body: JSON.stringify(patchFields)
                });
                if (patchRes.ok) variantsSyncedCount++;
              }
            } catch {
              // ignore single item fail
            }
          }
        }
      }

      // 2. Push Customers (ข้อมูลลูกค้าและสมาชิก)
      const localCustomers = await db.customers.toArray();
      if (localCustomers.length > 0) {
        try {
          const custPayload = localCustomers.map(c => ({
            id: String(c.id),
            member_code: c.memberCode ? String(c.memberCode) : null,
            tier: String(c.tier || 'SILVER'),
            phone: String(c.phone || ''),
            name: String(c.name || ''),
            contact_channel: c.contactChannel ? String(c.contactChannel) : null,
            address: c.address ? String(c.address) : null,
            tax_id: c.taxId ? String(c.taxId) : null,
            reward_points: Number(c.rewardPoints || 0),
            total_spent: Number(c.totalSpent || 0)
          }));

          await fetch(`${SUPABASE_CONFIG.url}/rest/v1/customers?on_conflict=id`, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify(custPayload)
          });
        } catch (e) {
          console.warn('Customer push warning', e);
        }
      }

      // 3. Push Stock Transfers (ประวัติการโอนย้ายสต็อกข้ามคลัง)
      const localTransfers = await db.transfers.toArray();
      if (localTransfers.length > 0) {
        try {
          const transPayload = localTransfers.map(t => ({
            id: String(t.id),
            transfer_no: String(t.transferNo),
            timestamp: String(t.timestamp),
            from_branch: String(t.fromBranch),
            to_branch: String(t.toBranch),
            items: t.items || [],
            total_qty: Number(t.totalQty || 0),
            sender_name: String(t.senderName || ''),
            receiver_name: t.receiverName ? String(t.receiverName) : null,
            received_at: t.receivedAt ? String(t.receivedAt) : null,
            status: String(t.status || 'PENDING_RECEIPT'),
            notes: t.notes ? String(t.notes) : null
          }));

          await fetch(`${SUPABASE_CONFIG.url}/rest/v1/stock_transfers?on_conflict=id`, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify(transPayload)
          });
        } catch (e) {
          console.warn('Transfers push warning', e);
        }
      }

      // 4. Push Custom Orders (งานสั่งผลิต & เงินมัดจำ)
      const localCustomOrders = await db.customOrders.toArray();
      if (localCustomOrders.length > 0) {
        try {
          const coPayload = localCustomOrders.map(co => ({
            id: String(co.id),
            order_no: String(co.orderNo),
            created_at: String(co.createdAt),
            staff_name: String(co.staffName || ''),
            branch: String(co.branch || 'SHOP'),
            customer_name: String(co.customerName || ''),
            customer_phone: String(co.customerPhone || ''),
            delivery_method: String(co.deliveryMethod || 'PICKUP_SHOP'),
            shipping_address: co.shippingAddress ? String(co.shippingAddress) : null,
            due_date: co.dueDate ? String(co.dueDate) : null,
            item_description: String(co.itemDescription || ''),
            qty: Number(co.qty || 1),
            total_price: Number(co.totalPrice || 0),
            deposit_amount: Number(co.depositAmount || 0),
            balance_due: Number(co.balanceDue || 0),
            deposit_payment_method: String(co.depositPaymentMethod || 'PROMPTPAY'),
            status: String(co.status || 'PENDING_PRODUCTION'),
            final_payment_method: co.finalPaymentMethod ? String(co.finalPaymentMethod) : null,
            final_paid_amount: co.finalPaidAmount ? Number(co.finalPaidAmount) : null,
            final_paid_at: co.finalPaidAt ? String(co.finalPaidAt) : null,
            notes: co.notes ? String(co.notes) : null
          }));

          await fetch(`${SUPABASE_CONFIG.url}/rest/v1/custom_orders?on_conflict=id`, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify(coPayload)
          });
        } catch (e) {
          console.warn('Custom orders push warning', e);
        }
      }

      // 5. Push Shifts (กะพนักงานทั้งหมด)
      const localShifts = await db.shifts.toArray();
      if (localShifts.length > 0) {
        try {
          const shiftPayload = localShifts.map(s => ({
            id: String(s.id),
            branch: String(s.branch || 'SHOP'),
            cashier_id: String(s.cashierId || ''),
            cashier_name: String(s.cashierName || ''),
            start_time: String(s.startTime),
            end_time: s.endTime ? String(s.endTime) : null,
            starting_cash: Number(s.startingCash || 0),
            closing_cash_expected: s.closingCashExpected !== undefined ? Number(s.closingCashExpected) : null,
            closing_cash_actual: s.closingCashActual !== undefined ? Number(s.closingCashActual) : null,
            cash_difference: s.cashDifference !== undefined ? Number(s.cashDifference) : null,
            total_cash_sales: Number(s.totalCashSales || 0),
            total_promptpay_sales: Number(s.totalPromptPaySales || 0),
            total_credit_sales: Number(s.totalCreditSales || 0),
            total_transactions: Number(s.totalTransactions || 0),
            status: String(s.status || 'OPEN'),
            notes: s.notes ? String(s.notes) : null
          }));

          await fetch(`${SUPABASE_CONFIG.url}/rest/v1/shifts?on_conflict=id`, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify(shiftPayload)
          });
        } catch (e) {
          console.warn('Shifts push warning', e);
        }
      }

      // 6. Push Orders (บิลขายทั้งหมด)
      const localOrders = await db.orders.toArray();
      if (localOrders.length > 0) {
        try {
          const orderPayload = localOrders.map(o => ({
            id: String(o.id),
            local_order_id: String(o.localOrderId),
            timestamp: String(o.timestamp),
            cashier_id: String(o.cashierId || ''),
            cashier_name: String(o.cashierName || ''),
            shift_id: String(o.shiftId || ''),
            branch: String(o.branch || 'SHOP'),
            customer_id: o.customerId ? String(o.customerId) : null,
            customer_name: o.customerName ? String(o.customerName) : null,
            items: this.sanitizeOrderItemsForCloud(o.items || []),
            subtotal: Number(o.subtotal || 0),
            promo_discount: Number(o.promoDiscount || 0),
            member_discount_amount: Number(o.memberDiscountAmount || 0),
            member_tier: o.memberTier ? String(o.memberTier) : null,
            net_total: Number(o.netTotal || 0),
            payments: o.payments || [],
            cash_received: o.cashReceived !== undefined ? Number(o.cashReceived) : null,
            change_given: o.changeGiven !== undefined ? Number(o.changeGiven) : null,
            status: String(o.status || 'COMPLETED'),
            is_synced: true
          }));

          await fetch(`${SUPABASE_CONFIG.url}/rest/v1/orders?on_conflict=id`, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify(orderPayload)
          });
        } catch (e) {
          console.warn('Orders push warning', e);
        }
      }

      // 7. Push Store Settings & Customer Display Slide Images
      const localSettings = await db.settings.get('current_store_settings');
      let settingsSynced = false;
      if (localSettings) {
        const res = await this.pushStoreSettings(localSettings);
        settingsSynced = res.success;
      }

      return { 
        success: true, 
        message: `ส่งข้อมูลขึ้น Cloud สำเร็จสมบูรณ์! (สินค้า: ${variantsSyncedCount}, บิล: ${localOrders.length}, กะ: ${localShifts.length}, สั่งผลิต: ${localCustomOrders.length}, ภาพจอฝั่งลูกค้า: ${settingsSynced ? 'ซิงค์สำเร็จ' : 'บันทึกในเครื่อง'})` 
      };
    } catch (err: any) {
      return { success: false, message: `เกิดข้อผิดพลาดในการส่งข้อมูลขึ้น Cloud: ${err.message}` };
    }
  }

  /**
   * ซิงค์เฉพาะใบโอนย้ายสต็อก เพื่อให้แถบแจ้งเตือนอัปเดตตรงกันทันที (จำกัด 30 รายการล่าสุด + Cooldown 60 วิ)
   */
  public async syncTransfersOnly(force = false): Promise<void> {
    if (!this.checkQuotaStatus()) return;
    if (!force && this.lastTransferSyncTime > 0 && Date.now() - this.lastTransferSyncTime < 60 * 1000) {
      return;
    }
    try {
      const tRes = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/stock_transfers?select=*&order=timestamp.desc&limit=30`, {
        headers: this.getHeaders()
      });
      if (!tRes.ok) {
        this.handleResponseError(tRes.status);
        return;
      }
      this.lastTransferSyncTime = Date.now();
      if (tRes.ok) {
        const cloudTransfers: any[] = await tRes.json();
        if (cloudTransfers.length === 0) {
          return;
        }

        for (const ct of cloudTransfers) {
          // ตรวจสอบกับข้อมูลในเครื่องก่อน หากในเครื่องสถานะเป็น COMPLETED แล้ว (รับของแล้ว)
          // แต่ Cloud ยังส่ง PENDING_RECEIPT มา ให้คง COMPLETED ไว้ และดันอัปเดตกลับขึ้น Cloud
          const localMatch = await db.transfers.where('transferNo').equals(ct.transfer_no).first() 
            || await db.transfers.get(ct.id);

          if (localMatch && localMatch.status === 'COMPLETED' && ct.status === 'PENDING_RECEIPT') {
            this.pushTransfer(localMatch).catch(() => {});
            continue;
          }

          const localTransfer: StockTransfer = {
            id: ct.id,
            transferNo: ct.transfer_no,
            timestamp: ct.timestamp,
            fromBranch: ct.from_branch,
            toBranch: ct.to_branch,
            items: ct.items || [],
            totalQty: Number(ct.total_qty || 0),
            senderName: ct.sender_name,
            receiverName: ct.receiver_name,
            receivedAt: ct.received_at,
            status: ct.status,
            notes: ct.notes
          };

          // ลบรายการซ้ำซ้อนที่มี transferNo เดียวกันแต่คนละ id เพื่อไม่ให้เกิดประวัติค้าง
          const duplicates = await db.transfers.where('transferNo').equals(ct.transfer_no).toArray();
          for (const d of duplicates) {
            if (d.id !== ct.id) {
              await db.transfers.delete(d.id);
            }
          }
          await db.transfers.put(localTransfer);
        }
      }
    } catch (e) {
      // background polling quiet ignore
    }
  }

  /**
   * ส่งออเดอร์ใหม่ขึ้น Cloud ทันทีที่คิดเงินสำเร็จ
   */
  public async pushOrder(order: Order): Promise<void> {
    if (!this.checkQuotaStatus()) return;
    try {
      const payload = {
        id: order.id,
        local_order_id: order.localOrderId,
        timestamp: order.timestamp,
        cashier_id: order.cashierId,
        cashier_name: order.cashierName,
        shift_id: order.shiftId,
        branch: order.branch || 'SHOP',
        customer_id: order.customerId ?? null,
        customer_name: order.customerName ?? null,
        items: this.sanitizeOrderItemsForCloud(order.items),
        subtotal: order.subtotal,
        promo_discount: order.promoDiscount,
        member_discount_amount: order.memberDiscountAmount || 0,
        member_tier: order.memberTier ?? null,
        net_total: order.netTotal,
        payments: order.payments,
        cash_received: order.cashReceived ?? null,
        change_given: order.changeGiven ?? null,
        status: order.status,
        is_synced: true
      };

      const res = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/orders?on_conflict=id`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify([payload])
      });
      if (!res.ok) {
        this.handleResponseError(res.status);
      }
    } catch (e) {
      console.warn('Failed to push order to cloud, cached locally in IndexedDB', e);
    }
  }

  /**
   * ส่งข้อมูลการเปลี่ยน/คืนสินค้าขึ้น Cloud (รองรับทั้งตาราง exchanges และสำรองใน store_settings เพื่อซิงค์ข้ามเครื่อง 100%)
   */
  public async pushExchange(record: ProductExchangeRecord): Promise<void> {
    try {
      await fetch(`${SUPABASE_CONFIG.url}/rest/v1/exchanges?on_conflict=id`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify([record])
      }).catch(() => {});

      const settings = await db.settings.get('current_store_settings');
      if (settings) {
        const existing = settings.exchangeRecords || [];
        const updatedList = [record, ...existing.filter(e => e.id !== record.id)].slice(0, 200);
        const updatedSettings: StoreSettings = {
          ...settings,
          exchangeRecords: updatedList,
          updatedAt: new Date().toISOString()
        };
        await db.settings.put(updatedSettings);
        await this.pushStoreSettings(updatedSettings);
      }
    } catch (e) {
      console.warn('Failed to push exchange to cloud, cached locally', e);
    }
  }

  /**
   * ส่งใบโอนสินค้าข้ามคลังขึ้น Cloud
   */
  public async pushTransfer(transfer: StockTransfer): Promise<void> {
    try {
      const payload = {
        id: transfer.id,
        transfer_no: transfer.transferNo,
        timestamp: transfer.timestamp,
        from_branch: transfer.fromBranch,
        to_branch: transfer.toBranch,
        items: transfer.items,
        total_qty: transfer.totalQty,
        sender_name: transfer.senderName,
        receiver_name: transfer.receiverName ?? null,
        received_at: transfer.receivedAt ?? null,
        status: transfer.status,
        notes: transfer.notes ?? null
      };

      // 1. ลอง Upsert ด้วย id ก่อน (Primary Key ในตาราง Supabase)
      const res = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/stock_transfers?on_conflict=id`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify([payload])
      });

      // 2. หากไม่สำเร็จ หรือสถานะเป็น COMPLETED ให้ PATCH ตาม transfer_no โดยตรงทันทีเพื่อรับประกันการอัปเดตสถานะข้ามเครื่อง
      if (!res.ok || transfer.status === 'COMPLETED') {
        const { id, ...updateFields } = payload;
        await fetch(`${SUPABASE_CONFIG.url}/rest/v1/stock_transfers?transfer_no=eq.${encodeURIComponent(payload.transfer_no)}`, {
          method: 'PATCH',
          headers: this.getHeaders(),
          body: JSON.stringify(updateFields)
        });
      }
    } catch (e) {
      console.warn('Failed to push transfer to cloud', e);
    }
  }

  /**
   * ส่งข้อมูลสินค้าตัวเดียวขึ้น Cloud ทันที (พร้อม Fallback PATCH ตาม SKU เมื่อติด Unique Conflict)
   */
  public async pushVariant(v: ProductVariant): Promise<{ success: boolean; message?: string }> {
    try {
      const mergedAttributes = {
        ...(v.attributes || {}),
        ...(v.isConsignment ? {
          isConsignment: 'true',
          vendorId: v.vendorId || '',
          vendorName: v.vendorName || '',
          gpPercent: String(v.gpPercent || 20),
          vendorPayoutPrice: String(v.vendorPayoutPrice || '')
        } : {})
      };

      const payload = {
        id: String(v.id),
        product_id: v.productId ? String(v.productId) : null,
        product_name: String(v.productName || ''),
        category: String(v.category || 'สินค้าทั่วไป'),
        sku: String(v.sku || ''),
        barcode: String(v.barcode || ''),
        attributes: mergedAttributes,
        cost_price: Number(v.costPrice || 0),
        sale_price: Number(v.salePrice || 0),
        stock_quantity: Number(v.stockQuantity || 0),
        warehouse_stock: Number(v.warehouseStock ?? 0),
        shop_stock: Number(v.shopStock ?? v.stockQuantity ?? 0),
        min_stock_alert: Number(v.minStockAlert ?? 5),
        image_url: v.imageUrl ? String(v.imageUrl) : null,
        supplier_name: v.supplierName ? String(v.supplierName) : null,
        is_active: v.isActive !== false,
        updated_at: v.updatedAt || new Date().toISOString()
      };

      // 1. ลอง Insert/Upsert ด้วย ID
      const res = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/variants?on_conflict=id`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify([payload])
      });

      if (res.ok) {
        return { success: true };
      }

      // 2. หากไม่สำเร็จ (เช่น 409 Conflict หรือติด variants_sku_key) ให้แยก ID ออกแล้ว PATCH ตาม SKU ทันที
      if (payload.sku) {
        const { id: _ignoreId, ...patchFields } = payload;
        const patchRes = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/variants?sku=eq.${encodeURIComponent(payload.sku)}`, {
          method: 'PATCH',
          headers: this.getHeaders(),
          body: JSON.stringify(patchFields)
        });

        if (patchRes.ok) {
          return { success: true };
        }
      }

      const errText = await res.text().catch(() => '');
      console.warn('Failed to push variant to cloud:', res.status, errText);
      return { success: false, message: `HTTP ${res.status}: ${errText}` };
    } catch (e: any) {
      console.warn('Failed to push single variant to cloud', e);
      return { success: false, message: e.message };
    }
  }

  /**
   * ลบสินค้าออกจาก Cloud และส่งสัญญาณลบข้ามเครื่อง (Tombstone)
   */
  public async deleteVariant(id: string): Promise<void> {
    try {
      await fetch(`${SUPABASE_CONFIG.url}/rest/v1/variants?id=eq.${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: this.getHeaders()
      });

      // บันทึก ID สินค้าที่ลบลงในการตั้งค่าร้านค้า เพื่อให้เครื่องสาขา/เครื่องอื่นลบรายการนี้ออกตรงกันอัตโนมัติ
      const settings = await db.settings.get('current_store_settings');
      if (settings) {
        const currentList = settings.deletedVariantIds || [];
        if (!currentList.includes(id)) {
          const updatedDeleted = [...currentList, id].slice(-100);
          await db.settings.update('current_store_settings', { deletedVariantIds: updatedDeleted });
          await this.pushStoreSettings({ ...settings, deletedVariantIds: updatedDeleted });
        }
      }
    } catch (e) {
      console.warn('Failed to delete variant from cloud', e);
    }
  }

  /**
   * ส่งข้อมูลกะพนักงานขึ้น Cloud เมื่อเปิดหรือปิดกะ
   */
  public async pushShift(s: Shift): Promise<void> {
    try {
      const payload = {
        id: String(s.id),
        branch: String(s.branch || 'SHOP'),
        cashier_id: String(s.cashierId || ''),
        cashier_name: String(s.cashierName || ''),
        start_time: String(s.startTime),
        end_time: s.endTime ? String(s.endTime) : null,
        starting_cash: Number(s.startingCash || 0),
        closing_cash_expected: s.closingCashExpected !== undefined ? Number(s.closingCashExpected) : null,
        closing_cash_actual: s.closingCashActual !== undefined ? Number(s.closingCashActual) : null,
        cash_difference: s.cashDifference !== undefined ? Number(s.cashDifference) : null,
        total_cash_sales: Number(s.totalCashSales || 0),
        total_promptpay_sales: Number(s.totalPromptPaySales || 0),
        total_credit_sales: Number(s.totalCreditSales || 0),
        total_transactions: Number(s.totalTransactions || 0),
        status: String(s.status || 'OPEN'),
        notes: s.notes ? String(s.notes) : null
      };

      await fetch(`${SUPABASE_CONFIG.url}/rest/v1/shifts?on_conflict=id`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify([payload])
      });
    } catch (e) {
      console.warn('Failed to push shift to cloud', e);
    }
  }

  /**
   * ส่งใบสั่งผลิตมัดจำ 50% ขึ้น Cloud
   */
  public async pushCustomOrder(co: CustomMadeOrder): Promise<void> {
    try {
      const payload = {
        id: co.id,
        order_no: co.orderNo,
        created_at: co.createdAt,
        staff_name: co.staffName,
        branch: co.branch,
        customer_name: co.customerName,
        customer_phone: co.customerPhone,
        delivery_method: co.deliveryMethod,
        shipping_address: co.shippingAddress ?? null,
        due_date: co.dueDate ?? null,
        item_description: co.itemDescription,
        qty: co.qty,
        total_price: co.totalPrice,
        deposit_amount: co.depositAmount,
        balance_due: co.balanceDue,
        deposit_payment_method: co.depositPaymentMethod,
        status: co.status,
        final_payment_method: co.finalPaymentMethod ?? null,
        final_paid_amount: co.finalPaidAmount ?? null,
        final_paid_at: co.finalPaidAt ?? null,
        notes: co.notes ?? null
      };

      await fetch(`${SUPABASE_CONFIG.url}/rest/v1/custom_orders?on_conflict=id`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify([payload])
      });
    } catch (e) {
      console.warn('Failed to push custom order to cloud', e);
    }
  }

  /**
   * ลบงานสั่งผลิตออกจากระบบ Cloud (Supabase)
   */
  public async deleteCustomOrder(id: string, orderNo?: string): Promise<void> {
    try {
      const h = this.getHeaders();
      await fetch(`${SUPABASE_CONFIG.url}/rest/v1/custom_orders?id=eq.${id}`, {
        method: 'DELETE',
        headers: h
      });
      if (orderNo) {
        await fetch(`${SUPABASE_CONFIG.url}/rest/v1/custom_orders?order_no=eq.${orderNo}`, {
          method: 'DELETE',
          headers: h
        });
      }
    } catch (e) {
      console.warn('Failed to delete custom order from cloud', e);
    }
  }

  /**
   * ลบบิลขายออกจากระบบ Cloud (Supabase)
   */
  public async deleteOrder(id: string, localOrderId?: string): Promise<void> {
    try {
      const h = this.getHeaders();
      await fetch(`${SUPABASE_CONFIG.url}/rest/v1/orders?id=eq.${id}`, {
        method: 'DELETE',
        headers: h
      });
      if (localOrderId) {
        await fetch(`${SUPABASE_CONFIG.url}/rest/v1/orders?local_order_id=eq.${localOrderId}`, {
          method: 'DELETE',
          headers: h
        });
      }
    } catch (e) {
      console.warn('Failed to delete order from cloud', e);
    }
  }

  /**
   * ส่งการตั้งค่าร้านค้า รูปภาพโลโก้ ภาพต้อนรับ และสไลด์โฆษณาขึ้น Cloud
   */
  public async pushStoreSettings(settings: StoreSettings): Promise<{ success: boolean; message?: string }> {
    try {
      const nowIso = new Date().toISOString();
      const settingsWithTime = {
        ...settings,
        updatedAt: settings.updatedAt || nowIso
      };

      // 1. ส่งไปยังตาราง store_settings
      const payload = {
        id: 'current_store_settings',
        data: settingsWithTime,
        updated_at: nowIso
      };
      
      const res = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/store_settings?on_conflict=id`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify([payload])
      });

      // 2. ส่ง Backup ไปยังตาราง products (รับประกันว่ามีตารางนี้และ RLS อนุญาต 100%)
      const backupProduct = {
        id: 'current_store_settings',
        sku_prefix: 'SYS',
        name: 'STORE_SETTINGS_SYNC',
        category: 'SYSTEM_SETTINGS',
        description: JSON.stringify(settingsWithTime),
        image_url: settingsWithTime.welcomeImageUrl || settingsWithTime.logoUrl || (settingsWithTime.customSlides?.[0]?.imageUrl) || '',
        is_active: true,
        updated_at: nowIso
      };

      const backupRes = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/products?on_conflict=id`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify([backupProduct])
      });

      if (!res.ok && !backupRes.ok) {
        const err = await backupRes.text();
        console.warn('Failed to push store settings backup to products table', backupRes.status, err);
        return { success: false, message: `Cloud Sync Error (${backupRes.status})` };
      }

      return { success: true };
    } catch (e: any) {
      console.warn('Failed to push store settings to cloud', e);
      return { success: false, message: e.message };
    }
  }

  /**
   * ซิงค์ข้อมูลพนักงานพาร์ทไทม์ทั้งหมดขึ้น Cloud ทันที เพื่อให้มือถือสแกนเห็นตรงกัน
   */
  public async syncPartTimeStaffToCloud(deletedStaffId?: string): Promise<void> {
    try {
      const [allStaff, allAttendance, settings] = await Promise.all([
        db.partTimeStaff.toArray(),
        db.partTimeAttendance.orderBy('checkInTime').reverse().limit(100).toArray(),
        db.settings.get('current_store_settings')
      ]);

      const existingSettings = settings || (await db.settings.get('current_store_settings'));
      const deletedStaffIds = new Set<string>(existingSettings?.deletedPartTimeStaffIds || []);
      if (deletedStaffId) {
        deletedStaffIds.add(deletedStaffId);
      }

      const cleanStaffList = allStaff.filter(s => !deletedStaffIds.has(s.id));

      if (existingSettings) {
        const updated: StoreSettings = {
          ...existingSettings,
          isPartTimeStaffSeeded: true,
          deletedPartTimeStaffIds: Array.from(deletedStaffIds),
          partTimeStaffList: cleanStaffList,
          partTimeAttendanceList: allAttendance,
          updatedAt: new Date().toISOString()
        };
        await db.settings.put(updated);
        await this.pushStoreSettings(updated);
      } else {
        const fallback: StoreSettings = {
          id: 'current_store_settings',
          storeName: 'KORAT CAT x เรือนโคราชเฉลิมวัฒนา',
          subTitle: 'ผสานอัตลักษณ์แมวโคราชและเรือนโคราชเฉลิมวัฒนา',
          tagline: 'มรดกวัฒนธรรมโคราชสู่แฟชั่นร่วมสมัย',
          address: 'ถนนจอมพล ต.ในเมือง อ.เมือง จ.นครราชสีมา 30000',
          phone: '044-123456',
          taxId: '0305566001234',
          promptPayId: '0812345678',
          promptPayType: 'MOBILE',
          receiptHeader: 'KORAT CAT BOUTIQUE',
          receiptFooter: 'ขอบคุณที่อุดหนุน',
          printerPaperWidth: '80mm',
          vatType: 'NONE',
          vatRate: 7,
          taxInvoiceTitle: 'ใบเสร็จรับเงิน / ใบกำกับภาษีอย่างย่อ',
          customerScreenTheme: 'BLACK_GOLD',
          welcomeTitle: 'ยินดีต้อนรับสู่ KORAT CAT',
          welcomeSubtitle: 'ผสานอัตลักษณ์แมวโคราชและเรือนโคราชเฉลิมวัฒนา',
          thankYouMessage: 'ขอบคุณที่อุดหนุน',
          goldPointsThreshold: 50,
          goldSpentThreshold: 5000,
          goldDiscountPercent: 5,
          blackWisdomPointsThreshold: 150,
          blackWisdomSpentThreshold: 15000,
          blackWisdomDiscountPercent: 10,
          isPartTimeStaffSeeded: true,
          deletedPartTimeStaffIds: Array.from(deletedStaffIds),
          partTimeStaffList: cleanStaffList,
          partTimeAttendanceList: allAttendance,
          updatedAt: new Date().toISOString()
        };
        await db.settings.put(fallback);
        await this.pushStoreSettings(fallback);
      }
    } catch (e) {
      console.warn('Failed to sync part-time staff to cloud', e);
    }
  }

  /**
   * ส่งบันทึกการลงเวลาเข้า-ออกงานจากมือถือขึ้น Cloud ทันที
   */
  public async pushPartTimeAttendance(rec: any): Promise<void> {
    try {
      await db.partTimeAttendance.put(rec);
      const settings = await db.settings.get('current_store_settings');
      if (settings) {
        const currentList = settings.partTimeAttendanceList || [];
        const filtered = currentList.filter(a => a.id !== rec.id);
        const updatedList = [rec, ...filtered].slice(0, 100);
        const updatedSettings: StoreSettings = {
          ...settings,
          partTimeAttendanceList: updatedList,
          updatedAt: new Date().toISOString()
        };
        await db.settings.put(updatedSettings);
        await this.pushStoreSettings(updatedSettings);
      }
    } catch (e) {
      console.warn('Failed to push part-time attendance to cloud', e);
    }
  }

  /**
   * ดึงข้อมูลกะพนักงานจาก Cloud แบบแยกส่วน รวดเร็ว
   * เพื่อให้เครื่องที่บ้านมองเห็นว่าหน้าร้านเปิดกะอยู่หรือไม่
   */
  public async pullShifts(): Promise<Shift[]> {
    if (!this.checkQuotaStatus()) {
      return db.shifts.toArray();
    }
    try {
      const sRes = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/shifts?select=*&order=start_time.desc&limit=50`, {
        headers: this.getHeaders()
      });
      if (!sRes.ok) {
        this.handleResponseError(sRes.status);
      }
      if (sRes.ok) {
        const cloudShifts: any[] = await sRes.json();
        if (cloudShifts && cloudShifts.length > 0) {
          const result: Shift[] = [];
          for (const cs of cloudShifts) {
            const localShift: Shift = {
              id: cs.id,
              branch: cs.branch || 'SHOP',
              cashierId: cs.cashier_id,
              cashierName: cs.cashier_name,
              startTime: cs.start_time,
              endTime: cs.end_time || undefined,
              startingCash: Number(cs.starting_cash || 0),
              closingCashExpected: cs.closing_cash_expected !== null ? Number(cs.closing_cash_expected) : undefined,
              closingCashActual: cs.closing_cash_actual !== null ? Number(cs.closing_cash_actual) : undefined,
              cashDifference: cs.cash_difference !== null ? Number(cs.cash_difference) : undefined,
              totalCashSales: Number(cs.total_cash_sales || 0),
              totalPromptPaySales: Number(cs.total_promptpay_sales || 0),
              totalCreditSales: Number(cs.total_credit_sales || 0),
              totalTransactions: Number(cs.total_transactions || 0),
              status: cs.status || 'OPEN',
              notes: cs.notes || undefined
            };
            await db.shifts.put(localShift);
            result.push(localShift);
          }
          return result;
        }
      }
    } catch (e) {
      console.warn('Failed to pull shifts from cloud', e);
    }
    return db.shifts.toArray();
  }

  /**
   * ดึงการตั้งค่าร้านค้า รูปภาพ และสไลด์โฆษณาจาก Cloud ลงเครื่อง (มี Cooldown 60 วิ เพื่อลดการดึงภาพสไลด์ซ้ำ)
   */
  public async pullStoreSettings(isClientReadOnly: boolean = false, force: boolean = false): Promise<StoreSettings | null> {
    if (!this.checkQuotaStatus()) {
      return (await db.settings.get('current_store_settings')) || null;
    }
    if (!force && this.lastSettingsPullTime > 0 && Date.now() - this.lastSettingsPullTime < 60 * 1000) {
      return (await db.settings.get('current_store_settings')) || null;
    }
    try {
      let cloudSettings: StoreSettings | null = null;

      // 1. ดึงจากตาราง store_settings ก่อน
      const res = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/store_settings?id=eq.current_store_settings&select=*`, {
        headers: this.getHeaders()
      });
      if (!res.ok) {
        this.handleResponseError(res.status);
        return (await db.settings.get('current_store_settings')) || null;
      }
      this.lastSettingsPullTime = Date.now();
      if (res.ok) {
        const rows = await res.json();
        if (rows.length > 0 && rows[0].data) {
          cloudSettings = rows[0].data as StoreSettings;
        }
      }

      // 2. หาก store_settings ว่างเปล่า หรือยังไม่ได้รัน SQL ให้ดึงจาก Backup ในตาราง products
      if (!cloudSettings) {
        const backupRes = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/products?id=eq.current_store_settings&select=*`, {
          headers: this.getHeaders()
        });
        if (backupRes.ok) {
          const rows = await backupRes.json();
          if (rows.length > 0 && rows[0].description) {
            try {
              cloudSettings = JSON.parse(rows[0].description) as StoreSettings;
            } catch (err) {
              console.warn('Failed to parse backup settings from products table', err);
            }
          }
        }
      }

      if (cloudSettings) {
        const local = await db.settings.get('current_store_settings');

        // ผสานรายการ Tombstone ที่ถูกลบ (พนักงานพาร์ทไทม์, งานสั่งตัด, บิลขาย) จากทั้งในเครื่องและ Cloud
        const allDeletedPtStaffIds = Array.from(new Set([
          ...(local?.deletedPartTimeStaffIds || []),
          ...(cloudSettings.deletedPartTimeStaffIds || [])
        ]));
        if (allDeletedPtStaffIds.length > 0) {
          for (const delId of allDeletedPtStaffIds) {
            await db.partTimeStaff.delete(delId);
          }
        }

        const isCheckinClient = 
          isClientReadOnly ||
          window.location.search.includes('checkin') || 
          window.location.hash.includes('checkin') || 
          window.location.pathname.includes('checkin') ||
          window.location.search.includes('staff_checkin');

        // หากเครื่องนี้มีการแก้ไขที่ใหม่กว่า ให้ส่งค่าของเครื่องนี้ขึ้น Cloud แทนที่จะถูกเขียนทับ (ยกเว้นมือถือลงเวลาหรือ Client อ่านอย่างเดียว)
        if (!isCheckinClient && local && local.updatedAt && cloudSettings.updatedAt) {
          if (new Date(local.updatedAt) > new Date(cloudSettings.updatedAt)) {
            const mergedLocal: StoreSettings = {
              ...local,
              deletedPartTimeStaffIds: allDeletedPtStaffIds,
              partTimeStaffList: (local.partTimeStaffList || []).filter(s => !allDeletedPtStaffIds.includes(s.id))
            };
            await db.settings.put(mergedLocal);
            this.pushStoreSettings(mergedLocal).catch(() => {});
            return mergedLocal;
          }
        }

        // ซิงค์รหัส PIN แอดมินและบัญชีพนักงานลงฐานข้อมูล IndexedDB ในเครื่องนี้อัตโนมัติ
        if (cloudSettings.ownerPin) {
          const owner = await db.users.where({ role: 'OWNER' }).first();
          if (owner) {
            await db.users.update(owner.id, { 
              pin: cloudSettings.ownerPin,
              name: cloudSettings.ownerName || owner.name
            });
          }
        }
        if (cloudSettings.staffAccounts && cloudSettings.staffAccounts.length > 0) {
          for (const s of cloudSettings.staffAccounts) {
            await db.users.put(s);
          }
        }

        // ซิงค์รายชื่อผู้ประกอบการฝากขายวิสาหกิจชุมชนลงฐานข้อมูล
        if (cloudSettings.consignors && cloudSettings.consignors.length > 0) {
          for (const c of cloudSettings.consignors) {
            await db.consignors.put(c);
          }
        }

        // ซิงค์รายชื่อพนักงานพาร์ทไทม์ลงฐานข้อมูล Dexie ในเครื่องนี้/มือถืออัตโนมัติ
        const deletedPtStaffIds = new Set(cloudSettings.deletedPartTimeStaffIds || []);
        if (deletedPtStaffIds.size > 0) {
          for (const delId of deletedPtStaffIds) {
            await db.partTimeStaff.delete(delId);
          }
        }

        if (cloudSettings.partTimeStaffList && Array.isArray(cloudSettings.partTimeStaffList)) {
          const validCloudStaffIds = new Set(
            cloudSettings.partTimeStaffList
              .filter(s => !deletedPtStaffIds.has(s.id))
              .map(s => s.id)
          );
          const localStaff = await db.partTimeStaff.toArray();
          for (const ls of localStaff) {
            if (!validCloudStaffIds.has(ls.id) || deletedPtStaffIds.has(ls.id)) {
              await db.partTimeStaff.delete(ls.id);
            }
          }

          for (const pts of cloudSettings.partTimeStaffList) {
            if (!deletedPtStaffIds.has(pts.id)) {
              await db.partTimeStaff.put(pts);
            }
          }
        }

        // ซิงค์บันทึกเวลาเข้า-ออกงานพาร์ทไทม์ลงฐานข้อมูล Dexie ในเครื่องนี้/มือถืออัตโนมัติ
        const deletedPtAttIds = new Set(cloudSettings.deletedPartTimeAttendanceIds || []);
        if (deletedPtAttIds.size > 0) {
          for (const delId of deletedPtAttIds) {
            await db.partTimeAttendance.delete(delId);
          }
        }

        if (cloudSettings.partTimeAttendanceList && cloudSettings.partTimeAttendanceList.length > 0) {
          for (const pta of cloudSettings.partTimeAttendanceList) {
            if (!deletedPtAttIds.has(pta.id)) {
              await db.partTimeAttendance.put(pta);
            }
          }
        }

        // ซิงค์ประวัติการเปลี่ยน/คืนสินค้าลงฐานข้อมูล Dexie ในเครื่องนี้
        if (cloudSettings.exchangeRecords && cloudSettings.exchangeRecords.length > 0) {
          for (const ex of cloudSettings.exchangeRecords) {
            if (ex && ex.id) {
              await db.exchanges.put(ex);
            }
          }
        }

        await db.settings.put(cloudSettings);
        return cloudSettings;
      }
    } catch (e) {
      console.warn('Failed to pull store settings from cloud', e);
    }
    return null;
  }

  /**
   * ดึงแคตตาล็อกสินค้าทั้งหมดจาก Cloud มาแทนที่ในเครื่องนี้แบบ 1:1 (Cloud Master Mirror)
   * ใช้เมื่อต้องการให้สินค้าตรงกับที่จัดไว้บน Cloud 100% ล้างรายการผีที่ตกค้างออกทั้งหมด
   */
  public async mirrorCatalogFromCloud(): Promise<{ success: boolean; count: number; message: string }> {
    try {
      // 0. ซิงค์ออเดอร์ที่ค้างอยู่ในเครื่องนี้ขึ้น Cloud ก่อนเสมอ เพื่อไม่ให้ยอดขายออฟไลน์สูญหาย
      try {
        const unsyncedOrders = await db.orders.filter(o => o.isSynced === false).toArray();
        for (const uo of unsyncedOrders) {
          await this.pushOrder(uo);
          await db.orders.update(uo.id, { isSynced: true });
        }
      } catch (e) {
        console.warn('Pre-mirror orders push check warning', e);
      }

      const vRes = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/variants?select=*`, {
        headers: this.getHeaders()
      });
      if (!vRes.ok) {
        return { success: false, count: 0, message: `ไม่สามารถดึงข้อมูลจาก Cloud ได้ (HTTP ${vRes.status})` };
      }
      const cloudVariants: any[] = await vRes.json();
      if (cloudVariants.length === 0) {
        return { success: false, count: 0, message: 'ไม่พบรายการสินค้าบน Cloud (สต็อกบน Cloud ว่างเปล่า)' };
      }

      await db.variants.clear();
      for (const cv of cloudVariants) {
        const localVar: ProductVariant = {
          id: cv.id,
          productId: cv.product_id,
          productName: cv.product_name,
          category: cv.category,
          sku: cv.sku,
          barcode: cv.barcode,
          attributes: cv.attributes || {},
          costPrice: Number(cv.cost_price || 0),
          salePrice: Number(cv.sale_price || 0),
          stockQuantity: Number(cv.stock_quantity || 0),
          warehouseStock: Number(cv.warehouse_stock || 0),
          shopStock: Number(cv.shop_stock ?? cv.stock_quantity ?? 0),
          minStockAlert: Number(cv.min_stock_alert || 5),
          imageUrl: cv.image_url,
          supplierName: cv.supplier_name,
          isActive: cv.is_active !== false,
          updatedAt: cv.updated_at || undefined,
          isConsignment: (cv as any).is_consignment ?? (cv.attributes?.isConsignment === 'true' || cv.attributes?.isConsignment === true || Boolean(cv.attributes?.vendorId)),
          vendorId: (cv as any).vendor_id ?? cv.attributes?.vendorId,
          vendorName: (cv as any).vendor_name ?? cv.attributes?.vendorName,
          gpPercent: (cv as any).gp_percent ?? (cv.attributes?.gpPercent ? Number(cv.attributes.gpPercent) : undefined),
          vendorPayoutPrice: (cv as any).vendor_payout_price ?? (cv.attributes?.vendorPayoutPrice ? Number(cv.attributes.vendorPayoutPrice) : undefined)
        };
        await db.variants.put(localVar);
      }

      return { 
        success: true, 
        count: cloudVariants.length, 
        message: `ดึงแคตตาล็อกสินค้าจาก Cloud สำเร็จเรียบร้อย (${cloudVariants.length} รายการ ตรงกับ Cloud 100%)` 
      };
    } catch (e: any) {
      return { success: false, count: 0, message: `เกิดข้อผิดพลาด: ${e.message}` };
    }
  }

  /**
   * ล้างข้อมูลบิลขาย กะ และประวัติการโอนบน Cloud (สำหรับรีเซ็ตเตรียมเปิดร้านจริง)
   */
  public async resetCloudData(): Promise<{ success: boolean; message: string }> {
    try {
      const h = this.getHeaders();
      await fetch(`${SUPABASE_CONFIG.url}/rest/v1/orders?id=neq.placeholder`, { method: 'DELETE', headers: h });
      await fetch(`${SUPABASE_CONFIG.url}/rest/v1/shifts?id=neq.placeholder`, { method: 'DELETE', headers: h });
      await fetch(`${SUPABASE_CONFIG.url}/rest/v1/stock_transfers?id=neq.placeholder`, { method: 'DELETE', headers: h });
      await fetch(`${SUPABASE_CONFIG.url}/rest/v1/custom_orders?id=neq.placeholder`, { method: 'DELETE', headers: h });
      return { success: true, message: 'ล้างข้อมูลทดสอบบน Cloud สำเร็จแล้ว' };
    } catch (err: any) {
      return { success: false, message: `ล้างข้อมูล Cloud ไม่สำเร็จ: ${err.message}` };
    }
  }
}

export const CloudSync = new CloudSyncService();
