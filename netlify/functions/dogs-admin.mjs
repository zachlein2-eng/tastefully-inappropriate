import { getStore } from '@netlify/blobs';
import { moderateDogs } from '../../server/dogs.mjs';

export default (req) => moderateDogs(getStore({ name: 'dogs', consistency: 'strong' }), req, process.env.BAR_ADMIN_KEY);
export const config = { path: '/api/dogs/admin' };
