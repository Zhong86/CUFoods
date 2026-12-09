import { Suspense } from "react";
import type { Metadata } from "next";
import { Geist, Geist_Mono, Marcellus } from "next/font/google";
import { CartBar } from "@/components/cart-bar";
import { CartProvider } from "@/components/cart-provider";
import { Footer } from "@/components/footer";
import { Navbar } from "@/components/navbar";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// matches the wordmark in the logo
const marcellus = Marcellus({
  variable: "--font-marcellus",
  weight: "400",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "CU Foods",
  description: "Pesan makanan dari tenant kampus, siap tepat waktu.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="id"
      className={`${geistSans.variable} ${geistMono.variable} ${marcellus.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col font-sans">
        <CartProvider>
          <Navbar />
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">{children}</main>
          <Footer />
          {/* reads the URL, which a page with [params] only knows at request time */}
          <Suspense fallback={null}>
            <CartBar />
          </Suspense>
        </CartProvider>
      </body>
    </html>
  );
}
