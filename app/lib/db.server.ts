import postgres from "postgres";

/**
 * A Postgres connection through Hyperdrive, which pools connections near the database, so each
 * request opens its own client. It connects as a role that bypasses row-level security: every
 * query must check the signed-in member's permissions itself.
 */
export function createDb(connectionString: string) {
  return postgres(connectionString, {
    // Hyperdrive limits how many connections one Worker invocation can open.
    max: 5,
    // Skips a lookup of custom Postgres types on every new connection.
    fetch_types: false,
  });
}

/**
 * What queries run on: a connection, or the transaction `begin` opened on one. `begin` on a
 * transaction makes a savepoint, so code that opens a transaction works inside another's.
 */
export type Db = postgres.ISql & Pick<postgres.TransactionSql, "begin">;

/**
 * Runs `work` in one transaction with `app.actor` set to `actorId`, which audit triggers record as
 * who made each change. A response with a server error rolls the transaction back, as a thrown error
 * would.
 */
export function asActor(sql: Db, actorId: string, work: (tx: Db) => Promise<Response>): Promise<Response> {
  return sql.begin(async (tx) => {
    await tx`select set_config('app.actor', ${actorId}, true)`;
    const response = await work(tx);
    if (response.status >= 500) await tx.rollback();
    return response;
  });
}
