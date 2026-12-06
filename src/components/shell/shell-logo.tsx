import Image from "next/image";
import Link from "next/link";
import clubLogo from "@/assets/club-logo-small.svg";

// The club's logo and the portal's name, shared by the coach top bar, the
// Gestion side menu and the phone header. It leads back to the coach screens
// (docs/DECISIONS.md, 055).
export function ShellLogo({ className }: { className?: string }) {
  return (
    <Link
      href="/portal"
      className={`flex min-h-11 w-fit items-center gap-2.5 text-primary ${className ?? ""}`}
    >
      {/* Decorative: the name is written next to it (docs/DECISIONS.md, 026). */}
      <Image
        src={clubLogo}
        alt=""
        width={40}
        height={40}
        preload
        className="size-10 shrink-0"
      />
      <span className="flex flex-col">
        <span className="text-base font-bold">Etoile Gym</span>
        <span className="text-xs text-muted-foreground">Espace comité</span>
      </span>
    </Link>
  );
}
