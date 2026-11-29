import crypto from "node:crypto";

/** Constant-time string comparison using SHA-256 digests so lengths do not leak timing info. */
export function timingSafeSecretEqual(provided: string, expected: string): boolean {
  const a = crypto.createHash("sha256").update(provided, "utf8").digest();
  const b = crypto.createHash("sha256").update(expected, "utf8").digest();
  return crypto.timingSafeEqual(a, b);
}

/** Generates a cryptographically strong temporary password using crypto.randomInt. */
export function generateSecureTempPassword(length = 14): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#%";
  let pw = "";
  for (let i = 0; i < length; i++) {
    pw += chars[crypto.randomInt(chars.length)];
  }
  return pw;
}
