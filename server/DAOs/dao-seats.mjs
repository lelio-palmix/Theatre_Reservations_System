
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

export default {
  listRows,
  listSeatsWithStatus
};
