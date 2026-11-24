import type { Metadata } from "next";
import { Geist, Geist_Mono, Marcellus } from "next/font/google";
import { Suspense } from "react";
import { AccountMenu, AccountMenuSkeleton } from "@/components/auth/account-menu";
import { CartProvider } from "@/components/cart-provider";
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
  description: "Pre-order from campus food tenants — on time, every time.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${marcellus.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col font-sans">
        <CartProvider>
          <Navbar
            account={
              <Suspense fallback={<AccountMenuSkeleton />}>
                <AccountMenu />
              </Suspense>
            }
          />
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">{children}</main>
        </CartProvider>
      </body>
    </html>
  );
}
