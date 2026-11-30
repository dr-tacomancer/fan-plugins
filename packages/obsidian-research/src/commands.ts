/**
 * The research commands of M3 (`docs/implementation-plan.md` §5.5): new question, claim and
 * source notes, Link evidence, and Create Bases files.
 */
import { normalizePath, Notice, type App, type Plugin, type TFile } from "obsidian";
import { citekeyProblem, type NoteId, type ResearchIndex } from "research-core";
import { BASE_FILES } from "./bases";
import { resolveFolder, topicFromPath, vaultPath } from "./model/folders";
import { wikilinkTo } from "./model/metadataSource";
import { fileNameProblem, findingTextFromLine } from "./model/text";
import { createNote, ensureFolder } from "./model/writeNote";
import { LinkEvidenceModal } from "./modals/LinkEvidenceModal";
import { NamePromptModal } from "./modals/NamePromptModal";
import type { ResearchSettings } from "./settings";

/** What the commands need from the plugin. */
export interface ResearchContext {
  /** The Obsidian app. */
  app: App;
  /** The live settings. */
  settings: ResearchSettings;
  /** The research index. */
  index: ResearchIndex;
}

/**
 * Register the research commands.
 *
 * @param plugin - The plugin, which owns the commands.
 * @param ctx - App, settings and index.
 */
export function registerResearchCommands(plugin: Plugin, ctx: ResearchContext): void {
  plugin.addCommand({
    id: "new-research-question",
    name: "New research question",
    callback: () => newQuestion(ctx),
  });
  plugin.addCommand({ id: "new-claim", name: "New claim", callback: () => newClaim(ctx) });
  plugin.addCommand({ id: "new-source", name: "New source", callback: () => newSource(ctx) });
  plugin.addCommand({
    id: "link-evidence",
    name: "Link evidence…",
    editorCheckCallback: (checking, editor, view) => {
      const file = view.file;
      const type: unknown = file
        ? ctx.app.metadataCache.getFileCache(file)?.frontmatter?.["type"]
        : null;
      if (!file || type !== "source") return false;
      if (!checking) {
        const text = editor.getSelection().trim() || editor.getLine(editor.getCursor().line);
        new LinkEvidenceModal(
          ctx.app,
          { index: ctx.index, weights: ctx.settings.weights },
          file,
          findingTextFromLine(text),
        ).open();
      }
      return true;
    },
  });
  plugin.addCommand({
    id: "create-bases-files",
    name: "Create Bases files for questions, claims and sources",
    callback: () => void createBasesFiles(ctx),
  });
}

/** Starting text for the "New research question" prompt. */
interface QuestionDraft {
  /** The question's name; undefined for an empty field. */
  name?: string;
  /** Its topic; undefined for an empty field. */
  topic?: string;
}

/**
 * Ask for a research question's name and topic, starting from a claim's title and topic, then
 * create it (the "Promote to question" research direction).
 *
 * @remarks
 * The claim itself is left unchanged; the user decides whether it serves the new question.
 *
 * @param ctx - App, settings and index.
 * @param claimId - The claim's vault path.
 */
export function promoteToQuestion(ctx: ResearchContext, claimId: NoteId): void {
  const topic = topicFromPath(ctx.settings.folders.claim, claimId);
  const name = ctx.index.title(claimId);
  newQuestion(ctx, { ...(name ? { name } : {}), ...(topic ? { topic } : {}) });
}

/**
 * Ask for a question's name and topic, then create it.
 *
 * @param ctx - App, settings and index.
 * @param initial - Starting text for the name and topic fields.
 */
function newQuestion(ctx: ResearchContext, initial: QuestionDraft = {}): void {
  new NamePromptModal(ctx.app, {
    title: "New research question",
    fields: [
      { key: "name", name: "Question", ...(initial.name ? { value: initial.name } : {}) },
      {
        key: "topic",
        name: "Topic",
        desc: "The research topic it belongs to, used as its folder name. Optional.",
        ...(initial.topic ? { value: initial.topic } : {}),
      },
    ],
    onSubmit: async ({ name = "", topic }) => {
      const folder = resolveFolder(ctx.settings.folders["research-question"], topic);
      return create(ctx, "research-question", folder, name);
    },
  }).open();
}

/**
 * Ask for a claim's name, then create it. When run from a research question, the claim is
 * filed under that question's topic and lists the question.
 *
 * @param ctx - App, settings and index.
 */
function newClaim(ctx: ResearchContext): void {
  const active = ctx.app.workspace.getActiveFile();
  // Read the type from the metadata cache, not the index, so a question created a moment ago
  // (before the index's debounce has passed) still counts.
  const type: unknown = active
    ? ctx.app.metadataCache.getFileCache(active)?.frontmatter?.["type"]
    : undefined;
  const question = type === "research-question" ? active : null;
  const topic = question
    ? topicFromPath(ctx.settings.folders["research-question"], question.path)
    : undefined;
  promptClaim(ctx, { questions: question ? [question] : [], ...(topic ? { topic } : {}) });
}

/**
 * Ask for a claim's name, starting from a premise's or defeater's text, then create it under
 * the same topic and research questions as the claim its argument concludes (the "Promote to
 * claim" research direction).
 *
 * @remarks
 * The argument is left unchanged; the user decides whether to link the new claim to it.
 *
 * @param ctx - App, settings and index.
 * @param text - The premise's or defeater's text, without term marks.
 * @param fromClaim - The claim the argument concludes.
 */
export function promoteToClaim(ctx: ResearchContext, text: string, fromClaim: NoteId): void {
  const questions = ctx.index
    .questions()
    .filter((q) => ctx.index.claimsOf(q.id).some((c) => c.id === fromClaim))
    .flatMap((q) => {
      const file = ctx.app.vault.getFileByPath(q.id);
      return file ? [file] : [];
    });
  const topic = topicFromPath(ctx.settings.folders.claim, fromClaim);
  promptClaim(ctx, { name: text, questions, ...(topic ? { topic } : {}) });
}

/** Starting values for the "New claim" prompt. */
interface ClaimDraft {
  /** The claim's name; undefined for an empty field. */
  name?: string;
  /** The research questions it will serve. */
  questions: TFile[];
  /** The topic whose claim folder it goes in; undefined for none. */
  topic?: string;
}

/**
 * Ask for a claim's name, then create it in its topic's claim folder, listing its questions.
 *
 * @param ctx - App, settings and index.
 * @param draft - The starting name, the questions and the topic.
 */
function promptClaim(ctx: ResearchContext, draft: ClaimDraft): void {
  const { questions, topic } = draft;
  const serves = questions.map((q) => q.basename).join(", ");
  new NamePromptModal(ctx.app, {
    title: "New claim",
    fields: [
      {
        key: "name",
        name: "Claim",
        desc: serves
          ? `A sentence that can be true or false. It will serve ${serves}.`
          : "A sentence that can be true or false.",
        ...(draft.name ? { value: draft.name } : {}),
      },
    ],
    onSubmit: async ({ name = "" }) => {
      const folder = resolveFolder(ctx.settings.folders.claim, topic);
      return create(ctx, "claim", folder, name, (path) =>
        questions.length ? { questions: questions.map((q) => wikilinkTo(ctx.app, q, path)) } : {},
      );
    },
  }).open();
}

/**
 * Ask for a source's citekey, then create the source note named after it.
 *
 * @param ctx - App, settings and index.
 */
function newSource(ctx: ResearchContext): void {
  new NamePromptModal(ctx.app, {
    title: "New source",
    fields: [
      {
        key: "name",
        name: "Citekey",
        desc: "Names the note and its findings, such as lee2025SparseAttention.",
      },
    ],
    onSubmit: async ({ name = "" }) => {
      const citekey = name.trim();
      // Finding ids embed the citekey and are used as FAN labels, so no spaces or braces.
      const problem = citekeyProblem(citekey);
      if (problem) {
        new Notice(problem);
        return false;
      }
      return create(
        ctx,
        "source",
        resolveFolder(ctx.settings.folders.source, undefined),
        citekey,
        () => ({
          citekey,
        }),
      );
    },
  }).open();
}

/**
 * Create a note, then set properties that depend on where it ended up.
 *
 * @param ctx - App, settings and index.
 * @param kind - The note type.
 * @param folder - The folder.
 * @param name - The name the user typed.
 * @param properties - Properties to set after creation, given the new note's path; they are
 *   written through `processFrontMatter`, so values are always quoted correctly.
 * @returns True when the note was created (the prompt closes), false otherwise.
 */
async function create(
  ctx: ResearchContext,
  kind: "research-question" | "claim" | "source",
  folder: string,
  name: string,
  properties?: (path: string) => Record<string, unknown>,
): Promise<boolean> {
  const problem = fileNameProblem(name);
  if (problem) {
    new Notice(problem);
    return false;
  }
  try {
    const file = await createNote(ctx.app, ctx.settings, kind, folder, name.trim());
    const props = properties?.(file.path) ?? {};
    if (Object.keys(props).length > 0) {
      await ctx.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
        Object.assign(fm, props);
      });
    }
    return true;
  } catch (e) {
    new Notice(e instanceof Error ? e.message : String(e));
    return false;
  }
}

/**
 * Write the `.base` files into the configured folder, skipping any that already exist.
 *
 * @param ctx - App, settings and index.
 * @returns A promise that resolves once the files are written.
 */
async function createBasesFiles(ctx: ResearchContext): Promise<void> {
  const folder = resolveFolder(ctx.settings.basesFolder, undefined);
  await ensureFolder(ctx.app, folder);
  const created: string[] = [];
  const skipped: string[] = [];
  for (const [name, text] of Object.entries(BASE_FILES)) {
    const path = normalizePath(vaultPath(folder, name));
    if (ctx.app.vault.getAbstractFileByPath(path)) {
      skipped.push(name);
      continue;
    }
    await ctx.app.vault.create(path, text);
    created.push(name);
  }
  const parts = [
    created.length ? `Created ${created.join(", ")}` : "Created no files",
    skipped.length ? `kept existing ${skipped.join(", ")}` : "",
  ].filter(Boolean);
  new Notice(`${parts.join("; ")}.`);
}
