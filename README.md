# Theatre Reservations System

![Polito Logo](logo_polito.jpg)

A full-stack web application designed to manage seat bookings for a theatre. The system supports multi-role and multi-factor authentication, along with secure API endpoints implementation and credentials hashing & salting.


## Features

* **Interactive Theatre Map:** A visual grid of the theatre rows and seats with dynamic, state-based coloring (Available, Occupied, Selected, Owned).
* **Flexible Booking Options:** Users can book seats visually by clicking on the map or by specifying the desired quantity and seat category (Premium/Normal).
* **Advanced Authentication:** Secure login flow supporting distinct roles. Admin users must complete a Time-based One-Time Password (TOTP) 2-factor authentication step to access administrative privileges.
* **Reservation Management:** Logged-in users can view, modify (add/remove seats), or cancel their bookings.
* **Admin Dashboard:** Fully verified admins can oversee all system reservations and manage bookings on behalf of other users (excluding their own).
* **Anti-Sniping Rule:** A 40-second re-book lock is recorded against the owner whenever a seat is freed, preventing immediate recovery or unfair hoarding.


## Architecture & Tech Stack

The project follows a decoupled client-server architecture:

* **Frontend:** React, React Router (for SPA routing), React Context (for global authentication state), Bootstrap (for responsive UI components).
* **Backend:** Node.js, Express, SQLite3 (relational database).
* **Authentication:** Session-based authentication with bcrypt hashing, paired with a custom TOTP implementation for 2FA replay protection.


## Project Structure

### React Client Application Routes

* `/` — **Home Page:** Displays the interactive theatre map. Guests can view seat statuses in read-only mode, while logged-in users can select free seats to book them.
* `/login` — **Login Page:** Handles the multi-step authentication flow (Credentials -> Admin Role Choice -> TOTP Step).
* `/reservations` — **My Reservations:** Displays the current user's bookings with an integrated map-based editor to add/remove seats or delete a reservation entirely.
* `/reservations/all` — **Admin Dashboard:** Accessible only to verified admins who completed 2FA. Displays every active reservation with owner details and allows cross-user modifications.
* `*` — **404 Page:** Custom fallback view for non-existent paths.



## API Documentation

### Public Endpoints

* `GET /api/rows` — Fetches theatre rows configuration.
* `GET /api/seats` — Fetches all seats along with their current occupation status.

### Authenticated Endpoints

* `GET /api/reservations` — Retrieves the active reservations belonging to the session owner.
* `GET /api/reservations/all` — *(Admin Only)* Retrieves every reservation in the system.
* `POST /api/reservations` — Creates a new reservation using either an array of explicit `seatIds` or a `{ category, count }` pair.
* `POST /api/reservations/:id/seats` — Adds specific seats to an existing reservation.
* `DELETE /api/reservations/:id/seats` — Removes specific seats from a reservation, triggering the 40-second cooldown lock.
* `DELETE /api/reservations/:id` — Cancels an entire reservation and locks the freed seats.

### Sessions & Auth

* `POST /api/sessions` — Initiates credentials verification.
* `GET /api/sessions/current` — Validates the active session and checks 2FA status.
* `DELETE /api/sessions/current` — Logs out the user and destroys the session.
* `POST /api/login-totp` — Submits and verifies the 6-digit 2FA token.


## Database Schema

The SQLite database consists of the following core tables:

* `users`: Stores credentials hashes, salts, admin flags, and TOTP state data (`totp_secret`, `last_totp_step`).
* `rows`: Defines the layout structure and ordering (e.g., Premium rows vs Normal rows).
* `seats`: Individual seat records containing row mappings, numbering, and current `reservation_id` foreign keys.
* `reservations`: Tracks booking ownership and timestamps.
* `seat_releases`: Enforces the security cooldown by logging `user_id`, `seat_id`, and `released_at` timestamps.

## Installation & Setup

### Prerequisites

* Node.js (v16 or higher recommended)
* npm

### 1. Clone the repository

```bash
git clone https://github.com/lelio-palmix/Theatre_Reservations_System
```

### 2. Backend Setup

```bash
cd server
npm ci
nodemon index.mjs

```

### 3. Frontend Setup

```bash
cd ../client
npm ci
npm run dev

```


## Demo Credentials

All test accounts share the password (just for development): `pwd`

* **Standard Users:** `user1` (with existing bookings), `user2` (empty profile).
* **Administrators:** `admin1` (with existing bookings), `admin2` (empty profile). *Requires a TOTP generator application configured with the database secret for the 2FA step.*

**All admins share the same TOTP secret just for convenience (not in production). Furthermore, all session cookies are signed with a secret visible in clear on `index.mjs`, for the same reason.**

## Interface Screenshots

### Login & Authentication Flow

![Login Form](img/login.png)

![Admin Choice](img/admin-choice.png)

![Admin TOTP](img/admin-totp.png)

### Theatre Visuals

![Seat Selection Client](img/screenshot.png)

![Guest Map](img/map-guest.png)

![Editing Reservation Map](img/reservation-edit.png)

### Admin Views

![Admin Map 2FA](img/admin-map-2fa.png)

![Admin All Reservations](img/admin-all-reservations.png)