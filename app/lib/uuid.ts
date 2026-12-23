const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether `value` is shaped like a database ID. Postgres rejects a query comparing an ID with anything else. */
export const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
