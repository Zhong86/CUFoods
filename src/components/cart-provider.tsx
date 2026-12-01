"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { Fulfillment, MenuItem, Tenant } from "@/lib/types";
import { todayInJakarta } from "@/lib/scheduling";

export interface CartLine {
  item: MenuItem;
  quantity: number;
}

// A cart belongs to one tenant; adding from another tenant starts a new cart.
interface CartState {
  tenant: Tenant | null;
  lines: CartLine[];
  fulfillment: Fulfillment | null;
  slotMinutes: number | null;
}

interface CartContextValue extends CartState {
  /** false until the saved cart has been read from localStorage */
  ready: boolean;
  itemCount: number;
  subtotal: number;
  deliveryFee: number;
  total: number;
  add: (tenant: Tenant, item: MenuItem) => void;
  setQuantity: (itemId: string, quantity: number) => void;
  setFulfillment: (tenant: Tenant, fulfillment: Fulfillment) => void;
  setSlot: (tenant: Tenant, minutes: number | null) => void;
  /** replace the cart with these lines (ordering a past order again) */
  fill: (tenant: Tenant, lines: CartLine[]) => void;
  clear: () => void;
}

const EMPTY: CartState = { tenant: null, lines: [], fulfillment: null, slotMinutes: null };

const CartContext = createContext<CartContextValue | null>(null);

const STORAGE_KEY = "cufoods:cart";

// Shop fields added after a cart may have been saved. An old cart lacks them, so they
// get safe defaults until the fresh shop details arrive (see refreshShop).
const TENANT_DEFAULTS: Partial<Tenant> = {
  closed_weekdays: [],
  qris_image_url: null,
  address: null,
  latitude: null,
  longitude: null,
  contact_phone: null,
};

// Slots are same-day only, so a slot saved on an earlier day is dropped.
function loadCart(): CartState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY;
    const { day, ...cart } = JSON.parse(raw) as CartState & { day: string };
    const tenant = cart.tenant && ({ ...TENANT_DEFAULTS, ...cart.tenant } as Tenant);
    return { ...cart, tenant, slotMinutes: day === todayInJakarta() ? cart.slotMinutes : null };
  } catch {
    return EMPTY;
  }
}

/** A shop's current details as the cart stores them ("HH:MM" times), or null if hidden. */
export async function fetchShop(tenantId: string): Promise<Tenant | null> {
  const { data } = await createClient()
    .from("tenants")
    .select("*")
    .eq("id", tenantId)
    .maybeSingle<Tenant>();
  return data && { ...data, open_time: data.open_time.slice(0, 5), close_time: data.close_time.slice(0, 5) };
}

/**
 * The saved cart keeps a copy of the shop, which goes stale (hours, closing days, QRIS…).
 * Replace it with the shop's current details once per page load.
 */
async function refreshShop(tenantId: string) {
  const fresh = await fetchShop(tenantId);
  if (!fresh) return; // closed or hidden: checkout will report it when ordering
  setState((prev) => (prev.tenant?.id === tenantId ? { ...prev, tenant: fresh } : prev));
}

// localStorage-backed store, shared by every component and kept in sync across tabs.
let cached: CartState | null = null;
const listeners = new Set<() => void>();

function readCart(): CartState {
  cached ??= loadCart();
  return cached;
}

function setState(update: (prev: CartState) => CartState) {
  cached = update(readCart());
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...cached, day: todayInJakarta() }));
  } catch {
    // storage full or blocked: the cart still works for this visit
  }
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key !== STORAGE_KEY) return;
    cached = loadCart();
    notify();
  };
  listeners.add(notify);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", onStorage);
  };
}

const noSubscribe = () => () => {};

export function CartProvider({ children }: { children: ReactNode }) {
  // The server (and hydration) render an empty cart; the saved cart appears right after.
  const state = useSyncExternalStore(subscribe, readCart, () => EMPTY);
  const ready = useSyncExternalStore(noSubscribe, () => true, () => false);
  const cartShopId = state.tenant?.id;

  useEffect(() => {
    if (ready && cartShopId && isSupabaseConfigured) void refreshShop(cartShopId);
  }, [ready, cartShopId]);

  const value = useMemo<CartContextValue>(() => {
    // same shop: keep the cart but take the fresh shop details (e.g. a newly added QRIS)
    const forTenant = (prev: CartState, tenant: Tenant): CartState =>
      prev.tenant?.id === tenant.id ? { ...prev, tenant } : { ...EMPTY, tenant };

    const subtotal = state.lines.reduce((sum, l) => sum + l.item.price * l.quantity, 0);
    const deliveryFee =
      state.fulfillment === "delivery" && state.tenant ? state.tenant.delivery_fee : 0;

    return {
      ...state,
      ready,
      itemCount: state.lines.reduce((n, l) => n + l.quantity, 0),
      subtotal,
      deliveryFee,
      total: subtotal + deliveryFee,
      add: (tenant, item) =>
        setState((prev) => {
          const next = forTenant(prev, tenant);
          const existing = next.lines.find((l) => l.item.id === item.id);
          const lines = existing
            ? next.lines.map((l) => (l === existing ? { ...l, quantity: l.quantity + 1 } : l))
            : [...next.lines, { item, quantity: 1 }];
          return { ...next, lines };
        }),
      setQuantity: (itemId, quantity) =>
        setState((prev) => ({
          ...prev,
          lines: prev.lines
            .map((l) => (l.item.id === itemId ? { ...l, quantity } : l))
            .filter((l) => l.quantity > 0),
        })),
      setFulfillment: (tenant, fulfillment) =>
        setState((prev) => ({ ...forTenant(prev, tenant), fulfillment })),
      setSlot: (tenant, slotMinutes) =>
        setState((prev) => ({ ...forTenant(prev, tenant), slotMinutes })),
      fill: (tenant, lines) => setState(() => ({ ...EMPTY, tenant, lines })),
      clear: () => setState(() => EMPTY),
    };
  }, [state, ready]);

  return <CartContext value={value}>{children}</CartContext>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside <CartProvider>");
  return ctx;
}
