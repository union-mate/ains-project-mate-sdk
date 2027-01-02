// Are the facts the article writer uses still true? Compares blog/facts/ with the live service: the served API description
// (calls, fields and allowed values), the MCP server's tools, and the plans and prices it tells agents. Runs before every
// article (.github/workflows/articles.yml) and in CI; a difference stops the article, because it would state old facts.
//   AINS_API_KEY=ainsb_test_... node blog/check-facts.mjs     (only free calls and a test key; any other key is refused)
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const facts = (f) => JSON.parse(readFileSync(new URL(`facts/${f}`, import.meta.url), "utf8"));

/** Every call of an API description, as `METHOD /path`. */
export const callsOf = (spec) => new Set(Object.entries(spec.paths ?? {}).flatMap(([path, ops]) => Object.keys(ops).filter((m) => /^(get|post|put|patch|delete)$/.test(m)).map((m) => `${m.toUpperCase()} ${path}`)));

/** The allowed values of each field that lists them, by the field's name, over any number of schemas. */
export function valuesByField(schemas, out = new Map()) {
  const walk = (node, field) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node.enum) && field) out.set(field, new Set([...(out.get(field) ?? []), ...node.enum.map(String)]));
    for (const [k, v] of Object.entries(node.properties ?? {})) walk(v, k);
    walk(node.items, field);
    for (const k of ["anyOf", "oneOf", "allOf"]) for (const x of node[k] ?? []) walk(x, field);
  };
  for (const s of schemas) walk(s, "");
  return out;
}

/** Where the facts' API description says something the live one does not. The service describes itself more briefly than
 *  the public reference the facts come from (it leaves an item's fields open), so a call or value only one side names is
 *  a problem only when an article could state it wrongly: a call that is not served, or a value the facts do not know. */
const EXACT = ["status", "priority", "waiting_on"]; // fields whose live list is complete: a value gone from it is a problem too
const COMMON = ["actor_kind", "assignee_kind", "takeover", "scopes"]; // other names that mean one thing everywhere (`kind` and `state` do not)
export function apiProblems(ours, live, liveTools) {
  const out = [...callsOf(ours)].filter((c) => !callsOf(live).has(c)).map((c) => `API: the facts have ${c}, live does not`);
  const known = valuesByField(Object.values(ours.components?.schemas ?? {}));
  const served = valuesByField([...Object.values(live.components?.schemas ?? {}), ...liveTools.map((t) => t.inputSchema)]);
  for (const f of EXACT) if (!served.has(f)) out.push(`API: live no longer lists the values of ${f}`);
  for (const f of [...EXACT, ...COMMON]) {
    if (!served.has(f) || !known.has(f)) continue;
    const values = served.get(f);
    for (const v of values) if (!known.get(f).has(v)) out.push(`API: live has the value ${v} for ${f}, the facts do not`);
    if (EXACT.includes(f)) for (const v of known.get(f)) if (!values.has(v)) out.push(`API: the facts have the value ${v} for ${f}, live does not`);
  }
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
  const plan = ({ usd_per_month: usd, first_months: first }) => (first ? `| US$${first.usd_per_month} a month for your first ${first.full_months} full months, then US$${usd} a month` : `| US$${usd} a month |`);
  return [...prices.plans.filter((p) => p.usd_per_month > 0).map(plan),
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
      if (i === 4) throw Object.assign(new Error(`${url} answered ${r.status}`), { busy: r.status === 429 });
      await new Promise((done) => setTimeout(done, i * 5000));
    }
  };
  const rpc = async (method, params = {}) => {
    const a = await get(`${base}/tracker/v1/mcp`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    if (a.error) throw new Error(`${method}: ${JSON.stringify(a.error)}`);
    return a.result;
  };
  const spec = await get(`${base}/tracker/v1/openapi.json`);
  const tools = (await rpc("tools/list")).tools;
  const plans = (await rpc("tools/call", { name: "plans_and_prices", arguments: {} })).content.map((c) => c.text ?? "").join("\n");
  const bad = [...apiProblems(facts("openapi.tracker.json"), spec, tools), ...differences("tools", new Set(product.mcp.tools), new Set(tools.map((t) => t.name))),
    ...countProblems(product.mcp), ...missingPrices(prices, plans)];
  const news = [...callsOf(spec)].filter((c) => !callsOf(facts("openapi.tracker.json")).has(c));
  if (news.length) console.log(`::notice::Live calls the facts do not mention (no article can use them yet): ${news.join(", ")}`);
  for (const b of bad) console.log(`::error::${b}`);
  if (bad.length) { console.log(`${bad.length} differences: bring blog/facts/ up to date. No article is written from old facts.`); process.exitCode = 1; }
  else console.log(`The facts match the live service: ${tools.length} tools, ${Object.keys(spec.paths).length} API paths, plans and prices.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // The test key has a daily number of calls. Where nothing is published from the answer (CI, a preview), a used-up key is
  // no reason to fail: ALLOW_BUSY=1. Before a real article it is, because then nobody has compared the facts.
  try { await main(); } catch (e) {
    if (!e.busy || process.env.ALLOW_BUSY !== "1") throw e;
    console.log("::warning::The test key has no calls left for now, so the facts were not compared with the live service. The next article run compares them.");
  }
}
