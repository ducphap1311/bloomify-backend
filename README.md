# Bloomify Backend

REST API and realtime server for **Bloomify**, a music streaming web app. Users search songs from YouTube, build playlists, chat with the support team, ask an AI assistant, and upgrade to Premium through Stripe.

## Features

- **Auth**: email/password and Google sign-in, JWT access tokens, refresh tokens in an httpOnly cookie, password reset by email OTP
- **Songs**: YouTube search with a Redis cache, liked songs, playlists and listening history
- **Plans**: Free and Premium. Free accounts are limited to 5 playlists, 50 songs per playlist and 100 liked songs
- **Billing**: Stripe Checkout (monthly or yearly), customer portal and webhooks
- **Support chat**: live chat between users and the support team over Socket.IO, with an admin page at `/admin`
- **AI assistant**: answers questions about the app using Anthropic Claude, with streaming replies, a daily question quota per plan and optional RAG over a knowledge base
- **Email queue**: password reset and payment emails are sent in the background with retries
- **API docs**: OpenAPI 3.1 spec with Swagger UI

## Tech stack

| Area       | Tools                                                        |
| ---------- | ------------------------------------------------------------ |
| Runtime    | Node.js 24, Express 5 (ES modules)                           |
| Database   | MongoDB with Mongoose, MongoDB Atlas Vector Search for RAG   |
| Cache      | Redis (optional)                                             |
| Queue      | BullMQ on a separate Redis (optional)                        |
| Realtime   | Socket.IO                                                    |
| Payments   | Stripe                                                       |
| AI         | Anthropic Claude, Voyage AI embeddings                       |
| Storage    | Cloudinary                                                   |
| Validation | Zod                                                          |
| Testing    | Vitest, Supertest, mongodb-memory-server                     |
| Tooling    | ESLint, Prettier, Husky, lint-staged, Docker, GitHub Actions |

## Getting started

### Prerequisites

- Node.js 24
- A MongoDB database (local or Atlas)
- Redis (optional, for the search cache and the email queue)

### Install and run

```bash
npm install
npm start
```

The server listens on `http://localhost:5000` by default and the API lives under `/api/v1`.

## Scripts

| Command             | Description                            |
| ------------------- | -------------------------------------- |
| `npm start`         | Start the dev server with nodemon      |
| `npm test`          | Run all tests                          |
| `npm run test:unit` | Run unit tests                         |
| `npm run test:int`  | Run integration tests                  |
| `npm run test:e2e`  | Run end-to-end tests                   |
| `npm run test:cov`  | Run all tests with a coverage report   |
| `npm run lint`      | Lint the code (`lint:fix` to auto-fix) |

## API

All endpoints are under `/api/v1`. Most of them need an `Authorization: Bearer <access token>` header.

| Path           | Description                                 |
| -------------- | ------------------------------------------- |
| `/auth`        | Sign up, sign in, tokens and password reset |
| `/songs`       | Search YouTube and read saved songs         |
| `/liked-songs` | Like and unlike songs                       |
| `/playlists`   | Playlists and their songs                   |
| `/history`     | Recently played songs                       |
| `/users`       | Profile, avatar and password                |
| `/billing`     | Premium subscription through Stripe         |
| `/chat`        | Live chat with the support team             |
| `/assistant`   | AI assistant                                |

The interactive docs (Swagger UI) are at `/api-docs` and the raw spec at `/api-docs/openapi.json`.

## Project structure

```
api/              Serverless entry point
public/admin/     Support team chat page
src/
  config/         Database, CORS and cookie settings
  constants/      App-wide constants and limits
  controllers/    Request handlers
  docs/           OpenAPI spec and the assistant knowledge base
  errors/         Custom HTTP error classes
  integrations/   Clients for external services (Stripe, Redis, YouTube, ...)
  middlewares/    Auth, validation, rate limiting and error handling
  models/         Mongoose models
  routes/         Express routers
  services/       Business logic
  sockets/        Socket.IO support chat
  utils/          Shared helpers (cache, lock, tokens, ...)
  validations/    Zod request schemas
  workers/        Background job workers
  app.js          Express app
  server.js       HTTP server and Socket.IO entry point
tests/
  unit/           Isolated tests with mocks
  integration/    API tests against an in-memory MongoDB
  e2e/            Full user flows
```

## Testing

Tests run on Vitest. Integration and end-to-end tests start an in-memory MongoDB through `mongodb-memory-server`, so they never touch a real database.

```bash
npm test
```

A test also checks that every Express route is documented in the OpenAPI spec.

## Caching with Redis

YouTube searches are slow (about 2 seconds), so results are cached in Redis for 6 hours with the cache-aside pattern. Queries are normalized so `Lạc Trôi` and `LẠC   TRÔI` share the same cache entry.

To avoid a cache stampede, only one request per query calls YouTube. It takes a short lock with `SET NX EX`, while other requests for the same query wait for the cache. If Redis is down, the app skips the cache and calls YouTube directly.

## Email queue

Emails are not sent inside the request. The API adds a job to a BullMQ queue and responds right away, then a worker running in the same process sends the email through SMTP. The password reset endpoint went from about 1.6 seconds to about 0.1 seconds.

- Failed sends are retried with exponential backoff: password reset codes 3 times (5s, 10s), payment emails 5 times (1, 2, 4, 8 minutes)
- Finished jobs are removed right away. Jobs that fail every attempt are kept for 7 days for inspection
- The queue runs on its own Redis with the `noeviction` policy, so jobs are never evicted, while the cache Redis can evict old keys freely
- If the queue Redis is down, the email is sent directly, so no email is dropped
- On shutdown, the worker finishes the jobs in progress before the process exits

## Deployment

The app ships as a Docker image. On every push to `main`, GitHub Actions:

1. Lints the code and runs unit, integration and end-to-end tests
2. Builds the Docker image and pushes it to GitHub Container Registry
3. Deploys the new image to the server with Docker Compose
