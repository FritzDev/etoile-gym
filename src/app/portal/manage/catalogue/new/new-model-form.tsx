"use client";

import { cn } from "cn";
import { ImagePlusIcon, PlusIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { FormError } from "@/components/form-message";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { RoundBackLink } from "@/components/round-back-link";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import type { SizeType } from "@/generated/prisma/enums";
import { sizeTypeLabels } from "@/lib/catalogue/article-labels";
import {
  articleModelSchema,
  type CatalogueErrors,
  catalogueFieldErrors,
  categorySchema,
  newVariantSchema,
} from "@/lib/catalogue/catalogue-schemas";
import type { CategoryRef } from "@/lib/catalogue/categories";
import type { ColourRef } from "@/lib/catalogue/colors";
import { refusalMessage } from "@/lib/catalogue/messages";
import { variantLabel } from "@/lib/catalogue/sizes";
import {
  personNotice,
  photoInvalidMessage,
  photoRefusalMessage,
  photoSavedMessage,
} from "@/lib/photos/messages";
import { type CreateModelResult, createModel, createVariant } from "../actions";
import { ModelFields, VariantFields } from "../catalogue-fields";
import { compressPhoto } from "../compress-photo";
import { uploadModelPhoto } from "../photo.actions";

type Errors = CatalogueErrors & { form?: string };

// A valid id only to validate a size before the model exists. The real id is
// read from the model creation's answer.
const draftModelId = "00000000-0000-4000-8000-000000000000";

const steps = ["Informations", "Tailles", "Photos"] as const;

type SizeDraft = {
  sizeType: SizeType;
  sizeValue: string;
  sortOrder: number;
  totalQty: number;
};

type Preview = {
  name: string;
  // The id of the chosen category, or null when nothing is chosen yet: no
  // category is hardcoded as the default (docs/DECISIONS.md, 067).
  category: string | null;
  colourNames: string[];
};

// The preview's category line: the row's current symbol and name, never a
// hardcoded label (docs/DECISIONS.md, 067).
function previewCategoryLabel(
  categories: readonly CategoryRef[],
  categoryId: string | null,
) {
  const found =
    categoryId === null
      ? null
      : (categories.find(({ id }) => id === categoryId) ?? null);
  return found === null ? "sans catégorie" : `${found.symbol} ${found.name}`;
}

function stringValues(data: FormData, name: string) {
  return data
    .getAll(name)
    .filter((value): value is string => typeof value === "string");
}

function useIsDesktop() {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const update = () => setDesktop(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return desktop;
}

export function NewModelForm({
  colours,
  categories,
  formId,
}: {
  colours: readonly ColourRef[];
  // The active categories, in their order (docs/DECISIONS.md, 067).
  categories: readonly CategoryRef[];
  formId: string;
}) {
  const hydrated = useHydrated();
  const desktop = useIsDesktop();
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [sizes, setSizes] = useState<SizeDraft[]>([]);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [sizeErrors, setSizeErrors] = useState<Errors>({});
  const [sizeMessage, setSizeMessage] = useState<string>();
  const [fieldsKey, setFieldsKey] = useState(0);
  const [modelKey, setModelKey] = useState(0);
  const [sizeType, setSizeType] = useState<SizeType>("AGE");
  const [preview, setPreview] = useState<Preview>({
    name: "",
    category: null,
    colourNames: [],
  });
  const form = useRef<HTMLFormElement>(null);
  const photoField = useRef<HTMLInputElement>(null);
  // How many times this screen has been left since the creation started
  // (docs/lessons-learned.md, L62): an answer that arrives after the admin went
  // elsewhere must not move them.
  const departures = useRef(0);
  // A creation has answered, so the page kept, hidden, with the article in it
  // must start again when it is left. A creation still running keeps the form
  // locked: leaving does not unlock a page the next visit could submit twice.
  const created = useRef(false);

  // Next.js keeps this page, hidden, with its state: a created article left in
  // it would show its values, its sizes and its photo to the admin adding the
  // next one. The uncontrolled fields are remounted by their keys, never reset
  // through the form ref: React detaches host refs while the page is hidden, so
  // a reset after the admin left would leave the typed name and photo in the
  // DOM (docs/lessons-learned.md, L62).
  function startAgain() {
    setSizes([]);
    setPhoto(null);
    setStep(1);
    setSizeType("AGE");
    setPreview({ name: "", category: null, colourNames: [] });
    setFieldsKey((key) => key + 1);
    setModelKey((key) => key + 1);
    setErrors({});
    setSizeErrors({});
    setSizeMessage(undefined);
  }

  // The form stays locked after a creation until this page is left, so a
  // second tap while the article's page loads cannot create it twice; this is
  // also what starts the kept page again for the next article. The created
  // values stay on screen until the page is actually left, so a slow
  // navigation never shows an empty form with a button stuck on « Création… ».
  useLeaveScreen(() => {
    departures.current += 1;
    setErrors({});
    setSizeErrors({});
    setSizeMessage(undefined);
    if (!created.current) {
      return;
    }
    created.current = false;
    startAgain();
    setPending(false);
  });

  useEffect(() => {
    if (!photo) {
      setPhotoPreview(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  function fail(found: Errors, message: string, targetStep = step) {
    setPending(false);
    setStep(targetStep);
    setErrors(found);
    toast.add({ title: message, type: "error" });
  }

  // Keep the catalogue card preview in step with the fields, which are
  // uncontrolled so they survive a step change.
  function refreshPreview() {
    if (!form.current) {
      return;
    }
    const data = new FormData(form.current);
    const category = categorySchema.safeParse(data.get("category"));
    const chosen = new Set(stringValues(data, "colors"));
    setPreview({
      name: String(data.get("name") ?? "").trim(),
      category: category.success ? category.data : null,
      colourNames: colours
        .filter(({ id }) => chosen.has(id))
        .map(({ name }) => name),
    });
  }

  function modelInput(current: HTMLFormElement) {
    const data = new FormData(current);
    return {
      name: data.get("name"),
      category: data.get("category"),
      colors: stringValues(data, "colors"),
    };
  }

  function next() {
    if (!form.current) {
      return;
    }
    if (step === 1) {
      const parsed = articleModelSchema.safeParse(modelInput(form.current));
      if (!parsed.success) {
        const message = parsed.error.issues[0]?.message ?? "";
        fail(catalogueFieldErrors(parsed.error), message, 1);
        return;
      }
      setErrors({});
    }
    setStep((current) => Math.min(3, current + 1));
  }

  function back() {
    setErrors({});
    setSizeErrors({});
    setSizeMessage(undefined);
    setStep((current) => Math.max(1, current - 1));
  }

  function addSize() {
    if (!form.current) {
      return;
    }
    const data = new FormData(form.current);
    const parsed = newVariantSchema.safeParse({
      articleModelId: draftModelId,
      sizeType: data.get("sizeType"),
      sizeValue: data.get("sizeValue"),
      sortOrder: data.get("sortOrder"),
      totalQty: data.get("totalQty"),
    });
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "";
      setSizeErrors(catalogueFieldErrors(parsed.error));
      setSizeMessage(message);
      toast.add({ title: message, type: "error" });
      return;
    }
    const { sizeType, sizeValue, sortOrder, totalQty } = parsed.data;
    const label = variantLabel({ sizeType, sizeValue });
    if (
      sizes.some(
        (size) => size.sizeType === sizeType && size.sizeValue === sizeValue,
      )
    ) {
      const message = `La taille « ${label} » est déjà dans la liste.`;
      setSizeErrors({ sizeValue: message });
      setSizeMessage(message);
      toast.add({ title: message, type: "error" });
      return;
    }

    setSizes((current) => [
      ...current,
      { sizeType, sizeValue, sortOrder, totalQty },
    ]);
    // The type stays, so several sizes of one list are added in a row; the
    // value, the order and the stock start again.
    setSizeType(sizeType);
    setSizeErrors({});
    setSizeMessage(undefined);
    setFieldsKey((key) => key + 1);
  }

  function removeSize(index: number) {
    setSizes((current) => current.filter((_, position) => position !== index));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // A second Enter can arrive before the creation's answer: the fields are
    // not disabled, and this guard keeps one article from being created twice.
    if (pending || !form.current) {
      return;
    }
    // On a phone, Enter on the first steps moves on instead of creating a
    // partial article.
    if (!desktop && step < 3) {
      next();
      return;
    }

    const parsed = articleModelSchema.safeParse(modelInput(form.current));
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "";
      fail(catalogueFieldErrors(parsed.error), message, 1);
      return;
    }

    setPending(true);
    setErrors({});
    // The screen the admin is on when the creation answers.
    const shown = departures.current;
    let result: CreateModelResult;
    try {
      result = await createModel(parsed.data);
    } catch {
      const message = refusalMessage("failed");
      fail({ form: message }, message, 1);
      return;
    }
    if (leaveWithoutAccess(result.status)) {
      return;
    }
    if (result.status === "invalid-fields") {
      fail(result.errors, Object.values(result.errors)[0] ?? "", 1);
      return;
    }
    if (result.status !== "created") {
      const message = refusalMessage(result.status);
      fail({ form: message }, message, 1);
      return;
    }

    const articleModelId = result.articleModelId;
    const notAdded: string[] = [];
    for (const size of sizes) {
      try {
        const added = await createVariant({ articleModelId, ...size });
        if (leaveWithoutAccess(added.status)) {
          return;
        }
        if (added.status !== "created") {
          notAdded.push(variantLabel(size));
        }
      } catch {
        notAdded.push(variantLabel(size));
      }
    }

    if (photo) {
      const compressed = await compressPhoto(photo);
      if (compressed.status !== "ok") {
        toast.add({ title: photoInvalidMessage, type: "error" });
      } else {
        const body = new FormData();
        body.set("articleModelId", articleModelId);
        body.set("photo", compressed.file, compressed.file.name);
        try {
          const uploaded = await uploadModelPhoto(body);
          if (uploaded.status === "updated") {
            toast.add({ title: photoSavedMessage, type: "success" });
          } else if (uploaded.status === "invalid-fields") {
            toast.add({
              title: uploaded.errors.photo ?? photoInvalidMessage,
              type: "error",
            });
          } else if (!leaveWithoutAccess(uploaded.status)) {
            toast.add({
              title: photoRefusalMessage(uploaded.status),
              type: "error",
            });
          }
        } catch {
          toast.add({ title: photoRefusalMessage("failed"), type: "error" });
        }
      }
    }

    if (notAdded.length > 0) {
      toast.add({
        title: `L’article est créé, mais ${notAdded.length === 1 ? "la taille" : "les tailles"} ${notAdded.join(", ")} n’${notAdded.length === 1 ? "a" : "ont"} pas pu être ajoutée${notAdded.length === 1 ? "" : "s"}.`,
        type: "error",
      });
    }
    toast.add({ title: "Article créé.", type: "success" });
    if (departures.current === shown) {
      // Ready for the next article: the page is kept, hidden, with its state,
      // so the reset waits for the page to be left (useLeaveScreen) and the
      // created values stay visible until then. `pending` stays set so a second
      // tap cannot resubmit it.
      created.current = true;
      router.push(`/portal/manage/catalogue/${articleModelId}`);
      return;
    }
    // The admin left while the article was created: do not move them, and
    // start the hidden page again here, since its own leave has already run.
    startAgain();
    setPending(false);
  }

  function primary() {
    if (desktop || step === 3) {
      form.current?.requestSubmit();
      return;
    }
    next();
  }

  const primaryLabel = pending
    ? "Création…"
    : desktop || step === 3
      ? "Créer l’article"
      : "Continuer";
  const totalPieces = sizes.reduce((sum, size) => sum + size.totalQty, 0);
  const photoId = useId();

  return (
    <form
      ref={form}
      id={formId}
      method="post"
      noValidate
      onSubmit={submit}
      // Never onInput too: a select fires `input` before `change`, and a render
      // between them puts its old value back. onChange also follows typing.
      onChange={refreshPreview}
      className="grid gap-5 pb-24 lg:pb-0"
    >
      <header className="flex flex-wrap items-start gap-3 lg:items-end">
        <RoundBackLink
          href="/portal/manage/catalogue"
          label="Retour aux articles"
          className="lg:hidden"
        />
        <div className="min-w-0 flex-1">
          <h1 className="font-heading text-[20px] font-bold tracking-tight text-primary lg:text-[28px]">
            Nouvel article
          </h1>
          <p className="hidden text-sm text-muted-foreground lg:block">
            L’article apparaît dans le catalogue des coachs dès sa création.
          </p>
        </div>
        <Link
          href="/portal/manage/catalogue"
          className="hidden h-11 items-center rounded-xl border border-border bg-card px-4 text-sm font-semibold text-primary hover:bg-muted lg:inline-flex"
        >
          Annuler
        </Link>
        <div className="fixed inset-x-0 bottom-0 z-30 flex gap-2 border-t border-border bg-card px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:static lg:z-auto lg:border-0 lg:bg-transparent lg:p-0">
          {step > 1 ? (
            <Button
              type="button"
              variant="outline"
              className="h-13 px-4 text-base lg:hidden"
              onClick={back}
            >
              Retour
            </Button>
          ) : null}
          <Button
            type="button"
            data-testid="new-article-primary"
            className="h-13 flex-1 text-base lg:h-11 lg:flex-none lg:px-5 lg:text-sm"
            disabled={!hydrated || pending}
            onClick={primary}
          >
            {primaryLabel}
          </Button>
        </div>
      </header>

      <ol aria-label="Étapes" className="grid grid-cols-3 gap-1.5 lg:hidden">
        {steps.map((label, index) => {
          const position = index + 1;
          const current = position === step;
          return (
            <li key={label} className="grid gap-1.5">
              <span
                aria-hidden="true"
                className={cn(
                  "h-[5px] rounded-full",
                  position <= step ? "bg-primary" : "bg-border",
                )}
              />
              <span
                className={cn(
                  "text-xs",
                  current
                    ? "font-bold text-foreground"
                    : "text-muted-foreground",
                )}
              >
                {label}
                {current ? (
                  <span className="sr-only"> (étape actuelle)</span>
                ) : null}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="text-right text-[13px] text-muted-foreground lg:hidden">
        Étape {step} sur 3
      </p>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,320px)] lg:items-start lg:gap-5">
        <div className="grid gap-4">
          <section
            className={cn(
              "grid gap-4 rounded-2xl border border-border bg-card p-4",
              step !== 1 && "hidden lg:grid",
            )}
          >
            <h2 className="font-heading text-[17px] font-semibold text-primary">
              Informations
            </h2>
            <FormError message={errors.form} />
            <ModelFields
              key={modelKey}
              defaults={{ name: "", category: null, colors: [] }}
              categories={categories}
              colours={colours}
              errors={errors}
            />
          </section>

          <section
            className={cn(
              "grid gap-4 rounded-2xl border border-border bg-card p-4",
              step !== 2 && "hidden lg:grid",
            )}
          >
            <div className="grid gap-1">
              <h2 className="font-heading text-[17px] font-semibold text-primary">
                Tailles et stock
              </h2>
              <p className="text-[13px] text-muted-foreground">
                Une taille ne peut apparaître qu’une fois par article.
              </p>
            </div>

            {sizes.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Aucune taille pour l’instant. Vous pourrez aussi en ajouter
                après la création.
              </p>
            ) : (
              <ul className="grid gap-2">
                {sizes.map((size, index) => {
                  const label = variantLabel(size);
                  return (
                    <li
                      key={`${size.sizeType}-${size.sizeValue}`}
                      className="flex min-h-11 items-center gap-3 rounded-xl border border-border px-3 py-2"
                    >
                      <span className="grid min-w-0 flex-1">
                        <span className="font-semibold">{label}</span>
                        <span className="text-xs text-muted-foreground">
                          {sizeTypeLabels[size.sizeType]}
                        </span>
                      </span>
                      <span className="shrink-0 text-sm text-muted-foreground">
                        Stock{" "}
                        <span className="font-semibold text-foreground">
                          {size.totalQty}
                        </span>
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-lg"
                        className="size-11 shrink-0 text-status-danger-foreground"
                        aria-label={`Retirer la taille ${label}`}
                        onClick={() => removeSize(index)}
                      >
                        <XIcon aria-hidden="true" />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="grid gap-3 rounded-xl border border-dashed border-status-information-border bg-muted/50 p-3">
              <p className="text-sm font-semibold">Ajouter une taille</p>
              <FormError message={sizeMessage} />
              {/* Enter in a size field adds that size, the way the button does:
                  no submit button sits in this form, so the browser would
                  otherwise ignore the key. */}
              {/* biome-ignore lint/a11y/noStaticElementInteractions: the fields forward Enter to the button beside them; the wrapper is not itself a control. */}
              <div
                onKeyDown={(event) => {
                  if (event.key !== "Enter") {
                    return;
                  }
                  event.preventDefault();
                  addSize();
                }}
              >
                <VariantFields
                  key={fieldsKey}
                  defaults={{
                    sizeValue: null,
                    sizeType,
                    sortOrder: sizes.length,
                    totalQty: 0,
                  }}
                  errors={sizeErrors}
                  followListOrder
                  showOrder={false}
                />
              </div>
              <Button
                type="button"
                variant="outline"
                className="h-11 w-full"
                disabled={!hydrated || pending}
                onClick={addSize}
              >
                <PlusIcon aria-hidden="true" />
                Ajouter cette taille
              </Button>
            </div>
          </section>
        </div>

        <div className="grid gap-4">
          <section
            className={cn(
              "grid gap-4 rounded-2xl border border-border bg-card p-4",
              step !== 3 && "hidden lg:grid",
            )}
          >
            <div className="grid gap-1">
              <h2 className="font-heading text-[17px] font-semibold text-primary">
                Photos
              </h2>
              <p className="text-[13px] text-muted-foreground">
                Facultatif. Vous pourrez ajouter une photo plus tard depuis la
                fiche de l’article.
              </p>
            </div>
            <div className="grid gap-2">
              <label
                htmlFor={photoId}
                className="flex min-h-40 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-status-information-border bg-muted p-6 text-center text-status-information-foreground"
              >
                {photoPreview ? (
                  // biome-ignore lint/performance/noImgElement: a local preview, never sent to the optimizer.
                  <img
                    src={photoPreview}
                    alt="Aperçu de la sélection"
                    className="h-32 w-full rounded-lg bg-secondary object-contain"
                  />
                ) : (
                  <>
                    <ImagePlusIcon aria-hidden="true" className="size-8" />
                    <span className="text-sm font-semibold">
                      Prendre une photo
                    </span>
                    <span className="text-[13px]">
                      ou choisir dans la galerie
                    </span>
                  </>
                )}
              </label>
              <input
                key={modelKey}
                ref={photoField}
                id={photoId}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif,image/*"
                disabled={!hydrated || pending}
                onChange={(event) => {
                  setPhoto(event.currentTarget.files?.[0] ?? null);
                }}
                className="sr-only"
              />
              {photo ? (
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 w-full"
                  onClick={() => {
                    // Emptied too, or picking the same file again would not
                    // count as a change.
                    if (photoField.current) {
                      photoField.current.value = "";
                    }
                    setPhoto(null);
                  }}
                >
                  Retirer la photo choisie
                </Button>
              ) : null}
            </div>
            <p className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/5 p-3 text-[13px]">
              {personNotice}
            </p>
          </section>

          <section className="hidden gap-3 rounded-2xl border border-border bg-secondary p-4 lg:grid">
            <span className="text-[13px] font-semibold text-muted-foreground">
              Aperçu dans le catalogue
            </span>
            <div className="flex items-center gap-3">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                <ImagePlusIcon aria-hidden="true" className="size-6" />
              </span>
              <span className="grid min-w-0 gap-0.5">
                <span className="font-heading text-base font-semibold break-words">
                  {preview.name || "Nouvel article"}
                </span>
                <span className="text-[13px] text-muted-foreground">
                  {previewCategoryLabel(categories, preview.category)} ·{" "}
                  {preview.colourNames.length > 0
                    ? preview.colourNames.join(", ")
                    : "aucune couleur"}{" "}
                  · {sizes.length} taille{sizes.length > 1 ? "s" : ""}
                </span>
                <span className="text-[13px] text-muted-foreground">
                  {totalPieces} pièce{totalPieces > 1 ? "s" : ""}
                </span>
              </span>
            </div>
          </section>
        </div>
      </div>
    </form>
  );
}
