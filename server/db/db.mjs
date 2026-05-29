
/** DB access module **/

import sqlite from 'sqlite3';

// open the database
const db = new sqlite.Database('db/theatre.db', (err) => {
  if (err) throw err;
});

// Foreign keys are OFF by default in SQLite and must be enabled per connection,
// so that ON DELETE SET NULL on seats is enforced at runtime.
db.run('PRAGMA foreign_keys = ON');

export default db;