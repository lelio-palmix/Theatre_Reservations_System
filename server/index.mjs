import express from 'express';
import morgan from 'morgan';                                 // Logging middleware
import { check, validationResult } from 'express-validator'; // Validation middleware
import cors from 'cors';

import passport from 'passport';                             // Authentication middleware
import LocalStrategy from 'passport-local';                  // Username + password strategy
import session from 'express-session';
import { TOTP } from 'otpauth';                              // TOTP verification

import userDao from './DAOs/dao-users.mjs';
import seatDao from './DAOs/dao-seats.mjs';
import reservationDao from './DAOs/dao-reservations.mjs';

/** Init express and set-up the middlewares **/
const app = express();
app.use(morgan('dev'));
app.use(express.json());

/** Set up and enable Cross-Origin Resource Sharing (CORS) **/
const corsOptions = {
  origin: 'http://localhost:5173',
  credentials: true,
};
app.use(cors(corsOptions));


/* Passport configuration */

// Local strategy: look up a user with a matching username and password.
passport.use(new LocalStrategy(async function verify(username, password, callback) {
  const user = await userDao.getUser(username, password);
  if (!user)
    return callback(null, false, 'Incorrect username or password');
  return callback(null, user); // Full user info (id, username, isAdmin, canDoTotp, secret, lastTotpStep)
}));

// Serialize the user by storing only its ID in the session cookie; the rest is retrieved from the DB at every request.
passport.serializeUser(function (user, callback) { // "user" is the full user object.
  callback(null, user.id);
});


/** Deserializes the user starting from the ID saved in the session cookie.
 */
passport.deserializeUser(async (user, done) => { // Here "user" is actually the user ID, as set by serializeUser.
  try {
    const userData = await userDao.getUserById(user);
    done(null, userData);
  } catch (err) {
    done(err, null);
  }
});

/** Creating the session */
app.use(session({
  secret: "f8c2a1e7b94d6035a2c1e9f4d7b08e35",
  resave: false,
  saveUninitialized: false,
}));
app.use(passport.authenticate('session'));

/** Authentication verification middlewares **/

const isLoggedIn = (req, res, next) => {
  if (req.isAuthenticated())
    return next();
  return res.status(401).json({ error: 'You are not authenticated' });
};

/** User must be 1) An admin (already authenticated) and 2) Have completed the TOTP step. **/
const isActingAdmin = (req, res, next) => {
  if (req.user.isAdmin && req.session.method === 'totp')
    return next();
  return res.status(403).json({ error: 'You are not authorized to view this page' });
};

/** True when the request comes from an admin who has completed the TOTP second factor. **/
const isActingAdminReq = (req) => req.user.isAdmin && req.session.method === 'totp';

/** Authorization for modifying/deleting an existing reservation.
 *  - A regular user (or an admin who has NOT done the TOTP step) may act only on their own reservations.
 *  - An acting admin (admin + TOTP) may modify/delete ANY reservation, their own included;
 *    creating a brand-new reservation is still forbidden..
 */
function canModifyReservation(req, reservation) {
  if (isActingAdminReq(req))
    return true; 
  return reservation.userId === req.user.id; 
}

/** Verify a TOTP token for a user, with replay protection via lastTotpStep. **/
function verifyTotpToken(user, token) {
  const totp = new TOTP({
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: user.totp_secret
  });
  const delta = totp.validate({ token, window: 1 });
  if (delta === null)
    return false; // Invalid code
  const actualStep = totp.counter() + delta;
  if (actualStep <= user.lastTotpStep)
    return false; // Reject replay or older step
  user.lastTotpStep = actualStep; // Accept and remember the step
  return true;
}

/*** Utility ***/

// Format express-validator errors as strings.
const errorFormatter = ({ location, msg, param }) => {
  return `${location}[${param}]: ${msg}`;
};

// Join seat labels in a human-friendly way: "A1", "A1 and A2", "A1, A2 and A3".
function joinSeats(seats) {
  if (seats.length <= 1) return seats[0] ?? '';
  return `${seats.slice(0, -1).join(', ')} and ${seats[seats.length - 1]}`;
}

// Translate a DAO failure result into a user-facing error message.
function bookingErrorMessage(result) {
  const seats = result.seats || [];
  const many = seats.length > 1;
  switch (result.reason) {
    case 'already_reserved':
      return `Seat${many ? 's' : ''} ${joinSeats(seats)} ${many ? 'are' : 'is'} already reserved by someone else`;
    case 'too_early':
      return `Too early to re-reserve seat${many ? 's' : ''} ${joinSeats(seats)}, please wait a few seconds`;
    case 'not_found':
      return `One of the requested seats does not exist`;
    case 'not_enough':
      return `Not enough ${result.category} seats available (only ${result.available} left)`;
    default:
      return 'Reservation failed';
  }
}

/*** Theatre layout APIs (public) ***/

// GET /api/rows: Get the rows of the theatre (public, no auth).
app.get('/api/rows', async (req, res) => {
  try {
    const rows = await seatDao.listRows();
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'Internal server error' }); // "Database error" is a possible leak of info, so we use a generic message.
  }
});

// GET /api/seats: Get all seats with booking status, for the public map (no auth).
app.get('/api/seats', async (req, res) => {
  try {
    const seats = await seatDao.listSeatsWithStatus();
    res.json(seats);
  } catch {
    res.status(500).json({ error: 'Internal server error' });
  }
});

/*** Reservation APIs ***/

// GET /api/reservations: Get reservations of the current user.
app.get('/api/reservations', isLoggedIn, async (req, res) => {
  try {
    const r = await reservationDao.listUserReservations(req.user.id);
    res.json(r);
  } catch {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/reservations/all: Get reservations from all users (only for acting admins).
app.get('/api/reservations/all', isLoggedIn, isActingAdmin, async (req, res) => {
  try {
    const r = await reservationDao.listAllReservations();
    res.json(r);
  } catch {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/reservations: Create a reservation for the current user.
// Body is either an array of seat IDs (map selection) or a (category, count) pair.
app.post('/api/reservations', isLoggedIn,
  [
    check('seatIds').optional().isArray({ min: 1 }),
    check('seatIds.*').optional().isInt({ min: 1 }).toInt(),
    check('category').optional().isIn(['premium', 'normal']),
    check('count').optional().isInt({ min: 1 }).toInt(),
  ],
  async (req, res) => {
    const errors = validationResult(req).formatWith(errorFormatter);
    if (!errors.isEmpty())
      return res.status(422).json({ error: 'Invalid input' });

    // An acting admin (admin who completed 2FA) cannot book seats.
    if (isActingAdminReq(req))
      return res.status(403).json({ error: 'An admin acting with 2FA cannot book seats' });

    const { seatIds, category, count } = req.body;

    const bySeats = Array.isArray(seatIds);
    const byPair = category !== undefined && count !== undefined;
    if (bySeats === byPair) // Error: Both methods are provided, or both are missing.
      return res.status(422).json({ error: 'Provide either seatIds, or category and count' });

    try {
      // The owner is always the logged-in user, never taken from the client.
      const result = bySeats
        ? await reservationDao.createReservationBySeats(req.user.id, seatIds)
        : await reservationDao.createReservationByNumber(req.user.id, category, count);

      if (!result.success)
        return res.status(422).json({ error: bookingErrorMessage(result), ...result });
      return res.json(result);
    } catch (err) {
      console.error(err);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// POST /api/reservations/:id/seats: Add specific seats to an existing reservation.
app.post('/api/reservations/:id/seats', isLoggedIn,
  [
    check('id').isInt({ min: 1 }).toInt(), // ID sanitization is required.
    check('seatIds').isArray({ min: 1 }),
    check('seatIds.*').isInt({ min: 1 }).toInt(),
  ],
  async (req, res) => {
    const errors = validationResult(req).formatWith(errorFormatter);
    if (!errors.isEmpty())
      return res.status(422).json({ error: 'Invalid input' });

    try {
      const reservation = await reservationDao.getReservationById(req.params.id);
      if (!reservation)
        return res.status(404).json({ error: 'Reservation not found' });

      // A regular user may modify only their own reservation; an acting admin may
      // modify only OTHER users' reservations (never their own).
      if (!canModifyReservation(req, reservation))
        return res.status(403).json({ error: 'Not authorized to modify this reservation' });

      const result = await reservationDao.addSeatsToReservation(reservation.id, req.user.id, req.body.seatIds);
      if (!result.success)
        return res.status(422).json({ error: bookingErrorMessage(result), ...result });
      return res.json(result);
    } catch (err) {
      console.error(err);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// DELETE /api/reservations/:id/seats: Remove specific seats from a reservation.
app.delete('/api/reservations/:id/seats', isLoggedIn,
  [
    check('id').isInt({ min: 1 }).toInt(),
    check('seatIds').isArray({ min: 1 }),
    check('seatIds.*').isInt({ min: 1 }).toInt(),
  ],
  async (req, res) => {
    const errors = validationResult(req).formatWith(errorFormatter);
    if (!errors.isEmpty())
      return res.status(422).json({ error: 'Invalid input' });

    try {
      const reservation = await reservationDao.getReservationById(req.params.id);
      if (!reservation)
        return res.status(404).json({ error: 'Reservation not found' });

      if (!canModifyReservation(req, reservation))
        return res.status(403).json({ error: 'Not authorized to modify this reservation' });

      // The release (40s lock) is recorded against the user who is removing the seats,
      // but an admin acting with 2FA is exempt from it.
      const result = await reservationDao.removeSeatsFromReservation(reservation.id, req.user.id, req.body.seatIds, isActingAdminReq(req));
      return res.json(result);
    } catch (err) {
      console.error(err);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// DELETE /api/reservations/:id: Delete a whole reservation at once.
app.delete('/api/reservations/:id', isLoggedIn,
  [check('id').isInt({ min: 1 }).toInt()],
  async (req, res) => {
    const errors = validationResult(req).formatWith(errorFormatter);
    if (!errors.isEmpty())
      return res.status(422).json({ error: 'Invalid input' });

    try {
      const reservation = await reservationDao.getReservationById(req.params.id);
      if (!reservation)
        return res.status(404).json({ error: 'Reservation not found' });

      if (!canModifyReservation(req, reservation))
        return res.status(403).json({ error: 'Not authorized to delete this reservation' });

      const result = await reservationDao.deleteReservation(reservation.id, req.user.id, isActingAdminReq(req));
      return res.json(result);
    } catch (err) {
      console.error(err);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
);

/*** Session / Authentication APIs ***/

// POST /api/sessions: Login with username and password.
app.post('/api/sessions', function (req, res, next) {
  passport.authenticate('local', (err, user, info) => {
    if (err)
      return next(err);
    if (!user)
      return res.status(401).json({ error: info });
    req.login(user, (err) => {
      if (err)
        return next(err);
      // Send back the user info; never expose secret/lastTotpStep to the client.
      return res.json({
        id: req.user.id,
        username: req.user.username,
        isAdmin: req.user.isAdmin,
        canDoTotp: req.user.canDoTotp
      });
    });
  })(req, res, next);
});

// GET /api/sessions/current: Get info about the currently logged-in user.
app.get('/api/sessions/current', (req, res) => {
  if (req.isAuthenticated())
    return res.json({
      id: req.user.id,
      username: req.user.username,
      isAdmin: req.user.isAdmin,
      canDoTotp: req.user.canDoTotp,
      // Whether this session has completed the admin 2FA step.
      isTotp: req.session.method === 'totp'
    });
  return res.status(401).json({ error: 'Not authenticated' });
});

// DELETE /api/sessions/current: Logout.
app.delete('/api/sessions/current', (req, res) => {
  req.logout(() => {
    res.json({});
  });
});

// POST /api/login-totp: Second factor; marks the session as admin-acting.
app.post('/api/login-totp', isLoggedIn,
  [check('code').isLength({ min: 6, max: 6 }).isNumeric()],
  async (req, res) => {
    const errors = validationResult(req).formatWith(errorFormatter);
    if (!errors.isEmpty())
      return res.status(422).json({ error: 'Invalid input' });

    if (!req.user.totp_secret)
      return res.status(400).json({ error: 'Cannot authenticate with TOTP' });

    const success = verifyTotpToken(req.user, req.body.code);
    if (!success)
      return res.status(401).json({ error: 'Invalid TOTP code' });

    req.session.method = 'totp';
    try {
      await userDao.updateLastTotpStep(req.user.id, req.user.lastTotpStep);
    } catch (err) {
      console.error(err);
      return res.status(500).json({ error: 'Internal server error' });
    }
    return res.json({ otp: 'authorized' });
  }
);

/*** Activate the server ***/
const PORT = 3001;
app.listen(PORT, (err) => {
  if (err)
    console.error(err);
  else
    console.log(`Server listening at http://localhost:${PORT}`);
});
