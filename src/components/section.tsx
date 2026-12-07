import type { ReactElement, ReactNode } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

// A titled card of an admin screen. A string becomes the title heading; a caller
// with its own heading node passes it as `heading` (an element, so it cannot be
// empty), which keeps the card from being left without a heading.
type SectionHeading =
  | { title: string; heading?: never }
  | { title?: never; heading: ReactElement };

export function Section({
  title,
  heading,
  className,
  children,
}: SectionHeading & { className?: string; children: ReactNode }) {
  return (
    <Card className={className}>
      <CardHeader>
        {title !== undefined ? (
          <h2 className="font-heading text-base font-semibold text-primary">
            {title}
          </h2>
        ) : (
          heading
        )}
      </CardHeader>
      <CardContent className="grid gap-3">{children}</CardContent>
    </Card>
  );
}
