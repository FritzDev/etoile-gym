import { StatusBadge } from "@/components/status-badge";
import type { AccountState } from "@/lib/accounts/accounts";
import { stateLabels } from "@/lib/accounts/messages";
import { accountStateTones } from "@/lib/core/status-tones";

export function StateBadge({ state }: { state: AccountState }) {
  return (
    <StatusBadge tone={accountStateTones[state]}>
      {stateLabels[state]}
    </StatusBadge>
  );
}
