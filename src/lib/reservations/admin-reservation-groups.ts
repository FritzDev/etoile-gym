// How the admin reservations screen groups its rows. Pure, so the client list
// can build the groups without importing the server engine and its database
// client (src/lib/reservations/admin-reservations.ts).
import { defaultPageSize } from "@/lib/core/pagination";
import type {
  AdminCoachGroup,
  AdminReservation,
} from "@/lib/reservations/admin-reservations";

// Groups the rows as the screen shows them: one block per coach. The rows come
// ordered by coach, then team, so a group keeps the order it was read in.
export function groupReservationsByCoach(
  reservations: AdminReservation[],
): AdminCoachGroup[] {
  const groups = new Map<string, AdminCoachGroup>();
  for (const reservation of reservations) {
    const group = groups.get(reservation.coachId);
    if (group) {
      group.reservations.push(reservation);
      continue;
    }
    groups.set(reservation.coachId, {
      coachId: reservation.coachId,
      coachName: reservation.coachName,
      coachRole: reservation.coachRole,
      coachTeams: reservation.coachTeams,
      reservations: [reservation],
    });
  }
  return [...groups.values()];
}

// Groups a list read one page at a time, as the screen shows it: each page's
// rows are grouped among themselves, so a coach whose reservations cross a page
// boundary starts a new group on the next page (docs/DECISIONS.md, 048).
export function groupReservationsByPage(
  reservations: AdminReservation[],
  pageSize: number = defaultPageSize,
): AdminCoachGroup[] {
  const groups: AdminCoachGroup[] = [];
  for (let start = 0; start < reservations.length; start += pageSize) {
    groups.push(
      ...groupReservationsByCoach(reservations.slice(start, start + pageSize)),
    );
  }
  return groups;
}
