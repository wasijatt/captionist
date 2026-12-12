import { describe, expect, it } from "vitest";
import { encryptSecret, decryptSecret } from "../lib/auth/encryption";

describe("AES-256-GCM key encryption", () => {
  it("encrypts and decrypts API keys", () => {
    process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64url");
    const encrypted = encryptSecret("gsk_test-secret");
    expect(encrypted).not.toContain("gsk_test-secret");
    expect(decryptSecret(encrypted)).toBe("gsk_test-secret");
  });
});
