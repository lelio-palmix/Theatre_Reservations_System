import { useState } from 'react';
import { Form, Button, Row, Col } from 'react-bootstrap';
import API from '../API';

/** Another way of booking seats, by specifying the category and number of seats. */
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
        props.onResult({ type: 'success', seatIds: res.seatIds || [], changed: true });
        setCount(1);
      })
      .catch((err) => props.onResult({ type: 'danger', text: API.getErrorMessage(err) }))
      .finally(() => setWaiting(false));
  };

  return (
    <Form onSubmit={handleSubmit}>
      <Row className="g-2 align-items-end">
        <Col >
          <Form.Group >
            <Form.Label>Category</Form.Label>
            <Form.Select value={category} onChange={(ev) => setCategory(ev.target.value)}>
              <option value="normal">Normal</option>
              <option value="premium">Premium</option>
            </Form.Select>
          </Form.Group>
        </Col>
        <Col >
          <Form.Group> 
            <Form.Label>Number of seats</Form.Label>
            <Form.Control
              type="number"
              min={1}
              step={1}
              value={count}
              onChange={(ev) => setCount(ev.target.value)}
            /> 
          </Form.Group>
        </Col>
        <Col >
          <Button type="submit" className="w-100" disabled={waiting}>
            {waiting ? 'Booking…' : 'Book by number'}
          </Button>
        </Col>
      </Row>
    </Form>
  );
}

export default BookingForm;
