import { describe, it, expect } from "vitest";
import { pickInstallOwner } from "@/lib/server/auth";

describe("install owner", () => {
  const seed = { id: "u_seed", email: "Boss@Example.com", createdAt: 1 };
  const later = { id: "u_evil", email: "boss@example.com", createdAt: 2 };
  it("is the first account, not one registered later with the same email in other letters", () => {
    expect(pickInstallOwner([later, seed], "Boss@Example.com")).toBe("u_seed");
  });
  it("is nobody when the first account is gone or the seed email differs", () => {
    expect(pickInstallOwner([{ ...later, email: "x@example.com" }], "boss@example.com")).toBeNull();
    expect(pickInstallOwner([seed], undefined)).toBeNull();
    expect(pickInstallOwner([], "boss@example.com")).toBeNull();
  });
});
