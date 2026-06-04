/* Second booking mechanism: ask for a number of seats of a given category.
   The server picks the seats (same row when possible) and we just report the
   outcome to the parent.                                                      */

import { useState } from 'react';
import { Form, Button, Row, Col } from 'react-bootstrap';
import API from '../API';

function BookingForm(props) {
  const [category, setCategory] = useState('normal');
  const [count, setCount] = useState(1);
  const [waiting, setWaiting] = useState(false);

  const handleSubmit = (event) => {
    event.preventDefault();

    // Seats are physical objects: a positive integer is expected.
    const n = parseInt(count, 10);

    if (isNaN(n) || n < 1) {
      props.onResult({ type: 'warning', text: 'Please enter a valid number of seats.' });
      return;
    }
    setWaiting(true);
    API.createReservationByNumber(category, n)
      .then((res) => {
        const n2 = (res.seatIds || []).length || n;
        props.onResult({
          type: 'success',
          text: `Reservation confirmed: ${n2} ${category} seat${n2 > 1 ? 's' : ''}.`,
          changed: true,
        });
        setCount(1);
      })
      .catch((err) => props.onResult({ type: 'danger', text: API.getErrorMessage(err) }))
      .finally(() => setWaiting(false));
  };

  return (
    <Form onSubmit={handleSubmit}>
      <Row className="g-2 align-items-end"> {/* Spacing and aligned labels and button. */}
        <Col xs={6} sm={4}> {/* "xs" and "sm" are used for responsive design. */}
          <Form.Group >
            <Form.Label>Category</Form.Label>
            <Form.Select value={category} onChange={(ev) => setCategory(ev.target.value)}>
              <option value="normal">Normal</option>
              <option value="premium">Premium</option>
            </Form.Select>
          </Form.Group>
        </Col>
        <Col xs={6} sm={4}>
          <Form.Group> 
            <Form.Label>Number of seats</Form.Label>
            <Form.Control
              type="number"
              min={1}
              max={110} 
              step={1}
              value={count}
              onChange={(ev) => setCount(ev.target.value)}
            /> 
          </Form.Group> {/* Maximum 110 seats in our theatre. */}
        </Col>
        <Col xs={12} sm={4}>
          <Button type="submit" className="w-100" disabled={waiting}> {/* Full width on small screens. */}
            {waiting ? 'Booking…' : 'Book by number'}
          </Button>
        </Col>
      </Row>
    </Form>
  );
}

export default BookingForm;
