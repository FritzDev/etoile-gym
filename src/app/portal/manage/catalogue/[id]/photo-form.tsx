"use client";

import { useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FieldError, FormError } from "@/components/form-message";
import { Hint } from "@/components/hint";
import { ModelPhoto } from "@/components/model-photo";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import {
  personNotice,
  photoFormatsNotice,
  photoInvalidMessage,
  photoRefusalMessage,
  photoRemovedMessage,
  photoSavedMessage,
} from "@/lib/photos/messages";
import { compressPhoto } from "../compress-photo";
import { deleteModelPhoto, uploadModelPhoto } from "../photo.actions";
import { runAction } from "../run-action";

// Adding, replacing and removing a model's photo from a phone. The upload
// screen says that no photo may show a person (acceptance criterion of T007).
export function ModelPhotoForm({
  costumeModelId,
  photoKey,
  name,
}: {
  costumeModelId: string;
  photoKey: string | null;
  name: string;
}) {
  const hydrated = useHydrated();
  const input = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [fieldError, setFieldError] = useState<string>();

  useLeaveScreen(() => {
    setError(undefined);
    setFieldError(undefined);
  });

  useEffect(() => {
    if (!selected) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(selected);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [selected]);

  function fail(message: string) {
    setPending(false);
    setRemoving(false);
    setError(message);
    toast.add({ title: message, type: "error" });
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }
    if (!selected) {
      setFieldError(photoInvalidMessage);
      return;
    }

    setPending(true);
    setError(undefined);
    setFieldError(undefined);
    const compressed = await compressPhoto(selected);
    if (compressed.status !== "ok") {
      fail(photoInvalidMessage);
      return;
    }

    const body = new FormData();
    body.set("costumeModelId", costumeModelId);
    body.set("photo", compressed.file, compressed.file.name);

    await runAction(
      () => uploadModelPhoto(body),
      (result) => {
        setPending(false);
        if (result.status === "updated") {
          setSelected(null);
          if (input.current) {
            input.current.value = "";
          }
          toast.add({ title: photoSavedMessage, type: "success" });
        } else if (result.status === "invalid-fields") {
          const message = result.errors.photo ?? photoInvalidMessage;
          setFieldError(message);
          toast.add({ title: message, type: "error" });
        } else {
          fail(photoRefusalMessage(result.status));
        }
      },
      fail,
    );
  }

  async function remove() {
    if (removing) {
      return;
    }
    setRemoving(true);
    setError(undefined);
    await runAction(
      () => deleteModelPhoto({ costumeModelId }),
      (result) => {
        setRemoving(false);
        setConfirmOpen(false);
        if (result.status === "removed") {
          setSelected(null);
          if (input.current) {
            input.current.value = "";
          }
          toast.add({ title: photoRemovedMessage, type: "success" });
        } else {
          fail(photoRefusalMessage(result.status));
        }
      },
      fail,
    );
  }

  return (
    <div className="grid gap-3">
      <Hint tone="warning">{personNotice}</Hint>

      <div data-testid="photo-preview">
        <ModelPhoto
          photoKey={photoKey}
          size="full"
          alt={photoKey ? `Photo de l’article ${name}` : ""}
          className="h-40 w-full max-w-xs"
        />
      </div>

      <form method="post" noValidate onSubmit={submit} className="grid gap-3">
        <FormError message={error} />
        <div className="grid gap-2">
          <label
            htmlFor="photo"
            className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-status-information-border bg-muted px-3 text-sm font-semibold text-status-information-foreground"
          >
            {photoKey ? "Remplacer la photo" : "Ajouter la photo"}
          </label>
          <input
            ref={input}
            id="photo"
            name="photo"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif,image/*"
            aria-describedby={
              fieldError ? "photo-help photo-error" : "photo-help"
            }
            disabled={!hydrated || pending}
            onChange={(event) => {
              setSelected(event.currentTarget.files?.[0] ?? null);
              setFieldError(undefined);
            }}
            className="sr-only"
          />
          <p id="photo-help" className="text-sm text-muted-foreground">
            {photoFormatsNotice} La photo est réduite avant l’envoi.
          </p>
          <FieldError id="photo-error" message={fieldError} />
          {preview ? (
            // biome-ignore lint/performance/noImgElement: a local preview, never sent to the optimizer.
            <img
              src={preview}
              alt="Aperçu de la sélection"
              className="h-32 w-32 rounded-lg bg-secondary object-contain"
            />
          ) : null}
        </div>
        <Button
          type="submit"
          className="h-11 w-full"
          disabled={!hydrated || pending}
        >
          {pending ? "Enregistrement…" : "Enregistrer la photo"}
        </Button>
      </form>

      {photoKey ? (
        <>
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full border-destructive/40 text-destructive hover:text-destructive"
            disabled={!hydrated || removing}
            onClick={() => setConfirmOpen(true)}
          >
            Supprimer la photo
          </Button>
          <ConfirmDialog
            open={confirmOpen}
            title="Supprimer la photo ?"
            message="La photo sera retirée de l’article et de son stockage. Cette action est définitive."
            confirmLabel="Supprimer la photo"
            tone="danger"
            pending={removing}
            onConfirm={() => void remove()}
            onCancel={() => setConfirmOpen(false)}
          />
        </>
      ) : null}
    </div>
  );
}
