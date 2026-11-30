/**
 * The argument builder in Obsidian (`docs/implementation-plan.md` §4.2, §5.3, §5.5): commands
 * that create root and child argument notes, insert premises and defeaters, split an extra
 * argument into a child note, open the argument tree, and export a compound argument.
 *
 * @remarks
 * What a new note holds (name, properties, FAN) comes from `research-core`'s drafts; this module
 * only writes notes and edits the editor. The builder never words a counter-argument's
 * conclusion and never changes an argument's reasoning on its own.
 */
import {
  MarkdownView,
  normalizePath,
  Notice,
  type Editor,
  type Plugin,
  type TFile,
} from "obsidian";
import { applyEdit, parse, splitArgument } from "fan-core";
import {
  counterDefeaterDraft,
  developPremiseDraft,
  exportArgument,
  rootArgumentDraft,
  splitDraft,
  type ArgumentDraft,
  type LinkMaker,
  type NoteId,
} from "research-core";
import type { ResearchContext } from "./commands";
import { findFanFences } from "./fan/fences";
import { isArgumentNoteFile } from "./fan/noteType";
import { NamePromptModal } from "./modals/NamePromptModal";
import { PickModal } from "./modals/PickModal";
import { noteInsertEdit, withFanBody } from "./model/argumentNote";
import { resolveFolder, topicFromPath, vaultPath } from "./model/folders";
import { wikilinkTo } from "./model/metadataSource";
import { fileNameProblem } from "./model/text";
import { createNote } from "./model/writeNote";

/** What the argument commands need from the plugin. */
export interface ArgumentHost extends ResearchContext {
  /** Open (or reveal) the argument tree of a compound argument. */
  openArgumentTree(rootId: NoteId): Promise<void>;
}

/**
 * Register the argument commands.
 *
 * @param plugin - The plugin that owns the commands.
 * @param host - Settings, index and the tree view opener.
 */
export function registerArgumentCommands(plugin: Plugin, host: ArgumentHost): void {
  const { app, index } = host;
  /** The active note when the index knows it as an argument note with a parsed argument. */
  const activeArgument = (): NoteId | undefined => {
    const file = app.workspace.getActiveFile();
    return file && index.fanOf(file.path)?.arguments[0] ? file.path : undefined;
  };

  plugin.addCommand({
    id: "new-argument-from-claim",
    name: "New argument from claim…",
    callback: () => newArgumentFromClaim(host),
  });
  plugin.addCommand({
    id: "develop-premise",
    name: "Develop premise…",
    checkCallback: (checking) => {
      const id = activeArgument();
      if (!id) return false;
      if (!checking) pickLabel(host, id, "premise", (label) => developPremise(host, id, label));
      return true;
    },
  });
  plugin.addCommand({
    id: "counter-defeater",
    name: "Counter defeater…",
    checkCallback: (checking) => {
      const id = activeArgument();
      if (!id) return false;
      if (!checking) pickLabel(host, id, "defeater", (label) => counterDefeater(host, id, label));
      return true;
    },
  });
  for (const kind of ["premise", "defeater"] as const) {
    plugin.addCommand({
      id: `insert-${kind}`,
      name: `FAN: insert ${kind}`,
      // Any note with a `fan` block, not only argument notes: the chunk goes into the first
      // block's argument, so the result is valid FAN wherever the block lives.
      editorCheckCallback: (checking, editor) => {
        if (findFanFences(editor.getValue()).length === 0) return false;
        if (!checking) promptInsert(host, editor, kind);
        return true;
      },
    });
  }
  plugin.addCommand({
    id: "split-argument",
    name: "FAN: split extra argument into child note",
    editorCheckCallback: (checking, editor, view) => {
      if (!(view instanceof MarkdownView) || !isArgumentNoteFile(app, view.file)) return false;
      const fence = findFanFences(editor.getValue())[0];
      if (!fence || parse(fence.text).arguments.length < 2) return false;
      if (!checking) splitIntoChild(host, view);
      return true;
    },
  });
  plugin.addCommand({
    id: "open-argument-tree",
    name: "Open argument tree",
    checkCallback: (checking) => {
      const id = activeArgument();
      if (!id) return false;
      if (!checking) void host.openArgumentTree(index.rootOf(id) ?? id);
      return true;
    },
  });
  plugin.addCommand({
    id: "export-argument",
    name: "FAN: export argument as plain text",
    checkCallback: (checking) => {
      const id = activeArgument();
      if (!id) return false;
      if (!checking) void exportToClipboard(host, index.rootOf(id) ?? id);
      return true;
    },
  });
  // The spec's views table (§5.2) opens the tree from the argument note itself, not only from
  // the command palette.
  plugin.registerEvent(
    app.workspace.on("file-menu", (menu, file) => {
      if (!index.fanOf(file.path)?.arguments[0]) return;
      menu.addItem((item) =>
        item
          .setTitle("Open argument tree")
          .setIcon("git-fork")
          .onClick(() => void host.openArgumentTree(index.rootOf(file.path) ?? file.path)),
      );
    }),
  );
}

/**
 * Create a root argument for the active claim, or for a claim the user picks.
 *
 * @param ctx - The plugin's settings and index.
 */
export function newArgumentFromClaim(ctx: ResearchContext): void {
  const active = ctx.app.workspace.getActiveFile();
  if (active && ctx.index.note(active.path)?.kind === "claim") {
    newRootArgument(ctx, active.path);
    return;
  }
  const choices = ctx.index
    .claims()
    .map((c) => ({ text: ctx.index.title(c.id) ?? c.id, value: c.id }));
  if (choices.length === 0) {
    new Notice("There are no claims yet. Create one with “New claim”.");
    return;
  }
  new PickModal(ctx.app, choices, "Claim to argue…", (id) => newRootArgument(ctx, id)).open();
}

/**
 * Create a root argument for a claim, in the argument folder of the claim's topic.
 *
 * @param ctx - The plugin's settings and index.
 * @param claim - The claim's path.
 */
export function newRootArgument(ctx: ResearchContext, claim: NoteId): void {
  const topic = topicFromPath(ctx.settings.folders.claim, claim);
  const folder = resolveFolder(ctx.settings.folders.argument, topic);
  promptArgument(ctx, "New argument", folder, (link) => rootArgumentDraft(ctx.index, claim, link));
}

/**
 * Create a child argument that develops a premise, next to its parent.
 *
 * @param ctx - The plugin's settings and index.
 * @param argument - The argument note holding the premise.
 * @param label - The premise's label.
 */
export function developPremise(ctx: ResearchContext, argument: NoteId, label: string): void {
  promptArgument(ctx, `Develop premise {${label}}`, folderOf(ctx, argument), (link) =>
    developPremiseDraft(ctx.index, argument, label, link),
  );
}

/**
 * Create a counter-argument that addresses a defeater, next to its parent.
 *
 * @param ctx - The plugin's settings and index.
 * @param argument - The argument note holding the defeater.
 * @param label - The defeater's label.
 */
export function counterDefeater(ctx: ResearchContext, argument: NoteId, label: string): void {
  promptArgument(ctx, `Counter defeater {${label}}`, folderOf(ctx, argument), (link) =>
    counterDefeaterDraft(ctx.index, argument, label, link),
  );
}

/**
 * Add a finding to an argument note as a defeater labelled with the finding's id, then open the
 * note. Only ever runs on the user's click ("Add as defeater").
 *
 * @param ctx - The plugin's settings and index.
 * @param argument - The argument note.
 * @param findingId - The finding.
 * @returns A promise that resolves once the note is edited and open.
 */
export async function addDefeater(
  ctx: ResearchContext,
  argument: NoteId,
  findingId: string,
): Promise<void> {
  const file = ctx.app.vault.getFileByPath(argument);
  const entry = ctx.index.finding(findingId);
  if (!file || !entry) return;
  let added = false;
  await ctx.app.vault.process(file, (md) => {
    const edit = noteInsertEdit(md, "defeater", entry.finding.text, entry.finding.id);
    added = edit !== undefined;
    return edit ? applyEdit(md, edit) : md;
  });
  if (!added) new Notice(`${file.basename} has no FAN argument to add the defeater to.`);
  await ctx.app.workspace.getLeaf(false).openFile(file);
}

/**
 * Insert a premise or defeater into the editor's argument, labelled with a finding's id when one
 * is given.
 *
 * @param editor - The editor holding a note with a `fan` block.
 * @param kind - Premise or defeater.
 * @param text - The chunk's text.
 * @param label - The label; defaults to the next free `P<n>` or `D<n>`.
 * @returns True when the chunk was inserted.
 */
export function insertIntoEditor(
  editor: Editor,
  kind: "premise" | "defeater",
  text: string,
  label?: string,
): boolean {
  const edit = noteInsertEdit(editor.getValue(), kind, text, label);
  if (!edit) {
    new Notice(
      kind === "premise"
        ? "This note's argument has no premise block to add to."
        : "This note has no FAN argument to add to.",
    );
    return false;
  }
  editor.replaceRange(edit.insert, editor.offsetToPos(edit.from), editor.offsetToPos(edit.to));
  return true;
}

/**
 * Move the second argument of a note's first `fan` block into a new child note (the
 * `FAN-atomic` fix).
 *
 * @remarks
 * The child's name is checked before the argument is removed from the editor, so a refused name
 * leaves the note unchanged. The removal is an ordinary editor change and can be undone.
 *
 * @param ctx - The plugin's settings and index.
 * @param view - The Markdown view holding the argument note.
 */
export function splitIntoChild(ctx: ResearchContext, view: MarkdownView): void {
  const file = view.file;
  if (!file) return;
  const md = view.editor.getValue();
  const fence = findFanFences(md)[0];
  const doc = fence && parse(fence.text);
  const split = doc && splitArgument(doc, 1);
  if (!fence || !doc || !split) return;
  const folder = folderOf(ctx, file.path);
  const draftFor = (link: LinkMaker): ArgumentDraft => splitDraft(file.path, doc, split, link);
  new NamePromptModal(ctx.app, {
    title: "Split into child note",
    fields: [{ key: "name", name: "Name", value: draftFor((id) => id).name }],
    onSubmit: async ({ name = "" }) => {
      const path = checkNewPath(ctx, folder, name);
      if (!path) return false;
      const { editor } = view;
      editor.replaceRange(
        "",
        editor.offsetToPos(fence.from + split.edit.from),
        editor.offsetToPos(fence.from + split.edit.to),
      );
      return writeArgument(ctx, folder, name.trim(), draftFor(linkMaker(ctx, path)));
    },
  }).open();
}

/**
 * Copy a compound argument to the clipboard as one FAN document.
 *
 * @param ctx - The plugin's settings and index.
 * @param root - The note at the top.
 * @returns A promise that resolves once the text is copied (or the export failed).
 */
export async function exportToClipboard(ctx: ResearchContext, root: NoteId): Promise<void> {
  const result = exportArgument(ctx.index, root);
  if (!result.ok) {
    new Notice(`Export stopped: ${result.error}`);
    return;
  }
  await navigator.clipboard.writeText(result.text);
  const warnings = result.warnings.length ? `\n${result.warnings.join("\n")}` : "";
  new Notice(`Copied “${ctx.index.title(root) ?? root}” as FAN.${warnings}`);
}

/**
 * Ask which premise or defeater of an argument to act on.
 *
 * @param ctx - The plugin's settings and index.
 * @param id - The argument note.
 * @param kind - Premises or defeaters.
 * @param onChoose - Called with the chosen label.
 */
function pickLabel(
  ctx: ResearchContext,
  id: NoteId,
  kind: "premise" | "defeater",
  onChoose: (label: string) => void,
): void {
  const argument = ctx.index.fanOf(id)?.arguments[0];
  const chunks = (kind === "premise" ? argument?.premises : argument?.defeaters) ?? [];
  const choices = chunks.flatMap((c) =>
    c.label === undefined ? [] : [{ text: `{${c.label}} ${c.text}`, value: c.label }],
  );
  if (choices.length === 0) {
    new Notice(`This argument has no labelled ${kind}s.`);
    return;
  }
  new PickModal(
    ctx.app,
    choices,
    `${kind === "premise" ? "Premise" : "Defeater"}…`,
    onChoose,
  ).open();
}

/**
 * Ask for a premise's or defeater's text and insert it into the editor.
 *
 * @param ctx - The plugin's settings and index.
 * @param editor - The editor holding a note with a `fan` block.
 * @param kind - Premise or defeater.
 */
function promptInsert(ctx: ResearchContext, editor: Editor, kind: "premise" | "defeater"): void {
  new NamePromptModal(ctx.app, {
    title: kind === "premise" ? "Insert premise" : "Insert defeater",
    fields: [
      {
        key: "text",
        name: kind === "premise" ? "Premise" : "Defeater",
        desc: "A sentence that can be true or false. It gets the next free label.",
      },
    ],
    onSubmit: async ({ text = "" }) => {
      if (!text.trim()) return false;
      return insertIntoEditor(editor, kind, text.trim());
    },
  }).open();
}

/**
 * Ask for a new argument note's name, then write it from its draft.
 *
 * @param ctx - The plugin's settings and index.
 * @param title - The prompt's title.
 * @param folder - The folder to create the note in.
 * @param draft - Makes the draft, given a link maker for the new note's path.
 */
function promptArgument(
  ctx: ResearchContext,
  title: string,
  folder: string,
  draft: (link: LinkMaker) => ArgumentDraft | undefined,
): void {
  const preview = draft((id) => id);
  if (!preview) {
    new Notice("That premise or defeater no longer exists in the note.");
    return;
  }
  new NamePromptModal(ctx.app, {
    title,
    fields: [{ key: "name", name: "Name", value: preview.name }],
    onSubmit: async ({ name = "" }) => {
      const path = checkNewPath(ctx, folder, name);
      const final = path ? draft(linkMaker(ctx, path)) : undefined;
      return final ? writeArgument(ctx, folder, name.trim(), final) : false;
    },
  }).open();
}

/**
 * Check a new note's name and that its path is free.
 *
 * @param ctx - The plugin's settings and index.
 * @param folder - The folder.
 * @param name - The name as typed.
 * @returns The new note's path, or undefined (after a notice) when the name can't be used.
 */
function checkNewPath(ctx: ResearchContext, folder: string, name: string): string | undefined {
  const problem = fileNameProblem(name);
  if (problem) {
    new Notice(problem);
    return undefined;
  }
  const path = normalizePath(vaultPath(folder, `${name.trim()}.md`));
  if (ctx.app.vault.getAbstractFileByPath(path)) {
    new Notice(`${path} already exists.`);
    return undefined;
  }
  return path;
}

/**
 * Write a new argument note from a draft: the argument template, the draft's properties, and its
 * FAN in place of the template's `fan` block. Opens the note.
 *
 * @param ctx - The plugin's settings and index.
 * @param folder - The folder.
 * @param name - The note's name.
 * @param draft - The draft.
 * @returns True once the note is written; false (after a notice) when it couldn't be.
 */
async function writeArgument(
  ctx: ResearchContext,
  folder: string,
  name: string,
  draft: ArgumentDraft,
): Promise<boolean> {
  try {
    const file: TFile = await createNote(ctx.app, ctx.settings, "argument", folder, name, {
      claim: "",
    });
    await ctx.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
      // The template may hold link properties of the other kind of argument (root or child).
      for (const key of ["claim", "parent", "supports", "addresses"]) delete fm[key];
      Object.assign(fm, draft.properties);
    });
    await ctx.app.vault.process(file, (md) => withFanBody(md, draft.fan));
    return true;
  } catch (e) {
    new Notice(e instanceof Error ? e.message : String(e));
    return false;
  }
}

/**
 * A link maker for properties written into the note at a path.
 *
 * @param ctx - The plugin's settings and index.
 * @param from - The path of the note the links are written in.
 * @returns Writes the shortest wikilink Obsidian allows from there.
 */
function linkMaker(ctx: ResearchContext, from: string): LinkMaker {
  return (id) => {
    const file = ctx.app.vault.getFileByPath(id);
    return file ? wikilinkTo(ctx.app, file, from) : `[[${id}]]`;
  };
}

/**
 * The folder a note is in, where its child arguments go.
 *
 * @param ctx - The plugin's settings and index.
 * @param id - The note's path.
 * @returns The folder path; empty for the vault root.
 */
function folderOf(ctx: ResearchContext, id: NoteId): string {
  const parent = ctx.app.vault.getFileByPath(id)?.parent?.path ?? "";
  return parent === "/" ? "" : parent;
}
