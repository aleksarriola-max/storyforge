// Gracefully shut down: stop accepting new connections and let in-flight
// requests finish (server.close), then close the database handle. Extracted
// from index.js so the ordering is unit-testable without spawning a process.
export function shutdown({ server, db, log = console.log }) {
  log('Shutting down — draining connections…');
  server.close(() => {
    db.close();
    log('Closed HTTP server and database.');
  });
}
