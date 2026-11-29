import { testDatabaseUrl } from "./test-database-url.ts";

// Runs before each test file loads: the app's client can only reach the test
// database. The authentication settings are fixed, whatever .env holds.
process.env.DATABASE_URL = testDatabaseUrl();
process.env.BETTER_AUTH_URL = "http://localhost:3000";
process.env.BETTER_AUTH_SECRET = "integration-tests-integration-tests";
