import type { ReactNode } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

// A titled card of an admin screen. A string becomes the title heading; a node
// brings its own, such as a person summary naming a coach, and is passed as
// `heading` so a node without a heading cannot leave the card without one.
type SectionHeading =
  | { title: string; heading?: never }
  | { title?: never; heading: ReactNode };

export function Section({
  title,
  heading,
  children,
}: SectionHeading & { children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        {heading ?? (
          <h2 className="font-heading text-base font-semibold text-primary">
            {title}
          </h2>
        )}
      </CardHeader>
      <CardContent className="grid gap-3">{children}</CardContent>
    </Card>
  );
}
