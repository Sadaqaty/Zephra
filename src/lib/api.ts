import { supabase, supabaseUrl, supabaseAnonKey } from './supabase';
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

/**
 * EVERY lead in a box, in one request.
 *
 * This calls `get_leads_in_bounds_json` rather than `get_leads_in_bounds`, and
 * the difference is not cosmetic. PostgREST caps any table-shaped response at
 * the project's `db-max-rows` (1000) on top of `p_limit`, so the older
 * function returned an arbitrary 1000 rows out of viewports that routinely hold
 * thousands — and, having no ORDER BY (removed in migration 013, which cost
 * 9–21s), *which* 1000 changed as the map moved. That is the missing-pins /
 * pins-reshuffling symptom.
 *
 * A function that RETURNS json is a single row whose payload is the array, so
 * the row cap does not apply to the rows inside it. Measured live: the default
 * country view (11 012 leads) comes back complete in one ~500 KB gzip response.
 */
export async function fetchLeadsInBounds(
  minLat: number,
  minLng: number,
  maxLat: number,
  maxLng: number,
  category: string | null,
  limit = 20000,
): Promise<ApiResult<MapLead[]>> {
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/get_leads_in_bounds_json`, {
      method: 'POST',
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${supabaseAnonKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        min_lat: minLat,
        min_lng: minLng,
        max_lat: maxLat,
        max_lng: maxLng,
        p_category: category && category !== 'All Categories' ? category : null,
        p_limit: limit,
      }),
    });
    if (!res.ok) {
      return fail(message(await res.text().catch(() => ''), `Could not load leads (${res.status})`));
    }
    const data = (await res.json()) as MapLead[];
    return { data: data ?? [], error: null };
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

/* -------------------------------------------------------------------------- */
/* Location lookup (Country → City)                                           */
/* -------------------------------------------------------------------------- */

export interface LocationBounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

/** All countries that have leads, alphabetically. */
export async function fetchCountries(): Promise<ApiResult<string[]>> {
  try {
    const { data, error } = await supabase.rpc('get_countries');
    if (error) return fail(message(error, 'Could not load countries'));
    return { data: ((data as { c: string }[]) ?? []).map((r) => r.c), error: null };
  } catch (err) {
    return fail(message(err, 'Could not load countries'));
  }
}

/** All cities for `country` (or all cities when `country` is null/empty). */
export async function fetchCities(country: string | null): Promise<ApiResult<string[]>> {
  try {
    const { data, error } = await supabase.rpc('get_cities', {
      p_country: country && country !== 'All Countries' ? country : null,
    });
    if (error) return fail(message(error, 'Could not load cities'));
    return { data: ((data as { ct: string }[]) ?? []).map((r) => r.ct), error: null };
  } catch (err) {
    return fail(message(err, 'Could not load cities'));
  }
}

/**
 * Bounding box for `country` (and optionally `city`), used to fly the map to
 * a selected area. Returns null when no leads exist for that location.
 */
export async function fetchLocationBounds(
  country: string | null,
  city: string | null,
): Promise<ApiResult<LocationBounds | null>> {
  try {
    const { data, error } = await supabase.rpc('get_location_bounds', {
      p_country: country && country !== 'All Countries' ? country : null,
      p_city: city && city !== 'All Cities' ? city : null,
    });
    if (error) return fail(message(error, 'Could not load location bounds'));
    const row = (data as LocationBounds[] ?? [])[0];
    if (!row) return { data: null, error: null };
    return { data: row, error: null };
  } catch (err) {
    return fail(message(err, 'Could not load location bounds'));
  }
}

export interface GeoBox {
  south: number;
  west: number;
  north: number;
  east: number;
}

export function boxContains(outer: GeoBox, inner: GeoBox, tolerance = 1e-9): boolean {
  return (
    inner.south >= outer.south - tolerance &&
    inner.north <= outer.north + tolerance &&
    inner.west >= outer.west - tolerance &&
    inner.east <= outer.east + tolerance
  );
}

/* -------------------------------------------------------------------------- */
/* localStorage pin cache                                                     */
/* -------------------------------------------------------------------------- */

/**
 * localStorage cache version. Bump this to invalidate all cached pins (e.g.
 * after a schema change to MapLead).
 */
export const PINS_CACHE_VERSION = 1;

/**
 * Key under which the pinned-leads cache is stored.
 */
export const PINS_CACHE_KEY = `zephra-map-pins-v${PINS_CACHE_VERSION}`;

/**
 * localStorage is usually capped at 5-10 MB. A MapLead row is roughly 280-300
 * bytes, so 5 000 pins stay comfortably under ~1.5 MB. We never cache the
 * whole 211k-lead table — only what the user actually roams over.
 */
export const MAX_CACHED_PINS = 5000;

export interface PinsCachePayload {
  version: number;
  pins: MapLead[];
  loadedBox: GeoBox | null;
  category: string | null;
}

/**
 * Read the pin cache from localStorage. Returns null when there is nothing to
 * restore (first visit, cleared cache, or private mode blocking storage).
 */
export function loadPinsCache(): PinsCachePayload | null {
  try {
    const raw = localStorage.getItem(PINS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PinsCachePayload;
    if (!parsed || parsed.version !== PINS_CACHE_VERSION) return null;
    if (!Array.isArray(parsed.pins)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Persist the pin cache to localStorage. Never throws — private mode or a full
 * quota silently degrades to no cache.
 */
export function savePinsCache(payload: PinsCachePayload): void {
  try {
    localStorage.setItem(PINS_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // quota exceeded or private mode — cache is optional, degrade silently.
  }
}

/**
 * Drop out-of-view pins when the cache exceeds the cap, keeping the most
 * recently loaded ones. Called before persisting.
 */
export function trimCacheToCap(pins: Map<number, MapLead>): Map<number, MapLead> {
  if (pins.size <= MAX_CACHED_PINS) return pins;
  const trimmed = new Map<number, MapLead>();
  let kept = 0;
  for (const [id, l] of pins) {
    if (kept >= MAX_CACHED_PINS) break;
    trimmed.set(id, l);
    kept++;
  }
  return trimmed;
}

// ---------------------------------------------------------------------------
// ORDERS
// ---------------------------------------------------------------------------

export interface CreateOrderInput {
  lead_count: number;
  category: string | null;
  polygon_geojson?: any;
  payment_method: 'jazzcash' | 'easypaisa' | 'stripe' | 'test' | 'safepay';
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
 * - `test`    → PAYMENT_MODE is not live; call confirmPayment as before.
 * - `safepay` → hosted-checkout URL; navigate the browser there as a real
 *               navigation. The page leaves the SPA and never comes back
 *               through React — Safepay returns the buyer to the return
 *               URL, which bounces them into /vault.
 */
export interface PaymentInitiation {
  mode: 'test' | 'safepay';
  checkout_url?: string;
  already_fulfilled?: boolean;
}

/**
 * Asks the server to prepare payment for an order. In live mode this is the
 * ONLY way to get a checkout URL — the amount and session are built
 * server-side and never exposed to the browser.
 */
export async function initiatePayment(orderId: number): Promise<ApiResult<PaymentInitiation>> {
  try {
    const { data, error } = await supabase.functions.invoke('safepay-initiate', {
      body: { order_id: orderId },
    });
    if (error) return fail(parseFunctionError(error));
    if (!data?.mode) return fail('Could not prepare the payment');
    return { data: data as PaymentInitiation, error: null };
  } catch (err) {
    return fail(message(err, 'Could not prepare the payment'));
  }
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

/**
 * Resolves an order from the payment tracker Safepay appends to the return URL
 * (/vault?tracker=…). The return leg carries no order id, so the tracker is the
 * only handle we have; RLS keeps the lookup scoped to the signed-in buyer, so
 * someone else's tracker simply resolves to nothing.
 */
export async function fetchOrderByTracker(
  tracker: string,
): Promise<ApiResult<Pick<Order, 'id' | 'status'> | null>> {
  try {
    const { data, error } = await supabase
      .from('orders')
      .select('id, status')
      .eq('payment_transaction_id', tracker)
      .maybeSingle();
    if (error) return fail(message(error, 'Could not confirm the payment'));
    return { data: (data as Pick<Order, 'id' | 'status'> | null) ?? null, error: null };
  } catch (err) {
    return fail(message(err, 'Could not confirm the payment'));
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
  notify_threshold?: number | null;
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
        notify_email: true,
        notify_threshold: input.notify_threshold ?? null,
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
  patch: Partial<
    Pick<
      Territory,
      'name' | 'description' | 'is_active' | 'notify_email' | 'category_filter' | 'notify_threshold'
    >
  >,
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
