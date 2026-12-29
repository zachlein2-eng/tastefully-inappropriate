import { getStore } from '@netlify/blobs';
import { unsubscribe } from '../../server/subscribers.mjs';

export default (req) => unsubscribe(getStore({ name: 'subscribers', consistency: 'strong' }), req);
export const config = { path: '/api/unsubscribe' };
