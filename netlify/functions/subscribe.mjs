import { getStore } from '@netlify/blobs';
import { mailSettings, sendWelcome } from '../../server/mailer.mjs';
import { subscribe } from '../../server/subscribers.mjs';
import message from '../../content/welcome.json';

// The welcome email goes out after the reply, so signing up stays quick.
export default (req, context) => subscribe(getStore({ name: 'subscribers', consistency: 'strong' }), req, process.env.BAR_ADMIN_KEY,
  (email) => context.waitUntil(sendWelcome(message, email, mailSettings(process.env))));
export const config = {
  path: '/api/subscribe',
  rateLimit: { windowLimit: 5, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
