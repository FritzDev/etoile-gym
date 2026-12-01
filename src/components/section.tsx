import { Card, CardContent, CardHeader } from "@/components/ui/card";

// A titled card of an admin screen.
export function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold text-primary">
          {title}
        </h2>
      </CardHeader>
      <CardContent className="grid gap-3">{children}</CardContent>
    </Card>
  );
}
