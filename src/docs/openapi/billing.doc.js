// others
import {
  error,
  errors,
  fromZod,
  json,
  jsonBody,
  pathParam,
  ref,
} from "./helpers.js";
import { checkoutSessionBody } from "../../validations/billing.validation.js";

const tags = ["Billing"];

const redirectUrl = (description) =>
  json(description, {
    type: "object",
    properties: { url: { type: "string" } },
  });

const subscriptionResponse = (description) =>
  json(description, {
    type: "object",
    properties: { subscription: ref("Subscription") },
  });

export const billingPaths = {
  "/billing/checkout-session": {
    post: {
      tags,
      summary: "Start a Stripe Checkout to buy Premium",
      description: "Redirect the user to url.",
      requestBody: jsonBody(fromZod(checkoutSessionBody)),
      responses: {
        201: redirectUrl("Checkout page"),
        409: error("Already on an active subscription"),
        ...errors(400, 401, 404, 429, 503),
      },
    },
  },
  "/billing/checkout-session/{id}": {
    get: {
      tags,
      summary: "Check a Checkout after Stripe redirects back",
      description:
        "Call it on the success page with the session_id Stripe adds to the URL.",
      parameters: [pathParam("id", "Stripe Checkout session id")],
      responses: {
        200: json("Payment result", {
          type: "object",
          properties: {
            paid: { type: "boolean" },
            subscription: ref("Subscription"),
          },
        }),
        404: error("Checkout session not found"),
        ...errors(401, 503),
      },
    },
  },
  "/billing/subscription": {
    get: {
      tags,
      summary: "Get my plan and subscription",
      responses: {
        200: subscriptionResponse("My subscription"),
        ...errors(401, 404),
      },
    },
  },
  "/billing/portal-session": {
    post: {
      tags,
      summary: "Open the Stripe customer portal",
      description: "Redirect the user to url to manage cards and invoices.",
      responses: {
        201: redirectUrl("Portal page"),
        404: error("User not found, or no billing account yet"),
        ...errors(401, 429, 503),
      },
    },
  },
  "/billing/cancel": {
    post: {
      tags,
      summary: "Cancel Premium",
      description:
        "By default Premium stays until the end of the paid period. Send immediate: true to end it now.",
      requestBody: {
        required: false,
        content: {
          "application/json": {
            schema: {
              type: "object",
              properties: { immediate: { type: "boolean", default: false } },
            },
          },
        },
      },
      responses: {
        200: subscriptionResponse("Subscription after canceling"),
        404: error("No active subscription"),
        409: error("This subscription is already set to cancel"),
        ...errors(401, 429, 503),
      },
    },
  },
};
