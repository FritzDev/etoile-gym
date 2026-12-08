# Portal redesign

The target look and navigation of the portal, for coaches and admins, on phones and computers. It
restyles the screens that exist and does not change what they do: the stock rules, the actions, the
permissions and the data stay as they are. `docs/DECISIONS.md` → 055 records the choices it makes.

**Reference only.** The `mock/` files are design-canvas boards, not app code: never import them,
never copy their logic, and rebuild their screens with the project's components (shadcn/ui and the
tokens of `src/app/globals.css`). They cannot run on their own: they need the canvas runtime
(`support.js`) and the canvas's copy of the club logo (`/_blob/…`), which are not in the repository.
Read them as annotated HTML: the layout, the spacing, the sizes and the French text are in the
markup and its inline styles.

Where this folder and the rest of the docs disagree, the rest of the docs win, in this order:
`docs/DECISIONS.md`, `docs/TECHNICAL_PLAN.md`, `docs/GLOSSARY.md`, then this folder. The known
differences are listed under [What the mock gets wrong](#what-the-mock-gets-wrong).

## Principles

- **Mobile first, two layouts.** A phone layout up to 767 px, a computer layout from 1024 px; the
  tablet range uses the phone navigation with wider content. The mock draws phones at 390 × 844 and
  computers at 1280 wide.
- **One thing per screen.** A screen has one main action, placed where the thumb reaches it on a
  phone: a full-width button fixed at the bottom, above the tab bar when the screen has one.
- **The state first.** Whatever decides what the user can do (the booking window, a missing team, a
  short stock) is said at the top of the screen, in a sentence, before the content.
- **Cards and lists, not tables, on a phone.** Computers keep tables for the admin lists.
- **Touch targets of at least 44 × 44 px.** Inputs are at least 44 px high, and 16 px text on a
  phone so iOS does not zoom.
- **Nothing new in colour.** Only the existing tokens. The bright `brand` blue stays for accents,
  focus rings and large text, never small text (022). Status labels keep their five tones (041).

## Tokens

The mock writes the token values inline. In the app, use the token, never the value:

| Value in the mock | Token |
| --- | --- |
| `#032038` | `primary` (text, primary buttons, the active tab) |
| `#0497dd` | `brand` (focus ring, the selected-field border, progress) |
| `#e3f3fb` | `secondary` / `accent` (selected chips, the active tab pill) |
| `#eef8fd` | `muted` (photo placeholders, skeleton blocks) |
| `#47607a` | `muted-foreground` (secondary text) |
| `#cde7f5` | `border` |
| `#f5fbfe` | the page background |
| `#4f6375` | the scrim behind a bottom sheet or a dialog: use the dialog overlay of shadcn/ui |
| status pairs (`#e6f4e8` / `#1c5a2b` …) | the `success`, `danger`, `warning`, `information`, `neutral` tokens |

Shapes: cards 16–22 px radius, buttons and inputs 10–14 px, chips and status labels fully rounded.
Shadows only on what floats (the basket button, a menu, a dialog, a toast).

**Type**: Inter, 400 to 700, loaded with `next/font` so it is served by the app (055). Sizes: page
title 26–28 px bold, section title 17 px semibold, body 15 px, secondary 13 px, labels 11–12 px
semibold.

## Navigation

This is the part that changes how the portal is used (055).

### Phone

- **Tab bar**, at the bottom, the same four tabs for every role: Accueil, Catalogue, Panier,
  Réservations. The Panier tab shows the number of lines in the basket. Gestion is **not** a tab.
- **Account menu**: the avatar (initials) at the top right of the home screen opens a bottom sheet
  with the name, the email, the role, the teams, « Mes réservations » and « Se déconnecter ». For a
  gestionnaire it starts with « Gestion du club », which opens the management hub. It also says that
  a gestionnaire changes the name, the email and the password.
- **Where the tab bar shows**: on the four tab screens, on the management hub and on the management
  lists (reservations, costumes, accounts, teams, colours, booking window, losses). On management
  screens no tab is active.
- **Where it does not**: on focused screens, which have a back or a close button at the top left
  instead: a costume, the filters, a reservation, an account, a team, a costume form, the account
  menu, a confirmation, a dialog, sign-in and activation.
- **Back goes up, not back in history**: a costume → the catalogue, the filters → the catalogue,
  a management list → the hub, the hub → the home screen, a detail → its list. A tab screen has no
  back button.

### Computer

- **Coaches** (and gestionnaires using the coach screens): a top bar with the logo and « Espace
  comité », the links Accueil, Catalogue, Mes réservations, a Panier button with its count, and the
  avatar, which opens the same account menu as a drop-down. « Gestion du club » is in that menu, not
  in the bar.
- **Gestion**: a side menu of 240 px (`mock/AdminNav.dc.html`) in three groups: Pilotage (Tableau de bord,
  Réservations, Période de réservation, Manquants ou abîmés), Catalogue (Costumes, Couleurs) and Club
  (Comptes, Équipes), with the account at the bottom. The logo leads back to the coach screens. Pages under Gestion have a breadcrumb.
- `src/lib/core/navigation.ts` keeps deciding which roles see what; the menus read it.

## Screens

Mock file names are in `mock/`. « M » is the phone board, « D » the computer one.

### Coach

| Screen | Route | M | D | Notes |
| --- | --- | --- | --- | --- |
| Home | `/portal` | `Main` | `HomeDesktop` | Greeting and avatar. A navy card says the booking window state in one sentence (the messages of `src/lib/booking/messages.ts`) with its dates. Two tiles (lines in the basket, reservations in progress) and « Mes réservations » as cards with « Tout voir ». |
| Home, window closed | `/portal` | `ClosedHomeMobile` | `ClosedHomeDesktop` | Grey state dot, « Réservations fermées », next opening date when there is one. The catalogue and the basket stay usable; only confirming is blocked. |
| Catalogue | `/portal/catalogue` | `Catalogue` | `CatalogueDesktop` | Search, category chips, a filter button with the number of active filters, a 2-column grid of cards (photo, name, colours, sizes left). Phone: a floating basket button above the tab bar. Computer: filters in a left column. Pagination stays (044). |
| Filters | `/portal/catalogue` | `Filters` | — | Bottom sheet on a phone: size type, sizes, colours, « Disponible seulement ». The result count is on the apply button. The filters stay in the address. |
| Costume | `/portal/catalogue/[id]` | `Costume` | `CostumeDesktop` | Photo, name, category, colours. Sizes as large tappable chips with what is left; a sold-out size is disabled with « Épuisé ». Quantity stepper. Fixed « Ajouter au panier ». |
| Basket | `/portal/basket` | `Basket` | `BasketDesktop` | Team picker, lines with steppers, the booking-window sentence. « Confirmer la réservation » is disabled unless the window is open. |
| Basket, no team | `/portal/basket` | `NoTeamMobile` | `NoTeamDesktop` | Warning notice « Aucune équipe ne vous est attribuée » with what to do. |
| Confirmation result | `/portal/basket` | `ConfirmationMobile` | `ConfirmationDesktop` | What was reserved, and each short line (« Stock insuffisant ») with what to do: « Vérifiez le panier. » |
| My reservations | `/portal/reservations` | `Reservations` | `ReservationsDesktop` | Tabs « En cours » and « Terminées » with their counts. Cards with team, lines, date and the status label; a reserved one offers its existing actions (« Modifier les lignes », « Annuler »). |
| Account menu | — | `ProfileMobile` | `ProfileDesktop` | See Navigation. The boards have a Coach / Gestionnaire switch to show both. |

### Gestion

| Screen | Route | M | D | Notes |
| --- | --- | --- | --- | --- |
| Hub / dashboard | `/portal/manage` | `ManageHubMobile` | `Admin` | Counters that link to their filtered list (« À remettre », « Chez les équipes » or « Sorties », « Rendus », « Manquants ou abîmés »), the booking-window chip, the reservations needing action, links to every section. |
| Reservations | `/portal/manage/reservations` | `ReservationsListMobile` | `ReservationsList` | Status filter chips, search, cards (phone) or table (computer). |
| Reservation | `/portal/manage/reservations/[id]` | `ReservationDetailMobile` | `ReservationDetail` | Header with team, coach and status. Lines. The next action as the main button: « Marquer sorti », then « Enregistrer le retour » with a quantity per line. History. |
| Costumes | `/portal/manage/catalogue` | `CostumesListMobile` | `CostumesList` | Search, category and archived filters, rows with photo, sizes and stock. « Ajouter un costume » (a floating button on a phone). |
| Costume, edit | `/portal/manage/catalogue/[id]` | `ManageCostumeMobile` | `ManageCostume` | Photo, details, colours, sizes with their stock, archive. |
| Costume, new | `/portal/manage/catalogue/new` | `NewCostumeMobile` | `NewCostumeDesktop` | Phone: three steps (Informations, Tailles, Photos) with a progress bar. Computer: one page, with a preview of the catalogue card. Photos are optional and come with T007. |
| Accounts | `/portal/manage/accounts` | `AccountsMobile` | `Accounts` | Search, state filter, rows with role and state labels. |
| Account | `/portal/manage/accounts/[id]` | `AccountDetailMobile` | `AccountDetailDesktop` | Identity, role, state, teams, the activation link and its expiry, deactivate. |
| Teams | `/portal/manage/teams` | `TeamsMobile` | `Teams` | Add a team; one card per team with its attached accounts. |
| Team | `/portal/manage/teams/[id]` | `TeamDetailMobile` | `TeamDetailDesktop` | Rename, attached accounts with attach and remove (047), the team's reservations, deactivate. |
| Colours | `/portal/manage/colours` | `ColoursMobile` | `Colours` | Swatch and name rows, order, add, deactivate. |
| Booking window | `/portal/manage/booking-window` | `BookingWindowMobile` | `BookingWindow` | The current state as a sentence and a timeline of the opening and closing dates; « Fermer les réservations » by hand. |
| Losses | `/portal/manage/losses` | `LossesMobile` | `Losses` | « Manquant ou abîmé » lines by reservation and costume. |

### Shared

| Screen | M | D | Notes |
| --- | --- | --- | --- |
| Sign-in | `SignIn` | `SignInDesktop` | Logo and name (043), email, password, one button. |
| Activation | `ActivateMobile` | `ActivateDesktop` | Choose a password; the link's expiry (7 days). |
| Confirm dialog | `ConfirmDialogMobile` | `ConfirmDialogDesktop` | Bottom sheet on a phone, centred dialog on a computer. Icon, a question as the title, the consequence in one or two sentences, what it applies to, then the action and « Garder ». Destructive actions use the `danger` text colour as the button; recording a return uses `primary`. The boards switch between four examples. |
| Loading and error | `LoadingMobile` | `LoadingDesktop` | Skeletons shaped like the content. A failed action shows an error toast with « Réessayer ». |
| Not found | `NotFoundMobile` | `NotFoundDesktop` | A sentence and links to the home screen and the catalogue. |

Components the boards share: `CoachTabBar` (phone tab bar), `CoachTopBar` (computer top bar),
`AdminNav` (Gestion side menu).

## What the mock gets wrong

The mock's data is invented and some of its text is not the app's. The app is right:

- **Words**: use the glossary. The mock says « Détacher » where the app says « Retirer un compte »,
  and « non rendue » / « pertes » where the app says « Manquant ou abîmé ».
- **Colours**: the new-costume boards show ten colour placeholders. The real list is the admin's
  `Colour` table (036), 17 colours at the start, with deactivated colours never offered.
  `ColoursMobile` also draws the add form inline above the list; it has its own page, as accounts
  do (059).
- **Sizes**: size types and values come from `SizeType` and its fixed value lists (028), and a label
  from `variantLabel()`. The mock's « 12 ans » list is a placeholder.
- **Counts and dates**: every number and date in the mock is invented. `[DATE]` marks a date the app
  formats with `src/lib/core/dates.ts`.
- **Lists are paginated** (044): the mock shows one page with no « Voir plus ».
- **Photos**: the mock shows placeholders. Real photos come with T007 (#13); until then a screen
  shows the placeholder.
- **Names**: Camille, Noa, Alex and Dominique Exemple are invented; keep inventing names in tests and
  screenshots.
