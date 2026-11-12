import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    clearMocks: true,
    restoreMocks: true,
    unstubEnvs: true,
    coverage: {
      provider: "v8",
      include: ["src/**/*.js"],
      exclude: ["src/server.js"],
    },
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["tests/unit/**/*.test.js"],
          setupFiles: ["tests/setup/unit.js"],
        },
      },
      {
        extends: true,
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.js"],
          globalSetup: ["tests/setup/mongo.global.js"],
          setupFiles: ["tests/setup/integration.js"],
          mockReset: true,
          testTimeout: 15000,
          hookTimeout: 60000,
          env: {
            JWT_SECRET: "test-jwt-secret",
            STRIPE_PRICE_PREMIUM_MONTHLY: "price_monthly_test",
            STRIPE_PRICE_PREMIUM_YEARLY: "price_yearly_test",
            CLIENT_URL: "http://localhost:3000",
          },
        },
      },
    ],
  },
});
