import { useState, useEffect, useMemo } from 'react';
import { Alert, Button, ButtonGroup, Card, Form, Modal, Spinner, Badge, Stack } from 'react-bootstrap';
import dayjs from 'dayjs';
import { TheatreMap, MapLegend } from './TheatreMap';
import { useAuth } from '../contexts/AuthContext';
import API from '../API';

/* A simple confirmation popup shown before deleting a whole reservation. */
function ConfirmDeleteModal(props) {
  const { show, onConfirm, onCancel, busy } = props;
  return (
    <Modal show={show} onHide={onCancel} centered>
      <Modal.Header closeButton>
        <Modal.Title>Delete reservation</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        Are you sure you want to delete this entire reservation? This action cannot be undone.
      </Modal.Body>
      <Modal.Footer>
        <Button variant="secondary" onClick={onCancel} disabled={busy}>Cancel</Button>
        <Button variant="danger" onClick={onConfirm} disabled={busy}>Delete</Button>
      </Modal.Footer>
    </Modal>
  );
}

/* A single reservation in the list, showing its seats and creation date, and offering
   buttons to manage or delete it. */
function ReservationCard(props) {
  const { reservation, owner, onManage, onDelete, busy, canManage } = props;
  return (
    <Card className="mb-3">
      <Card.Body>
        <div className="d-flex justify-content-between align-items-start flex-wrap">
          <div>
            <Card.Subtitle className="mb-2 text-muted">
              {owner && <>Owner: <strong>{owner}</strong> — </>}
              Booked on {dayjs(reservation.createdAt).format('MMMM D, YYYY HH:mm')}
            </Card.Subtitle>
            <div>
              {reservation.seats.map((s) => (
                <Badge
                  key={s.id}
                  bg={s.category === 'premium' ? 'warning' : 'secondary'}
                  text={s.category === 'premium' ? 'dark' : undefined}
                  className="me-1 mb-1"
                >
                  {s.row}{s.number}
                </Badge>
              ))}
            </div>
          </div>
          {canManage ? (
            <Stack direction="horizontal" gap={2} className="mt-2">
              <Button size="sm" onClick={() => onManage(reservation)} disabled={busy}>
                Manage on map
              </Button>
              <Button size="sm" variant="outline-danger"
                onClick={() => onDelete(reservation)} disabled={busy}>
                Delete
              </Button>
            </Stack>
          ) : (
            <span className="text-muted small mt-2">Acting as admin: cannot edit</span>
          )}
        </div>
      </Card.Body>
    </Card>
  );
}

/* The map-based editor for a single reservation */
function ReservationManager(props) {
  const { reservation, owner, onBack, onChanged } = props;
  const [seats, setSeats] = useState([]);            // full theatre map
  const [ownedIds, setOwnedIds] = useState(          // seats of this reservation
    () => new Set(reservation.seats.map((s) => s.id)));
  const [toAdd, setToAdd] = useState(new Set());     // free seats marked to add
  const [toRemove, setToRemove] = useState(new Set()); // owned seats marked to remove

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [waiting, setWaiting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false); // delete-all confirmation popup

  const loadSeats = () => {
    setLoading(true);
    API.getSeats()
      .then((s) => {
        setSeats(s);
        setLoadError('');
        // Keep "to add" only for seats that are still free.
        const freeIds = new Set(s.filter((x) => !x.occupied).map((x) => x.id));
        setToAdd((prev) => new Set([...prev].filter((id) => freeIds.has(id))));
      })
      .catch((err) => setLoadError(API.getErrorMessage(err)))
      .finally(() => setLoading(false));
  };

  // Load the theatre map once, on mount.
  useEffect(() => { loadSeats(); }, []);

  const getSeatState = (seat) => {
    if (toRemove.has(seat.id)) return 'remove';
    if (ownedIds.has(seat.id)) return 'owned';
    if (toAdd.has(seat.id)) return 'add';
    return seat.occupied ? 'occupied' : 'available';
  };

  const onSeatClick = (seat) => {
    if (ownedIds.has(seat.id)) {
      // Toggle this owned seat for removal.
      setToRemove((prev) => {
        const next = new Set(prev);
        next.has(seat.id) ? next.delete(seat.id) : next.add(seat.id);
        return next;
      });
    } else if (!seat.occupied) {
      // Toggle this free seat for addition.
      setToAdd((prev) => {
        const next = new Set(prev);
        next.has(seat.id) ? next.delete(seat.id) : next.add(seat.id);
        return next;
      });
    }
    // Seats occupied by others are not clickable (disabled by the map).
  };

  const doAdd = () => {
    const ids = [...toAdd];
    if (!ids.length) return;
    setWaiting(true);
    API.addSeats(reservation.id, ids)
      .then(() => {
        setOwnedIds((prev) => new Set([...prev, ...ids]));
        setToAdd(new Set());
        setFeedback({ type: 'success', text: `Added ${ids.length} seat(s).` });
        loadSeats();
        onChanged();
      })
      .catch((err) => { setFeedback({ type: 'danger', text: API.getErrorMessage(err) }); loadSeats(); })
      .finally(() => setWaiting(false));
  };

  const doRemove = () => {
    const ids = [...toRemove];
    if (!ids.length) return;
    setWaiting(true);
    API.removeSeats(reservation.id, ids)
      .then((res) => {
        onChanged();
        if (res.deletedReservation) {
          // The reservation became empty and was deleted: go back to the list.
          onBack();
          return;
        }
        setOwnedIds((prev) => {
          const next = new Set(prev);
          ids.forEach((id) => next.delete(id));
          return next;
        });
        setToRemove(new Set());
        setFeedback({ type: 'success', text: `Removed ${ids.length} seat(s).` });
        loadSeats();
      })
      .catch((err) => { setFeedback({ type: 'danger', text: API.getErrorMessage(err) }); loadSeats(); })
      .finally(() => setWaiting(false));
  };

  const doDeleteAll = () => {
    setWaiting(true);
    API.deleteReservation(reservation.id)
      .then(() => { onChanged(); onBack(); })
      .catch((err) => { setFeedback({ type: 'danger', text: API.getErrorMessage(err) }); setConfirmDelete(false); })
      .finally(() => setWaiting(false));
  };

  if (loading) return <div className="my-4 text-center"><Spinner /></div>;
  if (loadError) return <Alert variant="danger" className="my-3">{loadError}</Alert>;

  return (
    <div className="my-2">
      <div className="d-flex justify-content-between align-items-center flex-wrap">
        <h2 className="mb-4">Manage reservation</h2>
        <Button variant="secondary" onClick={onBack} disabled={waiting}>
          Back to reservations
        </Button>
      </div>
      <p className="text-muted">
        {owner && <>Owner: <strong>{owner}</strong> — </>}
        Booked on {dayjs(reservation.createdAt).format('MMMM D, YYYY HH:mm')}
      </p>

      {feedback &&
        <Alert variant={feedback.type} dismissible onClose={() => setFeedback(null)}>
          {feedback.text}
        </Alert>}

      <p className="mb-1">
        Click a free seat to add it, or one of your seats to remove it.
      </p>

      <div style={{ overflowX: 'auto' }}>
        <TheatreMap seats={seats} getSeatState={getSeatState} onSeatClick={onSeatClick} />
      </div>

      <MapLegend extra={[
        { cls: 'seat--owned', label: 'In this reservation' },
        { cls: 'seat--add', label: 'To add' },
        { cls: 'seat--remove', label: 'To remove' },
      ]} />

      <Stack direction="horizontal" gap={2} className="mt-3 flex-wrap">
        <Button onClick={doAdd} disabled={toAdd.size === 0 || waiting}>
          Add selected ({toAdd.size})
        </Button>
        <Button variant="danger" onClick={doRemove} disabled={toRemove.size === 0 || waiting}>
          Remove selected ({toRemove.size})
        </Button>
        <Button variant="outline-danger" className="ms-auto" onClick={() => setConfirmDelete(true)} disabled={waiting}>
          Delete whole reservation
        </Button>
      </Stack>

      <ConfirmDeleteModal
        show={confirmDelete}
        busy={waiting}
        onConfirm={doDeleteAll}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}

function MyReservationsPage() {
  return <ReservationsPage mine={true} />;
}

function AllReservationsPage() {
  return <ReservationsPage mine={false} />;
}

/* Sort + category-filter controls shown above a reservation list: the list is
   sorted by booking date and filtered by seat category, all on the client.    */
function ReservationsToolbar(props) {
  const { sortAsc, onSortChange, categories, onToggleCategory } = props;
  return (
    <div className="d-flex justify-content-between align-items-end flex-wrap gap-3 mb-3">
      <div>
        <ButtonGroup size="sm">
          <Button
            variant={!sortAsc ? 'primary' : 'outline-primary'}
            onClick={() => onSortChange(false)}
          >
            <i className="bi bi-sort-down me-1" />Newest first
          </Button>
          <Button
            variant={sortAsc ? 'primary' : 'outline-primary'}
            onClick={() => onSortChange(true)}
          >
            <i className="bi bi-sort-up me-1" />Oldest first
          </Button>
        </ButtonGroup>
      </div>
      <div>
        <Form.Check
          inline
          type="checkbox"
          id="filter-premium"
          label="Premium"
          checked={categories.has('premium')}
          onChange={() => onToggleCategory('premium')}
        />
        <Form.Check
          inline
          type="checkbox"
          id="filter-standard"
          label="Standard"
          checked={categories.has('normal')}
          onChange={() => onToggleCategory('normal')}
        />
      </div>
    </div>
  );
}

/* Shared implementation for both reservation lists. `mine` selects which
   endpoint to use and whether to show the owner.                             */
function ReservationsPage(props) {
  const { mine } = props;
  const { user, loggedInTotp } = useAuth();

  // An admin acting with 2FA may modify/delete only OTHER users' reservations, never their
  // own (to manage their own they log in as a normal user). Everyone else manages only their own.
  const actingAdmin = !!(user?.isAdmin && loggedInTotp);
  const canManage = (r) => actingAdmin ? (!mine && r.userId !== user.id) : mine;

  const [reservations, setReservations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [managed, setManaged] = useState(null); // reservation being edited
  const [feedback, setFeedback] = useState(null);
  const [busy, setBusy] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null); // reservation awaiting delete confirmation

  // List presentation: sort by booking date (newest first by default) and
  // filter by the seat categories a reservation contains.
  const [sortAsc, setSortAsc] = useState(false);
  const [categories, setCategories] = useState(() => new Set(['premium', 'normal']));

  const toggleCategory = (cat) => setCategories((prev) => {
    const next = new Set(prev);
    next.has(cat) ? next.delete(cat) : next.add(cat);
    return next;
  });

  // Filter (keep reservations with at least one seat in a selected category)
  // then sort by creation date. Derived from the loaded reservations.
  const visibleReservations = useMemo(() => {
    const filtered = reservations.filter((r) =>
      r.seats.some((s) => categories.has(s.category)));
    return filtered.sort((a, b) => {
      const diff = dayjs(a.createdAt).valueOf() - dayjs(b.createdAt).valueOf();
      return sortAsc ? diff : -diff;
    });
  }, [reservations, categories, sortAsc]); // Recompute only when any of the dependencies change.

  // A `silent` reload refreshes the data without showing the full-page spinner.
  // This matters while the editor is open: toggling `loading` here would unmount
  // ReservationManager and remount it from the (now stale) `managed` reservation.
  const load = (silent = false) => {
    if (!silent) setLoading(true);
    const fetcher = mine ? API.getMyReservations : API.getAllReservations;
    fetcher()
      .then((r) => { setReservations(r); setLoadError(''); })
      .catch((err) => setLoadError(API.getErrorMessage(err)))
      .finally(() => { if (!silent) setLoading(false); });
  };

  // Load the reservations once, on mount.
  useEffect(() => { load(); }, []);

  const confirmDelete = () => {
    setBusy(true);
    API.deleteReservation(pendingDelete.id)
      .then(() => { setFeedback({ type: 'success', text: 'Reservation deleted.' }); load(); })
      .catch((err) => setFeedback({ type: 'danger', text: API.getErrorMessage(err) }))
      .finally(() => { setBusy(false); setPendingDelete(null); });
  };

  if (loading) return <div className="my-4 text-center"><Spinner /></div>;
  if (loadError) return <Alert variant="danger" className="my-3">{loadError}</Alert>;

  // When a reservation is open, show the editor instead of the list.
  if (managed) {
    return (
      <ReservationManager
        reservation={managed}
        owner={mine ? null : managed.username}
        onBack={() => { setManaged(null); load(); }}
        onChanged={() => load(true)}
      />
    );
  }

  return (
    <div className="my-2">
      <h2 className="mb-4">{mine ? 'My reservations' : 'Reservations from all users'}</h2>

      {feedback &&
        <Alert variant={feedback.type} dismissible onClose={() => setFeedback(null)}>
          {feedback.text}
        </Alert>}

      {reservations.length === 0 ? (
        <Alert variant="info">
          {mine ? 'You have no reservations yet.' : 'There are no reservations in the system!'}
        </Alert>
      ) : (
        <>
          <ReservationsToolbar
            sortAsc={sortAsc}
            onSortChange={setSortAsc}
            categories={categories}
            onToggleCategory={toggleCategory}
          />

          {visibleReservations.length === 0 ? (
            <Alert variant="info">No reservations match the selected categories.</Alert>
          ) : (
            visibleReservations.map((r) => (
              <ReservationCard
                key={r.id}
                reservation={r}
                owner={mine ? null : r.username}
                onManage={setManaged}
                onDelete={setPendingDelete}
                busy={busy}
                canManage={canManage(r)}
              />
            ))
          )}
        </>
      )}

      <ConfirmDeleteModal
        show={!!pendingDelete}
        busy={busy}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}

export { MyReservationsPage, AllReservationsPage };
