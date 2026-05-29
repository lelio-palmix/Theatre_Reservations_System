import express from 'express';
import morgan from 'morgan'; // logging middleware 
import cors from 'cors';

import { check, validationResult } from 'express-validator'; // validation middleware 

/** Authentication-related imports **/
import passport from 'passport'; // authentication middleware 
import LocalStrategy from 'passport-local'; // username + password strategy 
import session from 'express-session';
import { TOTP } from 'otpauth'; // TOTP verification 

/** DAO modules **/
import userDao from './DAOs/dao-users.mjs';

/*** init express and set-up the middlewares ***/
const app = express();
app.use(morgan('dev'));
app.use(express.json());
app.use(cors());

/*** Passport ***/

/**
 * Local strategy:
 * look up a user with a matching username and password.
 */
passport.use(
  new LocalStrategy(async function verify(username, password, callback) {
    const user = await userDao.getUser(username, password);

    if (!user)
      return callback(null, false, 'Incorrect username or password');

    return callback(null, user);
    // full user info:
    // id, username, isAdmin, canDoTotp, secret, lastTotpStep
  })
);

// Serialize the whole user object into the session.
passport.serializeUser(function (user, callback) {
  callback(null, user.id);
  // Saves only the user id in the session
  // (we get it back from the DB in deserializeUser).
});

// Rebuild the current user from the session data.
passport.deserializeUser(async (user, done) => {
  try {
    const userData = await userDao.getUserById(user);
    done(null, userData);
  } catch (err) {
    done(err, null);
  }
});

/*** Creating the session ***/

app.use(
  session({
    secret: "f8c2a1e7b94d6035a2c1e9f4d7b08e35",
    resave: false,
    saveUninitialized: false,
  })
);

app.use(passport.authenticate('session'));

/*** Authentication verification middlewares **/

// User must be logged in.
const isLoggedIn = (req, res, next) => {
  if (req.isAuthenticated()) return next();

  return res.status(401).json({
    error: 'Not authenticated',
  });
};

// User must be logged in AND have completed the TOTP step
// AND be an admin:
// only such a user may act on reservations owned by others.
const isActingAdmin = (req, res, next) => {
  if (
    req.isAuthenticated() &&
    req.user.isAdmin &&
    req.session.method === 'totp'
  ) {
    return next();
  }

  return res.status(401).json({
    error: 'Admin (2FA) authentication required',
  });
};

/**
 * Verify a TOTP token for a user,
 * with replay protection via lastTotpStep.
 */
function verifyTotpToken(user, token) {
  const totp = new TOTP({
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: user.secret,
  });

  const delta = totp.validate({
    token,
    window: 1,
  });

  if (delta === null) return false;
  // invalid code

  const actualStep = totp.counter() + delta;

  if (actualStep <= user.lastTotpStep)
    return false;
  // reject replay or older step

  user.lastTotpStep = actualStep;
  // accept and remember the step

  return true;
}

/*** Utility ***/

// Format express-validator errors as strings.
const errorFormatter = ({ location, msg, param }) => {
  return `${location}[${param}]: ${msg}`;
};


/** Set up and enable Cross-Origin Resource Sharing (CORS) **/
const corsOptions = {
  origin: 'http://localhost:5173',
  credentials: true,
};
app.use(cors(corsOptions));

/*** Activate the server ***/
const PORT = 3001;
app.listen(PORT, (err) => {
  if (err)
    console.error(err);
  else
    console.log(`Server listening at http://localhost:${PORT}`);
});