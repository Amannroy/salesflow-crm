import { cleanupTestData } from "./fixtures";

export default function globalTeardown() {
  if (process.env.E2E_KEEP_DATA === "true") {
    console.log("E2E_KEEP_DATA=true: browser-test data left in place.");
    return;
  }
  cleanupTestData();
}
