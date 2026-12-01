/**
 * The evidence matrix's link actions: add a link from an empty cell's source to its claim, edit an
 * evidence link's stance, weight and note in the Link-evidence modal, or remove one link after
 * confirming. All write the source's frontmatter
 * through `processFrontMatter`; the research index then re-renders the views.
 */
import { Notice } from "obsidian";
import {
  removeEvidenceLink,
  type EvidenceEntry,
  type EvidenceLinkRef,
  type NoteId,
  type ResearchIndex,
} from "research-core";
import type { ResearchContext } from "./commands";
import { claimName } from "./modals/ClaimSuggest";
import { ConfirmModal } from "./modals/ConfirmModal";
import { LinkEvidenceModal } from "./modals/LinkEvidenceModal";
import { linksToClaim } from "./model/metadataSource";

/**
 * Open the Link-evidence modal to add a link from a source, with the claim already chosen.
 *
 * @remarks Shows a notice instead when the source note or the claim is gone. Cancelling writes
 *   nothing.
 *
 * @param host - App, index and settings.
 * @param sourceId - The source note to write the link to.
 * @param claimId - The claim to choose in the modal.
 */
export function linkEvidenceToClaim(
  host: ResearchContext,
  sourceId: NoteId,
  claimId: NoteId,
): void {
  const file = host.app.vault.getFileByPath(sourceId);
  const claim = host.index.note(claimId);
  if (!file || claim?.kind !== "claim") {
    new Notice("This source or claim no longer exists.");
    return;
  }
  new LinkEvidenceModal(
    host.app,
    { index: host.index, weights: host.settings.weights },
    file,
    "",
    claim,
  ).open();
}

/**
 * Open the Link-evidence modal on an existing link, with a "Remove link" button that closes it
 * and hands off to {@link confirmRemoveEvidenceLink}.
 *
 * @remarks Shows a notice instead when the index no longer has the link or its notes.
 *
 * @param host - App, index and settings.
 * @param ref - The link.
 */
export function editEvidenceLink(host: ResearchContext, ref: EvidenceLinkRef): void {
  const entry = findEntry(host.index, ref);
  const claim = host.index.note(ref.claim);
  const file = host.app.vault.getFileByPath(ref.source);
  if (!entry || claim?.kind !== "claim" || !file) {
    new Notice("This evidence link no longer exists.");
    return;
  }
  const { link, finding } = entry;
  new LinkEvidenceModal(host.app, { index: host.index, weights: host.settings.weights }, file, {
    finding,
    claim,
    stance: link.stance,
    weight: link.weight,
    ...(link.note !== undefined ? { note: link.note } : {}),
    onRemove: () => confirmRemoveEvidenceLink(host, ref),
  }).open();
}

/**
 * Ask for confirmation, then remove one evidence link. Its finding stays in the source
 * (ADR-0002).
 *
 * @remarks Shows a notice when the source note is gone, the link is no longer there, or the
 *   write fails.
 *
 * @param host - App and index.
 * @param ref - The link.
 */
export function confirmRemoveEvidenceLink(host: ResearchContext, ref: EvidenceLinkRef): void {
  const { app } = host;
  const file = app.vault.getFileByPath(ref.source);
  if (!file) {
    new Notice("This evidence link no longer exists.");
    return;
  }
  const claim = host.index.note(ref.claim);
  const claimTitle = claim?.kind === "claim" ? claimName(claim) : ref.claim;
  new ConfirmModal(app, {
    title: "Remove evidence link",
    message: `Remove the link from ${file.basename} to ${claimTitle}? The finding stays in the source.`,
    confirmText: "Remove",
    onConfirm: () => {
      void (async () => {
        // Assigned inside the callback, which control-flow narrowing does not see.
        let removed = false as boolean;
        try {
          await app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
            removed = removeEvidenceLink(
              fm,
              { finding: ref.finding, claim: ref.claim },
              linksToClaim(app, file.path, ref.claim),
            );
          });
        } catch (e) {
          new Notice(e instanceof Error ? e.message : String(e));
          return;
        }
        new Notice(
          removed
            ? `Removed the evidence link to ${claimTitle}.`
            : "This evidence link no longer exists.",
        );
      })();
    },
  }).open();
}

/**
 * The index's entry for a link: the first of the source's links from that finding to that claim,
 * matching what the evidence edits change.
 *
 * @param index - The research index.
 * @param ref - The link.
 * @returns The entry, or undefined when the index doesn't have it.
 */
function findEntry(index: ResearchIndex, ref: EvidenceLinkRef): EvidenceEntry | undefined {
  return index
    .evidenceFor(ref.claim)
    .find((e) => e.source.id === ref.source && e.link.finding === ref.finding);
}
