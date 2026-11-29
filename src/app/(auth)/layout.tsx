import { ReloadOnRestore } from "@/components/reload-on-restore";
import { Card } from "@/components/ui/card";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted p-4">
      <ReloadOnRestore />
      <Card className="w-full max-w-sm border-t-4 border-brand">
        <p className="px-4 text-center text-sm text-muted-foreground">
          <span className="block font-heading text-2xl font-semibold text-primary">
            Etoile Gym
          </span>
          Espace comité
        </p>
        {children}
      </Card>
    </main>
  );
}
