// Variables set in the shell win over .env, one by one. Forgetting one when
// loading production would mix a real database with local photo storage, or
// the reverse. Also loaded by scripts run with Node.

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function mixedTargetRefusal(
  databaseUrl: string,
  storageEndpoint: string,
) {
  const localDatabase = LOCAL_HOSTS.has(new URL(databaseUrl).hostname);
  const localStorage = LOCAL_HOSTS.has(new URL(storageEndpoint).hostname);
  return localDatabase === localStorage
    ? null
    : "One of the database and the photo storage is on this computer and the other is not. Set DATABASE_URL and every STORAGE_ variable for the same place.";
}
