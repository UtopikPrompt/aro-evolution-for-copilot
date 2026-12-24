import * as crypto from "crypto";
import * as vscode from "vscode";
import {
  ARO_EXECUTION_MODE_CONFIGURATION_KEY,
  ARO_EXECUTION_MODE_CONFIGURATION_SECTION,
  AroExecutionMode,
  CommandExecutor,
  getAroExecutionMode,
  requestCopilotChatHandoff,
} from "./chatHandoff";
import { AroRequestBridge } from "./aroMirrorBridge";
import { AroDiagnostics, logAroDiagnostic } from "./aroDiagnostics";
import {
  AroChatModelHubDependencies,
  ARO_MODEL_CONFIGURATION_SECTION,
  ARO_MODEL_ID_CONFIGURATION_KEY,
  getAroChatModelState,
  persistAroChatModelSelection,
} from "./aroModelSelection";
import { ARO_MODEL_PROBE_COMMAND } from "./aroModelProbe";
import { DurableState, ReplyInbox } from "./state";
import { ARO_REPLY_MAX_CHARS } from "./types";

export function renderAroEvolutionHtml(): string {
  const nonce = crypto.randomBytes(16).toString("hex");
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style nonce="${nonce}">
    * { box-sizing: border-box; }
    html, body { height: 100%; }
    body {
      margin: 0;
      color: var(--vscode-foreground);
      background: var(--vscode-editor-background);
      font: 14px/1.55 var(--vscode-font-family);
    }
    .chat {
      display: grid;
      grid-template-rows: minmax(0, 1fr) auto;
      height: 100vh;
      min-height: 0;
    }
    .conversation {
      min-height: 0;
      overflow-y: auto;
      padding: 24px max(18px, calc((100% - 820px) / 2)) 32px;
      scroll-behavior: smooth;
    }
    .message {
      margin: 0 0 20px;
      padding: 0;
    }
    .message-label {
      display: block;
      margin-bottom: 5px;
      color: var(--vscode-descriptionForeground);
      font-size: 12px;
      font-weight: 600;
    }
    .message-body {
      margin: 0;
      max-width: 100%;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .status-message .message-body {
      color: var(--vscode-descriptionForeground);
      font-size: 12px;
    }
    .failed-message .message-body { color: var(--vscode-errorForeground); }
    .handoff-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 8px;
    }
    .handoff-actions button { min-width: 0; padding: 5px 10px; font-size: 12px; }
    .composer-region {
      padding: 12px max(18px, calc((100% - 820px) / 2)) 18px;
      border-top: 1px solid var(--vscode-panel-border);
      background: var(--vscode-editor-background);
    }
    .composer {
      display: grid;
      gap: 6px;
      padding: 8px;
      border: 1px solid var(--vscode-input-border, transparent);
      border-radius: 8px;
      background: var(--vscode-input-background);
      box-shadow: 0 2px 10px color-mix(in srgb, var(--vscode-widget-shadow) 35%, transparent);
    }
    textarea {
      width: 100%;
      min-width: 0;
      min-height: 44px;
      max-height: 180px;
      resize: none;
      overflow-y: auto;
      border: 0;
      outline: 0;
      color: var(--vscode-input-foreground);
      background: transparent;
      font: 14px/1.45 var(--vscode-editor-font-family);
    }
    textarea::placeholder { color: var(--vscode-input-placeholderForeground); }
    button {
      flex: 0 0 auto;
      min-width: 64px;
      padding: 8px 13px;
      border: 1px solid transparent;
      border-radius: 4px;
      color: var(--vscode-button-foreground);
      background: var(--vscode-button-background);
      font: inherit;
      cursor: pointer;
    }
    button:hover:not(:disabled) { background: var(--vscode-button-hoverBackground); }
    button:disabled { cursor: not-allowed; opacity: .55; }
    textarea:focus-visible, button:focus-visible {
      outline: 2px solid var(--vscode-focusBorder);
      outline-offset: 2px;
    }
    .composer-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      min-width: 0;
    }
    .composer-tools {
      display: flex;
      align-items: center;
      min-width: 0;
      gap: 8px;
    }
    .model-picker {
      position: relative;
      display: inline-flex;
      align-items: center;
      min-width: 0;
      max-width: min(360px, 100%);
      height: 30px;
      padding-left: 7px;
      color: var(--vscode-foreground);
      border: 1px solid var(--vscode-input-border, transparent);
      border-radius: 4px;
      background: var(--vscode-input-background);
    }
    .model-picker:focus-within {
      outline: 2px solid var(--vscode-focusBorder);
      outline-offset: 1px;
    }
    .model-picker-icon, .model-picker-chevron {
      flex: 0 0 auto;
      width: 14px;
      height: 14px;
      color: var(--vscode-descriptionForeground);
      pointer-events: none;
    }
    .model-picker select {
      width: 100%;
      min-width: 0;
      max-width: 300px;
      height: 28px;
      padding: 0 22px 0 6px;
      overflow: hidden;
      border: 0;
      outline: 0;
      color: inherit;
      background: transparent;
      font: 12px/1.2 var(--vscode-font-family);
      text-overflow: ellipsis;
      appearance: none;
      cursor: pointer;
    }
    .model-picker select:disabled {
      cursor: wait;
      opacity: .72;
    }
    .model-picker-chevron {
      position: absolute;
      right: 6px;
      width: 12px;
      height: 12px;
    }
    .model-status {
      margin: 0;
      color: var(--vscode-descriptionForeground);
      font-size: 11px;
    }
    .model-status:empty { display: none; }
    .model-status[data-error="true"] { color: var(--vscode-errorForeground); }
    .probe-status[data-pass="true"] { color: var(--vscode-testing-iconPassed, var(--vscode-foreground)); }
    .model-row {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      min-width: 0;
    }
    .probe-button {
      min-width: 0;
      height: 30px;
      padding: 5px 10px;
      color: var(--vscode-button-secondaryForeground);
      background: var(--vscode-button-secondaryBackground);
      font-size: 12px;
    }
    .probe-button:hover:not(:disabled) {
      background: var(--vscode-button-secondaryHoverBackground);
    }
    .model-control {
      display: grid;
      gap: 4px;
      min-width: 0;
    }
    @media (max-width: 520px) {
      .conversation, .composer-region { padding-left: 12px; padding-right: 12px; }
      .composer { gap: 6px; }
    }
    @media (prefers-reduced-motion: reduce) {
      .conversation { scroll-behavior: auto; }
    }
  </style>
</head>
<body>
  <main class="chat" data-qa="central-hub-chat" aria-label="Aro Evolution Central Hub">
    <section class="conversation" id="conversation" aria-label="Conversation" aria-live="polite" aria-relevant="additions">
    </section>

    <section class="composer-region" aria-label="Message composer">
      <form class="composer" id="chat-composer">
        <label for="chat-input" hidden>Message</label>
        <textarea id="chat-input" rows="1" aria-label="Message" placeholder="Message Aro Evolution" spellcheck="true"></textarea>
        <div class="composer-toolbar">
          <div class="composer-tools">
            <div class="model-control">
              <div class="model-row">
                <label class="model-picker" for="model-select">
                  <svg class="model-picker-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                    <path d="M8 1.5 14 5v6l-6 3.5L2 11V5l6-3.5Z" fill="none" stroke="currentColor" stroke-width="1.2"/>
                    <path d="m2.4 5.2 5.6 3 5.6-3M8 8.2v6" fill="none" stroke="currentColor" stroke-width="1.2"/>
                  </svg>
                  <select id="model-select" aria-label="Chat model" aria-describedby="model-status" disabled>
                    <option>Loading models…</option>
                  </select>
                  <svg class="model-picker-chevron" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
                    <path d="m3 4.5 3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
                  </svg>
                </label>
                <button class="probe-button" id="probe-button" type="button" aria-describedby="probe-status" aria-busy="false">Probe</button>
              </div>
              <p class="model-status" id="model-status" role="status" aria-live="polite"></p>
              <p class="model-status probe-status" id="probe-status" role="status" aria-live="polite" aria-atomic="true"></p>
            </div>
          </div>
          <button id="send-button" type="submit" disabled>Send</button>
        </div>
      </form>
    </section>
  </main>
  <script nonce="${nonce}">
    const form = document.getElementById('chat-composer');
    const input = document.getElementById('chat-input');
    const sendButton = document.getElementById('send-button');
    const conversation = document.getElementById('conversation');
    const modelSelect = document.getElementById('model-select');
    const modelStatus = document.getElementById('model-status');
    const probeButton = document.getElementById('probe-button');
    const probeStatus = document.getElementById('probe-status');
    const vscode = acquireVsCodeApi();
    let sending = false;
    let probing = false;
    const requests = new Map();
    const handoffDecisions = new Map();
    const handoffReplies = new Set();
    let generation = 0;

    function appendMessage(label, text, kind) {
      const article = document.createElement('article');
      article.className = 'message ' + kind + '-message';
      const author = document.createElement('span');
      author.className = 'message-label';
      author.textContent = label;
      const body = document.createElement('p');
      body.className = 'message-body';
      body.textContent = text;
      article.append(author, body);
      conversation.appendChild(article);
      conversation.scrollTop = conversation.scrollHeight;
      return body;
    }

    function appendHandoffDecisionActions(status, requestId) {
      const actions = document.createElement('div');
      actions.className = 'handoff-actions';
      const confirm = document.createElement('button');
      confirm.type = 'button';
      confirm.textContent = 'Confirm';
      const notCompleted = document.createElement('button');
      notCompleted.type = 'button';
      notCompleted.textContent = 'Not Completed';
      const recordDecision = (type) => {
        confirm.disabled = true;
        notCompleted.disabled = true;
        status.textContent = 'Recording decision…';
        vscode.postMessage({ type, requestId });
      };
      confirm.addEventListener('click', () => recordDecision('confirmHandoff'));
      notCompleted.addEventListener('click', () => recordDecision('handoffNotCompleted'));
      actions.append(confirm, notCompleted);
      status.closest('.message').appendChild(actions);
      handoffDecisions.set(requestId, { status, actions });
    }

    function resizeInput() {
      input.style.height = 'auto';
      input.style.height = Math.min(input.scrollHeight, 180) + 'px';
      sendButton.disabled = sending || input.value.trim().length === 0;
    }

    function submitMessage() {
      const message = input.value;
      if (sending || message.trim().length === 0) return;
      appendMessage('You', message, 'user');
      const status = appendMessage('Handoff', 'Sending…', 'status');
      conversation.dataset.pendingStatus = '';
      status.dataset.pending = 'true';
      sending = true;
      input.value = '';
      resizeInput();
      vscode.postMessage({ type: 'handoffMission', mission: message });
      input.focus();
    }

    function appendModelOption(value, label, selected) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      option.selected = selected;
      modelSelect.appendChild(option);
    }

    function renderModelState(state) {
      if (!state || !Array.isArray(state.models) || typeof state.configuredModelId !== 'string') {
        modelSelect.replaceChildren();
        appendModelOption('', 'Models unavailable', true);
        modelSelect.disabled = true;
        modelStatus.textContent = 'The model list could not be read.';
        modelStatus.dataset.error = 'true';
        return;
      }

      const configuredId = state.configuredModelId;
      const models = state.models.filter((model) =>
        model && typeof model.id === 'string' && model.id.length > 0
        && typeof model.name === 'string' && model.name.length > 0
      );
      modelSelect.replaceChildren();
      appendModelOption('', 'Chat-selected model', configuredId === '');
      for (const model of models) {
        appendModelOption(model.id, model.name, configuredId === model.id);
      }
      if (configuredId && !models.some((model) => model.id === configuredId)) {
        const unavailable = document.createElement('option');
        unavailable.value = configuredId;
        unavailable.textContent = 'Configured model unavailable';
        unavailable.selected = true;
        unavailable.disabled = true;
        modelSelect.appendChild(unavailable);
      }
      modelSelect.disabled = models.length === 0 && Boolean(state.error);
      modelStatus.textContent = state.error
        ? state.error
        : models.length === 0
          ? 'No Copilot Chat models are currently available.'
          : configuredId && !models.some((model) => model.id === configuredId)
            ? 'The configured model is unavailable. Select an available model.'
            : '';
      modelStatus.dataset.error = state.error || (configuredId && !models.some((model) => model.id === configuredId))
        ? 'true'
        : 'false';
    }

    window.addEventListener('message', (event) => {
      const message = event.data;
      if (!message || typeof message !== 'object') return;
      if (message.type === 'modelState') {
        renderModelState(message.state);
        return;
      }
      if (message.type === 'modelProbeResult') {
        probing = false;
        probeButton.disabled = false;
        probeButton.setAttribute('aria-busy', 'false');
        probeButton.textContent = 'Probe';
        const passed = message.ok === true;
        const detail = typeof message.message === 'string'
          ? message.message
          : 'The probe returned an invalid result.';
        probeStatus.textContent = (passed ? 'Probe passed. ' : 'Probe failed. ') + detail;
        probeStatus.dataset.error = passed ? 'false' : 'true';
        probeStatus.dataset.pass = passed ? 'true' : 'false';
        return;
      }
      if (message.type === 'handoffReply') {
        if (
          typeof message.requestId !== 'string'
          || !/^native-[0-9a-f-]{36}$/.test(message.requestId)
          || typeof message.text !== 'string'
          || message.text.length === 0
          || message.text.length > ${ARO_REPLY_MAX_CHARS}
          || handoffReplies.has(message.requestId)
        ) return;
        handoffReplies.add(message.requestId);
        appendMessage('Aro reply', message.text, 'assistant');
        return;
      }
      if (message.type === 'handoffDecisionRecorded') {
        if (typeof message.requestId !== 'string') return;
        if (message.status !== 'Confirm' && message.status !== 'Not Completed') return;
        const decision = handoffDecisions.get(message.requestId);
        if (!decision) return;
        decision.actions.remove();
        decision.status.textContent = 'Decision recorded: ' + message.status + '.';
        handoffDecisions.delete(message.requestId);
        return;
      }
      if (message.type === 'handoffRegistered') {
        if (message.generation < generation) return;
        generation = message.generation;
        const pending = conversation.querySelector('[data-pending="true"]');
        if (pending) {
          requests.set(message.requestId, {
            sequence: 0,
            terminal: false,
            status: pending,
            response: null
          });
          delete pending.dataset.pending;
        }
        return;
      }
      if (message.type === 'handoffResult') {
        sending = false;
        if (!message.ok) {
          const pending = conversation.querySelector('[data-pending="true"]');
          if (pending) {
            pending.textContent = message.error;
            pending.closest('.message').classList.add('failed-message');
            delete pending.dataset.pending;
          }
        } else {
          const registered = requests.get(message.requestId);
          if (registered) {
            registered.status.textContent = 'Handoff opened in Copilot Chat.';
          } else {
            const pending = conversation.querySelector('[data-pending="true"]');
            if (pending) {
              pending.textContent = 'Handoff opened in Copilot Chat. Awaiting confirmation.';
              delete pending.dataset.pending;
              if (
                message.confirmationRequired === true
                && typeof message.requestId === 'string'
                && !/^native-[0-9a-f-]{36}$/.test(message.requestId)
              ) {
                appendHandoffDecisionActions(pending, message.requestId);
              }
            }
          }
        }
        resizeInput();
        input.focus();
        return;
      }
      if (!['started', 'chunk', 'completed', 'cancelled', 'failed'].includes(message.type)) return;
      const active = requests.get(message.requestId);
      if (!active || message.generation !== generation || active.terminal) return;
      if (!Number.isSafeInteger(message.sequence) || message.sequence !== active.sequence + 1) return;
      if (message.type === 'chunk' && typeof message.text !== 'string') return;
      if (message.type === 'failed' && typeof message.error !== 'string') return;
      active.sequence = message.sequence;
      if (message.type === 'started') {
        active.status.textContent = 'Aro started responding…';
        return;
      }
      if (message.type === 'chunk') {
        if (!active.response) {
          active.response = appendMessage('Aro', '', 'assistant');
        }
        active.response.textContent += message.text;
        return;
      }
      active.terminal = true;
      if (message.type === 'completed') {
        active.status.textContent = 'Aro response completed.';
      } else if (message.type === 'cancelled') {
        active.status.textContent = 'Aro response cancelled.';
      } else {
        active.status.textContent = message.error;
        active.status.closest('.message').classList.add('failed-message');
      }
    });

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submitMessage();
    });

    input.addEventListener('input', resizeInput);
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        submitMessage();
      }
    });
    modelSelect.addEventListener('change', () => {
      modelSelect.disabled = true;
      modelStatus.textContent = 'Saving model…';
      modelStatus.dataset.error = 'false';
      vscode.postMessage({ type: 'selectChatModel', modelId: modelSelect.value });
    });
    probeButton.addEventListener('click', () => {
      if (probing) return;
      probing = true;
      probeButton.disabled = true;
      probeButton.setAttribute('aria-busy', 'true');
      probeButton.textContent = 'Probing…';
      probeStatus.textContent = 'Probing selected model…';
      probeStatus.dataset.error = 'false';
      probeStatus.dataset.pass = 'false';
      vscode.postMessage({ type: 'probeSelectedModel' });
    });
    resizeInput();
    vscode.postMessage({ type: 'requestModelState' });
  </script>
</body>
</html>`;
}

export class AroEvolutionPanel {
  public static current: AroEvolutionPanel | undefined;
  private readonly mirrorConnection: { generation: number; dispose(): void };
  private readonly replyConnection: { generation: number; dispose(): void };

  private constructor(
    private readonly panel: vscode.WebviewPanel,
    private readonly bridge: AroRequestBridge,
    private readonly replyInbox: ReplyInbox,
    private readonly state: DurableState,
    private readonly diagnostics?: AroDiagnostics,
  ) {
    const modelDependencies = createAroChatModelHubDependencies();
    const replyConnection = this.replyInbox.connect(
      (message) => this.panel.webview.postMessage(message),
    );
    this.replyConnection = replyConnection;
    this.panel.webview.onDidReceiveMessage(async (message: unknown) => {
      await handleAroEvolutionHubMessage(message, {
        executeCommand: (command, ...args) => vscode.commands.executeCommand(command, ...args),
        postMessage: (outbound) => this.panel.webview.postMessage(outbound),
        showErrorMessage: (error) => vscode.window.showErrorMessage(error),
        bridge: this.bridge,
        replyInbox: this.replyInbox,
        state: this.state,
        diagnostics: this.diagnostics,
        modelSelection: modelDependencies,
        getExecutionMode: () =>
          getAroExecutionMode((key) =>
            vscode.workspace.getConfiguration(ARO_EXECUTION_MODE_CONFIGURATION_SECTION)
              .get<unknown>(key),
          ),
      });
    });
    this.panel.webview.html = renderAroEvolutionHtml();
    this.mirrorConnection = bridge.connect((event) => {
      void this.panel.webview.postMessage(event).then(
        () => undefined,
        () => undefined,
      );
    });
    this.panel.onDidDispose(() => {
      this.mirrorConnection.dispose();
      this.replyConnection.dispose();
      AroEvolutionPanel.current = undefined;
      logAroDiagnostic(this.diagnostics, "hub_panel_disposed");
    });
  }

  static async open(
    extensionUri: vscode.Uri,
    state: DurableState,
    bridge: AroRequestBridge,
    replyInbox: ReplyInbox,
    diagnostics?: AroDiagnostics,
    source = "unknown",
    title = "Aro Evolution",
  ): Promise<AroEvolutionPanel> {
    logAroDiagnostic(diagnostics, "hub_open_requested", { source });
    try {
      if (AroEvolutionPanel.current) {
        AroEvolutionPanel.current.panel.reveal(vscode.ViewColumn.One);
        logAroDiagnostic(diagnostics, "hub_panel_revealed", { source });
        return AroEvolutionPanel.current;
      }
      const panel = vscode.window.createWebviewPanel(
        "aroEvolutionHub",
        title,
        vscode.ViewColumn.One,
        { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [extensionUri] },
      );
      logAroDiagnostic(diagnostics, "hub_panel_created", { source });
      AroEvolutionPanel.current = new AroEvolutionPanel(
        panel,
        bridge,
        replyInbox,
        state,
        diagnostics,
      );
      return AroEvolutionPanel.current;
    } catch (error) {
      logAroDiagnostic(diagnostics, "hub_open_failed", {
        source,
        failureType: error instanceof Error ? "error" : typeof error,
      });
      throw error;
    }
  }
}

export interface AroEvolutionHubMessageDependencies {
  executeCommand: CommandExecutor;
  postMessage: (message: unknown) => Thenable<boolean>;
  showErrorMessage: (message: string) => Thenable<string | undefined>;
  bridge: AroRequestBridge;
  replyInbox: ReplyInbox;
  state: DurableState;
  diagnostics?: AroDiagnostics;
  modelSelection?: AroChatModelHubDependencies;
  getExecutionMode: () => AroExecutionMode;
}

export async function handleAroEvolutionHubMessage(
  message: unknown,
  dependencies: AroEvolutionHubMessageDependencies,
): Promise<void> {
  if (isRequestModelStateMessage(message)) {
    if (dependencies.modelSelection) {
      await postModelState(dependencies, await getAroChatModelState(dependencies.modelSelection));
    }
    return;
  }
  if (isSelectChatModelMessage(message)) {
    if (dependencies.modelSelection) {
      await postModelState(
        dependencies,
        await persistAroChatModelSelection(
          message.modelId,
          dependencies.modelSelection,
        ),
      );
    }
    return;
  }
  if (isProbeSelectedModelMessage(message)) {
    await postModelProbeResult(dependencies);
    return;
  }
  if (isConfirmHandoffMessage(message)) {
    if (await dependencies.state.confirmHandoff(message.requestId)) {
      await postHandoffDecisionRecorded(dependencies, message.requestId, "Confirm");
    }
    return;
  }
  if (isHandoffNotCompletedMessage(message)) {
    if (await dependencies.state.markHandoffNotCompleted(message.requestId)) {
      await postHandoffDecisionRecorded(
        dependencies,
        message.requestId,
        "Not Completed",
      );
    }
    return;
  }
  if (!isHandoffMissionMessage(message)) return;
  const executionMode = dependencies.getExecutionMode();
  if (executionMode === "native") {
    const requestId = `native-${crypto.randomUUID()}`;
    const replyCredential = dependencies.replyInbox.issue(requestId);
    await dependencies.state.recordHandoff(requestId);
    logAroDiagnostic(dependencies.diagnostics, "reply_issued", { requestId });
    const result = await requestCopilotChatHandoff(
      message.mission,
      dependencies.executeCommand,
      "",
      dependencies.diagnostics,
      "native",
      replyCredential,
    );
    if (!result.ok) {
      dependencies.replyInbox.closeAsTerminal(requestId);
      await dependencies.state.markHandoffNotCompleted(requestId);
    }
    try {
      await dependencies.postMessage({
        type: "handoffResult",
        ...result,
        requestId,
        generation: 0,
        confirmationRequired: result.ok,
      });
    } catch {
      // Native handoff status is non-fatal when the Hub is unavailable.
    }
    if (!result.ok) {
      await dependencies.showErrorMessage(result.error);
    }
    return;
  }
  const registered = dependencies.bridge.register();
  try {
    await dependencies.postMessage({
      type: "handoffRegistered",
      requestId: registered.requestId,
      generation: registered.generation,
    });
  } catch {
    // The native Chat/model stream continues even when the Hub is unavailable.
  }

  const result = await requestCopilotChatHandoff(
    message.mission,
    dependencies.executeCommand,
    registered.transportMetadata,
    dependencies.diagnostics,
  );
  if (!result.ok) {
    dependencies.bridge.fail(registered.requestId, result.error);
    await dependencies.showErrorMessage(result.error);
  }
  try {
    await dependencies.postMessage({
      type: "handoffResult",
      ...result,
      requestId: registered.requestId,
      generation: registered.generation,
    });
  } catch {
    // Mirroring is non-fatal; command submission and the model stream have continued.
  }
}

async function postModelState(
  dependencies: AroEvolutionHubMessageDependencies,
  state: Awaited<ReturnType<typeof getAroChatModelState>>,
): Promise<void> {
  try {
    await dependencies.postMessage({ type: "modelState", state });
  } catch {
    // A model-state notification is non-fatal when the Hub has been disposed.
  }
}

async function postHandoffDecisionRecorded(
  dependencies: AroEvolutionHubMessageDependencies,
  requestId: string,
  status: "Confirm" | "Not Completed",
): Promise<void> {
  try {
    await dependencies.postMessage({
      type: "handoffDecisionRecorded",
      requestId,
      status,
    });
  } catch {
    // The durable decision remains recorded when the Hub is unavailable.
  }
}

async function postModelProbeResult(
  dependencies: AroEvolutionHubMessageDependencies,
): Promise<void> {
  let result: unknown;
  try {
    result = await dependencies.executeCommand(ARO_MODEL_PROBE_COMMAND);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    try {
      await dependencies.postMessage({
        type: "modelProbeResult",
        ok: false,
        message: `The probe command could not run. ${detail}`,
      });
    } catch {
      // A probe result is non-fatal when the Hub has been disposed.
    }
    return;
  }

  const candidate = typeof result === "object" && result !== null
    ? result as Record<string, unknown>
    : undefined;
  const ok = candidate?.status === "first_chunk";
  const message = typeof candidate?.message === "string" && candidate.message.trim()
    ? candidate.message
    : "The probe command returned no usable result.";
  try {
    await dependencies.postMessage({ type: "modelProbeResult", ok, message });
  } catch {
    // A probe result is non-fatal when the Hub has been disposed.
  }
}

function createAroChatModelHubDependencies(): AroChatModelHubDependencies {
  const configuration = () =>
    vscode.workspace.getConfiguration(ARO_MODEL_CONFIGURATION_SECTION);
  return {
    selectChatModels: typeof vscode.lm?.selectChatModels === "function"
      ? (selector) => vscode.lm.selectChatModels(selector)
      : undefined,
    getConfiguredModelId: () =>
      configuration().get<string>(ARO_MODEL_ID_CONFIGURATION_KEY, ""),
    saveModelId: (modelId) => configuration().update(
      ARO_MODEL_ID_CONFIGURATION_KEY,
      modelId,
      vscode.ConfigurationTarget.Workspace,
    ),
  };
}

function isHandoffMissionMessage(
  value: unknown,
): value is { type: "handoffMission"; mission: string } {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return candidate.type === "handoffMission"
    && typeof candidate.mission === "string";
}

function isRequestModelStateMessage(
  value: unknown,
): value is { type: "requestModelState" } {
  return typeof value === "object"
    && value !== null
    && (value as Record<string, unknown>).type === "requestModelState";
}

function isSelectChatModelMessage(
  value: unknown,
): value is { type: "selectChatModel"; modelId: string } {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return candidate.type === "selectChatModel"
    && typeof candidate.modelId === "string";
}

function isProbeSelectedModelMessage(
  value: unknown,
): value is { type: "probeSelectedModel" } {
  return typeof value === "object"
    && value !== null
    && (value as Record<string, unknown>).type === "probeSelectedModel";
}

function isConfirmHandoffMessage(
  value: unknown,
): value is { type: "confirmHandoff"; requestId: string } {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return candidate.type === "confirmHandoff"
    && typeof candidate.requestId === "string";
}

function isHandoffNotCompletedMessage(
  value: unknown,
): value is { type: "handoffNotCompleted"; requestId: string } {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return candidate.type === "handoffNotCompleted"
    && typeof candidate.requestId === "string";
}
