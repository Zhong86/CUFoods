"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import L from "leaflet";
import { Crosshair, Loader2, Search } from "lucide-react";
import { reverseGeocode, searchPlaces, type Place } from "@/lib/geocode";
import { createMap, pinIcon } from "./leaflet";

export interface PickedLocation {
  latitude: number;
  longitude: number;
  address: string;
}

// Universitas Ciputra Surabaya
const CAMPUS: [number, number] = [-7.2856, 112.6323];

/**
 * OpenStreetMap picker: search, click, or drag the pin. Submits `latitude`, `longitude`
 * and `address` as hidden inputs of the surrounding form.
 */
export default function LocationPicker({ initial }: { initial: PickedLocation | null }) {
  const [picked, setPicked] = useState<PickedLocation | null>(initial);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Place[] | null>(null);
  const [busy, setBusy] = useState(false);
  // the map's first view; later moves go through flyTo
  const [start] = useState<[number, number]>(() =>
    initial ? [initial.latitude, initial.longitude] : CAMPUS,
  );

  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  // ignore address lookups that finish after the pin has moved again
  const lookup = useRef(0);

  async function place(lat: number, lng: number, knownAddress?: string) {
    const id = ++lookup.current;
    setPicked({ latitude: lat, longitude: lng, address: knownAddress ?? "Mencari alamat…" });
    if (knownAddress) return;
    const address = await reverseGeocode(lat, lng);
    if (id !== lookup.current) return;
    setPicked({ latitude: lat, longitude: lng, address: address ?? `${lat.toFixed(5)}, ${lng.toFixed(5)}` });
  }

  const onMapPick = useEffectEvent((lat: number, lng: number) => place(lat, lng));

  // Leaflet is driven directly (not through react-leaflet): the map is created here and
  // removed in cleanup, so React remounting on the same element can't break it.
  useEffect(() => {
    const map = createMap(el.current!, start);
    map.on("click", (e) => onMapPick(e.latlng.lat, e.latlng.lng));
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, [start]);

  // keep the pin in sync with the picked location
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!picked) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }
    const at = L.latLng(picked.latitude, picked.longitude);
    if (markerRef.current) {
      markerRef.current.setLatLng(at);
    } else {
      const marker = L.marker(at, { icon: pinIcon, draggable: true }).addTo(map);
      marker.on("dragend", () => {
        const { lat, lng } = marker.getLatLng();
        onMapPick(lat, lng);
      });
      markerRef.current = marker;
    }
  }, [picked]);

  async function search() {
    if (query.trim().length < 3) return;
    setBusy(true);
    setResults(await searchPlaces(query));
    setBusy(false);
  }

  function choose(p: Place) {
    setResults(null);
    mapRef.current?.flyTo([p.lat, p.lng], 17);
    place(p.lat, p.lng, p.address);
  }

  function useMyLocation() {
    navigator.geolocation?.getCurrentPosition((pos) => {
      mapRef.current?.flyTo([pos.coords.latitude, pos.coords.longitude], 17);
      place(pos.coords.latitude, pos.coords.longitude);
    });
  }

  return (
    <div className="space-y-2">
      <input type="hidden" name="latitude" value={picked?.latitude ?? ""} />
      <input type="hidden" name="longitude" value={picked?.longitude ?? ""} />
      <input type="hidden" name="address" value={picked?.address ?? ""} />

      <div className="relative">
        <div className="flex gap-2">
          <div className="input flex items-center gap-2 py-0">
            <Search className="size-4 shrink-0 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              // Enter searches instead of submitting the whole form
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  search();
                }
              }}
              placeholder="Cari alamat atau tempat…"
              className="w-full bg-transparent py-2 text-sm outline-none"
            />
          </div>
          <button
            type="button"
            onClick={search}
            disabled={busy}
            className="shrink-0 rounded-lg bg-ink px-3 text-sm font-medium text-white disabled:opacity-60"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : "Cari"}
          </button>
        </div>
        {results && (
          <ul className="card absolute inset-x-0 top-full z-[1100] mt-1 max-h-60 overflow-y-auto p-1 text-sm">
            {results.length === 0 ? (
              <li className="px-3 py-2 text-muted">Tidak ditemukan. Coba kata lain atau klik peta.</li>
            ) : (
              results.map((r) => (
                <li key={`${r.lat},${r.lng}`}>
                  <button
                    type="button"
                    onClick={() => choose(r)}
                    className="w-full rounded-lg px-3 py-2 text-left hover:bg-brand-50"
                  >
                    {r.address}
                  </button>
                </li>
              ))
            )}
          </ul>
        )}
      </div>

      <div className="relative h-64 overflow-hidden rounded-xl border border-line">
        <div ref={el} className="z-0 size-full" />
        <button
          type="button"
          onClick={useMyLocation}
          // above the map credits in the corner, outlined so it stands out from the map
          className="absolute right-2 bottom-8 z-[1000] inline-flex items-center gap-1 rounded-lg border-2 border-brand-500 bg-white px-2.5 py-1.5 text-xs font-semibold text-brand-700 shadow-md hover:bg-brand-50"
        >
          <Crosshair className="size-3.5" /> Lokasi saya
        </button>
      </div>

      <p className="text-xs text-muted">
        {picked ? (
          <>
            <span className="font-medium text-ink">📍 {picked.address}</span>
            <br />
            Geser pin untuk menyesuaikan.
          </>
        ) : (
          "Cari alamat, atau klik peta untuk menaruh pin di lokasi tokomu."
        )}
      </p>
    </div>
  );
}
