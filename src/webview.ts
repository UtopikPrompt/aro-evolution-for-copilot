import * as crypto from "crypto";
import * as vscode from "vscode";
import { AroDiagnostics, logAroDiagnostic } from "./aroDiagnostics";
import {
  AroChatModelHubDependencies,
  AroChatModelState,
  ARO_MODEL_CONFIGURATION_SECTION,
  ARO_MODEL_ID_CONFIGURATION_KEY,
  getAroChatModelState,
  persistAroChatModelSelection,
} from "./aroModelSelection";
import {
  AroModelProbeResult,
  probeConfiguredAroModel,
} from "./aroModelProbe";
import { HubDirectLmEvent, HubDirectLmRunner } from "./hubDirectLmRunner";
import { DurableState, HubDirectLmOutcome } from "./state";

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
    .history,
    .history *,
    .conversation,
    .conversation *,
    .model-status {
      -webkit-app-region: no-drag;
      -webkit-user-drag: none;
      -webkit-user-select: text !important;
      user-select: text !important;
    }
    .chat {
      display: grid;
      grid-template-rows: auto minmax(0, 1fr) auto;
      height: 100vh;
      min-height: 0;
    }
    .history {
      min-height: 0;
      max-height: 30vh;
      overflow-y: auto;
      padding: 8px max(18px, calc((100% - 820px) / 2));
      border-bottom: 1px solid var(--vscode-panel-border);
      color: var(--vscode-descriptionForeground);
      font-size: 12px;
    }
    .history summary { cursor: pointer; font-weight: 600; }
    .history ul { margin: 6px 0 0; padding: 0; list-style: none; }
    .history li { overflow-wrap: anywhere; }
    .history p { margin: 6px 0 0; color: var(--vscode-errorForeground); }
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
    .composer-region {
      padding: 10px max(18px, calc((100% - 820px) / 2)) 16px;
      border-top: 1px solid var(--vscode-panel-border);
      background: var(--vscode-editor-background);
      cursor: text;
    }
    .composer {
      display: grid;
      gap: 4px;
      padding: 11px 11px 9px 13px;
      border: 1px solid color-mix(
        in srgb,
        var(--vscode-input-border, var(--vscode-panel-border)) 72%,
        transparent
      );
      border-radius: 18px;
      background: color-mix(in srgb, var(--vscode-input-background) 90%, #111111);
      box-shadow: 0 3px 14px color-mix(in srgb, var(--vscode-widget-shadow) 32%, transparent);
    }
    textarea {
      width: 100%;
      min-width: 0;
      min-height: 42px;
      max-height: 180px;
      padding: 3px 4px 0;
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
    button:focus-visible {
      outline: 2px solid var(--vscode-focusBorder);
      outline-offset: 2px;
    }
    .composer-toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      justify-content: space-between;
      gap: 8px;
      min-width: 0;
    }
    .model-control {
      display: grid;
      flex: 1 1 280px;
      gap: 4px;
      min-width: 0;
    }
    .model-label {
      color: var(--vscode-descriptionForeground);
      font-size: 12px;
      font-weight: 600;
    }
    .model-picker-row {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    .model-picker {
      width: 100%;
      min-width: 0;
      min-height: 32px;
      padding: 5px 28px 5px 8px;
      overflow: hidden;
      border: 1px solid var(--vscode-input-border, var(--vscode-panel-border));
      border-radius: 4px;
      color: var(--vscode-input-foreground);
      background-color: var(--vscode-input-background);
      font: inherit;
      text-overflow: ellipsis;
    }
    .model-picker:focus-visible {
      outline: 2px solid var(--vscode-focusBorder);
      outline-offset: 1px;
    }
    .model-picker:disabled { color: var(--vscode-disabledForeground); }
    .model-refresh {
      min-width: 0;
      padding: 6px 9px;
      border-color: var(--vscode-button-border, transparent);
      color: var(--vscode-button-secondaryForeground);
      background: var(--vscode-button-secondaryBackground);
    }
    .model-refresh:hover:not(:disabled) {
      background: var(--vscode-button-secondaryHoverBackground);
    }
    .model-refresh[hidden] { display: none; }
    .model-status {
      margin: 0;
      min-height: 18px;
      color: var(--vscode-descriptionForeground);
      font-size: 11px;
      overflow-wrap: anywhere;
    }
    .model-status-error { color: var(--vscode-errorForeground); }
    .model-probe-status {
      margin: 0;
      min-height: 18px;
      color: var(--vscode-descriptionForeground);
      font-size: 11px;
      overflow-wrap: anywhere;
    }
    .model-probe-status-error { color: var(--vscode-errorForeground); }
    .model-probe-status-notice {
      color: var(--vscode-editorWarning-foreground, var(--vscode-foreground));
    }
    .model-probe-status-success {
      color: var(--vscode-testing-iconPassed, var(--vscode-foreground));
    }
    .model-probe-status[hidden] { display: none; }
    .composer-actions {
      display: flex;
      align-items: center;
      flex: 0 0 auto;
      gap: 4px;
      margin-left: auto;
    }
    .composer-action {
      display: inline-grid;
      place-items: center;
      width: 32px;
      min-width: 32px;
      height: 32px;
      padding: 0;
      border: 0;
      border-radius: 10px;
      color: var(--vscode-descriptionForeground);
      background: transparent;
    }
    .composer-action:hover:not(:disabled) {
      color: var(--vscode-foreground);
      background: color-mix(in srgb, var(--vscode-foreground) 10%, transparent);
    }
    .composer-action svg {
      width: 17px;
      height: 17px;
    }
    .composer-action[hidden] { display: none; }
    .send-action {
      color: var(--vscode-button-foreground);
      background: var(--vscode-button-background);
    }
    .send-action:hover:not(:disabled) {
      background: var(--vscode-button-hoverBackground);
    }
    @media (max-width: 520px) {
      .conversation, .composer-region { padding-left: 12px; padding-right: 12px; }
      .composer { gap: 4px; padding-left: 11px; }
      .composer-toolbar { align-items: flex-end; }
    }
    @media (prefers-reduced-motion: reduce) {
      .conversation { scroll-behavior: auto; }
    }
  </style>
</head>
<body>
  <main class="chat" data-qa="central-hub-chat" aria-label="Aro Evolution Central Hub">
    <details class="history">
      <summary>Recent runs</summary>
      <p id="history-warning" role="alert" hidden>The latest run status could not be saved for this workspace.</p>
      <ul id="history-list" aria-label="Recent runs"></ul>
    </details>

    <section class="conversation" id="conversation" aria-label="Conversation" aria-live="polite" aria-relevant="additions">
    </section>

    <section class="composer-region" aria-label="Message composer">
      <form class="composer" id="chat-composer">
        <label for="chat-input" hidden>Message</label>
        <textarea id="chat-input" rows="1" aria-label="Message" placeholder="Message Aro Evolution" spellcheck="true"></textarea>
        <div class="composer-toolbar">
          <div class="model-control">
            <label class="model-label" for="model-select">Copilot model</label>
            <div class="model-picker-row">
              <select class="model-picker" id="model-select" aria-describedby="model-status" aria-busy="true" disabled>
                <option value="">Loading Copilot models…</option>
              </select>
              <button class="model-refresh" id="model-probe" type="button" aria-label="Probe selected Copilot model" title="Probe selected Copilot model" aria-describedby="model-probe-status" aria-busy="false" hidden>Probe</button>
              <button class="model-refresh" id="model-refresh" type="button" aria-label="Refresh Copilot models" hidden>Refresh</button>
            </div>
            <p class="model-status" id="model-status" role="status" aria-live="polite">Loading available Copilot models…</p>
            <p class="model-probe-status" id="model-probe-status" role="status" aria-live="polite" hidden></p>
          </div>
          <div class="composer-actions" aria-label="Composer actions">
            <button class="composer-action" id="stop-button" type="button" aria-label="Stop response" title="Stop response" hidden>
              <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                <rect x="4" y="4" width="8" height="8" rx="1.5" fill="currentColor"/>
              </svg>
            </button>
            <button class="composer-action send-action" id="send-button" type="submit" aria-label="Send message" title="Send message" disabled>
              <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                <path d="m3 8 10-5-3.8 10-1.7-3.9L3 8Z" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </button>
          </div>
        </div>
      </form>
    </section>
  </main>
  <script nonce="${nonce}">
    const form = document.getElementById('chat-composer');
    const input = document.getElementById('chat-input');
    const sendButton = document.getElementById('send-button');
    const composerRegion = document.querySelector('.composer-region');
    const conversation = document.getElementById('conversation');
    const vscode = acquireVsCodeApi();
    const historyList = document.getElementById('history-list');
    const historyWarning = document.getElementById('history-warning');
    const modelSelect = document.getElementById('model-select');
    const modelStatus = document.getElementById('model-status');
    const modelRefresh = document.getElementById('model-refresh');
    const modelProbe = document.getElementById('model-probe');
    const modelProbeStatus = document.getElementById('model-probe-status');
    let sending = false;
    let modelPending = true;
    let modelProbePending = false;
    let modelProbeRequestSequence = 0;
    let activeModelProbeId = null;
    let modelState = { models: [], configuredModelId: '', error: null };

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

    function renderHistory(message) {
      if (!Array.isArray(message.runs)) return;
      historyWarning.hidden = message.saved !== false;
      const lines = message.runs.map((run) => [
        run.status,
        new Date(run.startedAt).toLocaleString(),
        run.modelId || 'no model',
        'tool calls: ' + run.toolCallCount,
        run.errorCode,
        run.runId
      ].filter(Boolean).join(' · '));
      if (lines.length === 0) lines.push('No runs recorded.');
      historyList.replaceChildren(...lines.map((line) => {
        const item = document.createElement('li');
        item.textContent = line;
        return item;
      }));
    }

    function resizeInput() {
      input.style.height = 'auto';
      input.style.height = Math.min(input.scrollHeight, 180) + 'px';
      const selectedMatches = modelState.models.filter(
        (model) => model && model.id === modelState.configuredModelId
      );
      const modelReady = !modelPending
        && selectedMatches.length === 1
        && modelState.configuredModelId.length > 0;
      sendButton.disabled = sending
        || modelProbePending
        || input.value.trim().length === 0
        || !modelReady;
      sendButton.title = modelProbePending
        ? 'Wait for the Copilot model probe to finish before sending'
        : modelReady
          ? 'Send message'
          : 'Select a Copilot model before sending';
      sendButton.setAttribute(
        'aria-label',
        modelProbePending
          ? 'Send message unavailable while the Copilot model probe is running'
          : modelReady
            ? 'Send message'
            : 'Send message (select a Copilot model first)'
      );
      modelSelect.disabled = modelPending || sending || modelState.models.length === 0;
      modelProbe.hidden = !modelReady;
      modelProbe.disabled = !modelReady || modelProbePending || sending;
      modelProbe.textContent = modelProbePending ? 'Probing…' : 'Probe';
      modelProbe.setAttribute('aria-busy', modelProbePending ? 'true' : 'false');
      modelProbe.setAttribute(
        'aria-label',
        modelProbePending
          ? 'Probing selected Copilot model'
          : sending
            ? 'Probe unavailable while a Hub run is active'
            : 'Probe selected Copilot model'
      );
      modelProbe.title = modelProbePending
        ? 'Probing selected Copilot model'
        : sending
          ? 'Probe is unavailable while a Hub run is active'
          : 'Probe selected Copilot model';
      modelRefresh.disabled = modelPending || modelProbePending || sending;
      modelSelect.disabled = modelSelect.disabled || modelProbePending;
    }

    function setModelPending(status) {
      modelPending = true;
      modelSelect.setAttribute('aria-busy', 'true');
      modelSelect.setAttribute('aria-invalid', 'false');
      modelRefresh.hidden = true;
      modelStatus.className = 'model-status';
      modelStatus.textContent = status;
      if (!modelProbePending) {
        modelProbeStatus.hidden = true;
        modelProbeStatus.textContent = '';
      }
      resizeInput();
    }

    function setModelProbePending(status, probeId) {
      if (typeof probeId !== 'string' || probeId.length === 0) return;
      if (activeModelProbeId !== null && activeModelProbeId !== probeId) return;
      activeModelProbeId = probeId;
      modelProbePending = true;
      modelProbeStatus.hidden = false;
      modelProbeStatus.className = 'model-probe-status';
      modelProbeStatus.textContent = boundedHubText(
        typeof status === 'string' && status.length > 0
          ? status
          : 'Probing the selected Copilot model…',
        600
      );
      resizeInput();
    }

    function boundedHubText(value, limit) {
      const text = String(value);
      return text.length <= limit ? text : text.slice(0, limit - 1) + '…';
    }

    function finishModelProbe(message) {
      if (
        typeof message.probeId !== 'string'
        || activeModelProbeId !== message.probeId
      ) return;
      modelProbePending = false;
      activeModelProbeId = null;
      const result = message && typeof message.result === 'object' && message.result !== null
        ? message.result
        : {};
      const status = typeof result.status === 'string' && result.status.length > 0
        ? result.status
        : 'probe_failed';
      const detail = typeof result.message === 'string' && result.message.length > 0
        ? result.message
        : 'The selected Copilot model probe did not return a result.';
      const passed = status === 'first_chunk';
      modelProbeStatus.hidden = false;
      modelProbeStatus.className = 'model-probe-status '
        + (passed ? 'model-probe-status-success' : 'model-probe-status-error');
      modelProbeStatus.textContent = boundedHubText(
        (passed ? 'Probe passed: ' : 'Probe failed (' + status + '): ') + detail,
        800
      );
      resizeInput();
    }

    function rejectModelProbe(message) {
      if (
        typeof message.probeId !== 'string'
        || activeModelProbeId !== message.probeId
      ) return;
      modelProbePending = false;
      activeModelProbeId = null;
      modelProbeStatus.hidden = false;
      modelProbeStatus.className = 'model-probe-status model-probe-status-notice';
      modelProbeStatus.textContent = boundedHubText(
        typeof message.error === 'string' && message.error.length > 0
          ? 'Probe not started: ' + message.error
          : 'Probe not started because the Hub is busy.',
        800
      );
      resizeInput();
    }

    function renderModelState(message) {
      const models = Array.isArray(message.models)
        ? message.models.filter((model) => (
            model
            && typeof model.id === 'string'
            && model.id.length > 0
            && typeof model.name === 'string'
          ))
        : [];
      modelState = {
        models,
        configuredModelId: typeof message.configuredModelId === 'string'
          ? message.configuredModelId
          : '',
        error: typeof message.error === 'string' && message.error.length > 0
          ? message.error
          : null
      };
      modelPending = false;
      modelSelect.setAttribute('aria-busy', 'false');

      const placeholder = document.createElement('option');
      placeholder.value = '';
      placeholder.disabled = true;
      placeholder.textContent = models.length > 0 ? 'Select a model' : 'No models available';
      const options = models.map((model) => {
        const option = document.createElement('option');
        option.value = model.id;
        option.textContent = model.name === model.id
          ? model.id
          : model.name + ' — ' + model.id;
        const details = [model.family, model.version].filter(Boolean).join(' · ');
        if (details) option.title = details;
        return option;
      });
      modelSelect.replaceChildren(placeholder, ...options);

      const selectedMatches = models.filter(
        (model) => model.id === modelState.configuredModelId
      );
      const selected = selectedMatches.length === 1 ? selectedMatches[0] : null;
      modelSelect.value = selected ? selected.id : '';
      modelSelect.setAttribute('aria-invalid', modelState.error ? 'true' : 'false');
      modelRefresh.hidden = !modelState.error && models.length > 0;

      modelStatus.className = 'model-status'
        + (modelState.error ? ' model-status-error' : '');
      if (modelState.error) {
        modelStatus.textContent = modelState.error;
      } else if (selected) {
        modelStatus.textContent = 'Selected: '
          + selected.name
          + (selected.name === selected.id ? '' : ' (' + selected.id + ')');
      } else {
        modelStatus.textContent = 'Select a Copilot model in this Hub to enable Send.';
      }
      resizeInput();
    }

    const stopButton = document.getElementById('stop-button');
    let activeRun = null;

    function setSending(value) {
      sending = value;
      stopButton.hidden = !value;
      stopButton.disabled = true;
      resizeInput();
    }

    function submitMessage() {
      const message = input.value;
      const exactSelectionCount = modelState.models.filter(
        (model) => model && model.id === modelState.configuredModelId
      ).length;
      if (
        sending
        || modelProbePending
        || modelPending
        || exactSelectionCount !== 1
        || modelState.configuredModelId.length === 0
        || message.trim().length === 0
      ) return;
      appendMessage('You', message, 'user');
      activeRun = {
        runId: null,
        status: appendMessage('Run', 'Sending…', 'status'),
        response: null,
        hasText: false
      };
      input.value = '';
      setSending(true);
      vscode.postMessage({ type: 'hubSend', mission: message });
      input.focus();
    }

    function setRunProgress(text) {
      if (!stopButton.disabled) activeRun.status.textContent = text;
    }

    function finishRun(text, failed) {
      activeRun.status.textContent = text;
      if (failed) activeRun.status.closest('.message').classList.add('failed-message');
      activeRun = null;
      setSending(false);
    }

    function handleRunEvent(message) {
      if (!activeRun) return;
      if (message.type === 'hubRunRejected') {
        if (activeRun.runId === null) finishRun(String(message.error), true);
        return;
      }
      if (message.type === 'hubRunStarted') {
        if (activeRun.runId !== null || typeof message.runId !== 'string') return;
        activeRun.runId = message.runId;
        stopButton.disabled = false;
        setRunProgress('Waiting for the model…');
        return;
      }
      if (message.runId !== activeRun.runId) return;
      if (message.type === 'hubRunText') {
        if (typeof message.text !== 'string' || message.text.length === 0) return;
        if (!activeRun.response) activeRun.response = appendMessage('Aro', '', 'assistant');
        activeRun.response.textContent += message.text;
        activeRun.hasText = true;
        setRunProgress('Aro is responding…');
        return;
      }
      if (message.type === 'hubRunTool') {
        activeRun.response = null;
        setRunProgress('Running aro_g1_probe…');
        return;
      }
      if (message.type !== 'hubRunFinished') return;
      if (message.status === 'completed') {
        finishRun(activeRun.hasText ? 'Completed.' : 'Completed. The model returned no text.', false);
      } else if (message.status === 'cancelled') {
        finishRun('Stopped.', false);
      } else {
        finishRun(String(message.error), true);
      }
    }

    stopButton.addEventListener('click', () => {
      if (!activeRun || typeof activeRun.runId !== 'string') return;
      const runId = activeRun.runId;
      finishRun('Stopped.', false);
      vscode.postMessage({ type: 'hubStop', runId });
      input.focus();
    });

    modelSelect.addEventListener('change', () => {
      const modelId = modelSelect.value;
      if (!modelId) return;
      setModelPending('Saving Copilot model selection…');
      vscode.postMessage({ type: 'hubSelectModel', modelId });
    });

    modelRefresh.addEventListener('click', () => {
      setModelPending('Loading available Copilot models…');
      vscode.postMessage({ type: 'hubRefreshModels' });
    });

    modelProbe.addEventListener('click', () => {
      if (modelProbePending || modelPending || sending) return;
      const matches = modelState.models.filter(
        (model) => model && model.id === modelState.configuredModelId
      );
      if (modelState.configuredModelId.length === 0 || matches.length !== 1) return;
      const probeId = 'hub-probe-' + (++modelProbeRequestSequence);
      setModelProbePending('Probing the selected Copilot model…', probeId);
      vscode.postMessage({ type: 'hubProbeModel', probeId });
    });

    window.addEventListener('message', (event) => {
      const message = event.data;
      if (!message || typeof message !== 'object') return;
      if (message.type === 'hubModelPending') {
        setModelPending(
          typeof message.status === 'string' && message.status.length > 0
            ? message.status
            : 'Loading available Copilot models…'
        );
        return;
      }
      if (message.type === 'hubModelState') {
        renderModelState(message);
        return;
      }
      if (message.type === 'hubHistory') {
        renderHistory(message);
        return;
      }
      if (message.type === 'hubModelProbePending') {
        setModelProbePending(message.status, message.probeId);
        return;
      }
      if (message.type === 'hubModelProbeRejected') {
        rejectModelProbe(message);
        return;
      }
      if (message.type === 'hubModelProbeResult') {
        finishModelProbe(message);
        return;
      }
      if (typeof message.type === 'string' && message.type.startsWith('hubRun')) {
        handleRunEvent(message);
      }
    });

    if (composerRegion) {
      composerRegion.addEventListener('click', (event) => {
        if (!(event.target instanceof Element)) return;
        if (event.target.closest('button, select, option, textarea, input, a')) return;
        input.focus();
      });
    }

    document.addEventListener('copy', (event) => {
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed || selection.rangeCount === 0) return;
      const range = selection.getRangeAt(0);
      const history = document.querySelector('.history');
      if (
        (!history || !range.intersectsNode(history))
        && !range.intersectsNode(conversation)
      ) return;
      const text = selection.toString();
      if (!text || !event.clipboardData) return;
      event.clipboardData.setData('text/plain', text);
      event.preventDefault();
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
    resizeInput();
    vscode.postMessage({ type: 'hubReady' });
  </script>
</body>
</html>`;
}

export class AroEvolutionPanel {
  public static current: AroEvolutionPanel | undefined;
  // Outlives a panel, like the runs it owns.
  private static hubRunner: HubDirectLmRunner | undefined;
  private static hubOperationLock: HubOperationLock | undefined;

  private constructor(
    private readonly panel: vscode.WebviewPanel,
    private readonly state: DurableState,
    private readonly diagnostics?: AroDiagnostics,
    private readonly canSendRequest?: (
      model: vscode.LanguageModelChat,
    ) => boolean | undefined,
  ) {
    const runner = AroEvolutionPanel.hubRunner ??= new HubDirectLmRunner({
      getConfiguredModelId: () =>
        vscode.workspace.getConfiguration(ARO_MODEL_CONFIGURATION_SECTION)
          .get<string>(ARO_MODEL_ID_CONFIGURATION_KEY, ""),
      saveOutcome: (outcome) => state.saveHubDirectLmOutcome(outcome),
      canSendRequest,
      diagnostics,
    });
    const operationLock = AroEvolutionPanel.hubOperationLock ??= new HubOperationLock();
    const postMessage = createOrderedHubMessagePoster(
      (outbound: unknown) => this.panel.webview.postMessage(outbound),
    );
    const modelSelection: AroChatModelHubDependencies = {
      selectChatModels: typeof vscode.lm?.selectChatModels === "function"
        ? (selector) => vscode.lm.selectChatModels(selector)
        : undefined,
      getConfiguredModelId: () =>
        vscode.workspace.getConfiguration(ARO_MODEL_CONFIGURATION_SECTION)
          .get<string>(ARO_MODEL_ID_CONFIGURATION_KEY, ""),
      saveModelId: (modelId) =>
        vscode.workspace.getConfiguration(ARO_MODEL_CONFIGURATION_SECTION).update(
          ARO_MODEL_ID_CONFIGURATION_KEY,
          modelId,
          vscode.ConfigurationTarget.Workspace,
        ),
    };
    const modelStateController = new HubModelStateController(postMessage, modelSelection);
    const modelProbeController = new HubModelProbeController(
      postMessage,
      () => probeConfiguredAroModel(diagnostics, canSendRequest),
    );
    const refreshModelState = () => {
      void modelStateController.refresh();
    };
    const configurationConnection = vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration(
        `${ARO_MODEL_CONFIGURATION_SECTION}.${ARO_MODEL_ID_CONFIGURATION_KEY}`,
      )) {
        refreshModelState();
      }
    });
    const modelListConnection = vscode.lm.onDidChangeChatModels(refreshModelState);
    const historyConnection = state.connectHubRunHistory((outcomes, saved) => {
      postToHub(postMessage, toHubHistoryMessage(outcomes, saved));
    });
    this.panel.webview.onDidReceiveMessage(async (message: unknown) => {
      await handleAroEvolutionHubMessage(message, {
        postMessage,
        showErrorMessage: (error) => vscode.window.showErrorMessage(error),
        runner,
        state: this.state,
        modelSelection,
        modelStateController,
        modelProbeController,
        operationLock,
      });
    });
    this.panel.webview.html = renderAroEvolutionHtml();
    this.panel.onDidDispose(() => {
      configurationConnection.dispose();
      modelListConnection.dispose();
      historyConnection.dispose();
      runner.stop();
      AroEvolutionPanel.current = undefined;
      logAroDiagnostic(this.diagnostics, "hub_panel_disposed");
    });
  }

  static async open(
    extensionUri: vscode.Uri,
    state: DurableState,
    diagnostics?: AroDiagnostics,
    source = "unknown",
    title = "Aro Evolution",
    canSendRequest?: (
      model: vscode.LanguageModelChat,
    ) => boolean | undefined,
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
        state,
        diagnostics,
        canSendRequest,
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
  postMessage: (message: unknown) => Thenable<boolean>;
  showErrorMessage: (message: string) => Thenable<string | undefined>;
  runner: HubDirectLmRunner;
  state: DurableState;
  modelSelection: AroChatModelHubDependencies;
  modelStateController?: HubModelStateController;
  probeSelectedModel?: () => PromiseLike<AroModelProbeResult>;
  modelProbeController?: HubModelProbeController;
  operationLock?: HubOperationLock;
}

export async function handleAroEvolutionHubMessage(
  message: unknown,
  dependencies: AroEvolutionHubMessageDependencies,
): Promise<void> {
  if (isHubStopMessage(message)) {
    dependencies.runner.stop(message.runId);
    return;
  }
  if (isHubReadyMessage(message)) {
    const { outcomes, saved } = await dependencies.state.readHubDirectLmHistory();
    postToHub(dependencies.postMessage, toHubHistoryMessage(outcomes, saved));
    await getHubModelStateController(dependencies).refresh();
    return;
  }
  if (isHubRefreshModelsMessage(message)) {
    await getHubModelStateController(dependencies).refresh();
    return;
  }
  if (isHubSelectModelMessage(message)) {
    await getHubModelStateController(dependencies).select(message.modelId);
    return;
  }
  if (isHubProbeModelMessage(message)) {
    const operationLock = getHubOperationLock(dependencies);
    const lease = operationLock.tryAcquire("probe");
    if (!lease) {
      postHubModelProbeRejected(
        dependencies,
        message.probeId,
        operationLock.activeKind(),
      );
      return;
    }
    try {
      await getHubModelProbeController(dependencies).probe(message.probeId);
    } finally {
      operationLock.release(lease);
    }
    return;
  }
  if (!isHubSendMessage(message)) return;
  const operationLock = getHubOperationLock(dependencies);
  const lease = operationLock.tryAcquire("run");
  if (!lease) {
    postHubRunBusy(dependencies, operationLock.activeKind());
    return;
  }
  try {
    await dependencies.runner.run(
      message.mission,
      (event) => postHubRunEvent(dependencies, event),
    );
  } finally {
    // Identity-checked release: a stale terminal/finally path cannot release a newer lease.
    operationLock.release(lease);
  }
}

function postHubRunEvent(
  dependencies: AroEvolutionHubMessageDependencies,
  event: HubDirectLmEvent,
): void {
  postToHub(dependencies.postMessage, event);
  if (event.type === "hubRunFinished" && event.status === "failed") {
    void dependencies.showErrorMessage(event.error);
  }
}

type HubOperationKind = "probe" | "run";

class HubOperationLease {
  public constructor(public readonly kind: HubOperationKind) {}
}

class HubOperationLock {
  private active: HubOperationLease | undefined;

  public tryAcquire(kind: HubOperationKind): HubOperationLease | undefined {
    if (this.active) return undefined;
    const lease = new HubOperationLease(kind);
    this.active = lease;
    return lease;
  }

  public release(lease: HubOperationLease): void {
    if (this.active === lease) this.active = undefined;
  }

  public activeKind(): HubOperationKind | undefined {
    return this.active?.kind;
  }
}

const hubOperationLocks = new WeakMap<HubDirectLmRunner, HubOperationLock>();

function getHubOperationLock(
  dependencies: AroEvolutionHubMessageDependencies,
): HubOperationLock {
  if (dependencies.operationLock) return dependencies.operationLock;
  let lock = hubOperationLocks.get(dependencies.runner);
  if (!lock) {
    lock = new HubOperationLock();
    hubOperationLocks.set(dependencies.runner, lock);
  }
  return lock;
}

function postHubModelProbeRejected(
  dependencies: AroEvolutionHubMessageDependencies,
  probeId: string,
  activeKind: HubOperationKind | undefined,
): void {
  postToHub(dependencies.postMessage, {
    type: "hubModelProbeRejected",
    probeId,
    error: activeKind === "probe"
      ? "Another Copilot model probe is already in progress."
      : activeKind === "run"
        ? "A Hub run is in progress. Wait for it to finish before probing the model."
        : "The Hub is busy and cannot start the model probe right now.",
  });
}

function postHubRunBusy(
  dependencies: AroEvolutionHubMessageDependencies,
  activeKind: HubOperationKind | undefined,
): void {
  postToHub(dependencies.postMessage, {
    type: "hubRunRejected",
    error: activeKind === "probe"
      ? "A Copilot model probe is in progress. Wait for it to finish before sending."
      : activeKind === "run"
        ? "A Hub run is already in progress. Wait for it to finish or stop it."
        : "The Hub is busy and cannot start the run right now.",
  });
}

class HubModelProbeController {
  public constructor(
    private readonly postMessage: AroEvolutionHubMessageDependencies["postMessage"],
    private readonly probeSelectedModel: () => PromiseLike<AroModelProbeResult>,
  ) {}

  public async probe(probeId: string): Promise<void> {
    postToHub(this.postMessage, {
      type: "hubModelProbePending",
      probeId,
      status: "Probing the selected Copilot model…",
    });
    try {
      const result = await this.probeSelectedModel();
      postToHub(this.postMessage, {
        type: "hubModelProbeResult",
        probeId,
        result,
      });
    } catch {
      postToHub(this.postMessage, {
        type: "hubModelProbeResult",
        probeId,
        result: {
          status: "probe_failed",
          message:
            "The selected Copilot model probe could not complete in the extension.",
        },
      });
    }
  }
}

const hubModelProbeControllers = new WeakMap<
  AroEvolutionHubMessageDependencies,
  HubModelProbeController
>();

function getHubModelProbeController(
  dependencies: AroEvolutionHubMessageDependencies,
): HubModelProbeController {
  if (dependencies.modelProbeController) return dependencies.modelProbeController;
  let controller = hubModelProbeControllers.get(dependencies);
  if (!controller) {
    controller = new HubModelProbeController(
      dependencies.postMessage,
      dependencies.probeSelectedModel ?? (() => probeConfiguredAroModel()),
    );
    hubModelProbeControllers.set(dependencies, controller);
  }
  return controller;
}

function createOrderedHubMessagePoster(
  postMessage: (message: unknown) => Thenable<boolean>,
): (message: unknown) => Thenable<boolean> {
  let queue = Promise.resolve();
  return (message: unknown) => {
    const posted = queue.then(() => postMessage(message));
    queue = posted.then(() => undefined, () => undefined);
    return posted;
  };
}

/** The run and its durable outcome continue when the Hub is unavailable. */
function postToHub(
  postMessage: AroEvolutionHubMessageDependencies["postMessage"],
  message: unknown,
): void {
  try {
    void Promise.resolve(postMessage(message)).catch(() => undefined);
  } catch {
    // A disposed webview throws synchronously.
  }
}

class HubModelStateController {
  private generation = 0;
  private queue: Promise<void> = Promise.resolve();

  public constructor(
    private readonly postMessage: AroEvolutionHubMessageDependencies["postMessage"],
    private readonly modelSelection: AroChatModelHubDependencies,
  ) {}

  public refresh(): Promise<void> {
    return this.request(
      "Loading available Copilot models…",
      () => getAroChatModelState(this.modelSelection),
      "Copilot Chat models could not be refreshed.",
    );
  }

  public select(modelId: string): Promise<void> {
    return this.request(
      "Saving Copilot model selection…",
      () => persistAroChatModelSelection(modelId, this.modelSelection),
      "The Copilot model selection could not be completed.",
    );
  }

  private request(
    pendingStatus: string,
    loadState: () => Promise<AroChatModelState>,
    failureSummary: string,
  ): Promise<void> {
    const generation = ++this.generation;
    postToHub(this.postMessage, {
      type: "hubModelPending",
      status: pendingStatus,
    });

    const request = this.queue.then(async () => {
      let state: AroChatModelState;
      try {
        state = await loadState();
      } catch (error) {
        state = {
          models: [],
          configuredModelId: this.readConfiguredModelId(),
          error: `${failureSummary} ${modelStateFailureDetail(error)}`,
        };
      }
      if (generation !== this.generation) return;
      postToHub(this.postMessage, toHubModelStateMessage(state));
    });
    this.queue = request.catch(() => undefined);
    return request;
  }

  private readConfiguredModelId(): string {
    try {
      return this.modelSelection.getConfiguredModelId();
    } catch {
      return "";
    }
  }
}

const hubModelStateControllers = new WeakMap<
  AroEvolutionHubMessageDependencies,
  HubModelStateController
>();

function getHubModelStateController(
  dependencies: AroEvolutionHubMessageDependencies,
): HubModelStateController {
  if (dependencies.modelStateController) return dependencies.modelStateController;
  let controller = hubModelStateControllers.get(dependencies);
  if (!controller) {
    controller = new HubModelStateController(
      dependencies.postMessage,
      dependencies.modelSelection,
    );
    hubModelStateControllers.set(dependencies, controller);
  }
  return controller;
}

function modelStateFailureDetail(error: unknown): string {
  return error instanceof Error && error.message
    ? error.message
    : typeof error === "string" && error
      ? error
      : "An unexpected error occurred.";
}

function toHubModelStateMessage(state: AroChatModelState) {
  return {
    type: "hubModelState",
    models: state.models,
    configuredModelId: state.configuredModelId,
    ...(state.error ? { error: state.error } : {}),
  };
}

/** Copies only the summary fields, so the Hub never receives anything else. */
function toHubHistoryMessage(outcomes: HubDirectLmOutcome[], saved: boolean) {
  return {
    type: "hubHistory",
    saved,
    runs: outcomes.map(({ runId, status, startedAt, modelId, toolCallCount, errorCode }) => ({
      runId,
      status,
      startedAt,
      modelId,
      toolCallCount,
      errorCode,
    })),
  };
}

function isHubSendMessage(
  value: unknown,
): value is { type: "hubSend"; mission: string } {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return candidate.type === "hubSend"
    && typeof candidate.mission === "string";
}

function isHubStopMessage(
  value: unknown,
): value is { type: "hubStop"; runId: string } {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return candidate.type === "hubStop"
    && typeof candidate.runId === "string";
}

function isHubReadyMessage(value: unknown): value is { type: "hubReady" } {
  if (typeof value !== "object" || value === null) return false;
  return (value as Record<string, unknown>).type === "hubReady";
}

function isHubRefreshModelsMessage(
  value: unknown,
): value is { type: "hubRefreshModels" } {
  if (typeof value !== "object" || value === null) return false;
  return (value as Record<string, unknown>).type === "hubRefreshModels";
}

function isHubSelectModelMessage(
  value: unknown,
): value is { type: "hubSelectModel"; modelId: string } {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return candidate.type === "hubSelectModel"
    && typeof candidate.modelId === "string";
}

function isHubProbeModelMessage(
  value: unknown,
): value is { type: "hubProbeModel"; probeId: string } {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return candidate.type === "hubProbeModel"
    && typeof candidate.probeId === "string"
    && candidate.probeId.length > 0
    && candidate.probeId.length <= 128;
}
