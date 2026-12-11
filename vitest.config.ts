import { defineConfig } from "vitest/config";
import { TEST_DATABASE_URL } from "./test/global-setup.js";

export default defineConfig({
  test: {
    globalSetup: ["./test/global-setup.ts"],
    env: { DATABASE_URL: TEST_DATABASE_URL },
    fileParallelism: false,
  },
});
