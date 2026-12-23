import { getStore } from '@netlify/blobs';
import { readBar } from '../../server/bar.mjs';

export default () => readBar(getStore({ name: 'bar', consistency: 'strong' }));
export const config = { path: '/api/bar', method: 'GET' };
