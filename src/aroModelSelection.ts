import type * as vscode from "vscode";

export const ARO_MODEL_CONFIGURATION_SECTION = "aroEvolution";
export const ARO_MODEL_ID_CONFIGURATION_KEY = "modelId";
export const ARO_MODEL_SELECT_COMMAND = "aroEvolution.selectChatModel";
export const ARO_MODEL_VENDOR = "copilot";

export interface AroModelQuickPickItem {
  readonly label: string;
  readonly description?: string;
  readonly detail?: string;
  readonly modelId: string;
}

export interface AroChatModelMetadata {
  readonly id: string;
  readonly name: string;
  readonly family?: string;
  readonly version?: string;
}

export interface AroChatModelState {
  readonly models: readonly AroChatModelMetadata[];
  readonly configuredModelId: string;
  readonly error?: string;
}

export interface AroChatModelHubDependencies {
  readonly selectChatModels?: (
    selector?: vscode.LanguageModelChatSelector,
  ) => Thenable<vscode.LanguageModelChat[]>;
  readonly getConfiguredModelId: () => string;
  readonly saveModelId: (modelId: string) => Thenable<void>;
}

export interface SelectAroChatModelDependencies {
  readonly selectChatModels?: (
    selector?: vscode.LanguageModelChatSelector,
  ) => Thenable<vscode.LanguageModelChat[]>;
  readonly pickModel: (
    items: readonly AroModelQuickPickItem[],
  ) => PromiseLike<AroModelQuickPickItem | undefined>;
  readonly saveModelId: (modelId: string) => Thenable<void>;
  readonly showErrorMessage: (message: string) => unknown;
  readonly showInformationMessage: (message: string) => unknown;
}

function failureDetail(error: unknown): string {
  return error instanceof Error && error.message
    ? error.message
    : "An unexpected error occurred.";
}

export async function getAroChatModelState(
  dependencies: AroChatModelHubDependencies,
): Promise<AroChatModelState> {
  const configuredModelId = dependencies.getConfiguredModelId();
  if (typeof dependencies.selectChatModels !== "function") {
    return {
      models: [],
      configuredModelId,
      error: "The Copilot Chat model-selection API is unavailable in this VS Code session.",
    };
  }

  try {
    const models = await dependencies.selectChatModels({ vendor: ARO_MODEL_VENDOR });
    return {
      models: models
        .filter((model) => (
          model.vendor === ARO_MODEL_VENDOR
          && typeof model.id === "string"
          && model.id.length > 0
        ))
        .map((model) => ({
          id: model.id,
          name: model.name || model.id,
          ...(model.family ? { family: model.family } : {}),
          ...(model.version ? { version: model.version } : {}),
        })),
      configuredModelId,
    };
  } catch {
    return {
      models: [],
      configuredModelId,
      error: "Copilot Chat models could not be loaded. Check Copilot Chat sign-in and try again.",
    };
  }
}

export async function persistAroChatModelSelection(
  modelId: string,
  dependencies: AroChatModelHubDependencies,
): Promise<AroChatModelState> {
  const current = await getAroChatModelState(dependencies);
  if (
    current.error
    || (modelId !== "" && !current.models.some((model) => model.id === modelId))
  ) {
    return {
      ...current,
      error: modelId === ""
        ? current.error ?? "The Chat-selected model could not be restored."
        : `Copilot model "${modelId}" is not currently available. Choose an available model and try again.`,
    };
  }

  try {
    await dependencies.saveModelId(modelId);
    return {
      ...current,
      configuredModelId: modelId,
      error: undefined,
    };
  } catch {
    return {
      ...current,
      error: "The model selection could not be saved for this workspace. Check workspace configuration and try again.",
    };
  }
}

export async function selectAroChatModel(
  dependencies: SelectAroChatModelDependencies,
): Promise<string | undefined> {
  if (typeof dependencies.selectChatModels !== "function") {
    await dependencies.showErrorMessage(
      "Aro cannot list Copilot Chat models because the model-selection API is unavailable in this VS Code session.",
    );
    return undefined;
  }

  let models: vscode.LanguageModelChat[];
  try {
    models = await dependencies.selectChatModels({ vendor: ARO_MODEL_VENDOR });
  } catch (error) {
    await dependencies.showErrorMessage(
      `Aro could not list Copilot Chat models. ${failureDetail(error)}`,
    );
    return undefined;
  }

  const available = models.filter((model) => (
    model.vendor === ARO_MODEL_VENDOR
    && typeof model.id === "string"
    && model.id.length > 0
  ));
  if (available.length === 0) {
    await dependencies.showErrorMessage(
      "No Copilot Chat models are currently available. Sign in to Copilot, confirm a model is enabled, and try again.",
    );
    return undefined;
  }

  let selected: AroModelQuickPickItem | undefined;
  try {
    selected = await dependencies.pickModel([
      {
        label: "Use Chat-selected model",
        description: "Default",
        detail: "Do not override the model selected in Copilot Chat.",
        modelId: "",
      },
      ...available.map((model) => ({
        label: model.name || model.id,
        description: model.id,
        detail: [model.family, model.version].filter(Boolean).join(" · ") || undefined,
        modelId: model.id,
      })),
    ]);
  } catch (error) {
    await dependencies.showErrorMessage(
      `Aro could not open the model picker. ${failureDetail(error)}`,
    );
    return undefined;
  }
  if (!selected) return undefined;

  try {
    await dependencies.saveModelId(selected.modelId);
  } catch (error) {
    await dependencies.showErrorMessage(
      `Aro could not save the model selection for this workspace. ${failureDetail(error)}`,
    );
    return undefined;
  }

  await dependencies.showInformationMessage(
    selected.modelId
      ? `Aro will use ${selected.label} (${selected.modelId}) in this workspace.`
      : "Aro will use the model selected in Copilot Chat.",
  );
  return selected.modelId;
}
