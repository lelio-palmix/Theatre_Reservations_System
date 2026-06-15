[![Review Assignment Due Date](https://classroom.github.com/assets/deadline-readme-button-22041afd0340ce965d47ae6ef1cefeee28c7c493a6346c4f15d667ab976d596c.svg)](https://classroom.github.com/a/qm-fpFT_)
# Exam #1: "Theater"
## Student: s353536 PALMISANO LELIO 

## React Client Application Routes

- Route `/`: home page showing the theatre map. Guests see the seats and their status in read-only mode; logged-in users can click free seats to select them and confirm a booking, or book by number and category.
- Route `/login`: login page. Handles the whole authentication flow: username/password, then for admins the choice to act as admin with the TOTP step.
- Route `/reservations`: the current user's reservations, with a map-based editor to add/remove seats or delete a reservation. Redirects to `/login` when not logged in.
- Route `/reservations/all`: every reservation of every user, with the owner shown. From here an acting admin can edit or delete other users' reservations, but never their own. Protected: redirects to `/login` unless the user is an admin who has completed 2FA (acting admin).
- Route `*` (any other path): "page does not exist" view with a link back to the map.

## API Server

### Theatre layout (public)

- `GET /api/rows` — no parameters.
  Response: theatre rows `[{ id, label, position, numSeats }]`.
- `GET /api/seats` — no parameters.
  Response: all seats with status `[{ id, row, number, category, occupied }]`.

### Reservations (authenticated)

- `GET /api/reservations` — current user's reservations; no parameters.
  Response: `[{ id, createdAt, seats: [{ id, row, number, category }] }]`.
- `GET /api/reservations/all` — acting admin only; no parameters.
  Response: every reservation with owner `[{ id, createdAt, userId, username, seats: [...] }]`.
- `POST /api/reservations` — body is **either** `{ seatIds: [int] }` **or** `{ category, count }` (exactly one).
  Response: `{ success: true, reservationId }` (by-number also returns `seatIds`); `422 { error }` on failure, `403` if an acting admin tries to create one.
- `POST /api/reservations/:id/seats` — owner/acting admin; param `:id`, body `{ seatIds: [int] }` (seats to add).
  Response: `{ success: true }`; `403`/`404`/`422` on auth, missing reservation, or invalid input / unavailable seats (already booked or within the 40s re-book lock).
- `DELETE /api/reservations/:id/seats` — owner/acting admin; param `:id`, body `{ seatIds: [int] }` (seats to remove).
  Response: `{ success: true, deletedReservation }` (`true` if it became empty; records the 40s re-book lock against the reservation owner for every freed seat).
- `DELETE /api/reservations/:id` — owner/acting admin; param `:id`, no body.
  Response: `{ success: true }` (records a 40s re-book lock against the reservation owner for every freed seat).

### Sessions / Authentication

- `POST /api/sessions` — body `{ username, password }` (login).
  Response: `{ id, username, isAdmin, canDoTotp }`; `401 { error }` on wrong credentials.
- `GET /api/sessions/current` — no parameters.
  Response: `{ id, username, isAdmin, canDoTotp, isTotp }` (`isTotp` = 2FA done); `401` if not authenticated.
- `DELETE /api/sessions/current` — no parameters (logout).
  Response: `{}`.
- `POST /api/login-totp` — body `{ code }` (6-digit 2FA code; marks the session acting-admin, with replay protection).
  Response: `{ success: true }`; `401 { error }` on an invalid code.

## Database Tables

- `users`: user accounts and authentication data: `id`, `username`, `hash`, `salt`, `is_admin` (admin flag), `totp_secret` (per-user 2FA secret, `NULL` for non-admins), `last_totp_step` (last accepted TOTP step, to block code re-use).
- `rows`: the physical rows of the theatre: `id`, `label` (`A`..`G`), `position` (0-based order; positions 0 and 1 are premium), `num_seats`.
- `reservations`: a booking made by a user (one or more seats): `id`, `user_id` (owner), `created_at`.
- `seats`: every individual seat: `id`, `row_id`, `number`, `category` (`premium`/`normal`), `reservation_id` (owning reservation, `NULL` when the seat is free).
- `seat_releases`: the last time a user released a seat, used to enforce the 40-second re-booking rule: `user_id`, `seat_id`, `released_at`.

## Main React Components

- `App`: top-level routing; waits for the initial session check, then wires the routes inside the layout and redirects unauthenticated/non-admin users away from the protected routes.
- `AuthProvider` / `useAuth`: React context holding the auth state (`user`, `loggedIn`, `loggedInTotp`) and the `login`, `verifyTotp`, `logout` actions; checks the existing session once at startup.
- `GenericLayout`, `NotFoundLayout`, `LoginPage`: the navbar + `<Outlet>` shell shared by all pages, the 404 page, and the login page (which renders the right auth step through the layout's outlet).
- `Navigation`: the top navigation bar; the links it shows (My/All Reservations) and the user/Admin/2FA badges depend on the auth state, plus the Login/Logout button.
- `HomePage`: the theatre-map page; loads the seats, lets logged-in users select free seats and confirm, or book by number, and reports the outcome.
- `TheatreMap` / `MapLegend`: render the seat grid grouped by row with state-based colors (available, occupied, selected, owned, …) and a legend.
- `BookingForm`: the "book by number and category" form used on the home page.
- `MyReservationsPage` / `AllReservationsPage` / `ReservationManager` / `ReservationCard`: the two reservation lists (shared implementation) and the map-based editor to add/remove seats or delete a whole reservation.
- `LoginForm` / `AdminChoice` / `TotpForm`: the three steps of the authentication flow (credentials, the admin's choice to use 2FA, and the TOTP code form).

## Screenshot

### Theatre map (guest user)
![Theatre map, not authenticated](./img/map-guest.png)

### Login form
![Login form](./img/login.png)

### Seat selection on the theatre map (logged in)
![Seat selection on the theatre map](./img/screenshot.png)

### My reservations
![My reservations](./img/reservations.png)

### Editing a reservation on the map
![Editing a reservation on the map](./img/reservation-edit.png)

### Admin login: choice to act as admin (2FA)
![Admin choice to use 2FA](./img/admin-choice.png)

### Two-factor authentication step
![TOTP code form](./img/admin-totp.png)

### Theatre map as an acting admin (2FA verified)
![Theatre map as acting admin](./img/admin-map-2fa.png)

### All reservations (acting admin only)
![All reservations as acting admin](./img/admin-all-reservations.png)

## Users Credentials

Password is `pwd` for every account.

- `user1` / `pwd` — regular user with reservations.
- `user2` / `pwd` — regular user with no reservations.
- `admin1` / `pwd` — admin user with reservations; requires 2FA to act as admin.
- `admin2` / `pwd` — admin user with no reservations; requires 2FA to act as admin.
