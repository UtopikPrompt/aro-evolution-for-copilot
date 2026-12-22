import * as path from "path";
import * as os from "os";
import * as fs from "fs";
import { runTests } from "@vscode/test-electron";

async function main(): Promise<void> {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "aro-evolution-vscode-"));
  const timeout = setTimeout(() => {
    console.error("Integration test runner timed out after 240 seconds.");
    fs.rmSync(tempRoot, { recursive: true, force: true });
    process.exit(124);
  }, 240_000);

  try {
    const extensionDevelopmentPath = path.resolve(__dirname, "../../..");
    const extensionTestsPath = path.resolve(__dirname, "./suite/index");
    await runTests({
      extensionDevelopmentPath,
      extensionTestsPath,
      launchArgs: [
        "--disable-extensions",
        `--extensions-dir=${path.join(tempRoot, "extensions")}`,
        `--user-data-dir=${path.join(tempRoot, "user-data")}`,
      ],
    });
  } catch {
    process.exit(1);
  } finally {
    clearTimeout(timeout);
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

void main();
