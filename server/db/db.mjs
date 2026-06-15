
/** DB access module **/

import sqlite from 'sqlite3';

// Open the database
const db = new sqlite.Database('db/theatre.db', (err) => {
  if (err) throw err;
});

// Enable foreign keys
db.run('PRAGMA foreign_keys = ON');

export default db;