/*
 * This oracle owns the SDK's promise that a parameter comes back from SQLite as
 * the value and storage class the value table in `docs/reference/sdk.md`
 * names, in every `intMode`, that a value the table refuses throws before
 * anything is written, and that a `Result` carries its rows, names and counts
 * as the Result table says. It owns `encodeValue`, `decodeValue`, and the
 * statement, body and result code in `client.ts`.
 *
 * ```ts
 * await db.query("INSERT INTO t VALUES (?)", [-0]) // → reads back -0, typeof real
 * await db.query("INSERT INTO t VALUES (?)", [2 ** 60]) // → RangeError, nothing written
 * await db.query("INSERT INTO t VALUES (?)", [new Map()]) // → TypeError naming [object Map]
 * (await db.query('SELECT 1 AS "__proto__"')).rows[0] // → own key __proto__ holding 1
 * (await db.query("INSERT INTO t VALUES (1), (2)")).lastInsertRowid // → 2n, rowsAffected 2
 * ```
 *
 * `encodeValue(-0)` returns `{ type: "float", value: -0 }`, which looks right,
 * yet `JSON.stringify` writes that number as `0`, so the row would hold
 * positive zero. A check on the encoded parameter alone, or on `typeof(x)`
 * alone, passes. Only reading the value back, with its sign, shows the loss.
 *
 * Three parts decide what a caller sees. The encoding picks a storage class
 * for each JS value. The body is the JSON text that carries it to the engine.
 * The decoding turns each result back into JS values, by `intMode`, and
 * builds the row objects from them and the column names.
 *
 * The laws:
 *
 * Parameter round trip. For every value the table accepts (null, undefined,
 * a boolean, a number that isn't NaN and is a safe integer, has a fraction or
 * doesn't fit in a 64-bit integer, a bigint that fits in 64 bits, a string
 * with no lone surrogate, a valid Date, or a Uint8Array, a view of one, or an
 * ArrayBuffer), writing it to an untyped column and reading it back gives
 * the table's SQLite type and the same value: booleans as the integers 1 and
 * 0, safe whole numbers as integers, every other number as the same number
 * (the sign of zero included), a Date as its ISO string, and bytes as the
 * same bytes. An integer reads back as a bigint with `intMode: "bigint"`, as
 * its decimal digits with `"string"`, and as a number with `"number"`, where
 * an integer outside the safe range (past 2^53 - 1 in size) makes the read
 * throw a `RangeError` instead.
 *
 * Refused parameters. For every statement with one refused value among
 * accepted ones, the call throws before any request is sent and the table
 * stays empty: a `RangeError` for NaN, an invalid Date, a whole number that
 * fits in a 64-bit integer but isn't safe (2^53 up to 2^63 in size, -2^63
 * included), a bigint past 64 bits, a string with a lone surrogate (half of
 * a UTF-16 pair, which UTF-8 cannot hold), or `-0` on a runtime without
 * `JSON.rawJSON`; a `TypeError` naming the value's kind, such as
 * `[object Map]`, for a value of a type the table doesn't list.
 *
 * Rows by column name. For every list of column names and rows of values,
 * `columns` lists the names in order, `values` holds every row's values in
 * column order, and each row object has one own key per distinct name,
 * holding the value of the last column with that name, NULL as `null`. A
 * name such as `__proto__` is a key like any other.
 *
 * Result fields. For every statement, `rowsAffected` is the number of rows
 * the statement changed with an INSERT, UPDATE or DELETE and 0 otherwise,
 * `lastInsertRowid` is the rowid of the last row the statement inserted, past
 * 2^53 too, and 0n otherwise, and `columnTypes` lists each result column's
 * declared type, `""` for an expression.
 *
 * How the oracle knows: the model reads only the generated values, names and
 * declared types. The driver runs each history against its own lumbungd, in
 * a fresh table, and records the decoded values with their `typeof()`, the
 * error a refused call throws, the row count after it, the row object's own
 * entries, and each statement's counts and column types. The check compares
 * each with the model.
 *
 * Limits. TEXT that holds bytes that are not UTF-8, written by SQL rather
 * than as a parameter, reads back with U+FFFD in their place: this oracle
 * sends only parameters. A whole-number REAL reads back as a JS number and
 * goes in again as an INTEGER: the SDK has no way to mark a whole number as
 * a float.
 */
import { randomUUID } from "node:crypto"
import { request as httpRequest } from "node:http"

import { differs, oracleProperty, pass, violation, type Observation } from "@tanstack/oracles"
import fc from "fast-check"
import { afterAll, inject } from "vitest"

import { createClient, type IntMode, type InValue } from "../src/index.ts"
import { startEngine } from "./engine.ts"

// Its own lumbungd, not the shared one from test/setup.ts: the gap check runs
// this file again for each mutant, after the shared engine has stopped.
const engine = await startEngine(process.env.LUMBUNG_BIN ?? inject("bin"), { LUMBUNG_RATE_LIMIT: "100000", LUMBUNG_RATE_BURST: "100000" })
afterAll(engine.stop)
const { url, token } = engine

// The gap check reruns this file in workers where Node's global fetch has
// lost its dispatcher (undici's `assert(dispatcher)` fails), so the clients
// get a fetch over node:http. The SDK builds the request the same way.
const httpFetch = ((input: URL | string, init: RequestInit = {}) =>
  new Promise<Response>((resolve, reject) => {
    const req = httpRequest(input, { method: init.method ?? "GET", headers: init.headers as Record<string, string> }, (res) => {
      const chunks: Buffer[] = []
      res.on("data", (c: Buffer) => chunks.push(c))
      res.on("end", () => {
        const status = res.statusCode ?? 0
        const headers = Object.entries(res.headers).flatMap(([k, v]): [string, string][] => (v === undefined ? [] : [[k, String(v)]]))
        resolve(new Response(status === 204 ? null : Buffer.concat(chunks), { status, headers }))
      })
      res.on("error", reject)
    })
    req.on("error", reject)
    req.end(typeof init.body === "string" ? init.body : undefined)
  })) as typeof fetch

const dbName = `oracle-${randomUUID().slice(0, 8)}`
// Made over raw HTTP, so a mutant in the owned body code fails a law, not the setup.
const made = await httpFetch(`${url}/v1/databases`, {
  method: "POST",
  headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
  body: JSON.stringify({ name: dbName }),
})
if (!made.ok) throw new Error(`creating ${dbName} answered ${made.status}: ${await made.text()}`)
// Every request the clients send, so a refused call can be shown to send none.
let requests = 0
const countingFetch = ((input: URL | string, init?: RequestInit) => {
  requests++
  return httpFetch(input, init)
}) as typeof fetch
const clients = {
  bigint: createClient({ url, token, database: dbName, intMode: "bigint", fetch: countingFetch }),
  number: createClient({ url, token, database: dbName, intMode: "number", fetch: countingFetch }),
  string: createClient({ url, token, database: dbName, intMode: "string", fetch: countingFetch }),
}
const db = clients.bigint

let tables = 0
const freshTable = () => `h${tables++}`

// ---- Histories

// A parameter as plain data, so every history can be shrunk and taken back.
// `resolve` turns it into the JS value a caller passes.
type Param =
  | { kind: "null" }
  | { kind: "undefined" }
  | { kind: "boolean"; b: boolean }
  | { kind: "number"; x: number }
  | { kind: "bigint"; n: bigint }
  | { kind: "text"; s: string }
  | { kind: "date"; ms: number }
  | { kind: "blob"; bytes: number[]; offset: number; buffer: boolean }
  | { kind: "arraybuffer"; bytes: number[] }
  | { kind: "large blob"; length: number; salt: number }

const TWO_53 = 2 ** 53
const TWO_63 = 2 ** 63
const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER)
const bytes = fc.array(fc.nat({ max: 255 }), { maxLength: 8 })

// Blob lengths around 32 KiB and 64 KiB, where an encoder that works in
// chunks crosses a chunk edge, and well past both.
const largeLength = fc.oneof(fc.integer({ min: 32766, max: 32770 }), fc.integer({ min: 65535, max: 65537 }), fc.integer({ min: 100000, max: 100002 }))
const largeBytes = (length: number, salt: number) => Array.from({ length }, (_, i) => (i * 31 + salt) & 255)

// Accepted numbers are those under 2^53 in size, and whole numbers that
// don't fit in a 64-bit integer (2^63 and up, below -2^63). Every double
// from 2^53 up is whole; the ones that fit in 64 bits are refused.
const acceptedNumber = fc.oneof(
  fc.double({ noNaN: true, min: -TWO_53, max: TWO_53, minExcluded: true, maxExcluded: true }),
  fc.integer(),
  fc.double({ noNaN: true, min: TWO_63 }),
  fc.double({ noNaN: true, max: -TWO_63, maxExcluded: true }),
)

// Integers near 2^53, where intMode "number" stops, as often as anywhere else.
const int64 = fc.oneof(
  fc.bigInt({ min: -(2n ** 63n), max: 2n ** 63n - 1n }),
  fc.bigInt({ min: -MAX_SAFE - 2n, max: -MAX_SAFE + 2n }),
  fc.bigInt({ min: MAX_SAFE - 2n, max: MAX_SAFE + 2n }),
)

const param: fc.Arbitrary<Param> = fc.oneof(
  fc.record({ kind: fc.constant("null" as const) }),
  fc.record({ kind: fc.constant("undefined" as const) }),
  fc.record({ kind: fc.constant("boolean" as const), b: fc.boolean() }),
  fc.record({ kind: fc.constant("number" as const), x: acceptedNumber }),
  fc.record({ kind: fc.constant("bigint" as const), n: int64 }),
  fc.record({ kind: fc.constant("text" as const), s: fc.string({ unit: "binary", maxLength: 8 }) }),
  fc.record({ kind: fc.constant("date" as const), ms: fc.integer({ min: -8.64e15, max: 8.64e15 }) }),
  // offset: the bytes are a view that starts this far into a larger buffer;
  // buffer: a Node Buffer, which is a Uint8Array.
  fc.record({ kind: fc.constant("blob" as const), bytes, offset: fc.nat({ max: 3 }), buffer: fc.boolean() }),
  fc.record({ kind: fc.constant("arraybuffer" as const), bytes }),
  fc.record({ kind: fc.constant("large blob" as const), length: largeLength, salt: fc.nat({ max: 255 }) }),
)

const MAX_PARAMS = 6
// How the statement is passed: `query(sql, [args])`, `query(sql, { p0, p1, ... })`
// with :p0, :p1 placeholders, `query({ sql, args })`, or alone in a `batch`.
type Form = "positional" | "named" | "object" | "batch"
const form: fc.Arbitrary<Form> = fc.constantFrom("positional", "named", "object", "batch")
const intMode: fc.Arbitrary<IntMode> = fc.constantFrom("bigint", "number", "string")
type RoundTrip = { params: Param[]; form: Form; intMode: IntMode }
const roundTrip: fc.Arbitrary<RoundTrip> = fc.record({ params: fc.array(param, { minLength: 1, maxLength: MAX_PARAMS }), form, intMode })

function toInValue(p: Param): InValue {
  switch (p.kind) {
    case "null":
      return null
    case "undefined":
      return undefined
    case "boolean":
      return p.b
    case "number":
      return p.x
    case "bigint":
      return p.n
    case "text":
      return p.s
    case "date":
      return new Date(p.ms)
    case "blob": {
      const whole = new Uint8Array([...Array.from({ length: p.offset }, () => 0xee), ...p.bytes, 0xee])
      const view = whole.subarray(p.offset, p.offset + p.bytes.length)
      return p.buffer ? Buffer.from(view.buffer, view.byteOffset, view.length) : view
    }
    case "arraybuffer":
      return new Uint8Array(p.bytes).buffer
    case "large blob":
      return new Uint8Array(largeBytes(p.length, p.salt))
  }
}

// ---- Model

type Cell = { type: "null" | "integer" | "real" | "text" | "blob"; value: null | bigint | number | string | number[] }

// The value table in docs/reference/sdk.md ("Values"), read from the caller's
// side: the SQLite type a value is stored as, and the integer it holds.
function storedCell(p: Param): Cell {
  switch (p.kind) {
    case "null":
    case "undefined":
      return { type: "null", value: null }
    case "boolean":
      return { type: "integer", value: p.b ? 1n : 0n }
    case "number":
      // INTEGER takes safe integers; REAL takes a fraction, -0, Infinity, or a
      // whole number too big for 64-bit integers.
      return Number.isSafeInteger(p.x) && !Object.is(p.x, -0) ? { type: "integer", value: BigInt(p.x) } : { type: "real", value: p.x }
    case "bigint":
      return { type: "integer", value: p.n }
    case "text":
      return { type: "text", value: p.s }
    case "date":
      return { type: "text", value: new Date(p.ms).toISOString() }
    case "blob":
    case "arraybuffer":
      return { type: "blob", value: p.bytes }
    case "large blob":
      return { type: "blob", value: largeBytes(p.length, p.salt) }
  }
}

// How an INTEGER comes back, per the intMode row of the client options table
// in docs/reference/sdk.md: "number" refuses anything past 2^53 - 1 in size.
// Undefined is a read that throws a RangeError.
function readInteger(n: bigint, mode: IntMode): bigint | number | string | undefined {
  if (mode === "bigint") return n
  if (mode === "string") return n.toString()
  return n > MAX_SAFE || n < -MAX_SAFE ? undefined : Number(n)
}

function expectedRoundTrip(params: Param[], mode: IntMode): Observation[] {
  const cells = params.map(storedCell).map((c) => (c.type === "integer" ? { ...c, value: readInteger(c.value as bigint, mode) } : c))
  const read = cells.some((c) => c.value === undefined)
    ? { checkpoint: "read error", value: "RangeError" }
    : { checkpoint: "rows", value: [cells] }
  return [{ checkpoint: "insert", value: { rejected: false } }, read]
}

// ---- Driver helpers

function cellOf(value: unknown, type: unknown): Cell {
  return { type: type as Cell["type"], value: value instanceof Uint8Array ? Array.from(value) : (value as Cell["value"]) }
}

const errorName = (err: unknown) => (err instanceof Error ? err.name : "non-error")
const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err))

// Runs `f` with JSON.rawJSON removed, the way a runtime without it looks.
async function withoutRawJSON<T>(f: () => Promise<T>): Promise<T> {
  const json = JSON as unknown as { rawJSON?: unknown }
  const saved = json.rawJSON
  delete json.rawJSON
  try {
    return await f()
  } finally {
    json.rawJSON = saved
  }
}

type InsertOptions = { form: Form; intMode?: IntMode; noRawJSON?: boolean; countRequests?: boolean }

async function insertAndRead(values: InValue[], o: InsertOptions, observe: (checkpoint: string, value: unknown) => void) {
  const c = clients[o.intMode ?? "bigint"]
  const q = async (sql: string, args?: InValue[]) => {
    if (o.form === "object") return c.query(args === undefined ? { sql } : { sql, args })
    if (o.form === "batch") return (await c.batch([args === undefined ? sql : { sql, args }]))[0]!
    return c.query(sql, args)
  }
  const table = freshTable()
  const cols = values.map((_, i) => `c${i}`)
  try {
    await q(`CREATE TABLE ${table}(${cols.join(", ")})`)
  } catch (err) {
    observe("setup error", { name: errorName(err), message: errorMessage(err) })
    return
  }
  const insert = () =>
    o.form === "named"
      ? c.query(`INSERT INTO ${table} VALUES (${cols.map((_, i) => `:p${i}`).join(", ")})`, Object.fromEntries(values.map((v, i) => [`p${i}`, v])))
      : q(`INSERT INTO ${table} VALUES (${cols.map(() => "?").join(", ")})`, values)
  const before = requests
  try {
    await (o.noRawJSON ? withoutRawJSON(insert) : insert())
    observe("insert", { rejected: false })
  } catch (err) {
    observe("insert", { rejected: true, name: errorName(err), message: errorMessage(err) })
  }
  if (o.countRequests) observe("requests", requests - before)
  try {
    const r = await q(`SELECT ${cols.map((col) => `${col}, typeof(${col})`).join(", ")} FROM ${table}`)
    observe(
      "rows",
      r.values.map((row) => cols.map((_, i) => cellOf(row[2 * i], row[2 * i + 1]))),
    )
  } catch (err) {
    observe("read error", errorName(err))
  }
}

const reachOf = (h: RoundTrip) => {
  const out = new Set<string>()
  if (h.form === "object") out.add("statement object")
  if (h.form === "batch") out.add("batch")
  for (const p of h.params) {
    const cell = storedCell(p)
    if (cell.type === "integer") {
      const n = cell.value as bigint
      if (h.intMode === "string") out.add("integer read as string")
      if (h.intMode === "number" && (n > MAX_SAFE || n < -MAX_SAFE)) out.add("unsafe integer read as number")
      if (h.intMode === "number" && (n === MAX_SAFE || n === -MAX_SAFE)) out.add("safe edge read as number")
    }
    if (h.form === "named" && (p.kind === "null" || p.kind === "undefined")) out.add("named null")
    if (p.kind === "bigint" && (p.n === 2n ** 63n - 1n || p.n === -(2n ** 63n))) out.add("int64 edge")
    if (p.kind === "number" && Math.abs(p.x) === TWO_63) out.add("float at 2^63")
    if (p.kind === "number" && Object.is(p.x, -0)) out.add("negative zero")
    if (p.kind === "number" && p.x === -Infinity) out.add("infinity")
    if (p.kind === "number" && p.x === Infinity) out.add("positive infinity")
    if (p.kind === "number" && Number.isInteger(p.x) && Math.abs(p.x) >= TWO_63) out.add("whole float past 2^63")
    if (p.kind === "bigint" && (p.n > MAX_SAFE || p.n < -MAX_SAFE)) out.add("integer past 2^53")
    if (p.kind === "text" && p.s.length > 0) out.add("text")
    if (p.kind === "blob" || p.kind === "arraybuffer" || p.kind === "large blob") out.add("blob")
    if (p.kind === "blob" && p.offset > 0) out.add("blob view")
    if (p.kind === "blob" && p.buffer) out.add("Buffer")
    if (p.kind === "large blob") out.add("large blob")
    if (h.form === "named" && p.kind === "undefined") out.add("named undefined")
  }
  return out
}

const withLast = (g: RoundTrip, p: Param, change: Partial<RoundTrip> = {}): RoundTrip => ({
  ...g,
  params: [...g.params.slice(0, MAX_PARAMS - 1), p],
  ...change,
})

// ---- Law: parameter round trip

oracleProperty<RoundTrip, Observation[], RoundTrip & { values: InValue[] }>({
  id: "values/parameter-round-trip",
  owns: ["src/values.ts#encodeValue", "src/values.ts#decodeValue", "src/client.ts#statementBody", "src/client.ts#toStatement", "src/client.ts#keepNegativeZero", "src/client.ts#toResult"],
  law: {
    statement:
      "For every value the SDK's value table accepts, writing it as a parameter to an untyped column and reading it back gives the table's SQLite type and the same value: booleans as the integers 1 and 0, safe whole numbers as integers, every other number as the same number with the sign of zero kept, a valid Date as its ISO string, and the bytes of a Uint8Array, a view of one, or an ArrayBuffer as the same bytes. An integer reads back as a bigint with intMode bigint, as its decimal digits with string, and as a number with number, where an integer past 2^53 - 1 in size makes the read throw a RangeError.",
    authority:
      "docs/reference/sdk.md, Values: REAL accepts a number with a fraction, -0, Infinity, or a whole number too big for 64-bit integers; sdk.md client options: intMode number throws a RangeError for an integer past 2^53 - 1 instead of rounding it; docs/reference/value-encoding.md: values travel without losing precision or type; packages/client/src/values.ts encodeValue JSDoc. Decision by Zakiego (GitHub zakiego), 2026-12-04: intMode is part of this law.",
    limits:
      "Only untyped columns are written, so column affinity is not varied. Up to six parameters per statement, passed positionally, by name, in a statement object, or alone in a batch. A batch of several statements is not driven.",
  },
  histories: {
    arbitrary: roundTrip,
    runs: 25,
    fixedSeeds: [1],
    states: [
      "negative zero",
      "infinity",
      "positive infinity",
      "whole float past 2^63",
      "integer past 2^53",
      "text",
      "blob",
      "named null",
      "int64 edge",
      "float at 2^63",
      "statement object",
      "batch",
      "integer read as string",
      "unsafe integer read as number",
      "safe edge read as number",
      "blob view",
      "Buffer",
      "large blob",
      "named undefined",
    ],
    constructed: [
      { name: "negative zero", enters: ["negative zero"], build: (g) => withLast(g, { kind: "number", x: -0 }) },
      { name: "infinity", enters: ["infinity"], build: (g) => withLast(g, { kind: "number", x: -Infinity }) },
      { name: "positive infinity", enters: ["positive infinity"], build: (g) => withLast(g, { kind: "number", x: Infinity }) },
      { name: "whole float past 2^63", enters: ["whole float past 2^63"], build: (g) => withLast(g, { kind: "number", x: 1e21 }) },
      { name: "integer past 2^53", enters: ["integer past 2^53"], build: (g) => withLast(g, { kind: "bigint", n: 2n ** 53n + 1n }) },
      { name: "text", enters: ["text"], build: (g) => withLast(g, { kind: "text", s: "h\u0000é😀" }) },
      { name: "blob", enters: ["blob"], build: (g) => withLast(g, { kind: "blob", bytes: [0, 1, 255], offset: 0, buffer: false }) },
      { name: "blob view", enters: ["blob", "blob view"], build: (g) => withLast(g, { kind: "blob", bytes: [1, 2], offset: 2, buffer: false }) },
      { name: "Buffer", enters: ["blob", "Buffer"], build: (g) => withLast(g, { kind: "blob", bytes: [7, 8, 9], offset: 1, buffer: true }) },
      { name: "large blob", enters: ["blob", "large blob"], build: (g) => withLast(g, { kind: "large blob", length: 65537, salt: 5 }) },
      { name: "named undefined", enters: ["named undefined", "named null"], build: (g) => withLast(g, { kind: "undefined" }, { form: "named" }) },
      // A positional undefined serializes as null either way; a named one only when it is sent as a value.
      { name: "named null", enters: ["named null"], build: (g) => withLast(g, { kind: "null" }, { form: "named" }) },
      { name: "int64 max", enters: ["int64 edge"], build: (g) => withLast(g, { kind: "bigint", n: 2n ** 63n - 1n }) },
      { name: "int64 min", enters: ["int64 edge"], build: (g) => withLast(g, { kind: "bigint", n: -(2n ** 63n) }) },
      { name: "float at 2^63", enters: ["float at 2^63"], build: (g) => withLast(g, { kind: "number", x: TWO_63 }) },
      { name: "statement object", enters: ["statement object"], build: (g) => ({ ...g, form: "object" }) },
      { name: "batch", enters: ["batch"], build: (g) => ({ ...g, form: "batch" }) },
      { name: "integer read as string", enters: ["integer read as string"], build: (g) => withLast(g, { kind: "bigint", n: 2n ** 63n - 1n }, { intMode: "string" }) },
      { name: "2^53 read as number", enters: ["unsafe integer read as number", "integer past 2^53"], build: (g) => withLast(g, { kind: "bigint", n: MAX_SAFE + 1n }, { intMode: "number" }) },
      { name: "-2^53 read as number", enters: ["unsafe integer read as number", "integer past 2^53"], build: (g) => withLast(g, { kind: "bigint", n: -MAX_SAFE - 1n }, { intMode: "number" }) },
      { name: "max safe read as number", enters: ["safe edge read as number"], build: (g) => withLast(g, { kind: "bigint", n: MAX_SAFE }, { intMode: "number" }) },
      { name: "min safe read as number", enters: ["safe edge read as number"], build: (g) => withLast(g, { kind: "bigint", n: -MAX_SAFE }, { intMode: "number" }) },
    ],
  },
  resolve: (h) => ({ ...h, values: h.params.map(toInValue) }),
  reached: (plan) => reachOf(plan),
  model: (plan) => expectedRoundTrip(plan.params, plan.intMode),
  driver: (plan, observe) => insertAndRead(plan.values, plan, observe),
  check: (_plan, observations, expected) =>
    differs("trace", "parameter round trip", observations, expected, "a parameter came back with another type or value") ?? pass,
  calibrations: [
    {
      name: "a blob read back as text",
      law: "parameter round trip",
      history: { constructed: "blob" },
      corrupt: (trace) =>
        trace.map((o) => {
          if (o.checkpoint !== "rows") return o
          const rows = o.value as Cell[][]
          return { ...o, value: rows.map((row) => row.map((c, i) => (i === row.length - 1 ? { type: "text", value: "AAH/" } : c))) }
        }),
    },
    {
      name: "-0 read back as 0",
      law: "parameter round trip",
      history: { constructed: "negative zero" },
      corrupt: (trace) =>
        trace.map((o) => {
          if (o.checkpoint !== "rows") return o
          const rows = o.value as Cell[][]
          return { ...o, value: rows.map((row) => row.map((c) => (Object.is(c.value, -0) ? { ...c, value: 0 } : c))) }
        }),
    },
    {
      name: "2^53 read as a number instead of refused",
      law: "parameter round trip",
      history: { constructed: "2^53 read as number" },
      corrupt: (trace) =>
        trace.map((o) => (o.checkpoint === "read error" ? { checkpoint: "rows", value: [[{ type: "integer", value: TWO_53 }]] } : o)),
    },
  ],
})

// ---- Law: refused parameters

// A value of a type the table doesn't list, and the kind its TypeError names.
const UNSUPPORTED = {
  object: "[object Object]",
  "date-like object": "[object Object]",
  map: "[object Map]",
  array: "[object Array]",
  function: "[object Function]",
  symbol: "[object Symbol]",
  regexp: "[object RegExp]",
  int8array: "[object Int8Array]",
  uint16array: "[object Uint16Array]",
  dataview: "[object DataView]",
} as const
type Unsupported = keyof typeof UNSUPPORTED

type Refused =
  | { kind: "nan" }
  | { kind: "unsafe whole number"; x: number }
  | { kind: "bigint past 64 bits"; n: bigint }
  | { kind: "lone surrogate"; prefix: string; unit: number; suffix: string }
  | { kind: "negative zero without JSON.rawJSON" }
  | { kind: "invalid date" }
  | { kind: "unsupported"; what: Unsupported }

type RefusedHistory = { before: Param[]; bad: Refused; after: Param[]; form: Form }

const refused: fc.Arbitrary<Refused> = fc.oneof(
  fc.record({ kind: fc.constant("nan" as const) }),
  fc.record({
    kind: fc.constant("unsafe whole number" as const),
    x: fc.oneof(
      fc.double({ noNaN: true, min: TWO_53, max: TWO_63, maxExcluded: true }),
      fc.double({ noNaN: true, min: -TWO_63, max: -TWO_53 }),
    ),
  }),
  fc.record({
    kind: fc.constant("bigint past 64 bits" as const),
    n: fc.oneof(fc.bigInt({ min: 2n ** 63n, max: 2n ** 80n }), fc.bigInt({ min: -(2n ** 80n), max: -(2n ** 63n) - 1n })),
  }),
  // A well-formed prefix and suffix can't pair with the unit: the prefix ends
  // on a whole character, and the suffix can't start with a low surrogate.
  fc.record({
    kind: fc.constant("lone surrogate" as const),
    prefix: fc.string({ unit: "binary", maxLength: 3 }),
    unit: fc.integer({ min: 0xd800, max: 0xdfff }),
    suffix: fc.string({ unit: "binary", maxLength: 3 }),
  }),
  fc.record({ kind: fc.constant("negative zero without JSON.rawJSON" as const) }),
  fc.record({ kind: fc.constant("invalid date" as const) }),
  fc.record({ kind: fc.constant("unsupported" as const), what: fc.constantFrom(...(Object.keys(UNSUPPORTED) as Unsupported[])) }),
)

const refusedHistory: fc.Arbitrary<RefusedHistory> = fc.record({
  before: fc.array(param, { maxLength: 2 }),
  bad: refused,
  after: fc.array(param, { maxLength: 2 }),
  form,
})

function toRefusedValue(r: Refused): InValue {
  switch (r.kind) {
    case "nan":
      return NaN
    case "unsafe whole number":
      return r.x
    case "bigint past 64 bits":
      return r.n
    case "lone surrogate":
      return r.prefix + String.fromCharCode(r.unit) + r.suffix
    case "negative zero without JSON.rawJSON":
      return -0
    case "invalid date":
      return new Date(NaN)
    case "unsupported":
      return unsupportedValue(r.what) as InValue
  }
}

function unsupportedValue(what: Unsupported): unknown {
  switch (what) {
    case "object":
      return { a: 1 }
    case "date-like object":
      // Answers toISOString like a Date, but isn't one.
      return { toISOString: () => "2026-01-01T00:00:00.000Z" }
    case "map":
      return new Map([["a", 1]])
    case "array":
      return [1]
    case "function":
      return () => 1
    case "symbol":
      return Symbol("s")
    case "regexp":
      return /a/
    case "int8array":
      return new Int8Array([1, -1])
    case "uint16array":
      return new Uint16Array([1, 65535])
    case "dataview":
      return new DataView(new ArrayBuffer(2))
  }
}

// What the call throws, from docs/reference/sdk.md (Values, Errors).
const refusal = (r: Refused) =>
  r.kind === "unsupported" ? { rejected: true, name: "TypeError", names: UNSUPPORTED[r.what] } : { rejected: true, name: "RangeError" }

const withBad = (g: RefusedHistory, bad: Refused): RefusedHistory => ({ ...g, bad })

oracleProperty<RefusedHistory, Observation[], { history: RefusedHistory; values: InValue[] }>({
  id: "values/refused-parameters",
  owns: ["src/values.ts#encodeValue", "src/values.ts#decodeValue", "src/client.ts#statementBody", "src/client.ts#toStatement", "src/client.ts#keepNegativeZero", "src/client.ts#toResult"],
  law: {
    statement:
      "For every statement with one refused value among accepted ones, the call throws before any request is sent and the table stays empty: a RangeError for NaN, an invalid Date, a whole number that fits in a 64-bit integer but isn't safe (2^53 up to 2^63 in size, -2^63 included), a bigint past 64 bits, a string with a lone surrogate, or -0 on a runtime without JSON.rawJSON, and a TypeError whose message names the value's kind (such as [object Map]) for a value of a type the table doesn't list.",
    authority:
      "docs/reference/sdk.md, Values and Errors: a whole JS number between 2^53 and 2^63 is refused with a RangeError, and bad arguments throw a TypeError or a RangeError before any request is sent; packages/client/src/values.ts encodeValue (NaN, bigints past 64 bits). Decision by Zakiego (GitHub zakiego), 2026-12-04: a string with a lone surrogate is refused with a RangeError instead of being stored with U+FFFD in its place; -0 on a runtime without JSON.rawJSON is refused with a RangeError; the TypeError names the value's kind; -2^63 as a JS number is refused like the rest of 2^53 to 2^63, since it fits in a 64-bit integer; NaN, an invalid Date and a bigint past 64 bits throw a RangeError (now in sdk.md, Values).",
    limits:
      "Parameters go through query (positional, named, or a statement object) or a one-statement batch; a batch of several statements is not driven. A runtime without JSON.rawJSON is simulated by removing it for the one call.",
  },
  histories: {
    arbitrary: refusedHistory,
    runs: 25,
    fixedSeeds: [1],
    states: ["nan", "unsafe whole number", "-2^63", "bigint past 64 bits", "high lone surrogate", "low lone surrogate", "negative zero without JSON.rawJSON", "invalid date", "unsupported", "date-like object", "typed array"],
    constructed: [
      { name: "nan", enters: ["nan"], build: (g) => withBad(g, { kind: "nan" }) },
      { name: "unsafe whole number", enters: ["unsafe whole number"], build: (g) => withBad(g, { kind: "unsafe whole number", x: -TWO_53 }) },
      { name: "-2^63", enters: ["unsafe whole number", "-2^63"], build: (g) => withBad(g, { kind: "unsafe whole number", x: -TWO_63 }) },
      { name: "invalid date", enters: ["invalid date"], build: (g) => withBad(g, { kind: "invalid date" }) },
      { name: "Int8Array", enters: ["unsupported", "typed array"], build: (g) => withBad(g, { kind: "unsupported", what: "int8array" }) },
      { name: "bigint past 64 bits", enters: ["bigint past 64 bits"], build: (g) => withBad(g, { kind: "bigint past 64 bits", n: 2n ** 63n }) },
      { name: "high lone surrogate", enters: ["high lone surrogate"], build: (g) => withBad(g, { kind: "lone surrogate", prefix: "a", unit: 0xd83d, suffix: "" }) },
      { name: "low lone surrogate", enters: ["low lone surrogate"], build: (g) => withBad(g, { kind: "lone surrogate", prefix: "", unit: 0xdfff, suffix: "b" }) },
      { name: "negative zero without JSON.rawJSON", enters: ["negative zero without JSON.rawJSON"], build: (g) => withBad(g, { kind: "negative zero without JSON.rawJSON" }) },
      { name: "map", enters: ["unsupported"], build: (g) => withBad(g, { kind: "unsupported", what: "map" }) },
      { name: "date-like object", enters: ["unsupported", "date-like object"], build: (g) => withBad(g, { kind: "unsupported", what: "date-like object" }) },
    ],
  },
  resolve: (h) => ({ history: h, values: [...h.before.map(toInValue), toRefusedValue(h.bad), ...h.after.map(toInValue)] }),
  reached: ({ history: { bad } }) => {
    if (bad.kind === "lone surrogate") return [bad.unit < 0xdc00 ? "high lone surrogate" : "low lone surrogate"]
    if (bad.kind === "unsupported") {
      if (bad.what === "date-like object") return ["unsupported", "date-like object"]
      return ["int8array", "uint16array", "dataview"].includes(bad.what) ? ["unsupported", "typed array"] : ["unsupported"]
    }
    if (bad.kind === "unsafe whole number" && bad.x === -TWO_63) return ["unsafe whole number", "-2^63"]
    return [bad.kind]
  },
  model: (plan) => [
    { checkpoint: "insert", value: refusal(plan.history.bad) },
    { checkpoint: "requests", value: 0 },
    { checkpoint: "rows", value: [] },
  ],
  driver: (plan, observe) =>
    insertAndRead(plan.values, { form: plan.history.form, noRawJSON: plan.history.bad.kind === "negative zero without JSON.rawJSON", countRequests: true }, observe),
  check: (_plan, observations, expected) => {
    // The message is free text; the law asks only that a TypeError's names the kind.
    const owed = expected[0]!.value as { names?: string }
    const shape = observations.map((o) => {
      if (o.checkpoint !== "insert") return o
      const v = o.value as { rejected: boolean; name?: string; message?: string }
      const seen = { rejected: v.rejected, name: v.name }
      return { ...o, value: owed.names !== undefined && v.message?.includes(owed.names) ? { ...seen, names: owed.names } : seen }
    })
    return differs("trace", "refused parameters", shape, expected, "a refused parameter was sent, a request went out, or the call threw the wrong error") ?? pass
  },
  calibrations: [
    {
      name: "NaN stored as NULL",
      law: "refused parameters",
      history: { constructed: "nan" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "insert" ? { ...o, value: { rejected: false } } : o.checkpoint === "rows" ? { ...o, value: [[{ type: "null", value: null }]] } : o,
        ),
    },
    {
      name: "refused after the request went out",
      law: "refused parameters",
      history: { constructed: "nan" },
      corrupt: (trace) => trace.map((o) => (o.checkpoint === "requests" ? { ...o, value: 1 } : o)),
    },
    {
      name: "a Map refused without naming it",
      law: "refused parameters",
      history: { constructed: "map" },
      corrupt: (trace) =>
        trace.map((o) => (o.checkpoint === "insert" ? { ...o, value: { rejected: true, name: "TypeError", message: "can't send undefined as a SQLite value" } } : o)),
    },
  ],
})

// ---- Law: rows by column name

// A cell value as data: NULL, a small integer, or text.
type RowCell = null | number | string
type RowsHistory = { names: string[]; rows: RowCell[][] }
const MAX_NAMES = 6
const MAX_ROWS = 3
const rowCell: fc.Arbitrary<RowCell> = fc.oneof(fc.constant(null), fc.integer({ min: -3, max: 3 }), fc.constantFrom("", "x"))
const columnName = fc.oneof(
  fc.constantFrom("a", "id", "__proto__", "constructor", "toString", "valueOf", "hasOwnProperty"),
  fc.string({ unit: fc.constantFrom("a", "b", "_", '"', "é", "😀", " "), minLength: 1, maxLength: 3 }),
)
// Each row has a value for every name; extra values are ignored and missing
// ones are NULL, so any two arrays make a legal history.
const rowsHistory: fc.Arbitrary<RowsHistory> = fc.record({
  names: fc.array(columnName, { minLength: 1, maxLength: MAX_NAMES }),
  rows: fc.array(fc.array(rowCell, { maxLength: MAX_NAMES }), { minLength: 1, maxLength: MAX_ROWS }),
})
const withName = (g: RowsHistory, name: string): RowsHistory => ({ ...g, names: [...g.names.slice(0, MAX_NAMES - 1), name] })
const cellsOf = (h: RowsHistory): RowCell[][] => h.rows.map((row) => h.names.map((_, i) => row[i] ?? null))
const sqlValue = (c: RowCell): bigint | string | null => (typeof c === "number" ? BigInt(c) : c)

type RowsView = { columns: string[]; values: unknown[][]; entries: [string, unknown][][] }
const byKey = (a: [string, unknown], b: [string, unknown]) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)

oracleProperty<RowsHistory, RowsView>({
  id: "values/rows-by-column-name",
  owns: ["src/values.ts#encodeValue", "src/values.ts#decodeValue", "src/client.ts#statementBody", "src/client.ts#toStatement", "src/client.ts#keepNegativeZero", "src/client.ts#toResult"],
  law: {
    statement:
      "For every list of column names and rows of values, columns lists the names in order, values holds every row's values in column order, and each row object has one own key per distinct name holding the value of the last column with that name, NULL as null.",
    authority:
      "docs/reference/sdk.md, Result: columns are the column names in order, repeated names appear more than once; rows are rows as objects, with repeated names the last column wins; values are rows as arrays in column order.",
    limits: "Up to three rows of NULL, small integers and short text. The prototype of a row object is not part of the law.",
  },
  histories: {
    arbitrary: rowsHistory,
    runs: 25,
    fixedSeeds: [1],
    states: ["repeated name", "__proto__ name", "NULL cell", "several rows"],
    measured: ["prototype method name"],
    constructed: [
      // The first column holds 1 and every other column 2, so first-wins and last-wins differ.
      {
        name: "repeated name",
        enters: ["repeated name"],
        build: (g) => {
          const h = withName(g, g.names[0]!)
          return { ...h, rows: [h.names.map((_, i) => (i === 0 ? 1 : 2))] }
        },
      },
      { name: "__proto__ name", enters: ["__proto__ name"], build: (g) => withName(g, "__proto__") },
      { name: "NULL cell", enters: ["NULL cell"], build: (g) => ({ ...g, rows: [g.names.map(() => null)] }) },
      { name: "several rows", enters: ["several rows"], build: (g) => ({ ...g, rows: [[1, "x"], [null, 2], [3]] }) },
    ],
  },
  reached: (plan) => {
    const out: string[] = []
    if (new Set(plan.names).size < plan.names.length) out.push("repeated name")
    if (plan.names.includes("__proto__")) out.push("__proto__ name")
    if (plan.names.some((n) => n !== "__proto__" && n in Object.prototype)) out.push("prototype method name")
    if (cellsOf(plan).some((row) => row.includes(null))) out.push("NULL cell")
    if (plan.rows.length > 1) out.push("several rows")
    return out
  },
  model: (plan) => {
    const values = cellsOf(plan).map((row) => row.map(sqlValue))
    const entries = values.map((row) => {
      const last = new Map<string, bigint | string | null>()
      plan.names.forEach((n, i) => last.set(n, row[i]!))
      return [...last].sort(byKey)
    })
    return { columns: plan.names, values, entries }
  },
  driver: async (plan, observe) => {
    // The first SELECT names the columns; UNION ALL adds the other rows.
    const first = `SELECT ${plan.names.map((n) => `? AS "${n.replaceAll('"', '""')}"`).join(", ")}`
    const rest = ` UNION ALL SELECT ${plan.names.map(() => "?").join(", ")}`
    const cells = cellsOf(plan)
    const sql = first + rest.repeat(cells.length - 1)
    try {
      const r = await db.query(sql, cells.flat())
      observe("result", { columns: r.columns, values: r.values, entries: r.rows.map((row) => Object.entries(row).sort(byKey)) })
    } catch (err) {
      observe("error", { name: errorName(err), message: errorMessage(err) })
    }
  },
  check: (_plan, observations, expected) => {
    const got = observations.find((o) => o.checkpoint === "result")
    if (!got) return violation("result", `the query threw: ${JSON.stringify(observations)}`, "rows by column name")
    return differs("result", "rows by column name", got.value, expected, "a column is missing from columns, values or rows, or holds the wrong value") ?? pass
  },
  calibrations: [
    {
      name: "the first repeated column wins",
      law: "rows by column name",
      history: { constructed: "repeated name" },
      corrupt: (trace, plan) =>
        trace.map((o) => {
          if (o.checkpoint !== "result") return o
          const v = o.value as RowsView
          const first = plan.names[0]!
          const firstValues = cellsOf(plan).map((row) => sqlValue(row[0]!))
          return { ...o, value: { ...v, entries: v.entries.map((row, r) => row.map(([k, x]) => [k, k === first ? firstValues[r] : x])) } }
        }),
    },
  ],
})

// ---- Law: result fields

// Declared column types, including none, a length and several words.
const declType = fc.constantFrom("", "INTEGER", "TEXT", "REAL", "BLOB", "NUMERIC", "VARCHAR(10)", "UNSIGNED BIG INT")
// bigRowids: the INSERT gives its rows rowids from 2^53 + 1 up.
type FieldsHistory = { types: string[]; inserted: number; updated: number; deleted: number; bigRowids: boolean; batch: boolean }
const fieldsHistory: fc.Arbitrary<FieldsHistory> = fc.record({
  types: fc.array(declType, { minLength: 1, maxLength: 4 }),
  inserted: fc.integer({ min: 1, max: 4 }),
  // Rows the UPDATE and the DELETE reach: none, some or all, and past the end.
  updated: fc.integer({ min: 0, max: 5 }),
  deleted: fc.integer({ min: 0, max: 5 }),
  bigRowids: fc.boolean(),
  batch: fc.boolean(),
})
const firstRowid = (h: FieldsHistory) => (h.bigRowids ? 2n ** 53n + 1n : 1n)

type Fields = { rowsAffected: number; lastInsertRowid: bigint; columnTypes: string[] }

oracleProperty<FieldsHistory, Fields[]>({
  id: "values/result-fields",
  owns: ["src/values.ts#encodeValue", "src/values.ts#decodeValue", "src/client.ts#statementBody", "src/client.ts#toStatement", "src/client.ts#keepNegativeZero", "src/client.ts#toResult"],
  law: {
    statement:
      "For every statement, rowsAffected is the number of rows the statement changed with an INSERT, UPDATE or DELETE and 0 otherwise, lastInsertRowid is the rowid of the last row the statement inserted, past 2^53 too, and 0n otherwise, and columnTypes lists each result column's declared type, with an empty string for an expression.",
    authority:
      "docs/reference/sdk.md, Result: rowsAffected and lastInsertRowid describe the statement itself, 0 and 0n when it changed or inserted nothing; columnTypes are declared types, empty for expressions; docs/reference/value-encoding.md: rowids can pass 2^53. Decision by Zakiego (GitHub zakiego), 2026-12-04: these fields are part of the oracle, and the per-statement reading is written into sdk.md.",
    limits: "A fresh table per history. The INSERT adds one to four rows, from rowid 1 or from 2^53 + 1.",
  },
  histories: {
    arbitrary: fieldsHistory,
    runs: 25,
    fixedSeeds: [1],
    states: ["update matches nothing", "update past the end", "delete", "rowids past 2^53", "batch", "typed and untyped columns"],
    constructed: [
      { name: "update matches nothing", enters: ["update matches nothing"], build: (g) => ({ ...g, updated: 0 }) },
      { name: "update past the end", enters: ["update past the end"], build: (g) => ({ ...g, inserted: 1, updated: 5 }) },
      { name: "delete", enters: ["delete"], build: (g) => ({ ...g, deleted: 2 }) },
      { name: "rowids past 2^53", enters: ["rowids past 2^53"], build: (g) => ({ ...g, bigRowids: true }) },
      { name: "batch", enters: ["batch"], build: (g) => ({ ...g, batch: true }) },
      { name: "typed and untyped columns", enters: ["typed and untyped columns"], build: (g) => ({ ...g, types: ["", "UNSIGNED BIG INT"] }) },
    ],
  },
  reached: (h) => {
    const out: string[] = []
    if (h.updated === 0) out.push("update matches nothing")
    if (h.updated > h.inserted) out.push("update past the end")
    if (h.deleted > 0) out.push("delete")
    if (h.bigRowids) out.push("rowids past 2^53")
    if (h.batch) out.push("batch")
    if (h.types.includes("") && h.types.some((t) => t.includes(" "))) out.push("typed and untyped columns")
    return out
  },
  model: (h) => [
    { rowsAffected: 0, lastInsertRowid: 0n, columnTypes: [] },
    { rowsAffected: h.inserted, lastInsertRowid: firstRowid(h) + BigInt(h.inserted) - 1n, columnTypes: [] },
    { rowsAffected: Math.min(h.updated, h.inserted), lastInsertRowid: 0n, columnTypes: [] },
    { rowsAffected: Math.min(h.deleted, h.inserted), lastInsertRowid: 0n, columnTypes: [] },
    { rowsAffected: 0, lastInsertRowid: 0n, columnTypes: [...h.types, ""] },
  ],
  driver: async (h, observe) => {
    const table = freshTable()
    const cols = h.types.map((t, i) => `c${i} ${t}`.trim())
    const start = firstRowid(h)
    const names = h.types.map((_, i) => `c${i}`)
    const row = (k: number) => `(${start + BigInt(k)}, ${h.types.map(() => "NULL").join(", ")})`
    const statements = [
      `CREATE TABLE ${table}(${cols.join(", ")})`,
      `INSERT INTO ${table}(rowid, ${names.join(", ")}) VALUES ${Array.from({ length: h.inserted }, (_, k) => row(k)).join(", ")}`,
      `UPDATE ${table} SET c0 = 1 WHERE rowid < ${start + BigInt(h.updated)}`,
      `DELETE FROM ${table} WHERE rowid < ${start + BigInt(h.deleted)}`,
      `SELECT ${h.types.map((_, i) => `c${i}`).join(", ")}, 1 + 1 AS e FROM ${table}`,
    ]
    try {
      const results = h.batch ? await db.batch(statements) : await statements.reduce<Promise<Fields[]>>(async (acc, sql) => [...(await acc), await db.query(sql)], Promise.resolve([]))
      observe("fields", results.map((r) => ({ rowsAffected: r.rowsAffected, lastInsertRowid: r.lastInsertRowid, columnTypes: r.columnTypes })))
    } catch (err) {
      observe("error", { name: errorName(err), message: errorMessage(err) })
    }
  },
  check: (_plan, observations, expected) => {
    const got = observations.find((o) => o.checkpoint === "fields")
    if (!got) return violation("fields", `a statement threw: ${JSON.stringify(observations)}`, "result fields")
    return differs("fields", "result fields", got.value, expected, "a statement reported the wrong counts or column types") ?? pass
  },
  calibrations: [
    {
      name: "the INSERT's rowid off by one",
      law: "result fields",
      history: { constructed: "batch" },
      corrupt: (trace) =>
        trace.map((o) => {
          if (o.checkpoint !== "fields") return o
          const v = o.value as Fields[]
          return { ...o, value: v.map((f, i) => (i === 1 ? { ...f, lastInsertRowid: BigInt(Number(f.lastInsertRowid)) + 1n } : f)) }
        }),
    },
  ],
})
