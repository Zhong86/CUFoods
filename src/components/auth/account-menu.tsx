import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { UserMenu } from "./user-menu";

// Reads the session, so the layout renders it inside <Suspense>.
export async function AccountMenu() {
  const user = await getCurrentUser();

  if (!user) {
    return (
      <div className="flex items-center gap-3">
        <Link href="/login" className="text-sm hover:text-brand-600">
          Login
        </Link>
        <Link
          href="/signup"
          className="hidden rounded-lg bg-brand-500 px-3 py-1.5 sm:inline-block text-sm font-semibold whitespace-nowrap text-white hover:bg-brand-600"
        >
          Sign Up
        </Link>
      </div>
    );
  }

  return <UserMenu name={user.fullName ?? ""} email={user.email} role={user.role} />;
}

export function AccountMenuSkeleton() {
  return <span className="size-8 animate-pulse rounded-full bg-brand-100" />;
}
