/**
 * Plugin settings: folders for new notes, template files, the weight scale and where `.base`
 * files go (`docs/implementation-plan.md` §4.1, §5).
 */
import { PluginSettingTab, Setting, type App, type Plugin } from "obsidian";
import { DEFAULT_WEIGHTS, type NoteKind } from "research-core";

/** Note types the plugin creates with its "New …" commands. */
export type CreatableKind = Exclude<NoteKind, "argument">;

/** The saved settings. */
export interface ResearchSettings {
  /** Folder pattern for each creatable note type; may contain `{{topic}}`. */
  folders: Record<CreatableKind, string>;
  /** Vault path of a template file for each note type; empty means the built-in template. */
  templates: Record<NoteKind, string>;
  /** The weight scale, weakest first. A weight counts as its 1-based position. */
  weights: string[];
  /** Folder the "Create Bases files" command writes into; empty is the vault root. */
  basesFolder: string;
}

/** Settings for a new install. */
export const DEFAULT_SETTINGS: ResearchSettings = {
  folders: {
    "research-question": "Research Questions/{{topic}}/",
    claim: "{{topic}}/Claims/",
    source: "Literature Notes/",
  },
  templates: { "research-question": "", claim: "", source: "", argument: "" },
  weights: [...DEFAULT_WEIGHTS],
  basesFolder: "Research",
};

/**
 * Merge saved data over the defaults, keeping defaults for anything missing.
 *
 * @param saved - What `loadData` returned (any shape, possibly null).
 * @returns Complete settings.
 */
export function withDefaults(saved: unknown): ResearchSettings {
  const s = (typeof saved === "object" && saved !== null ? saved : {}) as Partial<ResearchSettings>;
  const weights = Array.isArray(s.weights)
    ? s.weights.filter((w): w is string => typeof w === "string" && w.trim() !== "")
    : [];
  return {
    folders: { ...DEFAULT_SETTINGS.folders, ...s.folders },
    templates: { ...DEFAULT_SETTINGS.templates, ...s.templates },
    weights: weights.length > 0 ? weights : [...DEFAULT_SETTINGS.weights],
    basesFolder: typeof s.basesFolder === "string" ? s.basesFolder : DEFAULT_SETTINGS.basesFolder,
  };
}

/** What the settings tab needs from the plugin. */
export interface SettingsHost extends Plugin {
  /** The live settings; the tab edits them in place. */
  settings: ResearchSettings;
  /** Save the settings and apply them (the index re-reads notes when the scale changes). */
  saveSettings(): Promise<void>;
}

/** Labels for note types in the settings tab. */
const KIND_LABELS: Record<NoteKind, string> = {
  "research-question": "Research questions",
  claim: "Claims",
  source: "Sources",
  argument: "Arguments",
};

/**
 * The settings tab.
 *
 * @remarks
 * Drawn with `display()` rather than `getSettingDefinitions()`: the declarative API needs
 * Obsidian 1.13 and the manifest supports 1.9.
 */
export class ResearchSettingTab extends PluginSettingTab {
  /**
   * Create the tab.
   *
   * @param app - The Obsidian app.
   * @param plugin - The plugin whose settings it edits.
   */
  constructor(
    app: App,
    private readonly plugin: SettingsHost,
  ) {
    super(app, plugin);
  }

  /** Draw the settings. */
  override display(): void {
    const { containerEl } = this;
    const settings = this.plugin.settings;
    const save = (): void => void this.plugin.saveSettings();
    containerEl.empty();

    new Setting(containerEl)
      .setName("Folders for new notes")
      .setDesc("Use {{topic}} for the research topic. Without a topic, that part is left out.")
      .setHeading();
    for (const kind of Object.keys(settings.folders) as CreatableKind[]) {
      new Setting(containerEl).setName(KIND_LABELS[kind]).addText((text) =>
        text.setValue(settings.folders[kind]).onChange((value) => {
          settings.folders[kind] = value;
          save();
        }),
      );
    }

    new Setting(containerEl)
      .setName("Templates")
      .setDesc(
        "A note in the vault to use instead of the built-in template. Placeholders: {{title}}, {{date}}, {{claim}}.",
      )
      .setHeading();
    for (const kind of Object.keys(settings.templates) as NoteKind[]) {
      new Setting(containerEl).setName(KIND_LABELS[kind]).addText((text) =>
        text
          .setPlaceholder("Built-in")
          .setValue(settings.templates[kind])
          .onChange((value) => {
            settings.templates[kind] = value.trim();
            save();
          }),
      );
    }

    new Setting(containerEl).setName("Evidence links").setHeading();
    new Setting(containerEl)
      .setName("Weight scale")
      .setDesc(
        "Weights from weakest to strongest, separated by commas. Evidence links with a weight not on the scale are skipped.",
      )
      .addText((text) =>
        text.setValue(settings.weights.join(", ")).onChange((value) => {
          const weights = value
            .split(",")
            .map((w) => w.trim())
            .filter((w) => w !== "");
          if (weights.length === 0) return;
          settings.weights = weights;
          save();
        }),
      );
    new Setting(containerEl)
      .setName("Bases folder")
      .setDesc('Where "Create Bases files" puts the question, claim and source bases.')
      .addText((text) =>
        text.setValue(settings.basesFolder).onChange((value) => {
          settings.basesFolder = value.trim();
          save();
        }),
      );
  }
}
