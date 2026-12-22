import * as crypto from "crypto";
import { WEBVIEW_VISIBLE_CONTRACT } from "./webviewContract";
import { BROWSER_PROPOSAL_VALIDATOR } from "./webviewProposal";

export const NORMATIVE_VIEW_STATES = Object.freeze([
  "ready",
  "loading",
  "empty",
  "routed",
  "proposal",
  "applied",
  "rejected",
  "degraded",
  "error",
  "unknown",
  "stale",
] as const);

export type NormativeViewState = typeof NORMATIVE_VIEW_STATES[number];

export interface NormativeEvidence {
  kind: "durable" | "synthetic" | "missing" | "malformed";
  fresh: boolean;
  verification: "none" | "waiting" | "verified" | "failed";
  reference: string | null;
}

export interface NormativeViewFixture {
  state: NormativeViewState;
  label: string;
  route: string;
  summary: string;
  approval: "none" | "waiting" | "recorded" | "rejected";
  evidence: NormativeEvidence;
  proposalDigest: string | null;
}

export interface NormativeActionPolicy {
  state: NormativeViewState;
  canApprove: boolean;
  canApply: boolean;
}

const durableEvidence = (verification: NormativeEvidence["verification"], reference: string | null = "fixture:evidence"): NormativeEvidence =>
  Object.freeze({ kind: "durable" as const, fresh: true, verification, reference });

export const NORMATIVE_VIEW_FIXTURES: ReadonlyArray<Readonly<NormativeViewFixture>> = Object.freeze([
  Object.freeze({ state: "ready", label: "Ready", route: "No route selected", summary: "The workspace is ready for a bounded request.", approval: "none", evidence: durableEvidence("none"), proposalDigest: null }),
  Object.freeze({ state: "loading", label: "Loading", route: "Discovery pending", summary: "Loading a durable workspace projection.", approval: "none", evidence: durableEvidence("waiting"), proposalDigest: null }),
  Object.freeze({ state: "empty", label: "Empty", route: "No capabilities matched", summary: "No declared capabilities are available.", approval: "none", evidence: durableEvidence("none", null), proposalDigest: null }),
  Object.freeze({ state: "routed", label: "Routed", route: "TypeScript specialist", summary: "The request was routed from declaration evidence.", approval: "none", evidence: durableEvidence("verified"), proposalDigest: null }),
  Object.freeze({ state: "proposal", label: "Proposal", route: "Change workflow", summary: "An exact externally approved proposal is available for application.", approval: "recorded", evidence: durableEvidence("verified"), proposalDigest: "1".repeat(64) }),
  Object.freeze({ state: "applied", label: "Applied", route: "Change workflow", summary: "A mutation is complete only because durable verification evidence exists.", approval: "recorded", evidence: durableEvidence("verified", "fixture:mutation-verified"), proposalDigest: "2".repeat(64) }),
  Object.freeze({ state: "rejected", label: "Rejected", route: "Change workflow", summary: "The external decision rejected the exact proposal.", approval: "rejected", evidence: durableEvidence("none"), proposalDigest: "3".repeat(64) }),
  Object.freeze({ state: "degraded", label: "Degraded", route: "Fallback available", summary: "A bounded text fallback is active; unsupported capability claims are withheld.", approval: "none", evidence: Object.freeze({ kind: "synthetic" as const, fresh: true, verification: "waiting" as const, reference: "fixture:degraded" }), proposalDigest: null }),
  Object.freeze({ state: "error", label: "Error", route: "Unavailable", summary: "The operation failed; no success is inferred.", approval: "none", evidence: Object.freeze({ kind: "missing" as const, fresh: false, verification: "failed" as const, reference: null }), proposalDigest: null }),
  Object.freeze({ state: "unknown", label: "Unknown", route: "UNKNOWN", summary: "Evidence is unavailable, so actions remain closed.", approval: "none", evidence: Object.freeze({ kind: "missing" as const, fresh: false, verification: "none" as const, reference: null }), proposalDigest: null }),
  Object.freeze({ state: "stale", label: "Stale", route: "Revalidation required", summary: "The target changed; approval and application are closed.", approval: "none", evidence: Object.freeze({ kind: "durable" as const, fresh: false, verification: "waiting" as const, reference: "fixture:stale" }), proposalDigest: "4".repeat(64) }),
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function evaluateNormativeActionPolicy(value: unknown): NormativeActionPolicy {
  const closed: NormativeActionPolicy = { state: "unknown", canApprove: false, canApply: false };
  if (!isRecord(value)
    || typeof value.state !== "string"
    || !NORMATIVE_VIEW_STATES.includes(value.state as NormativeViewState)
    || !isRecord(value.evidence)
    || !["durable", "synthetic", "missing", "malformed"].includes(String(value.evidence.kind))
    || typeof value.evidence.fresh !== "boolean"
    || !["none", "waiting", "verified", "failed"].includes(String(value.evidence.verification))
    || !["none", "waiting", "recorded", "rejected"].includes(String(value.approval))) {
    return closed;
  }

  const state = value.state as NormativeViewState;
  const evidence = value.evidence;
  if (state === "unknown" || state === "stale" || evidence.kind === "malformed" || evidence.kind === "missing") return { ...closed, state };
  if (state === "applied") {
    const verified = evidence.kind === "durable"
      && evidence.fresh
      && evidence.verification === "verified"
      && typeof evidence.reference === "string"
      && evidence.reference.startsWith("fixture:mutation-");
    return { state: verified ? "applied" : "unknown", canApprove: false, canApply: false };
  }
  if (state !== "proposal"
    || evidence.kind !== "durable"
    || !evidence.fresh
    || evidence.verification !== "verified"
    || typeof evidence.reference !== "string"
    || !evidence.reference.trim()
    || typeof value.proposalDigest !== "string"
    || !/^[a-f0-9]{64}$/.test(value.proposalDigest)) {
    return { state, canApprove: false, canApply: false };
  }
  return {
    state,
    canApprove: value.approval === "waiting",
    canApply: value.approval === "recorded",
  };
}

export function renderNormativeMainViewPanel(): string {
  const fixtureButtons = NORMATIVE_VIEW_STATES.map((state) =>
    `<button type="button" class="qa-state-button" data-qa-fixture-state="${state}" aria-pressed="${state === "ready"}">${state}</button>`,
  ).join("");
  return `<section class="normative-qa" data-qa="normative-projection" aria-labelledby="normative-title">
    <div class="normative-qa-heading">
      <div><span class="eyebrow">Projection</span><h2 id="normative-title">Agent workflow office</h2></div>
      <span class="projection-badge" data-qa-state="ready">Ready</span>
    </div>
    <div class="qa-graph" data-qa="graph-nodes" role="group" aria-label="Inspectable task graph nodes">
      <button type="button" data-qa-graph-node="route" aria-describedby="normative-graph-help">Route</button>
      <span aria-hidden="true">→</span>
      <button type="button" data-qa-graph-node="approval" aria-describedby="normative-graph-help">Approval gate</button>
      <span aria-hidden="true">→</span>
      <button type="button" data-qa-graph-node="verification" aria-describedby="normative-graph-help">Verification</button>
      <p id="normative-graph-help" class="sr-only">Choose a graph node to announce its bounded role.</p>
    </div>
    <div class="qa-fixtures" role="group" aria-label="Synthetic Normative view states">${fixtureButtons}</div>
    <section class="agent-panel" data-qa="workflow-panel" aria-label="Agent and workflow cards">
      <div class="agent-card" data-qa="agent-card" tabindex="0">
        <span class="eyebrow">Assigned role</span><strong>Workspace router</strong>
        <span>Scope: current workspace</span><span data-qa-agent-status>Ready</span>
      </div>
      <div class="agent-card" data-qa="workflow-card" tabindex="0">
        <span class="eyebrow">Workflow</span><strong>Approval-gated change</strong>
        <span data-qa-workflow-status>Waiting for a request</span>
      </div>
    </section>
    <section class="evidence-panel" data-qa="evidence" aria-label="Bounded durable evidence">
      <div><span class="eyebrow">Latest evidence</span><p data-qa-evidence-summary>The workspace is ready for a bounded request.</p></div>
      <dl><dt>Reference</dt><dd data-qa-evidence-reference>fixture:evidence</dd><dt>Authority</dt><dd data-qa-evidence-authority>Durable projection</dd></dl>
    </section>
    <div class="qa-actions" aria-label="Fixture action policy" aria-describedby="normative-action-explanation">
      <button type="button" data-qa-action="approve" disabled title="Synthetic projections cannot request external approval">Request approval</button>
      <button type="button" data-qa-action="apply" disabled title="Synthetic projections cannot apply workspace changes">Apply approved proposal</button>
    </div>
    <p id="normative-action-explanation" class="action-explanation">Actions are disabled: this projection is synthetic and cannot grant approval or mutate the workspace.</p>
    <p class="sr-only" data-qa-live data-qa-state-message role="status" aria-live="polite" aria-atomic="true">Ready: The workspace is ready for a bounded request.</p>
  </section>`;
}

export const NORMATIVE_VIEW_STYLES = `
    .normative-qa { display:grid; gap:12px; margin-top:14px; padding-top:14px; border-top:1px solid #334966; }
    .normative-qa-heading { display:flex; align-items:center; justify-content:space-between; gap:12px; }
    .normative-qa h2 { margin:2px 0 0; font-size:14px; }
    .eyebrow { display:block; color:#9fb3cf; font-size:10px; letter-spacing:.12em; text-transform:uppercase; }
    .projection-badge { padding:5px 8px; border:1px solid #486182; border-radius:999px; color:#b9d1eb; font-size:11px; }
    .qa-fixtures { display:flex; flex-wrap:wrap; gap:5px; }
    .qa-state-button { margin:0; padding:5px 7px; font-size:11px; }
    .qa-state-button[aria-pressed="true"] { border-color:var(--cyan); color:var(--cyan); }
    .qa-graph { display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
    .qa-graph button { margin:0; }
    .agent-panel { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
    .agent-card { display:grid; gap:4px; min-width:0; padding:10px; border:1px solid #304765; border-radius:8px; background:#0b1525; font-size:12px; }
    .agent-card:focus-visible { outline:3px solid var(--cyan); outline-offset:2px; }
    .evidence-panel { display:grid; grid-template-columns:1.4fr 1fr; gap:10px; padding:10px; border-left:3px solid var(--green); background:#081522; }
    .evidence-panel p { margin:5px 0 0; font-size:12px; }
    .evidence-panel dl { display:grid; grid-template-columns:auto 1fr; gap:3px 8px; margin:0; font-size:11px; }
    .evidence-panel dt { color:#9fb3cf; } .evidence-panel dd { margin:0; overflow-wrap:anywhere; }
    .qa-actions { display:flex; gap:8px; } .qa-actions button { margin:0; }
    .action-explanation { margin:0; color:#9fb3cf; font-size:11px; }
    .sr-only { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; clip:rect(0,0,0,0); white-space:nowrap; border:0; }
    @media(max-width:520px){ .agent-panel,.evidence-panel { grid-template-columns:1fr; } .normative-qa-heading { align-items:flex-start; } }
    @media(prefers-reduced-motion:reduce){ *,*::before,*::after { scroll-behavior:auto!important; animation-duration:.001ms!important; transition-duration:.001ms!important; } }
`;

export const NORMATIVE_VIEW_SCRIPT = `
const normativeFixtures = ${JSON.stringify(NORMATIVE_VIEW_FIXTURES)};
function qaPolicy(fixture) {
 const states = normativeFixtures.map(item => item.state);
 const valid = fixture && states.includes(fixture.state) && fixture.evidence
  && ['durable','synthetic','missing','malformed'].includes(fixture.evidence.kind)
  && typeof fixture.evidence.fresh === 'boolean';
 if (!valid) return {state:'unknown',canApprove:false,canApply:false};
 if (fixture.state === 'unknown' || fixture.state === 'stale'
  || fixture.evidence.kind === 'missing' || fixture.evidence.kind === 'malformed') {
  return {state:fixture.state,canApprove:false,canApply:false};
 }
 if (fixture.state === 'applied') {
  const verified = fixture.evidence.kind === 'durable' && fixture.evidence.fresh
   && fixture.evidence.verification === 'verified'
   && /^fixture:mutation-/.test(String(fixture.evidence.reference));
  return {state:verified?'applied':'unknown',canApprove:false,canApply:false};
 }
 const actionable = fixture.state === 'proposal' && fixture.evidence.kind === 'durable'
  && fixture.evidence.fresh && fixture.evidence.verification === 'verified'
  && typeof fixture.evidence.reference === 'string' && fixture.evidence.reference.trim().length > 0
  && typeof fixture.proposalDigest === 'string' && /^[a-f0-9]{64}$/.test(fixture.proposalDigest);
 return {state:fixture.state,canApprove:actionable && fixture.approval === 'waiting',canApply:actionable && fixture.approval === 'recorded'};
}
function showNormativeFixture(state) {
 const fixture = normativeFixtures.find(item => item.state === state);
 if (!fixture) return;
 const policy = qaPolicy(fixture);
 document.querySelector('[data-qa-state]').dataset.qaState = policy.state;
 document.querySelector('[data-qa-state]').textContent = fixture.label;
 document.querySelector('[data-qa-agent-status]').textContent = fixture.route;
 document.querySelector('[data-qa-workflow-status]').textContent = policy.state === 'stale' ? 'Blocked: revalidate' : fixture.approval;
 document.querySelector('[data-qa-evidence-summary]').textContent = fixture.summary;
 document.querySelector('[data-qa-evidence-reference]').textContent = fixture.evidence.reference || 'none';
 document.querySelector('[data-qa-evidence-authority]').textContent = fixture.evidence.kind === 'durable' ? 'Durable evidence' : 'Not authoritative';
 document.querySelector('[data-qa-action="approve"]').disabled = true;
 document.querySelector('[data-qa-action="apply"]').disabled = true;
 document.querySelectorAll('[data-qa-fixture-state]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.qaFixtureState === state)));
 const live = document.querySelector('[data-qa-state-message]');
 live.textContent = fixture.label+': '+fixture.summary+' Synthetic actions remain disabled.';
}
document.querySelectorAll('[data-qa-fixture-state]').forEach(button => button.addEventListener('click', () => showNormativeFixture(button.dataset.qaFixtureState)));
document.querySelectorAll('[data-qa-graph-node]').forEach(button => button.addEventListener('click', () => {
 const live = document.querySelector('[data-qa-state-message]');
 live.textContent = button.textContent+' node selected. This is a projection; selection does not grant authority.';
}));
`;

export function renderNormativeMainViewHtml(): string {
  const nonce = crypto.randomBytes(16).toString("hex");
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style nonce="${nonce}">
    :root { color-scheme:dark; --cyan:#65e9ff; --purple:#9d82ff; --green:#73dba5; --red:#ff7a90; --bg:#09111f; --panel:#111c2e; --line:#2a4062; }
    * { box-sizing:border-box; }
    body { margin:0; min-width:280px; background:radial-gradient(circle at 50% 0,#17284a 0,#09111f 62%); color:#eaf3ff; font-family:var(--vscode-font-family); }
    .shell { min-height:100vh; display:grid; grid-template-rows:auto 1fr auto; }
    header { display:flex; align-items:center; justify-content:space-between; gap:18px; padding:14px 20px; border-bottom:1px solid var(--line); background:#0b1424d9; }
    h1 { margin:0; font-size:16px; letter-spacing:.12em; text-transform:uppercase; }
    .status-summary { display:flex; flex-wrap:wrap; gap:5px 12px; color:#b9c9df; font-size:11px; }
    .live { flex:none; color:var(--green); font-size:12px; }
    main { width:min(1220px,100%); margin:0 auto; display:grid; grid-template-columns:minmax(240px,.8fr) minmax(340px,1.2fr); align-content:start; gap:16px; padding:20px; }
    .surface { min-width:0; background:rgba(17,28,46,.95); border:1px solid var(--line); border-radius:14px; padding:16px; box-shadow:0 16px 40px #0003; }
    .surface h2 { margin:0 0 12px; font-size:15px; }
    .route-surface { align-self:start; }
    .orb { width:110px; height:110px; margin:8px auto 20px; border-radius:50%; background:radial-gradient(circle,#fff 0,#65e9ff 12%,#4f67b8 48%,#161c45 68%); box-shadow:0 0 30px #65e9ff55, inset 0 0 18px #fff8; }
    label { display:block; margin:12px 0 6px; color:#bdcde2; font-size:11px; text-transform:uppercase; letter-spacing:.08em; }
    input, textarea { width:100%; color:#f5f8ff; background:#08101d; border:1px solid #3a5074; border-radius:8px; padding:10px; font:13px var(--vscode-editor-font-family); }
    textarea { min-height:140px; resize:vertical; }
    button { margin-top:10px; border:1px solid #5d789f; background:#1b2a44; color:white; border-radius:8px; padding:8px 12px; cursor:pointer; }
    button:disabled { cursor:not-allowed; opacity:.5; }
    button:focus-visible, input:focus-visible, textarea:focus-visible { outline:3px solid var(--cyan); outline-offset:2px; }
    button.primary { background:#4b55a5; border-color:var(--purple); }
    button.danger { background:#5b2635; border-color:var(--red); }
    .cards { display:grid; gap:8px; margin-top:12px; }
    .card { border-left:3px solid var(--purple); background:#0b1525; padding:9px; border-radius:6px; font-size:12px; overflow-wrap:anywhere; }
    .card.success { border-color:var(--green); } .card.error { border-color:var(--red); }
    #preview { white-space:pre-wrap; max-height:240px; overflow:auto; background:#050b14; }
    .workflow-actions { display:flex; flex-wrap:wrap; gap:8px; }
    .workflow-actions button { margin-top:8px; }
    .normative-region { grid-column:1/-1; }
    footer { position:sticky; bottom:0; display:flex; align-items:center; gap:10px; padding:10px 20px; background:#0b1424; border-top:1px solid var(--line); font-size:12px; }
    ${NORMATIVE_VIEW_STYLES}
    @media(max-width:760px) { header { align-items:flex-start; } main { grid-template-columns:1fr; padding:12px; } .normative-region { grid-column:auto; } }
    @media(prefers-reduced-motion:reduce) { .orb { box-shadow:0 0 12px #65e9ff55; } }
  </style>
</head>
<body>
  <div class="shell" data-qa="normative-main-view">
    <header data-qa="top-bar">
      <h1>${WEBVIEW_VISIBLE_CONTRACT.title}</h1>
      <div class="status-summary" data-qa="status">
        <span data-qa="workspace-scope">Workspace: pending</span>
        <span data-qa="request-identity">Request: none</span>
        <span data-qa="capability-status">Bounded local capability</span>
        <span data-qa="route-status">Unrouted</span>
        <span data-qa="approval-status">No approval</span>
        <span data-qa="verification-status">No verification</span>
      </div>
      <span class="live" role="status" aria-live="polite">● ${WEBVIEW_VISIBLE_CONTRACT.liveLabel}</span>
    </header>
    <main data-qa="normative-regions">
      <section class="surface route-surface" data-qa="graph" data-qa-top-level="graph" aria-label="${WEBVIEW_VISIBLE_CONTRACT.hubLabel}">
        <h2>${WEBVIEW_VISIBLE_CONTRACT.hubLabel}</h2>
        <div class="orb" aria-hidden="true"></div>
        <label for="prompt">Prompt or command</label>
        <input id="prompt" data-qa="persistent-command-entry" type="text" autocomplete="off" placeholder="Discover workspace or explain a task">
        <button id="route" class="primary">Route</button>
        <div class="cards" id="routes" aria-live="polite"></div>
      </section>
      <section class="surface" data-qa="workflow" data-qa-top-level="workflow" aria-label="${WEBVIEW_VISIBLE_CONTRACT.workflowLabel}">
        <h2>${WEBVIEW_VISIBLE_CONTRACT.workflowLabel}</h2>
        <label for="target">Workspace-relative or absolute target</label>
        <input id="target" type="text" placeholder="src/example.ts">
        <label for="content">Exact content</label>
        <textarea id="content" spellcheck="false"></textarea>
        <button id="previewBtn">${WEBVIEW_VISIBLE_CONTRACT.previewLabel}</button>
        <div id="proposal" class="card" aria-live="polite">No proposed change.</div>
        <pre id="preview" class="card" tabindex="0"></pre>
        <div class="workflow-actions">
          <button id="apply" class="primary" disabled>${WEBVIEW_VISIBLE_CONTRACT.approveLabel}</button>
          <button id="reject" class="danger" disabled>${WEBVIEW_VISIBLE_CONTRACT.rejectLabel}</button>
        </div>
        <div class="cards" id="statusCards" aria-live="polite"></div>
      </section>
      <section class="surface normative-region" data-qa="projection-region" data-qa-top-level="projection" aria-label="Normative projection">
        ${renderNormativeMainViewPanel()}
      </section>
    </main>
    <footer data-qa="fallback" role="region" aria-label="Workflow status">
      <strong>${WEBVIEW_VISIBLE_CONTRACT.textFallbackLabel}</strong><span id="fallback">Ready</span>
    </footer>
  </div>
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    let activeProposal = null;
    const prompt = document.getElementById('prompt');
    ${BROWSER_PROPOSAL_VALIDATOR}
    ${NORMATIVE_VIEW_SCRIPT}
    document.getElementById('route').addEventListener('click', () => vscode.postMessage({type:'prompt',prompt:prompt.value}));
    prompt.addEventListener('keydown', event => {
      if(event.key === 'Enter') document.getElementById('route').click();
    });
    document.getElementById('previewBtn').addEventListener('click', () => vscode.postMessage({
      type:'preview',
      target:document.getElementById('target').value,
      content:document.getElementById('content').value
    }));
    document.getElementById('apply').addEventListener('click', () => activeProposal && vscode.postMessage({type:'apply',proposalId:activeProposal.id}));
    document.getElementById('reject').addEventListener('click', () => activeProposal && vscode.postMessage({type:'reject',proposalId:activeProposal.id}));
    function card(text, type='') {
      const element=document.createElement('div');
      element.className='card '+type;
      element.textContent=text;
      return element;
    }
    function closeProposalActions() {
      activeProposal=null;
      document.getElementById('apply').disabled=true;
      document.getElementById('reject').disabled=true;
    }
    window.addEventListener('message', event => {
      const message=event.data;
      if(message.type==='route') {
        const route=message.route;
        const valid=route && ['discovery','explanation','change','status'].includes(route.intent)
          && typeof route.summary==='string' && typeof route.explanation==='string';
        const box=document.getElementById('routes');
        box.replaceChildren(
          card(valid ? route.summary : 'Route unavailable',valid ? (route.intent==='change'?'success':'') : 'error'),
          card(valid ? route.explanation : 'Malformed route evidence was withheld.')
        );
        document.getElementById('fallback').textContent=valid ? route.summary+': '+route.explanation : 'Route evidence failed closed.';
        document.querySelector('[data-qa="route-status"]').textContent=valid ? route.intent : 'UNKNOWN';
        document.querySelector('[data-qa="request-identity"]').textContent=valid ? 'Request: routed' : 'Request: unknown';
      }
      if(message.type==='proposal') {
        const proposal=message.proposal;
        const valid=isEligibleBrowserProposal(proposal);
        activeProposal=valid ? proposal : null;
        document.getElementById('proposal').textContent=valid ? 'Proposed: '+proposal.relativePath+' | SHA-256 '+proposal.contentSha256 : 'Malformed proposal withheld.';
        document.getElementById('preview').textContent=valid ? proposal.preview : '';
        document.getElementById('apply').disabled=!valid;
        document.getElementById('reject').disabled=!valid;
        document.querySelector('[data-qa="approval-status"]').textContent=valid ? 'External approval required' : 'Failed closed';
        document.querySelector('[data-qa="verification-status"]').textContent=valid ? 'Freshness checked by apply authority' : 'Failed closed';
      }
      if(message.type==='status') {
        const box=document.getElementById('statusCards');
        box.replaceChildren(
          card('Workspace folders: '+((message.discovery?.workspaceFolders||[]).join(', ')||'none')),
          card('Declared capabilities: '+(message.discovery?.capabilities?.length||0)),
          card('Verified mutations: '+(message.mutations||[]).filter(mutation=>mutation.verified).length)
        );
        document.querySelector('[data-qa="workspace-scope"]').textContent='Workspace: '+((message.discovery?.workspaceFolders||[]).length||0)+' folder(s)';
        document.querySelector('[data-qa="capability-status"]').textContent='Capabilities: '+((message.discovery?.capabilities||[]).length||0);
        document.getElementById('fallback').textContent='Discovery '+(message.discovery?.scannedFiles||0)+' files; mutations '+(message.mutations||[]).length;
      }
      if(message.type==='applied') {
        closeProposalActions();
        document.getElementById('fallback').textContent=message.text;
        document.querySelector('[data-qa="approval-status"]').textContent='Externally approved';
        document.querySelector('[data-qa="verification-status"]').textContent=message.mutation?.verified ? 'Verified' : 'Verification failed';
      }
      if(message.type==='rejected') {
        closeProposalActions();
        document.getElementById('proposal').textContent=message.text || 'Proposal rejected.';
        document.querySelector('[data-qa="approval-status"]').textContent='Rejected';
        document.querySelector('[data-qa="verification-status"]').textContent='Closed';
        document.getElementById('fallback').textContent=message.text || 'Proposal rejected.';
      }
      if(message.type==='error') {
        closeProposalActions();
        document.querySelector('[data-qa="approval-status"]').textContent='Closed';
        document.querySelector('[data-qa="verification-status"]').textContent='Failed closed';
        document.getElementById('fallback').textContent='Error: '+message.text;
        document.getElementById('statusCards').replaceChildren(card(message.text,'error'));
      }
    });
    vscode.postMessage({type:'refresh'});
  </script>
</body>
</html>`;
}

export function renderNormativeSidebarHtml(): string {
  const nonce = crypto.randomBytes(16).toString("hex");
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style nonce="${nonce}">
    * { box-sizing:border-box; }
    body { margin:0; color:var(--vscode-foreground); background:var(--vscode-sideBar-background); font:13px var(--vscode-font-family); }
    main { display:grid; gap:12px; padding:12px; }
    h1 { margin:0; font-size:14px; }
    p { margin:0; color:var(--vscode-descriptionForeground); line-height:1.45; }
    button { width:100%; padding:8px 10px; border:1px solid var(--vscode-button-border,transparent); border-radius:4px; color:var(--vscode-button-foreground); background:var(--vscode-button-background); cursor:pointer; }
    button:hover { background:var(--vscode-button-hoverBackground); }
    button:focus-visible { outline:2px solid var(--vscode-focusBorder); outline-offset:2px; }
    dl { display:grid; grid-template-columns:auto 1fr; gap:5px 10px; margin:0; padding:10px; border:1px solid var(--vscode-sideBar-border,var(--vscode-panel-border)); border-radius:6px; font-size:12px; }
    dt { color:var(--vscode-descriptionForeground); } dd { margin:0; }
  </style>
</head>
<body>
  <main data-qa="normative-sidebar-launcher">
    <div><h1>Aro Evolution</h1><p>Launch the full Normative central hub for routing and approval-gated work.</p></div>
    <button id="openHub" type="button">Open Central Hub</button>
    <dl aria-label="Current workspace status">
      <dt>Workspace</dt><dd id="workspaceStatus">Scanning…</dd>
      <dt>Capabilities</dt><dd id="capabilityStatus">Pending</dd>
      <dt>Verified</dt><dd id="verificationStatus">0 mutations</dd>
      <dt>Proposals</dt><dd id="proposalStatus">0 pending</dd>
    </dl>
    <p id="sidebarMessage" role="status" aria-live="polite">Ready.</p>
  </main>
  <script nonce="${nonce}">
    const vscode=acquireVsCodeApi();
    document.getElementById('openHub').addEventListener('click', () => vscode.postMessage({type:'openHub'}));
    window.addEventListener('message', event => {
      const message=event.data;
      if(message.type==='status') {
        const folders=message.discovery?.workspaceFolders||[];
        const proposals=message.proposals||[];
        document.getElementById('workspaceStatus').textContent=folders.length ? folders.join(', ') : 'No folder';
        document.getElementById('capabilityStatus').textContent=String(message.discovery?.capabilities?.length||0);
        document.getElementById('verificationStatus').textContent=(message.mutations||[]).filter(item=>item.verified).length+' mutations';
        document.getElementById('proposalStatus').textContent=proposals.filter(item=>item.state==='proposed').length+' pending';
        document.getElementById('sidebarMessage').textContent='Workspace state refreshed.';
      }
      if(message.type==='error') document.getElementById('sidebarMessage').textContent='Error: '+message.text;
    });
    vscode.postMessage({type:'refresh'});
  </script>
</body>
</html>`;
}
