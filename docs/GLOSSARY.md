# Glossary

Code, database, routes, file names and docs are in **English**. The UI is in **French**. This table
is the single mapping between the two. Read it before naming anything; never introduce a synonym
(no `item` for an article model, no `order` or `booking` for a reservation, no `cart` for the basket).

## Domain

The code and the database both say `article` (`docs/DECISIONS.md` → 078). The one exception is the
table of `Variant`, which is `ArticleVariant`. A view under each old name (`CostumeModel`,
`CostumeCategory`, `CostumeModelColour`, `Variant`, with the column `costumeModelId`) keeps the previous
release running until a later release drops it: new code never uses them.

| Code (English) | Table / type | UI (French) | Meaning |
| --- | --- | --- | --- |
| article model | `ArticleModel` | Article, modèle | One kind of article (a costume, an accessory…), with a name, a category and a photo, for example red tutus |
| category | `ArticleCategory`, `ArticleModel.categoryId` | Catégorie | The list an article model belongs to, kept by admins: a French name, a symbol (one emoji), an order, deactivated rather than deleted. Every model has exactly one (`docs/DECISIONS.md` → 067) |
| legacy category | `ArticleModel.legacyCategory`, `Category` | — (never shown) | The enum column of the release before the categories table. A database trigger keeps the previous release's writes flowing into the key; a later release drops both |
| variant | `Variant` (table `ArticleVariant`) | Taille | What stock is counted on: a size value. A model has 1..n variants |
| a variant's article model | `Variant.articleModel`, `articleModelId` | Article | Not `model`, which Prisma uses for something else |
| variant label | — (derived by `variantLabel()`) | Taille | The French label shown for a variant, for example « 7 ans » or « TU enfant », with its colour when it has one: « 10 ans · Rouge », and only « Rouge » for « Sans taille ». Never stored |
| stock by colour | `ArticleModel.stockByColour` | Stock par couleur | An article that counts its stock per size and colour (a scrunchie booked in red or in blue). False by default. An admin changes it from the article, only while nothing is reserved or checked out (`docs/DECISIONS.md` → 079 and 080) |
| variant colour | `Variant.colourId` | Couleur de la taille | The colour a variant counts stock in. Set when and only when its article has stock by colour; one of the article's colours; an archived variant may have none |
| colour | `Colour`, `ArticleModelColour.colourId` | Couleur | A colour of an article model, from the list admins keep. French name, swatch, order, deactivated rather than deleted. Zero, one or several. Never deleted while a model or a variant has it |
| size type | `Variant.sizeType`, `SizeType` | Type de taille | `AGE` (Âge), `LETTER` (Lettre), `NUMBER` (Numéro), `ONE_SIZE` (Taille unique, TU), `CUSTOM` (Sur mesure), `NONE` (Sans taille) |
| size value | `Variant.sizeValue` | Taille | The chosen value of the fixed list of its type, in English (`7`, `XL`, `34`, `ADULT`, `CHILD`, `CUSTOM`, `NONE`), or an age range (`10-12`). Required. Unique per model and colour |
| one size adult/child | `Variant.sizeValue` (`ADULT`, `CHILD`) | TU adulte, TU enfant | The only two one-size values; no other one-size spelling |
| sort order | `Variant.sortOrder` | Ordre | Order of the variants of a model |
| photo | `ArticleModel.photoKey` | Photo | The key says where the stored photo is |
| archive | `archivedAt` | Archiver, Archivé | Hidden and not bookable; the history is kept |
| total quantity | `Variant.totalQty` | Stock total | What the club owns |
| available quantity | `Variant.availableQty` | Disponible | What can be booked now |
| sold out | — (worked out) | Épuisé | No available quantity in the listed size or colour, or in any active variant. A model with no active variant is not sold out |
| basket | — (kept on the phone) | Panier | Lines chosen but not confirmed. Holds no stock |
| team | `Team` | Équipe | A group its coaches book for. Kept by admins; the people attached to it are its coaches, admins included. Deactivated rather than deleted |
| coach of a team | `_CoachTeams` | Coach rattaché | The many-to-many between a team and the accounts attached to it. The team screens call them coaches, admins included (`docs/DECISIONS.md` → 064) |
| attach a coach to a team | `Team.coaches` | Rattacher un coach | Link an active coach or admin account to a team from the team's screen, with a picker that searches by name or e-mail |
| detach a coach | `Team.coaches` | Retirer un coach | Remove the link; reservations already made are unchanged |
| reservation | `Reservation` | Réservation (résa) | What a coach has confirmed, for one team |
| reservation line | `ReservationLine` | Ligne | One variant and a quantity |
| short line | — | Stock insuffisant | A line that could not be booked at confirmation |
| team at booking time | `Reservation.teamName`, `Reservation.teamId` | Équipe | The chosen team, and a copy of its name so a later rename does not rewrite history |
| booking window | `BookingWindow` | Période de réservation | When new reservations are accepted |
| close booking by hand | `BookingWindow.closedAt` | Fermer les réservations | An admin stops new reservations, whatever the dates say |
| coach of a reservation | `Reservation.coachId` | Coach | The account that booked, also when it is an admin's |
| submission id | `Reservation.submissionId` | — (never shown) | Created by the phone for one basket submission |
| confirmation result | `Reservation.confirmationResult` | Résultat de la réservation | What the confirmation answered |

### Colours

A **colour** is a row of `Colour`, kept by admins (`docs/DECISIONS.md` → 036): a French name, a
`#rrggbb` swatch, a sort order and a deactivation date. An article model has zero, one or several
colours, whatever its sizes, through `ArticleModelColour` (`docs/DECISIONS.md` → 045). The name is
data and can be renamed; the screens always show it next to the swatch. A deactivated colour stays
on the models that have it and is never offered for a new one. The migration starts the list with
the 17 colours of the fixed list 033 held, in the same order: Noir, Blanc, Gris, Argenté, Doré,
Beige, Marron, Rouge, Rose, Orange, Jaune, Vert, Kaki, Bleu, Bleu marine, Violet, Multicolore.

An article that opts in to **stock par couleur** (`ArticleModel.stockByColour`, 079) counts a size
per colour: each variant carries one colour (`Variant.colourId`), one of the article's, and its
label adds the colour (« 10 ans · Rouge »). A colour that a model or a variant has is never
deleted.

### Categories

A **category** is a row of `ArticleCategory`, kept by admins (`docs/DECISIONS.md` → 067): a French
name, a symbol (one emoji), a sort order and a deactivation date. An article model has exactly one,
by foreign key. The name and the symbol are data and can be renamed; every screen that names a
category shows its current symbol and name. A deactivated category stays on the models that have
it and is never offered for a new one. The migration starts the list with the three values the
`Category` enum held, in its order — 👖 Bas, 👕 Hauts, 👗 Robes & combis — plus the one the enum
never had: 🎀 Accessoires. The table is not called `Category`: PostgreSQL keeps the old enum of
that name until a later release drops it.

### Statuses

A **status tone** (—, never shown) is the pastel hue behind a status label: `success`, `danger`,
`warning`, `information` or `neutral`. The label's text always names the status, so its tone only
helps tell statuses apart (`docs/DECISIONS.md` → 041).

## Reservation life cycle

`ReservationStatus` is the type of the four statuses.


| Code | UI (French) | Meaning |
| --- | --- | --- |
| `RESERVED` | Réservé | Confirmed, articles not handed out yet |
| `CHECKED_OUT` | Sorti | Articles handed out |
| `RETURNED` | Rendu | Return recorded; the reservation is closed |
| `CANCELLED` | Annulé | Cancelled before checkout |
| check out | Marquer sorti | An admin records the handout |
| record a return | Enregistrer le retour | An admin records the quantities that came back |
| missing or damaged | Manquant ou abîmé | Booked minus returned; removed from stock |
| returned quantity (`ReservationLine.returnedQty`) | Quantité rendue | How many of a line came back |
| remove a line (`ReservationLine.removedAt`) | Retirer une ligne | Before checkout; the line stays in the history |
| change a line's quantity (`ReservationLine.quantity`) | Modifier | Before checkout, on a reserved line: lowering gives pieces back to the stock, raising books more while booking is open (062) |
| admin who checked out, who recorded the return (`checkedOutById`, `returnedById`) | — | Kept with the reservation |

## People and access

| Code (English) | Table / type | UI (French) | Meaning |
| --- | --- | --- | --- |
| coach | `COACH` | Coach | Books articles for their teams. An admin attached to a team is one of its coaches there |
| admin | `ADMIN` | Gestionnaire | Manages articles, loans, teams and accounts. May be linked to teams and book like a coach |
| activation link | `ActivationToken` | Lien d'activation | Single-use link to set a password, for activation or reset |
| reset link | `ActivationToken` | Lien de réinitialisation | What the screens call such a link for an account that already has a password |
| sign in / sign out | `Session` | Se connecter / Se déconnecter | Open or end a session. The screen is « Connexion » |
| password | `Account.password` | Mot de passe | Stored hashed |
| account | `User` | Compte | A coach's or an admin's access to the portal |
| person summary | — (shown by `PersonSummary`) | — | A person as the admin screens show them: name, role, then the labels of their active teams. A deactivated team is never shown |
| account state: waiting, active, deactivated | — (worked out) | En attente d'activation, Actif, Désactivé | Deactivated; else waiting while it has no password; else active |
| active admin | — | Gestionnaire actif | Admin role, not deactivated, with a password |
| deactivate | `User` | Désactiver | Block an account without deleting it |
| reactivate | `User` | Réactiver | Lift a deactivation. The account then waits for a new activation link |
| committee portal | — | Espace comité | The private part of the site |

## Screens

| Code (English) | UI (French) |
| --- | --- |
| portal home (`/portal`) | Accueil |
| sign-in (`/sign-in`) | Connexion |
| activation (`/activate`) | Choisir un mot de passe |
| catalogue | Catalogue |
| browse the catalogue (`/portal/catalogue`) | Catalogue |
| article model (`/portal/catalogue/[id]`) | Article |
| basket (`/portal/basket`) | Panier |
| new article model (`/portal/manage/catalogue/new`) | Ajouter un article |
| article model (`/portal/manage/catalogue/[id]`) | Article |
| my reservations (`/portal/reservations`) | Mes réservations |
| management (admin area, `/portal/manage`) | Gestion |
| booking window (`/portal/manage/booking-window`) | Période de réservation |
| reservations (admin, `/portal/manage/reservations`) | Réservations |
| handout view (`/portal/manage/reservations/[id]`) | Remise |
| losses (`/portal/manage/losses`) | Manquants ou abîmés |
| accounts (`/portal/manage/accounts`) | Comptes |
| new account (`/portal/manage/accounts/new`) | Ajouter un compte |
| account (`/portal/manage/accounts/[id]`) | Compte |
| teams (admin, `/portal/manage/teams`) | Équipes |
| new team (`/portal/manage/teams/new`) | Ajouter une équipe |
| team (admin, `/portal/manage/teams/[id]`) | Équipe |
| colours (admin, `/portal/manage/colours`) | Couleurs |
| categories (admin, `/portal/manage/categories`) | Catégories |
| new category (`/portal/manage/categories/new`) | Ajouter une catégorie |
| category (admin, `/portal/manage/categories/[id]`) | Catégorie |
| user guide (`/portal/guide`) | Guide d’utilisation (in the account menu) |

The management hub (`/portal/manage`) groups its pages into the same three sections as the Gestion
side menu: **Pilotage** (dashboard, reservations, booking window, missing or damaged), **Catalogue**
(articles, categories and colours) and **Club** (accounts and teams). Its counters « À remettre », « Chez les
équipes », « Rendus » and « Manquants ou abîmés » count the reservations and the losses, and link to
the matching list.

## UI

| Code (English) | UI (French) | Meaning |
| --- | --- | --- |
| hint (`src/components/hint.tsx`) | Aucun libellé (icône seulement) | A short explanatory notice, always visible, with an icon and a tinted background. Tones: `info` and `warning`; no text label is rendered |
| favicon (`src/app/icon.svg`) | Aucun libellé (icône d'onglet) | The blue star of the club's logo in the browser tab; its colour is the logo's own blue (`docs/DECISIONS.md` → 043) |
| page (`p` in the address) | Page | One slice of a list, at most 20 rows. `p` counts the loaded pages; it is never shown |
| status filter (`state` in the address) | Statut | The active, archived (or deactivated) or all rows of an admin list. Active by default; an archived row is never read unless chosen (`docs/DECISIONS.md` → 050) |
| cursor (`PageCursor`) | — (never shown) | An opaque position in a list's order, used to read the next page without an offset |
| load more | Voir plus | The visible link that opens the next page; the list also loads it when its sentinel nears the screen |
| catalogue name key (`catalogue_name_key()`) | — (never shown) | A name compared without case, accents or repeated spaces; the lists' search and order use it for accounts, teams, articles and losses |
| team name key (`team_name_key()`) | — (never shown) | The same comparison for a team's name; the teams list and the team search use it |
| colour name key (`colour_name_key()`) | — (never shown) | The same comparison for a colour's name; the colours list uses it |
| category name key (`category_name_key()`) | — (never shown) | The same comparison for a category's name; the categories list uses it |
