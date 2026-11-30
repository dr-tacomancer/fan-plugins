/**
 * Public entry point of `research-core`, the host-neutral research model.
 *
 * @packageDocumentation
 * @remarks
 * Pure TypeScript with no runtime dependencies and no host imports (ADR-0005). `parseNote`
 * turns a note's properties into the typed model; `newFindingId`, `addFinding` and
 * `linkEvidence` make and record findings and evidence links; `ResearchIndex` links questions,
 * claims, evidence and arguments and derives evidence balances, research directions and
 * question summaries; `dashboardModel` and `trackerModel` turn those into the rows and wording a
 * host's views show; `fillPlaceholders` fills note templates. A host supplies the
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
  type QuestionSummary,
  type RecentLink,
  type ResearchIndexEvent,
  type ResearchIndexOptions,
  type Timer,
} from "./ResearchIndex";
export {
  DEFAULT_RECENCY_YEARS,
  DEFAULT_THIN_BELOW,
  type Balance,
  type Direction,
  type DirectionOptions,
} from "./analysis";
export { fillPlaceholders, isoDate } from "./templates";
export {
  dashboardModel,
  trackerModel,
  type ActionButton,
  type ArgumentRow,
  type ClaimRow,
  type DashboardModel,
  type DirectionRow,
  type QuestionRow,
  type RecentRow,
  type SummaryCard,
  type TrackerModel,
  type TrackerOptions,
  type ViewAction,
} from "./views";
