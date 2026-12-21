import net from "node:net";

/**
 * The local Supabase database, for tests. Its port is `[db] port` in `config.toml`, and
 * `cloudflare.config.ts` gives the app the same address as Hyperdrive's `dev.connectionString`.
 */
export const LOCAL_DATABASE_URL = "postgresql://postgres:postgres@127.0.0.1:54382/postgres";

/**
 * Checks quickly whether local Postgres is accepting TCP connections so offline `npm test` runs
 * can skip DB tests when Docker isn't started, while CI and `npm run test:db` fail loudly.
 */
export async function canReachLocalDb(urlString = LOCAL_DATABASE_URL, timeoutMs = 250): Promise<boolean> {
  try {
    const url = new URL(urlString);
    const host = url.hostname || "127.0.0.1";
    const port = Number(url.port) || 5432;
    return await new Promise<boolean>((resolve) => {
      const socket = net.createConnection({ host, port });
      const done = (ok: boolean) => {
        socket.removeAllListeners();
        socket.destroy();
        resolve(ok);
      };
      socket.setTimeout(timeoutMs);
      socket.once("connect", () => done(true));
      socket.once("timeout", () => done(false));
      socket.once("error", () => done(false));
    });
  } catch {
    return false;
  }
}
