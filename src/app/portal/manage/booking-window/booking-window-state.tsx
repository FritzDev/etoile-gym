import type {
  BookingWindow,
  BookingWindowStatus,
} from "@/lib/booking/booking-window";
import {
  bookingWindowClosedByHandMessage,
  bookingWindowPeriodMessage,
  bookingWindowStatusMessage,
} from "@/lib/booking/messages";
import { bookingWindowTimeline } from "@/lib/booking/timeline";
import { formatDateTime } from "@/lib/core/dates";
import { BookingWindowToggle } from "./booking-window-toggle";

// The state first, in one sentence, with the period's timeline under it on a
// computer (docs/design/redesign/README.md, "The state first", and the
// BookingWindow boards). The timeline is drawn from the database's dates; only
// the position of "today" comes from the render's clock, because it decides
// nothing.
export function BookingWindowState({
  status,
}: {
  status: BookingWindowStatus;
}) {
  const open = status.state === "open";
  const window = status.window;

  return (
    <section
      data-slot="booking-window-state"
      data-state={status.state}
      data-closed-by={window?.closedAt ? "hand" : undefined}
      className={
        open
          ? "grid gap-4 rounded-[20px] bg-primary p-5 text-primary-foreground lg:gap-5 lg:p-6"
          : "grid gap-4 rounded-[20px] border border-border bg-card p-5 text-card-foreground lg:gap-5 lg:p-6"
      }
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between lg:gap-6">
        <div className="grid min-w-0 gap-2">
          <span className="flex items-center gap-2 text-[13px] font-semibold">
            <StateDot state={status.state} />
            Maintenant
          </span>
          <p
            className={
              open
                ? "text-[22px] leading-tight font-bold text-balance lg:text-[26px]"
                : "text-[22px] leading-tight font-bold text-balance text-primary lg:text-[26px]"
            }
          >
            {bookingWindowStatusMessage(status)}
          </p>
          {window ? (
            <p
              className={
                open
                  ? "text-sm leading-relaxed text-primary-foreground/85"
                  : "text-sm leading-relaxed text-muted-foreground"
              }
            >
              {stateDetail(status, window)}
            </p>
          ) : (
            <p
              className={
                open
                  ? "text-sm text-primary-foreground/85"
                  : "text-sm text-muted-foreground"
              }
            >
              Enregistrez d’abord les dates d’ouverture et de fermeture.
            </p>
          )}
        </div>
        {window ? (
          <BookingWindowToggle closed={window.closedAt !== null} />
        ) : null}
      </div>

      <BookingWindowTimeline window={window} status={status} onDark={open} />
    </section>
  );
}

// The dot only helps spot the state; the sentence beside it names it
// (docs/DECISIONS.md, 041).
const dotClasses: Record<BookingWindowStatus["state"], string> = {
  "not-configured": "bg-status-warning-border",
  "not-open": "bg-status-information-border",
  open: "bg-status-success-border",
  closed: "bg-status-neutral-border",
};

function StateDot({ state }: { state: BookingWindowStatus["state"] }) {
  return (
    <span
      aria-hidden="true"
      className={`size-2 rounded-full ${dotClasses[state]}`}
    />
  );
}

function stateDetail(status: BookingWindowStatus, window: BookingWindow) {
  if (window.closedAt) {
    return bookingWindowClosedByHandMessage(window.closedAt);
  }
  switch (status.state) {
    case "not-configured":
      return null;
    case "not-open":
      return bookingWindowPeriodMessage(window);
    case "open":
      return `Fermeture prévue le ${formatDateTime(window.closesAt)}.`;
    case "closed":
      return "La date de fermeture est passée. Réglez une nouvelle période.";
  }
}

// A phone reads the dates in the sentence and the form; the timeline is the
// computer's way of seeing where the period stands (BookingWindow boards).
function BookingWindowTimeline({
  window,
  status,
  onDark,
}: {
  window: BookingWindow | null;
  status: BookingWindowStatus;
  onDark: boolean;
}) {
  if (!window) {
    return (
      <div
        data-slot="booking-window-timeline"
        data-state={status.state}
        className="hidden gap-2 lg:grid"
      >
        <div aria-hidden="true" className="h-2 rounded-full bg-secondary" />
        <div className="flex justify-between gap-3 text-xs text-muted-foreground">
          <span>Ouverture · non réglée</span>
          <span>Aujourd’hui</span>
          <span className="text-right">Fermeture · non réglée</span>
        </div>
      </div>
    );
  }

  const { progress, marker } = bookingWindowTimeline(window, new Date());

  return (
    <div
      data-slot="booking-window-timeline"
      data-state={status.state}
      data-progress={Math.round(progress)}
      data-marker={Math.round(marker)}
      className="hidden gap-2 lg:grid"
    >
      <div
        aria-hidden="true"
        className={
          onDark
            ? "relative h-2 rounded-full bg-primary-foreground/20"
            : "relative h-2 rounded-full bg-secondary"
        }
      >
        <span
          className="absolute inset-y-0 left-0 rounded-full bg-brand"
          style={{ width: `${progress}%` }}
        />
        <span
          className={
            onDark
              ? "absolute top-1/2 h-5 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary-foreground"
              : "absolute top-1/2 h-5 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary"
          }
          style={{ left: `${marker}%` }}
        />
      </div>
      <div
        className={
          onDark
            ? "flex justify-between gap-3 text-xs text-primary-foreground/85"
            : "flex justify-between gap-3 text-xs text-muted-foreground"
        }
      >
        <span>Ouverture · {formatDateTime(window.opensAt)}</span>
        <span>Aujourd’hui</span>
        <span className="text-right">
          Fermeture · {formatDateTime(window.closesAt)}
        </span>
      </div>
    </div>
  );
}
