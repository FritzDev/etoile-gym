"use server";

// Managing teams. Each action is a public endpoint: it checks for an admin
// before it looks at its input (docs/DECISIONS.md, 024 and 034). Every export
// of this file is an action anyone can call, so only actions are exported.
import { refresh } from "next/cache";
import { checkAccess } from "@/lib/auth/session";
import { attempt } from "@/lib/core/attempt";
import { db } from "@/lib/core/db";
import {
  type TeamErrors,
  teamAccountSchema,
  teamFieldErrors,
  teamSchema,
  teamTargetSchema,
  teamUpdateSchema,
} from "@/lib/teams/team-schemas";
import * as teams from "@/lib/teams/teams";

export type Refusal = {
  status: "signed-out" | "forbidden" | "invalid" | "failed";
};

export type CreateTeamResult =
  | Refusal
  | { status: "invalid-fields"; errors: TeamErrors }
  | { status: "created"; teamId: string }
  | { status: "name-taken"; deactivated: boolean; teamId: string };

export type RenameTeamResult =
  | Refusal
  | { status: "invalid-fields"; errors: TeamErrors }
  | { status: "renamed" | "not-found" }
  | { status: "name-taken"; deactivated: boolean; teamId: string };

export type TeamStateResult =
  | Refusal
  | {
      status: "deactivated" | "reactivated";
    }
  | { status: "not-found" | "already-deactivated" | "not-deactivated" };

export type LinkAccountResult =
  | Refusal
  | { status: "linked" }
  | {
      status:
        | "not-found"
        | "stale"
        | "team-inactive"
        | "account-unavailable"
        | "already-linked";
    };

export type UnlinkAccountResult =
  | Refusal
  | { status: "unlinked" }
  | { status: "not-found" | "stale" | "not-linked" };

export async function createTeam(input: unknown): Promise<CreateTeamResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = teamSchema.safeParse(input);
  if (!parsed.success) {
    return {
      status: "invalid-fields",
      errors: teamFieldErrors(parsed.error),
    };
  }

  return attempt("Team creation failed", async () => {
    const result = await teams.createTeam(db, parsed.data);
    if (result.status === "created") {
      refresh();
    }
    return result;
  });
}

export async function renameTeam(input: unknown): Promise<RenameTeamResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = teamUpdateSchema.safeParse(input);
  if (!parsed.success) {
    const errors = teamFieldErrors(parsed.error);
    return Object.keys(errors).length > 0
      ? { status: "invalid-fields", errors }
      : { status: "invalid" };
  }

  return attempt("Team rename failed", async () => {
    const result = await teams.renameTeam(db, parsed.data);
    // The screen may have been out of date: send it the team as it is now.
    refresh();
    return result;
  });
}

export async function deactivateTeam(input: unknown): Promise<TeamStateResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  return changeTeamState(input, true);
}

export async function reactivateTeam(input: unknown): Promise<TeamStateResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  return changeTeamState(input, false);
}

export async function linkAccount(input: unknown): Promise<LinkAccountResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = teamAccountSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }

  return attempt("Account link failed", async () => {
    const result = await teams.linkAccount(db, {
      ...parsed.data,
      actorId: access.user.id,
    });
    refreshUnlessForbidden(result.status);
    return result.status === "linked" ? { status: "linked" as const } : result;
  });
}

export async function unlinkAccount(
  input: unknown,
): Promise<UnlinkAccountResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = teamAccountSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }

  return attempt("Account unlink failed", async () => {
    const result = await teams.unlinkAccount(db, {
      ...parsed.data,
      actorId: access.user.id,
    });
    refreshUnlessForbidden(result.status);
    return result.status === "unlinked"
      ? { status: "unlinked" as const }
      : result;
  });
}

async function changeTeamState(
  input: unknown,
  deactivated: boolean,
): Promise<TeamStateResult> {
  const parsed = teamTargetSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }

  return attempt(
    deactivated ? "Team deactivation failed" : "Team reactivation failed",
    async () => {
      const result = await teams.setTeamDeactivated(db, {
        teamId: parsed.data.teamId,
        deactivated,
      });
      refresh();
      return result;
    },
  );
}

// Not exported: every export of this file is an action anyone can call. The
// screen was out of date or its change landed: send it the team as it is now,
// except after "forbidden", where the page itself would now refuse the admin.
function refreshUnlessForbidden(status: string) {
  if (status !== "forbidden") {
    refresh();
  }
}
