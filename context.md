# Etoile Gym - Application Context & Technical Manifest

## 1. Project Vision

Etoile Gym is an associative artistic gymnastics club based in Calais, France.

**Goal:** Build a two-part website:
1. A **public showroom** — a presentation site for the club, its teams, events, and values, aimed at potential members, parents, and the general public.
2. A **committee portal** — a private internal tool for club members and administrators to manage day-to-day operations.

**Aesthetic:** Clean, modern, and sport-oriented. Reflects the energy and discipline of artistic gymnastics while remaining accessible to families.

## 2. Target Audience

- **Public site:** General public, prospective members, parents of young gymnasts, local press.
- **Committee portal:** Club committee members and administrators (internal users only).

## 3. Website Structure

### Part 1 — Public Showroom

The public-facing side of the website. No authentication required to browse.

Key sections (to be refined):
- **Home** — Hero section, club highlights, upcoming events teaser, call to action to join.
- **About the club** — History, values, team of coaches.
- **Disciplines** — Artistic gymnastics disciplines practiced at the club.
- **Teams & Results** — Competition teams, recent results and achievements.
- **Schedule** — Training timetable by group/age.
- **News** — Club news, announcements, press coverage.
- **Contact & Join** — Contact form, how to register, location/map.

### Part 2 — Internal Portal (Committee)

A private area accessible only to authenticated committee members.

Key sections (to be refined):
- **Dashboard** — Overview of club activity.
- **Member management** — List of registered gymnasts and members.
- **Event & competition management** — Create and track events.
- **Documents** — Shared internal documents (rules, forms, minutes).
- **Announcements** — Internal communication between committee members.

## 4. Design & Aesthetic

- Modern, clean, sport-oriented aesthetic.
- Mobile-first — many parents will browse on phones.
- shadcn/ui as the component library, built on Tailwind CSS.
- Typography and color palette to be defined (likely using the club's existing colors if any).

## 5. Technical Stack

| Layer | Choice |
|---|---|
| Framework | Next.js 14+ (App Router) |
| Language | TypeScript (strict mode) |
| UI | shadcn/ui + Tailwind CSS |
| Linter / Formatter | Biome |
| ORM | Prisma |
| Database | PostgreSQL (Docker for local dev) |
| Auth | NextAuth.js (Prisma adapter) |
| Unit tests | Vitest (≥80% coverage thresholds) |
| E2E tests | Playwright |
| Git hooks | Husky (pre-commit: Biome check) |
| Package manager | pnpm |

## 6. Technical Constraints & Decisions

- The public site and the committee portal live in the **same Next.js project** — the portal is gated behind authentication via NextAuth.js.
- The committee portal routes are protected at the middleware level.
- French will be the primary language of the UI (public site). The committee portal may also be French-only.
- Hosting and deployment platform TBD.
