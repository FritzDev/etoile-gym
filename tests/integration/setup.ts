import { testDatabaseUrl } from "./test-database-url.ts";

// Runs before each test file loads: the app's client can only reach the test database.
process.env.DATABASE_URL = testDatabaseUrl();
