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

// Rendered through GenericLayout's <Outlet>, so it returns only its content.
function LoginPage() {
  const { loggedIn, loggedInTotp, user } = useAuth();
  // Whether the admin chose to proceed to the TOTP step.
  const [showTotp, setShowTotp] = useState(false);

  if (!loggedIn) {
    // Step 1: ask for the credentials.
    return <LoginForm />;
  }
  if (user?.canDoTotp && !loggedInTotp) {
    // Step 2/3: admin who has not completed 2FA yet.
    return showTotp
      ? <TotpForm />
      : <AdminChoice onProceed={() => setShowTotp(true)} />;
  }
  // Normal user, or admin already acting: nothing to do here.
  return <Navigate replace to="/" />;
}

export { GenericLayout, NotFoundLayout, LoginPage };
