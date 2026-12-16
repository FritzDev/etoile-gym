import type { Metadata } from "next";
import Image, { type StaticImageData } from "next/image";
import { type ReactNode, Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ACTIVATION_LINK_DAYS } from "@/lib/auth/activation-link";
import { PASSWORD_MIN_LENGTH } from "@/lib/auth/auth-schemas";
import { requireAccess } from "@/lib/auth/session";
// Phone screenshots of invented data, taken by `pnpm guide:screenshots`.
import activate from "./images/activate.png";
import basket from "./images/basket.png";
import bookingWindow from "./images/booking-window.png";
import catalogue from "./images/catalogue.png";
import handout from "./images/handout.png";
import myReservations from "./images/my-reservations.png";
import newAccount from "./images/new-account.png";
import returnForm from "./images/return.png";

export const metadata: Metadata = { title: "Guide d’utilisation" };

export default function GuidePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Guide />
    </Suspense>
  );
}

// One page for coaches and admins; `pnpm guide:pdf` prints it, as an admin, for
// the club to send before the booking window opens.
async function Guide() {
  const user = await requireAccess("COACH");

  return (
    <div className="grid gap-3">
      {/* A focused screen, opened from the account menu: it has no tab bar. */}
      <div className="print:hidden">
        <BackLink href="/portal" label="Accueil" />
      </div>
      <Card>
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold text-primary">
            Guide d’utilisation
          </h1>
          <p className="text-sm text-muted-foreground">
            Les étapes principales de l’espace comité. Ce guide reste dans le
            menu de votre compte, sous vos initiales. Les captures d’écran
            montrent des données inventées.
          </p>
        </CardHeader>
      </Card>

      <GuideSection title="Coachs" id="coachs">
        <GuideStep
          number={1}
          title="Activer votre compte"
          image={activate}
          alt="L’écran « Choisir un mot de passe »."
        >
          <p>
            Un gestionnaire vous envoie un lien d’activation. Ouvrez-le et
            choisissez un mot de passe d’au moins {PASSWORD_MIN_LENGTH}{" "}
            caractères, puis connectez-vous avec votre adresse e-mail.
          </p>
          <p>
            Sont refusés : votre nom, votre adresse e-mail, les mots de passe
            courants, les répétitions et les suites comme 1234.
          </p>
          <p>
            Le lien ne sert qu’une fois et reste valable {ACTIVATION_LINK_DAYS}{" "}
            jours. S’il ne marche plus, demandez-en un nouveau.
          </p>
        </GuideStep>
        <GuideStep
          number={2}
          title="Choisir les costumes"
          image={catalogue}
          alt="La fiche d’un costume, avec ses tailles et le bouton « Ajouter au panier »."
        >
          <p>
            Dans <Place>Catalogue</Place>, ouvrez un costume. Choisissez la
            taille et la quantité, puis touchez <Place>Ajouter au panier</Place>
            . Recommencez pour chaque taille. Un costume épuisé n’apparaît pas
            dans la liste.
          </p>
          <p>
            Le panier reste sur votre téléphone et ne réserve rien : le stock
            n’est retiré qu’à la confirmation.
          </p>
        </GuideStep>
        <GuideStep
          number={3}
          title="Confirmer le panier"
          image={basket}
          alt="Le panier, avec le choix de l’équipe et le bouton « Confirmer la réservation »."
        >
          <p>
            Dans <Place>Panier</Place>, choisissez l’équipe puis touchez{" "}
            <Place>Confirmer la réservation</Place>. Les lignes réservées
            quittent le panier.
          </p>
          <p>
            Une taille qui manque de stock reste dans le panier avec la quantité
            encore disponible : ajustez-la ou retirez-la. On ne confirme que
            pendant la période de réservation, indiquée sur{" "}
            <Place>Accueil</Place>.
          </p>
        </GuideStep>
        <GuideStep
          number={4}
          title="Suivre ou annuler"
          image={myReservations}
          alt="L’écran « Mes réservations », avec une réservation et ses lignes."
        >
          <p>
            <Place>Réservations</Place> liste vos réservations en cours et
            terminées, avec leur statut : Réservé, Sorti, Rendu ou Annulé.
          </p>
          <p>
            Avant la remise des costumes, <Place>Modifier</Place> change la
            quantité d’une ligne ou la retire, et{" "}
            <Place>Annuler la réservation</Place> annule tout : le stock
            redevient disponible pour les autres équipes.
          </p>
        </GuideStep>
      </GuideSection>

      {user.role === "ADMIN" ? (
        <GuideSection title="Gestionnaires" id="gestionnaires" newPrintedPage>
          <GuideStep
            number={1}
            title="Ajouter un compte"
            image={newAccount}
            alt="Le lien d’activation d’un nouveau compte, masqué, avec les boutons pour le copier ou le partager."
          >
            <p>
              La gestion s’ouvre depuis le menu de votre compte :{" "}
              <Place>Gestion du club</Place>. Dans <Place>Comptes</Place>,
              touchez <Place>+&nbsp;Compte</Place> (
              <Place>Ajouter un compte</Place> sur ordinateur), saisissez le nom
              et l’adresse e-mail, puis envoyez à la personne le lien affiché.
              Il n’est montré qu’une fois.
            </p>
            <p>
              Dans <Place>Équipes</Place>, ouvrez ensuite chacune de ses équipes
              pour y rattacher ce coach.
            </p>
          </GuideStep>
          <GuideStep
            number={2}
            title="Ouvrir la période de réservation"
            image={bookingWindow}
            alt="L’écran « Période de réservation », avec l’ouverture, la fermeture et le bouton pour fermer les réservations."
          >
            <p>
              Dans <Place>Période de réservation</Place>, réglez l’ouverture et
              la fermeture, puis enregistrez.
            </p>
            <p>
              <Place>Fermer les réservations</Place> arrête tout de suite les
              nouvelles réservations, et <Place>Rouvrir les réservations</Place>{" "}
              lève cette fermeture.
            </p>
          </GuideStep>
          <GuideStep
            number={3}
            title="Remettre les costumes"
            image={handout}
            alt="La remise d’une réservation, avec ses lignes et le bouton « Marquer sorti »."
          >
            <p>
              Dans les <Place>Réservations</Place> de la gestion, cherchez
              l’équipe, le coach ou le costume, puis ouvrez la réservation.
            </p>
            <p>
              Donnez les pièces listées, touchez <Place>Marquer sorti</Place> et
              confirmez.
            </p>
          </GuideStep>
          <GuideStep
            number={4}
            title="Enregistrer le retour"
            image={returnForm}
            alt="Le formulaire de retour, avec la quantité rendue de chaque ligne."
          >
            <p>
              Sur la même réservation, indiquez la quantité rendue de chaque
              ligne, ou touchez <Place>Tout est revenu</Place>. Touchez ensuite{" "}
              <Place>Enregistrer le retour</Place> et confirmez.
            </p>
            <p>
              Ce qui n’est pas revenu quitte le stock et apparaît dans{" "}
              <Place>Manquants ou abîmés</Place>.
            </p>
          </GuideStep>
        </GuideSection>
      ) : null}
    </div>
  );
}

// In the PDF, the admins' part starts on its own page.
function GuideSection({
  title,
  id,
  newPrintedPage = false,
  children,
}: {
  title: string;
  id: string;
  newPrintedPage?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className={newPrintedPage ? "print:break-before-page" : undefined}
    >
      <Card>
        <CardHeader>
          <h2
            id={id}
            className="font-heading text-lg font-semibold text-primary"
          >
            {title}
          </h2>
        </CardHeader>
        <CardContent>
          {/* Printed, two steps side by side: each audience gets one page. */}
          <ol className="grid gap-6 print:grid-cols-2 print:gap-x-8">
            {children}
          </ol>
        </CardContent>
      </Card>
    </section>
  );
}

function GuideStep({
  number,
  title,
  image,
  alt,
  children,
}: {
  number: number;
  title: string;
  image: StaticImageData;
  alt: string;
  children: ReactNode;
}) {
  return (
    <li className="grid content-start gap-3 break-inside-avoid sm:grid-cols-[1fr_auto] sm:items-start print:grid-cols-1">
      <div className="grid gap-2">
        <h3 className="flex items-baseline gap-2 font-heading text-base font-semibold">
          <span
            aria-hidden="true"
            className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm text-primary-foreground"
          >
            {number}
          </span>
          <span>{title}</span>
        </h3>
        {children}
      </div>
      <Image
        src={image}
        alt={alt}
        sizes="12rem"
        className="h-auto w-48 justify-self-center rounded-lg border shadow-sm print:w-36"
      />
    </li>
  );
}

// A screen, menu entry or button the reader looks for, named as it reads. The
// quotes hold to their words with no-break spaces, as French typesetting wants.
function Place({ children }: { children: ReactNode }) {
  return <span className="font-medium">«&nbsp;{children}&nbsp;»</span>;
}
