import { getStore } from '@netlify/blobs';
import { subscribe } from '../../server/subscribers.mjs';

export default (req) => subscribe(getStore({ name: 'subscribers', consistency: 'strong' }), req, process.env.BAR_ADMIN_KEY);
export const config = {
  path: '/api/subscribe',
  rateLimit: { windowLimit: 5, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
