"use client";

import { useState } from "react";
import { FormError } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import { refusalMessage } from "@/lib/catalogue/messages";
import { archiveModel, restoreModel } from "../actions";
import { runAction } from "../run-action";

export function ModelArchiveButton({
  costumeModelId,
  archived,
}: {
  costumeModelId: string;
  archived: boolean;
}) {
  const hydrated = useHydrated();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  useLeaveScreen(() => setError(undefined));

  function fail(message: string) {
    setPending(false);
    setError(message);
    toast.add({ title: message, type: "error" });
  }

  async function run() {
    setPending(true);
    setError(undefined);
    await runAction(
      () => (archived ? restoreModel : archiveModel)({ costumeModelId }),
      (result) => {
        setPending(false);
        if (result.status === "restored" || result.status === "archived") {
          toast.add({
            title: archived ? "Costume restauré." : "Costume archivé.",
            type: "success",
          });
        } else {
          fail(refusalMessage(result.status));
        }
      },
      fail,
    );
  }

  return (
    <div className="grid gap-3">
      <p>
        {archived
          ? "Ce costume est archivé : il est caché du catalogue et ne peut pas être réservé. Ses tailles et son historique sont intacts."
          : "Un costume archivé est caché du catalogue et ne peut pas être réservé. Ses tailles restent telles quelles, et son historique est conservé."}
      </p>
      <FormError message={error} />
      <Button
        variant={archived ? "default" : "outline"}
        className={
          archived
            ? "h-11 w-full"
            : "h-11 w-full border-destructive/40 text-destructive hover:text-destructive"
        }
        disabled={!hydrated || pending}
        onClick={run}
      >
        {pending
          ? archived
            ? "Restauration…"
            : "Archivage…"
          : archived
            ? "Restaurer le costume"
            : "Archiver le costume"}
      </Button>
    </div>
  );
}
