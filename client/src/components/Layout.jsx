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
      <Container>
        <Outlet />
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
  const [showTotp, setShowTotp] = useState(false);


  // Step 1: ask for the credentials.
  if (!loggedIn) {
    return <LoginForm />;
  }
  // Step 2: if the user can do TOTP, ask for it.
  if (user?.canDoTotp && !loggedInTotp) {
    return showTotp
      ? <TotpForm />
      : <AdminChoice onProceed={() => setShowTotp(true)} />;
  }
  // Step 3: Here the user (or admin) is logged in, so redirect to the map.
  return <Navigate replace to="/" />;
}

export { GenericLayout, NotFoundLayout, LoginPage };
