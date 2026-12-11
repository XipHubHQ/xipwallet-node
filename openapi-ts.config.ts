import { defineConfig } from '@hey-api/openapi-ts';

export default defineConfig({
  input: './src/api/openapi.json',
  output: {
    path: './src/api/client',
    module: { extension: '.js' },
    postProcess: [{ command: 'node', args: ['./scripts/drop-generator-hints.mjs', '{{path}}'] }],
  },
  // A run that fails writes no log file into the package.
  logs: { file: false },
  plugins: [
    '@hey-api/client-fetch',
    '@hey-api/typescript',
    {
      name: '@hey-api/sdk',
      operations: {
        strategy: 'single',
        containerName: 'XipWalletOperations',
        methods: 'instance',
        nesting: 'operationId',
      },
    },
  ],
});
