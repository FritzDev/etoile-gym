import { useId } from "react";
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

// The fields of the forms that create and edit an account. Teams are not
// chosen here: an admin links them from the team's own screen
// (docs/DECISIONS.md, 047).
export function AccountFields({
  defaults,
  errors,
}: {
  defaults: { name: string; email: string; role: Role };
  errors: AccountErrors;
}) {
  // Next.js keeps earlier forms in the document: no two may share an id.
  const id = useId();
  const nameId = `${id}name`;
  const emailId = `${id}email`;
  const roleErrorId = `${id}role-error`;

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
    </>
  );
}
