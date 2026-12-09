// Jest Configuration for Gestor de Turnos API
// Based on goldbergyoni/nodejs-testing-best-practices
// Modern Jest ESM config - no next/jest dependency

export default {
  // Test Environment
  testEnvironment: 'node',

  // Root directory for test imports
  rootDir: '.',

  // Setup: deterministic environment before modules are loaded
  setupFiles: ['<rootDir>/jest/setup-env.ts'],

  // Test Paths - use testMatch
  testMatch: [
    '<rootDir>/src/**/*.test.ts',
    '<rootDir>/src/**/*.test.tsx',
  ],

  // Exclude patterns
  testPathIgnorePatterns: [
    '<rootDir>/node_modules',
    '<rootDir>/dist',
    '<rootDir>/data',
  ],

  // Transformers - Handle TypeScript ONLY for .ts/.tsx files
  // .js files are handled by babel-jest (needed for ESM-only deps like cookie)
  // .js files are NOT transformed (CommonJS format)
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        tsconfig: {
          inlineSourceMap: true,
          module: 'esnext',
        },
        diagnostics: false,
      },
    ],
    '^.+\\.jsx?$': 'babel-jest',
  },

  // Don't transform node_modules, except ESM-only packages that CJS consumers need
  transformIgnorePatterns: [
    '/node_modules/(?!(cookie|light-my-request|@fastify)/)',
  ],

  // Resolve TypeScript ESM-style .js import extensions to .ts source files
  moduleNameMapper: {
    '^(\\.{1,2}/.*)\\.js$': '$1',
    // light-my-request requires the ESM-only `cookie` package; map to a CJS shim
    '^cookie$': '<rootDir>/jest/mock/cookie.js',
  },

  // Collect coverage from entire codebase (excluding tests)
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.test.ts',
    '!src/**/index.ts',
    '!src/**/db.ts',
    '!src/**/events.ts',
    '!src/**/notify.ts',
  ],

  // Coverage thresholds (80% - reasonable for enterprise)
  coverageThreshold: {
    global: {
      branches: 80,
      functions: 80,
      lines: 80,
      statements: 80,
    },
  },

  // Test timeout
  testTimeout: 30000,

  // Reset module registry between tests
  resetMocks: true,
  restoreMocks: true,
};