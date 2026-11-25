"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import L from "leaflet";
import { createMap, pinIcon } from "./leaflet";

/** Small read-only map of a shop's pin. */
export default function ShopMap({ latitude, longitude }: { latitude: number; longitude: number }) {
  const el = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const map = createMap(el.current!, [latitude, longitude], {
      dragging: false,
      zoomControl: false,
      doubleClickZoom: false,
      touchZoom: false,
    });
    L.marker([latitude, longitude], { icon: pinIcon }).addTo(map);
    return () => {
      map.remove();
    };
  }, [latitude, longitude]);

  return <div ref={el} className="z-0 h-40 w-full rounded-xl" />;
}
