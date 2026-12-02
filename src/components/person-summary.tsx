import { cn } from "cn";
import type { ReactNode } from "react";
import type { Role } from "@/generated/prisma/enums";
import { roleLabels } from "@/lib/core/navigation";
import { activeTeams, byTeamName, type PersonTeam } from "@/lib/core/people";

const nameStyles = {
  1: "font-heading text-xl font-semibold break-words text-primary",
  2: "font-heading text-base font-semibold break-words text-primary",
} as const;

// One person as the admin screens show them: the name, then the role, then the
// active teams as small labels. The labels wrap on a phone; a person with no
// active team gets no label and no blank space (docs/DECISIONS.md, 042).
export function PersonSummary({
  name,
  personRole,
  teams,
  suffix,
  headingLevel,
  className,
}: {
  name: string;
  personRole: Role;
  teams: readonly PersonTeam[];
  // Shown right after the name, such as " (vous)".
  suffix?: ReactNode;
  // Names the person as the page's own heading, when the screen has none.
  headingLevel?: 1 | 2;
  className?: string;
}) {
  const shownTeams = byTeamName(activeTeams(teams));
  const nameContent = (
    <>
      {name}
      {suffix}
    </>
  );

  return (
    <div
      data-person
      className={cn("flex flex-wrap items-center gap-x-2 gap-y-1", className)}
    >
      {headingLevel === 1 ? (
        <h1 className={nameStyles[1]}>{nameContent}</h1>
      ) : headingLevel === 2 ? (
        <h2 className={nameStyles[2]}>{nameContent}</h2>
      ) : (
        <span className="font-medium break-words">{nameContent}</span>
      )}
      <span className="text-muted-foreground">{roleLabels[personRole]}</span>
      {shownTeams.length === 0 ? null : (
        <span data-person-teams className="flex flex-wrap gap-1">
          {shownTeams.map((team) => (
            <span
              key={team.id}
              data-person-team
              className="rounded-full bg-secondary px-2 py-0.5 text-sm text-secondary-foreground break-words"
            >
              {team.name}
            </span>
          ))}
        </span>
      )}
    </div>
  );
}
