/**
 * Edits to a source note's properties: add a finding, and add, update or remove an evidence link
 * (`docs/implementation-plan.md` §4.3).
 *
 * @remarks
 * Each function changes a plain properties object in place, the shape Obsidian's
 * `processFrontMatter` hands its callback. Entries and keys the edit doesn't concern are left as
 * they are, including keys the plugin doesn't know. Existing finding ids are never rewritten, and
 * no edit here removes a finding (ADR-0002).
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
  const existing = evidence[findLink(evidence, link, sameClaim)];
  if (isObject(existing)) {
    setLinkFields(existing, link);
    return "updated";
  }
  const note = link.note?.trim();
  evidence.push({
    finding: link.finding,
    claim: link.claim,
    stance: link.stance,
    weight: link.weight,
    ...(note ? { note } : {}),
  });
  return "added";
}

/** Which evidence link to update or remove: a finding and a claim. */
export interface EvidenceLinkTarget {
  /** The id of the finding the link cites. */
  finding: string;
  /** Link to the claim, written by the host; matched through a {@link SameClaim} callback. */
  claim: string;
}

/**
 * Change an existing evidence link's stance, weight and note. Its finding and claim stay as
 * written, as do keys the plugin doesn't know.
 *
 * @remarks
 * When the source links the same finding to the same claim more than once, only the first of
 * those links changes.
 *
 * @param properties - The source's properties; changed in place only when the link is found.
 * @param link - The link to change, found by its finding and claim, and its new values. An empty
 *   note removes the link's note.
 * @param sameClaim - Whether an existing `claim` value is the same claim as `link.claim`.
 * @returns True when the link was found and changed; false (with nothing changed) when there is no
 *   such link, including when `evidence` is missing or isn't a list.
 *
 * @example
 * ```ts
 * updateEvidenceLink(fm, { finding: "f-lee-a1b2", claim: "[[A]]", stance: "qualifies", weight: "weak" }, same);
 * ```
 */
export function updateEvidenceLink(
  properties: Record<string, unknown>,
  link: NewEvidenceLink,
  sameClaim: SameClaim,
): boolean {
  const evidence = properties["evidence"];
  if (!Array.isArray(evidence)) return false;
  const existing: unknown = evidence[findLink(evidence, link, sameClaim)];
  if (!isObject(existing)) return false;
  setLinkFields(existing, link);
  return true;
}

/**
 * Remove one evidence link from a source. The finding it cites is kept, since other claims or
 * arguments may use it (ADR-0002).
 *
 * @remarks
 * When the source links the same finding to the same claim more than once, only the first of
 * those links is removed.
 *
 * @param properties - The source's properties; changed in place only when the link is found.
 * @param target - The link's finding and claim.
 * @param sameClaim - Whether an existing `claim` value is the same claim as `target.claim`.
 * @returns True when the link was removed; false (with nothing changed) when there is no such
 *   link, including when `evidence` is missing or isn't a list.
 *
 * @example
 * ```ts
 * removeEvidenceLink(fm, { finding: "f-lee-a1b2", claim: "[[A]]" }, same);
 * ```
 */
export function removeEvidenceLink(
  properties: Record<string, unknown>,
  target: EvidenceLinkTarget,
  sameClaim: SameClaim,
): boolean {
  const evidence = properties["evidence"];
  if (!Array.isArray(evidence)) return false;
  const at = findLink(evidence, target, sameClaim);
  if (at < 0) return false;
  evidence.splice(at, 1);
  return true;
}

/**
 * The position of the first evidence link citing a finding for a claim.
 *
 * @param evidence - The source's `evidence` list.
 * @param target - The finding and claim.
 * @param sameClaim - Whether an existing `claim` value is the same claim as `target.claim`.
 * @returns The link's index, or -1 when none matches.
 */
function findLink(evidence: unknown[], target: EvidenceLinkTarget, sameClaim: SameClaim): number {
  return evidence.findIndex(
    (e) => isObject(e) && e["finding"] === target.finding && sameClaim(e["claim"], target.claim),
  );
}

/**
 * Write a link's stance, weight and note onto an existing entry, removing the note when empty.
 *
 * @param entry - The existing evidence entry; changed in place.
 * @param link - The new values.
 */
function setLinkFields(entry: Record<string, unknown>, link: NewEvidenceLink): void {
  const note = link.note?.trim();
  entry["stance"] = link.stance;
  entry["weight"] = link.weight;
  if (note) entry["note"] = note;
  else delete entry["note"];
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
