import Image from "next/image";
import Link from "next/link";

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2">
      <Image src="/logo-mark.png" alt="CU Foods" width={40} height={40} priority />
      <span className="hidden font-display text-2xl text-ink sm:inline">CU Foods</span>
    </Link>
  );
}
