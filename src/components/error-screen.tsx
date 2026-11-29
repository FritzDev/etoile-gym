"use client";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";

// The error itself is never shown: its message could hold private details.
export function ErrorScreen({ retry }: { retry: () => void }) {
  return (
    <Card className="mx-auto w-full max-w-sm text-center">
      <CardHeader>
        <h1 className="font-heading text-xl font-semibold text-primary">
          Une erreur est survenue
        </h1>
        <CardDescription>
          La page n’a pas pu s’afficher. Vérifiez votre connexion, puis
          réessayez.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button className="h-11 w-full" onClick={() => retry()}>
          Réessayer
        </Button>
      </CardContent>
    </Card>
  );
}
