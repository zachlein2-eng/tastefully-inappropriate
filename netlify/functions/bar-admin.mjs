import { getStore } from '@netlify/blobs';
import { moderate } from '../../server/bar.mjs';

export default (req) => moderate(getStore({ name: 'bar', consistency: 'strong' }), req, process.env.BAR_ADMIN_KEY);
export const config = { path: '/api/bar/admin' };
