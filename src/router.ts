import { DiscoveryResult, RouteResult } from "./types";

export function routePrompt(prompt: string, discovery: DiscoveryResult): RouteResult {
  const normalized = prompt.trim().toLowerCase();
  if (!normalized) {
    return {
      intent: "status",
      summary: "No prompt supplied",
      explanation: "Enter a real workspace task or command. No capabilities were inferred.",
      matchedCapabilities: [],
      confidence: "deterministic",
    };
  }
  if (/^discov(er|ery)\b|scan workspace|workspace capabilities/.test(normalized)) {
    return {
      intent: "discovery",
      summary: "Discover workspace declarations",
      explanation: "Scan workspace files for instructions, agents, skills, and explicitly declared tools.",
      matchedCapabilities: [],
      confidence: "deterministic",
    };
  }
  if (/^status\b|what is open|show state/.test(normalized)) {
    return {
      intent: "status",
      summary: "Show extension status",
      explanation: "Report workspace discovery and durable mutation state.",
      matchedCapabilities: [],
      confidence: "deterministic",
    };
  }
  if (/^(change|edit|create|update|remove|mutate)\b/.test(normalized)
    || /\b(write|rewrite|modify)\b/.test(normalized)) {
    return {
      intent: "change",
      summary: "Prepare an approval-gated file change",
      explanation: "Choose an exact workspace-relative path and provide exact content. The command will require explicit preview and approval.",
      matchedCapabilities: [],
      confidence: "deterministic",
    };
  }

  const words = normalized.split(/[^a-z0-9]+/).filter((word) => word.length >= 4);
  const matches = discovery.capabilities.filter((capability) =>
    words.some((word) => `${capability.name} ${capability.description}`.toLowerCase().includes(word)),
  );
  const matchedCapabilities = matches.map((capability) => `${capability.kind}:${capability.name}`);
  return {
    intent: "explanation",
    summary: matches.length ? `Matched ${matches.length} workspace declaration(s)` : "No declared capability matched",
    explanation: matches.length
      ? "The route is based only on literal prompt terms matching text from workspace declarations."
      : "No workspace declaration text matched the prompt. Route as explanation only; no mutation is proposed.",
    matchedCapabilities: [...new Set(matchedCapabilities)],
    confidence: "deterministic",
  };
}
