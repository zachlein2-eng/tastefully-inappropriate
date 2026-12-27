import { getStore } from '@netlify/blobs';
import { readDogs } from '../../server/dogs.mjs';

export default () => readDogs(getStore({ name: 'dogs', consistency: 'strong' }), process.env.BAR_ADMIN_KEY);
export const config = { path: '/api/dogs', method: 'GET' };
