// Run locally in a private terminal. Do not commit or share either value publicly.
import {randomBytes,createHash} from 'node:crypto';
const code='ORBIT-'+randomBytes(24).toString('hex').toUpperCase();
console.log('Private one-time operator activation code: '+code);
console.log('Set ORBIT_ADMIN_ACTIVATION_HASH in your host environment to: '+createHash('sha256').update(code).digest('hex'));
