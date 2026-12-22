import * as crypto from "crypto";
import * as path from "path";
import * as vscode from "vscode";
import { discoverWorkspace } from "./discovery";
import { handleHubLauncherMessage } from "./hubLauncher";
import { NORMATIVE_VIEW_SCRIPT, NORMATIVE_VIEW_STYLES, renderNormativeMainViewHtml, renderNormativeMainViewPanel, renderNormativeSidebarHtml } from "./normativeMainView";
import { routePrompt } from "./router";
import { applyApprovedProposal, assertProposalFresh, createApprovalDigest, createProposal, sha256, StaleProposalError, validateWorkspaceTarget } from "./snapshot";
import { DurableState } from "./state";
import { WEBVIEW_VISIBLE_CONTRACT } from "./webviewContract";
import { BROWSER_PROPOSAL_VALIDATOR } from "./webviewProposal";

export function renderAroEvolutionHtml(): string {
  const nonce = crypto.randomBytes(16).toString("hex");
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style nonce="${nonce}">
    :root { color-scheme: dark; --cyan:#65e9ff; --purple:#9d82ff; --green:#73dba5; --red:#ff7a90; --bg:#09111f; --panel:#111c2e; }
    * { box-sizing:border-box; }
    body { margin:0; background:radial-gradient(circle at 50% 20%,#17284a 0,#09111f 62%); color:#eaf3ff; font-family:var(--vscode-font-family); }
    .shell { min-height:100vh; display:grid; grid-template-rows:auto 1fr auto; }
    header { display:flex; align-items:center; justify-content:space-between; padding:12px 18px; border-bottom:1px solid #263958; }
    h1 { margin:0; font-size:16px; letter-spacing:.12em; text-transform:uppercase; }
    .live { color:var(--green); font-size:12px; }
    main { display:grid; grid-template-columns:minmax(260px,1fr) minmax(300px,1.4fr); gap:16px; padding:16px; }
    .hub,.workflow { background:rgba(17,28,46,.94); border:1px solid #263958; border-radius:14px; padding:16px; }
    .orb { width:110px;height:110px;margin:20px auto;border-radius:50%; background:radial-gradient(circle,#fff 0,#65e9ff 12%,#4f67b8 48%,#161c45 68%); box-shadow:0 0 30px #65e9ff55, inset 0 0 18px #fff8; }
    label { display:block; margin:12px 0 6px; font-size:12px; text-transform:uppercase; letter-spacing:.08em; }
    input,textarea { width:100%; color:#f5f8ff; background:#08101d; border:1px solid #3a5074; border-radius:8px; padding:10px; font:13px var(--vscode-editor-font-family); }
    textarea { min-height:110px; resize:vertical; }
    button { margin-top:10px; border:1px solid #5d789f; background:#1b2a44; color:white; border-radius:8px; padding:8px 12px; cursor:pointer; }
    button:focus-visible,input:focus-visible,textarea:focus-visible { outline:3px solid var(--cyan); outline-offset:2px; }
    button.primary { background:#4b55a5; border-color:#9d82ff; }
    button.danger { background:#5b2635; border-color:var(--red); }
    .cards { display:grid; gap:8px; margin-top:12px; }
    .card { border-left:3px solid var(--purple); background:#0b1525; padding:9px; border-radius:6px; font-size:12px; }
    .card.success { border-color:var(--green); } .card.error { border-color:var(--red); }
    #preview { white-space:pre-wrap; max-height:220px; overflow:auto; background:#050b14; }
    footer { position:sticky; bottom:0; display:flex; align-items:center; gap:10px; padding:10px 16px; background:#0b1424; border-top:1px solid #263958; font-size:12px; }
    @media(max-width:760px){ main { grid-template-columns:1fr; } }
    @media(prefers-reduced-motion:reduce){ .orb { box-shadow:0 0 12px #65e9ff55; } }
    ${NORMATIVE_VIEW_STYLES}
  </style>
</head>
<body>
<div class="shell" data-qa="normative-main-view">
  <header data-qa="top-bar"><h1>${WEBVIEW_VISIBLE_CONTRACT.title}</h1><span data-qa="status"><span data-qa="workspace-scope">Workspace: pending</span> · <span data-qa="request-identity">Request: none</span> · <span data-qa="capability-status">Bounded local capability</span> · <span data-qa="route-status">Unrouted</span> · <span data-qa="approval-status">No approval</span> · <span data-qa="verification-status">No verification</span></span><span id="live" class="live" role="status" aria-live="polite">● ${WEBVIEW_VISIBLE_CONTRACT.liveLabel}</span></header>
  <main data-qa="operations-graph">
    <section class="hub" data-qa="graph" aria-label="${WEBVIEW_VISIBLE_CONTRACT.hubLabel}">
      <div class="orb" aria-hidden="true"></div>
      <label for="prompt">Prompt or command</label>
      <input id="prompt" data-qa="persistent-command-entry" type="text" autocomplete="off" placeholder="Discover workspace or explain a task">
      <button id="route" class="primary">Route</button>
      <div class="cards" id="routes" aria-live="polite"></div>
    </section>
    <section class="workflow" data-qa="workflow" aria-label="${WEBVIEW_VISIBLE_CONTRACT.workflowLabel}">
      <h2>Workflow</h2>
      <label for="target">Workspace-relative or absolute target</label>
      <input id="target" type="text" placeholder="src/example.ts">
      <label for="content">Exact content</label>
      <textarea id="content" spellcheck="false"></textarea>
      <button id="previewBtn">${WEBVIEW_VISIBLE_CONTRACT.previewLabel}</button>
      <div id="proposal" class="card" aria-live="polite">No proposed change.</div>
      <pre id="preview" class="card" tabindex="0"></pre>
      <button id="apply" class="primary" disabled>${WEBVIEW_VISIBLE_CONTRACT.approveLabel}</button>
      <button id="reject" class="danger" disabled>${WEBVIEW_VISIBLE_CONTRACT.rejectLabel}</button>
      <div class="cards" id="statusCards"></div>
      ${renderNormativeMainViewPanel()}
    </section>
  </main>
  <footer data-qa="fallback" role="region" aria-label="Workflow status"><strong>${WEBVIEW_VISIBLE_CONTRACT.textFallbackLabel}</strong><span id="fallback">Ready</span></footer>
</div>
<script nonce="${nonce}">
const vscode = acquireVsCodeApi();
let activeProposal = null;
const prompt = document.getElementById('prompt');
${BROWSER_PROPOSAL_VALIDATOR}
${NORMATIVE_VIEW_SCRIPT}
document.getElementById('route').addEventListener('click', () => vscode.postMessage({type:'prompt',prompt:prompt.value}));
prompt.addEventListener('keydown', e => { if(e.key === 'Enter') document.getElementById('route').click(); });
document.getElementById('previewBtn').addEventListener('click', () => vscode.postMessage({type:'preview',target:document.getElementById('target').value,content:document.getElementById('content').value}));
document.getElementById('apply').addEventListener('click', () => activeProposal && vscode.postMessage({type:'apply',proposalId:activeProposal.id}));
document.getElementById('reject').addEventListener('click', () => activeProposal && vscode.postMessage({type:'reject',proposalId:activeProposal.id}));
function card(text, type=''){ const div=document.createElement('div'); div.className='card '+type; div.textContent=text; return div; }
window.addEventListener('message', event => {
 const message=event.data;
 if(message.type==='route'){
  const route=message.route;
  const valid=route && ['discovery','explanation','change','status'].includes(route.intent)
   && typeof route.summary==='string' && typeof route.explanation==='string';
  const box=document.getElementById('routes');
  box.replaceChildren(card(valid ? route.summary : 'Route unavailable',valid ? (route.intent==='change'?'success':'') : 'error'),card(valid ? route.explanation : 'Malformed route evidence was withheld.'));
  document.getElementById('fallback').textContent=valid ? route.summary+': '+route.explanation : 'Route evidence failed closed.';
  document.querySelector('[data-qa="route-status"]').textContent=valid ? route.intent : 'UNKNOWN';
  document.querySelector('[data-qa="request-identity"]').textContent=valid ? 'Request: routed' : 'Request: unknown';
 }
 if(message.type==='proposal'){
  const proposal=message.proposal;
  const valid=isEligibleBrowserProposal(proposal);
  activeProposal=valid ? proposal : null;
  document.getElementById('proposal').textContent=valid ? 'Proposed: '+proposal.relativePath+' | SHA-256 '+proposal.contentSha256 : 'Malformed proposal withheld.';
  document.getElementById('preview').textContent=valid ? proposal.preview : '';
  document.getElementById('apply').disabled=!valid; document.getElementById('reject').disabled=!valid;
  document.querySelector('[data-qa="approval-status"]').textContent='External approval required';
  document.querySelector('[data-qa="verification-status"]').textContent=valid ? 'Freshness checked by apply authority' : 'Failed closed';
 }
 if(message.type==='status'){
  const box=document.getElementById('statusCards'); box.replaceChildren();
  box.appendChild(card('Workspace folders: '+((message.discovery?.workspaceFolders||[]).join(', ')||'none')));
  box.appendChild(card('Declared capabilities: '+(message.discovery?.capabilities?.length||0)));
  box.appendChild(card('Verified mutations: '+(message.mutations||[]).filter(m=>m.verified).length));
  document.querySelector('[data-qa="workspace-scope"]').textContent='Workspace: '+((message.discovery?.workspaceFolders||[]).length||0)+' folder(s)';
  document.querySelector('[data-qa="capability-status"]').textContent='Capabilities: '+((message.discovery?.capabilities||[]).length||0);
  document.getElementById('fallback').textContent='Discovery '+(message.discovery?.scannedFiles||0)+' files; mutations '+(message.mutations||[]).length;
 }
 if(message.type==='applied'){ activeProposal=null; document.getElementById('apply').disabled=true; document.getElementById('reject').disabled=true; document.getElementById('fallback').textContent=message.text; document.querySelector('[data-qa="approval-status"]').textContent='Externally approved'; document.querySelector('[data-qa="verification-status"]').textContent=message.mutation?.verified ? 'Verified' : 'Verification failed'; }
 if(message.type==='error'){ activeProposal=null; document.getElementById('apply').disabled=true; document.getElementById('reject').disabled=true; document.querySelector('[data-qa="approval-status"]').textContent='Closed'; document.querySelector('[data-qa="verification-status"]').textContent='Failed closed'; document.getElementById('fallback').textContent='Error: '+message.text; document.getElementById('statusCards').replaceChildren(card(message.text,'error')); }
});
vscode.postMessage({type:'refresh'});
</script>
</body>
</html>`;
}

class AroEvolutionWebviewController {
  private discovery: Awaited<ReturnType<typeof discoverWorkspace>> | undefined;

  constructor(
    private readonly state: DurableState,
    private readonly postMessage: (message: unknown) => unknown,
  ) {}

  async refresh(): Promise<void> {
    this.discovery = await discoverWorkspace(
      (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri.fsPath),
    );
    await this.state.saveDiscovery(this.discovery);
    this.postStatus();
  }

  private postStatus(): void {
    this.postMessage({
      type: "status",
      discovery: this.discovery,
      mutations: this.state.getMutations(),
      proposals: this.state.getProposals(),
    });
  }

  async handleMessage(message: { type?: string; prompt?: string; target?: string; content?: string; proposalId?: string }): Promise<void> {
    switch (message.type) {
      case "refresh":
        await this.refresh();
        break;
      case "prompt": {
        this.discovery = await discoverWorkspace((vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri.fsPath));
        await this.state.saveDiscovery(this.discovery);
        this.postMessage({ type: "route", route: routePrompt(message.prompt ?? "", this.discovery) });
        break;
      }
      case "preview":
        await this.previewChange(message.target ?? "", message.content ?? "");
        break;
      case "apply":
        await this.applyChange(message.proposalId ?? "");
        break;
      case "reject": {
        const proposal = this.state.getProposals().find((item) => item.id === message.proposalId);
        if (proposal) {
          proposal.state = "rejected";
          await this.state.saveProposal(proposal);
          this.postMessage({ type: "rejected", text: `Proposal rejected: ${proposal.relativePath}` });
          this.postStatus();
        }
        break;
      }
    }
  }

  private async previewChange(target: string, content: string): Promise<void> {
    const roots = (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri.fsPath);
    if (!roots.length) {
      this.postMessage({ type: "error", text: "Open at least one workspace folder before proposing a change." });
      return;
    }
    const error = await validateWorkspaceTarget(target, roots);
    if (error) {
      this.postMessage({ type: "error", text: error });
      return;
    }
    const absolutePath = path.normalize(path.isAbsolute(target) ? path.resolve(target) : path.resolve(roots[0], target));
    const relativePath = path.relative(roots[0], absolutePath).replace(/\\/g, "/");
    const id = `${Date.now()}-${sha256(absolutePath + "\0" + content).slice(0, 12)}`;
    try {
      const proposal = await createProposal(id, absolutePath, relativePath, content);
      await this.state.saveProposal(proposal);
      this.postMessage({ type: "proposal", proposal });
      this.postStatus();
    } catch (error) {
      this.postMessage({ type: "error", text: error instanceof Error ? error.message : "Unable to create the proposal." });
    }
  }

  private async applyChange(proposalId: string): Promise<void> {
    const proposal = this.state.getProposals().find((item) => item.id === proposalId);
    if (!proposal) {
      this.postMessage({ type: "error", text: "Proposal no longer exists." });
      return;
    }
    if (proposal.state !== "proposed"
      || !proposal.absolutePath
      || !proposal.relativePath
      || !/^[a-f0-9]{64}$/.test(proposal.contentSha256)
      || !/^[a-f0-9]{64}$/.test(proposal.preChangeSha256)
      || typeof proposal.preChangeExisted !== "boolean") {
      this.postMessage({ type: "error", text: "Proposal is malformed or no longer eligible for external approval." });
      return;
    }
    try {
      await assertProposalFresh(proposal);
    } catch (error) {
      await this.state.saveProposal(Object.freeze({ ...proposal, state: "rejected" as const }));
      this.postStatus();
      this.postMessage({
        type: "error",
        text: error instanceof StaleProposalError ? error.message : "Unable to verify the proposal against the current workspace state.",
      });
      return;
    }
    const exactPreview = proposal.preview || "(empty content)";
    const answer = await vscode.window.showInformationMessage(
      `Approve exact file change?\n${proposal.relativePath}\nSHA-256: ${proposal.contentSha256}\n\nPreview:\n${exactPreview.slice(0, 4000)}${exactPreview.length > 4000 ? "\n[Preview truncated in approval dialog]" : ""}`,
      { modal: true },
      "Approve",
      "Reject",
    );
    if (answer !== "Approve") {
      await this.state.saveProposal(Object.freeze({ ...proposal, state: "rejected" as const }));
      this.postMessage({ type: "rejected", text: `External approval rejected: ${proposal.relativePath}` });
      this.postStatus();
      return;
    }
    const approved = Object.freeze({ ...proposal, state: "approved" as const, approvedAt: new Date().toISOString() });
    const scopedApproval = Object.freeze({ ...approved, approvalDigest: createApprovalDigest(approved) });
    await this.state.saveProposal(scopedApproval);
    try {
      await assertProposalFresh(scopedApproval);
      const mutation = await applyApprovedProposal(scopedApproval);
      await this.state.saveMutation(mutation);
      await this.state.saveProposal(Object.freeze({ ...scopedApproval, state: "applied" as const }));
      this.postMessage({
        type: "applied",
        mutation,
        text: mutation.verified ? `Verified write: ${proposal.relativePath}` : `Write failed verification: ${proposal.relativePath}`,
      });
      this.postStatus();
    } catch (error) {
      await this.state.saveProposal(Object.freeze({ ...scopedApproval, state: "rejected" as const }));
      this.postMessage({ type: "error", text: error instanceof Error ? error.message : "The approved write could not be completed." });
      this.postStatus();
    }
  }
}

export class AroEvolutionPanel {
  public static current: AroEvolutionPanel | undefined;
  private readonly controller: AroEvolutionWebviewController;

  private constructor(
    private readonly panel: vscode.WebviewPanel,
    state: DurableState,
  ) {
    this.controller = new AroEvolutionWebviewController(state, (message) => this.panel.webview.postMessage(message));
    this.panel.webview.html = renderNormativeMainViewHtml();
    this.panel.webview.onDidReceiveMessage((message) => this.controller.handleMessage(message));
    this.panel.onDidDispose(() => { AroEvolutionPanel.current = undefined; });
  }

  static async open(extensionUri: vscode.Uri, state: DurableState): Promise<AroEvolutionPanel> {
    if (AroEvolutionPanel.current) {
      AroEvolutionPanel.current.panel.reveal(vscode.ViewColumn.One);
      await AroEvolutionPanel.current.controller.refresh();
      return AroEvolutionPanel.current;
    }
    const panel = vscode.window.createWebviewPanel(
      "aroEvolutionHub",
      "Aro Evolution",
      vscode.ViewColumn.One,
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [extensionUri] },
    );
    AroEvolutionPanel.current = new AroEvolutionPanel(panel, state);
    await AroEvolutionPanel.current.controller.refresh();
    return AroEvolutionPanel.current;
  }
}

export class AroEvolutionSidebarProvider implements vscode.WebviewViewProvider {
  private controller: AroEvolutionWebviewController | undefined;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly state: DurableState,
  ) {}

  async resolveWebviewView(webviewView: vscode.WebviewView): Promise<void> {
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.extensionUri],
    };
    webviewView.webview.html = renderNormativeSidebarHtml();
    this.controller = new AroEvolutionWebviewController(
      this.state,
      (message) => webviewView.webview.postMessage(message),
    );
    webviewView.webview.onDidReceiveMessage(async (message) => {
      if (await handleHubLauncherMessage(message, (command) => vscode.commands.executeCommand(command))) return;
      await this.controller?.handleMessage(message);
    });
    await this.controller.refresh();
  }
}
