import Image from "next/image";
import Link from "next/link";
import clubLogo from "@/assets/club-logo-small.svg";
import { buttonVariants } from "@/components/ui/button";

// A page that does not exist. The home screen is the way back; the catalogue
// is offered only where the visitor can use it. The logo is shown only where
// the portal's chrome is not already around the screen.
export function NotFoundScreen({
  homeHref,
  catalogueHref,
  message = "Cette page n’existe pas. Le lien est peut-être ancien. Si vous pensez que c’est une erreur, prévenez un gestionnaire.",
  logo = false,
}: {
  homeHref: string;
  catalogueHref?: string;
  // What may have happened, for the screen that knows: an article can be
  // archived, an unknown public address cannot.
  message?: string;
  logo?: boolean;
}) {
  return (
    <div
      data-slot="not-found"
      className="mx-auto flex w-full max-w-xl flex-col items-center gap-4 py-10 text-center sm:py-16"
    >
      {logo ? (
        // Decorative: the heading says what happened (docs/DECISIONS.md, 026).
        <Image
          src={clubLogo}
          alt=""
          width={96}
          height={96}
          className="size-24 rounded-3xl border border-border bg-card p-2"
        />
      ) : null}
      <span
        aria-hidden="true"
        className="font-heading text-6xl leading-none font-bold tracking-tight text-primary sm:text-7xl"
      >
        404
      </span>
      <div className="grid gap-2">
        <h1 className="font-heading text-2xl font-bold text-primary sm:text-3xl">
          Page introuvable
        </h1>
        <p className="text-[15px] leading-relaxed text-muted-foreground">
          {message}
        </p>
      </div>
      <div className="mt-2 flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:justify-center">
        <Link
          href={homeHref}
          className={buttonVariants({ className: "h-12 px-6 text-base" })}
        >
          Retour à l’accueil
        </Link>
        {catalogueHref ? (
          <Link
            href={catalogueHref}
            className={buttonVariants({
              variant: "outline",
              className: "h-12 px-6 text-base",
            })}
          >
            Voir le catalogue
          </Link>
        ) : null}
      </div>
    </div>
  );
}
