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
          setupFiles: ["tests/setup/db.js", "tests/setup/clear-db.js"],
          mockReset: true,
          testTimeout: 15000,
          hookTimeout: 60000,
          env: {
            DOTENV_CONFIG_PATH: ".env.test",
            DOTENV_CONFIG_QUIET: "true",
          },
        },
      },
      {
        extends: true,
        test: {
          name: "e2e",
          include: ["tests/e2e/**/*.test.js"],
          globalSetup: ["tests/setup/mongo.global.js"],
          setupFiles: ["tests/setup/db.js"],
          mockReset: true,
          testTimeout: 30000,
          hookTimeout: 60000,
          env: {
            DOTENV_CONFIG_PATH: ".env.test",
            DOTENV_CONFIG_QUIET: "true",
          },
        },
      },
    ],
  },
});
