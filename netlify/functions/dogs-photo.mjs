import { getStore } from '@netlify/blobs';
import { readPhoto } from '../../server/dogs.mjs';

export default (req, context) => readPhoto(getStore({ name: 'dogs', consistency: 'strong' }), context.params.id);
export const config = { path: '/api/dogs/photo/:id', method: 'GET' };
