# Glossary

Code, database, routes, file names and docs are in **English**. The UI is in **French**. This table
is the single mapping between the two. Read it before naming anything; never introduce a synonym
(no `item` for a costume model, no `order` or `booking` for a reservation, no `cart` for the basket).

## Domain

| Code (English) | Table / type | UI (French) | Meaning |
| --- | --- | --- | --- |
| costume model | `CostumeModel` | Costume, modèle | One kind of costume, with a name, a category and a photo, for example red tutus |
| category | `CostumeModel.category` | Catégorie | `BOTTOM` (Bas), `TOP` (Hauts), `DRESS_JUMPSUIT` (Robes & combis) |
| variant | `Variant` | Taille | What stock is counted on: usually a size, sometimes a colour. A model has 1..n variants |
| size type | `Variant.sizeType` | Type de taille | `AGE` (Âge), `LETTER` (Lettre), `NUMBER` (Numéro), `ONE_SIZE` (Taille unique, TU), `CUSTOM` (Sur mesure), `COLOR` (Couleur) |
| total quantity | `Variant.totalQty` | Stock total | What the club owns |
| available quantity | `Variant.availableQty` | Disponible | What can be booked now |
| basket | — (kept on the phone) | Panier | Lines chosen but not confirmed. Holds no stock |
| reservation | `Reservation` | Réservation (résa) | What a coach has confirmed, for one team or show |
| reservation line | `ReservationLine` | Ligne | One variant and a quantity |
| short line | — | Stock insuffisant | A line that could not be booked at confirmation |
| team or show | `Reservation.teamName` | Équipe / spectacle | Free text, for example « Poussines — numéro pirates » |
| booking window | `BookingWindow` | Période de réservation | When new reservations are accepted |

## Reservation life cycle

| Code | UI (French) | Meaning |
| --- | --- | --- |
| `RESERVED` | Réservé | Confirmed, costumes not handed out yet |
| `CHECKED_OUT` | Sorti | Costumes handed out |
| `RETURNED` | Rendu | Return recorded; the reservation is closed |
| `CANCELLED` | Annulé | Cancelled before checkout |
| check out | Marquer sorti | An admin records the handout |
| record a return | Enregistrer le retour | An admin records the quantities that came back |
| missing or damaged | Manquant ou abîmé | Booked minus returned; removed from stock |

## People and access

| Code (English) | Table / type | UI (French) | Meaning |
| --- | --- | --- | --- |
| coach | `COACH` | Coach | Books costumes for a team |
| admin | `ADMIN` | Gestionnaire | Manages costumes, loans and accounts; can also book |
| activation link | `ActivationToken` | Lien d'activation | Single-use link to set a password, for activation or reset |
| reset link | `ActivationToken` | Lien de réinitialisation | What the screens call such a link for an account that already has a password |
| sign in / sign out | `Session` | Se connecter / Se déconnecter | Open or end a session. The screen is « Connexion » |
| password | `Account.password` | Mot de passe | Stored hashed |
| account | `User` | Compte | A coach's or an admin's access to the portal |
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
| my reservations | Mes réservations |
| management (admin area, `/portal/manage`) | Gestion |
| accounts (`/portal/manage/accounts`) | Comptes |
| new account (`/portal/manage/accounts/new`) | Ajouter un compte |
| account (`/portal/manage/accounts/[id]`) | Compte |
