# Aro Evolution Brainstorm

**Standalone adaptive Copilot harness**

**Document type:** Review-ready brainstorm and decision record
**Status:** The prior approved handoff-only Central Hub MVP direction is superseded on `hub-direct-lm-send`. This document grants no implementation or activation authority.
**Scope:** The current Central Hub Send path and the broader standalone Aro Evolution product proposal

## Objective: product promise

Build Aro Evolution as one complete, production-ready standalone Copilot adaptive harness
release. The release adapts to the workspace, user intent, task, and available capabilities. It
orchestrates native Copilot agents, specialist agents, skills, tools, models,
and, only when verified APIs and scopes exist, session coordination. It
discovers and proposes safe creation, update, or removal of agents and skills,
but performs every mutation only after explicit human approval and within a
bounded scope.

The harness learns model-task fit only from opt-in, scoped, verifiable outcome
evidence. It routes work to the right model and specialist without assuming
model strength or promoting itself. It coordinates multiple sessions only
through verified APIs and explicit leases or scopes.

Aro Evolution owns model capability learning and deterministic routing among
explicitly available models. Host routing remains relevant only when Aro
Evolution explicitly delegates a request to a host-selected route.

Its governing principles are decomposition, bounded authority, evidence,
Judge-like review, reversibility, human approval, and no silent mutation.
Compatibility with external content is optional. The architecture,
implementation, and authority model are designed for a new standalone product;
existing source from other projects is not a rewrite target and is not
required for operation.

**In short:** create a small, safe Copilot harness that learns the workspace
and the task, selects verified specialists and models, and coordinates work
without taking authority without evidence or approval.

## Single release tool concept

Aro Evolution is the adaptive orchestration/control plane for a standalone,
clean-slate product. In the broader product proposal, native Copilot Chat is an
execution host for separately initiated work and a last-resort fallback when
Aro Evolution cannot provide safe routing or capability coverage. The VS Code
Agent Sessions window is an execution and observation surface for local native
sessions, not a public cross-session-control API. Neither is part of the
[current Central Hub Send path](#current-central-hub-send-architecture).

The MVP is the complete first production release, not a lite baseline or staged
read-only shell. It includes one durable harness policy/store, workspace
discovery, bounded route planning, proposal generation, explicit approval,
verified execution through approved public interfaces, verification, snapshots,
and rollback; plugins, sub-harnesses, MCP transports, canvases, session
coordination, and learning are included only when their operations are fully
integrated, tested, and production-ready. Any capability without a verified
production contract is excluded from the release rather than shipped as an
inactive, advisory-only, presentation-only, or deferred capability.

## State and authority boundaries

| Classification | Meaning in this document |
|---|---|
| **Verified fact** | Repository evidence or public platform capability established by the cited official surface |
| **Proposed design** | Aro Evolution product decision or future behavior, not an implementation or approval |
| **Platform assumption / unknown** | A behavior that may exist in VS Code or a runtime but has no verified public API boundary here |

This distinction is mandatory in chat, plans, canvas views, proposals, and
route records. A proposed design must not be presented as a verified platform
capability, and an unknown must not be promoted by a successful UI display.

## Current Central Hub Send architecture

On `hub-direct-lm-send`, Send is an explicit user action in the
[Hub webview](../src/webview.ts). The extension's Aro-owned
[`HubDirectLmRunner`](../src/hubDirectLmRunner.ts) calls the VS Code Language
Model API directly and streams response text back into the live Hub. Send does
not open, seed, or attach to a visible native Copilot Chat session.

- **Explicit model:** **Aro Evolution: Select Copilot Model** saves a specific
  `aroEvolution.modelId` for the workspace. The runner requires exactly one
  available match for that ID from vendor `copilot`. If it cannot resolve that
  model, it sends nothing; there is no model or native Chat fallback.
- **One run lock:** The runner holds a single active Hub run slot and rejects
  overlapping Sends. Stop (also requested when the Hub panel is disposed)
  marks the run `cancelled` locally and releases the slot without waiting.
  Cancellation is cooperative: provider or tool work may continue, but late
  results are ignored.
- **Strict tool allowlist:** The only allowed tool is the read-only
  `aro_g1_probe`. The runner accepts at most one call per model response,
  with an empty input object, and stops on unsupported calls. Each run is
  limited to three tool invocations and at most four model requests.
- **Status-only history:** [Workspace state](../src/state.ts) keeps up to 20
  outcomes: run ID, status, timestamps, selected model vendor and ID, tool-call
  count, and an error code if applicable. It does not store prompt, response,
  or tool content. The runner records `running` before sending; on activation,
  any still-recorded `running` outcome becomes `unknown`. Interrupted runs
  are not resumed or replayed.

[`aro-evo`](../agents/aro.agent.md) remains a standalone native chat agent.
Hub Send does not invoke it, depend on one of its sessions, or receive a
callback from it. This section describes the branch source, not a live runtime
verification or acceptance of the broader production proposal.

## Approved Central Hub MVP intent (superseded)

The handoff-only direction below was approved at the time. It is retained for
its historical reasoning, not as the current execution contract. The
[direct LM runner](#current-central-hub-send-architecture) supersedes it.

### Responsibility boundary

- **Central Hub is a control plane, not a tool executor.**
- **Native Copilot Chat / the Copilot runtime is the execution plane.**
- Central Hub owns mission authoring, structured context, constraints, a target
  mode or participant when the installed runtime supports selection, handoff
  state, checkpoints, and user-confirmed completion.
- Copilot interprets and executes the handed-off mission using its normal
  models, tools, approvals, and runtime behavior.
- Central Hub must not claim or simulate hidden execution, reasoning, tool
  calls, progress, callbacks, or completion. It may report only state supported
  by its own handoff process and explicit user confirmation.

```text
Central Hub control plane
  author mission/context/constraints
              |
              v
      documented handoff + seed
              |
              v
Copilot Chat/runtime execution plane
  interpret -> use normal tools -> ask/obtain normal approvals
              |
              v
   Central Hub: user confirms completion
```

### Mission state model

```text
Draft -> Ready -> Handed off -> Awaiting confirmation -> Completed
```

`Completed` is entered only through user confirmation. A successful chat-open
action is handoff evidence, not execution or completion evidence. Checkpoints
belong to Central Hub's record of the mission and must not be described as
Copilot-internal state.

### Preferred first implementation

The preferred MVP path is a documented handoff that opens and seeds an ordinary
Copilot Chat with the prepared mission. If the installed runtime supports a
safe, public selection mechanism, the handoff may request a target mode or
participant; otherwise it must leave that choice to the ordinary Copilot
experience.

A disposable-runtime/API spike must establish the exact command, arguments,
seed behavior, participant or mode selection behavior, and observable result
before any of these details are treated as implementation facts. Add an Aro
participant later only if it provides useful control beyond the ordinary
chat handoff. A participant is not required for the MVP.

### `vscode.lm` is not the MVP execution model

A direct `vscode.lm` path would require Aro to build and operate its own model
request/tool loop, including tool dispatch and iteration policy. That is an
Aro-owned execution loop, not the desired Central Hub control-plane handoff.
If `vscode.lm` is used later, Aro explicitly owns, presents, and validates that
loop and its limitations rather than describing it as native Copilot execution.

### Known limits

The MVP must not assume:

- attachment to or control of an arbitrary existing Copilot session;
- access to a private transcript or conversation history;
- access to hidden Copilot internal state, reasoning, or model routing;
- visibility into or guarantees about tool calls;
- guaranteed callbacks, completion events, or acknowledgement beyond the
  behavior established by a public contract and runtime spike.

> **Historical validation requirements:** The exact VS Code handoff command and
> its arguments, ordinary-chat seeding behavior, target mode/participant
> selection, observable errors, and callback/completion semantics are not
> verified by this document. The handoff proposal required validating each
> against the supported VS Code engine and public API.

## Non-goals

- A replacement or rewrite of source or products outside Aro Evolution.
- A sidekick, subordinate plugin, migration shell, or provider-dependent redesign
  owned by another project.
- A requirement for a separate chat agent. Aro Evolution is the standalone
  product and primary entry point; existing Aro agents or content are optional
  future external inputs only.
- Autonomous agent or skill mutation, activation, publication, or session
  control.
- Hidden model telemetry, self-promotion, or routing claims unsupported by
  evidence.
- Cross-session coordination without verified APIs, identity, leases, or scope.
- Inherited activation or governance status from P7 or any other project.
- A requirement to use P7, Aro Management, or a particular provider, or
  a provider-specific integration.

## Top-level decision record: standalone product disposition

- **Decision direction:** the repository's clean-slate product concept is
  **Aro Evolution**, a standalone adaptive Copilot harness.
  It is not a sidekick, successor migration, provider-dependent redesign, or
  extension owned by any other Aro project.
- **Authority:** the standalone product owns its own product identity, packaging,
  activation, routing-coordination policy, and lifecycle, subject to
  separate human approval and Copilot/VS Code platform authority.
- **External-project relationship:** P7, Aro Plus, the former identity, Aro
  Management, and other projects are ignored for current authority and
  out of scope. They are not implementation dependencies or adoption gates.
- **Clean-slate boundary:** no legacy source, migration plan, or implementation
  reuse is implied merely because Aro philosophy inspired the concept.
- **Fallback:** native Copilot is allowed only as a last resort when Aro Evolution
  has no safe routing or capability coverage for the request.
- **Approval state:** this records the user's product direction, not an approval
  to implement, package, publish, or activate live state.

## Naming decision and challenge

- **Product name:** Aro Evolution. The descriptive subtitle is “Standalone
  adaptive Copilot harness,” not a second product name.
- **Meaning:** Aro Evolution now means an operating adaptive harness, not merely
  proposal or release governance.
- **Ambiguity:** any legacy repository or governance meaning is not carried
  into Aro Evolution and is ignored for current decisions.
- **Compatibility:** no compatibility, migration, or coexistence claim is made
  for any external project; such work would require a separate future decision.
- **Repository identity:** the repository identity
  `aro-evolution-for-copilot` is the present project identity; a separate future
  release decision would be needed for any other repository mapping.
  otherwise.
- **Ignored external status:** P7, the former identity, Aro Management, and other Aro
  project statuses are ignored and have no authority over Aro Evolution.
- **Removed name:** “Aro Adaptive Harness for Copilot” is removed as a product
  name and is not to be used as an alternate title.

## Repository evidence

Source inspection establishes the
[current Central Hub Send path](#current-central-hub-send-architecture), not
live runtime behavior or implementation or approval of the broader harness:

- Aro Evolution repository configuration or proposal artifacts do not by
  themselves establish implementation or activation.
- The Hub source does not verify live activation, provider-side model identity,
  or the proposed mutation, MCP, packaging, and session-control capabilities.
- Human approval is external. Aro Evolution may record an exact externally granted
  human decision, but may not grant or infer approval.
- VS Code-runtime capabilities remain unverified until public API and runtime
  evidence is established for Aro Evolution.

## Proposed design

The harness is a **candidate-producing and coordination-focused extension**.
Subject to later separate approval, it would:

- start with a minimum set of local discovery and planning commands;
- inventory available agents, skills, repository conventions, and declared
  model capabilities without executing or changing them;
- discover portable plugins and load only the capabilities required for a
  bounded request;
- maintain a durable harness state store independent of chat, canvas, and UI
  session state;
- use sub-harnesses or specialist profiles as bounded execution units, never
  as independent owners of product authority;
- project state into Canvas and Webview/WebviewView surfaces for visual review
  without making either UI authoritative;
- use MCP only as external capability transport when a verified server contract
  exists, never as a session-control mechanism;
- recommend or draft a new agent or skill;
- compare outcomes and route future requests to a suitable model or session;
- coordinate multiple Copilot sessions only through capabilities actually
  exposed by the installed platform;
- require human approval before creating, updating, activating, or publishing
  capabilities;
- create immutable snapshots and a rollback proposal before any approved
  change; and
- stop or fall back safely when identity, scope, evidence, or platform capability
  cannot be verified.

The initial goal is useful adaptation, not autonomous mutation. A harness that
cannot verify a platform capability must return a no-op or a proposal, never an
unverified success.

## Execution architecture

The roles below describe the broader production proposal, not the
[current Central Hub Send path](#current-central-hub-send-architecture).

**Aro Evolution — adaptive control plane**

- Owns product identity, scope, durable state, policy, discovery, route
  explanation, approval records, proposal state, snapshot references, and
  verification results.
- Determines whether a request can be handled locally by a known capability,
  assigned to a sub-harness/specialist profile, or delegated to an execution
  host.
- May observe an execution environment, but must not infer authority, success,
  or cross-session control from an UI surface.
- Applies mutations only through separately authorized, harness-owned
  operations after identity, scope, approval, and platform capability are
  validated.

**Native Copilot Chat — proposed execution host and fallback**

- Native Copilot Chat may host separately initiated work in VS Code; it does
  not execute Hub Send.
- It is the last-resort fallback when Aro Evolution lacks safe routing or
  capability coverage, or when a verified contract is unavailable.
- Host routing or provider fallback does not prove an exact response model or
  provider identity unless that identity is exposed by the public/runtime
  contract.

**VS Code Agent Sessions window — execution and observation environment**

- The Agent Sessions window is a local environment in which available sessions
  or subagents may execute and be observed.
- It may provide navigation and visible status, but this document makes no
  unsupported claim that Aro Evolution can list, open, send, cancel, terminate,
  or redirect another session.
- Cross-session behavior is excluded from the MVP until a public, isolated,
  authorized API is verified; it is not shipped as disabled or advisory.

**Plugins — portable capability packages**

A plugin is a portable package that may declare or bundle agents, skills,
instructions, MCP definitions, prompts, hooks, and canvases. Its contents are
inventory candidates and capability implementations, not proof that a package
is installed, active, or authorized. Plugin install/update/remove/enable/disable
operations are excluded unless a verified lifecycle API exists and the complete
production lifecycle, including approval, tests, and rollback, is implemented.

**Sub-harnesses and specialist profiles**

A sub-harness or specialist profile is a bounded execution unit for one task
domain or a set of tools. It receives a narrow scope, explicit dependencies,
an execution owner, observable status, and a final report. It does not own
harness policy, durable state, or approval authority. A specialist may be
project-specific or packaged in a plugin, but activation remains externally
approved.

**Canvas**

Canvas and Webview can both display harness activities. A canvas is a
session-adjacent rich interactive visualization: it can present plans, routes,
task graphs, capabilities, diffs, approval state, evidence, locally observed
sessions, live progress, logs, and rollback readiness. It is useful for
interactive review while a harness/session workflow is active, but Canvas is
session-bound and is not a durable authority or state store.

**Webview/WebviewView**

A Webview or WebviewView is extension-owned UI that VS Code hosts outside the
chat/canvas session surface. It can render harness state and display live
progress, task graphs, approvals, diffs, routing, logs, and rollback state through
subscriptions to harness-owned state/stores and public extension APIs. It is
better suited than a canvas to a long-lived sidebar, page, or persistent
display, because the extension can own navigation and presentation over time.
The webview itself is still only a projection of durable harness state, and a
WebviewView is not proof that harness state or an approved action has changed.

Both Canvas and Webview may collect review or action intent, but neither can
silently execute or mutate. Collected intent must go back through harness-owned
tool/API authority for scope, identity, approval, capability, and idempotency
validation. A Webview cannot provide cross-session Copilot control merely by
being a webview: session discovery, opening, sending, cancellation, or
redirection require separate public APIs and authorized scopes.

**MCP**

MCP is external capability transport: a governed way to discover and invoke
tools or resources exposed by an MCP server. MCP may be declared inside a plugin
or supplied independently. It does not provide session discovery or
cross-session control. Server identity, transport, authorization, sandbox scope,
and return evidence must be verified before execution.

**Durable state store**

The harness owns a durable, scoped state store separate from chat history,
Agent Sessions UI state, canvas state, and plugin package files. It should retain
bounded records for identity/scope, requests, plans, routes, evidence,
proposals, approval decisions, snapshots, verification, and rollback requests.
Chat and canvas are projections or input surfaces, not the authority for these
records. Retention, redaction, export, withdrawal, and deletion need separate
policy.

## Primary UI integration

Aro Evolution must be usable as a first-class standalone product. It must not
depend on a separate chat agent or require users to open an external
management surface. External agents or content are out of scope and do not
define the primary navigation or identity.

The proposed primary surfaces are:

- **Dedicated Copilot chat entry:** the normal conversational entry for
  workspace questions, inventory requests, route explanations, candidate
  proposals, and review handoff.
- **Command Palette:** normal first-class commands for opening, inspecting,
  drafting, approving, executing an already approved action, and verifying
  results. Palette commands are not developer-only or last-resort controls.
- **Agent Sessions window:** observation and execution environment for work
  available in the local VS Code host. No cross-session-control behavior is
  implied.
- **Operational view/canvas:** a workspace-scoped operational projection for inventory,
  requests, routes, proposals, approvals, evidence, snapshots, and platform
  boundaries. It is backed by durable harness state, not authoritative itself.
- **Status integration:** a bounded status indicator or status-bar item for
  scope, discovery state, pending review, execution/verification state, and
  fail-closed state.
- **Notifications:** concise alerts for approval required, verification
  required, capability unavailable, rollback-ready proposals, and external
  action completion. Notifications must link back to the relevant view or chat
  entry and must not approve or execute work themselves.
- **Webviews/WebviewViews:** extension-owned UI for richer management tables,
  task graphs, live progress, approvals, diffs, routing, logs, and rollback
  displays. A Webview is suitable for long-lived sidebar/page/display behavior;
  it must remain a non-authoritative client of harness-owned state and public
  APIs. The presence of a webview does not establish cross-session control.

## Primary experience: agent workflow office

**Normative main view**

The agent workflow office is the default game-style main view for Aro Evolution.
It has a central operations room/hub, persistent prompt/command entry, routing
and agent/hub nodes, live verified status, and a bottom agent/workflow panel.
Initial implementation may use 2D HTML/CSS/SVG; richer Canvas or renderer tiers
are optional. Only Aro Evolution is in primary scope: the view must not contain
duplicate or external Aro project cards or lists.

This presentation direction is not evidence that a canvas, Webview, VS Code
API, or 3D runtime can create or control the supplied scene or an exact session
arrangement. It must not imply cross-session dispatch, direct session control,
or autonomous mutation.

**Visual hierarchy**

- **Top bar:** workspace/project scope, active request or run identity, route,
  approval state, verification state, and fail-closed/unavailable capability
  indicators.
- **Central operations room/hub:** a readable task graph with current routing,
  agent activity, tool calls, verification gates, and evidence flow. The central
  hub is a projection of durable harness state, not a separate authority.
- **Node types:** routing, agents, tools, verification, approval,
  memory/knowledge, and metrics. A node may show a bounded label, evidence
  reference, and status; it must not display a capability or result that the
  harness has not verified.
- **Bottom agent/workflow panel:** compact agent cards and live, bounded evidence and
  activity streams. Cards identify the assigned role, scope, current task,
  status, and latest verified result. Streams show readable events rather than
  raw secret-bearing prompts or arbitrary token dumps.
- **Status indicators:** idle, running, waiting, blocked, approved, complete,
  failed. Waiting represents an external decision or dependency; approved
  records an exact decision; complete and failed require reconciliation with
  verified harness evidence.

**Video-style meaning**

“Video-style” means abstract, rich visual motion and presentation: animated
connections, gentle scene transitions, live projections, pulse or progress
signals, and agent cards that update as verified state changes. It does **not**
mean literal 3D, a copyrighted copy of any supplied image or artwork, a photoreal
office, or a requirement to simulate a physical environment. The first
acceptable implementation is a clear 2D operational view; richer motion and
depth are optional presentation enhancements, not proof of execution.

**Implementation tiers**

1. **Webview/HTML/CSS/SVG:** the baseline office projection. Use semantic HTML,
   CSS layouts and transitions, and SVG or DOM task graphs with accessible
   labels and state text.
2. **Canvas interaction or richer 2D/3D stage:** add bounded graph interaction,
   layout, zoom, filtering, motion, and WebGL or Canvas only when it improves
   evidence review and remains a projection of harness state.
3. **Optional external/game-style renderer or 3D engine:** use only if a concrete
   product need and maintained integration justify it. It is an optional enhancement,
   must not add authority or hidden session control, and must have
   an HTML/SVG fallback. For the MVP, no renderer is a release feature unless
   the integrated implementation, fallback, accessibility, tests, and rollback
   behavior meet the full production gate.

**Performance and accessibility**

- Provide a low-motion mode and honor platform reduced-motion settings.
- Keep keyboard navigation complete for graph selection, node and agent-card
  inspection, streams, approvals, and detail panels.
- Provide text alternatives, meaningful focus order, non-color status cues,
  and screen-reader/live-region support for important state and evidence
  changes.
- Every Canvas or game-style tier must degrade to a usable HTML/CSS/SVG or text
  fallback. A Webview or canvas rendering failure must not remove inspection or
  approval decisions from a supported surface.
- Throttle token and event updates, coalesce repeated status changes, and bound
  stream history and graph layout work.
- Animation is presentation only: motion, count-up numbers, scene transitions,
  or a “complete” visual effect are never success proof. Completion and failure
  require reconciled verification evidence.

**Safe rendering**

The office stage is a presentation projection of durable harness state. It must
not silently mutate files or memory, execute tools, dispatch work, create or
cancel sessions, change routes, activate agents or skills, or record approval.
Only the harness-owned authority may validate identity, scope, platform
capability, idempotency, and external approval. Collected UI intent must pass
back through that authority. Animation may reflect only a verified task state,
and unknown or stale evidence must remain visibly unknown or stale rather than
be portrayed as running or successful.

**Minimal vertical product workflow**

1. A workspace or request opens in the top bar and central office stage.
2. The graph shows the bounded plan, routed nodes, and waiting or running
   evidence in real time only for states exposed by the harness.
3. Agent cards and activity streams show scope, recent verified events, unknown
   fields, and evidence; the user may inspect a node or open detail.
4. An explicit review or approval gate is the only human-authorized mutation
   point. Silence or animation does not approve.
5. Execution is used only through a separately authorized, verified host or
   operation. The stage then reflects verified results or a rollback request;
   it never claims direct session control or execution success unsupported by
   evidence.

Navigation should follow a stable hierarchy:

1. **Aro Evolution root:** product status, active workspace scope, and resume
   point.
2. **Overview:** recent requests, current route, pending approvals, verification
   state, and any unavailable capability.
3. **Domain sections:** Inventory, Requests and Routes, Proposals, Approvals,
   Evidence, Snapshots and Rollback, and optional Compatibility.
4. **Detail panels:** exact scope, evidence references, assumptions, unknowns,
   diff, approval decision, execution status, and verification result.
5. **Action confirmation:** separate, explicit confirmation for any mutation,
   with no silent default.

The default view should show the active workspace, verified discovery status,
and pending review items before deeper detail. It should avoid presenting
external compatibility assumptions or project history as a preferred route unless they
are intentionally selected and verified for the request.

**Production-release commands**

- `Aro Evolution: Open`
- `Aro Evolution: Inspect Workspace`
- `Aro Evolution: Explain Route`
- `Aro Evolution: Draft Capability Proposal`
- `Aro Evolution: Review Pending Approvals`
- `Aro Evolution: Verify Results`
- `Aro Evolution: Create Rollback Request`

Command availability may be intentionally disabled when scope or platform
verification is missing. A disabled command must explain why and link to
inspection or scope review. Palette commands remain normal usage and must be
available independently of the chat entry.

**Proposed management sections**

- **Overview:** scope, recent work, pending decisions, and health.
- **Inventory:** agents, skills, tools, models, and platform boundaries.
- **Requests:** classification, risk, scope, and status.
- **Routes:** proposed route, evidence, assumptions, fallbacks, and explanation.
- **Proposals:** exact candidate diff, affected files, and approval state.
- **Approvals:** externally recorded decisions and required approver context.
- **Evidence:** verification, tests, telemetry eligibility, and unknown fields.
- **Snapshots and Rollback:** snapshot availability and rollback requests.
- **Compatibility:** optional adapters and their versions, status, and scope.

**Canvas and view authority**

A host Canvas or Webview/WebviewView management view may display harness state
and collect actions. Both are projections of the durable harness state and
cannot silently execute or mutate. They may not silently control sessions,
dispatch work, approve candidates, activate routing, or mutate files. A
collected action must return to the harness-owned tool/API authority, which
validates the current scope, identity, approval state, platform capability, and
idempotency before it may proceed. Canvas or Webview state is not evidence that
an action succeeded.

**Normal workflow**

1. **Enter:** chat, Command Palette, management view, or canvas.
2. **Plan:** Aro Evolution inspects a bounded scope and proposes a route,
   specialist/sub-harness, plugin, MCP need, evidence set, and rollback point.
3. **Review:** the user inspects facts, proposals, assumptions, unknowns, diff,
   cost/risk, and affected scope.
4. **Approval:** the user or external authority records an exact decision;
   silence, navigation, or opening a view never counts as approval.
5. **Execute:** only a separately authorized operation uses the approved plan
   through native Copilot/chat or another verified execution host.
6. **Verify:** test and workspace evidence reconcile with the durable harness
   state and are reflected in the Agent Sessions window and canvas projections.
7. **Rollback:** if verification fails or restoration is needed, create a
   reversible rollback request for the authorized owner; do not restore live
   state directly.

```mermaid
flowchart TD
  A[Chat / Command Palette / View / Canvas] --> B[Plan]
  B --> C[Review]
  C --> D{Approved?}
  D -->|No| E[Stop / Revise / Proposal retained]
  D -->|Yes| F[Execute]
  F --> G[Verify]
  G --> H{Passed?}
  H -->|Yes| I[Record result]
  H -->|No| J[Rollback request]
```

This UI contract does not assume cross-session creation, discovery, redirect,
send, cancel, or control. Any later session or subagent surface is advisory
until a public, isolated, and authorized API is verified. Canvas or view actions
must not imply that another session is open or was controlled.

## Product boundary

| Area | Harness role | Not allowed |
|---|---|---|
| Discovery | Inventory declared agents, skills, files, and capabilities | Claim undisclosed capability or authorization |
| Agent/skill creation | Produce a reviewable proposal and optional draft | Write, activate, or publish without approval |
| Model routing | Rank routes and explain a choice | Implicitly dispatch, resolve hidden telemetry, or bypass independently approved platform fallbacks |
| Learning | Store non-secret outcome evidence in an explicitly scoped record | Use or infer fine-grained model attributes from unavailable data |
| Session coordination | Observe and organize work through verified platform interfaces | Claim shared state or orchestration APIs that have not been proven |
| Approval | Present exact diffs and obtain explicit human decisions | Self-approve or interpret silence as approval |
| Rollback | Create snapshots and a reversible restore request | Restore live state directly |
| Activation | Request consideration only | Promote, activate, or change live routing |

The harness is a standalone product. P7, the former identity, Aro Management, and other
external projects are ignored and out of scope. No adapter, compatibility
relationship, dependency, or authority is assumed in the current scenario.

## Authority model

The clean-slate design must establish a standalone authority model rather than
preserve any external project's ownership by implication:

1. **The harness extension is the control plane.** It owns product identity,
   routing policy, discovery, recommendations, candidate state,
   delegation, session scope, and review surfaces.
2. **External adapters** are future assumptions only and do not exist as current
   authority or dependencies.
3. **Existing external implementations** are not presumed reusable or authoritative.
   Any schema or pattern may be re-evaluated independently.
4. **Human approvers** grant external decisions; the harness records only those
   decisions and never creates approval implicitly.
5. **Repository and marketplace owners** approve source mutations, publication,
   packaging; command execution does not create approval.

**Interaction surfaces do not alter this authority.** A canvas is a
host-provided visual interaction surface: it may display harness state and
collect user actions, but it is not a control plane and has no authority to
silently mutate, dispatch, approve, or control sessions. Subagents are
execution/observation units delegated through harness/session authority, not
independent owners of harness state or sessions. A canvas action takes effect
only when a harness-owned tool/API authority explicitly enables and validates
that action. Sessions and subagents remain scoped and governed by harness
session authority and any separately verified platform lease or API boundary.

Every request and artifact should retain tenant/workspace/environment scope,
actor identity, actor role, request correlation, evidence references, source
revision, and a clear mutation status. A missing or mismatched boundary fails
closed. P7 and other external project records are ignored and are not current
activation constraints or evidence gates.

## MVP: complete production release

The MVP is a single complete, production-ready release. Acceptance requires
every release feature to be real, working, integrated, tested, and
production-ready. The MVP must not contain a mock, placeholder,
prototype-only capability, inactive feature, presentation-only control,
simulated-status behavior, advisory-only mutation, read-only-only
product surface, or deferred feature. It is not a lite shell and there are no
staged or read-only product acceptance levels.

The release scope must include a durable harness policy/store; workspace and
capability discovery; bounded route planning and explanation; proposal
generation; explicit externally owned approval; integrated approved execution;
verification; immutable snapshots; and tested rollback. Each operation must
fail closed on malformed scope, unsupported contracts, unavailable platforms,
missing approval, or insufficient evidence.

The following are requirements for included operations, not acceptable
standalone MVP feature modes:

- approved workspace mutations must use verified file or repository operations;
- external network or MCP operations must use authenticated, scoped, versioned,
  tested contracts;
- model routing must expose verified evidence and actual/selected identity
  boundaries without unsupported telemetry claims;
- learning must be opt-in and operational, not a presentation-only record;
- plugins and sub-harnesses must have complete discovery and supported lifecycle
  behavior before inclusion;
- session coordination must use verified public APIs, isolation, leases, and
  cancellation semantics before inclusion;
- audit output must be JSON-compatible, redacted, durable, and linked to
  evidence;
- native Copilot is only an explicit, deterministic, verified fallback; it
  must not appear as a successful execution claim without evidence.

## Three customization levels

| Level | Scope | Intended use |
|---|---|---|
| **Project** | One workspace/repository or explicitly bounded workspace set | Repository conventions, project instructions, approved agents/skills/plugins, routes, and MCP definitions |
| **User** | One user profile across compatible projects | Personal defaults, preferred review style, approved specialist profiles, and opt-in outcome evidence |
| **Temporary** | One request or short-lived plan | Ephemeral scope, experimental route, one-off MCP/tool permission, and disposable specialist profile |

Temporary customization is not promoted into project or user state silently.
Project and user state remain separate: project policy wins for repository
scope conflicts; user defaults apply only where permitted; temporary scope may
narrow but must not broaden authority. All three levels are declarations or
records, not proof of activation.

**Complete first-release feature set**

The production release is scoped and delivered all at once. Project, user,
and temporary scope resolution; discovery; request and route records;
proposals; approval; execution; verification; snapshots; rollback; and
supported UI surfaces are shipped together. A capability is omitted rather
than deferred when no verified, integrated production contract exists.

No feature may become active merely because an interface is visible, a
package is discoverable, or a UI control is present. Release inclusion
requires executable behavior, persisted state, evidence reconciliation,
tests, failure handling, and rollback or safe removal as applicable.

## Adaptive lifecycle

The production lifecycle is a complete implementation and authority contract:

1. **Observe:** inventory the workspace and available declared capabilities.
2. **Classify:** identify task type, risk, scope, and required evidence.
3. **Recommend:** rank agent, skill, model, and session choices.
4. **Explain:** show why a route was selected, what evidence was used, and which
   assumptions remain.
5. **Draft:** create a diff or candidate record without applying it.
6. **Review:** a human and applicable Judge process inspect scope and risk.
7. **Approve:** an external authority records an exact decision.
8. **Apply:** only a separately authorized component executes the approved change.
9. **Verify:** inspect tests, repository state, and operational evidence.
10. **Retain or rollback:** retain the candidate or issue a rollback request to the
    authorized owner. The harness never restores live state directly.

## Model routing

Model routing should use a bounded policy, for example:

- task family;
- repository context size;
- tool requirements;
- latency or cost preference, if explicitly supplied;
- demonstrated success from opt-in, scoped, evidence-backed observations;
- risk tier; and
- provider/model availability declared by the platform.

Hub Send resolves the explicitly selected Copilot model through the public LM
API. This establishes which model handle is used for the request, not
model-strength telemetry or provider-internal response identity. The proposed
production release must use explicit policy and manually supplied or verifiable
evidence, and must not infer that a model is better from one observed outcome.

Routing must preserve Aro Evolution's own deterministic policy first. Native
Copilot or an optional existing route is allowed only as a last resort when
adaptive evidence is absent, stale, conflicting, outside scope, or when Aro
Evolution lacks safe coverage. The fallback must be explicit, deterministic,
and fail closed rather than silently treating host/provider fallback as
adaptive success. No external project adapter or other external route is part
of the current authority model.

Recommendations and dispatch to an explicitly selected chat/model are supported
when the installed public API exposes that selection. Aro Evolution owns model
capability learning and deterministic routing among explicitly available models.
Host routing or provider fallback can still leave exact provider and response-model identity
**not public-guaranteed**. The harness must not claim that a host-selected route
was the route actually used when only a public alias or routing event is known;
it may still own and report the identity and policy of its own route.

Every route choice should record `selected`, `reason`, `fallbackUsed`,
`evidenceReferences`, and `assumptions`. No result should imply successful
dispatch or model availability. `selected` may describe a recommendation,
an explicitly supplied model, or a route selected by Aro Evolution;
`actualModel` and provider fallback identity remain unknown only where a host
route or public API cannot expose them. Preserve that boundary rather than
treating unresolved host identity as a routing capability blocker.

## Agent and skill discovery

Discovery is an inventory and gap-analysis capability, not an autonomous
generator. It should identify:

- existing agent metadata and trigger descriptions;
- existing skill metadata and its package-relative procedure;
- repo-specific instructions and test conventions;
- duplicate or overlapping capabilities;
- missing capabilities inferred from repeated request classifications;
- stale capability references; and
- candidate owner and approval scope.

Creation or update is in scope only as a complete approved operation backed
by a verified public or repository-native lifecycle. Proposal-only behavior,
inactive controls, or draft-only CRUD are not accepted release features.
The current public docs establish contribution and provider formats, but not
necessarily a general public domain-specific agent/skill CRUD or lifecycle API.
When no such contract exists, lifecycle support is omitted from the release,
not shipped as a disabled or advisory-only capability. Included write or
activation operations must retain stable filenames, package paths, cross-links,
existing review patterns, snapshots, approval, tests, and rollback.

## Session coordination

Multiple Copilot sessions may be coordinated only by harness-owned,
verified platform facilities and authority. No cross-session API, shared session
state, or ability to terminate or redirect another session is assumed.

The VS Code Agent Sessions window is a verified UI environment for observing
or executing available work, not evidence of a public cross-session-control
API. Aro Evolution remains the control plane for local plans and for subagent
delegation only where a separately verified session/scope API exists.
Subagents are bounded execution/observation units delegated within a
harness-owned or separately leased scope. A canvas can display plan state and
collect user actions, but it cannot silently mutate that plan, dispatch work,
approve candidates, or control sessions. Any such action requires an explicit,
harness-owned tool/API operation that validates scope and authority.

Cross-session control is an included production release feature only when it
is backed by verified public APIs and complete isolation, authorization,
cancellation, and lease behavior. Session UI alone is not evidence of a public
API. Advisory-only plans, inactive controls, or simulated session status are not
accepted MVP features; either the coordination contract is implemented and
tested or the session-control feature is excluded from the release.

The proposed harness can maintain a local coordination plan containing a unique
request ID, task, scope, dependencies, assigned candidate session, status, and
observed result. If the platform exposes an event or session API, integration
would require a separate contract defining identity, transport, authorization,
and isolation. Until then, coordination is advisory and must not represent
commands sent to other sessions or workers.

Safe coordination behavior includes bounded fan-out, explicit session ownership,
idempotent request IDs, conflict detection, cancellation intent, and a final
human-visible summary. Failure or disconnection preserves the existing baseline
and does not widen authority.

## Repository structure

The proposed package layout should be reviewed before any source work:

```text
docs/
  adaptive-copilot-harness-brainstorm.md
src/
  adaptive-harness/       # proposed, not yet present
test/
  adaptive-harness/       # proposed, not yet present
```

Candidate modules should remain isolated until contracts are approved:

- capability inventory and scope verification;
- request classification;
- route policy and explanation;
- candidate agent/skill proposal generation;
- session coordination plan;
- approval state and rollback evidence; and
- adapters behind explicit platform capability interfaces.

The repository layout above is a proposed clean-slate sketch, not a mandate to
reuse existing `src/*.mjs` or `test/**` implementation. Existing repository
conventions may inform review or packaging only; this brainstorm proposes no
source or manifest change.

## All-at-once production roadmap

The MVP roadmap has no lite or staged acceptance levels. It is a single
delivery gate: product identity and authority, discovery and routing,
proposals and approval, execution, verification, snapshots and rollback,
supported UI surfaces, and every included integration must be complete and
production-ready when the release is accepted.

| Release workstream | Production acceptance |
|---|---|
| Standalone disposition | Signed product identity and independent authority are integrated; P7 and external projects are out of scope |
| Discovery and routing | Real bounded inventory and deterministic, evidenced routing operate in integrated tests |
| Proposal and approval | Reviewable diffs and externally owned approval produce executable, approved plans |
| Safe application | Approved mutations use verified interfaces, snapshots, tests, and tested rollback |
| Session and adaptive capabilities | Included only with verified APIs, complete isolation, real status, and production failure behavior |
| UI and accessibility | The complete office experience is integrated with durable state and passes accessibility and fallback tests |
| Production gate | Independent production evidence passes every applicable Aro Evolution gate before acceptance |

## Open decisions

### Approved gap-analysis decisions

The following gap-analysis decisions are approved. They establish document
contracts and review requirements; they are not evidence of implementation,
platform verification, publication, or activation.

1. **DGA-01 — Product identity and packaging:** Aro Evolution is the sole
   standalone product identity and the descriptive subtitle “Standalone adaptive
   Copilot harness” is not an alternate name. P7, Aro Plus, the former identity,
   and Aro Management have no authority over Aro Evolution. No publisher, package,
   governance, activation, or routing identity may be inherited from them.
   Future compatibility or migration with any external project is an external
   assumption, not current evidence or a gate. Aro Evolution uses a canonical
   independent publisher/package identity when it is separately registered;
   native Copilot is the last-resort execution fallback only.
2. **DGA-02 — Repository evidence:** Aro Evolution repository evidence is
   **UNKNOWN** until established by stable repository links, including exact
   commit, file path, fixture, and test links for a behavioral claim. Source,
   fixtures, external-project status, and documentation are never promoted to
   verified evidence merely by their presence. A claim should be
   reclassified only after an independent review records the exact evidence
   and test result; unsupported claims remain UNKNOWN rather than being
   inferred from this document.
3. **DGA-03 — Runtime capability verification:** Every runtime capability
   remains unverified until a disposable-build spike records the exact VS Code
   engine/build, public API symbol or declared contract, authorization scope,
   cancellation semantics, isolation behavior, and pass/fail result. Required
   spikes include host model identity and routed actual/selected fields;
   session list/open/send/cancel; Canvas, subagent, and Webview create/attach/
   observe/send/cancel behavior; agent/skill lifecycle; plugin
   install/update/enable/disable/uninstall; and MCP or external transport where
   applicable. UI visibility, deep links, or fixture success are not public API
   proof. Failures remain UNKNOWN and the affected capability is excluded from
   the MVP rather than asserted or shipped in an inactive state.
4. **DGA-04 — Approval contract:** Every mutation requires an externally owned
   approval record naming the independent approver, exact canonical plan hash,
   bounded scope and target identity, approve/reject decision, timestamp,
   expiry, revocation state, and idempotency key/request ID. Reapproval is
   required when scope or plan changes, approval expires or is revoked, or a
   retry cannot prove the original decision. The harness may record a decision
   but may never grant, infer, or self-approve authority.
5. **DGA-05 — Durable state:** The canonical durable store requires versioned
   schemas for policy, inventory, routes, proposals, approval records,
   snapshots, verification evidence, and learning records. A documented state
   machine must enumerate states, legal transitions, terminal failures, and
   recovery rules. Contracts cover redaction and retention, migration and
   rollback of stored schemas, ownership and lease semantics, concurrent
   writers, stale-state rejection, idempotency, corruption handling, and
   fail-closed preservation of the last known-good baseline.
6. **DGA-06 — Canonical scope:** Discovery and mutation scope use one canonical
   precedence contract: explicit request scope first, then approved workspace/
   repository roots, then approved user scope, with no implicit expansion.
   Multi-root requests must resolve a declared root set and ordered
   conflict/fallback policy. Any ambiguity, denied root, stale root, malformed
   boundary, or unavailable scope API fails closed and produces no mutation or
   success claim. Repository/workspace boundaries must be persisted with exact
   normalized identities rather than inferred from the current directory.
7. **DGA-07 — Routing contract:** Routing must ship with canonical test vectors
   covering intent, tool/skill availability, declared model capabilities,
   evidence, scope, conflicts, stale evidence, and unavailable capabilities.
   Deterministic tie-breaking, evidence freshness and expiry, duplicate route
   conflicts, fallback precedence, and fail-closed behavior are normative.
   Route records distinguish the selected model/capability and the actual
   execution model/provider, using separate fields; host-selected routing
   cannot populate exact actual identity unless a verified public/declared
   field proves it.
8. **DGA-08 — Proposal and lifecycle format:** Agent, skill, plugin, session,
   and harness proposals use standalone canonical lifecycle records and stable
   diff formats that identify source, target, scope, operation, dependencies,
   expected state, validation, approval, snapshot, and rollback. External-project
   serialization is not in scope. Validation and test vectors must
   cover malformed diffs, partial proposals, overlapping edits, stale targets,
   duplicate activation, and native-Copilot conflicts; unresolved
   conflicts prevent application.
9. **DGA-09 — Snapshot and rollback:** Every approved mutation must reference an
   immutable pre-change snapshot with a content digest, snapshot manifest,
   exact scope and target identity, creating approver/workflow identity,
   timestamp, restore authority, and verification record. Partial failure
   rolls back completed components in a documented, tested order, preserving
   evidence and the last known-good state. A snapshot or rollback cannot claim
   restoration unless replayed bytes and post-rollback verification agree.
10. **DGA-10 — Opt-in learning:** Learning is disabled by default. It may use
    only explicitly consented, scoped outcome evidence that is sanitized,
    classified, retained and deleted under a documented policy, with
    withdrawal and deletion semantics. Each evidence record requires provenance,
    confidence and revalidation; records expire or are invalidated when scope,
    capability, model, policy, or evidence freshness changes. Learning must not
    establish strength from hidden telemetry or perform self-promotion.
11. **DGA-11 — Cross-session/MCP/plugin production contract:** MCP transports,
    cross-session coordination, and plugin install/update/uninstall or
    activation are excluded until separately versioned, authenticated,
    capability-specific contracts exist and are integrated. Those contracts must specify
    identity, scope, authorization, lease, isolation, cancellation, conflict,
    state, revocation, and idempotency, plus fail-closed tests for missing
    APIs, stale leases, malformed scope, partial transport failure, and
    split-brain authority. Plugin discovery/UI/deep-link handoff does not imply
    lifecycle control; cross-session UI is not a coordination feature unless
    the verified production contract is implemented.
12. **DGA-12 — UI and accessibility acceptance:** UI or streaming acceptance
    criteria must be measurable and testable: status/plan/diff/approval/rollback
    projections must match canonical durable state, keyboard and screen-reader
    operation must be defined, contrast and focus behavior must meet a stated
    baseline, motion must respect reduced-motion preferences and have a
    bounded fallback, streaming must expose backpressure/partial-failure/
    retry/cancel semantics, stale or unavailable state must visibly fail closed,
    and accessibility plus fallback tests must run in the supported engines.
    UI success cannot imply authorization or mutation.

### Remaining unresolved decisions

- Which tools and skills does Aro Evolution own, and which remain available
  only through native Copilot or VS Code-runtime surfaces?
- Which public VS Code APIs and engine/build constraints are sufficient for
  session, Canvas, Webview, agent/skill, plugin, model, and MCP operations?
- How should Aro Evolution verify exact host/model identity and fail closed
  when public runtime fields do not expose it?

## Acceptance criteria

The MVP is accepted for production only when every included feature satisfies
every applicable condition below. There is no lite or staged acceptance level:

1. the harness product boundary and independent authority are explicitly
   approved;
2. platform assumptions are replaced by cited, verified capabilities or removed;
3. every included write, network, MCP, training, dispatch, publish, activation,
   session, UI, and learning operation is implemented, integrated, tested, and
   production-ready rather than mocked or left advisory;
4. every discovery and routing response distinguishes facts, assumptions, and
   unknowns;
5. human approval is mandatory for every mutation and is externally owned;
6. snapshots and rollback requests precede any approved application;
7. cross-session coordination uses only documented, verified production APIs;
   unavailable coordination is excluded rather than represented by advisory or
   simulated behavior;
8. model routing has deterministic fallback and no unsupported telemetry claim;
9. candidate agents and skills follow existing repository conventions and have
   stable, reviewable diffs;
10. tests prove fail-closed behavior for malformed scope, unsupported contracts,
    unavailable platforms, and approval absence; and
11. independent production evidence passes every applicable Aro Evolution gate;
    P7, Aro Plus, the former identity, Aro Management, and all external project
    statuses are ignored;
12. the default office layout presents a central operations room/hub, persistent
    prompt/command entry, routing and agent/hub nodes, live verified status,
    and a bottom agent/workflow panel, with no duplicate or external Aro
    project cards or lists in primary scope.

## Verified platform limitation matrix

Official VS Code documentation supports a verified limitation matrix, not the
old generic assumptions. Labels mean:

- **VERIFIED** — public documentation or public contribution/API surface establishes
  the capability.
- **NOT PROVIDED AS PUBLIC API** — no public extension API is established for
  the described operation.
- **UNKNOWN/RUNTIME-SPIKE** — the required behavior may exist in UI or
  runtime-host internals, but public API availability and stability are
  unresolved.
- **LIKELY PUBLIC but not sufficient** — a public surface or scope concept exists,
  but it does not by itself prove discovery, mutation, dispatch, or control.

| Capability | Status | Minimum practical boundary from official docs | Harness disposition |
|---|---|---|---|
| Chat agents and chat participants (`contributes.chatAgents`, `chat.createChatParticipant`) | **VERIFIED** | Chat participants are approximately VS Code 1.95-era public API; use the installed VS Code engine and API type declarations as the exact gate | Participant discovery/integration may be designed behind an adapter |
| `vscode.lm` inventory, model selection (`lm.selectChatModels`), direct requests (`LanguageModelChat.sendRequest`), tool registration and invocation | **VERIFIED** | Public AI/LM APIs are in the VS Code 1.x public API; verify the installed engine because individual symbols have different stabilization levels | Hub Send directly requests one explicitly selected Copilot model; exact response identity after host routing or provider fallback remains a separate question |
| Public skill provider (`chat.registerSkillProvider`) | **VERIFIED** | Agent Skills become public around VS Code 1.108/1.109 | Provider registration may be used only according to the installed API |
| Custom agent files and workspace/user/organization/remote scope concepts | **LIKELY PUBLIC but not sufficient** | Custom-agent-file and scope support follows the Agent Skills/custom-agent era around VS Code 1.108/1.109; do not infer lifecycle authority | Repository/workspace inventory may discover declared files; mutation support is included only with a verified production lifecycle |
| Agent Plugins static contributions/package formats and plugin UI/deep links | **VERIFIED** | Agent Plugins are approximately VS Code 1.110-era | Static inventory and UI/deep-link handoff may exist, but no lifecycle API is included unless fully verified and integrated |
| Agent Sessions UI | **VERIFIED** | Minimum boundary approximately VS Code 1.106 | Session UI may inform observability but is not cross-session control |
| Subagent UI and Canvas UI | **VERIFIED** as UI concepts; **NOT PROVIDED AS PUBLIC API** for control | Later preview versions than Agent Sessions, with no stable public API established here | Canvas is a session-adjacent visual surface, not a durable store or control plane; subagents are delegated execution/observation units. No silent mutation or dispatch |
| Webview/WebviewView UI | **PUBLIC EXTENSION UI CAPABILITY**; harness-state and cross-session-control APIs are separate concerns | Use VS Code extension APIs/version declarations to establish the exact Webview/WebviewView boundary | Webviews may display harness-owned state through public extension APIs and subscriptions, including live progress and review data. A webview is not a public cross-session Copilot control API and cannot silently execute or mutate |
| Agent Host protocol | **UNKNOWN/RUNTIME-SPIKE** | No minimum stable public API boundary established | Do not design against it as a public contract |
| Exact model identity after host routing or provider fallback | **UNKNOWN/RUNTIME-SPIKE** | `ChatRequest.model` is public for explicit chat participants, but routed host actual provider/response identity is not guaranteed | Aro Evolution owns model capability learning and deterministic routing among explicitly available models; unresolved host identity is a public-API limitation |
| List/open/send/cancel/terminate another Copilot session | **NOT PROVIDED AS PUBLIC API** | No public minimum boundary established | Exclude from the MVP or implement through a separately verified production contract; do not ship advisory or simulated control |
| Agent/skill create/update/delete/activate lifecycle | **NOT PROVIDED AS PUBLIC API** | No public general CRUD boundary established | Exclude lifecycle support or deliver verified real operations with approval, snapshots, tests, and rollback; no proposal-only release feature |
| Third-party plugin install/update/uninstall lifecycle | **NOT PROVIDED AS PUBLIC API** | Marketplace UI and deep links do not establish extension lifecycle control | Exclude lifecycle support or deliver a verified production integration; no inactive package controls |
| General canvas or subagent creation/control | **NOT PROVIDED AS PUBLIC API** | Preview UI only; no public control API established | Exclude dispatch/control support or deliver a verified production contract; no UI-only simulated state |

Minimum runtime spikes:

1. **Host model identity:** on explicit dispatch and host-selected routes,
   record public request fields and any runtime response identity. Accept the
   host result only if a stable public/declared field identifies the actual
   model/provider without relying on hidden telemetry. Separately validate the
   identity and policy exposed by Aro Evolution for model capability learning
   and deterministic routing among explicitly available models; unresolved host
   identity must not block that capability.
2. **Session control:** in a disposable VS Code build, probe public extension APIs
   for session list/open/send/cancel and verify real isolation, authorization,
   identity, and cancellation semantics. Until this passes, cross-session
   control is excluded from the MVP; it is not shipped as disabled or advisory.
3. **Canvas/Webview/subagent control:** probe whether public extension APIs expose
   create, attach, observe, send, or cancel operations. Also confirm whether UI
   actions emit stable public events and whether Webview/WebviewView surfaces can
   subscribe to the harness-owned state store. A UI-only result remains unknown.
   Canvas and Webview actions must never bypass harness authority; subagent
   operations must remain delegated under an explicit harness/session scope.
4. **Agent/skill lifecycle:** test a supported contribution/provider/file lifecycle
   in a disposable workspace and record exact engine/build, scope, write
   authority, activation timing, and rollback behavior. No mutation may precede
   a separate approved contract.
5. **Plugin lifecycle:** test whether any public extension API can install, update,
   enable, disable, or uninstall a third-party Marketplace plugin. Marketplace
   deep links/UI are handoff surfaces only, not lifecycle control.

Official references:

- [Chat agent contribution](https://code.visualstudio.com/api/references/contribution-points#contributes.chatAgents)
- [VS Code chat API](https://code.visualstudio.com/api/references/vscode-api#chat)
- [Custom agent file reference](https://code.visualstudio.com/docs/agents/reference/custom-agent-file-reference)
- [Language Model API](https://code.visualstudio.com/api/references/vscode-api#lm)
- [AI tools contribution and invocation guide](https://code.visualstudio.com/docs/extension-guides/ai/tools)
- [Agent Host concepts](https://code.visualstudio.com/docs/agents/concepts/agent-host)
- [Manage Agent Sessions](https://code.visualstudio.com/docs/agents/run/sessions/manage-sessions)
- [Subagents](https://code.visualstudio.com/docs/agents/run/subagents)
- [Canvases](https://code.visualstudio.com/docs/agents/run/canvases)
- [Agent Plugin reference](https://code.visualstudio.com/docs/agents/reference/agent-plugin-reference)
- [Extension Marketplace](https://code.visualstudio.com/docs/configure/extensions/extension-marketplace)
- [Language model chat provider](https://code.visualstudio.com/api/extension-guides/ai/language-model-chat-provider)

These citations establish public capability boundaries. They do not make
external-project results, repository fixtures, or a clean-slate implementation
authoritative. P7 and all other external project records are ignored and are
not inherited by this standalone Aro Evolution design.

## Explicit next-step recommendations

1. Distinguish the source-backed Hub Send path from the broader production
   proposal; do not infer activation or runtime verification and do not modify
   source, manifest, or contracts during document review.
2. Review and approve a separate harness authority model; do not infer authority
   from this brainstorm.
3. Use the verified limitation matrix and runtime spikes to commission capability
   contracts; do not promote unknown APIs or UI behavior.
4. Commission the complete production MVP specification and acceptance suite;
   include real discovery, routing, approved execution, verification, snapshots,
   rollback, and all selected integrations.
5. Ignore P7 and other external project evidence as current architecture or
   acceptance gates; use only Aro Evolution repository facts and VS Code-runtime
   evidence.
6. Build the harness cleanly from the declared product objective, with no legacy
   implementation dependency.
7. Deliver the accepted release scope as one complete production release.
   Verify every included capability; exclude unsupported capabilities rather
   than shipping lite, inactive, presentation-only, or deferred features.
