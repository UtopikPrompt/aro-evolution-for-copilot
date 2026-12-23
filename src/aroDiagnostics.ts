export interface AroDiagnostics {
  log(event: string, details?: Record<string, string | number | boolean>): void;
}

export function logAroDiagnostic(
  diagnostics: AroDiagnostics | undefined,
  event: string,
  details?: Record<string, string | number | boolean>,
): void {
  try {
    const result = diagnostics?.log(event, details);
    Promise.resolve(result).catch(() => undefined);
  } catch {
    // Diagnostics are best-effort and must never affect the operation they describe.
  }
}

export function createAroDiagnostics(
  appendLine: (line: string) => unknown,
): AroDiagnostics {
  return {
    log(event, details = {}) {
      try {
        const result = appendLine(
          `${new Date(Date.now()).toISOString()} [Aro Evolution] ${event} ${JSON.stringify(details)}`,
        );
        Promise.resolve(result).catch(() => undefined);
      } catch {
        // Output-channel creation, formatting, and delivery must remain best-effort.
      }
    },
  };
}
