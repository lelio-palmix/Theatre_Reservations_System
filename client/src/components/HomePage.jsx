import { useState, useEffect } from 'react';
import { Alert, Button, Card, Spinner, Badge } from 'react-bootstrap';
import { TheatreMap, MapLegend } from './TheatreMap';
import BookingForm from './BookingForm';
import { useAuth } from '../contexts/AuthContext';
import API from '../API';

// Success message after a reservation, showing only how many seats were booked
const reservationConfirmedText = (count) =>
  `Reservation confirmed: ${count} ${count === 1 ? 'seat' : 'seats'}. For more detail check in "My Reservations".`;

/* The home page, showing the theatre map and allowing to book seats. */
function HomePage() {

  const { loggedIn, user, loggedInTotp } = useAuth();
  const actingAdmin = !!(user?.isAdmin && loggedInTotp);
  const canBook = loggedIn && !actingAdmin;

  const [seats, setSeats] = useState([]);
  const [selected, setSelected] = useState(new Set()); // Seat ids selected to book on the map.
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [feedback, setFeedback] = useState(null);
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

  useEffect(() => { loadSeats(); }, []);

  // Color rule for the map.
  const getSeatState = (seat) => {
    if (canBook && selected.has(seat.id)) return 'selected';
    return seat.occupied ? 'occupied' : 'available';
  };

  // Toggle a free seat in/out of the selection.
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

    setWaiting(true);
    API.createReservationBySeats(seatIds)
      .then(() => {
        setFeedback({ type: 'success', text: reservationConfirmedText(seatIds.length) });
        setSelected(new Set());
      })
      .catch((err) => {
        setFeedback({ type: 'danger', text: API.getErrorMessage(err) }); // If the reservation failed and the server was not down.
      })
      .finally(() => {
        loadSeats();
        setWaiting(false);
      });
  };

  // Result coming from the by-number form.
  const onBookingResult = (result) => {
    if (result.seatIds) {
      setFeedback({ type: 'success', text: reservationConfirmedText(result.seatIds.length) });
    } else if (result.text) {
      setFeedback({ type: result.type, text: result.text });
    }
    if (result.changed)
      setSelected(new Set());
    
    loadSeats();
  };

  if (loading) {
    return <div className="my-4 text-center"><Spinner /></div>;
  }

  if (loadError) {
    return <Alert variant="danger" className="my-3">{loadError}</Alert>;
  }

  return (
    <div className="my-2">

      {feedback &&
        <div
          onClick={() => setFeedback(null)}
          style={{
            position: 'fixed', inset: 0, zIndex: 1080,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            backgroundColor: 'rgba(0, 0, 0, 0.5)',
          }}>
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

      <div>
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
