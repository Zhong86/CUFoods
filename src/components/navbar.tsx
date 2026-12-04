import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { CartOwner } from "./cart-provider";
import { Logo } from "./logo";
import { NavContent } from "./nav-content";
import { OrderNotifier } from "./order-notifier";
import { PushSync } from "./push-sync";

export function Navbar() {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 sm:gap-4">
        <Logo />
        {/* links depend on the signed-in role, so they stream in after the session read */}
        <Suspense fallback={<NavSkeleton />}>
          <RoleNav />
        </Suspense>
      </div>
    </header>
  );
}

async function RoleNav() {
  const user = await getCurrentUser();
  return (
    <>
      <CartOwner userId={user?.id ?? null} />
      {user && <PushSync userId={user.id} />}
      <NavContent
        user={user && { name: user.fullName ?? "", email: user.email, role: user.role }}
      />
      {/* buyers hear about their orders on any page; tenants get their own alerts */}
      {user && user.role !== "tenant" && <OrderNotifier studentId={user.id} />}
    </>
  );
}

function NavSkeleton() {
  return (
    <>
      <span className="flex-1" />
      <span className="size-8 animate-pulse rounded-full bg-brand-100" />
    </>
  );
}
