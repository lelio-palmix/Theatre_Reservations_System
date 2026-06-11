import './TheatreMap.css';

// Map a state name to its CSS class.
const STATE_CLASS = {
  available: 'seat--available',
  occupied: 'seat--occupied',
  selected: 'seat--selected',
  owned: 'seat--owned',
  add: 'seat--add',
  remove: 'seat--remove',
};

// Group the seats by row label, preserving order.
function groupByRow(seats) {
  const order = [];
  const byLabel = new Map();
  for (const s of seats) {
    if (!byLabel.has(s.row)) {
      const row = { label: s.row, seats: [] };
      byLabel.set(s.row, row);
      order.push(row);
    }
    byLabel.get(s.row).seats.push(s);
  }
  return order;
}

/* A single seat in the map, rendered as a button with custom colors and clickability. */
function Seat(props) {
  const clickable = !!props.onSeatClick && props.state !== 'occupied';
  const classes = ['seat'];
  if (props.seat.category === 'premium') 
    classes.push('seat--premium');
  if (STATE_CLASS[props.state]) 
    classes.push(STATE_CLASS[props.state]);
  if (clickable) 
    classes.push('seat--clickable');

  return (
    <button
      type="button"
      className={classes.join(' ')}
      disabled={!clickable}
      onClick={clickable ? () => props.onSeatClick(props.seat) : undefined}
      title={`${props.seat.row}${props.seat.number} - ${props.seat.category}${props.seat.occupied ? ' (occupied)' : ''}`}
    >
      {props.seat.number}
    </button>
  );
}

/* A theatre map, showing the seats in a grid layout. */
function TheatreMap(props) {
  const rows = groupByRow(props.seats);

  return (
    <div className="theatre">

      {rows.map((row) => (
        <div className="theatre-row" key={row.label}>
          <span className="theatre-row-label">{row.label}</span>
          {row.seats.map((seat) => (
            <Seat
              key={seat.id}
              seat={seat}
              state={props.getSeatState(seat)}
              onSeatClick={props.onSeatClick}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

// A small, always-visible legend explaining the colors. The `extra` prop lets
// a caller add the states that only make sense while editing (owned/add/remove).
function MapLegend(props) {
  const base = [
    { cls: 'seat--available', label: 'Available' },
    { cls: 'seat--occupied', label: 'Occupied' },
  ];
  const items = [...base, ...props.extra];

  const all = [...items, { cls: 'seat--premium', label: 'Premium' }];

  return (
    <div className="theatre-legend">
      {all.map((it) => (
        <span className="legend-item" key={it.label}>
          <span className={`seat legend-swatch ${it.cls}`} aria-hidden="true" />
          {it.label}
        </span>
      ))}
    </div>
  );
}

export { TheatreMap, MapLegend };
