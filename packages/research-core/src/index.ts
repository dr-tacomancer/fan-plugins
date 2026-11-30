/**
 * Public entry point of `research-core`, the host-neutral research model.
 *
 * @packageDocumentation
 * @remarks
 * Pure TypeScript with no runtime dependencies and no host imports (ADR-0005). `parseNote`
 * turns a note's properties into the typed model; `newFindingId`, `addFinding` and
 * `linkEvidence` make and record findings and evidence links; `ResearchIndex` links questions,
 * claims, evidence and arguments; `fillPlaceholders` fills note templates. A host supplies the
 * properties, link resolution and change events. See `docs/implementation-plan.md` §4.5.
 */

export * from "./types";
export { parseNote, type ParseOptions, type ParsedNote } from "./parseNote";
export { citekeyProblem, newFindingId, type FindingIdOptions } from "./findingId";
export {
  addFinding,
  linkEvidence,
  type NewEvidenceLink,
  type NewFinding,
  type SameClaim,
} from "./evidenceEdit";
export {
  ResearchIndex,
  type EvidenceEntry,
  type FindingEntry,
  type NoteInput,
  type ResearchIndexEvent,
  type ResearchIndexOptions,
  type Timer,
} from "./ResearchIndex";
export { fillPlaceholders, isoDate } from "./templates";
