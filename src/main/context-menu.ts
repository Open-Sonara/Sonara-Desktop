import type { ContextMenuParams, MenuItemConstructorOptions } from "electron";

/**
 * Electron shows no right-click menu of its own. This one appears wherever the Sonara web UI doesn't show its own
 * (pages that handle right-click, like track lists, keep theirs): text editing, links, spelling and navigation.
 */

export interface ContextMenuState {
  canGoBack: boolean;
  canGoForward: boolean;
  /** The window shows a sign-in page instead of the server. */
  offServer: boolean;
  /** The window shows the server picker. */
  onPicker: boolean;
}

export interface ContextMenuActions {
  replaceMisspelling(word: string): void;
  addToDictionary(word: string): void;
  openExternal(url: string): void;
  copyText(text: string): void;
  back(): void;
  forward(): void;
  reload(): void;
  backToServer(): void;
  changeServer(): void;
}

type Params = Pick<ContextMenuParams, "isEditable" | "selectionText" | "linkURL" | "misspelledWord" | "dictionarySuggestions" | "editFlags">;

function isWebLink(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

function section(...groups: MenuItemConstructorOptions[][]): MenuItemConstructorOptions[] {
  const out: MenuItemConstructorOptions[] = [];
  for (const group of groups) {
    if (group.length === 0) continue;
    if (out.length > 0) out.push({ type: "separator" });
    out.push(...group);
  }
  return out;
}

export function contextMenuTemplate(params: Params, state: ContextMenuState, actions: ContextMenuActions): MenuItemConstructorOptions[] {
  const spelling: MenuItemConstructorOptions[] = [];
  if (params.isEditable && params.misspelledWord) {
    for (const suggestion of params.dictionarySuggestions.slice(0, 5)) {
      spelling.push({ label: suggestion, click: () => actions.replaceMisspelling(suggestion) });
    }
    if (spelling.length === 0) spelling.push({ label: "No suggestions", enabled: false });
    const word = params.misspelledWord;
    spelling.push({ label: "Add to dictionary", click: () => actions.addToDictionary(word) });
  }

  const editing: MenuItemConstructorOptions[] = params.isEditable
    ? [
        { label: "Cut", role: "cut", enabled: params.editFlags.canCut },
        { label: "Copy", role: "copy", enabled: params.editFlags.canCopy },
        { label: "Paste", role: "paste", enabled: params.editFlags.canPaste },
        { label: "Select all", role: "selectAll", enabled: params.editFlags.canSelectAll },
      ]
    : params.selectionText.trim()
      ? [{ label: "Copy", role: "copy" }]
      : [];

  const link: MenuItemConstructorOptions[] = isWebLink(params.linkURL)
    ? [
        { label: "Open link in browser", click: () => actions.openExternal(params.linkURL) },
        { label: "Copy link address", click: () => actions.copyText(params.linkURL) },
      ]
    : [];

  const navigation: MenuItemConstructorOptions[] = state.onPicker
    ? []
    : [
        { label: "Back", enabled: state.canGoBack, click: () => actions.back() },
        { label: "Forward", enabled: state.canGoForward, click: () => actions.forward() },
        { label: "Reload", click: () => actions.reload() },
        ...(state.offServer ? [{ label: "Back to Sonara", click: () => actions.backToServer() }] : []),
      ];

  const app: MenuItemConstructorOptions[] = state.onPicker ? [] : [{ label: "Change server…", click: () => actions.changeServer() }];

  return section(spelling, editing, link, navigation, app);
}
