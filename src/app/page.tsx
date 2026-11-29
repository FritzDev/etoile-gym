import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";

export default function HomePage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted p-4">
      <Card className="w-full max-w-sm border-t-4 border-primary text-center">
        <CardHeader>
          <h1 className="font-heading text-2xl font-semibold text-primary">
            Etoile Gym
          </h1>
          <CardDescription>Espace comité</CardDescription>
        </CardHeader>
        <CardContent>
          <p>Le portail du comité arrive bientôt.</p>
        </CardContent>
      </Card>
    </main>
  );
}
