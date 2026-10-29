// libs
import Stripe from "stripe";
// errors
import { ServiceUnavailable } from "../errors/index.js";

let client;

export const getStripe = () => {
  if (client) return client;

  if (!process.env.STRIPE_SECRET_KEY) {
    throw new ServiceUnavailable("Billing is not configured");
  }

  client = new Stripe(process.env.STRIPE_SECRET_KEY);

  return client;
};

export const getClientUrl = () => {
  if (!process.env.CLIENT_URL) {
    throw new ServiceUnavailable("Billing is not configured");
  }

  return process.env.CLIENT_URL.replace(/\/$/, "");
};
