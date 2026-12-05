import Image from "next/image";
import clubLogo from "@/assets/club-logo-small.svg";
import { ReloadOnRestore } from "@/components/reload-on-restore";
import { Card } from "@/components/ui/card";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted p-4">
      <ReloadOnRestore />
      <Card className="w-full max-w-sm border-t-4 border-brand">
        <div className="flex items-center justify-center gap-3 px-4">
          {/* Decorative: the name is written next to it. The lettering inside
              the logo is too small to read at this size (docs/DECISIONS.md, 026). */}
          <Image
            src={clubLogo}
            alt=""
            width={56}
            height={56}
            preload
            className="size-14 shrink-0"
          />
          <p className="text-left text-sm text-muted-foreground">
            <span className="block font-heading text-2xl font-semibold text-primary">
              Etoile Gym
            </span>
            Espace comité
          </p>
        </div>
        {children}
      </Card>
    </main>
  );
}
