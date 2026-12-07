"use client";

import { Combobox } from "@base-ui/react/combobox";
import { ChevronDownIcon, UserMinusIcon } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useId, useRef, useState } from "react";
import { closeInTransition } from "@/components/close-in-transition";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FieldError, FormError } from "@/components/form-message";
import { Hint } from "@/components/hint";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { ListFilterForm } from "@/components/list-filter-form";
import { PersonSummary } from "@/components/person-summary";
import { ReservationStatusBadge } from "@/components/reservation-status-badge";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import { refusalMessage } from "@/lib/accounts/messages";
import { pieceCount } from "@/lib/catalogue/costume-labels";
import { formatDate } from "@/lib/core/dates";
import { listHref } from "@/lib/core/list-url";
import { roleLabels } from "@/lib/core/navigation";
import type { AdminReservation } from "@/lib/reservations/admin-reservations";
import {
  accountLinkedMessage,
  accountUnlinkedMessage,
  teamDeactivatedMessage,
  teamNameTakenMessage,
  teamReactivatedMessage,
  teamRefusalMessage,
} from "@/lib/teams/messages";
import {
  type TeamErrors,
  teamFieldErrors,
  teamSchema,
} from "@/lib/teams/team-schemas";
import type {
  TeamAccount,
  TeamAccountOption,
  TeamDetail,
} from "@/lib/teams/teams";
import { ListMore, useListPages } from "../../../list-pages";
import {
  loadAdminReservationsPage,
  loadTeamAccountsPage,
} from "../../../list-pages.actions";
import {
  deactivateTeam,
  type LinkAccountResult,
  linkAccount,
  reactivateTeam,
  renameTeam,
  type UnlinkAccountResult,
  unlinkAccount,
} from "../actions";

type Errors = TeamErrors & { form?: string };
type TeamHeader = Omit<TeamDetail, "accounts">;

const base = "/portal/manage/teams";

// The team's own screen: its accounts, who books for it, everything it booked,
// and its state (docs/DECISIONS.md, 047 and 049).
export function TeamDetailScreen({
  team,
  listKey,
  initialAccounts,
  initialNextCursor,
  loadedPages,
  search,
  from,
  accounts,
  initialReservations,
  initialReservationsNextCursor,
  loadedReservationPages,
}: {
  team: TeamHeader;
  // A fresh read mounts new lists; the header stays mounted, so a refresh
  // after an action keeps the form it is showing and its refusal.
  listKey: string;
  initialAccounts: TeamAccount[];
  initialNextCursor: string | null;
  loadedPages: number;
  search: string;
  // The teams list this screen was opened from, kept through a search and a
  // page so the back link still restores its filters and loaded pages.
  from?: string;
  accounts: TeamAccountOption[];
  initialReservations: AdminReservation[];
  initialReservationsNextCursor: string | null;
  loadedReservationPages: number;
}) {
  return (
    <div className="grid gap-4">
      <TeamHeaderBlock team={team} />

      <TeamDetailLists
        key={listKey}
        team={team}
        initialAccounts={initialAccounts}
        initialNextCursor={initialNextCursor}
        loadedPages={loadedPages}
        search={search}
        from={from}
        accounts={accounts}
        initialReservations={initialReservations}
        initialReservationsNextCursor={initialReservationsNextCursor}
        loadedReservationPages={loadedReservationPages}
      />
    </div>
  );
}

function TeamDetailLists({
  team,
  initialAccounts,
  initialNextCursor,
  loadedPages,
  search,
  from,
  accounts,
  initialReservations,
  initialReservationsNextCursor,
  loadedReservationPages,
}: {
  team: TeamHeader;
  initialAccounts: TeamAccount[];
  initialNextCursor: string | null;
  loadedPages: number;
  search: string;
  from?: string;
  accounts: TeamAccountOption[];
  initialReservations: AdminReservation[];
  initialReservationsNextCursor: string | null;
  loadedReservationPages: number;
}) {
  // Each list keeps its own page count: `p` for the accounts, `pr` for the
  // reservations (docs/DECISIONS.md, 048). A client load writes the address with
  // the other list's page count as this render received it.
  const path = `${base}/${team.id}`;
  const shared = { q: search || undefined, from };
  // The address a client load writes names the other list's page count too, so
  // a reload restores both lists. A ref carries the live count: the two lists
  // are read side by side and cannot see each other's state at render time.
  const accountPagesRef = useRef(loadedPages);
  const reservationPagesRef = useRef(loadedReservationPages);
  const reservationsList = useListPages<AdminReservation>({
    initialItems: initialReservations,
    initialNextCursor: initialReservationsNextCursor,
    loadedPages: loadedReservationPages,
    loadPage: (cursor) =>
      loadAdminReservationsPage({
        cursor,
        filters: { search: "", status: null, teamId: team.id },
      }),
    pageHref: (page) =>
      listHref(
        path,
        {
          ...shared,
          p: accountPagesRef.current > 1 ? accountPagesRef.current : undefined,
        },
        page,
        "pr",
      ),
    storageKey: `team-reservations:${team.id}`,
    failedMessage: "La suite des réservations n’a pas pu se charger.",
  });
  const accountsList = useListPages<TeamAccount>({
    initialItems: initialAccounts,
    initialNextCursor,
    loadedPages,
    loadPage: (cursor) =>
      loadTeamAccountsPage({
        cursor,
        filters: { teamId: team.id, search },
      }),
    pageHref: (page) =>
      listHref(
        path,
        {
          ...shared,
          pr:
            reservationPagesRef.current > 1
              ? reservationPagesRef.current
              : undefined,
        },
        page,
      ),
    storageKey: `team-accounts:${team.id}:${search}`,
    failedMessage: "La suite des comptes n’a pas pu se charger.",
  });
  accountPagesRef.current = accountsList.pages;
  reservationPagesRef.current = reservationsList.pages;

  const accountsHref = (page: number) =>
    listHref(
      path,
      {
        ...shared,
        pr: reservationsList.pages > 1 ? reservationsList.pages : undefined,
      },
      page,
    );
  const reservationsHref = (page: number) =>
    listHref(
      path,
      {
        ...shared,
        p: accountsList.pages > 1 ? accountsList.pages : undefined,
      },
      page,
      "pr",
    );

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <section className="grid gap-3 rounded-2xl border border-border bg-card p-4 lg:p-5">
        <div className="flex items-baseline gap-1.5">
          <h2 className="font-heading text-[17px] font-semibold text-primary">
            Comptes rattachés
          </h2>
          <span className="text-sm text-muted-foreground">
            · {team.accountCount}
          </span>
        </div>

        <ListFilterForm
          key={search}
          action={`${base}/${team.id}`}
          search={search}
          searchLabel="Rechercher un compte"
          searchPlaceholder="Nom ou adresse e-mail"
          // A search only replaces the account filters, so it keeps the
          // reservations on the page they show (docs/DECISIONS.md, 048).
          preserve={{
            from,
            pr:
              reservationsList.pages > 1
                ? String(reservationsList.pages)
                : undefined,
          }}
          active={search !== ""}
        />

        {accountsList.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {search === ""
              ? "Aucun compte rattaché pour l’instant."
              : "Aucun compte ne correspond à cette recherche."}
          </p>
        ) : (
          <ul className="grid gap-2" aria-live="polite">
            {accountsList.items.map((account) => (
              <AccountRow key={account.id} team={team} account={account} />
            ))}
          </ul>
        )}
        <ListMore
          list={accountsList}
          nextHref={accountsHref(accountsList.pages + 1)}
        />

        {team.deactivated ? (
          <Hint tone="warning">
            Cette équipe est désactivée. Réactivez-la pour rattacher un compte.
          </Hint>
        ) : (
          <AddAccount
            teamId={team.id}
            version={team.version}
            accounts={accounts}
          />
        )}

        <p className="text-[13px] leading-relaxed text-muted-foreground">
          Un compte rattaché réserve pour cette équipe. Le retirer ne touche pas
          aux réservations déjà faites.
        </p>
      </section>

      <section className="grid gap-3 rounded-2xl border border-border bg-card p-4 lg:p-5">
        <div className="flex items-baseline gap-1.5">
          <h2 className="font-heading text-[17px] font-semibold text-primary">
            Réservations de l’équipe
          </h2>
          <span className="text-sm text-muted-foreground">
            · {team.reservationCount}
          </span>
        </div>

        <div className="hidden grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_auto] gap-3 border-b border-border pb-2 text-xs font-semibold text-muted-foreground lg:grid">
          <span>Costume</span>
          <span>Compte</span>
          <span>Date</span>
          <span>Statut</span>
        </div>

        {reservationsList.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Aucune réservation pour cette équipe.
          </p>
        ) : (
          <ul className="grid gap-2" aria-live="polite">
            {reservationsList.items.map((reservation) => (
              <TeamReservationRow
                key={reservation.id}
                reservation={reservation}
              />
            ))}
          </ul>
        )}
        <ListMore
          list={reservationsList}
          nextHref={reservationsHref(reservationsList.pages + 1)}
        />
      </section>
    </div>
  );
}

function TeamHeaderBlock({ team }: { team: TeamHeader }) {
  const hydrated = useHydrated();
  const id = useId();
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [errors, setErrors] = useState<Errors>({});

  useLeaveScreen(() => {
    setEditing(false);
    setConfirming(false);
    setErrors({});
  });

  function fail(found: Errors, message: string) {
    setPending(false);
    setErrors(found);
    toast.add({ title: message, type: "error" });
  }

  async function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = teamSchema.safeParse(
      Object.fromEntries(new FormData(event.currentTarget)),
    );
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "";
      fail(teamFieldErrors(parsed.error), message);
      return;
    }

    setPending(true);
    setErrors({});
    try {
      const result = await renameTeam({
        teamId: team.id,
        name: parsed.data.name,
      });
      if (leaveWithoutAccess(result.status)) {
        return;
      }
      if (result.status === "renamed") {
        closeInTransition(() => {
          setPending(false);
          setEditing(false);
        });
        toast.add({ title: "Équipe enregistrée.", type: "success" });
      } else if (result.status === "invalid-fields") {
        fail(result.errors, Object.values(result.errors)[0] ?? "");
      } else if (result.status === "name-taken") {
        const message = teamNameTakenMessage(result.deactivated);
        fail({ name: message }, message);
      } else if (result.status === "not-found") {
        const message = teamRefusalMessage(result.status);
        fail({ form: message }, message);
      } else if (result.status === "invalid" || result.status === "failed") {
        const message = refusalMessage(result.status);
        fail({ form: message }, message);
      }
    } catch {
      const message = refusalMessage("failed");
      fail({ form: message }, message);
    }
  }

  async function changeState(reactivate: boolean) {
    setPending(true);
    setErrors({});
    try {
      const result = reactivate
        ? await reactivateTeam({ teamId: team.id })
        : await deactivateTeam({ teamId: team.id });
      if (leaveWithoutAccess(result.status)) {
        return;
      }
      if (result.status === "deactivated") {
        closeInTransition(() => {
          setPending(false);
          setConfirming(false);
        });
        toast.add({ title: teamDeactivatedMessage, type: "warning" });
      } else if (result.status === "reactivated") {
        closeInTransition(() => {
          setPending(false);
          setConfirming(false);
        });
        toast.add({ title: teamReactivatedMessage, type: "success" });
      } else if (
        result.status === "invalid" ||
        result.status === "failed" ||
        result.status === "not-found" ||
        result.status === "already-deactivated" ||
        result.status === "not-deactivated"
      ) {
        const message =
          result.status === "invalid" || result.status === "failed"
            ? refusalMessage(result.status)
            : teamRefusalMessage(result.status);
        fail({ form: message }, message);
        closeInTransition(() => setConfirming(false));
      }
    } catch {
      const message = refusalMessage("failed");
      fail({ form: message }, message);
      closeInTransition(() => setConfirming(false));
    }
  }

  const nameId = `${id}name`;
  const nameErrorId = `${nameId}-error`;
  const countLabel = `${team.accountCount} compte${
    team.accountCount > 1 ? "s" : ""
  }${
    team.deactivatedAccountCount > 0
      ? ` dont ${team.deactivatedAccountCount} désactivé${
          team.deactivatedAccountCount > 1 ? "s" : ""
        }`
      : ""
  } · ${team.reservationCount} réservation${
    team.reservationCount > 1 ? "s" : ""
  }`;

  return (
    <header className="grid gap-3">
      {editing ? (
        <form method="post" noValidate onSubmit={rename} className="grid gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Label htmlFor={nameId} className="sr-only">
              Nom de l’équipe
            </Label>
            <Input
              id={nameId}
              name="name"
              defaultValue={team.name}
              autoComplete="off"
              maxLength={100}
              className="h-11 min-w-0 flex-1 lg:max-w-[420px] lg:h-12"
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={errors.name ? nameErrorId : undefined}
            />
            <Button
              type="submit"
              className="h-11"
              disabled={!hydrated || pending}
            >
              {pending ? "Enregistrement…" : "Enregistrer"}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11"
              disabled={pending}
              onClick={() => {
                setEditing(false);
                setErrors({});
              }}
            >
              Annuler
            </Button>
          </div>
          <FieldError id={nameErrorId} message={errors.name} />
          <FormError message={errors.form} />
        </form>
      ) : (
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="font-heading text-[26px] font-bold tracking-[-0.01em] break-words text-primary lg:text-[28px]">
            {team.name}
          </h1>
          <StatusBadge tone={team.deactivated ? "neutral" : "success"}>
            {team.deactivated ? "Désactivée" : "Active"}
          </StatusBadge>
          <span className="w-full text-[13px] text-muted-foreground sm:w-auto">
            {countLabel}
          </span>
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            <Button
              type="button"
              variant="outline"
              className="h-11"
              disabled={!hydrated}
              onClick={() => {
                setEditing(true);
                setErrors({});
              }}
            >
              Renommer
            </Button>
            {team.deactivated ? (
              <Button
                type="button"
                className="h-11"
                disabled={!hydrated || pending}
                onClick={() => void changeState(true)}
              >
                Réactiver l’équipe
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="h-11 border-status-danger-border text-status-danger-foreground hover:bg-status-danger/40"
                disabled={!hydrated}
                onClick={() => setConfirming(true)}
              >
                Désactiver
              </Button>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirming}
        title="Désactiver cette équipe ?"
        message="Elle ne sera plus proposée dans le panier. Ses réservations restent inchangées."
        subject={team.name}
        detail={countLabel}
        confirmLabel="Désactiver l’équipe"
        tone="danger"
        pending={pending}
        onConfirm={() => void changeState(false)}
        onCancel={() => setConfirming(false)}
      />
    </header>
  );
}

function AccountRow({
  team,
  account,
}: {
  team: TeamHeader;
  account: TeamAccount;
}) {
  const hydrated = useHydrated();
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);

  useLeaveScreen(() => setConfirming(false));

  function fail(message: string) {
    setPending(false);
    closeInTransition(() => setConfirming(false));
    toast.add({ title: message, type: "error" });
  }

  async function unlink() {
    setPending(true);
    let result: UnlinkAccountResult;
    try {
      result = await unlinkAccount({
        teamId: team.id,
        userId: account.id,
        version: team.version,
      });
    } catch {
      fail(refusalMessage("failed"));
      return;
    }
    if (leaveWithoutAccess(result.status)) {
      return;
    }
    if (result.status === "unlinked") {
      closeInTransition(() => {
        setPending(false);
        setConfirming(false);
      });
      toast.add({ title: accountUnlinkedMessage, type: "success" });
    } else if (result.status === "invalid" || result.status === "failed") {
      fail(refusalMessage(result.status));
    } else if (
      result.status === "not-found" ||
      result.status === "stale" ||
      result.status === "not-linked"
    ) {
      fail(teamRefusalMessage(result.status));
    }
  }

  return (
    <li
      data-team-account={account.id}
      className="flex items-start gap-2 rounded-xl bg-muted p-2.5"
    >
      <div className="grid min-w-0 flex-1 gap-1">
        <PersonSummary
          name={account.name}
          personRole={account.role}
          teams={account.teams}
        />
        <span className="text-[13px] break-all text-muted-foreground">
          {account.email}
        </span>
        {account.deactivated ? (
          <StatusBadge tone="neutral" className="self-start">
            Compte désactivé
          </StatusBadge>
        ) : null}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon-lg"
        className="size-11 shrink-0 text-muted-foreground"
        disabled={!hydrated || pending}
        onClick={() => setConfirming(true)}
        aria-label={`Retirer ${account.name} de l’équipe`}
      >
        <UserMinusIcon aria-hidden="true" />
      </Button>

      <ConfirmDialog
        open={confirming}
        title="Retirer ce compte de l’équipe ?"
        message="Ce compte ne pourra plus réserver pour cette équipe. Les réservations déjà faites restent inchangées."
        subject={account.name}
        detail={`${account.email} · ${roleLabels[account.role]}`}
        confirmLabel="Retirer le compte"
        tone="danger"
        pending={pending}
        onConfirm={() => void unlink()}
        onCancel={() => setConfirming(false)}
      />
    </li>
  );
}

function AddAccount({
  teamId,
  version,
  accounts,
}: {
  teamId: string;
  version: string;
  accounts: TeamAccountOption[];
}) {
  const hydrated = useHydrated();
  const id = useId();
  const helpId = `${id}help`;
  const [pending, setPending] = useState(false);
  const [query, setQuery] = useState("");

  useLeaveScreen(() => setQuery(""));

  function fail(message: string) {
    setPending(false);
    setQuery("");
    toast.add({ title: message, type: "error" });
  }

  async function add(account: { id: string }) {
    if (pending) {
      return;
    }
    setPending(true);
    setQuery("");
    let result: LinkAccountResult;
    try {
      result = await linkAccount({ teamId, userId: account.id, version });
    } catch {
      fail(refusalMessage("failed"));
      return;
    }
    if (leaveWithoutAccess(result.status)) {
      return;
    }
    if (result.status === "linked") {
      setPending(false);
      toast.add({ title: accountLinkedMessage, type: "success" });
    } else if (result.status === "invalid" || result.status === "failed") {
      fail(refusalMessage(result.status));
    } else if (
      result.status === "not-found" ||
      result.status === "stale" ||
      result.status === "team-inactive" ||
      result.status === "account-unavailable" ||
      result.status === "already-linked"
    ) {
      fail(teamRefusalMessage(result.status));
    }
  }

  if (accounts.length === 0) {
    return (
      <div className="grid gap-2">
        <p className="text-sm font-medium">Rattacher un compte</p>
        <Hint>Aucun compte actif ne peut être rattaché pour l’instant.</Hint>
      </div>
    );
  }

  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>Rattacher un compte</Label>
      <Combobox.Root<TeamAccountOption>
        items={accounts}
        value={null}
        inputValue={query}
        onInputValueChange={(value) => setQuery(value)}
        onValueChange={(account) => {
          if (account) {
            void add(account);
          }
        }}
        filter={(account, value) => {
          const needle = value.trim().toLocaleLowerCase("fr");
          return `${account.name} ${account.email}`
            .toLocaleLowerCase("fr")
            .includes(needle);
        }}
        itemToStringLabel={(account) => `${account.name} — ${account.email}`}
        disabled={!hydrated || pending}
      >
        <div className="relative">
          <Combobox.Input
            id={id}
            placeholder="Nom ou adresse e-mail"
            autoComplete="off"
            autoCapitalize="none"
            aria-describedby={helpId}
            className="h-11 w-full min-w-0 rounded-lg border border-input bg-transparent pr-11 pl-3 text-base outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50"
          />
          <Combobox.Trigger
            aria-label="Afficher les comptes"
            disabled={!hydrated || pending}
            className="absolute top-0 right-0 flex h-11 w-11 items-center justify-center rounded-r-lg text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
          >
            <ChevronDownIcon aria-hidden="true" className="size-4" />
          </Combobox.Trigger>
        </div>
        <p id={helpId} role="status" className="text-sm text-muted-foreground">
          {pending
            ? "Rattachement…"
            : "Tapez une partie du nom ou de l’adresse e-mail."}
        </p>

        <Combobox.Portal>
          <Combobox.Positioner
            className="isolate z-50 outline-none"
            sideOffset={4}
          >
            <Combobox.Popup className="z-50 max-h-(--available-height) w-(--anchor-width) max-w-(--available-width) overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-100 outline-none data-[side=bottom]:slide-in-from-top-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95">
              <Combobox.Empty>
                <p className="p-3 text-sm text-muted-foreground">
                  Aucun compte trouvé.
                </p>
              </Combobox.Empty>
              <Combobox.List className="outline-none">
                {(account: TeamAccountOption) => (
                  <Combobox.Item
                    key={account.id}
                    value={account}
                    className="flex min-h-11 cursor-default flex-col justify-center rounded-md px-2 py-1 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                  >
                    <span className="font-medium break-words">
                      {account.name}
                    </span>
                    <span className="text-muted-foreground break-all">
                      {account.email}
                    </span>
                  </Combobox.Item>
                )}
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
    </div>
  );
}

// The date that says where the reservation sits in its life cycle, as the
// coach's list writes it (docs/GLOSSARY.md, life cycle).
function reservationDate(reservation: AdminReservation) {
  switch (reservation.status) {
    case "RESERVED":
      return `Réservée le ${formatDate(reservation.createdAt)}`;
    case "CHECKED_OUT":
      return `Sortie le ${formatDate(
        reservation.checkedOutAt ?? reservation.createdAt,
      )}`;
    case "RETURNED":
      return `Rendue le ${formatDate(
        reservation.returnedAt ?? reservation.createdAt,
      )}`;
    case "CANCELLED":
      return `Annulée le ${formatDate(
        reservation.cancelledAt ?? reservation.createdAt,
      )}`;
  }
}

function reservationTitle(reservation: AdminReservation) {
  const open = reservation.lines.filter((line) => line.removedAt === null);
  const models = [...new Set(open.map((line) => line.costumeModelName))];
  if (models.length === 0) {
    return "Réservation sans ligne";
  }
  const pieces = open.reduce((total, line) => total + line.quantity, 0);
  return `${models.join(" · ")} · ${pieceCount(pieces)}`;
}

function TeamReservationRow({
  reservation,
}: {
  reservation: AdminReservation;
}) {
  return (
    <li>
      <Link
        href={`/portal/manage/reservations/${reservation.id}`}
        data-team-reservation={reservation.id}
        className="grid gap-2 rounded-xl border border-border bg-card p-3 hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-center lg:gap-3 lg:border-0 lg:border-t lg:border-border lg:bg-transparent lg:px-0 lg:py-3 lg:hover:bg-muted"
      >
        <span className="text-sm font-semibold break-words text-primary">
          {reservationTitle(reservation)}
        </span>
        <span className="text-[13px] text-muted-foreground">
          {reservation.coachName}
        </span>
        <span className="text-[13px] text-muted-foreground">
          {reservationDate(reservation)}
        </span>
        <ReservationStatusBadge status={reservation.status} />
      </Link>
    </li>
  );
}
