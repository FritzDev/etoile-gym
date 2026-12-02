import { useId, useState } from "react";
import { FieldError } from "@/components/form-message";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Role } from "@/generated/prisma/enums";
import type { AccountErrors } from "@/lib/accounts/account-schemas";
import { roleLabels } from "@/lib/core/navigation";

const roles: { value: Role; hint: string }[] = [
  { value: "COACH", hint: "Réserve des costumes." },
  { value: "ADMIN", hint: "Gère aussi les comptes et les costumes." },
];

// The fields of the forms that create and edit an account.
export function AccountFields({
  defaults,
  teams,
  defaultTeamIds,
  inactiveTeams = [],
  errors,
}: {
  defaults: { name: string; email: string; role: Role };
  // The active teams, the only ones that can be chosen.
  teams: { id: string; name: string }[];
  defaultTeamIds: string[];
  // The coach's deactivated teams: kept on save, shown but not choosable and
  // never posted, since only an active team may be chosen.
  inactiveTeams?: { id: string; name: string }[];
  errors: AccountErrors;
}) {
  // Next.js keeps earlier forms in the document: no two may share an id.
  const id = useId();
  const nameId = `${id}name`;
  const emailId = `${id}email`;
  const roleErrorId = `${id}role-error`;
  const teamsErrorId = `${id}teams-error`;
  // The team field follows the role chosen now, not the one the page loaded.
  const [role, setRole] = useState<Role>(defaults.role);

  return (
    <>
      <div className="grid gap-2">
        <Label htmlFor={nameId}>Nom</Label>
        {/* autoComplete="off": these are someone else's details. */}
        <Input
          id={nameId}
          name="name"
          defaultValue={defaults.name}
          autoComplete="off"
          autoCapitalize="words"
          className="h-11"
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? `${nameId}-error` : undefined}
        />
        <FieldError id={`${nameId}-error`} message={errors.name} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={emailId}>Adresse e-mail</Label>
        <Input
          id={emailId}
          name="email"
          type="email"
          defaultValue={defaults.email}
          autoComplete="off"
          autoCapitalize="none"
          className="h-11"
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? `${emailId}-error` : undefined}
        />
        <FieldError id={`${emailId}-error`} message={errors.email} />
      </div>
      <fieldset
        className="grid gap-2"
        aria-describedby={errors.role ? roleErrorId : undefined}
      >
        <legend className="mb-2 text-sm font-medium">Rôle</legend>
        {roles.map(({ value, hint }) => (
          <label
            key={value}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border p-3 has-checked:border-primary has-checked:bg-secondary"
          >
            <input
              type="radio"
              name="role"
              value={value}
              defaultChecked={defaults.role === value}
              onChange={() => setRole(value)}
              aria-describedby={`${id}${value}-hint`}
              aria-label={roleLabels[value]}
              className="size-4 shrink-0 accent-primary"
            />
            <span>
              <span className="block font-medium">{roleLabels[value]}</span>
              <span id={`${id}${value}-hint`} className="block">
                {hint}
              </span>
            </span>
          </label>
        ))}
        <FieldError id={roleErrorId} message={errors.role} />
      </fieldset>
      {role === "COACH" ? (
        <fieldset
          className="grid gap-2"
          aria-describedby={errors.teamIds ? teamsErrorId : undefined}
        >
          <legend className="mb-2 text-sm font-medium">Équipes</legend>
          {teams.length === 0 && inactiveTeams.length === 0 ? (
            <p className="text-muted-foreground">
              Aucune équipe active. Un gestionnaire peut en créer depuis la
              gestion des équipes.
            </p>
          ) : (
            <div className="grid gap-2">
              {teams.map((team) => (
                <label
                  key={team.id}
                  className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border p-3 has-checked:border-primary has-checked:bg-secondary"
                >
                  <input
                    type="checkbox"
                    name="teamIds"
                    value={team.id}
                    defaultChecked={defaultTeamIds.includes(team.id)}
                    className="size-4 shrink-0 accent-primary"
                  />
                  <span className="break-words">{team.name}</span>
                </label>
              ))}
              {inactiveTeams.map((team) => (
                <label
                  key={team.id}
                  className="flex min-h-11 items-center gap-3 rounded-lg border p-3 opacity-60"
                >
                  {/* Checked and disabled: the link is kept, and not posted. */}
                  <input
                    type="checkbox"
                    defaultChecked
                    disabled
                    className="size-4 shrink-0 accent-primary"
                  />
                  <span className="break-words">
                    {team.name} <span className="text-sm">(désactivée)</span>
                  </span>
                </label>
              ))}
            </div>
          )}
          <p className="text-sm text-muted-foreground">
            Un coach ne peut réserver que pour ses propres équipes.
          </p>
          <FieldError id={teamsErrorId} message={errors.teamIds} />
        </fieldset>
      ) : null}
    </>
  );
}
