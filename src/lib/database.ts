export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type OrderStatus =
  | 'pending_payment'
  | 'payment_processing'
  | 'payment_failed'
  | 'fulfillment_pending'
  | 'fulfilled'
  | 'delivered'
  | 'cancelled';

export type PaymentMethod = 'jazzcash' | 'easypaisa' | 'stripe' | 'test' | 'safepay';

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  company_name: string | null;
  phone: string | null;
  role: 'user' | 'admin' | 'agent';
  created_at: string;
  updated_at: string;
}

export interface Order {
  id: number;
  user_id: string;
  order_type: 'instant' | 'on_demand';
  status: OrderStatus;
  polygon_geojson: Json | null;
  filters_applied: { category?: string } & Record<string, Json>;
  requested_leads: number;
  total_leads: number;
  total_price_pkr: number;
  total_price_usd: number;
  payment_method: PaymentMethod | null;
  payment_transaction_id: string | null;
  payment_verified_at: string | null;
  fulfillment_deadline: string | null;
  delivered_at: string | null;
  created_at: string;
}

export interface OrderContact {
  name?: string | null;
  role?: string | null;
  email?: string | null;
  phone?: string | null;
  linkedin?: string | null;
}

export interface OrderLead {
  id: number;
  place_id?: string;
  name?: string;
  main_category?: string;
  standard_category?: string;
  category?: string;
  rating?: string;
  reviews?: string;
  latitude?: string;
  longitude?: string;
  city?: string;
  country?: string;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  link?: string;
  owner_name?: string;
  contacts?: OrderContact[];
  unlocked_at?: string;
}

/** Masked lead returned by get_leads_in_bounds — never contains contact data. */
export interface MapLead {
  id: number;
  place_id: string;
  name: string | null;
  main_category: string | null;
  standard_category: string | null;
  rating: string | null;
  reviews: string | null;
  latitude: string | null;
  longitude: string | null;
  city: string | null;
  country: string | null;
}

export interface LeadCategory {
  category: string;
  lead_count: number;
}

export interface MapStats {
  total_leads: number;
  category_count: number;
  last_enriched_at: string | null;
}

export interface Territory {
  id: string;
  name: string;
  description: string | null;
  category_filter: string | null;
  geojson: Json;
  area_sq_km: number | null;
  is_active: boolean;
  notify_email: boolean;
  notify_threshold: number | null;
  notified_count: number;
  pending_alerts: number;
  total_alerts: number;
  created_at: string;
}

export interface LeadAlert {
  id: string;
  territory_id: string;
  territory_name: string;
  status: 'pending' | 'sending' | 'sent' | 'failed' | 'skipped';
  lead_name: string | null;
  lead_category: string | null;
  lead_city: string | null;
  lead_country: string | null;
  email_sent_at: string | null;
  created_at: string;
}

export interface PricingTier {
  id: number;
  min_leads: number;
  max_leads: number | null;
  price_pkr: number;
  label: string;
}
