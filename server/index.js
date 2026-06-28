import { createApp } from './app.js';
import { createDb } from './db/db.js';

const PORT = process.env.PORT || 3001;
const DATABASE_URL = process.env.DATABASE_URL || './storyforge.db';

const db = createDb(DATABASE_URL);
const app = createApp({ db });

app.listen(PORT, () => {
  console.log(`StoryForge server listening on http://localhost:${PORT}`);
});
