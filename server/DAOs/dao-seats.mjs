
/* Data Access Object (DAO) module for accessing the static theatre layout (rows and seats) */

import db from '../db/db.mjs';

// Return all rows ordered by position (premium rows first).
const listRows = () => {
  return new Promise((resolve, reject) => {
    const sql = 'SELECT id, label, position, num_seats FROM rows ORDER BY position';
    db.all(sql, [], (err, rows) => {
      if (err)
        reject(err);
      else
        resolve(rows.map((r) => ({ id: r.id, label: r.label, position: r.position, numSeats: r.num_seats })));
    });
  });
};

// Return every seat with its current booking status, for the public map.
const listSeatsWithStatus = () => {
  return new Promise((resolve, reject) => {
    const sql = `SELECT s.id, r.label AS row_label, s.number, s.category,
                        (s.reservation_id IS NOT NULL) AS occupied
                 FROM seats s JOIN rows r ON r.id = s.row_id
                 ORDER BY r.position, s.number`;
    db.all(sql, [], (err, rows) => {
      if (err)
        reject(err);
      else
        resolve(rows.map((s) => ({
          id: s.id, row: s.row_label, number: s.number,
          category: s.category, occupied: s.occupied === 1
        })));
    });
  });
};

// Return a single seat (with row label) by its id, or { error } if missing.
const getSeatById = (seatId) => {
  return new Promise((resolve, reject) => {
    const sql = `SELECT s.id, r.label AS row_label, s.number, s.category, s.row_id, s.reservation_id
                 FROM seats s JOIN rows r ON r.id = s.row_id
                 WHERE s.id = ?`;
    db.get(sql, [seatId], (err, s) => {
      if (err)
        reject(err);
      else if (s === undefined)
        resolve({ error: 'Seat not found.' });
      else
        resolve({
          id: s.id, row: s.row_label, number: s.number, category: s.category,
          rowId: s.row_id, reservationId: s.reservation_id
        });
    });
  });
};

export default {
  listRows,
  listSeatsWithStatus,
  getSeatById
};
