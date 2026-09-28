// libs
import { OAuth2Client } from "google-auth-library";
// errors
import { ServiceUnavailable, Unauthenticated } from "../errors/index.js";

let client;

const getGoogleClient = () => {
  if (client) return client;

  if (!process.env.GOOGLE_CLIENT_ID) {
    throw new ServiceUnavailable("Google sign-in is not configured");
  }

  client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

  return client;
};

export const verifyGoogleCredential = async (credential) => {
  const googleClient = getGoogleClient();

  let payload;

  try {
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });

    payload = ticket.getPayload();
  } catch {
    throw new Unauthenticated("Invalid Google credential");
  }

  if (!payload?.sub || !payload.email || payload.email_verified !== true) {
    throw new Unauthenticated("Invalid Google credential");
  }

  return payload;
};
