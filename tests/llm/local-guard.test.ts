import { describe, expect, it } from "vitest";
import { isLocalPageOrigin, isLoopbackAddress, localRequestProblem, type GuardedRequest } from "../../scripts/local-guard.ts";

const options = { what: "The LLM bridge", maxBytes: 1000 };
const good = (over: Partial<GuardedRequest> & { headers?: GuardedRequest["headers"] } = {}): GuardedRequest => ({
  method: "POST", socket: { remoteAddress: "127.0.0.1" },
  headers: { host: "localhost:5173", origin: "http://localhost:5173", "content-type": "application/json" }, ...over,
});

describe("the shared local-only guard", () => {
  it("lets the local game page through", () => {
    expect(localRequestProblem(good(), options)).toBeNull();
    expect(localRequestProblem(good({ socket: { remoteAddress: "::1" }, headers: { host: "[::1]:5173", origin: "http://[::1]:5173", "content-type": "application/json; charset=utf-8" } }), options)).toBeNull();
    expect(localRequestProblem(good({ socket: { remoteAddress: "::ffff:127.0.0.1" } }), options)).toBeNull();
  });

  it("refuses a non-loopback address", () => {
    for (const remote of ["192.168.1.20", "10.0.0.5", "::ffff:192.168.1.20", "2001:db8::1", undefined]) {
      expect(localRequestProblem(good({ socket: { remoteAddress: remote } }), options), String(remote)).toMatchObject({ status: 403 });
    }
    expect(isLoopbackAddress("127.0.0.1")).toBe(true);
    expect(isLoopbackAddress("127.0.0.2")).toBe(false);
  });

  it("refuses a foreign or missing origin, or one that does not match the Host", () => {
    const withOrigin = (origin: string | undefined, host = "localhost:5173") =>
      localRequestProblem(good({ headers: { host, ...(origin ? { origin } : {}), "content-type": "application/json" } }), options);
    expect(withOrigin("https://evil.example")).toMatchObject({ status: 403 });
    expect(withOrigin(undefined)).toMatchObject({ status: 403 });
    expect(withOrigin("null")).toMatchObject({ status: 403 });
    expect(withOrigin("http://localhost:9999")).toMatchObject({ status: 403 }); // another local port
    // DNS rebinding: the page is evil.example, which now resolves to 127.0.0.1
    expect(withOrigin("http://evil.example:5173", "evil.example:5173")).toMatchObject({ status: 403 });
    expect(withOrigin("ftp://localhost:5173")).toMatchObject({ status: 403 });
    expect(isLocalPageOrigin("http://localhost:5173", "localhost:5173")).toBe(true);
  });

  it("refuses any method but POST", () => {
    for (const method of ["GET", "PUT", "DELETE", "OPTIONS", undefined]) {
      expect(localRequestProblem(good({ method }), options), String(method)).toMatchObject({ status: 403 });
    }
  });

  it("refuses a body that is not JSON", () => {
    for (const type of ["text/plain", "application/x-www-form-urlencoded", "multipart/form-data", ""]) {
      expect(localRequestProblem(good({ headers: { host: "localhost:5173", origin: "http://localhost:5173", "content-type": type } }), options), type).toMatchObject({ status: 415 });
    }
  });

  it("names the endpoint in its fixed message and echoes nothing from the request", () => {
    const refusal = localRequestProblem(good({ socket: { remoteAddress: "8.8.8.8" } }), options)!;
    expect(refusal.error).toBe("The LLM bridge is available only from the local game page.");
  });
});
