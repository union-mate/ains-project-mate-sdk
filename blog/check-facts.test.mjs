import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { apiLines, countProblems, differences, missingPrices, priceLines } from "./check-facts.mjs";

const facts = (f) => JSON.parse(readFileSync(new URL(`facts/${f}`, import.meta.url), "utf8"));

test("a new tool, a dropped field and a new allowed value are each named", () => {
  assert.deepEqual(differences("tools", new Set(["a", "b"]), new Set(["b", "c"])), ["tools: live has c, the facts do not", "tools: the facts have a, live does not"]);
  const spec = (values, field) => ({ paths: { "/x": { get: { parameters: [{ name: "q" }] } } }, components: { schemas: { Item: { properties: { status: { enum: values }, [field]: {} } } } } });
  const d = differences("API", apiLines(spec(["done"], "old")), apiLines(spec(["done", "waiting"], "status2")));
  assert.equal(d.length, 4);
  assert.match(d.join("\n"), /live has Item\.status = done\|waiting/);
  assert.match(d.join("\n"), /the facts have Item\.old/);
});

test("a changed price is found", () => {
  const prices = facts("prices.json");
  const live = priceLines(prices).join("\n");
  assert.deepEqual(missingPrices(prices, live), []);
  assert.equal(missingPrices(prices, live.replace("$99 a month", "$109 a month")).length, 1);
});

test("the facts' own tool counts agree with their lists, and with what the text says", () => {
  const { mcp, features } = facts("product.json");
  assert.deepEqual(countProblems(mcp), []);
  assert.match(features.mcp.summary, new RegExp(`with ${mcp.total_tools} tools \\(${mcp.read_tool_count} read, ${mcp.write_tool_count} write and ${mcp.free_tool_count} free\\)`));
  for (const t of mcp.tools) assert.ok(mcp.toolInfo[t], `${t} has no description`);
});

test("topics name only tools that exist", () => {
  const { mcp } = facts("product.json");
  const { topics } = JSON.parse(readFileSync(new URL("topics.json", import.meta.url), "utf8"));
  for (const t of topics) for (const tool of t.mcp_tools ?? []) assert.ok(mcp.tools.includes(tool), `${t.id}: ${tool}`);
});
