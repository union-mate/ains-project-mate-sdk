import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { apiProblems, countProblems, differences, missingPrices, priceLines } from "./check-facts.mjs";

const facts = (f) => JSON.parse(readFileSync(new URL(`facts/${f}`, import.meta.url), "utf8"));

test("a new or missing tool is named", () => {
  assert.deepEqual(differences("tools", new Set(["a", "b"]), new Set(["b", "c"])), ["tools: live has c, the facts do not", "tools: the facts have a, live does not"]);
});

test("a call that is gone, a new value and a value that is gone are named; a briefer live description is not", () => {
  const listed = { status: { enum: ["backlog", "done"] }, priority: { enum: ["high"] }, waiting_on: { enum: ["person"] } };
  const ours = { paths: { "/a": { get: {} }, "/b": { get: {}, post: {} } }, components: { schemas: { Item: { properties: { ...listed, id: {} } } } } };
  const live = { paths: { "/a": { get: {} }, "/b": { get: {}, post: {} }, "/new": { get: {} } }, components: { schemas: { Other: { properties: {} } } } };
  const tools = (status) => [{ name: "t", inputSchema: { properties: { ...listed, filter: { properties: { status: { type: "array", items: { enum: status } } } }, status: undefined } } }];
  assert.deepEqual(apiProblems(ours, live, tools(["backlog", "done"])), []);
  assert.deepEqual(apiProblems(ours, { ...live, paths: { "/a": { get: {} } } }, tools(["backlog", "done"])), ["API: the facts have GET /b, live does not", "API: the facts have POST /b, live does not"]);
  assert.deepEqual(apiProblems(ours, live, tools(["backlog", "review"])), ["API: live has the value review for status, the facts do not", "API: the facts have the value done for status, live does not"]);
  assert.match(apiProblems(ours, live, []).join(), /no longer lists the values of status/);
});

test("a changed price is found", () => {
  const prices = facts("prices.json");
  const live = priceLines(prices).join("\n");
  assert.deepEqual(missingPrices(prices, live), []);
  assert.equal(missingPrices(prices, live.replace("$99 a month", "$109 a month")).length, 1);
  assert.equal(missingPrices(prices, live.replace("then US$220", "then US$230")).length, 1);
  assert.equal(missingPrices(prices, live.replace("| US$90 a month |", "| US$190 a month |")).length, 1);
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
