import { Suspense } from "react";
import { CheckoutForm } from "@/components/checkout-form";
import { getCurrentUser } from "@/lib/auth";

export default function CheckoutPage() {
  return (
    <Suspense fallback={<div className="card mx-auto h-80 max-w-xl animate-pulse" />}>
      <Checkout />
    </Suspense>
  );
}

async function Checkout() {
  const user = await getCurrentUser();
  return <CheckoutForm loggedIn={user !== null} hasPhone={Boolean(user?.phone)} />;
}
