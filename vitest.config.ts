import { defineConfig } from 'vitest/config';

/**
 * The SDK's specs, which run in the test workflow, on each pull request and each push to main, in
 * jsdom, as a partner's page runs the SDK in a browser. Each test file loads in an environment
 * stripped of credentials (`test/no-credentials.ts`).
 */
export default defineConfig({
  test: {
    environment: 'jsdom',
    environmentOptions: { jsdom: { url: 'https://example.com/' } },
    // Each test starts from the real implementations, whatever a test before it spied on.
    restoreMocks: true,
    include: ['src/**/*.spec.ts', 'test/**/*.spec.ts'],
    setupFiles: ['./test/no-credentials.ts'],
  },
});
