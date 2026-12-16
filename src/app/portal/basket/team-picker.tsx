"use client";

import { cn } from "cn";
import { useEffect, useId, useRef } from "react";
import { FieldError } from "@/components/form-message";
import { Hint } from "@/components/hint";
import { useHydrated } from "@/components/use-hydrated";

// The team the reservation is for: one chip per team, on a phone and on a
// computer (docs/design/redesign, Basket). The radio inputs keep the choice
// announceable and give every chip a 44 px target; the chosen chip is told
// apart by its thicker border and light tint, with no radio dot.
export function TeamPicker({
  teams,
  teamId,
  pending,
  error,
  notice,
  focusSignal,
  onChange,
}: {
  teams: { id: string; name: string }[];
  teamId: string | null;
  pending: boolean;
  error?: string;
  notice?: string;
  focusSignal: number;
  onChange: (teamId: string) => void;
}) {
  const id = useId();
  const hydrated = useHydrated();
  const disabled = pending || !hydrated;
  const group = useRef<HTMLFieldSetElement>(null);

  // An error under the chips sends focus back to the group so a keyboard or
  // screen-reader user hears it, whether the team is missing or refused. The
  // signal moves on every submit that fails, so an identical repeat message
  // still moves focus again.
  useEffect(() => {
    if (error && focusSignal > 0) {
      group.current?.focus();
    }
  }, [error, focusSignal]);

  return (
    <fieldset
      ref={group}
      tabIndex={-1}
      className="grid min-w-0 gap-2 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? `${id}error` : undefined}
    >
      <legend className="mb-2 text-[13px] font-semibold text-muted-foreground lg:text-base lg:text-primary">
        Pour quelle équipe ?
      </legend>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-2 lg:grid-cols-1">
        {teams.map((team) => {
          const selected = team.id === teamId;
          return (
            <label
              key={team.id}
              className={cn(
                "flex min-h-11 cursor-pointer items-center justify-center rounded-xl border px-3 py-2 text-sm transition-colors",
                "has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50",
                selected
                  ? "border-2 border-primary bg-secondary font-semibold text-primary"
                  : "border-border bg-card font-medium text-primary hover:bg-muted",
                disabled && "cursor-not-allowed opacity-50",
              )}
            >
              <input
                type="radio"
                name="teamId"
                value={team.id}
                checked={selected}
                aria-checked={selected}
                disabled={disabled}
                onChange={() => onChange(team.id)}
                className="sr-only"
              />
              <span className="min-w-0 break-words text-center">
                {team.name}
              </span>
            </label>
          );
        })}
      </div>
      <FieldError id={`${id}error`} message={error} />
      {notice && !error ? (
        <Hint tone="warning" live>
          {notice}
        </Hint>
      ) : null}
    </fieldset>
  );
}
