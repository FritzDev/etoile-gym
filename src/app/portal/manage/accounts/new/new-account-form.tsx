"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { FormError } from "@/components/form-message";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import {
  type AccountErrors,
  accountFieldErrors,
  accountSchema,
} from "@/lib/accounts/account-schemas";
import { emailTakenMessage, refusalMessage } from "@/lib/accounts/messages";
import { AccountFields } from "../account-fields";
import { type CreateAccountResult, createAccount } from "../actions";
import { LinkPanel } from "../link-panel";
import { useNewLink } from "../use-new-link";

const createdMessage = "Compte créé.";
const createdUnseenMessage =
  "Compte créé. Son lien n’a pas été affiché : créez-en un nouveau depuis le compte.";

type Errors = AccountErrors & { form?: string };

export function NewAccountForm({
  teams,
}: {
  teams: { id: string; name: string }[];
}) {
  const hydrated = useHydrated();
  const router = useRouter();
  const { link, awaitLink, forget } = useNewLink();
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [created, setCreated] = useState<{ userId: string; name: string }>();
  // The fields follow the role chosen in them: remounting them after a reset
  // puts the team field back when the next account is a coach.
  const [fieldsKey, setFieldsKey] = useState(0);

  useLeaveScreen(() => setErrors({}));

  function fail(found: Errors, message: string) {
    setPending(false);
    setErrors(found);
    toast.add({ title: message, type: "error" });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Kept now: React clears currentTarget once this handler waits.
    const form = event.currentTarget;
    const formData = new FormData(form);
    const parsed = accountSchema.safeParse({
      ...Object.fromEntries(formData),
      teamIds: formData.getAll("teamIds"),
    });
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "";
      fail(accountFieldErrors(parsed.error), message);
      return;
    }

    const showLink = awaitLink();
    setPending(true);
    setErrors({});
    let result: CreateAccountResult;
    try {
      result = await createAccount(parsed.data);
    } catch {
      const message = refusalMessage("failed");
      fail({ form: message }, message);
      return;
    }
    if (leaveWithoutAccess(result.status)) {
      return;
    }

    if (result.status === "invalid-fields") {
      fail(result.errors, Object.values(result.errors)[0] ?? "");
    } else if (result.status === "invalid-teams") {
      const message = refusalMessage(result.status);
      fail({ teamIds: message }, message);
    } else if (result.status === "email-taken") {
      const message = emailTakenMessage(result.deactivated);
      fail({ email: message }, message);
    } else if (result.status === "created") {
      setPending(false);
      // Ready for the next account.
      form.reset();
      setFieldsKey((key) => key + 1);
      const shown = showLink(result.link);
      if (shown) {
        setCreated({ userId: result.userId, name: parsed.data.name });
      }
      toast.add({
        title: shown ? createdMessage : createdUnseenMessage,
        type: shown ? "success" : "warning",
      });
    } else if (result.status === "invalid" || result.status === "failed") {
      const message = refusalMessage(result.status);
      fail({ form: message }, message);
    }
  }

  if (link && created) {
    return (
      <LinkPanel
        link={link}
        name={created.name}
        onDone={() => {
          forget();
          router.push(`/portal/manage/accounts/${created.userId}`);
        }}
      />
    );
  }

  return (
    // method="post": if the browser ever sends this form itself, what was typed
    // must not end up in the address and in server logs.
    <form method="post" noValidate onSubmit={submit} className="grid gap-4">
      <FormError message={errors.form} />
      <AccountFields
        key={fieldsKey}
        defaults={{ name: "", email: "", role: "COACH" }}
        teams={teams}
        defaultTeamIds={[]}
        errors={errors}
      />
      <Button
        type="submit"
        className="h-11 w-full"
        disabled={!hydrated || pending}
      >
        {pending ? "Création…" : "Créer le compte"}
      </Button>
    </form>
  );
}
