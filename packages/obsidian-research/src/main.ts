/**
 * Plugin entry point: Obsidian loads the default export of the bundled `main.js`.
 *
 * @remarks
 * Milestone M0 only proves the plugin loads. Later milestones register views, commands, the
 * `fan` code-block processor and the indexes here (`docs/implementation-plan.md` §5.1).
 */
import { Plugin } from "obsidian";

/** The research plugin. Owns everything it registers, so Obsidian unloads it all on disable. */
export default class ResearchPlugin extends Plugin {
  /**
   * Called by Obsidian when the plugin is enabled.
   *
   * @returns A promise that resolves once the plugin has loaded.
   */
  override async onload(): Promise<void> {
    console.debug(`${this.manifest.name} ${this.manifest.version} loaded`);
  }
}
