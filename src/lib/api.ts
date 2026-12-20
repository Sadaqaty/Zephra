import { supabase } from './supabase';
import type {
  LeadAlert,
  LeadCategory,
  MapLead,
  MapStats,
  Order,
  OrderLead,
  PricingTier,
  Territory,
} from './database';

export interface ApiResult<T> {
  data: T | null;
  error: string | null;
}

function fail<T>(message: string): ApiResult<T> {
  return { data: null, error: message };
}

function message(err: any, fallback: string): string {
  return String(err?.message ?? err?.error ?? err ?? '') || fallback;
}

// ---------------------------------------------------------------------------
// LEADS (masked — contact fields never leave the server here)
// ---------------------------------------------------------------------------

export async function fetchLeadsInBounds(
  minLat: number,
  minLng: number,
  maxLat: number,
  maxLng: number,
  category: string | null,
  limit = 1000,
): Promise<ApiResult<MapLead[]>> {
  try {
    const { data, error } = await supabase.rpc('get_leads_in_bounds', {
      min_lat: minLat,
      min_lng: minLng,
      max_lat: maxLat,
      max_lng: maxLng,
      p_category: category && category !== 'All Categories' ? category : null,
      p_limit: limit,
    });
    if (error) return fail(message(error, 'Could not load leads'));
    return { data: (data as MapLead[]) ?? [], error: null };
  } catch (err) {
    return fail(message(err, 'Could not load leads'));
  }
}

export async function fetchLeadCategories(): Promise<ApiResult<LeadCategory[]>> {
  try {
    const { data, error } = await supabase.rpc('get_lead_categories');
    if (error) return fail(message(error, 'Could not load categories'));
    return { data: (data as LeadCategory[]) ?? [], error: null };
  } catch (err) {
    return fail(message(err, 'Could not load categories'));
  }
}

export async function fetchMapStats(): Promise<ApiResult<MapStats>> {
  try {
    const { data, error } = await supabase.rpc('get_map_stats');
    if (error) return fail(message(error, 'Could not load stats'));
    // get_map_stats is declared RETURNS TABLE, so PostgREST answers with a
    // one-element array. Taking data[0] instead of the array is what keeps
    // the landing page from rendering "NaN" for every stat.
    const row = Array.isArray(data) ? (data[0] as MapStats | undefined) : (data as MapStats | null);
    return { data: row ?? null, error: null };
  } catch (err) {
    return fail(message(err, 'Could not load stats'));
  }
}

export async function countLeadsInBounds(
  minLat: number,
  minLng: number,
  maxLat: number,
  maxLng: number,
  category: string | null,
): Promise<number | null> {
  try {
    const { data, error } = await supabase.rpc('count_leads_in_bounds', {
      min_lat: minLat,
      min_lng: minLng,
      max_lat: maxLat,
      max_lng: maxLng,
      p_category: category && category !== 'All Categories' ? category : null,
    });
    if (error) return null;
    return Number(data ?? 0);
  } catch {
    return null;
  }
}

/** How many leads fall inside a polygon the user is currently drawing. */
export async function countLeadsInPolygon(geojson: any): Promise<number | null> {
  try {
    const { data, error } = await supabase.rpc('count_leads_in_polygon', {
      p_geojson: geojson,
    });
    if (error) return null;
    return Number(data ?? 0);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// ORDERS
// ---------------------------------------------------------------------------

export interface CreateOrderInput {
  lead_count: number;
  category: string | null;
  polygon_geojson?: any;
  payment_method: 'jazzcash' | 'easypaisa' | 'stripe' | 'test';
}

export async function createOrder(
  input: CreateOrderInput,
): Promise<ApiResult<{ order: Order; quoted_price_pkr: number; available: number }>> {
  try {
    const { data, error } = await supabase.functions.invoke('create-order', {
      body: input,
    });
    if (error) {
      // functions.invoke surfaces the HTTP body in error.message for non-2xx
      const parsed = parseFunctionError(error);
      return fail(parsed);
    }
    if (!data?.order) return fail('Could not create order');
    return {
      data: {
        order: data.order as Order,
        quoted_price_pkr: Number(data.quoted_price_pkr ?? 0),
        available: Number(data.available ?? 0),
      },
      error: null,
    };
  } catch (err) {
    return fail(message(err, 'Could not create order'));
  }
}

export async function confirmPayment(
  orderId: number,
): Promise<ApiResult<{ order: Order; fulfillment: any }>> {
  try {
    const { data, error } = await supabase.functions.invoke('confirm-payment', {
      body: { order_id: orderId },
    });
    if (error) return fail(parseFunctionError(error));
    if (!data?.order) return fail('Payment could not be confirmed');
    return { data, error: null };
  } catch (err) {
    return fail(message(err, 'Payment could not be confirmed'));
  }
}

/**
 * Result of preparing an order for payment.
 *
 * - `test`      → PAYMENT_MODE is not live; call confirmPayment as before.
 * - `jazzcash`  → signed hosted-checkout form; POST it to `form_action` as a
 *                 real navigation. The page leaves the SPA and never comes
 *                 back through React — JazzCash returns the buyer to the
 *                 return URL, which bounces them into /vault.
 */
export interface PaymentInitiation {
  mode: 'test' | 'jazzcash';
  form_action?: string;
  fields?: Record<string, string>;
  already_fulfilled?: boolean;
}

/**
 * Asks the server to prepare payment for an order. In live mode this is the
 * ONLY way to get gateway form fields — the amount and signature are built
 * server-side and never exposed to the browser.
 */
export async function initiatePayment(
  orderId: number,
  mobileNumber?: string,
): Promise<ApiResult<PaymentInitiation>> {
  try {
    const { data, error } = await supabase.functions.invoke('jazzcash-initiate', {
      body: { order_id: orderId, mobile_number: mobileNumber ?? '' },
    });
    if (error) return fail(parseFunctionError(error));
    if (!data?.mode) return fail('Could not prepare the payment');
    return { data: data as PaymentInitiation, error: null };
  } catch (err) {
    return fail(message(err, 'Could not prepare the payment'));
  }
}

/**
 * Auto-submits a hidden form to the payment gateway. This is a full page
 * navigation on purpose: the buyer must land on JazzCash's own domain to pay,
 * so the SPA unloads here and the return leg re-enters at /vault.
 */
export function submitGatewayForm(action: string, fields: Record<string, string>): void {
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = action;
  form.setAttribute('aria-hidden', 'true');
  form.style.display = 'none';

  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }

  document.body.appendChild(form);
  form.submit();
}

/** Edge Function errors arrive as a stringified body — extract the message. */
function parseFunctionError(error: any): string {
  const raw = String(error?.message ?? error ?? '');
  try {
    const start = raw.indexOf('{');
    if (start >= 0) {
      const parsed = JSON.parse(raw.slice(start));
      if (parsed?.error) return parsed.error;
    }
  } catch {
    /* not JSON */
  }
  if (raw.includes('Failed to fetch') || raw.includes('NetworkError')) {
    return 'Could not reach the server. Check your connection and try again.';
  }
  return raw || 'Request failed';
}

export async function fetchOrders(): Promise<ApiResult<Order[]>> {
  try {
    const { data, error } = await supabase
      .from('orders')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) return fail(message(error, 'Could not load orders'));
    return { data: (data as Order[]) ?? [], error: null };
  } catch (err) {
    return fail(message(err, 'Could not load orders'));
  }
}

export async function fetchOrderLeads(orderId: number): Promise<ApiResult<OrderLead[]>> {
  try {
    const { data, error } = await supabase
      .from('order_leads')
      .select('lead_snapshot')
      .eq('order_id', orderId);
    if (error) return fail(message(error, 'Could not load purchased leads'));
    return {
      data: ((data ?? []) as { lead_snapshot: OrderLead }[]).map((r) => r.lead_snapshot),
      error: null,
    };
  } catch (err) {
    return fail(message(err, 'Could not load purchased leads'));
  }
}

export async function recordDownload(orderId: number): Promise<void> {
  try {
    await supabase
      .from('order_leads')
      .update({ downloaded_at: new Date().toISOString() })
      .eq('order_id', orderId);
  } catch {
    /* non-critical */
  }
}

export async function fetchPricingTiers(): Promise<ApiResult<PricingTier[]>> {
  try {
    const { data, error } = await supabase.from('pricing_tiers').select('*').order('min_leads');
    if (error) return fail(message(error, 'Could not load pricing'));
    return { data: (data as PricingTier[]) ?? [], error: null };
  } catch (err) {
    return fail(message(err, 'Could not load pricing'));
  }
}

// ---------------------------------------------------------------------------
// TERRITORIES (digital fences)
// ---------------------------------------------------------------------------

export async function fetchTerritories(): Promise<ApiResult<Territory[]>> {
  try {
    const { data, error } = await supabase.rpc('get_my_territories');
    if (error) return fail(message(error, 'Could not load territories'));
    return { data: (data as Territory[]) ?? [], error: null };
  } catch (err) {
    return fail(message(err, 'Could not load territories'));
  }
}

export async function createTerritory(input: {
  name: string;
  description?: string;
  category_filter?: string | null;
  geojson: any;
}): Promise<ApiResult<Territory>> {
  try {
    const { data, error } = await supabase
      .from('territories')
      .insert({
        name: input.name.trim(),
        description: input.description?.trim() || null,
        category_filter:
          input.category_filter && input.category_filter !== 'All Categories'
            ? input.category_filter
            : null,
        geojson: input.geojson,
      })
      .select()
      .single();
    if (error) return fail(mapTerritoryError(error));
    return { data: data as Territory, error: null };
  } catch (err) {
    return fail(message(err, 'Could not save territory'));
  }
}

function mapTerritoryError(error: any): string {
  const msg = String(error?.message ?? '').toLowerCase();
  if (msg.includes('self-intersecting') || msg.includes('redraw')) {
    return 'That shape crosses over itself. Please redraw the fence.';
  }
  if (msg.includes('at least 3 vertices') || msg.includes('polygon')) {
    return 'Draw a fence with at least 3 points.';
  }
  if (msg.includes('name')) return 'Please give the territory a name.';
  if (msg.includes('row-level security') || msg.includes('policy')) {
    // Ownership is stamped by a database trigger, so reaching this usually
    // means the session expired between the page load and the save.
    return 'Your session expired before the fence was saved. Please sign in again.';
  }
  return message(error, 'Could not save territory');
}

export async function updateTerritory(
  id: string,
  patch: Partial<Pick<Territory, 'name' | 'description' | 'is_active' | 'notify_email' | 'category_filter'>>,
): Promise<ApiResult<Territory>> {
  try {
    const { data, error } = await supabase
      .from('territories')
      .update(patch)
      .eq('id', id)
      .select()
      .single();
    if (error) return fail(mapTerritoryError(error));
    return { data: data as Territory, error: null };
  } catch (err) {
    return fail(message(err, 'Could not update territory'));
  }
}

export async function deleteTerritory(id: string): Promise<ApiResult<null>> {
  try {
    const { error } = await supabase.from('territories').delete().eq('id', id);
    if (error) return fail(message(error, 'Could not delete territory'));
    return { data: null, error: null };
  } catch (err) {
    return fail(message(err, 'Could not delete territory'));
  }
}

// ---------------------------------------------------------------------------
// ALERTS
// ---------------------------------------------------------------------------

export async function fetchAlerts(limit = 50): Promise<ApiResult<LeadAlert[]>> {
  try {
    const { data, error } = await supabase.rpc('get_my_alerts', { p_limit: limit });
    if (error) return fail(message(error, 'Could not load alerts'));
    return { data: (data as LeadAlert[]) ?? [], error: null };
  } catch (err) {
    return fail(message(err, 'Could not load alerts'));
  }
}

/** Manually drain pending alerts (useful before cron is configured). */
export async function sendPendingAlerts(): Promise<ApiResult<{ sent: number }>> {
  try {
    const { data, error } = await supabase.functions.invoke('send-territory-alerts', {
      body: { source: 'user' },
    });
    if (error) return fail(parseFunctionError(error));
    return { data: { sent: Number(data?.sent ?? 0) }, error: null };
  } catch (err) {
    return fail(message(err, 'Could not send alerts'));
  }
}
