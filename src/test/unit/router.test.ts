import * as assert from "assert";
import { routePrompt } from "../../router";
import { DiscoveryResult } from "../../types";

const discovery: DiscoveryResult = {
  workspaceFolders: ["/workspace"],
  capabilities: [{
    kind: "instruction",
    name: "TypeScript conventions",
    description: "Use strict TypeScript and repository tests.",
    relativePath: "AGENTS.md",
    absolutePath: "/workspace/AGENTS.md",
    source: "workspace-file",
  }],
  scannedFiles: 1,
  scannedPaths: ["AGENTS.md"],
  generatedAt: "2026-12-22T00:00:00.000Z",
};

describe("deterministic routing", () => {
  it("routes an explicit discovery command", () => {
    assert.strictEqual(routePrompt("discover workspace", discovery).intent, "discovery");
  });

  it("matches only declaration text", () => {
    const route = routePrompt("TypeScript conventions", discovery);
    assert.strictEqual(route.intent, "explanation");
    assert.deepStrictEqual(route.matchedCapabilities, ["instruction:TypeScript conventions"]);
  });

  it("does not infer a mutation from an explanation", () => {
    assert.strictEqual(routePrompt("help with TypeScript", discovery).intent, "explanation");
  });

  it("requires explicit change preparation", () => {
    assert.strictEqual(routePrompt("change the README", discovery).intent, "change");
  });
});
