---
report_id: reply-poc            # proposed; no earlier ID was found (per r5)
artifact_version: r5
workflow_version: professional-report-v1
title: Native LM-tool reply POC, plan r5
supersedes: r4 (r4 text is not carried forward; see section 2)
date: 2026-12-24
lifecycle_status: superseded (historical only)
plan_status: COMPLETE for the requested sections
specification_completeness: PARTIAL (open items O-1 to O-9 in section 17 are not defined in r5 and are not filled in here)
approval_status: pending (no approval granted; decision authority TBD)
preflight_status: NEEDS_INPUT (2026-12-24T16:03:48Z; the judge did not receive the r5 text, so r5 has not been judged)
runtime_status: UNKNOWN for every runtime outcome until live operator evidence exists
review_checks: one read-only review pass on 2026-12-24 against repository files and session state (section 20). Coverage of the requested topics: all present. Static facts F1 to F10 confirmed against the working tree; F11 to F13 not verifiable here. Findings RV-1 to RV-7 recorded, none decided. No repository file changed.
input_artifacts:
  - r5 plan text (Architecture Expert response, 2026-12-24T16:02:43Z)
  - Preflight Judge response on the r5 dispatch (2026-12-24T16:03:48Z)
  - Security and Identity preflight (2026-12-24T15:50:17Z)
  - session-recorded repository observations (2026-12-24T15:17Z to 15:45Z)
  - read-only review pass of repository files (section 20)
outputs:
  - this file only
blockers:
  - Preflight has not approved r5
  - G0 and G1 have not been run
---

# Native LM-tool reply POC, plan r5

> **Superseded — historical evidence only.** The r5 plan, reviews, and gates
> below describe the prior reply POC, not current Hub behavior or pending work.
> See the [supersession closeout](#207-supersession-closeout-2026-12-25).

## Contents

1. [Executive decision](#1-executive-decision)
2. [Source basis, limits and tags](#2-source-basis-limits-and-tags)
3. [Scope allowlist and exclusions](#3-scope-allowlist-and-exclusions)
4. [Current-state facts](#4-current-state-facts)
5. [G0: baseline gate](#5-g0-baseline-gate)
6. [G1: exact runtime gate with operator evidence](#6-g1-exact-runtime-gate-with-operator-evidence)
7. [Tool contract and LM tool registration](#7-tool-contract-and-lm-tool-registration)
8. [Correlation store: in-memory, 120 s, 16 entries](#8-correlation-store-in-memory-120-s-16-entries)
9. [Text cap and webview rendering](#9-text-cap-and-webview-rendering)
10. [Rejection behavior](#10-rejection-behavior)
11. [No persistence and no completion mutation](#11-no-persistence-and-no-completion-mutation)
12. [Dirty-worktree protocol](#12-dirty-worktree-protocol)
13. [dist handling](#13-dist-handling)
14. [Implementation file list](#14-implementation-file-list)
15. [Acceptance matrix](#15-acceptance-matrix)
16. [Rollback](#16-rollback)
17. [Decisions, open items and Preflight questions](#17-decisions-open-items-and-preflight-questions)
18. [Blocked states](#18-blocked-states)
19. [Plan sufficiency review and next task](#19-plan-sufficiency-review-and-next-task)
20. [Review pass: verification against repository and session evidence](#20-review-pass-verification-against-repository-and-session-evidence)

## 1. Executive decision

**Proposed decision (approval TBD, authority TBD).** Build the native-agent-to-Hub reply proof of concept on one channel only: an extension-registered LM tool, `aro_reply_poc`, called by the native `aro-evo` custom agent. The tool is protected by a separate in-memory, single-use credential with a 120 s TTL and 16 retained entries. It delivers at most 1500 characters of plain text to the live Hub panel, rendered with `textContent`. It persists no prompt or reply and mutates no handoff completion state.

**Gate.** Nothing in the reply design is implemented until G1 passes on exact VS Code 1.151.1 stable, with operator evidence corroborated by extension-host logs. The gate asks whether the extension tool is visible to the `aro-evo` agent and whether a synthetic agent invocation reaches the handler.

**Pre-agreed failure outcome.** If G1-3b or G1-4 fails, STOP and return to Aro. Do not edit `agents/**`. Do not fall back to MCP, Canvas or a private API. Do not widen scope.

**What this decision does not claim.**

- No runtime behavior has been verified.
- Preflight has not approved r5. The only Preflight run returned NEEDS_INPUT because the r5 text was not passed to the judge.
- No authorization to edit the repository for r5 is recorded here. Earlier authorizations (the G1-only probe and the mode alignment) were specific and are already performed.
- Compiling, building or reading code does not upgrade any runtime check to PASS.

**Sequence.**

| Step | Action | Needs |
|---|---|---|
| 1 | Re-run Preflight with the full r5 text (this file) | Aro dispatch |
| 2 | G0 baseline (section 5) | Preflight APPROVED |
| 3 | G1-0 to G1-4 (section 6) | Explicit authorization for the one G1 instrumentation edit |
| 4 | Reply implementation (section 14) | Full G1 PASS |
| 5 | Positive and negative runtime evidence (section 15) | Implementation built |
| 6 | Closeout snapshot (section 12) | None |

## 2. Source basis, limits and tags

This artifact was written from the supplied r5 plan and from facts recorded earlier in this session. **No repository file was read and nothing in the repository was changed when it was first written.** The only file written is this one. A later review pass (section 20) read repository files read-only to verify the static facts. It changed nothing in the repository and added a [REV] tag for what it observed.

| Tag | Source |
|---|---|
| [R5] | The supplied r5 plan text (Architecture Expert, 2026-12-24T16:02:43Z). |
| [USER] | Directives in the r5 revision request, the Preflight dispatch and this artifact request. |
| [PF] | Preflight Judge response (2026-12-24T16:03:48Z). It reviewed r4, not r5, so its findings are r4 defects that r5 must be checked against. |
| [SEC] | Security and Identity specialist preflight (2026-12-24T15:50:17Z) of an earlier, narrower POC shape. |
| [OBS] | Repository observations reported by specialists earlier in this session (baseline 15:17Z, G1 probe 15:20Z, final evidence 15:22Z, mode alignment 15:40Z, rename check 15:45Z). They were not re-verified here and are stale until G0 re-snapshots. |
| [DER] | Derived in this document from the sources above and flagged for Preflight. |
| [REV] | Read-only observation made in the section 20 review pass (working-tree files, `.git` ref files, installed typings). It describes the working tree, not necessarily HEAD, and is not runtime evidence. |

**Limits.**

- The r5 author had read-only tools and no shell. `git status`, builds and VS Code runs were not checked.
- r4: no r4 text was found when r5 was written, so r4 to r5 deltas are UNKNOWN. Anything r4 had that r5 does not restate is not carried forward.
- r5 has no dedicated rollback section. Section 16 is [DER] from r5 section 7, [PF] and the earlier G1-only directive.

## 3. Scope allowlist and exclusions

**Allowlist (edit in place only) [R5][USER].**

| File | Edit allowed |
|---|---|
| `package.json` | Yes |
| `src/extension.ts` | Yes. This is the only file allowed to change before the G1 verdict (G1 instrumentation). |
| `src/chatHandoff.ts` | Yes, after full G1 PASS |
| `src/state.ts` | Yes, after full G1 PASS |
| `src/webview.ts` | Yes, after full G1 PASS |
| `src/types.ts` | Yes, after full G1 PASS |

**Exclusions [R5][USER].**

| Excluded | Detail |
|---|---|
| `agents/**` | Including `agents/aro.agent.md`. Do not edit it to make the tool visible. |
| Other channels | MCP, Canvas, filesystem or URI transports. |
| Private or proposed APIs | `enabledApiProposals`, `vscode.proposed*`. |
| New or other repository files | No new files, and no runtime file I/O. |
| Tests | None may be added. |
| Dependencies | No dependency or lockfile change, including `@types/vscode`. |
| `dist/` | Never edited, staged or listed as a changed file. |
| Git operations | No staging, commit, publish. No reset, restore, clean, checkout, stash, rebase or amend. |

**Assumptions to confirm at Preflight [R5].**

- **A1.** "File" means no new or other repository files and no runtime file I/O.
- **A2.** "Synthetic agent invocation" means a non-typed, extension-initiated submission. That is the existing `workbench.action.chat.open` call with `{mode:"aro-evo", query, isPartialQuery:false}`, sent through the Hub's native path.

**Private-API position [R5][PF].** The `workbench.action.chat.open` call is pre-existing. `isPartialQuery` is not in the public typings, so it is an untyped built-in command. This plan adds no new command and no new argument; the only change to that call site is the prompt text (RP-C3). DEC-3 asks Preflight to accept this position.

## 4. Current-state facts

Static facts only. None is runtime evidence.

| ID | Fact | Source |
|---|---|---|
| F1 | `engines.vscode` is `^1.151.0`. `@types/vscode` is `1.150.0` (installed 1.150.0). The mismatch is noted and not changed, because dependencies are excluded. The APIs this plan uses exist in the 1.150.0 typings. | [R5] |
| F2 | `chatAgents` points to `./agents/aro.agent.md`, whose name is `aro-evo` and whose `tools` are `['read','search','agent','todo']`. The extension LM tool is not in that list, and `agent` allows subagents. | [R5][OBS] |
| F3 | The tool `aro_g1_probe` is declared (`toolReferenceName aroG1Probe`, tag `readonly`, empty input schema, `additionalProperties:false`) and registered. It returns exactly `ARO_G1_PROBE_OK`. It does no logging and never reads `lm.tools`. It was added in the G1-only probe edit to `package.json` and `src/extension.ts` (compile, build and lint reported passing at 15:22Z). Runtime invocation was explicitly not attempted. | [R5][OBS] |
| F4 | Native mode runs `workbench.action.chat.open {mode:"aro-evo", query:addressMissionToNativeAro(mission), isPartialQuery:false}`. The mode string was aligned from `aro` to `aro-evo` at 15:40Z. Runtime mode resolution is UNKNOWN. | [R5][OBS] |
| F5 | `aroEvolution.executionMode` defaults to `native`. The legacy `@aro` participant (`aro-evolution.aro`, name `aro`) remains by design. The participant mirror bridge is not reachable from a native agent. | [OBS][R5] |
| F6 | The native request ID is `native-${crypto.randomUUID()}`. The durable ledger stores only `id`, `status` and timestamps. `Confirm` and `Not Completed` are terminal. The handoff writes a ledger entry to `workspaceState` before opening Chat, and marks a failed handoff `Not Completed`. | [R5][SEC] |
| F7 | Webview text enters through `textContent` (`appendMessage`). The CSP is `default-src 'none'` with a nonce. There is no `setState`, `innerHTML` or `globalState` in `src/`. | [R5] |
| F8 | `dist/` is gitignored and was absent when r5 was written. `main` is `./dist/extension.js`. The F5 profiles prebuild with `npm: build`. The Isolated profile uses `--disable-extensions`. **Review update:** `dist/extension.js` and `dist/extension.js.map` are now present, with unknown build time and hash (RV-1). | [R5][REV] |
| F9 | No test files and no test script exist. Runtime evidence is operator-only. | [R5] |
| F10 | `vscode.version`, `env.appName`, `lm.tools`, `registerTool` and `toolInvocationToken` exist in the 1.150.0 typings. There is no `onDidChangeTools` event, so tool visibility can only be sampled. | [R5] |
| F11 | Installed VS Code stable 1.151.1 and bundled GitHub Copilot Chat 0.79.0 were reported by the security preflight. This is not G1 evidence. The QA launch enables tracing. | [SEC] |
| F12 | Last observed worktree: six scope-relevant files and `agents/aro.agent.md` were modified (section 12). `git diff --check` reported trailing whitespace at `agents/aro.agent.md:2`. | [OBS] |
| F13 | Current worktree state, and whether the G1 probe code is committed, is UNKNOWN. | [R5] |

## 5. G0: baseline gate

**Purpose.** Record a reproducible baseline before the first edit, and decide what is this work's and what is someone else's.

**Procedure [R5 section 7 step 1; R5 G1-0].**

1. Record the branch and HEAD SHA.
2. Record `git status --porcelain=v2 --branch`, `git diff --stat`, `git diff --cached --stat` and the untracked list.
3. Record `git hash-object` for each of the six allowlisted files.
4. Record whether the existing `aro_g1_probe` code in `package.json` and `src/extension.ts` is committed.
5. Treat anything already present as someone else's work.
6. Run `npm run compile` and `npm run build`. Record the `dist/extension.js` SHA-256 with the git HEAD.

**PASS requires.** Items 1 to 6 are recorded, both npm commands succeed, and every dirty hunk is classified as pre-existing. **FAIL or UNKNOWN** if any item cannot be recorded, or a change cannot be explained: STOP (blocked state B-1).

**Result: UNKNOWN (not run).**

**Last observed baseline [OBS], for orientation only.** At 15:17Z, before the G1 probe edit, HEAD was `100b25f218d9992ce940ea417e66361e0b865624` on `brainstorm/adaptive-harness`, tracking `origin/brainstorm/adaptive-harness`. Modified, unstaged: `agents/aro.agent.md`, `src/state.ts`, `src/types.ts`, `src/webview.ts`. No staged and no untracked entries. The G1 probe edit later added `package.json` and `src/extension.ts`. The mode alignment added `src/chatHandoff.ts`. The hashes recorded at 15:17Z are stale for those files and cannot serve as the baseline. Re-snapshot.

**Wording conflict to resolve (O-6) [DER].** r5 G1-0 says "Baseline is clean", but r5 section 7 says to record the baseline and treat existing changes as someone else's. The last observed worktree was dirty. This plan applies the section 7 reading: G0 passes on a recorded and classified baseline, not on a clean tree.

## 6. G1: exact runtime gate with operator evidence

G1 runs before any reply code. Its question is whether a native `aro-evo` agent can reach an extension-registered LM tool on the exact target build.

### 6.1 Ordering

1. G0 (section 5).
2. The no-edit checks: G1-1 (Help > About, `code --version`) and the Copilot Chat version and sign-in state. These need no repository edit. [PF] found that r4 put edits before the exact-runtime check; r5 must not. A mismatch stops the work before any edit (O-5).
3. The G1 instrumentation edit (6.2), only with explicit authorization.
4. Build, launch the Copilot QA Dev Host, and run G1-2 to G1-4.

### 6.2 G1 instrumentation [R5]

This is the only code change before the verdict, and it goes in `src/extension.ts` only.

- At activation, log `g1_runtime {vscodeVersion, appName}` and `g1_lm_tools {total, aroToolNames}`.
- Inside the probe's `invoke`, log `g1_probe_invoked {inLmTools, hasChatToken}`.
- Log booleans, counts and names only. Never log a prompt, a reply or a token.

### 6.3 Checks [R5]

| ID | Claim | PASS requires (operator evidence) | On FAIL or UNKNOWN | Result |
|---|---|---|---|---|
| G1-0 | Baseline recorded and build current. | G0 snapshot recorded. `npm run compile` and `npm run build` succeeded. `dist/extension.js` hash recorded with git HEAD. | STOP | UNKNOWN |
| G1-1 | The runtime is exactly 1.151.1 stable. | Extension-host log `vscodeVersion=1.151.1` **and** Help > About shows 1.151.1 with commit. `appName` has no "Insiders" or "Exploration". Launched with the **Copilot QA Dev Host** profile. | STOP. Do not re-baseline within r5. | UNKNOWN |
| G1-2 | `aro-evo` resolves. | The Chat agent picker lists `aro-evo` from this extension. After the Hub native handoff (P1), the request shows under `aro-evo`, not Agent or Ask. `aroEvolution.executionMode` is `native`. | STOP | UNKNOWN |
| G1-3a | The tool is visible to the extension host. | The `g1_lm_tools` log or the `inLmTools=true` log lists `aro_g1_probe`. | STOP | UNKNOWN |
| G1-3b | The tool is visible to the `aro-evo` agent. | Proven only by G1-4 under `aro-evo`. A Configure Tools picker screenshot is supporting only. | STOP. Do **not** edit the agent file. | UNKNOWN |
| G1-4 | Synthetic invocation round-trips. | The Hub native handoff (P3) produces an extension-side `g1_probe_invoked` after `handoff_command_started`, **and** a tool-call entry in the Chat UI. A reply containing `ARO_G1_PROBE_OK` is corroboration only. | STOP | UNKNOWN |

**Overall G1 result: UNKNOWN.** G1 is PASS only when every row has operator evidence and PASS.

**Most likely failure (inferred, unverified) [R5].** The agent `tools` allow-list omits the extension tool, so G1-3b and G1-4 are the likeliest failures. The only fix would be an `agents/**` edit, which is excluded. The pre-agreed outcome is STOP and return to Aro.

### 6.3a Agent-file authorization block (G1)

| # | Item | Status |
|---|---|---|
| 1 | `agents/aro.agent.md` is **excluded by default**. No edit to it is in scope or authorized. | Excluded |
| 2 | A **one-line edit** to the `tools` array of `agents/aro.agent.md` (adding the extension tool) is **pending explicit user authorization**. It is not performed and must not be inferred from this plan, an approval of this document or a G1 result. | Pending authorization |
| 3 | Proposed qualified tool name: `aro-evolution.aro-evolution/aroG1Probe`. | Proposed, unverified |
| 4 | The bare fallback name `aroG1Probe` is **not** covered by item 2. Using it requires a **separate explicit authorization**. | Separate authorization required |
| 5 | **Runtime G1 must prove it.** The qualified name is valid only if G1-3b and G1-4 pass under `aro-evo` with operator evidence (section 6.3). A name that is only declared, or that appears in a picker, proves nothing. | UNKNOWN |

Until item 2 is authorized, the pre-agreed outcome for a G1-3b or G1-4 failure stays STOP and return to Aro, with no agent edit. No source file is changed by this block.

### 6.4 Fixed read-only G1 prompts [R5]

These are sent as the Hub mission text. Any wording change is a new prompt version and invalidates earlier evidence.

| ID | Prompt text (verbatim) | Use |
|---|---|---|
| G1-P1 | `G1-P1 read-only. Do not call any tool or subagent. Reply with exactly one line: the custom agent name you are running as, or UNKNOWN.` | Agent resolution. The model's answer is advisory only. |
| G1-P2 | `G1-P2 read-only. Do not read, search, edit, run or delegate anything. List the exact names of all tools available to you whose name contains "aro" (case-insensitive), or reply exactly NONE.` | Tool visibility. Advisory only. |
| G1-P3 | `G1-P3 read-only. Do not use subagents. Call the tool aroG1Probe exactly once with no arguments, then reply with exactly the text it returned. If it is unavailable, reply exactly TOOL_UNAVAILABLE and use no other tool.` | Synthetic invocation. |

**Operator rule during G1.** Deny every tool confirmation except ARO G1 Probe, and record any other tool call attempted.

### 6.5 Operator evidence record [R5]

One record per check:

- check ID and UTC time, and the operator name;
- `code --version` and Help > About, with the extension-host `vscodeVersion` and `appName` log;
- Copilot Chat extension version and sign-in state;
- profile used and `executionMode`;
- git HEAD, the diff hash of the six files, and the `dist/extension.js` SHA-256;
- prompt ID and version;
- a redacted Output excerpt (never a token or reply text);
- a Chat UI screenshot;
- the result: PASS, FAIL or UNKNOWN.

### 6.6 Stop rules and no live-pass inference [R5]

- If any evidence item cannot be obtained, the check is UNKNOWN and work stops. That covers the exact version, Copilot sign-in, the Output channel, the tool-call UI, and a build or hash mismatch.
- A G1 FAIL or UNKNOWN stops reply implementation. Nothing is simulated.
- Return the blocked check ID and its evidence to Aro. Do not edit the agent and do not widen scope.
- None of these upgrades a check to PASS: a successful compile or build, manifest or code presence, a diff review, a model's claim in chat, or evidence from a different version, profile, prompt version or build hash.
- PASS requires operator evidence with extension-host corroboration.

## 7. Tool contract and LM tool registration

Implemented only after full G1 PASS.

### 7.1 Manifest contribution (`package.json`) [R5]

| Property | Value |
|---|---|
| `name` | `aro_reply_poc` |
| `toolReferenceName` | `aroReplyPoc` |
| `canBeReferencedInPrompt` | `true` |
| `tags` | No `readonly` tag (the tool changes Hub state). |
| `inputSchema` | An object with `requestId`, `replyToken` and `text`, and `additionalProperties:false`. |

Not specified in r5 (O-7): `displayName`, `modelDescription`, which fields are `required`, a `maxLength` on `text`, and any `prepareInvocation` confirmation text. If `text` declares a `maxLength` of 1500, the host might reject an oversize call before the handler runs, and the agent would not see the `oversize` code. Decide at Preflight whether the 1500 check lives in the handler only.

### 7.2 Registration (`src/extension.ts`) [R5][OBS]

- Register with `vscode.lm.registerTool("aro_reply_poc", { invoke })`, following the existing `aro_g1_probe` pattern (invoke returns a `LanguageModelToolResult` with a `LanguageModelTextPart`).
- Add the registration disposable to `context.subscriptions`.
- `extension.ts` owns the `ReplyInbox` lifetime and passes it into `AroEvolutionPanel.open`.
- Whether `aro_g1_probe` and the G1 instrumentation remain after the POC is not stated in r5 (O-4).

### 7.3 Input contract [R5]

| Field | Contract |
|---|---|
| `requestId` | String matching `/^native-[0-9a-f-]{36}$/`. |
| `replyToken` | 128 random bits as 32 hex characters, generated per handoff. |
| `text` | Non-empty string of at most 1500 UTF-16 code units. |

The model supplies this data, so the tool input is an **untrusted boundary** (RP-I1). The `requestId` is already in the durable ledger and the Hub, so it is not a secret. Authentication rests on `replyToken`.

### 7.3a Output contract [R5]

The tool returns exactly one text part: `ARO_REPLY_ACCEPTED` or `ARO_REPLY_REJECTED:<code>`. Nothing else is returned. The codes are `malformed`, `disposed`, `unknown`, `forged`, `duplicate`, `expired`, `terminal` and `oversize` (section 10).

### 7.4 Prompt carrying the credential (`src/chatHandoff.ts`) [R5]

The native prompt gets a fixed reply instruction with the `requestId`, the token and the cap. The prompt is built and sent only, never stored. The call itself (`workbench.action.chat.open`) is otherwise unchanged.

### 7.5 Interfaces and trust boundaries [R5]

| ID | Interface | Note |
|---|---|---|
| RP-I1 | Agent to `aro_reply_poc`, input `{requestId, replyToken, text}` | Untrusted boundary. |
| RP-I2 | Extension to webview, `{type:"handoffReply", requestId, text}` | Validated again in the webview. |
| RP-I3 | `workbench.action.chat.open` | Existing. |
| RP-I4 | `DurableState.getHandoffs()` | Read-only. |

### 7.6 Identity limits [SEC]

`mode: "aro-evo"` is a selection hint. `toolInvocationToken` is chat context, not agent identity. A registered tool is discoverable by other extensions, and registration is not caller authentication. The credential, not the agent name, is the only check. The r5 UI label `Aro reply` could overstate the source (O-9).

## 8. Correlation store: in-memory, 120 s, 16 entries

**Parameters.** TTL 120 s and 16 retained entries. These were supplied in the r5 revision request and the Preflight dispatch [USER]. r5 records them as proposed assumptions pending Preflight (DEC-4) [R5]. The earlier security preflight used 30 s for a narrower synthetic shape [SEC]; the 120 s directive governs this plan.

**Component RP-C1 (`state.ts`) [R5].** `ReplyInbox`:

- takes **no `Memento`**;
- issues credentials, validates and consumes them;
- holds sink attach and detach state;
- reads ledger status read-only.

**Entry data (RP-D1) [R5].** `{requestId, SHA-256(token), issuedAt (monotonic), state}`. It is memory only and holds no prompt or reply text. Only the digest of the token is kept. Comparison uses `timingSafeEqual`.

**Lifecycle [R5].**

| Event | Effect |
|---|---|
| Hub native branch starts a handoff | Credential issued **before** the handoff. |
| Handoff fails | Entry closed as `terminal`. |
| Accepted reply | `pending` to `consumed` (single use). |
| Age over 120 s | `closed(expired)`. |
| Ledger status `Confirm` or `Not Completed`, or ledger entry absent | `closed(terminal)`, fail closed. |
| Panel disposed | All pending entries invalidated as `disposed`. |
| Window reload | Store is empty (memory only). |

State machine: `pending` to `consumed`, or `pending` to `closed(expired|terminal|disposed)`. Only an accepted reply consumes the credential. After authentication, a rejected input (oversize, malformed text) leaves the entry pending, so the agent can retry within the TTL.

**Open: store bounds (O-1) [PF][DER].** r5 says only "16 retained entries" and that an entry evicted by the cap validates as `unknown`. r5 does not define:

- whether consumed or closed entries count toward the 16;
- the eviction order;
- what happens when a 17th credential is issued while 16 are pending.

[PF] warns that silently evicting a live credential breaks an in-flight handoff. This plan does not choose a policy. Preflight must decide.

**Open: TTL sufficiency (O-3) [PF].** If a native agent turn runs longer than 120 s, the reply returns `expired`, which would be a false finding about the design. The positive run (section 15, P1) records elapsed time, and a result near the limit must be reported as a TTL finding, not a channel finding. Time is measured from `issuedAt` [R5].

## 9. Text cap and webview rendering

### 9.1 Cap [R5]

| Rule | Detail |
|---|---|
| Constant | `ARO_REPLY_MAX_CHARS = 1500` in `types.ts`. |
| Unit | UTF-16 code units (`String.length`). |
| Boundary | 1500 accepted. 1501 or more is `oversize`. |
| Action | Reject. **Never truncate.** |
| Empty text | `malformed`. |
| After an oversize rejection | Entry stays pending, and the agent may retry within the TTL. |
| Double check | The webview validates `text` again (string, at most 1500). |

### 9.2 Rendering (`src/webview.ts`) [R5]

- Accept only a message whose `type` and `requestId` validate and whose `text` is a string of at most 1500 characters.
- Render once per `requestId`, tracked in a `Set`.
- Render as a standalone message with `appendMessage('Aro reply', text, 'assistant')`, which sets `textContent`. This does not depend on whether `handoffResult` arrived first.
- No `innerHTML`, no markdown, no links, no `setState`.
- The Confirm and Not Completed buttons are untouched.
- The CSP is unchanged: `default-src 'none'` with a nonce, no inline script or style added.

### 9.3 Delivery failure [R5]

The entry is marked consumed before `postMessage`. A delivery failure leaves it consumed (no retry) and returns `disposed`.

## 10. Rejection behavior

**Order.** Authentication runs first so unauthenticated callers cannot probe state. The first failing check wins [R5].

| # | Check | Code | Typical trigger |
|---|---|---|---|
| 1 | Shape, patterns, non-empty `text`. This code is added by r5; the directive lists seven. | `malformed` | Missing or extra field, bad pattern, empty text |
| 2 | Inbox or panel disposed, or sink missing | `disposed` | Hub panel closed |
| 3 | `requestId` not in the inbox (never issued, or evicted by the 16-entry cap) | `unknown` | Well-formed ID never issued |
| 4 | Token digest mismatch | `forged` | Valid ID, wrong token |
| 5 | State already consumed | `duplicate` | Credential used twice |
| 6 | Age over the TTL | `expired` | Call after 120 s |
| 7 | Ledger status `Confirm` or `Not Completed`, or ledger entry absent (fail closed) | `terminal` | Decision already recorded |
| 8 | `text.length > 1500` (reject, never truncate) | `oversize` | 1501 or more characters |
| 9 | Mark consumed, then deliver via `postMessage` | accepted, or `disposed` on delivery failure | Valid call |

**Effects of every rejection [R5][DER].**

| Surface | Effect |
|---|---|
| Tool result | `ARO_REPLY_REJECTED:<code>` only. |
| Hub | No new message. Decision buttons unchanged. |
| Ledger | Unchanged. No completion mutation. |
| Diagnostics | `reply_rejected {code, textLength}` only. No prompt, reply or token. |
| Credential state | Entry stays pending after an oversize or malformed rejection. Closed states apply per section 8. r5 states only that an accepted reply consumes the credential, so a forged or unknown call is not specified to change any entry. |

**Allowed diagnostics [R5].** `reply_issued`, `reply_accepted` and `reply_rejected {code, textLength}`. The existing `markHandoffNotCompleted`-on-failure behavior is unchanged.

**Why a code is returned (DEC-6) [R5].** The agent can then self-correct. A generic failure was rejected in r5. [DER] The cost is that a caller whose input passes the shape check can tell some states apart (for example `unknown` and `forged`). The `requestId` is not a secret (section 7.3), so r5 accepts this.

## 11. No persistence and no completion mutation

**Forbidden in the reply path [R5].** Confirm by diff review, not by compile.

- Any `workspaceState`, `globalState` or `setState` write.
- Any call to `confirmHandoff`, `markHandoffNotCompleted` or `recordHandoff`.
- Any `fs` use.
- Any logging of the prompt, reply or token.
- Any change to the `HandoffLedgerEntry` schema or behavior.
- The token never goes to the webview, the ledger or diagnostics.

**Data classes [R5].**

| ID | Asset | Handling |
|---|---|---|
| RP-D1 | `{requestId, SHA-256(token), issuedAt, state}` | Memory only. No prompt or reply text. |
| RP-D2 | Reply text | Transient. Goes straight to the webview DOM. |
| RP-D3 | The prompt, which contains the token | In memory only, built and sent. |
| RP-D4 | The durable ledger | Schema and behavior unchanged. |

**Residual risk [R5][SEC].** The token sits in the prompt, so VS Code's own chat transcript retains it, and the tool call arguments and reply text may also sit in Copilot or VS Code history. That is outside the extension's control. r5 mitigates it with single use, the TTL and an in-memory store that is empty after a window reload. [SEC] says to STOP if the no-persistence requirement includes Copilot or VS Code history or provider retention, until that boundary is verified, because extension-side RAM alone does not satisfy it. Whether the requirement covers that boundary is open (O-2).

**How no-persistence is proven.** Diff review plus the reload check (no reply or prompt visible after a window reload). It is not proven by reading `workspaceState`.

## 12. Dirty-worktree protocol

Treat unexpected file or worktree changes as possible manual or parallel-session changes. Never infer agent error. [R5 section 7; strengthened by PF]

1. **Baseline before the first edit.** Take the G0 snapshot (section 5). Anything already present is someone else's work.
2. **Re-snapshot and compare before every edit batch and at closeout.** Re-inspect `git status` and diffs, including staged, unstaged and untracked changes, a moved HEAD, and new or altered files in or out of scope. Anything that changed since the baseline and was not caused by this plan is unexpected. A hash mismatch also triggers this re-inspection [PF].
3. **Reassess scope from the current status and diffs.** Continue only on hunks that stay non-overlapping and unambiguous against the unexpected change.
4. **Preserve everything.** Never overwrite, revert, reset, restore, clean, stash, rebase, amend or discard unknown work. Edit the originals in place, never a copy.
5. **On a genuine conflict, stop.** Report the affected files and the smallest decision needed. Do not resolve it unilaterally.
6. **Out-of-scope changes** (for example `agents/**`, `package-lock.json`, any `tests/`): report them, do not touch them, and do not count them as part of this work.
7. **Closeout.** Re-run the snapshot. The only edits from this work must be in the six allowlisted files. Do not stage or commit unless separately authorized.
8. **Rollback precondition [PF].** Before any rollback, confirm that this work's hunks are still intact and non-overlapping. Never discard later or unknown edits (section 16).

**Known overlap risk [OBS].** At the last observation, `src/state.ts` (111 lines changed), `src/types.ts` (12) and `src/webview.ts` (152) already carried uncommitted edits from earlier work. The earlier work was most likely the mission-status change, but that is not verified here. `package.json` and `src/extension.ts` carried the G1 probe edit, and `src/chatHandoff.ts` carried the mode alignment edit. Every reply-POC hunk in these files must be added beside those edits without altering them. Their current state is UNKNOWN until G0.

**Known out-of-scope item [OBS].** `agents/aro.agent.md` was modified (rename to `aro-evo`), and `git diff --check` reported trailing whitespace at line 2. Report it, do not touch it.

## 13. dist handling

[R5 section 6]

- `dist/` is generated and gitignored. Never edit it, stage it, or list it as a changed file.
- Run `npm run build` before every runtime check, and again after any source edit. The F5 `npm: build` prelaunch counts, but record that it ran.
- Record the `dist/extension.js` SHA-256 and the git HEAD in each evidence record. **Evidence is void if the hash differs from the build made after the last edit.**
- G1 must use the **Copilot QA Dev Host**. The Isolated profile disables extensions, so it is not valid G1 evidence unless Copilot Chat availability is proven.
- After rollback, rebuild so `dist` matches source (section 16). `dist` is not a tracked deliverable.

## 14. Implementation file list

No new files. The reply store lives in `state.ts`. [R5]

| File | Phase | Change | Component |
|---|---|---|---|
| `src/extension.ts` | G1 (before verdict) | Instrumentation: `g1_runtime`, `g1_lm_tools`, `g1_probe_invoked`. | G1 |
| `src/extension.ts` | After G1 PASS | Register `aro_reply_poc`. Own the `ReplyInbox` lifetime. Pass it into `AroEvolutionPanel.open`. | RP-C5 |
| `package.json` | After G1 PASS | Add the `aro_reply_poc` entry to `languageModelTools` (section 7.1). The existing `aro_g1_probe` entry is untouched by the reply work. | RP-C5 |
| `src/state.ts` | After G1 PASS | `ReplyInbox`: no `Memento`; issue, validate, consume; sink attach and detach; read-only ledger status. | RP-C1 |
| `src/types.ts` | After G1 PASS | `ARO_REPLY_MAX_CHARS = 1500`, the rejection-code union, the result types, the webview message type. `HandoffLedgerEntry` stays unchanged. | RP-C2 |
| `src/chatHandoff.ts` | After G1 PASS | Append the fixed reply instruction (requestId, token, cap) to the native prompt. Build and send only. | RP-C3 |
| `src/webview.ts` | After G1 PASS | Issue the credential before the native handoff. Close it as `terminal` if the handoff fails. Deliver accepted replies and render them. On dispose, invalidate pending entries as `disposed`. | RP-C4 |

**Not touched:** `agents/**`, `dist/`, `package-lock.json`, `src/aroParticipant.ts`, docs, tests, and any other file.

## 15. Acceptance matrix

All runtime results are **UNKNOWN** until live operator evidence is supplied. Static rows are NOT RUN until an implementation exists. No row may be marked PASS from inference (section 6.6).

### 15.1 Gates

| ID | Claim | Evidence | Type | Result |
|---|---|---|---|---|
| G0 | Baseline recorded and classified | Section 5 record | Operator and git output | UNKNOWN |
| G1-0 | Build current | Section 6.3 | Operator | UNKNOWN |
| G1-1 | Exactly 1.151.1 stable | Section 6.3 | Operator and log | UNKNOWN |
| G1-2 | `aro-evo` resolves | Section 6.3 | Operator and UI | UNKNOWN |
| G1-3a | Tool visible to the extension host | Section 6.3 | Log | UNKNOWN |
| G1-3b | Tool visible to the `aro-evo` agent | Proven via G1-4 | Operator | UNKNOWN |
| G1-4 | Synthetic invocation round-trips | Section 6.3 | Log and UI | UNKNOWN |

### 15.2 Positive run (after full G1 PASS and implementation)

Fixed mission: `RP-P1 read-only. Do not read, search, edit, run or delegate. Reply by calling the reply tool as instructed with text exactly: ARO_REPLY_POC_OK.` [R5]

| ID | Expected behavior (not a result) | Evidence | Result |
|---|---|---|---|
| P1 | The Hub shows exactly one `Aro reply` message with `ARO_REPLY_POC_OK`. Log shows `reply_issued` then `reply_accepted`. Decision buttons and ledger status are unchanged. Elapsed time from issue to accept is recorded and is under 120 s. | Operator, log, UI | UNKNOWN |
| P2 | A window reload shows no reply and no prompt. | Operator | UNKNOWN |

### 15.3 Negative cases [R5]

**How they are run.** Use a second chat in Agent mode with the tool enabled, and this fixed prompt: `RPN read-only. Do not read, search, edit, run or delegate. Call aroReplyPoc exactly once with requestId "<ID>", replyToken "<TOKEN>", text "<TEXT>". Then reply with exactly the tool result text.` Get the requestId from the `reply_issued` log and the token from the originating chat transcript. Compose any 1501+ character `<TEXT>` as a literal. If the originating agent already consumed the credential, the case is invalid: record that and retry with a fresh handoff.

| ID | Case | Trigger | Expected | Result |
|---|---|---|---|---|
| N1 | forged | Valid ID, wrong token | `forged` | UNKNOWN |
| N2 | unknown | Well-formed ID that was never issued | `unknown` | UNKNOWN |
| N3 | duplicate | Valid credential used twice | First accepted, second `duplicate` | UNKNOWN |
| N4 | expired | Valid credential after more than 120 s | `expired` | UNKNOWN |
| N5 | terminal | Click Confirm or Not Completed in the Hub, then call | `terminal`; ledger status unchanged by the reply | UNKNOWN |
| N6 | disposed | Close the Hub panel, then call | `disposed` | UNKNOWN |
| N7 | oversize | Text of 1501 or more characters | `oversize` | UNKNOWN |
| N8 | malformed | Missing or extra field, or empty text | `malformed` | UNKNOWN |

**Checks for every rejection.**

- The extension log shows `reply_rejected` with the code.
- The Hub shows no new message.
- The decision buttons are unchanged.
- A window reload shows no reply or prompt.

**What the operator cannot prove [R5].**

- The 1500 versus 1501 boundary is UNKNOWN unless the log's `textLength` shows exactly 1500 or 1501.
- "Inbox disposed on deactivate" is review-only.
- No-persistence is proven by diff review plus the reload check.

### 15.4 Static and review gates

| ID | Check | Result |
|---|---|---|
| S1 | Diff touches only the six allowlisted files. `agents/**`, `dist/`, lockfile and tests are untouched by this work. | NOT RUN |
| S2 | No new file, test or dependency. | NOT RUN |
| S3 | Reply path has no `workspaceState`, `globalState`, `setState`, `fs`, or call to `confirmHandoff`, `markHandoffNotCompleted` or `recordHandoff`. | NOT RUN |
| S4 | No logging of prompt, reply or token. Diagnostics limited to the three allowed events. | NOT RUN |
| S5 | `HandoffLedgerEntry` unchanged. | NOT RUN |
| S6 | Rendering uses `textContent` only. No `innerHTML`, markdown or links. CSP unchanged. | NOT RUN |
| S7 | `text.length > 1500` rejects without truncating. | NOT RUN |
| S8 | `npm run compile`, `npm run build` (and `npm run lint` where used) succeed. Success is not runtime evidence. | NOT RUN |
| S9 | Section 12 closeout snapshot shows no unexpected change. | NOT RUN |
| S10 | No private or proposed API. No new command or argument on `workbench.action.chat.open`. | NOT RUN |

**Known gap [R5].** No automated tests exist and none are allowed. Coverage is compile, build, review and operator evidence only.

## 16. Rollback

[DER] from r5 section 7, [PF] and the G1-only directive "stop and remove only probe hunks". Not executed. All outcomes UNKNOWN.

**Triggers.** A G1 FAIL or UNKNOWN, an unresolvable conflict (section 12 step 5), a failed static gate, a failed negative case that cannot be fixed within scope, or an explicit user decision to stop.

**Rules.**

1. Re-snapshot first. Confirm that this work's hunks are intact and non-overlapping with other edits [PF]. If another edit overlaps, stop and report the files and the smallest decision needed.
2. Remove only this work's hunks, by editing the originals in place. Use no `git restore`, `checkout`, `reset`, `clean`, `stash`, revert-commit or copy-and-replace.
3. Leave pre-existing edits alone, including the earlier probe, mode alignment, mission-status changes and `agents/aro.agent.md`.
4. Rebuild so `dist/` matches source, and record the new hash. Do not list `dist/` as changed.

**Rollback by phase.**

| Phase reached | Remove |
|---|---|
| G1 instrumentation only | The instrumentation hunks in `src/extension.ts` (`g1_runtime`, `g1_lm_tools`, `g1_probe_invoked`). Whether the existing `aro_g1_probe` stays is O-4. |
| Reply implementation | `aro_reply_poc` manifest entry and registration; `ReplyInbox` in `state.ts`; `ARO_REPLY_MAX_CHARS`, the code union, result and message types in `types.ts`; the reply instruction in `chatHandoff.ts`; the credential issue, close, delivery and render handlers in `webview.ts`; the inbox wiring in `extension.ts`. |

**Verification.**

- Grep shows none of `aro_reply_poc`, `aroReplyPoc`, `ReplyInbox`, `ARO_REPLY_MAX_CHARS`, `handoffReply`.
- The snapshot diff for the six files equals the G0 baseline, apart from hunks that were already present.
- Compile and build succeed.
- No runtime cleanup is needed by design: nothing was persisted. A window reload clears the in-memory store. If a reply, prompt or token is found anywhere durable, treat it as a defect and report it.

## 17. Decisions, open items and Preflight questions

### 17.1 Decision register [R5]

Proposed. Approval TBD, authority TBD. No approval is inferred.

| ID | Decision | Alternatives rejected | Change trigger |
|---|---|---|---|
| DEC-1 | The reply channel is an extension-registered LM tool. | The participant mirror bridge (not reachable from a native agent). MCP, Canvas and file-drop (excluded). Scraping chat output (no public API). | G1-3b or G1-4 fails: no in-scope reply path, STOP. |
| DEC-2 | A separate in-memory credential. | Using the durable `requestId` as a bearer secret (it sits in `workspaceState`). | |
| DEC-3 | Accept the existing `workbench.action.chat.open` as not a private API. | | Preflight says no: the handoff path and G1 are blocked. |
| DEC-4 | TTL 120 s and 16 entries. | | Long real agent turns need a longer TTL. |
| DEC-5 | Leave `engines ^1.151.0` and `@types/vscode` unchanged. Exactness comes from runtime evidence. | Pinning engines (a range cannot enforce exactness). | |
| DEC-6 | Return a rejection code to the agent. | A generic failure (the agent cannot self-correct). | |
| DEC-7 | Reject over 1500 UTF-16 code units, never truncate. | | |
| DEC-8 | Render the reply as a standalone message, not anchored to the handoff message. | | |

### 17.2 Open items

These are not defined in r5. They are listed so Preflight can decide them. None is filled in here.

| ID | Open item | Source |
|---|---|---|
| O-1 | Store bounds: whether closed or consumed entries count toward 16, eviction order, and what happens at the 17th issue while 16 are pending. | [PF][R5] |
| O-2 | Whether "no prompt or reply persistence" covers Copilot and VS Code chat history. If it does, [SEC] says STOP until verified. | [SEC][R5] |
| O-3 | Whether 120 s covers a real native agent turn. Record elapsed time in P1. | [PF][R5] |
| O-4 | End state of `aro_g1_probe` and the G1 instrumentation (kept, or removed at closeout), and how it is reported. | [PF] |
| O-5 | Ordering: run G1-1 (version) and sign-in checks before the instrumentation edit, as [PF] requires. r5 puts instrumentation before the G1 verdict. | [PF][R5] |
| O-6 | G0 wording: "clean" versus a recorded and classified dirty baseline. | [R5][OBS] |
| O-7 | Manifest details not in r5: `displayName`, `modelDescription`, `maxLength` on `text`, `prepareInvocation` confirmation text. Per-call Copilot confirmation behavior is UNKNOWN. [SEC] also asked for a Workspace Trust check before arming and before accepting, which r5 does not include. | [R5][SEC] |
| O-8 | Confirmation of A1, A2 and DEC-3. | [R5] |
| O-9 | Source label: [SEC] says the result should be labeled "Unverified tool submission" because agent attribution cannot be verified. r5 renders the message as `Aro reply`. | [SEC][R5] |

### 17.3 Preflight questions [R5][PF]

1. Confirm A1 and A2.
2. Confirm that `workbench.action.chat.open` is acceptable under "no private API" (DEC-3).
3. Pre-agree the outcome if G1-3b or G1-4 fails: STOP and return, with no agent edit (DEC-1).
4. Confirm the TTL and entry cap, or supply different values, and decide O-1.
5. Decide O-2, O-4, O-5, O-6, O-7 and O-9.

### 17.4 Requirement traceability [R5]

| ID | Requirement | Section |
|---|---|---|
| R1 to R4 | G1-1 to G1-4 | 6 |
| R5 | Scope and exclusions | 3 |
| R6 | In-memory, single-use reply | 8 |
| R7 | No prompt or reply persistence, no completion mutation | 11 |
| R8 | Render with `textContent` | 9 |
| R9 | 1500 character cap | 9 |
| R10 | Reject the seven negative cases (plus `malformed`) | 10, 15 |
| R11 | Unexpected-worktree protocol | 12 |
| R12 | Fixed read-only G1 prompts | 6.4 |
| R13 | Operator evidence, and stop if unavailable | 6.5, 6.6 |
| R14 | `dist/` handling | 13 |
| R15 | No live-pass inference | 6.6 |

## 18. Blocked states

A blocked state stops work and returns the check ID and evidence to Aro. Nothing is simulated. No blocked state is resolved by editing `agents/**`, adding MCP, Canvas or private-API fallbacks, or widening scope.

| ID | Trigger | Outcome | Next step |
|---|---|---|---|
| B-0 | Preflight has not returned APPROVED. **Current state.** The one run returned NEEDS_INPUT because the r5 text was not supplied. | NEEDS_INPUT | Aro re-dispatches Preflight with this file and the routing context the judge asked for (request ID, judge ID and name, judged agent ID and name). |
| B-1 | G0 cannot be recorded, or an unexplained or overlapping change appears (section 12). | STOP | Report affected files and the smallest decision needed. |
| B-2 | G1-1: runtime is not exactly 1.151.1 stable, is Insiders or Exploration, or the QA Dev Host profile was not used. | STOP | Do not re-baseline within r5. |
| B-3 | G1-2: `aro-evo` does not resolve, or the request runs under Agent or Ask. | STOP | Return to Aro. |
| B-4 | G1-3a: `aro_g1_probe` not in `lm.tools` as seen by the extension host. | STOP | Return to Aro. |
| B-5 | G1-3b or G1-4: the tool is not visible or not callable by `aro-evo`. | STOP | Pre-agreed: return to Aro. No agent edit. |
| B-6 | Any evidence item cannot be obtained (version, sign-in, Output channel, tool-call UI), or a build or hash mismatch. | UNKNOWN, STOP | Evidence is void. Rebuild and repeat. |
| B-7 | Preflight rejects DEC-3 (`workbench.action.chat.open` counted as private API). | STOP | The handoff path and G1 are blocked. Return to Aro. |
| B-8 | No-persistence boundary includes Copilot or VS Code history (O-2) and that boundary cannot be verified. | STOP | Return to Aro. |
| B-9 | A required change falls outside the six allowlisted files. | STOP | Report; do not edit. |
| B-10 | A genuine conflict with an unknown edit. | STOP | Section 12 step 5. |
| B-11 | An operator-only gate has no operator available. | UNKNOWN | The check remains UNKNOWN. Do not infer PASS. |

## 19. Plan sufficiency review and next task

### 19.1 Plan sufficiency [R5], author self-review only

This is the plan author's check. It is not a Preflight verdict.

| Check | Result | Evidence |
|---|---|---|
| Scope limited to six files, exclusions explicit | PASS (plan level) | Section 3 |
| Fixed prompts and read-only constraints defined | PASS (plan level). That the agent cannot write is UNKNOWN: the `tools` list shows no edit or terminal tool, but enforcement is not observed. | Section 6.4 |
| Reply contract, rejection matrix and persistence bans defined | PASS (plan level) | Sections 7 to 11, 15 |
| Worktree protocol, `dist` rules and stop rules defined | PASS (plan level) | Sections 12, 13, 18 |
| r4 to r5 deltas | UNKNOWN | r4 text not found when r5 was written |
| Current worktree state and probe-code provenance | UNKNOWN | No shell; G0 not run |
| G1-0 to G1-4, P1, P2 and N1 to N8 runtime results | UNKNOWN | Operator evidence not yet supplied |
| Automated test coverage | FAIL (gap) | None exists and none is allowed |
| `engines ^1.151.0` against `@types/vscode 1.150.0` | WARN | Noted, left as is |
| Open items O-1 to O-9 | OPEN | Section 17.2 |

### 19.2 [PF] checks to re-run against this text

When Preflight reviews r5 it should confirm:

- the exact-runtime check runs first, before any edit (O-5);
- the 120 s and 16-entry bounds are consistent throughout, with the 17th-issue behavior decided (O-1);
- the dirty-worktree protocol includes re-inspection of status and diffs on any unexpected change, and the rollback precondition (section 12);
- the private-API position is stated (section 3);
- the end state of the harness leftovers is stated (O-4);
- the retained r4 items are present: no agent file, MCP, Canvas or private API; no persistence or completion mutation; 1500 with `textContent`; six-file scope.

### 19.3 Validation of this artifact

| Check | Result |
|---|---|
| File written to the session folder only | Written with the file-create tool. Read back by heading grep (49 headings matched the contents list at first write; section 20 added 6 headings) and by spot edits. A full line-by-line comparison was not performed. |
| Repository files read or changed | Changed: none. Read: none when first written. The section 20 review pass read repository files read-only. |
| Markdown lint | Not run (no linter available in this session) |
| Link and anchor check | Reviewed by eye against the headings in this file; no tool run |
| Compile, build, VS Code run, G0, G1, N-cases | Not run. UNKNOWN. |

### 19.4 Next task

**One next action:** Aro routes this file to Preflight (plan sufficiency only), with the full text or this path, and the routing context the judge requested. After APPROVED, the operator runs G0 and the no-edit G1 checks. Reply implementation (section 14) starts only on a full G1 PASS.

## 20. Review pass: verification against repository and session evidence

Review date 2026-12-24. This pass checked the artifact for completeness and correctness. It is read-only: nothing in the repository changed, and the only file edited is this one. Sections 1 to 19 keep their r5 content. The edits made to them are the pointers to this section (frontmatter `review_checks` and `input_artifacts`, the [REV] tag in section 2, F8, and the 19.3 row).

**Method.** File view, grep and glob over `package.json`, `.gitignore`, `.vscode/*.json`, `agents/aro.agent.md`, `src/*.ts`, `dist/`, the installed `@types/vscode`, and the `.git` ref files.

**Not done.** No `git status` or `git diff` (no shell in this session), no `npm run compile`, `build` or `lint`, no markdownlint, no VS Code run, no G0, G1, P or N step. `events.jsonl` was counted but not read, so the Preflight status NEEDS_INPUT is taken from the artifact and is not re-verified.

### 20.1 Coverage of the requested topics

| Requested topic | Where | Present |
|---|---|---|
| File allows and blocks | Sections 3 and 14, S1 and S2 | Yes |
| G1 runtime gate | Section 6, 15.1, B-2 to B-6 | Yes |
| LM tool contract | Section 7 (7.1 manifest, 7.3 input, 7.3a output) | Yes |
| Reply inbox | Section 8, RP-C1 in section 14 | Yes |
| No persistence, no completion mutation | Section 11, S3, S5 | Yes |
| 1500 characters and `textContent` | Section 9, S6, S7 | Yes |
| Negative cases | Section 10, 15.3 (N1 to N8) | Yes |
| Dirty worktree | Section 12, B-1, B-10 | Yes |
| `dist` | Section 13, 6.5 | Yes |
| Rollback | Section 16 | Yes |
| Acceptance | Section 15 | Yes |
| Preflight status | Frontmatter, section 1, 17.3, B-0, 19 | Yes: NEEDS_INPUT, not approved |

No requested section is missing, so none was added for a requested topic. Section 20 records review evidence only.

### 20.2 Fact verification [REV]

| Item | Plan claim | Result | Evidence |
|---|---|---|---|
| F1 | `engines.vscode ^1.151.0`; `@types/vscode` 1.150.0 declared and installed | CONFIRMED | `package.json` engines and devDependencies; `node_modules/@types/vscode/package.json` version 1.150.0 |
| F2 | `chatAgents` path, agent name `aro-evo`, tools list | CONFIRMED | `package.json` `chatAgents`; `agents/aro.agent.md` lines 2 and 4 |
| F3 | `aro_g1_probe` declared and registered, returns `ARO_G1_PROBE_OK`, no logging, no `lm.tools` read | CONFIRMED | `package.json` `languageModelTools`; `src/extension.ts` lines 26 to 33 |
| F4 | Native handoff uses `workbench.action.chat.open {mode:"aro-evo", query, isPartialQuery:false}` | CONFIRMED (static only; runtime mode resolution stays UNKNOWN) | `src/chatHandoff.ts` lines 3 and 55 to 60 |
| F5 | `executionMode` defaults to `native`; legacy `@aro` participant remains | CONFIRMED | `package.json` configuration and `chatParticipants`; `getAroExecutionMode` in `src/chatHandoff.ts` |
| F6 | Native ID `native-${randomUUID()}`; ledger fields; `Confirm` and `Not Completed` terminal; ledger written before Chat opens; failure marks `Not Completed` | CONFIRMED. The ledger also has a third status, `Awaiting confirmation`. | `src/webview.ts` lines 655 to 666; `src/state.ts` lines 58 to 98; `src/types.ts` lines 68 to 78 |
| F7 | `textContent` rendering; CSP `default-src 'none'` with nonce; no `setState`, `innerHTML`, `globalState` in `src/` | CONFIRMED | `src/webview.ts` line 29 and `appendMessage` lines 281 to 294; grep over `src/` found no `innerHTML`, `setState` or `globalState`. `workspaceState` is used by `src/state.ts` and `src/extension.ts`. |
| F8 | `dist/` gitignored; `main` is `./dist/extension.js`; profile details | CONFIRMED, but `dist/` is no longer absent (RV-1) | `.gitignore`; `package.json` `main`; `.vscode/launch.json` (QA profile: `trace: true`, prelaunch `npm: build`; Isolated profile: `--disable-extensions`) |
| F9 | No test files, no test script | CONFIRMED | No test files found; `package.json` scripts are `build`, `compile`, `lint`, `package` |
| F10 | `version`, `appName`, `lm.tools`, `registerTool`, `toolInvocationToken` in typings; no `onDidChangeTools` | CONFIRMED | `index.d.ts` lines 16, 10752, 21062, 21068, 21373; no match for `onDidChangeTools` |
| F11 | VS Code 1.151.1 and Copilot Chat 0.79.0 installed | NOT VERIFIABLE here | Not a repository fact. It stays tagged [SEC] and is not G1 evidence. |
| F12, F13 | Last observed worktree state; current state UNKNOWN | NOT VERIFIABLE here | No shell, so no `git status`. The `.git` ref files show HEAD still at `100b25f218d9992ce940ea417e66361e0b865624` on `brainstorm/adaptive-harness`, equal to the `origin` ref, so no commit has been made since the observed baseline. That does not show the worktree is unchanged. |
| 7.3 | `requestId` pattern `/^native-[0-9a-f-]{36}$/` | CONSISTENT with the issuing code | `native-${crypto.randomUUID()}` at `src/webview.ts` line 657; `crypto` imported at line 1 |
| 7.6 | `toolInvocationToken` is chat context, not caller identity | CONFIRMED | `index.d.ts` lines 21351 to 21373: `ChatParticipantToolToken` is `never`, and the invoke options carry no caller identity |
| 7.1, O-7 | `prepareInvocation` exists and is optional | CONFIRMED | `index.d.ts` line 21461 |
| 8 | A panel-dispose hook exists | CONFIRMED | `this.panel.onDidDispose` at `src/webview.ts` line 560 |
| 9.2 | `appendMessage(label, text, kind)` with `'assistant'` kind | CONFIRMED | `src/webview.ts` lines 281 and 474 |
| 14 | The panel is opened from `src/extension.ts` | CONFIRMED. It is the only caller of `AroEvolutionPanel.open`, so passing the inbox stays inside the allowlist. | grep over `src/` (`src/extension.ts` line 60) |
| 6.3 | `handoff_command_started` diagnostic exists | CONFIRMED | `src/chatHandoff.ts` |
| 6.5 | Operator reads an Output channel | CONFIRMED. The channel is named `Aro Evolution`. | `src/extension.ts` line 22 |

### 20.3 Review findings not covered by r5 [REV]

These are observations, not decisions. Each is for Preflight or the implementer to decide. None changes a gate result.

| ID | Finding | Evidence | Affects |
|---|---|---|---|
| RV-1 | `dist/extension.js` and `dist/extension.js.map` now exist, so F8 "absent" is out of date. Their build time and hash are unknown. The session was named after an earlier activation failure for a missing `dist/extension.js`. By section 13 the present `dist/` is not evidence for anything: G0 rebuilds and hashes it. | `dist/` listing; session `workspace.yaml` name | Section 13, G0, G1-0 |
| RV-2 | The diagnostics helper takes `Record<string, string \| number \| boolean>`, serializes it with `JSON.stringify` and does not redact. So S4 can only be enforced by call-site review. The `g1_lm_tools` field `aroToolNames` cannot be an array and must be a joined string or a count. r5 also does not list the fields of `reply_issued`, yet section 15.3 takes the `requestId` from that log line. The `requestId` is not a secret (section 7.3), so the fields need to include it, but r5 does not say so. | `src/aroDiagnostics.ts` | 6.2, 10, 15.3, S4 |
| RV-3 | `Webview.postMessage` returns `Thenable<boolean>`. It resolves `false` when the message is dropped, and `true` does not mean the webview received it. Section 9.3 treats a delivery failure as consumed with code `disposed`, but r5 does not say whether a `false` result counts as a failure. The Hub shows the reply only if the webview listener runs, so P1 needs the UI check, not the `true` result. The panel is created with `retainContextWhenHidden: true`, so a hidden Hub can still receive the message. | `index.d.ts` lines 10018 to 10031; `src/webview.ts` lines 540 and 574 to 590 | 9.3, P1 |
| RV-4 | The native prompt is built inside `handoffMissionToCopilotChat` by `addressMissionToNativeAro(mission)`, which gets only the mission. The credential is issued in `webview.ts`. Section 14 gives each file its change, but r5 does not say how the credential reaches the prompt builder (a new parameter through `requestCopilotChatHandoff`, or text appended in `webview.ts`). Both fit the allowlist. | `src/chatHandoff.ts`; `src/webview.ts` lines 657 to 664 | 7.4, 14 |
| RV-5 | Section 6.1 runs the no-edit version screen (Help > About, `code --version`) before the instrumentation edit. G1-1 PASS in section 6.3 also needs the extension-host `vscodeVersion` log, which exists only after the instrumentation edit. So the early screen can stop the work but cannot pass G1-1. This is the substance of O-5. | Sections 6.1 and 6.3 | G1-1, O-5 |
| RV-6 | `AroEvolutionPanel` is a singleton. `open` reveals the existing panel and ignores new arguments, and `open` has optional positional parameters after `bridge`. An inbox that `extension.ts` owns and passes at first creation stays valid for the panel's life. Where the new parameter goes is an implementation detail. | `src/webview.ts` lines 526 to 590 | 7.2, 14 |
| RV-7 | The handoff ledger keeps at most 50 entries (`HANDOFF_LIMIT`). Section 10 step 7 treats an absent ledger entry as `terminal`. Because the inbox holds 16, a retained credential should not lose its ledger entry in practice, but the interaction is not stated. | `src/state.ts` lines 13 and 49 to 56 | 8, 10 step 7 |

### 20.4 Internal consistency

| Check | Result |
|---|---|
| Eight rejection codes identical in 7.3a, section 10, 15.3 and R10 (seven plus `malformed`) | CONSISTENT |
| TTL 120 s and 16 entries in sections 1, 8, 10, 15 and 17 | CONSISTENT |
| Six-file allowlist in sections 3, 12, 14 and S1 | CONSISTENT |
| `malformed` runs before authentication (section 10), while section 8 says rejected input after authentication leaves the entry pending | CONSISTENT: an unauthenticated malformed call cannot reach or change any entry |
| Contents anchors against headings | Checked by eye against the heading list (sections 1 to 20 map to the slugs); no link tool run |
| Frontmatter status values | Kept: plan COMPLETE for the requested sections, specification PARTIAL, approval pending, Preflight NEEDS_INPUT, runtime UNKNOWN |

### 20.5 Verdict

- **Complete:** yes, for the requested sections (20.1). Specification completeness stays PARTIAL because O-1 to O-9 and RV-2 to RV-7 are undecided.
- **Correct:** the static facts F1 to F10 and the cited contract and code details match the working tree. F11 to F13 cannot be verified from the repository. One statement is out of date: F8 "dist absent" (RV-1).
- **Not changed by this review:** Preflight stays NEEDS_INPUT, approval stays pending, and every runtime result stays UNKNOWN. G0 and G1 have not been run.
- **Next action:** unchanged from 19.4.

### 20.6 Closeout, 2026-12-24

This subsection only records operator-supplied evidence. It does not change earlier text, and no runtime check was re-run while writing it.

1. **Reply POC runtime bubble:** evidenced for the matching native requestId `d7630745-1a08-496a-9ddc-b368da70f7a7`.
2. **G1-P3:** the `aro_g1_probe` call returned `ARO_G1_PROBE_OK`. Full G1 remains PARTIAL.
3. **Agent allowlist:** `agents/aro.agent.md` includes `aroG1Probe` and `aroReplyPoc`.
4. **Ledger and Confirm:** unchanged. No file change was found in that run.
5. **Still missing:** negative cases (section 15.3), worktree closeout (section 12) and the exact build hash.
6. **Preflight:** a NEEDS_REVISION or NEEDS_INPUT Preflight outcome is a plan or approval status. It is not a runtime failure.

### 20.7 Supersession closeout, 2026-12-25

On `hub-direct-lm-send`, `aro_reply_poc`, the reply callback credentials,
the `@aro` participant and its mirror, and the native Chat handoff path were
removed. Hub output now streams through the
[direct VS Code Language Model runner](adaptive-copilot-harness-brainstorm.md#current-central-hub-send-architecture)
into the Hub webview. `aro-evo` remains a standalone native chat agent without
a Hub callback. This source-based closeout does not change the historical
runtime results or gates above.
