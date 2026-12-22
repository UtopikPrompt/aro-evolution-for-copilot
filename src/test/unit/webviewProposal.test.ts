import * as assert from "assert";
import * as fs from "fs";
import * as path from "path";
import { BROWSER_PROPOSAL_VALIDATOR, isEligibleBrowserProposal } from "../../webviewProposal";

const validProposal = Object.freeze({
  state: "proposed" as const,
  id: "1700000000000-0123456789ab",
  relativePath: "src/example.ts",
  absolutePath: "/workspace/src/example.ts",
  preview: "export const value = 1;\n",
  contentSha256: "a".repeat(64),
});

describe("Browser proposal eligibility", () => {
  it("accepts only complete proposed shapes with safe paths and SHA-256", () => {
    assert.ok(isEligibleBrowserProposal(validProposal));
    assert.ok(isEligibleBrowserProposal({
      ...validProposal,
      relativePath: "src\\example.ts",
      absolutePath: "C:\\workspace\\src\\example.ts",
      preview: "",
    }));
  });

  it("fails closed for every malformed authority and UI field", () => {
    const malformed: unknown[] = [
      null,
      [],
      { ...validProposal, state: "approved" },
      { ...validProposal, id: "" },
      { ...validProposal, id: "bad\u0000id" },
      { ...validProposal, relativePath: "" },
      { ...validProposal, relativePath: "../outside.ts" },
      { ...validProposal, relativePath: "/absolute.ts" },
      { ...validProposal, relativePath: "C:\\outside.ts" },
      { ...validProposal, relativePath: "src//example.ts" },
      { ...validProposal, absolutePath: "" },
      { ...validProposal, absolutePath: "relative.ts" },
      { ...validProposal, absolutePath: "/workspace/../outside.ts" },
      { ...validProposal, absolutePath: "/workspace/bad\u0000name.ts" },
      { ...validProposal, preview: null },
      { ...validProposal, contentSha256: null },
      { ...validProposal, contentSha256: "a".repeat(63) },
      { ...validProposal, contentSha256: "A".repeat(64) },
      { ...validProposal, contentSha256: "g".repeat(64) },
    ];
    for (const proposal of malformed) assert.strictEqual(isEligibleBrowserProposal(proposal), false, JSON.stringify(proposal));
  });

  it("embeds the tested validator and top-level browser anchors in the webview", () => {
    const source = fs.readFileSync(path.resolve(__dirname, "../../../../src/webview.ts"), "utf8");
    assert.match(source, /\$\{BROWSER_PROPOSAL_VALIDATOR\}/);
    assert.match(source, /isEligibleBrowserProposal\(proposal\)/);
    for (const anchor of [
      'data-qa="normative-main-view"',
      'data-qa="top-bar"',
      'data-qa="operations-graph"',
      'data-qa="graph"',
      'data-qa="workflow"',
      'data-qa="persistent-command-entry"',
      'data-qa="fallback"',
    ]) assert.ok(source.includes(anchor), anchor);
    assert.match(source, /aria-live="polite"/);
    assert.match(source, /e\.key === 'Enter'/);
    assert.match(source, /focus-visible/);
    assert.match(source, /prefers-reduced-motion:reduce/);
    assert.match(source, /Malformed proposal withheld/);
    assert.doesNotMatch(BROWSER_PROPOSAL_VALIDATOR, /require\(/);
  });
});
