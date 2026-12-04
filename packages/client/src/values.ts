import type { WireParam, WireValue } from "./generated.ts"

/** How integers come back: `number` (the default; throws past 2^53), `bigint`, or `string`. */
export type IntMode = "number" | "bigint" | "string"

/** A decoded SQLite value. */
export type Value = null | number | bigint | string | Uint8Array

/** What you can pass as a parameter. */
export type InValue = null | undefined | boolean | number | bigint | string | Uint8Array | ArrayBuffer | Date

// Spreading a whole large blob into fromCharCode would overflow the stack,
// so the bytes go in chunks.
const CHUNK = 0x8000

function toBase64(bytes: Uint8Array): string {
  const chunks = Array.from({ length: Math.ceil(bytes.length / CHUNK) }, (_, k) => String.fromCharCode(...bytes.subarray(k * CHUNK, (k + 1) * CHUNK)))
  return btoa(chunks.join(""))
}

function fromBase64(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
}

const TWO_63 = 2 ** 63

// Half of a UTF-16 pair with no other half. The engine would store U+FFFD
// in its place.
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/

/**
 * Encodes a parameter. Integers always travel as decimal strings, so a
 * bigint keeps every bit. A JS number is an integer when it is a safe
 * integer, and a float when it has a fraction, is -0, or doesn't fit in a
 * 64-bit integer (1e21, 1e300). A whole number from 2^53 to 2^63 in size that
 * fits in 64 bits (-2^63 included) is refused: as a number it may already
 * have been rounded, so pass a bigint for an exact integer. A string with a
 * lone surrogate is refused too: UTF-8 text can't hold it.
 */
export function encodeValue(v: InValue): WireParam {
  if (v === null || v === undefined) return { type: "null" }
  switch (typeof v) {
    case "boolean":
      return { type: "integer", value: v ? "1" : "0" }
    case "bigint":
      if (v > 9223372036854775807n || v < -9223372036854775808n) {
        throw new RangeError(`${v} doesn't fit in a 64-bit integer`)
      }
      return { type: "integer", value: v.toString() }
    case "number":
      if (Number.isInteger(v) && !Object.is(v, -0) && v >= -TWO_63 && v < TWO_63) {
        if (!Number.isSafeInteger(v)) {
          throw new RangeError(`${v} isn't a safe integer; pass a bigint for an exact integer`)
        }
        return { type: "integer", value: String(v) }
      }
      if (Number.isNaN(v)) throw new RangeError("NaN can't be stored; SQLite turns it into NULL")
      if (v === Infinity) return { type: "float", value: "Infinity" }
      if (v === -Infinity) return { type: "float", value: "-Infinity" }
      return { type: "float", value: v }
    case "string":
      if (LONE_SURROGATE.test(v)) throw new RangeError("a string with a lone surrogate can't be stored: UTF-8 text has no form for it")
      return { type: "text", value: v }
  }
  if (v instanceof Uint8Array) return { type: "blob", base64: toBase64(v) }
  if (v instanceof ArrayBuffer) return { type: "blob", base64: toBase64(new Uint8Array(v)) }
  if (v instanceof Date) return { type: "text", value: v.toISOString() }
  throw new TypeError(`can't send ${Object.prototype.toString.call(v)} as a SQLite value`)
}

/** Decodes a value from the API. */
export function decodeValue(w: WireValue, intMode: IntMode): Value {
  switch (w.type) {
    case "null":
      return null
    case "integer": {
      if (intMode === "string") return w.value
      const big = BigInt(w.value)
      if (intMode === "bigint") return big
      if (big > BigInt(Number.MAX_SAFE_INTEGER) || big < BigInt(Number.MIN_SAFE_INTEGER)) {
        throw new RangeError(
          `integer ${w.value} can't be a JS number without losing precision; use intMode "bigint" or "string"`,
        )
      }
      return Number(big)
    }
    case "float":
      if (w.value === "Infinity") return Infinity
      if (w.value === "-Infinity") return -Infinity
      return w.value
    case "text":
      return w.value
    case "blob":
      return fromBase64(w.base64)
  }
}
