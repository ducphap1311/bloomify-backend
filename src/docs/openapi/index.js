// others
import { components } from "./components.js";
import { authPaths } from "./auth.doc.js";
import { songPaths } from "./song.doc.js";
import { likedSongPaths } from "./liked-song.doc.js";
import { playlistPaths } from "./playlist.doc.js";
import { historyPaths } from "./history.doc.js";
import { userPaths } from "./user.doc.js";
import { billingPaths } from "./billing.doc.js";
import { chatPaths } from "./chat.doc.js";
import { assistantPaths } from "./assistant.doc.js";

const description = `How to call the API here:
1. Sign in with POST /auth/sign-in (or /auth/google) and copy accessToken.
2. Click Authorize and paste it.
3. When it expires, call POST /auth/refresh. It uses the httpOnly cookie set by sign-in.

Every error looks like { msg, code?, errors? }. Realtime chat events go through Socket.IO on the /chat namespace and are not listed here.`;

export const openapiDocument = {
  openapi: "3.1.0",
  info: { title: "Bloomify API", version: "1.0.0", description },
  servers: [{ url: "/api/v1" }],
  security: [{ bearerAuth: [] }],
  tags: [
    { name: "Auth", description: "Accounts, sessions and password reset" },
    { name: "Songs", description: "Search YouTube and read saved songs" },
    { name: "Liked songs" },
    { name: "Playlists" },
    { name: "History", description: "Recently played songs" },
    { name: "Users", description: "My profile, avatar and password" },
    { name: "Billing", description: "Premium through Stripe" },
    { name: "Chat", description: "Live chat with the support team" },
    { name: "Chat (admin)", description: "Admin accounts only" },
    { name: "Assistant", description: "Bloomify Assistant, the AI chatbot" },
  ],
  paths: {
    ...authPaths,
    ...songPaths,
    ...likedSongPaths,
    ...playlistPaths,
    ...historyPaths,
    ...userPaths,
    ...billingPaths,
    ...chatPaths,
    ...assistantPaths,
  },
  components,
};
