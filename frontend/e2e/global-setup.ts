import { API_URL, cleanupTestData } from "./fixtures";

export default async function globalSetup() {
  const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
  for (const [name, url] of [
    ["API", `${API_URL}/health/ready`],
    ["frontend", `${baseURL}/login`],
  ]) {
    const response = await fetch(url).catch(() => null);
    if (!response?.ok) {
      throw new Error(`The ${name} is not reachable at ${url}. Start the application before running browser tests.`);
    }
  }
  // Remove leftovers from an interrupted earlier run.
  cleanupTestData();
}
