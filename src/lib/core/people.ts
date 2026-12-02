import type { Role } from "@/generated/prisma/enums";

// How an admin screen names a person: their name and role, and the teams that
// may be shown beside them. A deactivated team stays on the account form but is
// never shown with the person (docs/DECISIONS.md, 042).
export type PersonTeam = {
  id: string;
  name: string;
  deactivated: boolean;
};

export type Person = {
  id: string;
  name: string;
  role: Role;
  teams: PersonTeam[];
};

// The database may not put accented names in French order, so the screens sort
// the rows they read.
export function byTeamName(teams: readonly PersonTeam[]): PersonTeam[] {
  return [...teams].sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

// What the person is shown with: a deactivated team is history, not a label.
export function activeTeams(teams: readonly PersonTeam[]): PersonTeam[] {
  return teams.filter((team) => !team.deactivated);
}
