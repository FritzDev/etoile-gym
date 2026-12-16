import { normalizeNameText } from "@/lib/core/name-text";

// How an admin screen names a person: their teams, with whether each one is
// still active. A deactivated team stays on the account form but is never shown
// with the person (docs/DECISIONS.md, 042).
export type PersonTeam = {
  id: string;
  name: string;
  deactivated: boolean;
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

// The two letters of the avatar: the first letter of the first two words of the
// name. A single word gives one letter (docs/DECISIONS.md, 055).
export function initialsFor(name: string): string {
  return normalizeNameText(name)
    .split(" ")
    .slice(0, 2)
    .map((word) => word.charAt(0))
    .join("")
    .toLocaleUpperCase("fr");
}
