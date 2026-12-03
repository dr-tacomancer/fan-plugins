/**
 * Carries out the actions the research views offer (`research-core`'s `ViewAction`): opening a
 * note, an evidence matrix or an argument tree, promoting a claim to a question or a premise or defeater to a claim,
 * and the argument builder's actions (develop a premise, counter a defeater, add a finding as a
 * defeater), and the evidence matrix's link actions (add, edit or remove an evidence link).
 */
import { MarkdownView, type App } from "obsidian";
import type { NoteId, ViewAction } from "research-core";
import {
  addDefeater,
  counterDefeater,
  developPremise,
  type ArgumentHost,
} from "../argumentCommands";
import { promoteToClaim, promoteToQuestion } from "../commands";
import {
  confirmRemoveEvidenceLink,
  editEvidenceLink,
  linkEvidenceToClaim,
} from "../evidenceLinkActions";
import type { MatrixFocus } from "./EvidenceMatrixView";

/** What the research views need from the plugin. */
export interface ResearchHost extends ArgumentHost {
  /** Open (or reveal) the research dashboard of a question. */
  openDashboard(questionId: NoteId): Promise<void>;
  /** Open (or reveal) the evidence matrix of a question, optionally at a cell or timeline. */
  openEvidenceMatrix(questionId: NoteId, focus?: MatrixFocus): Promise<void>;
}

/**
 * Carry out a view action.
 *
 * @param host - The plugin.
 * @param action - The action.
 */
export function runAction(host: ResearchHost, action: ViewAction): void {
  switch (action.kind) {
    case "open-note":
      void openNote(host.app, action.note);
      return;
    case "promote-to-question":
      promoteToQuestion(host, action.claim);
      return;
    case "promote-to-claim":
      promoteToClaim(host, action.text, action.claim);
      return;
    case "open-evidence-matrix":
      void host.openEvidenceMatrix(action.question);
      return;
    case "open-argument-tree":
      void host.openArgumentTree(host.index.rootOf(action.argument) ?? action.argument);
      return;
    case "develop-premise":
      developPremise(host, action.argument, action.label);
      return;
    case "counter-defeater":
      counterDefeater(host, action.argument, action.label);
      return;
    case "add-defeater":
      void addDefeater(host, action.argument, action.finding);
      return;
    case "edit-evidence-link":
      editEvidenceLink(host, action);
      return;
    case "remove-evidence-link":
      confirmRemoveEvidenceLink(host, action);
      return;
    case "link-evidence":
      linkEvidenceToClaim(host, action.source, action.claim);
      return;
  }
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
