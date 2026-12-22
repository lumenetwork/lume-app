import net from "node:net";

/**
 * The local Supabase database, for tests. Its port is `[db] port` in `config.toml`, and
 * `cloudflare.config.ts` gives the app the same address as Hyperdrive's `dev.connectionString`.
 */
export const LOCAL_DATABASE_URL = "postgresql://postgres:postgres@127.0.0.1:23882/postgres";

/**
 * Throws unless the app under test signs people in through the local Supabase at `apiUrl`. The e2e
 * suite fills in forms with made-up people, so against the hosted project it would create accounts
 * and send email. `csp` is the app's Content-Security-Policy header, whose form-action names the
 * Supabase address the app uses (app/lib/security-headers.ts). Without one the address is unknown,
 * which is refused too.
 */
export function assertLocalSupabase(csp: string | null, apiUrl: string): void {
  const formAction = csp?.split(";").map((part) => part.trim()).find((part) => part.startsWith("form-action "));
  const targets = formAction?.split(/\s+/).slice(1) ?? [];
  if (targets.includes(new URL(apiUrl).origin)) return;
  throw new Error(
    `Refusing to run: the app under test isn't using lume-app's local Supabase (${apiUrl}). ` +
      `It may be using the hosted one, or be another app. Its form targets: ${targets.join(" ") || "none found"}. ` +
      "Check SUPABASE_URL in .dev.vars, and stop any other server on this port.",
  );
}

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
