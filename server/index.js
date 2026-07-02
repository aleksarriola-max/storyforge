import { createApp } from './app.js';
import { createDb } from './db/db.js';
import { shutdown } from './lifecycle.js';

const PORT = process.env.PORT || 3001;
const DATABASE_URL = process.env.DATABASE_URL || './storyforge.db';

const db = createDb(DATABASE_URL);
const app = createApp({ db });

const server = app.listen(PORT, () => {
  console.log(`StoryForge server listening on http://localhost:${PORT}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    shutdown({ server, db });
    process.exit(0);
  });
}
