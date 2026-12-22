import * as assert from "assert";
import { WEBVIEW_VISIBLE_CONTRACT } from "../../webviewContract";

describe("Webview-visible contract", () => {
  it("keeps visible labels and text fallback available", () => {
    assert.strictEqual(WEBVIEW_VISIBLE_CONTRACT.title, "Aro Evolution");
    assert.strictEqual(WEBVIEW_VISIBLE_CONTRACT.liveLabel, "Live");
    assert.strictEqual(WEBVIEW_VISIBLE_CONTRACT.hubLabel, "Central workspace hub");
    assert.strictEqual(WEBVIEW_VISIBLE_CONTRACT.workflowLabel, "Approval-gated file workflow");
    assert.strictEqual(WEBVIEW_VISIBLE_CONTRACT.textFallbackLabel, "Text fallback:");
    assert.strictEqual(WEBVIEW_VISIBLE_CONTRACT.previewLabel, "Preview exact change");
    assert.strictEqual(WEBVIEW_VISIBLE_CONTRACT.approveLabel, "Approve externally & apply");
  });
});
