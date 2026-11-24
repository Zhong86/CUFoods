"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { Fulfillment, MenuItem, Tenant } from "@/lib/types";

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
  itemCount: number;
  subtotal: number;
  deliveryFee: number;
  total: number;
  add: (tenant: Tenant, item: MenuItem) => void;
  setQuantity: (itemId: string, quantity: number) => void;
  setFulfillment: (tenant: Tenant, fulfillment: Fulfillment) => void;
  setSlot: (tenant: Tenant, minutes: number | null) => void;
  clear: () => void;
}

const EMPTY: CartState = { tenant: null, lines: [], fulfillment: null, slotMinutes: null };

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<CartState>(EMPTY);

  const value = useMemo<CartContextValue>(() => {
    const forTenant = (prev: CartState, tenant: Tenant): CartState =>
      prev.tenant?.id === tenant.id ? prev : { ...EMPTY, tenant };

    const subtotal = state.lines.reduce((sum, l) => sum + l.item.price * l.quantity, 0);
    const deliveryFee =
      state.fulfillment === "delivery" && state.tenant ? state.tenant.delivery_fee : 0;

    return {
      ...state,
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
      clear: () => setState(EMPTY),
    };
  }, [state]);

  return <CartContext value={value}>{children}</CartContext>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside <CartProvider>");
  return ctx;
}
