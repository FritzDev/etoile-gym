import { StatusBadge } from "@/components/status-badge";
import type { AccountState } from "@/lib/accounts/accounts";
import { stateLabels } from "@/lib/accounts/messages";
import { accountStateTones } from "@/lib/core/status-tones";

export function StateBadge({
  state,
  className,
}: {
  state: AccountState;
  className?: string;
}) {
  return (
    <StatusBadge tone={accountStateTones[state]} className={className}>
      {stateLabels[state]}
    </StatusBadge>
  );
}
