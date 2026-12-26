import {
  randomBytes,
  type ScryptOptions,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify<
  string,
  Buffer,
  number,
  ScryptOptions,
  Buffer<ArrayBuffer>
>(scrypt);

// One of the scrypt settings recommended by OWASP. It needs 32 MiB per hash.
const params = { N: 2 ** 15, r: 8, p: 3 };
const maxmem = 64 * 1024 * 1024;
const saltLength = 16;
const keyLength = 32;

/** A hash that no password matches in practice. */
const unmatchableHash = encode(randomBytes(saltLength), randomBytes(keyLength));

/** Returns the rule that the password breaks, if any. */
export function passwordProblem(password: string): string | undefined {
  return [...password].length < 12
    ? "must have at least 12 characters"
    : undefined;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(saltLength);
  const key = await scryptAsync(password, salt, keyLength, {
    ...params,
    maxmem,
  });
  return encode(salt, key);
}

/** Without a hash, does the same work and returns false, so timing reveals nothing. */
export async function verifyPassword(
  password: string,
  hash: string = unmatchableHash,
): Promise<boolean> {
  const [N, r, p, salt, key] = hash.split("$");
  if (!salt || !key) throw new Error("Malformed password hash");

  const expected = Buffer.from(key, "base64url");
  const actual = await scryptAsync(
    password,
    Buffer.from(salt, "base64url"),
    expected.length,
    { N: Number(N), r: Number(r), p: Number(p), maxmem },
  );
  return timingSafeEqual(actual, expected);
}

function encode(salt: Buffer, key: Buffer): string {
  return [
    params.N,
    params.r,
    params.p,
    salt.toString("base64url"),
    key.toString("base64url"),
  ].join("$");
}
