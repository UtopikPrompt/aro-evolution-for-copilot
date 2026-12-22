import * as path from "path";
import { runTests } from "@vscode/test-electron";

async function main(): Promise<void> {
  const timeout = setTimeout(() => {
    console.error("Integration test runner timed out after 240 seconds.");
    process.exit(124);
  }, 240_000);

  try {
    const extensionDevelopmentPath = path.resolve(__dirname, "../../..");
    const extensionTestsPath = path.resolve(__dirname, "./suite/index");
    await runTests({ extensionDevelopmentPath, extensionTestsPath });
  } catch {
    process.exit(1);
  } finally {
    clearTimeout(timeout);
  }
}

void main();
