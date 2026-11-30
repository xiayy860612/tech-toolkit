import nextJest from "next/jest.js";

const createJestConfig = nextJest({ dir: "./" });

/** ESM-only 依赖需要经 SWC 转换后 Jest 才能 require */
const esmPackages = ["openid-client", "oauth4webapi", "jose", "msw", "until-async", "@mswjs", "@bundled-es-modules", "rettime", "strict-event-emitter", "outvariant", "is-node-process", "headers-polyfill", "@open-draft"];

const config = {
  testEnvironment: "jsdom",
  setupFilesAfterEnv: ["<rootDir>/jest.setup.ts"],
  testMatch: ["<rootDir>/tests/**/*.test.{ts,tsx}", "<rootDir>/src/**/__tests__/**/*.test.{ts,tsx}"],
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/src/$1",
    "^server-only$": "<rootDir>/tests/support/server-only.ts",
  },
  collectCoverageFrom: [
    "src/**/*.{ts,tsx}",
    "!src/components/ui/**",
    "!**/*.generated.ts",
    "!**/*.d.ts",
  ],
  coverageThreshold: { global: { lines: 90 } },
  coverageReporters: ["text-summary", "text", "lcov"],
};

const jestConfig = async () => {
  const resolved = await createJestConfig(config)();
  resolved.transformIgnorePatterns = [
    `/node_modules/(?!(?:\\.pnpm/)?(?:${esmPackages.join("|")})/)`,
    "^.+\\.module\\.(css|sass|scss)$",
  ];
  return resolved;
};

export default jestConfig;
