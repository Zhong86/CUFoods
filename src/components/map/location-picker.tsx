"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useState } from "react";
import type L from "leaflet";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { Crosshair, Loader2, Search } from "lucide-react";
import { reverseGeocode, searchPlaces, type Place } from "@/lib/geocode";
import { pinIcon } from "./pin";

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
  const [flyTo, setFlyTo] = useState<[number, number] | null>(null);

  async function place(lat: number, lng: number, knownAddress?: string) {
    setPicked({ latitude: lat, longitude: lng, address: knownAddress ?? "Mencari alamat…" });
    if (knownAddress) return;
    const address = await reverseGeocode(lat, lng);
    setPicked({ latitude: lat, longitude: lng, address: address ?? `${lat.toFixed(5)}, ${lng.toFixed(5)}` });
  }

  async function search() {
    if (query.trim().length < 3) return;
    setBusy(true);
    setResults(await searchPlaces(query));
    setBusy(false);
  }

  function choose(p: Place) {
    setResults(null);
    setFlyTo([p.lat, p.lng]);
    place(p.lat, p.lng, p.address);
  }

  function useMyLocation() {
    navigator.geolocation?.getCurrentPosition((pos) => {
      setFlyTo([pos.coords.latitude, pos.coords.longitude]);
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
        <MapContainer
          center={picked ? [picked.latitude, picked.longitude] : CAMPUS}
          zoom={17}
          scrollWheelZoom={false}
          className="size-full"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <ClickToPlace onPick={(lat, lng) => place(lat, lng)} />
          <FlyTo target={flyTo} />
          {picked && (
            <Marker
              position={[picked.latitude, picked.longitude]}
              icon={pinIcon}
              draggable
              eventHandlers={{
                dragend: (e) => {
                  const { lat, lng } = (e.target as L.Marker).getLatLng();
                  place(lat, lng);
                },
              }}
            />
          )}
        </MapContainer>
        <button
          type="button"
          onClick={useMyLocation}
          className="absolute right-2 bottom-2 z-[1000] inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-medium shadow hover:bg-zinc-50"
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

function ClickToPlace({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) });
  return null;
}

function FlyTo({ target }: { target: [number, number] | null }) {
  const map = useMap();
  useEffect(() => {
    if (target) map.flyTo(target, 17);
  }, [map, target]);
  return null;
}
