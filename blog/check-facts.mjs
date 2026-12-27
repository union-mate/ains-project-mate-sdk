// Are the facts the article writer uses still true? Compares blog/facts/ with the live service: the served API description
// (calls, fields and allowed values), the MCP server's tools, and the plans and prices it tells agents. Runs before every
// article (.github/workflows/articles.yml) and in CI; a difference stops the article, because it would state old facts.
//   AINS_API_KEY=ainsb_test_... node blog/check-facts.mjs     (only free calls and a test key; any other key is refused)
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const facts = (f) => JSON.parse(readFileSync(new URL(`facts/${f}`, import.meta.url), "utf8"));

/** Every call, and every field with its allowed values, as plain lines that can be compared. */
export function apiLines(spec) {
  const out = new Set();
  for (const [path, ops] of Object.entries(spec.paths ?? {}))
    for (const [method, op] of Object.entries(ops)) {
      if (!/^(get|post|put|patch|delete)$/.test(method)) continue;
      out.add(`${method.toUpperCase()} ${path}`);
      for (const p of op.parameters ?? []) if (p.name) out.add(`${method.toUpperCase()} ${path} ?${p.name}`);
    }
  const walk = (node, at) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node.enum)) out.add(`${at} = ${node.enum.map(String).sort().join("|")}`);
    for (const [k, v] of Object.entries(node.properties ?? {})) { out.add(`${at}.${k}`); walk(v, `${at}.${k}`); }
    if (node.items) walk(node.items, `${at}[]`);
    for (const k of ["anyOf", "oneOf", "allOf"]) for (const x of node[k] ?? []) walk(x, at);
  };
  for (const [name, s] of Object.entries(spec.components?.schemas ?? {})) walk(s, name);
  return out;
}

/** What differs between two sets, in words. */
export function differences(what, ours, live) {
  return [...[...live].filter((x) => !ours.has(x)).map((x) => `${what}: live has ${x}, the facts do not`),
    ...[...ours].filter((x) => !live.has(x)).map((x) => `${what}: the facts have ${x}, live does not`)];
}

/** Prices the live answer must name, as it writes them. */
export function priceLines(prices) {
  const op = (id) => `$${Number(prices.ops[id].usd_per_1000)} per 1,000`;
  return [...prices.plans.filter((p) => p.usd_per_month > 0).map((p) => `| $${p.usd_per_month} a month |`),
    `${op("trk_write")} writes`, `${op("trk_read")} reads`, `${op("trk_embed")} board sessions`];
}
export const missingPrices = (prices, text) => priceLines(prices).filter((l) => !text.includes(l)).map((l) => `prices: the live plans and prices do not say "${l}"`);

/** The tool counts the facts state must be the counts of the lists beside them. */
export function countProblems(mcp) {
  const out = [];
  const lists = [...mcp.read_tools, ...mcp.write_tools, ...mcp.free_tools];
  if (mcp.total_tools !== mcp.tools.length || lists.length !== mcp.tools.length) out.push("tools: the counts and the lists in the facts do not agree");
  for (const [n, list] of [["read_tool_count", "read_tools"], ["write_tool_count", "write_tools"], ["free_tool_count", "free_tools"]])
    if (mcp[n] !== mcp[list].length) out.push(`tools: ${n} is ${mcp[n]}, the list has ${mcp[list].length}`);
  return out;
}

async function main() {
  const product = facts("product.json"), prices = facts("prices.json");
  const key = process.env.AINS_API_KEY ?? "";
  if (!key.startsWith("ainsb_test_")) throw new Error("set AINS_API_KEY to a test key (ainsb_test_...)");
  const base = product.overview.api_base;
  const headers = { Authorization: `Bearer ${key}`, "AINS-Actor": "facts-check", "AINS-Session": "facts-check" };
  const get = async (url, init = {}) => {
    for (let i = 1; ; i++) {
      const r = await fetch(url, { ...init, headers: { ...headers, ...init.headers }, signal: AbortSignal.timeout(30_000) }).catch((e) => ({ ok: false, status: e.message }));
      if (r.ok) return r.json();
      if (i === 4) throw new Error(`${url} answered ${r.status}`);
      await new Promise((done) => setTimeout(done, i * 5000));
    }
  };
  const rpc = async (method, params = {}) => {
    const a = await get(`${base}/tracker/v1/mcp`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    if (a.error) throw new Error(`${method}: ${JSON.stringify(a.error)}`);
    return a.result;
  };
  const spec = await get(`${base}/tracker/v1/openapi.json`);
  const tools = (await rpc("tools/list")).tools.map((t) => t.name);
  const plans = (await rpc("tools/call", { name: "plans_and_prices", arguments: {} })).content.map((c) => c.text ?? "").join("\n");
  const bad = [...differences("API", apiLines(facts("openapi.tracker.json")), apiLines(spec)), ...differences("tools", new Set(product.mcp.tools), new Set(tools)),
    ...countProblems(product.mcp), ...missingPrices(prices, plans)];
  for (const b of bad) console.log(`::error::${b}`);
  if (bad.length) { console.log(`${bad.length} differences: bring blog/facts/ up to date. No article is written from old facts.`); process.exitCode = 1; }
  else console.log(`The facts match the live service: ${tools.length} tools, ${Object.keys(spec.paths).length} API paths, plans and prices.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
