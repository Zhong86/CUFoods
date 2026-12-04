import type { MetadataRoute } from "next";

// Lets phones install CU Foods to the home screen; on iPhone that is required for
// push notifications.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CU Foods",
    short_name: "CU Foods",
    description: "Pesan makanan dari tenant kampus, siap tepat di jam yang kamu pilih.",
    start_url: "/",
    display: "standalone",
    background_color: "#f6f7f9",
    theme_color: "#ef7d22",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
