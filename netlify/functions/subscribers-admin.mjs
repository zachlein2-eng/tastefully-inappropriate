import { getStore } from '@netlify/blobs';
import { readSubscribers } from '../../server/subscribers.mjs';

export default (req) => readSubscribers(getStore({ name: 'subscribers', consistency: 'strong' }), req, process.env.BAR_ADMIN_KEY);
export const config = {
  path: '/api/subscribers',
  rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
