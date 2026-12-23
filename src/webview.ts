import * as crypto from "crypto";
import * as vscode from "vscode";
import { requestCopilotChatHandoff } from "./chatHandoff";
import { DurableState } from "./state";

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
    .composer-region {
      padding: 12px max(18px, calc((100% - 820px) / 2)) 18px;
      border-top: 1px solid var(--vscode-panel-border);
      background: var(--vscode-editor-background);
    }
    .composer {
      display: flex;
      align-items: flex-end;
      gap: 10px;
      padding: 8px;
      border: 1px solid var(--vscode-input-border, transparent);
      border-radius: 8px;
      background: var(--vscode-input-background);
      box-shadow: 0 2px 10px color-mix(in srgb, var(--vscode-widget-shadow) 35%, transparent);
    }
    textarea {
      flex: 1 1 auto;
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
    .composer-help {
      margin: 6px 2px 0;
      color: var(--vscode-descriptionForeground);
      font-size: 11px;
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
        <textarea id="chat-input" rows="1" aria-label="Message" aria-describedby="composer-help" placeholder="Message Aro Evolution" spellcheck="true"></textarea>
        <button id="send-button" type="submit" disabled>Send</button>
      </form>
      <p class="composer-help" id="composer-help">Enter to send · Shift+Enter for a new line</p>
    </section>
  </main>
  <script nonce="${nonce}">
    const form = document.getElementById('chat-composer');
    const input = document.getElementById('chat-input');
    const sendButton = document.getElementById('send-button');
    const conversation = document.getElementById('conversation');
    const vscode = acquireVsCodeApi();
    let sending = false;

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

    function resizeInput() {
      input.style.height = 'auto';
      input.style.height = Math.min(input.scrollHeight, 180) + 'px';
      sendButton.disabled = sending || input.value.trim().length === 0;
    }

    function submitMessage() {
      const message = input.value;
      if (sending || message.trim().length === 0) return;
      appendMessage('You', message, 'user');
      appendMessage('Handoff', 'Sending…', 'status');
      sending = true;
      input.value = '';
      resizeInput();
      vscode.postMessage({ type: 'handoffMission', mission: message });
      input.focus();
    }

    window.addEventListener('message', (event) => {
      const message = event.data;
      if (!message || message.type !== 'handoffResult') return;
      const statusMessages = conversation.querySelectorAll('.status-message .message-body');
      const latestStatus = statusMessages[statusMessages.length - 1];
      sending = false;
      if (latestStatus) {
        latestStatus.textContent = message.ok
          ? 'Handoff opened in Copilot Chat.'
          : message.error;
      }
      resizeInput();
      input.focus();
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
  </script>
</body>
</html>`;
}

export class AroEvolutionPanel {
  public static current: AroEvolutionPanel | undefined;

  private constructor(private readonly panel: vscode.WebviewPanel) {
    this.panel.webview.html = renderAroEvolutionHtml();
    this.panel.webview.onDidReceiveMessage(async (message: unknown) => {
      if (!isHandoffMissionMessage(message)) return;
      const result = await requestCopilotChatHandoff(
        message.mission,
        (command, ...args) => vscode.commands.executeCommand(command, ...args),
      );
      await this.panel.webview.postMessage({
        type: "handoffResult",
        ...result,
      });
      if (!result.ok) {
        await vscode.window.showErrorMessage(result.error);
      }
    });
    this.panel.onDidDispose(() => { AroEvolutionPanel.current = undefined; });
  }

  static async open(extensionUri: vscode.Uri, _state: DurableState): Promise<AroEvolutionPanel> {
    if (AroEvolutionPanel.current) {
      AroEvolutionPanel.current.panel.reveal(vscode.ViewColumn.One);
      return AroEvolutionPanel.current;
    }
    const panel = vscode.window.createWebviewPanel(
      "aroEvolutionHub",
      "Aro Evolution",
      vscode.ViewColumn.One,
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [extensionUri] },
    );
    AroEvolutionPanel.current = new AroEvolutionPanel(panel);
    return AroEvolutionPanel.current;
  }
}

function isHandoffMissionMessage(
  value: unknown,
): value is { type: "handoffMission"; mission: string } {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return candidate.type === "handoffMission"
    && typeof candidate.mission === "string";
}
