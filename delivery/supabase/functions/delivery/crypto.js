// SPDX-License-Identifier: MPL-2.0
import { Buffer } from "node:buffer";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

export const secret = () => randomBytes(32).toString("base64url");
export const digest = (value) =>
  createHash("sha256").update(value).digest("base64url");
export const matches = (a, b) =>
  !!a && !!b && timingSafeEqual(Buffer.from(digest(a)), Buffer.from(digest(b)));

export function cipher(key) {
  if (!/^[a-f0-9]{64}$/i.test(key ?? "")) {
    throw Error("Set DELIVERY_KEY to 32 random bytes in hex");
  }
  const bytes = Buffer.from(key, "hex");
  return {
    seal(label, value) {
      const nonce = randomBytes(12);
      const c = createCipheriv("aes-256-gcm", bytes, nonce);
      c.setAAD(Buffer.from(label));
      return Buffer.concat([
        nonce,
        c.update(JSON.stringify(value)),
        c.final(),
        c.getAuthTag(),
      ]).toString("base64");
    },
    open(label, box) {
      const raw = Buffer.from(box, "base64");
      const c = createDecipheriv("aes-256-gcm", bytes, raw.subarray(0, 12));
      c.setAAD(Buffer.from(label));
      c.setAuthTag(raw.subarray(-16));
      return JSON.parse(
        Buffer.concat([c.update(raw.subarray(12, -16)), c.final()]).toString(),
      );
    },
  };
}
