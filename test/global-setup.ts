import { execSync } from "node:child_process";

export const TEST_DATABASE_URL =
  "postgresql://lush:password@localhost:5432/tasks_test";

export default function setup() {
  execSync("npx prisma migrate reset --force", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
  });
}
