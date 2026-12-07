import { cn } from "cn";
import { initialsFor } from "@/lib/core/people";

// A person's initials, as the boards of the account screens show them. The
// name itself is read from the person summary; this is a decorative aid.
export function AccountAvatar({
  name,
  className,
}: {
  name: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      data-account-avatar
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-[13px] font-bold text-status-information-foreground",
        className,
      )}
    >
      {initialsFor(name)}
    </span>
  );
}
