import Link from "next/link";

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2 text-xl font-bold tracking-tight">
      <span className="grid size-9 place-items-center rounded-xl bg-ink text-lg text-white">
        CU
      </span>
      <span className="hidden sm:inline">
        <span className="text-brand-500">CU</span> Foods
      </span>
    </Link>
  );
}
