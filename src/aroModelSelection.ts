import type * as vscode from "vscode";

export const ARO_MODEL_CONFIGURATION_SECTION = "aroEvolution";
export const ARO_MODEL_ID_CONFIGURATION_KEY = "modelId";
export const ARO_MODEL_SELECT_COMMAND = "aroEvolution.selectChatModel";
export const ARO_MODEL_VENDOR = "copilot";

export type AroSelectChatModels = (
  selector?: vscode.LanguageModelChatSelector,
) => Thenable<vscode.LanguageModelChat[]>;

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
  readonly selectChatModels?: AroSelectChatModels;
  readonly getConfiguredModelId: () => string;
  readonly saveModelId: (modelId: string) => Thenable<void>;
}

export interface SelectAroChatModelDependencies {
  readonly selectChatModels?: AroSelectChatModels;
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
    : typeof error === "string" && error
      ? error
      : "An unexpected error occurred.";
}

export async function listAroCopilotChatModels(
  selectChatModels: AroSelectChatModels,
  selector: vscode.LanguageModelChatSelector = { vendor: ARO_MODEL_VENDOR },
): Promise<vscode.LanguageModelChat[]> {
  const models = await selectChatModels(selector);
  return models.filter((model) => (
    model.vendor === ARO_MODEL_VENDOR
    && typeof model.id === "string"
    && model.id.length > 0
  ));
}

export async function getAroChatModelState(
  dependencies: AroChatModelHubDependencies,
): Promise<AroChatModelState> {
  let configuredModelId = "";
  try {
    configuredModelId = dependencies.getConfiguredModelId();
  } catch (error) {
    return {
      models: [],
      configuredModelId,
      error: `The workspace model setting could not be read. ${failureDetail(error)}`,
    };
  }

  if (typeof dependencies.selectChatModels !== "function") {
    return {
      models: [],
      configuredModelId,
      error: "The Copilot Chat model-selection API is unavailable in this VS Code session.",
    };
  }

  let available: vscode.LanguageModelChat[];
  try {
    available = await listAroCopilotChatModels(dependencies.selectChatModels);
  } catch (error) {
    return {
      models: [],
      configuredModelId,
      error: `Copilot Chat models could not be loaded. ${failureDetail(error)}`,
    };
  }

  const models = available.map(toAroChatModelMetadata);
  if (models.length === 0) {
    return {
      models,
      configuredModelId,
      error: "No Copilot Chat models are currently available. Sign in to Copilot, confirm a model is enabled, and refresh.",
    };
  }

  if (configuredModelId) {
    const matches = models.filter((model) => model.id === configuredModelId);
    if (matches.length === 0) {
      return {
        models,
        configuredModelId,
        error: `Configured Copilot model "${configuredModelId}" is no longer available. Select an available model in the Hub.`,
      };
    }
    if (matches.length !== 1) {
      return {
        models,
        configuredModelId,
        error: `Configured Copilot model "${configuredModelId}" did not match exactly one available model. Select a different model in the Hub.`,
      };
    }
  }

  return { models, configuredModelId };
}

export async function persistAroChatModelSelection(
  modelId: string,
  dependencies: AroChatModelHubDependencies,
): Promise<AroChatModelState> {
  const current = await getAroChatModelState(dependencies);
  const matches = current.models.filter((model) => model.id === modelId);
  if (!modelId || matches.length !== 1) {
    return {
      ...current,
      error: current.models.length === 0
        ? current.error ?? "No Copilot Chat models are currently available."
        : `Copilot model "${modelId || "(empty)"}" is not exactly available. Select an available model and try again.`,
    };
  }

  try {
    await dependencies.saveModelId(modelId);
    return {
      ...current,
      configuredModelId: modelId,
      error: undefined,
    };
  } catch (error) {
    return {
      ...current,
      error: `The model selection could not be saved for this workspace. ${failureDetail(error)}`,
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
    models = await listAroCopilotChatModels(dependencies.selectChatModels);
  } catch (error) {
    await dependencies.showErrorMessage(
      `Aro could not list Copilot Chat models. ${failureDetail(error)}`,
    );
    return undefined;
  }

  if (models.length === 0) {
    await dependencies.showErrorMessage(
      "No Copilot Chat models are currently available. Sign in to Copilot, confirm a model is enabled, and try again.",
    );
    return undefined;
  }

  let selected: AroModelQuickPickItem | undefined;
  try {
    selected = await dependencies.pickModel(
      models.map((model) => ({
        label: toAroChatModelMetadata(model).name,
        description: model.id,
        detail: [model.family, model.version].filter(Boolean).join(" · ") || undefined,
        modelId: model.id,
      })),
    );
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
    `Aro will use ${selected.label} (${selected.modelId}) in this workspace.`,
  );
  return selected.modelId;
}

function toAroChatModelMetadata(model: vscode.LanguageModelChat): AroChatModelMetadata {
  return {
    id: model.id,
    name: model.name || model.id,
    ...(model.family ? { family: model.family } : {}),
    ...(model.version ? { version: model.version } : {}),
  };
}
