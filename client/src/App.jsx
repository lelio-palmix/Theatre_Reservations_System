import 'bootstrap/dist/css/bootstrap.min.css';
import 'bootstrap-icons/font/bootstrap-icons.css';

import { Routes, Route, Navigate } from 'react-router';
import { Spinner } from 'react-bootstrap';

import { GenericLayout, NotFoundLayout, LoginPage } from './components/Layout';
import HomePage from './components/HomePage';
import { MyReservationsPage, AllReservationsPage } from './components/Reservations';
import { useAuth } from './contexts/AuthContext';

function App() {
  const { loggedIn, loggedInTotp, user, loading } = useAuth();

  if (loading) {
    return <Spinner />;
  }

  return (
    <Routes>
      <Route element={<GenericLayout />}>
        {/* Public theatre map. */}
        <Route path="/" element={<HomePage />} />

        {/* Any logged-in user manages their own reservations. */}
        <Route path="/reservations"
          element={loggedIn ? <MyReservationsPage /> : <Navigate replace to="/login" />} />

        {/* Only an admin acting with 2FA sees every reservation. */}
        <Route path="/reservations/all"
          element={(loggedIn && user?.isAdmin && loggedInTotp)
            ? <AllReservationsPage />
            : <Navigate replace to="/" />} />

        <Route path="*" element={<NotFoundLayout />} />
      </Route>

      {/* Login flow (no main layout). */}
      <Route path="/login" element={<LoginPage />} />
    </Routes>
  );
}

export default App;
