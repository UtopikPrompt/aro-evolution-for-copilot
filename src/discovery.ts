import * as fs from "fs";
import * as path from "path";
import { CapabilityKind, DiscoveredCapability, DiscoveryResult } from "./types";

const MAX_FILE_BYTES = 256 * 1024;
const MAX_FILES = 500;

function isDeclarationFile(relative: string): boolean {
  const normalized = relative.replace(/\\/g, "/");
  return normalized === "AGENTS.md"
    || normalized === "README.md"
    || normalized === ".github/copilot-instructions.md"
    || normalized.startsWith(".github/agents/")
    || normalized.startsWith(".github/skills/")
    || normalized.startsWith(".github/instructions/")
    || normalized.includes("/AGENTS.md");
}

function readFrontmatter(text: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!text.startsWith("---")) return result;
  const end = text.indexOf("\n---", 3);
  if (end < 0) return result;
  for (const line of text.slice(3, end).split(/\r?\n/)) {
    const match = /^([A-Za-z][\w-]*):\s*(.+?)\s*$/.exec(line);
    if (match) result[match[1].toLowerCase()] = match[2].replace(/^["']|["']$/g, "");
  }
  return result;
}

function declarationKind(relative: string): CapabilityKind {
  const normalized = relative.replace(/\\/g, "/");
  if (normalized.startsWith(".github/agents/")) return "agent";
  if (normalized.startsWith(".github/skills/")) return "skill";
  if (/(\btools?\b|tool declaration)/i.test(relative)) return "tool";
  return "instruction";
}

export async function discoverWorkspace(roots: string[] = []): Promise<DiscoveryResult> {
  return discoverWorkspaceAtRoots(roots);
}

export async function discoverWorkspaceAtRoots(roots: string[]): Promise<DiscoveryResult> {
  const capabilities: DiscoveredCapability[] = [];
  const scannedPaths: string[] = [];
  let scannedFiles = 0;

  for (const root of roots) {
    let realRoot: string;
    try {
      realRoot = await fs.promises.realpath(root);
    } catch {
      continue;
    }
    await walk(root, root, async (absolute, relative) => {
      try {
        const realAbsolute = await fs.promises.realpath(absolute);
        if (realAbsolute !== realRoot && !realAbsolute.startsWith(realRoot + path.sep)) return;
      } catch {
        return;
      }
      if (!isDeclarationFile(relative)) return;
      if (scannedFiles >= MAX_FILES) return;
      let stat: fs.Stats;
      try {
        stat = await fs.promises.stat(absolute);
        if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return;
      } catch {
        return;
      }
      const text = await fs.promises.readFile(absolute, "utf8");
      scannedFiles++;
      scannedPaths.push(relative);
      const frontmatter = readFrontmatter(text);
      const heading = /^#\s+(.+)$/m.exec(text)?.[1]?.trim();
      const kind = declarationKind(relative);
      const name = frontmatter.name || heading || path.basename(relative, path.extname(relative));
      const description = frontmatter.description
        || text.slice(0, 240).replace(/\r?\n/g, " ").trim()
        || `${kind} declaration`;
      capabilities.push({
        kind,
        name,
        description,
        relativePath: relative,
        absolutePath: absolute,
        source: "workspace-file",
      });

      const tools = frontmatter.tools;
      if (tools) {
        for (const tool of tools.split(/[,;]/).map((value) => value.trim()).filter(Boolean)) {
          capabilities.push({
            kind: "tool",
            name: tool,
            description: `Declared by ${relative}`,
            relativePath: relative,
            absolutePath: absolute,
            source: "workspace-file",
          });
        }
      }
    });
  }

  return {
    workspaceFolders: roots,
    capabilities: capabilities.sort((a, b) => a.relativePath.localeCompare(b.relativePath) || a.name.localeCompare(b.name)),
    scannedFiles,
    scannedPaths: [...new Set(scannedPaths)].sort(),
    generatedAt: new Date().toISOString(),
  };
}

async function walk(
  root: string,
  directory: string,
  visit: (absolute: string, relative: string) => Promise<void>,
): Promise<void> {
  let entries: fs.Dirent[];
  try {
    entries = await fs.promises.readdir(directory, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name === ".git" || entry.name === "node_modules" || entry.name === "out" || entry.name === "dist") continue;
    if (entry.isSymbolicLink()) continue;
    const absolute = path.join(directory, entry.name);
    const relative = path.relative(root, absolute);
    if (entry.isDirectory()) await walk(root, absolute, visit);
    else if (entry.isFile()) await visit(absolute, relative);
  }
}
