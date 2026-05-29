-- Enable foreign key constraints to maintain referential integrity

PRAGMA foreign_keys = ON;

-- Drop existing tables so the script can be re-run from scratch

DROP TABLE IF EXISTS seat_releases;
DROP TABLE IF EXISTS reservations;
DROP TABLE IF EXISTS seats;
DROP TABLE IF EXISTS rows;
DROP TABLE IF EXISTS users;

-- Users table: stores accounts, authentication data and admin/2FA info
CREATE TABLE users (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,    -- Unique user identifier
  username    TEXT    NOT NULL UNIQUE,              -- Unique username for login
  hash        TEXT    NOT NULL,                     -- Hashed password for security
  salt        TEXT    NOT NULL,                     -- Salt used for password hashing
  is_admin    INTEGER NOT NULL DEFAULT 0,           -- Admin flag (1 if user can act as admin, 0 otherwise)
  totp_secret TEXT,                                 -- Per-user TOTP secret for 2FA (NULL if not required)
  last_totp_step INTEGER                            -- Last successful TOTP step, to prevent re-use of codes within the same time window
);

-- Rows table: describes the physical rows of the theatre
CREATE TABLE rows (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,      -- Unique row identifier
  label     TEXT    NOT NULL UNIQUE,                -- Row label shown to users ('A'..'Z')
  position  INTEGER NOT NULL UNIQUE,                -- 0-based order of the row (first 2 are premium)
  num_seats INTEGER NOT NULL CHECK (num_seats >= 8) -- Number of seats in this row (at least 8)
);

-- Reservations table: a booking made by a user (may include several seats)
CREATE TABLE reservations (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,     -- Unique reservation identifier
  user_id    INTEGER NOT NULL,                      -- ID of the user who owns the reservation
  created_at TEXT    NOT NULL,                      -- When the reservation was created
  FOREIGN KEY (user_id) REFERENCES users(id)        -- Links to the owning user
);

-- Seats table: every individual seat; the reservation_id column links it to its booking
CREATE TABLE seats (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,                             -- Unique seat identifier
  row_id         INTEGER NOT NULL,                                              -- ID of the row this seat belongs to
  number         INTEGER NOT NULL,                                              -- Seat number within the row (starts at 1)
  category       TEXT    NOT NULL CHECK (category IN ('premium','normal')),     -- Seat category
  reservation_id INTEGER,                                                       -- Owning reservation (NULL if seat is free)
  UNIQUE (row_id, number),                                                      -- A seat number is unique within its row
  FOREIGN KEY (row_id)         REFERENCES rows(id),                             -- Links to the row that contains the seat
  FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE SET NULL   -- Free the seat if its reservation is deleted
);

-- Seat_releases table: last time a user released a seat, for the 40s re-booking rule
CREATE TABLE seat_releases (
  user_id     INTEGER NOT NULL,                                                 -- ID of the user who released the seat
  seat_id     INTEGER NOT NULL,                                                 -- ID of the released seat
  released_at TEXT    NOT NULL,                                                 -- When the seat was released
  PRIMARY KEY (user_id, seat_id),                                               -- One stored release per (user, seat)
  FOREIGN KEY (user_id) REFERENCES users(id),                                   -- Links to the user who released
  FOREIGN KEY (seat_id) REFERENCES seats(id)                                    -- Links to the released seat
);

------------------------------------------------------------------------------------------------------------------------------
-- Sample data: 4 users (2 admins, 2 regular). Password is 'pwd' for everyone, each with a distinct salt.
-- Admin users store the exam TOTP secret for two-factor authentication.
INSERT INTO users (id, username, hash, salt, is_admin, totp_secret) VALUES
  (1, 'admin1', '131ef66e5c65ba5bff4e15a76e1c622c2fd304dd6240533844e5a3c43dfbce79', '9d467ca18edd0dc0245c6f9fbd0a9036', 1, 'LXBSMDTMSP2I5XFXIYRGFVWSFI'), -- Admin user 1
  (2, 'admin2', 'f683024a1ee0c214f1a8bc726fe34f3b2f205d2c760dbc3d098ec545df43a15c', 'b80b74e08e9345a0eb90e0cd540c557a', 1, 'LXBSMDTMSP2I5XFXIYRGFVWSFI'), -- Admin user 2
  (3, 'user1',  'd3f09c7f45ffbafaf9f0e4f62e99904e586fac75f19089eb446b0fef5383b117', '8614399172e9cbc79fd59204b286ba60', 0, NULL),                       -- Regular user 1
  (4, 'user2',  '86cf0a37e509145e6609a2cc5fe5a1ce64cd9a196c1034eb7187fddc1ef29056', 'c3073c9b9dc459d4df92bcb8f65d1dce', 0, NULL);                      -- Regular user 2

-- Sample rows: 7 rows (A-G), 110 seats total, with 5 distinct lengths. Rows A and B (position 0,1) are premium.
INSERT INTO rows (id, label, position, num_seats) VALUES
  (1, 'A', 0, 12),  -- Premium row
  (2, 'B', 1, 12),  -- Premium row
  (3, 'C', 2, 14),  -- Normal row
  (4, 'D', 3, 16),  -- Normal row
  (5, 'E', 4, 18),  -- Normal row
  (6, 'F', 5, 18),  -- Normal row
  (7, 'G', 6, 20);  -- Normal row

-- Sample reservations: 4 reservations owned by exactly 2 users (admin1 and user1).
INSERT INTO reservations (id, user_id, created_at) VALUES
  (1, 1, '2026-05-20T10:00:00.000Z'),   -- admin1: 2 premium seats in row A
  (2, 1, '2026-05-21T15:30:00.000Z'),   -- admin1: 3 normal seats in row D
  (3, 3, '2026-05-22T09:15:00.000Z'),   -- user1:  4 normal seats in row E
  (4, 3, '2026-05-23T18:45:00.000Z');   -- user1:  3 normal seats in row G

-- Sample seats: generate seats 1..num_seats for each row; premium for rows in position 0-1, normal otherwise.
-- All seats start free (reservation_id = NULL); reserved seats are assigned right after.
WITH RECURSIVE
  seq(n) AS (                                    -- Sequence 1..MAX(num_seats) used to enumerate seats
    SELECT 1
    UNION ALL
    SELECT n + 1 FROM seq WHERE n < (SELECT MAX(num_seats) FROM rows)
  )
INSERT INTO seats (row_id, number, category, reservation_id)
SELECT r.id,
       seq.n,
       CASE WHEN r.position < 2 THEN 'premium' ELSE 'normal' END,
       NULL
FROM rows r
JOIN seq ON seq.n <= r.num_seats               -- Keep only valid seat numbers for each row
ORDER BY r.position, seq.n;

-- Assign seats to reservations: 12 seats reserved in total (98 seats remain free).
UPDATE seats SET reservation_id = 1
  WHERE row_id = (SELECT id FROM rows WHERE label = 'A') AND number IN (1, 2);         -- Reservation 1 -> A1, A2
UPDATE seats SET reservation_id = 2
  WHERE row_id = (SELECT id FROM rows WHERE label = 'D') AND number IN (5, 6, 7);      -- Reservation 2 -> D5, D6, D7
UPDATE seats SET reservation_id = 3
  WHERE row_id = (SELECT id FROM rows WHERE label = 'E') AND number IN (8, 9, 10, 11); -- Reservation 3 -> E8, E9, E10, E11
UPDATE seats SET reservation_id = 4
  WHERE row_id = (SELECT id FROM rows WHERE label = 'G') AND number IN (1, 2, 3);      -- Reservation 4 -> G1, G2, G3
