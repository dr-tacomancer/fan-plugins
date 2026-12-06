/**
 * Public entry point of `research-core`, the host-neutral research model.
 *
 * @packageDocumentation
 * @remarks
 * Pure TypeScript with no host imports (ADR-0005); its one dependency is `fan-core`. `parseNote`
 * turns a note's properties into the typed model; `newFindingId`, `addFinding` and
 * `linkEvidence` make and record findings and evidence links; `ResearchIndex` links questions,
 * claims, evidence and arguments and derives evidence balances, research directions and
 * question summaries, and holds argument notes' FAN to build cross-note argument trees and check
 * them against the vault; `dashboardModel`, `trackerModel`, `matrixModel`, `argumentTreeModel`,
 * `reviewModel`, `findingsBuilderModel`, `cellDetailModel`, `timelineModel` and `basesMatrixModel` turn those into the rows and wording a host's views show;
 * `questionsForNote` picks the questions whose evidence matrix fits a note;
 * `exportArgument` joins a compound argument into one FAN document; the `…Draft` functions
 * describe new argument notes; `fillPlaceholders` fills note templates. A host supplies the
 * properties, FAN text, link resolution and change events. See `docs/implementation-plan.md` §4.5.
 */

export * from "./types";
export { parseNote, type ParseOptions, type ParsedNote } from "./parseNote";
export { citekeyProblem, newFindingId, type FindingIdOptions } from "./findingId";
export {
  addFinding,
  linkEvidence,
  removeEvidenceLink,
  updateEvidenceLink,
  type EvidenceLinkTarget,
  type NewEvidenceLink,
  type NewFinding,
  type SameClaim,
} from "./evidenceEdit";
export {
  ResearchIndex,
  type EvidenceEntry,
  type CitingArgument,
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
  sameText,
  type ArgumentLookup,
  type ArgumentTree,
  type DevelopFix,
  type Fix,
  type ResearchDiagnostic,
  type Scope,
} from "./arguments";
export {
  argumentTreeModel,
  findingsBuilderModel,
  reviewModel,
  type ArgumentTreeModel,
  type BuilderFinding,
  type FindingRef,
  type FindingsBuilderModel,
  type ReviewModel,
  type ReviewRow,
  type TreeArgument,
  type TreeDefeater,
  type TreePremise,
} from "./argumentViews";
export { exportArgument, type ExportResult } from "./exportArgument";
export {
  counterDefeaterDraft,
  developPremiseDraft,
  noteName,
  rootArgumentDraft,
  splitDraft,
  type ArgumentDraft,
  type LinkMaker,
} from "./drafts";
export {
  dashboardModel,
  trackerModel,
  type ActionButton,
  type EvidenceLinkRef,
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
  LOADING_MESSAGE,
} from "./views";
export {
  cellDetailModel,
  matrixModel,
  matrixNeighbour,
  NO_CLAIMS_MESSAGE,
  NO_EVIDENCE_MESSAGE,
  questionsForNote,
  type CellCitingArgument,
  type CellEvidenceLink,
  type CellDetailModel,
  type MatrixCell,
  type MatrixCellRef,
  type MatrixChip,
  type MatrixColumn,
  type MatrixDirection,
  type MatrixModel,
  type MatrixOptions,
  type MatrixRow,
} from "./matrix";
export {
  basesMatrixModel,
  type BasesGroup,
  type BasesMatrixInput,
  type BasesMatrixModel,
  type BasesMatrixSection,
} from "./basesMatrix";
export {
  timelineModel,
  type TimelineCaption,
  type TimelineDot,
  type TimelineModel,
  type TimelineOptions,
  type TimelineYear,
} from "./timeline";
