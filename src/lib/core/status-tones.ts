// The tone of a status label (docs/DECISIONS.md, 041). The colours are theme
// tokens of src/app/globals.css; this module only says which tone a status
// takes and which classes read that tone. The label's text always names the
// status, so colour is never the only sign.
import type { ReservationStatus } from "@/generated/prisma/enums";
import type { AccountState } from "@/lib/accounts/accounts";

export type StatusTone =
  | "success"
  | "danger"
  | "warning"
  | "information"
  | "neutral";

// A tone has a pastel background, a dark text colour and a border. The text
// keeps at least 4.5:1 against its background (docs/DECISIONS.md, 022), which
// status-tones.test.ts checks.
export const statusToneClasses: Record<StatusTone, string> = {
  success:
    "border-status-success-border bg-status-success text-status-success-foreground",
  danger:
    "border-status-danger-border bg-status-danger text-status-danger-foreground",
  warning:
    "border-status-warning-border bg-status-warning text-status-warning-foreground",
  information:
    "border-status-information-border bg-status-information text-status-information-foreground",
  neutral:
    "border-status-neutral-border bg-status-neutral text-status-neutral-foreground",
};

// Reserved waits for the handout (information), checked out waits for its
// return (warning), returned is settled (success), cancelled is closed
// (neutral).
export const reservationStatusTones: Record<ReservationStatus, StatusTone> = {
  RESERVED: "information",
  CHECKED_OUT: "warning",
  RETURNED: "success",
  CANCELLED: "neutral",
};

// An active account is settled (success), one that waits for activation is
// pending (warning), and a deactivated one is closed (neutral).
export const accountStateTones: Record<AccountState, StatusTone> = {
  active: "success",
  waiting: "warning",
  deactivated: "neutral",
};
