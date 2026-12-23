import * as crypto from "crypto";

export const ARO_REQUEST_ID_LENGTH = 32;
export const ARO_REGISTRATION_TIMEOUT_MS = 30_000;

export type AroMirrorEvent =
  | {
      type: "started" | "completed" | "cancelled";
      requestId: string;
      generation: number;
      sequence: number;
    }
  | {
      type: "chunk";
      requestId: string;
      generation: number;
      sequence: number;
      text: string;
    }
  | {
      type: "failed";
      requestId: string;
      generation: number;
      sequence: number;
      error: string;
    };

export interface AroRegisteredRequest {
  readonly requestId: string;
  readonly generation: number;
  readonly transportMetadata: string;
}

export interface AroMirrorSession {
  readonly requestId: string;
  chunk(text: string): void;
  complete(): void;
  cancel(): void;
  fail(error: string): void;
}

type MirrorEventSink = (event: AroMirrorEvent) => unknown;

interface ActiveRequest {
  readonly requestId: string;
  readonly generation: number;
  sequence: number;
  claimed: boolean;
  terminal: boolean;
  timeout: NodeJS.Timeout | undefined;
}

export function createAroRequestId(): string {
  return crypto.randomBytes(ARO_REQUEST_ID_LENGTH / 2).toString("hex");
}

export function createAroTransportMetadata(requestId: string): string {
  assertRequestId(requestId);
  return `\n\n<!-- aro-evolution-request:${requestId} -->`;
}

export function stripAroTransportMetadata(prompt: string): string {
  const match = parseAroTransportMetadata(prompt);
  return match ? prompt.slice(0, match.index) : prompt;
}

export function parseAroTransportMetadata(
  prompt: string,
): { requestId: string; index: number } | undefined {
  const matches = [
    ...prompt.matchAll(/\[aro-evolution-request:([^\]\r\n]*)\]|<!--\s*aro-evolution-request:([^>\r\n]*?)\s*-->/g),
  ];
  if (matches.length !== 1) return undefined;
  const match = matches[0];
  const requestId = match[1] ?? match[2];
  if (!/^[0-9a-f]{32}$/.test(requestId)) return undefined;
  if (match.index === undefined) return undefined;
  if (!/^\s*$/.test(prompt.slice(match.index + match[0].length))) return undefined;
  const separator = prompt.slice(0, match.index).match(/(?:(?:\r\n)|\r|\n){2}$/)?.[0] ?? "";
  return { requestId, index: match.index - separator.length };
}

function assertRequestId(requestId: string): void {
  if (!/^[0-9a-f]{32}$/.test(requestId)) {
    throw new Error(`Invalid Aro request ID: ${requestId}`);
  }
}

export class AroRequestBridge {
  private readonly active = new Map<string, ActiveRequest>();
  private sink: MirrorEventSink | undefined;
  private generation = 0;
  private disposed = false;

  connect(sink: MirrorEventSink): { generation: number; dispose(): void } {
    this.generation += 1;
    const generation = this.generation;
    this.sink = sink;
    return {
      generation,
      dispose: () => {
        if (this.generation === generation) this.sink = undefined;
      },
    };
  }

  register(): AroRegisteredRequest {
    if (this.disposed) throw new Error("Aro request bridge has been disposed.");
    let requestId: string;
    do {
      requestId = createAroRequestId();
    } while (this.active.has(requestId));

    const request: ActiveRequest = {
      requestId,
      generation: this.generation,
      sequence: 0,
      claimed: false,
      terminal: false,
      timeout: undefined,
    };
    request.timeout = setTimeout(() => {
      if (!request.claimed && this.active.get(requestId) === request) {
        this.terminate(request, {
          type: "failed",
          requestId,
          generation: request.generation,
          sequence: request.sequence + 1,
          error: "The request did not reach the @aro participant before the handoff timed out. Please try again.",
        });
      }
    }, ARO_REGISTRATION_TIMEOUT_MS);
    request.timeout.unref?.();
    this.active.set(requestId, request);
    return {
      requestId,
      generation: request.generation,
      transportMetadata: createAroTransportMetadata(requestId),
    };
  }

  claim(requestId: string): AroMirrorSession | undefined {
    assertRequestId(requestId);
    const request = this.active.get(requestId);
    if (!request || request.claimed || request.terminal) return undefined;
    request.claimed = true;
    if (request.timeout) clearTimeout(request.timeout);
    request.timeout = undefined;
    this.emit(request, "started");
    return {
      requestId,
      chunk: (text) => {
        if (this.isLive(request)) this.emit(request, "chunk", { text });
      },
      complete: () => this.terminate(request, this.nextEvent(request, "completed")),
      cancel: () => this.terminate(request, this.nextEvent(request, "cancelled")),
      fail: (error) => this.terminate(request, this.failureEvent(request, error)),
    };
  }

  fail(requestId: string, error: string): void {
    const request = this.active.get(requestId);
    if (!request || request.terminal) return;
    this.terminate(request, this.failureEvent(request, error));
  }

  remove(requestId: string): void {
    const request = this.active.get(requestId);
    if (!request) return;
    if (request.timeout) clearTimeout(request.timeout);
    this.active.delete(requestId);
  }

  dispose(): void {
    this.disposed = true;
    this.sink = undefined;
    for (const request of this.active.values()) {
      this.terminate(request, this.nextEvent(request, "cancelled"), false);
    }
    this.active.clear();
  }

  private isLive(request: ActiveRequest): boolean {
    return this.active.get(request.requestId) === request && !request.terminal;
  }

  private nextEvent<T extends Exclude<AroMirrorEvent["type"], "chunk">>(
    request: ActiveRequest,
    type: T,
  ): AroMirrorEvent {
    return {
      type,
      requestId: request.requestId,
      generation: request.generation,
      sequence: request.sequence + 1,
    } as AroMirrorEvent;
  }

  private failureEvent(request: ActiveRequest, error: string): AroMirrorEvent {
    return {
      type: "failed",
      requestId: request.requestId,
      generation: request.generation,
      sequence: request.sequence + 1,
      error,
    };
  }

  private emit(
    request: ActiveRequest,
    type: "started" | "chunk",
    details: { text?: string } = {},
  ): void {
    request.sequence += 1;
    const event = {
      type,
      requestId: request.requestId,
      generation: request.generation,
      sequence: request.sequence,
      ...details,
    } as AroMirrorEvent;
    this.post(event);
  }

  private terminate(
    request: ActiveRequest,
    event: AroMirrorEvent,
    post = true,
  ): void {
    if (!this.isLive(request)) return;
    request.terminal = true;
    request.sequence = event.sequence;
    if (request.timeout) clearTimeout(request.timeout);
    request.timeout = undefined;
    this.active.delete(request.requestId);
    if (post) this.post(event);
  }

  private post(event: AroMirrorEvent): void {
    const sink = this.sink;
    if (!sink) return;
    try {
      Promise.resolve(sink(event)).catch(() => undefined);
    } catch {
      // Mirroring is best-effort and must never interrupt native Chat/model streaming.
    }
  }
}
