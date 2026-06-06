const SERVER_URL = 'http://localhost:3001/api/';

// Optional handler invoked whenever an API call returns 401.
let unauthorizedHandler = null;
function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

/**
 * Utility to parse the HTTP response sent by the server.
 * Pass { skipAuthHandler: true } for the authentication endpoints, where a 401
 * is an expected wrong-credentials answer and not a lost session.
 */
async function getJson(httpResponsePromise, { skipAuthHandler = false } = {}) {
  let response;
  try {
    response = await httpResponsePromise;
  } catch {
    throw { error: 'Cannot communicate with the server' }; // network/server down
  }

  // The server always returns JSON, even an empty {}.
  let body;
  try {
    body = await response.json();
  } catch {
    throw { error: 'Cannot parse server response' };
  }

  if (response.ok) {
    return body;
  }
  // A 401 on a non-auth endpoint means the session is gone: we reset the auth
  // state to reflect the logout.
  if (!skipAuthHandler && response.status === 401 && unauthorizedHandler)
    unauthorizedHandler();
  // Error: the body carries the error message.
  throw body;
}

/**
 * Turn any error object coming from getJson into a single human-readable string.
 */
function getErrorMessage(err) {
  if (!err)
    return 'Unknown error';
  if (typeof err.error === 'string')
    return err.error;

  // Express-validator returns an array of validation errors, each with a msg field.
  if (Array.isArray(err.errors) && err.errors.length) {
    const first = err.errors[0];
    return typeof first === 'string' ? first : (first.msg || 'Validation error');
  }
  return 'Unexpected error';
}


/*** Theatre layout (public) ***/

// All the rows of the theatre (id, label, position, numSeats).
const getRows = async () => {
  return getJson(fetch(SERVER_URL + 'rows'));
};

// All the seats with their booking status (id, row, number, category, occupied).
const getSeats = async () => {
  return getJson(fetch(SERVER_URL + 'seats'));
};


/*** Reservations ***/

// Reservations of the currently logged-in user.
const getMyReservations = async () => {
  return getJson(fetch(SERVER_URL + 'reservations', { credentials: 'include' }));
};

// All reservations in the system (acting admin only).
const getAllReservations = async () => {
  return getJson(fetch(SERVER_URL + 'reservations/all', { credentials: 'include' }));
};

// Create a reservation from an explicit set of seat ids (map selection).
const createReservationBySeats = async (seatIds) => {
  return getJson(fetch(SERVER_URL + 'reservations', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ seatIds }),
  }));
};

// Create a reservation asking for a number of seats of one category.
const createReservationByNumber = async (category, count) => {
  return getJson(fetch(SERVER_URL + 'reservations', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ category, count }),
  }));
};

// Add seats to an existing reservation.
const addSeats = async (reservationId, seatIds) => {
  return getJson(fetch(SERVER_URL + `reservations/${reservationId}/seats`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ seatIds }),
  }));
};

// Remove specific seats from a reservation.
const removeSeats = async (reservationId, seatIds) => {
  return getJson(fetch(SERVER_URL + `reservations/${reservationId}/seats`, {
    method: 'DELETE',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ seatIds }),
  }));
};

// Delete a whole reservation at once.
const deleteReservation = async (reservationId) => {
  return getJson(fetch(SERVER_URL + `reservations/${reservationId}`, {
    method: 'DELETE',
    credentials: 'include',
  }));
};

/*** Authentication / session ***/

// Log in with username and password. Returns { id, username, isAdmin, canDoTotp }.
const logIn = async (credentials) => {
  return getJson(fetch(SERVER_URL + 'sessions', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(credentials),
  }), { skipAuthHandler: true });
};

// Second factor: send the 6-digit TOTP code. Marks the session as admin-acting.
const logInTotp = async (code) => {
  return getJson(fetch(SERVER_URL + 'login-totp', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  }), { skipAuthHandler: true });
};

// Info about the current session. Returns { id, username, isAdmin, canDoTotp, isTotp }.
const getUserInfo = async () => {
  return getJson(fetch(SERVER_URL + 'sessions/current', { credentials: 'include' }));
};

// Log out.
const logOut = async () => {
  return getJson(fetch(SERVER_URL + 'sessions/current', {
    method: 'DELETE',
    credentials: 'include',
  }));
};

const API = {
  getErrorMessage,
  setUnauthorizedHandler,
  getRows, getSeats,
  getMyReservations, getAllReservations,
  createReservationBySeats, createReservationByNumber,
  addSeats, removeSeats, deleteReservation,
  logIn, logInTotp, getUserInfo, logOut,
};

export default API;
