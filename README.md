# aro-evolution-for-copilot

## Debug configurations

- **Aro: Isolated Dev Host (No Third-Party Extensions)** uses dedicated
  workspace-local state and disables all installed extensions.
- **Aro: Copilot QA Dev Host** is the default F5 profile. It uses the canonical
  extension-host development path and the normal VS Code user and extension
  state, with launch tracing enabled for reliability diagnostics.
