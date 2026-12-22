import * as path from "path";
import * as fs from "fs";
import Mocha from "mocha";

export function run(): Promise<void> {
  const mocha = new Mocha({ ui: "tdd", color: true });
  const testsRoot = path.resolve(__dirname, ".");
  return new Promise((resolve, reject) => {
    const files: string[] = [];
    const scan = (directory: string): void => {
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const absolute = path.join(directory, entry.name);
        if (entry.isDirectory()) scan(absolute);
        else if (entry.isFile() && entry.name.endsWith(".test.js")) files.push(absolute);
      }
    };
    scan(testsRoot);
    for (const file of files) mocha.addFile(file);
    mocha.run((failures: number) => failures
      ? reject(new Error(`${failures} tests failed.`))
      : resolve());
  });
}
