import * as assert from "assert";
import {
  COPILOT_CHAT_OPEN_COMMAND,
  CommandExecutor,
  handoffMissionToCopilotChat,
  requestCopilotChatHandoff,
} from "../../chatHandoff";

describe("Copilot Chat mission handoff", () => {
  it("opens agent-mode native Chat with the exact mission text", async () => {
    const calls: Array<{ command: string; args: unknown[] }> = [];
    const executeCommand: CommandExecutor = async (command, ...args) => {
      calls.push({ command, args });
    };
    const mission = "  Implement the requested correction exactly.\nKeep its whitespace.  ";

    await handoffMissionToCopilotChat(mission, executeCommand);

    assert.deepStrictEqual(calls, [{
      command: COPILOT_CHAT_OPEN_COMMAND,
      args: [{ mode: "agent", query: mission }],
    }]);
    assert.ok(
      !Object.hasOwn(calls[0].args[0] as object, "isPartialQuery"),
      "native Chat handoff must submit rather than prefill",
    );
  });

  it("surfaces command failures without manufacturing a response", async () => {
    const failure = new Error("Copilot Chat is unavailable");
    const executeCommand: CommandExecutor = async () => {
      throw failure;
    };

    await assert.rejects(
      handoffMissionToCopilotChat("Ship the fix", executeCommand),
      (error) => error === failure,
    );
  });

  it("rejects an empty mission without invoking Chat", async () => {
    let invoked = false;
    const executeCommand: CommandExecutor = async () => {
      invoked = true;
    };

    await assert.rejects(
      handoffMissionToCopilotChat(" \n\t", executeCommand),
      /Enter a mission/,
    );
    assert.strictEqual(invoked, false);
  });

  it("returns an actionable failed status when the native handoff rejects", async () => {
    const executeCommand: CommandExecutor = async () => {
      throw new Error("command is unavailable");
    };

    const result = await requestCopilotChatHandoff("Ship the fix", executeCommand);

    assert.strictEqual(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /Handoff failed\. Copilot Chat could not be opened\./);
      assert.match(result.error, /command is unavailable/);
      assert.match(result.error, /installed, enabled, and signed in/);
    }
  });
});
