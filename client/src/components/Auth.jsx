import { useState } from 'react';
import { Form, Button, Alert, Row, Col } from 'react-bootstrap';
import { useNavigate } from 'react-router';
import { useAuth } from '../contexts/AuthContext';
import API from '../API';

/* Username + password login form. */
function LoginForm() {
  // sessionExpired comes from the auth context, set whenever a 401 dropped the
  // session.
  const { login, sessionExpired, dismissSessionExpired } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState('admin1');
  const [password, setPassword] = useState('pwd');
  const [errorMessage, setErrorMessage] = useState('');
  const [waiting, setWaiting] = useState(false);

  const handleSubmit = (event) => {
    event.preventDefault();
    setErrorMessage('');

    if (!username.trim() || !password) {
      setErrorMessage('Please enter both username and password');
      return;
    }

    setWaiting(true);
    // No navigation here: the LoginPage re-renders on the new auth state and
    // decides where to go (admin choice or the theatre map).
    login({ username: username.trim(), password })
      .catch((err) => setErrorMessage(API.getErrorMessage(err)))
      .finally(() => setWaiting(false));
  };

  return (
    <Row className="justify-content-center">
      <Col md={6} lg={5}>
        <h2 className="my-3">Login</h2>
        <Form onSubmit={handleSubmit}>
          {sessionExpired &&
            <Alert variant="warning" dismissible onClose={dismissSessionExpired}>
              Your session has expired. Please log in again.
            </Alert>}
          {errorMessage &&
            <Alert variant="danger" dismissible onClose={() => setErrorMessage('')}>
              {errorMessage}
            </Alert>}

          <Form.Group className="mb-3" controlId="login-username">
            <Form.Label>Username</Form.Label>
            <Form.Control
              type="text"
              value={username}
              autoFocus
              onChange={(ev) => setUsername(ev.target.value)}
            />
          </Form.Group>

          <Form.Group className="mb-3" controlId="login-password">
            <Form.Label>Password</Form.Label>
            <Form.Control
              type="password"
              value={password}
              onChange={(ev) => setPassword(ev.target.value)}
            />
          </Form.Group>

          <Button type="submit" disabled={waiting}>
            {waiting ? 'Signing in…' : 'Login'}
          </Button>
          <Button variant="secondary" className="ms-2" onClick={() => navigate('/')}>
            Back to map
          </Button>
        </Form>
      </Col>
    </Row>
  );
}

/* Shown right after login, only to admins. The admin chooses whether to also
   act as admin (which requires 2FA) or continue as a normal user.            */
function AdminChoice(props) {
  const navigate = useNavigate();

  return (
    <Row className="justify-content-center">
      <Col md={7} lg={6}>
        <h2 className="my-3">You are an administrator</h2>
        <p>
          Do you want to act as an administrator? This lets you manage
          reservations of all other users and requires a second authentication factor: otherwise you can continue as a normal user.
        </p>
        <Button onClick={props.onProceed}>
          Yes, continue with 2FA
        </Button>
        <Button variant="secondary" className="ms-2" onClick={() => navigate('/')}>
          No, continue as a normal user
        </Button>
      </Col>
    </Row>
  );
}

/* 2FA form. On success the user becomes "acting admin" and is sent to
   the map. The error message is generic on purpose.                          */
function TotpForm() {
  const { verifyTotp } = useAuth();
  const navigate = useNavigate();

  const [code, setCode] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [waiting, setWaiting] = useState(false);

  const handleSubmit = (event) => {
    event.preventDefault();
    setErrorMessage('');

    if (code.length !== 6) {
      setErrorMessage('The code must be exactly 6 digits');
      return;
    }

    setWaiting(true);
    verifyTotp(code)
      .then(() => navigate('/'))
      .catch(() => setErrorMessage('Wrong code, please try again'))
      .finally(() => setWaiting(false));
  };

  return (
    <Row className="justify-content-center">
      <Col md={6} lg={5}>
        <h2 className="my-3">Two-Factor Authentication</h2>
        <p>Please enter the 6-digit code from your authenticator app:</p>
        <Form onSubmit={handleSubmit}>
          {errorMessage &&
            <Alert variant="danger" dismissible onClose={() => setErrorMessage('')}>
              {errorMessage}
            </Alert>}

          <Form.Group className="mb-3" controlId="totp-code">
            <Form.Control
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={code}
              autoFocus
              onChange={(ev) => setCode(ev.target.value)}
            />
          </Form.Group>

          <Button type="submit" disabled={waiting}>
            {waiting ? 'Verifying…' : 'Submit'}
          </Button>
          <Button variant="secondary" className="ms-2" onClick={() => navigate('/')}>
            Continue as a normal user
          </Button>
        </Form>
      </Col>
    </Row>
  );
}

function LogoutButton() {
  const { logout } = useAuth();
  return <Button variant="outline-light" onClick={logout}>Logout</Button>;
}

function LoginButton() {
  const navigate = useNavigate();
  return <Button variant="light" onClick={() => navigate('/login')}>Login</Button>;
}

export { LoginForm, AdminChoice, TotpForm, LogoutButton, LoginButton };
