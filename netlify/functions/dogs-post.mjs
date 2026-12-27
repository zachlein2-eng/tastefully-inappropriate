import { getStore } from '@netlify/blobs';
import { addDog } from '../../server/dogs.mjs';

export default (req) => addDog(getStore({ name: 'dogs', consistency: 'strong' }), req, process.env.BAR_ADMIN_KEY);
export const config = {
  path: '/api/dogs/posts',
  rateLimit: { windowLimit: 5, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
