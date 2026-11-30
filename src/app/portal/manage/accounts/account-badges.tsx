import { cn } from "cn";
import type { AccountState } from "@/lib/accounts/accounts";
import { stateLabels } from "@/lib/accounts/messages";

const stateStyles: Record<AccountState, string> = {
  active: "bg-secondary text-secondary-foreground",
  waiting: "border border-brand text-foreground",
  deactivated: "border bg-muted text-muted-foreground",
};

export function StateBadge({ state }: { state: AccountState }) {
  return (
    <span
      className={cn(
        "inline-block rounded-full px-2.5 py-0.5 text-sm font-medium",
        stateStyles[state],
      )}
    >
      {stateLabels[state]}
    </span>
  );
}
