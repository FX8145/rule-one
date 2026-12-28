import { closed } from './closed.js';

await closed();
try { sessionStorage.removeItem('seen'); } catch { }
location.reload();
