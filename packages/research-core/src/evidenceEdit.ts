/**
 * Edits to a source note's properties: add a finding, add or update an evidence link
 * (`docs/implementation-plan.md` §4.3).
 *
 * @remarks
 * Each function changes a plain properties object in place, the shape Obsidian's
 * `processFrontMatter` hands its callback. Entries and keys the edit doesn't concern are left as
 * they are, including keys the plugin doesn't know. Existing finding ids are never rewritten.
 */
import { isObject } from "./isObject";
import type { Stance } from "./types";

/** A finding to add. */
export interface NewFinding {
  /** Its new id, from {@link newFindingId}. */
  id: string;
  /** The finding as one proposition. */
  text: string;
  /** Where in the source it is reported; left out when empty. */
  locator?: string;
}

/** An evidence link to add or update. */
export interface NewEvidenceLink {
  /** The id of a finding of the same source. */
  finding: string;
  /** Link to the claim, written by the host (for example `[[Claim title]]`). */
  claim: string;
  /** How the finding bears on the claim. */
  stance: Stance;
  /** A value from the configured weight scale. */
  weight: string;
  /** A free-text note; left out (or removed, when updating) when empty. */
  note?: string;
}

/**
 * Whether an existing `claim` value points to the same claim as a new link. The host resolves
 * both, since the same note can be written as several different links.
 */
export type SameClaim = (existing: unknown, claim: string) => boolean;

/**
 * Append a finding to a source's `findings` list, creating the list when missing.
 *
 * @param properties - The source's properties; changed in place.
 * @param finding - The finding to add.
 * @throws Error If `findings` exists but isn't a list (it was written by hand and is kept), or
 *   already lists the same id.
 */
export function addFinding(properties: Record<string, unknown>, finding: NewFinding): void {
  const findings = listFor(properties, "findings");
  if (findings.some((f) => isObject(f) && f["id"] === finding.id)) {
    throw new Error(`This source already lists a finding ${finding.id}.`);
  }
  const locator = finding.locator?.trim();
  findings.push({ id: finding.id, text: finding.text, ...(locator ? { locator } : {}) });
}

/**
 * Link a finding to a claim. If the source already links that finding to that claim, update the
 * existing link's stance, weight and note instead of adding a second one.
 *
 * @param properties - The source's properties; changed in place.
 * @param link - The link to add or update.
 * @param sameClaim - Whether an existing `claim` value is the same claim as `link.claim`.
 * @returns `added` for a new link, `updated` when an existing one changed.
 * @throws Error If `evidence` exists but isn't a list (it is kept as written).
 */
export function linkEvidence(
  properties: Record<string, unknown>,
  link: NewEvidenceLink,
  sameClaim: SameClaim,
): "added" | "updated" {
  const evidence = listFor(properties, "evidence");
  const note = link.note?.trim();
  const existing = evidence.find(
    (e): e is Record<string, unknown> =>
      isObject(e) && e["finding"] === link.finding && sameClaim(e["claim"], link.claim),
  );
  if (existing) {
    existing["stance"] = link.stance;
    existing["weight"] = link.weight;
    if (note) existing["note"] = note;
    else delete existing["note"];
    return "updated";
  }
  evidence.push({
    finding: link.finding,
    claim: link.claim,
    stance: link.stance,
    weight: link.weight,
    ...(note ? { note } : {}),
  });
  return "added";
}

/**
 * The list stored under a key, created when missing.
 *
 * @param properties - The properties; changed in place when the list is created.
 * @param key - `findings` or `evidence`.
 * @returns The live list.
 * @throws Error If the key holds something other than a list.
 */
function listFor(properties: Record<string, unknown>, key: string): unknown[] {
  const value = properties[key];
  if (value === undefined || value === null) {
    const created: unknown[] = [];
    properties[key] = created;
    return created;
  }
  if (!Array.isArray(value)) {
    throw new Error(`The ${key} property isn't a list, so it was left unchanged.`);
  }
  return value as unknown[];
}
