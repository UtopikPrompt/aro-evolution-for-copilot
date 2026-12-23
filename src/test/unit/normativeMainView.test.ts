import * as assert from "assert";
import * as fs from "fs";
import * as path from "path";

function webviewSource(): string {
  return fs.readFileSync(path.resolve(__dirname, "../../../../src/webview.ts"), "utf8");
}

describe("Central Hub chat view", () => {
  it("renders a full-height conversation with a bottom composer", () => {
    const html = webviewSource();
    assert.match(html, /grid-template-rows: minmax\(0, 1fr\) auto/);
    assert.match(html, /data-qa="central-hub-chat"/);
    assert.match(html, /class="conversation" id="conversation"/);
    assert.match(html, /id="chat-composer"/);
    assert.match(html, /<textarea id="chat-input"/);
    assert.match(html, /id="send-button" type="submit"/);
  });

  it("hands missions to native Copilot Chat without manufacturing a reply", () => {
    const html = webviewSource();
    assert.doesNotMatch(html, /<h1[^>]*>Aro Evolution Central Hub<\/h1>/);
    assert.match(html, /acquireVsCodeApi\(\)/);
    assert.match(html, /vscode\.postMessage\(\{ type: 'handoffMission', mission: message \}\)/);
    assert.match(html, /handoffResult/);
    assert.match(html, /Sending…/);
    assert.match(html, /Handoff opened in Copilot Chat\./);
    assert.match(html, /message\.error/);
  });

  it("preserves user text safely and records only local handoff states", () => {
    const html = webviewSource();
    assert.match(html, /body\.textContent = text/);
    assert.match(html, /appendMessage\('You', message, 'user'\)/);
    assert.ok(
      html.indexOf("appendMessage('You', message, 'user')") < html.indexOf("appendMessage('Handoff', 'Sending…'"),
      "the user mission must be added before the honest handoff state",
    );
    assert.doesNotMatch(html, /\.innerHTML\s*=/);
    assert.doesNotMatch(html, /appendMessage\(\s*'Aro Evolution'/);
  });

  it("supports Enter submit and Shift+Enter newline behavior", () => {
    const html = webviewSource();
    assert.match(html, /form\.addEventListener\('submit'/);
    assert.match(html, /event\.key === 'Enter' && !event\.shiftKey/);
    assert.match(html, /event\.preventDefault\(\);/);
    assert.match(html, /Shift\+Enter for a new line/);
  });

  it("provides accessible labels, status, focus styling, and responsive VS Code styling", () => {
    const html = webviewSource();
    assert.match(html, /aria-label="Aro Evolution Central Hub"/);
    assert.match(html, /aria-label="Conversation" aria-live="polite"/);
    assert.doesNotMatch(html, /id="connection-status" role="status"/);
    assert.match(html, /aria-label="Message composer"/);
    assert.match(html, /aria-label="Message"/);
    assert.match(html, /:focus-visible/);
    assert.match(html, /var\(--vscode-editor-background\)/);
    assert.match(html, /@media \(max-width: 520px\)/);
  });

  it("uses a consistent nonce for its CSP, styles, and script", () => {
    const source = webviewSource();
    assert.match(source, /crypto\.randomBytes\(16\)\.toString\("hex"\)/);
    assert.strictEqual(source.match(/nonce-\$\{nonce\}/g)?.length, 2);
    assert.strictEqual(source.match(/nonce="\$\{nonce\}"/g)?.length, 2);
  });

  it("contains no old operational dashboard or sidebar webview content", () => {
    const source = webviewSource();
    for (const stale of [
      "normativeMainView",
      "persistent-command-entry",
      "data-qa=\"workflow\"",
      "data-qa=\"graph\"",
      "WebviewViewProvider",
      "AroEvolutionSidebarProvider",
      "registerWebviewViewProvider",
    ]) assert.ok(!source.includes(stale), stale);
  });

  it("uses the native activity-bar bridge to reveal the editor and close the sidebar", () => {
    const extensionSource = fs.readFileSync(path.resolve(__dirname, "../../../../src/extension.ts"), "utf8");
    assert.match(extensionSource, /createTreeView\("aroEvolutionSidebar"/);
    assert.match(extensionSource, /onDidChangeVisibility/);
    assert.match(extensionSource, /await AroEvolutionPanel\.open\(context\.extensionUri, state\)/);
    assert.match(extensionSource, /workbench\.action\.closeSidebar/);
    assert.doesNotMatch(extensionSource, /registerWebviewViewProvider|WebviewViewProvider/);
  });

  it("invokes the supported native Chat command from the extension host and surfaces failures", () => {
    const extensionSource = webviewSource();
    const handoffSource = fs.readFileSync(
      path.resolve(__dirname, "../../../../src/chatHandoff.ts"),
      "utf8",
    );
    assert.match(extensionSource, /onDidReceiveMessage/);
    assert.match(extensionSource, /await requestCopilotChatHandoff\(\s+message\.mission/);
    assert.match(extensionSource, /postMessage\(\{\s+type: "handoffResult",\s+\.\.\.result/);
    assert.match(extensionSource, /vscode\.window\.showErrorMessage\(result\.error\)/);
    assert.match(handoffSource, /Handoff failed\. Copilot Chat could not be opened\./);
    assert.match(handoffSource, /workbench\.action\.chat\.open/);
    assert.match(handoffSource, /mode: "agent",\s+query: mission/);
    assert.doesNotMatch(handoffSource, /isPartialQuery/);
  });
});
