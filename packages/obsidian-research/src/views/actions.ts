/**
 * Carries out the actions the dashboard and the tracker offer (`research-core`'s `ViewAction`):
 * opening a note, promoting a claim to a question, opening a question's dashboard.
 */
import { MarkdownView, type App } from "obsidian";
import type { NoteId, ViewAction } from "research-core";
import { promoteToQuestion, type ResearchContext } from "../commands";

/** What the research views need from the plugin. */
export interface ResearchHost extends ResearchContext {
  /** Open (or reveal) the research dashboard of a question. */
  openDashboard(questionId: NoteId): Promise<void>;
}

/**
 * Carry out a view action.
 *
 * @param host - The plugin.
 * @param action - The action.
 */
export function runAction(host: ResearchHost, action: ViewAction): void {
  if (action.kind === "open-note") void openNote(host.app, action.note);
  else promoteToQuestion(host, action.claim);
}

/**
 * Open a note in the most recent Markdown tab, or in a new tab when the most recent tab holds
 * something else (such as the dashboard the user clicked in).
 *
 * @param app - The Obsidian app.
 * @param path - The note's vault path.
 * @returns A promise that resolves once the note is open; does nothing for a missing file.
 */
export async function openNote(app: App, path: string): Promise<void> {
  const file = app.vault.getFileByPath(path);
  if (!file) return;
  const recent = app.workspace.getMostRecentLeaf(app.workspace.rootSplit);
  const leaf = recent?.view instanceof MarkdownView ? recent : app.workspace.getLeaf("tab");
  await leaf.openFile(file);
}
