import { getStore } from '@netlify/blobs';
import { addPost, brandIds } from '../../server/bar.mjs';
import bar from '../../content/bar.json';

export default (req) => addPost(getStore({ name: 'bar', consistency: 'strong' }), req, brandIds(bar));
export const config = {
  path: '/api/bar/posts',
  rateLimit: { windowLimit: 5, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
