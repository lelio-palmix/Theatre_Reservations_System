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

const getRows = async () => {
  return getJson(fetch(SERVER_URL + 'rows'));
};

const getSeats = async () => {
  return getJson(fetch(SERVER_URL + 'seats'));
};


/*** Reservations ***/

const getMyReservations = async () => {
  return getJson(fetch(SERVER_URL + 'reservations', { credentials: 'include' }));
};

const getAllReservations = async () => {
  return getJson(fetch(SERVER_URL + 'reservations/all', { credentials: 'include' }));
};

const createReservationBySeats = async (seatIds) => {
  return getJson(fetch(SERVER_URL + 'reservations', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ seatIds }),
  }));
};

const createReservationByNumber = async (category, count) => {
  return getJson(fetch(SERVER_URL + 'reservations', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ category, count }),
  }));
};

const addSeats = async (reservationId, seatIds) => {
  return getJson(fetch(SERVER_URL + `reservations/${reservationId}/seats`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ seatIds }),
  }));
};

const removeSeats = async (reservationId, seatIds) => {
  return getJson(fetch(SERVER_URL + `reservations/${reservationId}/seats`, {
    method: 'DELETE',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ seatIds }),
  }));
};

const deleteReservation = async (reservationId) => {
  return getJson(fetch(SERVER_URL + `reservations/${reservationId}`, {
    method: 'DELETE',
    credentials: 'include',
  }));
};

/*** Authentication / session ***/

const logIn = async (credentials) => {
  return getJson(fetch(SERVER_URL + 'sessions', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(credentials),
  }), { skipAuthHandler: true });
};

const logInTotp = async (code) => {
  return getJson(fetch(SERVER_URL + 'login-totp', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  }), { skipAuthHandler: true });
};

const getUserInfo = async () => {
  return getJson(fetch(SERVER_URL + 'sessions/current', { credentials: 'include' }));
};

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
