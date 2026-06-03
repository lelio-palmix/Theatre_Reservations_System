/* Layouts and the login page.

   GenericLayout  : the navigation bar plus an <Outlet> for the routed page.
   NotFoundLayout : shown for unknown routes, with a clear way back.
   LoginPage      : drives the login flow.
   
*/

import { useState } from 'react';
import { Container, Button } from 'react-bootstrap';
import { Outlet, Link, Navigate } from 'react-router';

import Navigation from './Navigation';
import { LoginForm, AdminChoice, TotpForm } from './Auth';
import { useAuth } from '../contexts/AuthContext';

function GenericLayout() {
  return (
    <>
      <Navigation />
      <Container fluid> {/* Fluid container for responsive design. */}
        <Outlet /> {/* The routed page will appear here. */}
      </Container>
    </>
  );
}

function NotFoundLayout() {
  return (
    <Container >
      <h2>This page does not exist</h2>
      <Link to="/">
        <Button>Go back to the theatre map</Button>
      </Link>
    </Container>
  );
}

function LoginPage() {
  const { loggedIn, loggedInTotp, user } = useAuth();
  // Whether the admin chose to proceed to the TOTP step.
  const [showTotp, setShowTotp] = useState(false);

  let content;
  if (!loggedIn) {
    // Step 1: ask for the credentials.
    content = <LoginForm />;
  } else if (user?.canDoTotp && !loggedInTotp) {
    // Step 2/3: admin who has not completed 2FA yet.
    content = showTotp
      ? <TotpForm />
      : <AdminChoice onProceed={() => setShowTotp(true)} />;
  } else {
    // Normal user, or admin already acting: nothing to do here.
    content = <Navigate replace to="/" />;
  }

  return (
    <>
      <Navigation />
      <Container fluid>{content}</Container>
    </>
  );
}

export { GenericLayout, NotFoundLayout, LoginPage };
