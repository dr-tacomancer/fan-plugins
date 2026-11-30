/**
 * What the research index contributes to checking an argument note: the labels and bindings it
 * inherits, the index's own checks and its bare-premise hints (`docs/implementation-plan.md` §3.3,
 * §5.1, §5.3).
 */
import type { NoteId, ResearchIndex } from "research-core";
import type { NoteResearch } from "./noteDiagnostics";

/**
 * The research context for checking a note.
 *
 * @param index - The research index.
 * @param id - The note's path; undefined counts as no note.
 * @returns The context, whose check runs the index's checks and then its bare-premise hints, or
 *   undefined when the index doesn't know the note as an argument note.
 */
export function noteResearch(
  index: ResearchIndex,
  id: NoteId | undefined,
): NoteResearch | undefined {
  if (id === undefined || index.note(id)?.kind !== "argument") return undefined;
  return {
    scope: index.scopeOf(id),
    check: (doc) => [...index.checkArgument(id, doc), ...index.premiseHints(id, doc)],
  };
}
