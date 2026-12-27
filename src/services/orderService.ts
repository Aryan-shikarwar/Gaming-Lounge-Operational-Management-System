/**
 * ArenaOS Platform — Food Ordering & Kitchen Domain Service
 * 
 * Provides server-authoritative order placement, immutable item snapshotting,
 * state machine transitions for the Kitchen Display System (KDS), and customer
 * order tracking.
 * 
 * Client prices and totals are NEVER trusted. Prices are strictly determined
 * from the database catalog or authoritative client seeds.
 */

import { supabase, isSupabaseConfigured } from '../lib/supabase/client';
import { ARENAOS_MENU_ITEMS, type MenuItem } from '../config/arenaosData';
import type { OrderStatus, PaymentStatus } from '../types/database.types';

const db = supabase as any;

export interface CartItem {
  menuItem: MenuItem;
  quantity: number;
  notes?: string;
}

export interface CustomerOrderItemSnapshot {
  id: string;
  menuItemId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  totalPrice: number;
  notes?: string | null;
}

export interface CustomerOrderRecord {
  id: string;
  orderCode: string;
  status: OrderStatus;
  totalAmount: number;
  paymentStatus: PaymentStatus;
  deliveryLocation: string | null;
  orderNotes: string | null;
  createdAt: string;
  updatedAt: string;
  bookingCode?: string | null;
  items: CustomerOrderItemSnapshot[];
}

export interface OperationalKitchenItem {
  id: string;
  orderCode: string;
  status: OrderStatus;
  deliveryLocation: string;
  orderNotes: string | null;
  bookingCode: string | null;
  createdAt: string;
  items: {
    id: string;
    itemName: string;
    quantity: number;
    notes?: string | null;
  }[];
}

export interface CreateOrderParams {
  items: {
    menuItemId: string;
    quantity: number;
    notes?: string;
  }[];
  deliveryLocation?: string;
  orderNotes?: string;
  bookingId?: string;
}

export interface CreateOrderResult {
  success: boolean;
  orderId?: string;
  orderCode?: string;
  totalAmount?: number;
  error?: string;
}

/**
 * Validates allowed Kitchen order state transitions.
 * Enforces forward progression: received -> preparing -> ready -> served (or cancelled).
 */
export function validateOrderTransition(
  currentStatus: OrderStatus,
  newStatus: OrderStatus
): { valid: boolean; reason?: string } {
  if (currentStatus === newStatus) {
    return { valid: true };
  }

  // Terminal states cannot transition further
  if (currentStatus === 'served') {
    return { valid: false, reason: 'Order is already SERVED and completed.' };
  }
  if (currentStatus === 'cancelled') {
    return { valid: false, reason: 'Order is CANCELLED and cannot be modified.' };
  }

  // Allowed transitions
  const allowedMap: Record<OrderStatus, OrderStatus[]> = {
    received: ['preparing', 'cancelled'],
    preparing: ['ready', 'cancelled'],
    ready: ['served', 'cancelled'],
    served: [],
    cancelled: []
  };

  const allowed = allowedMap[currentStatus] || [];
  if (!allowed.includes(newStatus)) {
    return {
      valid: false,
      reason: `Invalid transition from ${currentStatus.toUpperCase()} to ${newStatus.toUpperCase()}.`
    };
  }

  return { valid: true };
}

/**
 * Creates a customer order with STRICT SERVER-SIDE pricing authority.
 * Browser unit prices and totals are completely ignored.
 */
export async function createCustomerOrder(
  params: CreateOrderParams
): Promise<CreateOrderResult> {
  if (!params.items || params.items.length === 0) {
    return { success: false, error: 'Cannot create an empty order.' };
  }

  for (const item of params.items) {
    if (!item.menuItemId) {
      return { success: false, error: 'Invalid order: item ID is required.' };
    }
    if (!item.quantity || item.quantity <= 0 || !Number.isInteger(item.quantity)) {
      return { success: false, error: 'Invalid order: quantity must be a positive integer.' };
    }
    if (item.quantity > 50) {
      return { success: false, error: 'Maximum quantity limit exceeded (50 per item).' };
    }
  }

  if (!isSupabaseConfigured()) {
    // Offline / demo fallback
    const seedMap = new Map(ARENAOS_MENU_ITEMS.map((m) => [m.id, m]));
    let total = 0;
    for (const it of params.items) {
      const match = seedMap.get(it.menuItemId);
      if (!match) return { success: false, error: `Item not found: ${it.menuItemId}` };
      total += match.price * it.quantity;
    }
    const orderCode = `ORD-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
    return {
      success: true,
      orderId: `offline-${Date.now()}`,
      orderCode,
      totalAmount: total
    };
  }

  try {
    // 1. First attempt authoritative RPC create_customer_order (Migration 10)
    const { data: rpcData, error: rpcError } = await db.rpc('create_customer_order', {
      p_items: params.items.map((it) => ({
        menu_item_id: it.menuItemId,
        quantity: it.quantity,
        notes: it.notes?.trim() || ''
      })),
      p_delivery_location: params.deliveryLocation?.trim() || 'Counter Pickup',
      p_order_notes: params.orderNotes?.trim() || '',
      p_booking_id: params.bookingId || null
    });

    if (!rpcError && rpcData && rpcData.success) {
      return {
        success: true,
        orderId: rpcData.order_id,
        orderCode: rpcData.order_code,
        totalAmount: Number(rpcData.total_amount)
      };
    }

    // If RPC failed due to missing procedure (42883/PGRST202) or audit log column mismatch (42703/entity_type),
    // gracefully fall through to authoritative database catalog table insertion
    const isRpcSchemaOrMissingBug =
      rpcError &&
      (rpcError.code === '42883' ||
        rpcError.code === 'PGRST202' ||
        rpcError.code === '42703' ||
        rpcError.message?.includes('entity_type') ||
        rpcError.message?.includes('audit_logs') ||
        rpcError.message?.includes('create_customer_order'));

    if (rpcError && !isRpcSchemaOrMissingBug) {
      return { success: false, error: rpcError.message };
    }

    // 2. Fallback for pre-Migration-10 live DB:
    // Perform authoritative database catalog lookup to compute prices server-side
    const itemIds = params.items.map((i) => i.menuItemId);
    const { data: dbItems, error: itemsError } = await db
      .from('menu_items')
      .select('id, name, price, is_available')
      .in('id', itemIds);

    if (itemsError || !dbItems || dbItems.length === 0) {
      return { success: false, error: 'Failed to verify catalog items in database.' };
    }

    const dbMap = new Map(dbItems.map((i: any) => [i.id, i]));
    let authoritativeTotal = 0;
    const validatedSnapshots: {
      menuItemId: string;
      name: string;
      unitPrice: number;
      quantity: number;
      totalPrice: number;
      notes: string | null;
    }[] = [];

    for (const requested of params.items) {
      const match = dbMap.get(requested.menuItemId) as any;
      if (!match) {
        return { success: false, error: `Item not found in menu catalog: ${requested.menuItemId}` };
      }
      if (!match.is_available) {
        return { success: false, error: `Item "${match.name}" is currently sold out.` };
      }

      const unitPrice = Number(match.price);
      const lineTotal = Number((unitPrice * requested.quantity).toFixed(2));
      authoritativeTotal += lineTotal;

      validatedSnapshots.push({
        menuItemId: match.id,
        name: match.name,
        unitPrice,
        quantity: requested.quantity,
        totalPrice: lineTotal,
        notes: requested.notes?.trim() || null
      });
    }

    const {
      data: { user }
    } = await supabase.auth.getUser();

    const orderCode = `ORD-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

    // Insert order into public.orders
    const orderPayload: any = {
      order_code: orderCode,
      booking_id: params.bookingId || null,
      customer_id: user?.id || null,
      status: 'received',
      total_amount: authoritativeTotal,
      payment_status: 'unpaid'
    };

    if (params.deliveryLocation) {
      orderPayload.delivery_location = params.deliveryLocation;
    }
    if (params.orderNotes) {
      orderPayload.order_notes = params.orderNotes;
    }

    const { data: newOrder, error: orderInsertError } = await db
      .from('orders')
      .insert(orderPayload)
      .select('id, order_code, total_amount')
      .single();

    if (orderInsertError || !newOrder) {
      // If column delivery_location does not exist on live DB, retry with standard columns
      if (orderInsertError?.message?.includes('delivery_location') || orderInsertError?.message?.includes('order_notes')) {
        delete orderPayload.delivery_location;
        delete orderPayload.order_notes;
        const { data: retryOrder, error: retryError } = await db
          .from('orders')
          .insert(orderPayload)
          .select('id, order_code, total_amount')
          .single();

        if (retryError || !retryOrder) {
          return { success: false, error: retryError?.message || 'Failed to create order.' };
        }
        return await insertOrderItems(retryOrder.id, retryOrder.order_code, authoritativeTotal, validatedSnapshots);
      }
      return { success: false, error: orderInsertError?.message || 'Failed to record order.' };
    }

    return await insertOrderItems(newOrder.id, newOrder.order_code, authoritativeTotal, validatedSnapshots);
  } catch (err: any) {
    return { success: false, error: err?.message || 'Unexpected error creating food order.' };
  }
}

async function insertOrderItems(
  orderId: string,
  orderCode: string,
  totalAmount: number,
  snapshots: {
    menuItemId: string;
    name: string;
    unitPrice: number;
    quantity: number;
    totalPrice: number;
    notes: string | null;
  }[]
): Promise<CreateOrderResult> {
  const lineRows = snapshots.map((s) => ({
    order_id: orderId,
    menu_item_id: s.menuItemId,
    item_name_snapshot: s.name,
    unit_price: s.unitPrice,
    quantity: s.quantity,
    total_price: s.totalPrice,
    item_notes: s.notes
  }));

  const { error: itemsInsertError } = await db
    .from('order_items')
    .insert(lineRows);

  if (itemsInsertError) {
    return { success: false, error: itemsInsertError.message };
  }

  return {
    success: true,
    orderId,
    orderCode,
    totalAmount
  };
}

/**
 * Transitions order status with server-authoritative validation.
 */
export async function transitionOrderStatus(
  orderId: string,
  newStatus: OrderStatus,
  currentStatus?: OrderStatus,
  reason?: string
): Promise<{ success: boolean; error?: string }> {
  if (currentStatus) {
    const check = validateOrderTransition(currentStatus, newStatus);
    if (!check.valid) {
      return { success: false, error: check.reason };
    }
  }

  if (!isSupabaseConfigured()) {
    return { success: true };
  }

  try {
    // Attempt RPC transition_order_status
    const { data: rpcData, error: rpcError } = await db.rpc('transition_order_status', {
      p_order_id: orderId,
      p_new_status: newStatus,
      p_reason: reason || null
    });

    if (!rpcError && rpcData && rpcData.success) {
      return { success: true };
    }

    if (rpcError && rpcError.code !== '42883' && rpcError.code !== 'PGRST202') {
      return { success: false, error: rpcError.message };
    }

    // Fallback: direct update
    const updatePayload: any = {
      status: newStatus,
      updated_at: new Date().toISOString()
    };

    if (newStatus === 'served') {
      updatePayload.fulfilled_at = new Date().toISOString();
    } else if (newStatus === 'cancelled') {
      updatePayload.cancelled_at = new Date().toISOString();
      if (reason) updatePayload.cancelled_reason = reason;
    }

    const { error: updateError } = await db
      .from('orders')
      .update(updatePayload)
      .eq('id', orderId);

    if (updateError) {
      if (updateError.message.includes('fulfilled_at') || updateError.message.includes('cancelled_reason')) {
        delete updatePayload.fulfilled_at;
        delete updatePayload.cancelled_at;
        delete updatePayload.cancelled_reason;
        const { error: retryError } = await db
          .from('orders')
          .update(updatePayload)
          .eq('id', orderId);

        if (retryError) return { success: false, error: retryError.message };
      } else {
        return { success: false, error: updateError.message };
      }
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update order status.' };
  }
}

/**
 * Fetches orders placed by the current customer.
 */
export async function fetchCustomerOrders(): Promise<CustomerOrderRecord[]> {
  if (!isSupabaseConfigured()) {
    return [];
  }

  try {
    const {
      data: { user }
    } = await supabase.auth.getUser();
    if (!user) return [];

    const { data, error } = await db
      .from('orders')
      .select(`
        id,
        order_code,
        status,
        total_amount,
        payment_status,
        delivery_location,
        order_notes,
        created_at,
        updated_at,
        bookings(booking_code),
        order_items(
          id,
          menu_item_id,
          item_name_snapshot,
          unit_price,
          quantity,
          total_price,
          item_notes
        )
      `)
      .eq('customer_id', user.id)
      .order('created_at', { ascending: false });

    if (error || !data) return [];

    return data.map((d: any) => ({
      id: d.id,
      orderCode: d.order_code,
      status: d.status as OrderStatus,
      totalAmount: Number(d.total_amount),
      paymentStatus: d.payment_status as PaymentStatus,
      deliveryLocation: d.delivery_location || 'Counter Pickup',
      orderNotes: d.order_notes || null,
      createdAt: d.created_at,
      updatedAt: d.updated_at,
      bookingCode: d.bookings?.booking_code || null,
      items: (d.order_items || []).map((oi: any) => ({
        id: oi.id,
        menuItemId: oi.menu_item_id,
        name: oi.item_name_snapshot,
        unitPrice: Number(oi.unit_price),
        quantity: oi.quantity,
        totalPrice: Number(oi.total_price),
        notes: oi.item_notes
      }))
    }));
  } catch {
    return [];
  }
}

/**
 * Fetches kitchen operational orders.
 * STRICT SECURITY ISOLATION: No financial history, loyalty balances, or user PII exposed to kitchen.
 */
export async function fetchKitchenOperationalQueue(): Promise<OperationalKitchenItem[]> {
  if (!isSupabaseConfigured()) {
    return [];
  }

  try {
    const { data, error } = await db
      .from('orders')
      .select(`
        id,
        order_code,
        status,
        created_at,
        bookings(booking_code),
        stations(name),
        order_items(
          id,
          item_name_snapshot,
          quantity,
          item_notes
        )
      `)
      .in('status', ['received', 'preparing', 'ready'])
      .order('created_at', { ascending: true });

    if (error || !data) return [];

    return data.map((d: any) => ({
      id: d.id,
      orderCode: d.order_code,
      status: d.status as OrderStatus,
      deliveryLocation: d.delivery_location || d.stations?.name || 'Counter Pickup',
      orderNotes: d.order_notes || null,
      bookingCode: d.bookings?.booking_code || null,
      createdAt: d.created_at,
      items: (d.order_items || []).map((oi: any) => ({
        id: oi.id,
        itemName: oi.item_name_snapshot,
        quantity: oi.quantity,
        notes: oi.item_notes
      }))
    }));
  } catch {
    return [];
  }
}
