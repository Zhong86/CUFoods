import { Suspense } from "react";
import Link from "next/link";
import { KeyRound, LogOut, Store } from "lucide-react";
import { logout } from "@/app/auth/actions";
import { ProfileForm } from "@/components/auth/profile-form";
import { requireUser } from "@/lib/auth";

export default function AccountPage({ searchParams }: PageProps<"/account">) {
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="font-display text-3xl">My account</h1>
      <Suspense fallback={<div className="card h-80 animate-pulse" />}>
        <Account searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Account({ searchParams }: Pick<PageProps<"/account">, "searchParams">) {
  const user = await requireUser("/account");
  const passwordUpdated = (await searchParams).password === "updated";

  return (
    <>
      {passwordUpdated && (
        <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">
          Your password has been updated.
        </p>
      )}

      <section className="card p-5">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs text-muted">Signed in as</p>
            <p className="truncate font-medium">{user.email}</p>
          </div>
          <span className="rounded bg-brand-50 px-2 py-1 text-xs font-semibold text-brand-700 uppercase">
            {user.role}
          </span>
        </div>
        <ProfileForm fullName={user.fullName ?? ""} phone={user.phone ?? ""} />
      </section>

      {user.role === "tenant" && (
        <Link href="/dashboard" className="card flex items-center gap-3 p-4 hover:shadow-md">
          <Store className="size-5 text-brand-600" />
          <span className="flex-1">
            <span className="block font-medium">Tenant dashboard</span>
            <span className="text-xs text-muted">
              Set up your shop. Students see it once an admin approves it.
            </span>
          </span>
        </Link>
      )}

      <section className="card divide-y divide-line">
        <Link href="/account/reset-password" className="flex items-center gap-3 p-4 text-sm hover:bg-brand-50">
          <KeyRound className="size-4" /> Change password
        </Link>
        <form action={logout}>
          <button
            type="submit"
            className="flex w-full items-center gap-3 p-4 text-sm text-red-600 hover:bg-red-50"
          >
            <LogOut className="size-4" /> Log out
          </button>
        </form>
      </section>
    </>
  );
}
