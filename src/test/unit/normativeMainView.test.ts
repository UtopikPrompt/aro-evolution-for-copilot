import * as assert from "assert";
import * as fs from "fs";
import * as path from "path";
import { ARO_EVOLUTION_OPEN_COMMAND, handleHubLauncherMessage } from "../../hubLauncher";
import {
  evaluateNormativeActionPolicy,
  NORMATIVE_VIEW_SCRIPT,
  NORMATIVE_VIEW_STYLES,
  NORMATIVE_VIEW_FIXTURES,
  NORMATIVE_VIEW_STATES,
  renderNormativeMainViewHtml,
  renderNormativeMainViewPanel,
  renderNormativeSidebarHtml,
} from "../../normativeMainView";

function assertSafeConsistentNonce(html: string): void {
  const csp = html.match(/Content-Security-Policy" content="[^"]*style-src 'nonce-([^']+)'; script-src 'nonce-([^']+)'/);
  const style = html.match(/<style nonce="([^"]+)">/);
  const script = html.match(/<script nonce="([^"]+)">/);
  assert.ok(csp, "document must use nonce-based style and script CSP directives");
  assert.ok(style, "document must nonce its style element");
  assert.ok(script, "document must nonce its script element");
  const nonces = [csp[1], csp[2], style[1], script[1]];
  for (const nonce of nonces) {
    assert.match(nonce, /^(?:[A-Za-z0-9+/]+={0,2}|[A-Fa-f0-9]+)$/);
  }
  assert.deepStrictEqual(new Set(nonces).size, 1, "CSP, style, and script must share one nonce");
}

describe("Normative main view", () => {
  it("provides one synthetic fixture for every documented QA state", () => {
    assert.deepStrictEqual(
      NORMATIVE_VIEW_FIXTURES.map(({ state }) => state),
      [...NORMATIVE_VIEW_STATES],
    );
  });

  it("renders stable selectors for every normative region and state", () => {
    const html = renderNormativeMainViewPanel();
    for (const selector of [
      'data-qa="normative-projection"',
      'data-qa="workflow-panel"',
      'data-qa="agent-card"',
      'data-qa="workflow-card"',
      'data-qa="evidence"',
      'data-qa="graph-nodes"',
      'data-qa-live',
    ]) assert.ok(html.includes(selector), selector);
    for (const state of NORMATIVE_VIEW_STATES) {
      assert.ok(html.includes(`data-qa-fixture-state="${state}"`), state);
    }
  });

  it("provides accessible live feedback, keyboard semantics, and a visible fallback explanation", () => {
    const html = renderNormativeMainViewPanel();
    assert.match(html, /role="status" aria-live="polite" aria-atomic="true"/);
    assert.match(html, /data-qa-graph-node="route" aria-describedby=/);
    assert.match(html, /data-qa="agent-card" tabindex="0"/);
    assert.match(html, /aria-describedby="normative-action-explanation"/);
    assert.match(html, /id="normative-action-explanation"/);
    assert.match(NORMATIVE_VIEW_SCRIPT, /addEventListener\('click'/);
    assert.match(NORMATIVE_VIEW_STYLES, /:focus-visible/);
    assert.match(NORMATIVE_VIEW_STYLES, /prefers-reduced-motion:reduce/);
  });

  it("keeps synthetic action controls disabled with an explanation", () => {
    const html = renderNormativeMainViewPanel();
    const actionButtons = html.match(/<button type="button" data-qa-action="[^"]+" disabled[^>]*>/g) ?? [];
    assert.strictEqual(actionButtons.length, 2);
    assert.match(html, /cannot grant approval or mutate the workspace/);
    assert.match(NORMATIVE_VIEW_SCRIPT, /querySelector\('\[data-qa-action="approve"\]'\)\.disabled = true/);
    assert.match(NORMATIVE_VIEW_SCRIPT, /querySelector\('\[data-qa-action="apply"\]'\)\.disabled = true/);
  });

  it("fails closed for unknown, stale, missing, malformed, and unverified projections", () => {
    const unknown = NORMATIVE_VIEW_FIXTURES.find(({ state }) => state === "unknown");
    const stale = NORMATIVE_VIEW_FIXTURES.find(({ state }) => state === "stale");
    assert.deepStrictEqual(evaluateNormativeActionPolicy(unknown), { state: "unknown", canApprove: false, canApply: false });
    assert.deepStrictEqual(evaluateNormativeActionPolicy(stale), { state: "stale", canApprove: false, canApply: false });
    assert.deepStrictEqual(evaluateNormativeActionPolicy(null), { state: "unknown", canApprove: false, canApply: false });
    assert.deepStrictEqual(evaluateNormativeActionPolicy({
      state: "proposal",
      approval: "waiting",
      proposalDigest: "digest",
      evidence: { kind: "malformed", fresh: true, verification: "verified", reference: "bad" },
    }), { state: "proposal", canApprove: false, canApply: false });
    assert.deepStrictEqual(evaluateNormativeActionPolicy({
      state: "proposal",
      approval: "recorded",
      proposalDigest: "digest",
      evidence: { kind: "durable", fresh: true, verification: "waiting", reference: "fixture:evidence" },
    }), { state: "proposal", canApprove: false, canApply: false });
  });

  it("enables application only for exact fresh durable evidence with external approval", () => {
    const proposal = NORMATIVE_VIEW_FIXTURES.find(({ state }) => state === "proposal");
    assert.deepStrictEqual(evaluateNormativeActionPolicy(proposal), {
      state: "proposal",
      canApprove: false,
      canApply: true,
    });
  });

  it("closes approval and application for malformed evidence references and proposal digests", () => {
    const proposal = NORMATIVE_VIEW_FIXTURES.find(({ state }) => state === "proposal");
    const invalidReferences: unknown[] = [null, undefined, "", "   ", 7, {}];
    for (const reference of invalidReferences) {
      assert.deepStrictEqual(evaluateNormativeActionPolicy({
        ...proposal,
        evidence: { ...proposal?.evidence, reference },
      }), { state: "proposal", canApprove: false, canApply: false }, String(reference));
    }
    const invalidDigests: unknown[] = [null, "", "a".repeat(63), "a".repeat(65), "A".repeat(64), "g".repeat(64), " fixture ", 7];
    for (const proposalDigest of invalidDigests) {
      assert.deepStrictEqual(evaluateNormativeActionPolicy({
        ...proposal,
        approval: "waiting",
        proposalDigest,
      }), { state: "proposal", canApprove: false, canApply: false }, String(proposalDigest));
    }
  });

  it("portrays applied only from a verified durable mutation", () => {
    const applied = NORMATIVE_VIEW_FIXTURES.find(({ state }) => state === "applied");
    assert.deepStrictEqual(evaluateNormativeActionPolicy(applied), {
      state: "applied",
      canApprove: false,
      canApply: false,
    });
    assert.deepStrictEqual(evaluateNormativeActionPolicy({
      ...applied,
      evidence: { ...applied?.evidence, kind: "synthetic", verification: "verified" },
    }), {
      state: "unknown",
      canApprove: false,
      canApply: false,
    });
  });

  it("renders a complete Normative document with regions at the main level", () => {
    const html = renderNormativeMainViewHtml();
    assertSafeConsistentNonce(html);
    assert.match(html, /^<!DOCTYPE html>/);
    assert.ok(html.includes('data-qa="normative-main-view"'));
    assert.ok(html.includes('data-qa="top-bar"'));
    assert.ok(html.includes('data-qa="normative-regions"'));
    const graph = html.indexOf('data-qa="graph"');
    const workflow = html.indexOf('data-qa="workflow"');
    const projection = html.indexOf('data-qa="projection-region"');
    assert.ok(graph > -1 && workflow > graph && projection > workflow);
    assert.ok(html.indexOf("</section>", workflow) < projection);
    assert.match(html, /data-qa-top-level="graph"/);
    assert.match(html, /data-qa-top-level="workflow"/);
    assert.match(html, /data-qa-top-level="projection"/);
  });

  it("uses the full renderer for the editor panel and a launcher renderer for the sidebar", () => {
    const source = fs.readFileSync(path.resolve(__dirname, "../../../../src/webview.ts"), "utf8");
    const panelBody = source.slice(source.indexOf("export class AroEvolutionPanel"));
    const sidebarBody = source.slice(source.indexOf("export class AroEvolutionSidebarProvider"));
    assert.match(panelBody, /webview\.html = renderNormativeMainViewHtml\(\)/);
    assert.match(sidebarBody, /webview\.html = renderNormativeSidebarHtml\(\)/);
    assert.match(
      sidebarBody,
      /handleHubLauncherMessage\(message, \(command\) => vscode\.commands\.executeCommand\(command\)\)/,
    );

    const sidebar = renderNormativeSidebarHtml();
    assertSafeConsistentNonce(sidebar);
    assert.match(sidebar, /data-qa="normative-sidebar-launcher"/);
    assert.doesNotMatch(sidebar, /id="(?:prompt|target|content|previewBtn|apply|reject)"/);
    assert.doesNotMatch(sidebar, /isEligibleBrowserProposal|Approval-gated file workflow/);
  });

  it("launches the registered open command from the sidebar message", async () => {
    const executed: string[] = [];
    const handled = await handleHubLauncherMessage(
      { type: "openHub" },
      (command) => { executed.push(command); },
    );

    assert.strictEqual(handled, true);
    assert.deepStrictEqual(executed, [ARO_EVOLUTION_OPEN_COMMAND]);

    const extensionSource = fs.readFileSync(
      path.resolve(__dirname, "../../../../src/extension.ts"),
      "utf8",
    );
    assert.match(
      extensionSource,
      /registerCommand\(ARO_EVOLUTION_OPEN_COMMAND,/,
    );

    const sidebar = renderNormativeSidebarHtml();
    assertSafeConsistentNonce(sidebar);
    assert.match(
      sidebar,
      /document\.getElementById\('openHub'\)\.addEventListener\('click', \(\) => vscode\.postMessage\(\{type:'openHub'\}\)\)/,
    );
    assert.match(sidebar, /postMessage\(\{type:'openHub'\}\)/);
  });

  it("keeps route, proposal, approval, reject, freshness, verified, and status messages wired", () => {
    const html = renderNormativeMainViewHtml();
    for (const action of ["prompt", "preview", "apply", "reject"]) {
      assert.match(html, new RegExp(`type:'${action}'`), action);
    }
    for (const messageType of ["route", "proposal", "status", "applied", "rejected", "error"]) {
      assert.ok(html.includes(`message.type==='${messageType}'`), messageType);
    }
    assert.match(html, /Freshness checked by apply authority/);
    assert.match(html, /message\.mutation\?\.verified \? 'Verified'/);
    assert.match(html, /isEligibleBrowserProposal\(proposal\)/);
    assert.match(html, /External approval required/);
  });
});
