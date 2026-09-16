// libs
import mongoose from "mongoose";
// others
import { STRIPE_EVENT_TTL_MS } from "../constants/index.js";

const { Schema } = mongoose;

const stripeEventSchema = new Schema({
  _id: {
    type: String,
  },
  type: {
    type: String,
    required: true,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

stripeEventSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: STRIPE_EVENT_TTL_MS / 1000 },
);

const StripeEvent = mongoose.model("StripeEvent", stripeEventSchema);

export default StripeEvent;
