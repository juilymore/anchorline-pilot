import { migrate } from '../lib/db';
migrate().then(() => console.log('migrated')).catch(e => { console.error(e.message); process.exit(1); });
