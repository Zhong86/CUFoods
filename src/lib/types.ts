// Mirrors the tables in supabase/migrations. Prices are whole Rupiah (integers).

export type Role = "student" | "tenant" | "admin";

export type Fulfillment = "dine_in" | "pickup" | "delivery";

export type PaymentMethod = "cash" | "qris";

export type OrderStatus =
  | "pending"
  | "confirmed"
  | "preparing"
  | "ready"
  | "completed"
  | "cancelled";

export interface Profile {
  id: string;
  role: Role;
  full_name: string | null;
  phone: string | null;
}

export interface Tenant {
  id: string;
  owner_id: string;
  slug: string;
  name: string;
  cuisine: string;
  description: string | null;
  image_url: string | null;
  location: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  rating: number;
  review_count: number;
  // "HH:MM" in Asia/Jakarta local time
  open_time: string;
  close_time: string;
  slot_interval_minutes: number;
  slot_quota: number;
  lead_time_minutes: number;
  offers_dine_in: boolean;
  offers_pickup: boolean;
  offers_delivery: boolean;
  delivery_fee: number;
  is_active: boolean;
  is_approved: boolean;
  /** static QRIS image the shop accepts payment with, if any */
  qris_image_url: string | null;
}

export interface MenuItem {
  id: string;
  tenant_id: string;
  name: string;
  description: string | null;
  price: number;
  image_url: string | null;
  is_available: boolean;
}

export interface Order {
  id: string;
  student_id: string;
  tenant_id: string;
  fulfillment: Fulfillment;
  slot_at: string;
  status: OrderStatus;
  subtotal: number;
  delivery_fee: number;
  total: number;
  delivery_address: string | null;
  notes: string | null;
  payment_method: PaymentMethod;
  /** when the student said they paid by QRIS (not verified) */
  paid_at: string | null;
  created_at: string;
}

export interface OrderItem {
  order_id: string;
  menu_item_id: string;
  name: string;
  unit_price: number;
  quantity: number;
}
