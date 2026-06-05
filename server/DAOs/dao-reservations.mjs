
/* Data Access Object (DAO) module for accessing reservations data,
   including seat assignment and the business rules (same-row preference,
   40-second re-booking lock).
*/

import db from '../db/db.mjs';
import dayjs from 'dayjs';

const RELEASE_LOCK_SECONDS = 40; // a user cannot re-book a seat they released within this window

// The seats belonging to a reservation.
const getReservationSeats = (reservationId) => {
  return new Promise((resolve, reject) => {
    const sql = `SELECT s.id, r.label AS row_label, s.number, s.category
                 FROM seats s JOIN rows r ON r.id = s.row_id
                 WHERE s.reservation_id = ?
                 ORDER BY r.position, s.number`;
    db.all(sql, [reservationId], (err, rows) => {
      if (err)
        reject(err);
      else
        resolve(rows.map((s) => ({ id: s.id, row: s.row_label, number: s.number, category: s.category })));
    });
  });
};

// All reservations of a given user, each with its list of seats.
const listUserReservations = (userId) => {
  return new Promise((resolve, reject) => {
    const sql = 'SELECT id, created_at FROM reservations WHERE user_id = ? ORDER BY created_at';
    db.all(sql, [userId], async (err, reservations) => {
      if (err) {
        reject(err);
        return;
      }
      try {
        const result = [];
        // We need to fetch each reservation's seats in a separate query.
        for (const r of reservations)
          result.push({ id: r.id, createdAt: r.created_at, seats: await getReservationSeats(r.id) });
        resolve(result);
      } catch (e) {
        reject(e);
      }
    });
  });
};

// All reservations in the system (admin view only), with owner info and seats.
const listAllReservations = () => {
  return new Promise((resolve, reject) => {
    const sql = `SELECT res.id, res.created_at, res.user_id, u.username
                 FROM reservations res JOIN users u ON u.id = res.user_id
                 ORDER BY res.created_at`;
    db.all(sql, [], async (err, reservations) => {
      if (err) {
        reject(err);
        return;
      }
      try {
        const result = [];
        for (const r of reservations)
          result.push({
            id: r.id, createdAt: r.created_at, userId: r.user_id,
            username: r.username, seats: await getReservationSeats(r.id)
          });
        resolve(result);
      } catch (e) {
        reject(e);
      }
    });
  });
};

// A reservation row (to check existence and ownership), or undefined.
const getReservationById = (reservationId) => {
  return new Promise((resolve, reject) => {
    const sql = 'SELECT id, user_id FROM reservations WHERE id = ?';
    db.get(sql, [reservationId], (err, row) => {
      if (err)
        reject(err);
      else
        resolve(row ? { id: row.id, userId: row.user_id } : undefined);
    });
  });
};


// Seat ids the user released less than RELEASE_LOCK_SECONDS ago: still locked for them.
const getLockedSeatIds = (userId) => {
  return new Promise((resolve, reject) => {
    // Calculate the cutoff timestamp: releases before this time are not relevant anymore.
    const cutoffTime = dayjs().subtract(RELEASE_LOCK_SECONDS, 'second').format('YYYY-MM-DD HH:mm:ss');

    // Select the seat ids released by this user after the cutoff time.
    const sql = `SELECT seat_id FROM seat_releases
                 WHERE user_id = ?
                   AND released_at > ?`;

    db.all(sql, [userId, cutoffTime], (err, rows) => {
      if (err)
        reject(err);
      else
        resolve(new Set(rows.map((r) => r.seat_id)));
    });
  });
};

// Read a single seat (with row label and current reservation), or undefined.
const getSeatForCheck = (seatId) => {
  return new Promise((resolve, reject) => {
    const sql = `SELECT s.id, r.label AS row_label, s.number, s.reservation_id
                 FROM seats s JOIN rows r ON r.id = s.row_id WHERE s.id = ?`;
    db.get(sql, [seatId], (err, row) => (err ? reject(err) : resolve(row)));
  });
};

// Validate that the requested seats are free and not locked for this user.
// Collects ALL the offending seats so the user gets the full list (e.g. every
// seat already taken), not just the first one. Returns { ok: true } or
// { ok: false, reason, seats } reporting the most relevant problem found.
const validateSeatsAvailable = async (seatIds, userId) => {
  const locked = await getLockedSeatIds(userId);
  const notFound = [];
  const alreadyReserved = [];
  const tooEarly = [];
  for (const seatId of seatIds) {
    const seat = await getSeatForCheck(seatId);
    if (!seat)
      notFound.push(seatId);
    else if (seat.reservation_id !== null)
      alreadyReserved.push(`${seat.row_label}${seat.number}`);
    else if (locked.has(seatId))
      tooEarly.push(`${seat.row_label}${seat.number}`);
  }
  // Report one reason at a time, but with every seat affected by it.
  if (notFound.length) return { ok: false, reason: 'not_found', seats: notFound };
  if (alreadyReserved.length) return { ok: false, reason: 'already_reserved', seats: alreadyReserved };
  if (tooEarly.length) return { ok: false, reason: 'too_early', seats: tooEarly };
  return { ok: true };
};

// Insert a new reservation for a user, resolving to the new reservation id.
const insertReservation = (userId) => {
  return new Promise((resolve, reject) => {
    const now = dayjs().format('YYYY-MM-DD HH:mm:ss')
    const sql = "INSERT INTO reservations (user_id, created_at) VALUES (?, ?)";
    db.run(sql, [userId, now], function (err) {
      if (err)
        reject(err);
      else
        resolve(this.lastID);
    });
  });
};

// Assign a set of seats to a reservation.
const assignSeats = (seatIds, reservationId) => {
  return new Promise((resolve, reject) => {
    const placeholders = seatIds.map(() => '?').join(',');
    const sql = `UPDATE seats SET reservation_id = ? WHERE id IN (${placeholders})`;
    db.run(sql, [reservationId, ...seatIds], function (err) {
      if (err)
        reject(err);
      else
        resolve(this.changes);
    });
  });
};

// Record a release (starts the 40s lock for this user on this seat).
// INSERT OR REPLACE overwrites any previous release for the same (user, seat),
// thanks to the PRIMARY KEY (user_id, seat_id) on the seat_releases table.
const recordRelease = (userId, seatId) => {
  return new Promise((resolve, reject) => {
    const now = dayjs().format('YYYY-MM-DD HH:mm:ss');
    const sql = `INSERT OR REPLACE INTO seat_releases (user_id, seat_id, released_at)
                 VALUES (?, ?, ?)`;
    db.run(sql, [userId, seatId, now], function (err) {
      if (err)
        reject(err);
      else
        resolve(this.changes);
    });
  });
};

// This function is used at reservation time to create a new reservation with a given set of seats.
const createReservationBySeats = async (userId, seatIds) => {
  const check = await validateSeatsAvailable(seatIds, userId);
  if (!check.ok) return { success: false, ...check };
  const reservationId = await insertReservation(userId);
  await assignSeats(seatIds, reservationId);
  return { success: true, reservationId };
};

// This function is used again to create a new reservation also with the seats in a category, trying to fit them in the same row if possible.
const pickSeatsByNumber = (userId, category, count) => {
  return new Promise((resolve, reject) => {
    getLockedSeatIds(userId).then((lockedSet) => {
      const locked = [...lockedSet];
      const notLocked = locked.length ? `AND s.id NOT IN (${locked.map(() => '?').join(',')})` : '';
      const sql = `SELECT s.id, s.row_id, r.position
                   FROM seats s JOIN rows r ON r.id = s.row_id
                   WHERE s.category = ? AND s.reservation_id IS NULL ${notLocked}
                   ORDER BY r.position, s.number`;
      db.all(sql, [category, ...locked], (err, rows) => {
        if (err) {
          reject(err);
          return;
        }
        if (rows.length < count) {
          resolve({ ok: false, available: rows.length });
          return;
        }
        // Try to fit all requested seats in a single row.
        const byRow = new Map();
        for (const s of rows) {
          if (!byRow.has(s.row_id)) byRow.set(s.row_id, []);
          byRow.get(s.row_id).push(s.id);
        }
        for (const seats of byRow.values())
          if (seats.length >= count) {
            resolve({ ok: true, seatIds: seats.slice(0, count) });
            return;
          }
        // Otherwise any seats are acceptable.
        resolve({ ok: true, seatIds: rows.slice(0, count).map((s) => s.id) });
      });
    }).catch(reject);
  });
};

// This function is used at reservation time to create a new reservation with a given number of seats in a category.
const createReservationByNumber = async (userId, category, count) => {
  const pick = await pickSeatsByNumber(userId, category, count);
  if (!pick.ok) return { success: false, reason: 'not_enough', category, available: pick.available };
  const reservationId = await insertReservation(userId);
  await assignSeats(pick.seatIds, reservationId);
  return { success: true, reservationId, seatIds: pick.seatIds };
};

// Add seats to an existing reservation, checking that they are available and not locked for this user.
const addSeatsToReservation = async (reservationId, userId, seatIds) => {
  const check = await validateSeatsAvailable(seatIds, userId);
  if (!check.ok) return { success: false, ...check };
  await assignSeats(seatIds, reservationId);
  return { success: true };
};


// Free a single seat only if it belongs to the given reservation.
// Resolves to true if the seat was part of the reservation and has been freed.
const freeSeatOfReservation = (seatId, reservationId) => {
  return new Promise((resolve, reject) => {
    const sql = 'UPDATE seats SET reservation_id = NULL WHERE id = ? AND reservation_id = ?';
    db.run(sql, [seatId, reservationId], function (err) {
      if (err)
        reject(err);
      else
        resolve(this.changes > 0);
    });
  });
};

// Count how many seats are still assigned to a reservation.
const countReservationSeats = (reservationId) => {
  return new Promise((resolve, reject) => {
    const sql = 'SELECT COUNT(*) AS c FROM seats WHERE reservation_id = ?';
    db.get(sql, [reservationId], (err, row) => (err ? reject(err) : resolve(row.c)));
  });
};

// Delete a reservation row by id.
const deleteReservationRow = (reservationId) => {
  return new Promise((resolve, reject) => {
    db.run('DELETE FROM reservations WHERE id = ?', [reservationId], function (err) {
      if (err)
        reject(err);
      else
        resolve(this.changes);
    });
  });
};

// Remove a set of seats from a reservation, recording releases and deleting the reservation if it becomes empty.
// The 40s re-booking lock does not apply to an admin acting with 2FA; for them no release is recorded.
const removeSeatsFromReservation = async (reservationId, releasingUserId, seatIds, releasingUserIsActingAdmin = false) => {
  for (const seatId of seatIds) {
    const wasFreed = await freeSeatOfReservation(seatId, reservationId);
    if (wasFreed && !releasingUserIsActingAdmin)
      await recordRelease(releasingUserId, seatId); // only release seats actually in this reservation
  }
  // If no seats remain, delete the empty reservation.
  const remaining = await countReservationSeats(reservationId);
  if (remaining === 0)
    await deleteReservationRow(reservationId);
  return { success: true, deletedReservation: remaining === 0 };
};

// Delete a reservation with all its seats, recording releases for all of them.
// As above, an admin acting with 2FA is exempt from the 40s re-booking lock, so no release is recorded.
const deleteReservation = async (reservationId, releasingUserId, releasingUserIsActingAdmin = false) => {
  if (!releasingUserIsActingAdmin) {
    const seats = await getReservationSeats(reservationId);
    for (const s of seats)
      await recordRelease(releasingUserId, s.id);
  }
  await deleteReservationRow(reservationId);
  return { success: true };
};

export default {
  getReservationSeats,
  listUserReservations,
  listAllReservations,
  getReservationById,
  createReservationBySeats,
  createReservationByNumber,
  addSeatsToReservation,
  removeSeatsFromReservation,
  deleteReservation
};