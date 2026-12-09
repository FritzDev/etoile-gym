import { cn } from "cn";
import { initialsFor } from "@/lib/core/people";

// A name's initials in a round avatar: a decorative aid beside the name itself.
export function InitialsAvatar({
  name,
  className,
}: {
  name: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-[13px] font-bold text-status-information-foreground",
        className,
      )}
    >
      {initialsFor(name)}
    </span>
  );
}
