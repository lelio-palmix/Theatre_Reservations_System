import { useState, useEffect } from 'react';
import { Alert, Button, Card, Spinner, Badge } from 'react-bootstrap';
import { TheatreMap, MapLegend } from './TheatreMap';
import BookingForm from './BookingForm';
import { useAuth } from '../contexts/AuthContext';
import API from '../API';

/* The home page, showing the theatre map and allowing to book seats. */
function HomePage() {
  const { loggedIn, user, loggedInTotp } = useAuth();

  // An admin acting with 2FA cannot book seats: they only manage other users' reservations.
  const actingAdmin = !!(user?.isAdmin && loggedInTotp);
  // Seats can be selected and booked only by a logged-in user who is NOT an acting admin.
  const canBook = loggedIn && !actingAdmin;

  const [seats, setSeats] = useState([]);
  const [selected, setSelected] = useState(new Set()); // seat ids selected to book
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [feedback, setFeedback] = useState(null); // booking result, shown as a centered foreground alert: { type, text }
  const [waiting, setWaiting] = useState(false);

  const loadSeats = () => {
    setLoading(true);
    API.getSeats()
      .then((s) => {
        setSeats(s);
        setLoadError('');
        // Drop from the selection any seat that is no longer free (e.g. just
        // booked by another user), so the map colors stay truthful.
        const freeIds = new Set(s.filter((x) => !x.occupied).map((x) => x.id)); // Save only the free seat ids.
        setSelected((prev) => new Set([...prev].filter((id) => freeIds.has(id))));
      })
      .catch((err) => setLoadError(API.getErrorMessage(err)))
      .finally(() => setLoading(false));
  };

  // Load the theatre map once, on mount.
  useEffect(() => { loadSeats(); }, []);

  // Color rule for the map.
  const getSeatState = (seat) => {
    if (canBook && selected.has(seat.id)) return 'selected';
    return seat.occupied ? 'occupied' : 'available';
  };

  // Toggle a free seat in/out of the selection (only for a user allowed to book).
  const onSeatClick = (seat) => {
    if (!canBook) return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(seat.id)) // Delete if already selected, otherwise add it.
        next.delete(seat.id);
      else
        next.add(seat.id);
      return next;
    });
  };

  // Confirm the seats currently selected on the map.
  const confirmSelection = () => {
    const seatIds = [...selected];
    if (seatIds.length === 0) return;

    // Labels for a friendly success message, taken from the loaded seats.
    const labels = seats.filter((s) => selected.has(s.id))
      .map((s) => `${s.row}${s.number}`).join(', ');

    setWaiting(true);
    API.createReservationBySeats(seatIds)
      .then(() => {
        setFeedback({ type: 'success', text: `Reservation confirmed: ${labels}. For more detail check in "My Reservations".` });
        setSelected(new Set());
        loadSeats();
      })
      .catch((err) => {
        setFeedback({ type: 'danger', text: API.getErrorMessage(err) });
        loadSeats(); // refresh: a rejected seat may now be occupied
      })
      .finally(() => setWaiting(false));
  };

  // Result coming from the by-number form (shown with the same foreground alert).
  const onBookingResult = (result) => {
    if (result.seatIds) {
      // Success: show the seats the server picked by their labels.
      const labels = seats.filter((s) => result.seatIds.includes(s.id))
        .map((s) => `${s.row}${s.number}`).join(', ');
      setFeedback({ type: 'success', text: `Reservation confirmed: ${labels}. For more detail check in "My Reservations".` });
    } else {
      setFeedback({ type: result.type, text: result.text });
    }
    if (result.changed) {
      setSelected(new Set());
      loadSeats();
    }
  };

  if (loading) {
    return <div className="my-4 text-center"><Spinner /></div>;
  }

  if (loadError) {
    return <Alert variant="danger" className="my-3">{loadError}</Alert>;
  }

  return (
    <div className="my-2">

      {/* Every booking result (map selection or by-number) is shown with the
          same centered, foreground alert, dismissed by a click anywhere. */}
      {feedback &&
        <div
          onClick={() => setFeedback(null)}
          style={{
            position: 'fixed', inset: 0, zIndex: 1080,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            backgroundColor: 'rgba(0, 0, 0, 0.5)',
          }}>
          {/* Stop the click on the alert from closing it via the backdrop. */}
          <Alert
            variant={feedback.type}
            dismissible
            onClose={() => setFeedback(null)}
            onClick={(ev) => ev.stopPropagation()}
            className="m-0 shadow"
            style={{ maxWidth: '90%', minWidth: '300px' }}>
            {feedback.text}
          </Alert>
        </div>}

      <div style={{ overflowX: 'auto' }}>
        {/* Auto overflow for responsive design */}
        <TheatreMap
          seats={seats}
          getSeatState={getSeatState}
          onSeatClick={canBook ? onSeatClick : undefined}
        />
      </div>

      <MapLegend extra={canBook ? [{ cls: 'seat--selected', label: 'Selected' }] : []} />

      {canBook ? (
        <>
          <Card className="mt-3">
            <Card.Body>
              <Card.Title>Select seats to book</Card.Title>
              <p className="mb-2">
                Selected: <Badge bg="primary">{selected.size}</Badge>
              </p>
              <Button onClick={confirmSelection} disabled={selected.size === 0 || waiting}>
                {waiting ? 'Confirming…' : 'Confirm selection'}
              </Button>
              {selected.size > 0 &&
                <Button variant="outline-secondary" className="ms-2"
                  onClick={() => setSelected(new Set())} disabled={waiting}>
                  Clear selection
                </Button>}
            </Card.Body>
          </Card>

          <Card className="mt-3">
            <Card.Body>
              <Card.Title>Or book by:</Card.Title>
              <BookingForm onResult={onBookingResult} />
            </Card.Body>
          </Card>
        </>
      ) : actingAdmin ? (
        <Alert variant="info" className="mt-3">
          As an admin authenticated with 2FA, you cannot create new reservations! You can only edit
          other users' existing reservations.
        </Alert>
      ) : (
        <Alert variant="info" className="mt-3">
          Log in to book seats.
        </Alert>
      )}
    </div>
  );
}

export default HomePage;
