import { Card, CardContent, CardHeader } from "@/components/ui/card";

// A titled card of an admin screen. A string becomes the title heading; a node
// brings its own, such as a person summary naming a coach.
export function Section({
  title,
  children,
}: {
  title: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        {typeof title === "string" ? (
          <h2 className="font-heading text-base font-semibold text-primary">
            {title}
          </h2>
        ) : (
          title
        )}
      </CardHeader>
      <CardContent className="grid gap-3">{children}</CardContent>
    </Card>
  );
}
