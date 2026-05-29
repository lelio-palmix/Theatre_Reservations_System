
/*** Importing modules ***/
import express from 'express';
import morgan from 'morgan';                                 // logging middleware
import { check, validationResult } from 'express-validator'; // validation middleware
import cors from 'cors';

/** Authentication-related imports **/
import passport from 'passport';                             // authentication middleware
import LocalStrategy from 'passport-local';                  // username + password strategy
import session from 'express-session';
import { TOTP } from 'otpauth';                              // TOTP verification

/** DAO modules **/
import userDao from './DAOs/dao-users.mjs';
import seatDao from './DAOs/dao-seats.mjs';
import reservationDao from './DAOs/dao-reservations.mjs';

/*** init express and set-up the middlewares ***/
const app = express();
app.use(morgan('dev'));
app.use(express.json());

/** Set up and enable Cross-Origin Resource Sharing (CORS) **/
const corsOptions = {
  origin: 'http://localhost:5173',
  credentials: true,
};
app.use(cors(corsOptions));

/*** Passport ***/

/** Local strategy: look up a user with a matching username and password. **/
passport.use(new LocalStrategy(async function verify(username, password, callback) {
  const user = await userDao.getUser(username, password);
  if (!user)
    return callback(null, false, 'Incorrect username or password');
  return callback(null, user); // full user info (id, username, isAdmin, canDoTotp, secret, lastTotpStep)
}));

// Serialize the user by storing only its ID in the session cookie; the rest is retrieved from the DB at every request.
passport.serializeUser(function (user, callback) {
  callback(null, user.id);
});

/**
 * Deserializes the user starting from the ID saved in the session cookie.
 * Querying the DB on every request (instead of relying on static cookie data)
 * is a crucial security measure to:
 * 1. Verify the user's existence and permissions in REAL-TIME (admin revocation in our case).
 * 2. Retrieve the updated value of 'lastTotpStep', which is essential to prevent replay attacks.
 */
passport.deserializeUser(async (user, done) => {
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

// User must be logged in.
const isLoggedIn = (req, res, next) => {
  if (req.isAuthenticated())
    return next();
  return res.status(401).json({ error: 'Not authenticated' });
};

// User must be 1) Logged in 2) Be an admin and 3) Have completed the TOTP step:
// only such a user may act on reservations owned by others.
const isActingAdmin = (req, res, next) => {
  if (req.isAuthenticated() && req.user.isAdmin && req.session.method === 'totp')
    return next();
  return res.status(401).json({ error: 'Admin (2FA) authentication required' });
};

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
    return false; // invalid code
  const actualStep = totp.counter() + delta;
  if (actualStep <= user.lastTotpStep)
    return false; // reject replay or older step
  user.lastTotpStep = actualStep; // accept and remember the step
  return true;
}

/*** Utility ***/

// Format express-validator errors as strings.
const errorFormatter = ({ location, msg, param }) => {
  return `${location}[${param}]: ${msg}`;
};

// Translate a DAO failure result into a user-facing error message.
function bookingErrorMessage(result) {
  switch (result.reason) {
    case 'already_reserved': return `Seat ${result.seat} is already reserved by someone else`;
    case 'too_early':        return `Too early to re-reserve seat ${result.seat}, please wait a few seconds`;
    case 'not_found':        return `One of the requested seats does not exist`;
    case 'not_enough':       return `Not enough ${result.category} seats available (only ${result.available} left)`;
    default:                 return 'Reservation failed';
  }
}

/*** Theatre layout APIs (public) ***/

// GET /api/rows  -> the rows of the theatre (public, no auth).
app.get('/api/rows', (req, res) => {
  seatDao.listRows()
    .then((rows) => res.json(rows))
    .catch(() => res.status(500).json({ error: 'Database error' }));
});

// GET /api/seats -> all seats with booking status, for the public map (no auth).
app.get('/api/seats', (req, res) => {
  seatDao.listSeatsWithStatus()
    .then((seats) => res.json(seats))
    .catch(() => res.status(500).json({ error: 'Database error' }));
});

/*** Reservation APIs ***/

// GET /api/reservations -> reservations of the current user.
app.get('/api/reservations', isLoggedIn, (req, res) => {
  reservationDao.listUserReservations(req.user.id)
    .then((r) => res.json(r))
    .catch(() => res.status(500).json({ error: 'Database error' }));
});

// GET /api/reservations/all -> all reservations (admin acting with 2FA only).
app.get('/api/reservations/all', isActingAdmin, (req, res) => {
  reservationDao.listAllReservations()
    .then((r) => res.json(r))
    .catch(() => res.status(500).json({ error: 'Database error' }));
});

// POST /api/reservations -> create a reservation for the CURRENT user.
// Body is either { seatIds: [...] } (map selection) or { category, count } (by number).
app.post('/api/reservations', isLoggedIn,
  [
    check('seatIds').optional().isArray({ min: 1 }),
    check('seatIds.*').optional().isInt({ min: 1 }),
    check('category').optional().isIn(['premium', 'normal']),
    check('count').optional().isInt({ min: 1 }),
  ],
  async (req, res) => {
    const errors = validationResult(req).formatWith(errorFormatter);
    if (!errors.isEmpty())
      return res.status(422).json({ errors: errors.array() });

    const { seatIds, category, count } = req.body;
    // Exactly one of the two mechanisms must be provided.
    const bySeats = Array.isArray(seatIds);
    const byNumber = category !== undefined && count !== undefined;
    if (bySeats === byNumber)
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
      return res.status(500).json({ error: 'Database error' });
    }
  }
);

// PUT /api/reservations/:id/seats -> add seats to an existing reservation.
// Owner can edit their own; an acting admin can edit anyone's.
app.put('/api/reservations/:id/seats', isLoggedIn,
  [
    check('id').isInt({ min: 1 }),
    check('seatIds').isArray({ min: 1 }),
    check('seatIds.*').isInt({ min: 1 }),
  ],
  async (req, res) => {
    const errors = validationResult(req).formatWith(errorFormatter);
    if (!errors.isEmpty())
      return res.status(422).json({ errors: errors.array() });

    try {
      const reservation = await reservationDao.getReservationById(Number(req.params.id));
      if (!reservation)
        return res.status(404).json({ error: 'Reservation not found' });
      // Authorization: owner, or admin acting with 2FA.
      const isOwner = reservation.userId === req.user.id;
      const actingAdmin = req.user.isAdmin && req.session.method === 'totp';
      if (!isOwner && !actingAdmin)
        return res.status(403).json({ error: 'Not authorized to modify this reservation' });

      const result = await reservationDao.addSeatsToReservation(reservation.id, req.user.id, req.body.seatIds);
      if (!result.success)
        return res.status(422).json({ error: bookingErrorMessage(result), ...result });
      return res.json(result);
    } catch (err) {
      console.error(err);
      return res.status(500).json({ error: 'Database error' });
    }
  }
);

// DELETE /api/reservations/:id/seats -> remove specific seats from a reservation.
app.delete('/api/reservations/:id/seats', isLoggedIn,
  [
    check('id').isInt({ min: 1 }),
    check('seatIds').isArray({ min: 1 }),
    check('seatIds.*').isInt({ min: 1 }),
  ],
  async (req, res) => {
    const errors = validationResult(req).formatWith(errorFormatter);
    if (!errors.isEmpty())
      return res.status(422).json({ errors: errors.array() });

    try {
      const reservation = await reservationDao.getReservationById(Number(req.params.id));
      if (!reservation)
        return res.status(404).json({ error: 'Reservation not found' });
      const isOwner = reservation.userId === req.user.id;
      const actingAdmin = req.user.isAdmin && req.session.method === 'totp';
      if (!isOwner && !actingAdmin)
        return res.status(403).json({ error: 'Not authorized to modify this reservation' });

      // The release (40s lock) is recorded against the user who is removing the seats.
      const result = await reservationDao.removeSeatsFromReservation(reservation.id, req.user.id, req.body.seatIds);
      return res.json(result);
    } catch (err) {
      console.error(err);
      return res.status(500).json({ error: 'Database error' });
    }
  }
);

// DELETE /api/reservations/:id -> delete a whole reservation at once.
app.delete('/api/reservations/:id', isLoggedIn,
  [ check('id').isInt({ min: 1 }) ],
  async (req, res) => {
    const errors = validationResult(req).formatWith(errorFormatter);
    if (!errors.isEmpty())
      return res.status(422).json({ errors: errors.array() });

    try {
      const reservation = await reservationDao.getReservationById(Number(req.params.id));
      if (!reservation)
        return res.status(404).json({ error: 'Reservation not found' });
      const isOwner = reservation.userId === req.user.id;
      const actingAdmin = req.user.isAdmin && req.session.method === 'totp';
      if (!isOwner && !actingAdmin)
        return res.status(403).json({ error: 'Not authorized to delete this reservation' });

      const result = await reservationDao.deleteReservation(reservation.id, req.user.id);
      return res.json(result);
    } catch (err) {
      console.error(err);
      return res.status(500).json({ error: 'Database error' });
    }
  }
);

/*** Session / Authentication APIs ***/

// POST /api/sessions -> login with username and password.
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

// GET /api/sessions/current -> info about the currently logged-in user.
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

// DELETE /api/sessions/current -> logout.
app.delete('/api/sessions/current', (req, res) => {
  req.logout(() => {
    res.json({});
  });
});

// POST /api/login-totp -> second factor; marks the session as admin-acting.
app.post('/api/login-totp', isLoggedIn,
  [ check('code').isLength({ min: 6, max: 6 }).isNumeric() ],
  async (req, res) => {
    const errors = validationResult(req).formatWith(errorFormatter);
    if (!errors.isEmpty())
      return res.status(422).json({ errors: errors.array() });

    if (!req.user.totp_secret)
      return res.status(400).json({ error: 'Cannot authenticate with TOTP' });

    const success = verifyTotpToken(req.user, req.body.code);
    if (!success)
      return res.status(401).json({ error: 'Invalid or replayed TOTP code' });

    req.session.method = 'totp';
    try {
      await userDao.updateLastTotpStep(req.user.id, req.user.lastTotpStep);
    } catch (err) {
      console.error(err);
      return res.status(503).json({ error: 'Database error' });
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
