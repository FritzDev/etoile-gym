# Costume app: UX mock

> The portal's look and navigation now follow `docs/design/redesign/` (`docs/DECISIONS.md` → 055).
> This mock stays as the source of the development seed.

`costumes-mock.html` is a single-file HTML and JavaScript mock. Open it in a browser. It shows the
intended UX: catalogue, size filter, reservation sheet and the admin status flow. Its seed data (15
models) comes from the club's inventory PDFs and is the source for the development seed.

**Reference only.** Never import it, and rebuild its screens with the project's components.
`docs/TECHNICAL_PLAN.md` wins wherever they differ:

| In the mock | In the app |
| --- | --- |
| One model booked at a time | A basket with several models |
| No sign-in; the coach's name is typed in the admin tab | Accounts with roles |
| Stock computed and checked in the browser | Stored counters and conditional updates in the database |
| Booking window is an open/closed button | Opening and closing dates, plus manual close |
| Cancelling deletes the reservation | The reservation is kept as cancelled |
| Dismissing the return prompt records everything as missing | The return form needs explicit confirmation |
| Emoji and colour instead of photos | Real photos |
| Purple theme | The club's white and blue (`docs/DECISIONS.md` → 022) |

The demo coach name was replaced by an invented one, because the repository is public.
