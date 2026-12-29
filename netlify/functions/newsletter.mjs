import { getStore } from '@netlify/blobs';
import { mailSettings, newsletter } from '../../server/mailer.mjs';

export default (req) => newsletter(getStore({ name: 'subscribers', consistency: 'strong' }), req, process.env.BAR_ADMIN_KEY, mailSettings(process.env));
export const config = { path: '/api/newsletter' };
