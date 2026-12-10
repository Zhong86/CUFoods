// Mirrors the tables in supabase/migrations. Prices are whole Rupiah (integers).

export type Role = "student" | "tenant" | "admin";

export type Fulfillment = "dine_in" | "pickup" | "delivery";

export type PaymentMethod = "cash" | "qris" | "transfer";

/** regular: ordered for a same-day slot; po: ordered within a window, collected on one date */
export type MenuType = "regular" | "po";

export type OrderStatus =
  | "pending"
  | "confirmed"
  /** no longer used (orders go confirmed -> ready); kept for old rows */
  | "preparing"
  | "ready"
  | "completed"
  | "cancelled"
  /** was ready, but nobody picked it up */
  | "unclaimed";

export interface Profile {
  id: string;
  role: Role;
  full_name: string | null;
  phone: string | null;
  /** order updates on WhatsApp, to `phone` */
  wa_notify: boolean;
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
  /** order cycle on: students pick one of the slots (each with a quota); off: any time */
  uses_slots: boolean;
  slot_interval_minutes: number;
  slot_quota: number;
  /** minimum prep time: the earliest pickup is this many minutes from now */
  lead_time_minutes: number;
  offers_dine_in: boolean;
  offers_pickup: boolean;
  offers_delivery: boolean;
  delivery_fee: number;
  /** delivery is free from this many portions in one order; 0: never */
  free_delivery_min_items: number;
  is_active: boolean;
  is_approved: boolean;
  /** takes cash; at least one of cash, QRIS and transfer (pre-orders are online only) */
  accepts_cash: boolean;
  /** static QRIS image the shop accepts payment with, if any */
  qris_image_url: string | null;
  /** bank account for transfers; all three set or all null */
  bank_name: string | null;
  bank_account_number: string | null;
  bank_account_holder: string | null;
  /** WhatsApp number students can reach the shop on; new orders are sent to it */
  contact_phone: string | null;
  /** order alerts on WhatsApp (to contact_phone, else the owner's phone) */
  wa_notify: boolean;
  /** weekly closing days, 0 = Sunday … 6 = Saturday */
  closed_weekdays: number[];
}

export interface MenuItem {
  id: string;
  tenant_id: string;
  name: string;
  description: string | null;
  price: number;
  image_url: string | null;
  is_available: boolean;
  menu_type: MenuType;
  /** PO only: orders are accepted from po_opens_at until po_closes_at */
  po_opens_at: string | null;
  po_closes_at: string | null;
  /** PO only: "YYYY-MM-DD" (WIB) students collect, during the shop's open_time–close_time */
  po_pickup_date: string | null;
  /** PO only: portions on sale for that pickup date; null = no limit */
  po_stock: number | null;
}

export interface Order {
  id: string;
  /** null once the student deleted their account */
  student_id: string | null;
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
  /** made of PO items: paid before the shop accepts it, collected on the items' pickup date */
  is_pre_order: boolean;
  /** when the student uploaded their payment proof (QRIS / transfer; checked by the shop) */
  paid_at: string | null;
  /** "<order id>/<file>" in the private payment-proofs bucket */
  payment_proof_path: string | null;
  /** the shop's last rejection of a proof (the order went back to unpaid), and why */
  payment_rejected_at: string | null;
  payment_reject_note: string | null;
  /** how many proofs the shop has rejected for this order */
  payment_reject_count: number;
  /** number shown at the counter; restarts at 1 every day per shop */
  order_no: number;
  order_date: string;
  /** set when the system cancelled it: "not_accepted", or "not_paid" (an unpaid pre-order) */
  cancel_reason: string | null;
  created_at: string;
  /** when it became completed or unclaimed; a problem can be reported for 24 hours after */
  finished_at: string | null;
  /** set when the student (not the tenant) confirmed they got the food */
  received_at: string | null;
  /** the student says something went wrong, e.g. the food never arrived */
  issue_reported_at: string | null;
  issue_note: string | null;
  /** the tenant marked the report as handled */
  issue_resolved_at: string | null;
}

export interface OrderItem {
  id: string;
  order_id: string;
  /** null once the tenant deleted that menu item; name and price are kept */
  menu_item_id: string | null;
  name: string;
  unit_price: number;
  quantity: number;
}
