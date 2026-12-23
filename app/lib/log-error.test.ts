import { describe, expect, test } from "vitest";

import { describeError } from "./log-error";

describe("describeError", () => {
  test("keeps the message, the driver's code and the cause", () => {
    const cause = Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:54382"), {
      code: "ECONNREFUSED",
      address: "127.0.0.1",
      port: 54382,
    });
    const error = Object.assign(new Error("connection attempt failed", { cause }), {
      code: "CONNECT_FAILED",
    });
    expect(describeError(error)).toMatchObject({
      name: "Error",
      message: "connection attempt failed",
      code: "CONNECT_FAILED",
      cause: { message: "connect ECONNREFUSED 127.0.0.1:54382", code: "ECONNREFUSED", port: 54382 },
    });
  });

  test("leaves out a query's text and parameters, and the row Postgres quotes", () => {
    const error = Object.assign(new Error("duplicate key"), {
      query: "insert into profiles (email) values ($1)",
      parameters: ["member@example.org"],
      detail: "Key (email)=(member@example.org) already exists.",
    });
    const logged = JSON.stringify(describeError(error));
    expect(logged).not.toContain("insert into profiles");
    expect(logged).not.toContain("member@example.org");
  });

  test("stops following causes after three levels", () => {
    let error: Error = new Error("root");
    for (let i = 0; i < 5; i++) error = new Error(`level ${i}`, { cause: error });
    const described = describeError(error) as { cause: { cause: { cause: { cause?: unknown } } } };
    expect(described.cause.cause.cause).toMatchObject({ message: "level 1" });
    expect(described.cause.cause.cause.cause).toBeUndefined();
  });

  test("passes other thrown values through", () => {
    expect(describeError("not an error")).toBe("not an error");
    expect(describeError(undefined)).toBeUndefined();
  });
});
