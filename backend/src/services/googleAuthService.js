import { OAuth2Client } from 'google-auth-library';
import { env } from '../config/env.js';

const client = new OAuth2Client(env.google.clientId || undefined);

export async function verifyGoogleIdToken(idToken) {
  if (!env.google.clientId) {
    const err = new Error('Google Sign-In is not configured on the server');
    err.statusCode = 503;
    throw err;
  }

  let ticket;
  try {
    ticket = await client.verifyIdToken({
      idToken,
      audience: env.google.clientId
    });
  } catch {
    const err = new Error('Invalid or expired Google sign-in token');
    err.statusCode = 401;
    throw err;
  }

  const payload = ticket.getPayload();

  if (!payload || !payload.email_verified) {
    const err = new Error('Google email account is not verified');
    err.statusCode = 401;
    throw err;
  }

  return {
    googleId: payload.sub,
    email: payload.email.toLowerCase(),
    fullName: payload.name || payload.email.split('@')[0]
  };
}
