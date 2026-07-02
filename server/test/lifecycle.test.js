import { describe, it, expect } from 'vitest';
import { shutdown } from '../lifecycle.js';

describe('shutdown', () => {
  it('drains the HTTP server before closing the database', () => {
    const order = [];
    const server = {
      close: (cb) => {
        order.push('server');
        cb();
      },
    };
    const db = { close: () => order.push('db') };

    shutdown({ server, db, log: () => {} });

    expect(order).toEqual(['server', 'db']);
  });

  it('still closes the database if the server has no in-flight callback timing issues', () => {
    let dbClosed = false;
    const server = { close: (cb) => cb() };
    const db = { close: () => (dbClosed = true) };

    shutdown({ server, db, log: () => {} });

    expect(dbClosed).toBe(true);
  });
});
