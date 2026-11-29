module.exports = {
  preset: "ts-jest", testEnvironment: "node", testMatch: ["<rootDir>/test/**/*.spec.ts"], testTimeout: 30000,
  globalSetup: "<rootDir>/test/global-setup.ts", maxWorkers: 1,
  transform: { "^.+\\.ts$": ["ts-jest", { diagnostics: false, isolatedModules: true, tsconfig: { experimentalDecorators: true, emitDecoratorMetadata: true, esModuleInterop: true, module: "commonjs", target: "ES2022" } }] },
};
