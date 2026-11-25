"use client";

import dynamic from "next/dynamic";

// Leaflet touches `window` on import, so the maps only load in the browser.
const placeholder = () => <div className="h-64 animate-pulse rounded-xl bg-brand-50" />;

export const LocationPicker = dynamic(() => import("./location-picker"), {
  ssr: false,
  loading: placeholder,
});

export const ShopMap = dynamic(() => import("./shop-map"), {
  ssr: false,
  loading: () => <div className="h-40 animate-pulse rounded-xl bg-brand-50" />,
});
