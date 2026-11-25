import L from "leaflet";

// A teardrop pin drawn with inline CSS: Leaflet's default icon uses image files that
// bundlers don't serve, and inline styles don't depend on any stylesheet loading.
const PIN_STYLE = [
  "width:28px",
  "height:28px",
  "border-radius:50% 50% 50% 0",
  "background:#ef7d22", // --color-brand-500
  "border:3px solid white",
  "box-shadow:0 2px 6px rgb(0 0 0 / 0.35)",
  "transform:rotate(-45deg)",
].join(";");

export const pinIcon = L.divIcon({
  className: "",
  html: `<div style="${PIN_STYLE}"></div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 28],
});
