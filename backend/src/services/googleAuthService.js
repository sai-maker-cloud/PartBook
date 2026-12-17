import { OAuth2Client } from 'google-auth-library';
import { env } from '../config/env.js';

const client = new OAuth2Client(env.google.clientId || undefined);

export async function verifyGoogleIdToken(idToken) {
  if (!env.google.clientId) {
    throw new Error('GOOGLE_CLIENT_ID is not configured on the server');
  }

  const ticket = await client.verifyIdToken({
    idToken,
    audience: env.google.clientId
  });
  const payload = ticket.getPayload();

  if (!payload || !payload.email_verified) {
    throw new Error('Google email account is not verified');
  }

  return {
    googleId: payload.sub,
    email: payload.email.toLowerCase(),
    fullName: payload.name || payload.email.split('@')[0]
  };
}
