
/* Data Access Object (DAO) module for accessing users data */

import db from '../db/db.mjs';
import crypto from 'crypto';

// This function returns user's information given its id.
const getUserById = (id) => {
  return new Promise((resolve, reject) => {
    const sql = 'SELECT * FROM users WHERE id=?';
    db.get(sql, [id], (err, row) => {
      if (err)
        reject(err);
      else if (row === undefined)
        resolve({ error: 'User not found.' });
      else {
        // Keep in the session only what the app needs (no hash/salt/secret).
        const user = { id: row.id, username: row.username, isAdmin: row.is_admin === 1, canDoTotp: !!row.totp_secret, totp_secret: row.totp_secret, lastTotpStep: row.last_totp_step };
        resolve(user);
      }
    });
  });
};

// This function is used at log-in time to verify username and password.
const getUser = (username, password) => {
  return new Promise((resolve, reject) => {
    const sql = 'SELECT * FROM users WHERE username=?';
    db.get(sql, [username], (err, row) => {
      if (err) {
        reject(err);
      } else if (row === undefined) {
        resolve(false);
      }
      else {
        // We also carry the 2FA-related fields, used later by the TOTP step.
        const user = {
          id: row.id,
          username: row.username,
          isAdmin: row.is_admin === 1,
          canDoTotp: !!row.totp_secret,
          totp_secret: row.totp_secret,
          lastTotpStep: row.last_totp_step
        };

        // Check the hashes with an async call, this operation may be CPU-intensive (and we don't want to block the server)
        crypto.scrypt(password, row.salt, 32, function (err, hashedPassword) {
          if (err) reject(err);

          // Use timingSafeEqual to avoid timing attacks.
          if (!crypto.timingSafeEqual(Buffer.from(row.hash, 'hex'), hashedPassword))
            resolve(false);
          else
            resolve(user);
        });
      }
    });
  });
};

// Persist the last accepted TOTP step (replay protection).
const updateLastTotpStep = (id, step) => {
  return new Promise((resolve, reject) => {
    const sql = 'UPDATE users SET last_totp_step=? WHERE id=?';
    db.run(sql, [step, id], function (err) { // No arrow function here, we need "this" provided by sqlite to check how many rows were updated.
      if (err) {
        reject(err);
      }
      // If no rows were updated, the user was not found (should not happen, but better be safe).
      if (this.changes !== 1) {
        resolve({ error: 'User not found.' });
      } else {
        resolve(this.changes);
      }
    });
  });
};

export default {
  getUserById,
  getUser,
  updateLastTotpStep
};
