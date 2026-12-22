interface BrowserProposal {
  state: "proposed";
  id: string;
  relativePath: string;
  absolutePath: string;
  preview: string;
  contentSha256: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasSafePathSegments(value: string): boolean {
  return !/[\0-\x1f\x7f]/.test(value)
    && value.split(/[\\/]/).every((segment) => segment === "" || (segment !== "." && segment !== ".."));
}

export function isEligibleBrowserProposal(value: unknown): value is BrowserProposal {
  if (!isRecord(value)
    || value.state !== "proposed"
    || typeof value.id !== "string"
    || !value.id.trim()
    || /[\0-\x1f\x7f]/.test(value.id)
    || typeof value.relativePath !== "string"
    || !value.relativePath.trim()
    || /^(?:[\\/]|[A-Za-z]:)/.test(value.relativePath)
    || value.relativePath.replace(/\\/g, "/").split("/").some((segment) => !segment)
    || !hasSafePathSegments(value.relativePath)
    || typeof value.absolutePath !== "string"
    || !value.absolutePath.trim()
    || !/^(?:\/|[A-Za-z]:[\\/])/.test(value.absolutePath)
    || !hasSafePathSegments(value.absolutePath)
    || typeof value.preview !== "string"
    || typeof value.contentSha256 !== "string"
    || !/^[a-f0-9]{64}$/.test(value.contentSha256)) {
    return false;
  }
  return true;
}

export const BROWSER_PROPOSAL_VALIDATOR = `${isRecord.toString()}
${hasSafePathSegments.toString()}
${isEligibleBrowserProposal.toString()}`;
