import Image from "next/image";
import type { ReactNode } from "react";
import clubLogo from "@/assets/club-logo-small.svg";

// The first screens a person meets (docs/design/redesign/, shared screens).
// A phone gets the club over a navy cover and the form as a white sheet at the
// bottom, where the thumb is. From 1024 px the cover and the form sit side by
// side. The logo keeps the size and the empty alternative text of decision 043:
// the name is written next to it, so the image is decorative.
export function AuthScreen({
  heroTitle,
  heroText,
  mobileTitle,
  mobileText,
  children,
}: {
  heroTitle: string;
  heroText: string;
  mobileTitle?: string;
  mobileText?: string;
  children: ReactNode;
}) {
  return (
    <main className="flex min-h-dvh flex-col bg-primary lg:grid lg:grid-cols-2 lg:bg-background">
      <section className="relative flex flex-1 flex-col items-center justify-center gap-4 overflow-hidden bg-primary px-6 py-10 lg:items-stretch lg:justify-between lg:gap-6 lg:p-12">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 -right-20 size-72 rounded-full bg-brand opacity-20 lg:-top-24 lg:-right-28 lg:size-[420px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-44 -left-16 size-40 rounded-full border-2 border-brand opacity-35 lg:top-auto lg:-bottom-20 lg:-left-20 lg:size-64"
        />

        <div className="relative flex flex-col items-center gap-3 lg:flex-row lg:items-center lg:gap-3.5">
          <Image
            src={clubLogo}
            alt=""
            width={56}
            height={56}
            preload
            data-testid="club-logo"
            className="size-14 shrink-0 rounded-2xl"
          />
          <div className="flex flex-col items-center lg:items-start">
            <span className="font-heading text-[26px] leading-tight font-bold text-primary-foreground lg:text-xl">
              Etoile Gym
            </span>
            <span className="text-sm text-secondary">Espace comité</span>
          </div>
        </div>

        {mobileTitle || mobileText ? (
          <div className="relative flex flex-col items-center gap-2 text-center lg:hidden">
            {mobileTitle ? (
              <p className="font-heading text-[22px] font-bold text-primary-foreground">
                {mobileTitle}
              </p>
            ) : null}
            {mobileText ? (
              <p className="max-w-xs text-sm text-secondary">{mobileText}</p>
            ) : null}
          </div>
        ) : null}

        <div className="relative hidden flex-col gap-3 lg:flex">
          <p className="max-w-lg font-heading text-4xl leading-[1.15] font-bold tracking-[-0.01em] text-primary-foreground">
            {heroTitle}
          </p>
          <p className="max-w-md text-base leading-relaxed text-secondary">
            {heroText}
          </p>
        </div>
      </section>

      <section className="relative flex flex-col rounded-t-[28px] bg-background px-6 pt-7 pb-10 lg:items-center lg:justify-center lg:rounded-none lg:p-12">
        <div className="w-full lg:max-w-[400px]">{children}</div>
      </section>
    </main>
  );
}
