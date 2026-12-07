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
import { deliveryFeeFor, todayInJakarta } from "@/lib/scheduling";
import { orderKind } from "@/lib/pre-order";

export interface CartLine {
  item: MenuItem;
  quantity: number;
}

// A cart belongs to one tenant and one kind of order (regular, or PO items for one pickup
// date); adding from another tenant or kind starts a new cart.
interface CartState {
  tenant: Tenant | null;
  lines: CartLine[];
  fulfillment: Fulfillment | null;
  slotMinutes: number | null;
}

interface CartContextValue extends CartState {
  /** false until the signed-in account's cart has been loaded */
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

// Signed in, the cart is the account's row in public.carts. Signed out, it is kept in
// this browser only, and moves into the account on the next sign-in.
const GUEST_KEY = "cufoods:cart:guest";
// fallback for a database without the carts migration: per account, never shared
const userKey = (userId: string) => `cufoods:cart:${userId}`;
// the old shared key let the next account on this browser see the previous cart
const LEGACY_KEY = "cufoods:cart";

// Shop fields added after a cart may have been saved. An old cart lacks them, so they
// get safe defaults until the fresh shop details arrive (see refreshShop).
const TENANT_DEFAULTS: Partial<Tenant> = {
  accepts_cash: true,
  closed_weekdays: [],
  qris_image_url: null,
  bank_name: null,
  bank_account_number: null,
  bank_account_holder: null,
  address: null,
  latitude: null,
  longitude: null,
  contact_phone: null,
  uses_slots: true,
  free_delivery_min_items: 0,
};

// Slots are same-day only, so a slot saved on an earlier day is dropped.
function readLocal(key: string): CartState {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return EMPTY;
    const { day, ...cart } = JSON.parse(raw) as CartState & { day: string };
    const tenant = cart.tenant && ({ ...TENANT_DEFAULTS, ...cart.tenant } as Tenant);
    return { ...cart, tenant, slotMinutes: day === todayInJakarta() ? cart.slotMinutes : null };
  } catch {
    return EMPTY;
  }
}

function writeLocal(key: string, cart: CartState) {
  try {
    if (cart.tenant) localStorage.setItem(key, JSON.stringify({ ...cart, day: todayInJakarta() }));
    else localStorage.removeItem(key);
  } catch {
    // storage full or blocked: the cart still works for this visit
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

interface CartRow {
  tenant_id: string;
  lines: { menu_item_id: string; quantity: number }[];
  fulfillment: Fulfillment | null;
  slot_minutes: number | null;
  slot_day: string | null;
}

/** Rebuild a saved cart with the shop's and menu's current details (prices included). */
async function fromRow(row: CartRow): Promise<CartState> {
  const ids = row.lines.map((l) => l.menu_item_id);
  const [tenant, { data: menu }] = await Promise.all([
    fetchShop(row.tenant_id),
    createClient()
      .from("menu_items")
      .select("*")
      .in("id", ids.length > 0 ? ids : ["00000000-0000-0000-0000-000000000000"])
      .eq("is_available", true)
      .returns<MenuItem[]>(),
  ]);
  if (!tenant) return EMPTY; // shop hidden since
  const lines = row.lines.flatMap((l) => {
    const item = menu?.find((m) => m.id === l.menu_item_id);
    return item ? [{ item, quantity: l.quantity }] : [];
  });
  return {
    tenant,
    lines,
    fulfillment: row.fulfillment,
    slotMinutes: row.slot_day === todayInJakarta() ? row.slot_minutes : null,
  };
}

// The store, shared by every component.
interface Snapshot {
  cart: CartState;
  /** false until the current account's cart has been loaded */
  ready: boolean;
}
const NOT_READY: Snapshot = { cart: EMPTY, ready: false };
let snapshot: Snapshot = NOT_READY;
const listeners = new Set<() => void>();

/** whose cart this is: a user id, null when signed out, undefined until known */
let owner: string | null | undefined;
/** false when the database has no carts table yet: keep the account's cart locally */
let hasCartsTable = true;
/** bumps on every owner change, so a slow load for a previous account is dropped */
let generation = 0;
let saveTimer: ReturnType<typeof setTimeout> | undefined;

function publish(next: Snapshot) {
  snapshot = next;
  listeners.forEach((notify) => notify());
}

/** `quiet` keeps showing the current cart while re-reading it (back to this tab). */
async function load(userId: string | null, quiet = false) {
  const gen = ++generation;
  clearTimeout(saveTimer);
  saveTimer = undefined;
  if (!quiet) publish(NOT_READY);
  let cart = EMPTY;

  if (!userId || !isSupabaseConfigured) {
    cart = readLocal(GUEST_KEY);
  } else {
    const { data, error } = await createClient()
      .from("carts")
      .select("tenant_id, lines, fulfillment, slot_minutes, slot_day")
      .eq("user_id", userId)
      .maybeSingle<CartRow>();
    hasCartsTable = !error;
    if (error) cart = readLocal(userKey(userId));
    else if (data) cart = await fromRow(data);

    // something picked before signing in moves into an empty account cart
    const guest = readLocal(GUEST_KEY);
    if (cart.lines.length === 0 && guest.lines.length > 0) {
      cart = guest;
      if (gen === generation) save(userId, cart);
    }
    try {
      localStorage.removeItem(GUEST_KEY);
    } catch {}
  }
  if (gen === generation) publish({ cart, ready: true });
}

function save(userId: string | null, cart: CartState) {
  if (!userId || !isSupabaseConfigured) return writeLocal(GUEST_KEY, cart);
  if (!hasCartsTable) return writeLocal(userKey(userId), cart);

  // a burst of taps (+ + +) becomes one write
  clearTimeout(saveTimer);
  const timer = setTimeout(async () => {
    const carts = createClient().from("carts");
    const { error } = cart.tenant
      ? await carts.upsert({
          user_id: userId,
          tenant_id: cart.tenant.id,
          lines: cart.lines.map((l) => ({ menu_item_id: l.item.id, quantity: l.quantity })),
          fulfillment: cart.fulfillment,
          slot_minutes: cart.slotMinutes,
          slot_day: todayInJakarta(),
          updated_at: new Date().toISOString(),
        })
      : await carts.delete().eq("user_id", userId);
    if (error) console.error("Saving the cart failed", error.message);
    if (saveTimer === timer) saveTimer = undefined;
  }, 300);
  saveTimer = timer;
}

function setState(update: (prev: CartState) => CartState) {
  if (owner === undefined || !snapshot.ready) return; // nothing loaded to change yet
  const cart = update(snapshot.cart);
  publish({ ...snapshot, cart });
  save(owner, cart);
}

/** Switch the cart to this account (null: signed out). Called with the server's session. */
export function setCartOwner(userId: string | null) {
  if (userId === owner) return;
  owner = userId;
  void load(userId);
}

/**
 * The saved cart keeps a copy of the shop, which goes stale (hours, closing days, QRIS…).
 * Replace it with the shop's current details once per page load.
 */
async function refreshShop(tenantId: string) {
  const fresh = await fetchShop(tenantId);
  if (!fresh) return; // closed or hidden: checkout will report it when ordering
  if (snapshot.cart.tenant?.id === tenantId) {
    publish({ ...snapshot, cart: { ...snapshot.cart, tenant: fresh } });
  }
}

function subscribe(notify: () => void) {
  // another tab changed the signed-out cart, or the account's cart (e.g. on a phone)
  const onStorage = (e: StorageEvent) => {
    if (owner === null && e.key === GUEST_KEY) publish({ cart: readLocal(GUEST_KEY), ready: true });
  };
  const onVisible = () => {
    if (document.visibilityState === "visible" && owner && hasCartsTable && !saveTimer) void load(owner, true);
  };
  listeners.add(notify);
  window.addEventListener("storage", onStorage);
  document.addEventListener("visibilitychange", onVisible);
  if (listeners.size === 1) {
    try {
      localStorage.removeItem(LEGACY_KEY);
    } catch {}
  }
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", onStorage);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

/** Renders nothing: tells the cart which account is signed in (see Navbar). */
export function CartOwner({ userId }: { userId: string | null }) {
  useEffect(() => setCartOwner(userId), [userId]);
  return null;
}

export function CartProvider({ children }: { children: ReactNode }) {
  // The server (and hydration) render an empty cart; the account's cart appears once loaded.
  const { cart: state, ready } = useSyncExternalStore(subscribe, () => snapshot, () => NOT_READY);
  const cartShopId = state.tenant?.id;

  useEffect(() => {
    if (ready && cartShopId && isSupabaseConfigured) void refreshShop(cartShopId);
  }, [ready, cartShopId]);

  const value = useMemo<CartContextValue>(() => {
    // same shop: keep the cart but take the fresh shop details (e.g. a newly added QRIS)
    const forTenant = (prev: CartState, tenant: Tenant): CartState =>
      prev.tenant?.id === tenant.id ? { ...prev, tenant } : { ...EMPTY, tenant };

    const subtotal = state.lines.reduce((sum, l) => sum + l.item.price * l.quantity, 0);
    const itemCount = state.lines.reduce((n, l) => n + l.quantity, 0);
    const deliveryFee =
      state.fulfillment === "delivery" && state.tenant
        ? deliveryFeeFor(state.tenant, itemCount)
        : 0;

    return {
      ...state,
      ready,
      itemCount,
      subtotal,
      deliveryFee,
      total: subtotal + deliveryFee,
      add: (tenant, item) =>
        setState((prev) => {
          const next = forTenant(prev, tenant);
          const kept = next.lines.filter((l) => orderKind(l.item) === orderKind(item));
          const existing = kept.find((l) => l.item.id === item.id);
          const lines = existing
            ? kept.map((l) => (l === existing ? { ...l, quantity: l.quantity + 1 } : l))
            : [...kept, { item, quantity: 1 }];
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
