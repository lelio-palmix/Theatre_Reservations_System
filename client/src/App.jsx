import 'bootstrap/dist/css/bootstrap.min.css';
import 'bootstrap-icons/font/bootstrap-icons.css';

import { Routes, Route, Navigate } from 'react-router';
import { Spinner } from 'react-bootstrap';

import { GenericLayout, NotFoundLayout, LoginPage } from './components/Layout';
import HomePage from './components/HomePage';
import { MyReservationsPage, AllReservationsPage } from './components/Reservations';
import { useAuth } from './contexts/AuthContext';

function App() {
  const { loggedIn, loggedInTotp, loading } = useAuth();

  if (loading) {
    return <Spinner />;
  }

  return (
    <Routes>
      <Route element={<GenericLayout />}>
        <Route path="/" element={<HomePage />} />

        <Route path="/reservations"
          element={loggedIn ? <MyReservationsPage /> : <Navigate replace to="/login" />} />

        <Route path="/reservations/all"
          element={loggedIn && loggedInTotp ? <AllReservationsPage /> : <Navigate replace to="/login" />} />

        <Route path="/login" element={<LoginPage />} />

        <Route path="*" element={<NotFoundLayout />} />
      </Route>
    </Routes>
  );
}

export default App;
