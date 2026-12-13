"use client";

import { cn } from "cn";
import { useId } from "react";
import { FieldError } from "@/components/form-message";
import { Hint } from "@/components/hint";
import { useHydrated } from "@/components/use-hydrated";

// The team the reservation is for. A phone shows one chip per team, a computer
// one choice per row with its dot (docs/design/redesign, Basket). The radio
// inputs keep the choice announceable and give every chip a 44 px target.
export function TeamPicker({
  teams,
  teamId,
  pending,
  error,
  notice,
  onChange,
}: {
  teams: { id: string; name: string }[];
  teamId: string | null;
  pending: boolean;
  error?: string;
  notice?: string;
  onChange: (teamId: string) => void;
}) {
  const id = useId();
  const hydrated = useHydrated();
  const disabled = pending || !hydrated;

  return (
    <fieldset
      className="grid min-w-0 gap-2"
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
                "flex min-h-11 cursor-pointer items-center justify-center gap-2.5 rounded-xl border px-3 py-2 text-sm transition-colors",
                "has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50",
                selected
                  ? "border-primary bg-primary font-semibold text-primary-foreground lg:border-2 lg:bg-card lg:text-primary"
                  : "border-border bg-card font-medium text-primary hover:bg-muted",
                disabled && "cursor-not-allowed opacity-50",
              )}
            >
              <input
                type="radio"
                name="teamId"
                value={team.id}
                checked={selected}
                disabled={disabled}
                onChange={() => onChange(team.id)}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                data-team-ring
                className={cn(
                  "hidden size-4 shrink-0 items-center justify-center rounded-full border-2 lg:flex",
                  selected ? "border-primary" : "border-status-neutral-border",
                )}
              >
                {selected ? (
                  <span
                    data-team-dot
                    className="size-2 shrink-0 rounded-full bg-primary"
                  />
                ) : null}
              </span>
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
