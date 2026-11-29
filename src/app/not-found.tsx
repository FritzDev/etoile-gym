import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Page introuvable",
};

export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted p-4">
      <Card className="w-full max-w-sm border-t-4 border-primary text-center">
        <CardHeader>
          <h1 className="font-heading text-2xl font-semibold text-primary">
            Page introuvable
          </h1>
          <CardDescription>Cette adresse n’existe pas.</CardDescription>
        </CardHeader>
        <CardContent>
          <Link
            href="/"
            className={buttonVariants({ className: "h-11 w-full" })}
          >
            Retour à l’accueil
          </Link>
        </CardContent>
      </Card>
    </main>
  );
}
