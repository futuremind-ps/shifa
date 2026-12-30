import { openDb } from './db.js';
import { createApp } from './app.js';
import { seedDemo } from './seed.js';
const port = Number(process.env.PORT || 4000);
const db = openDb(process.env.DATABASE_PATH || 'data/shifa.db');
if (process.env.SEED_DEMO !== '0' && seedDemo(db)) console.log('[shifa] demo seeded (demo@shifa.app)');
createApp(db).listen(port, () => console.log(`[shifa] API http://localhost:${port}`));
