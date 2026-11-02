// libs
import * as z from "zod";
// others
import { BILLING_CYCLES } from "../constants/index.js";

export const checkoutSessionBody = z.object({
  cycle: z.enum(
    Object.values(BILLING_CYCLES),
    "cycle must be either monthly or yearly",
  ),
});
