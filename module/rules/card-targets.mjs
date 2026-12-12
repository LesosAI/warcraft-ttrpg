/**
 * **WHO A CARD'S ACTION WAS AIMED AT, IN ONE LINE** (D-2238; the lead: *"The card does not list
 * x targets y with z for the players to see. This should use minimal wording."*). Pure: no
 * Foundry imports (CLAUDE.md §3).
 *
 * An attack's, a spell's and a feature's card each record the creatures targeted
 * (`flags.azeroth-rpg.targets`) and drew them only inside their Apply and Resist buttons, which
 * `dice/chat.mjs` strips from every reader who owns neither the card nor the creature. So a
 * player watching another player's Frostbolt read the damage and never whom it went at. The line
 * is `{who} targets {targets} with {what}.`, every reader's, drawn by one partial
 * (`templates/chat/partials/targets-line.hbs`) on the three cards and the maneuver card.
 *
 * - **Several of one name collapse**: *Gnoll ×3*, in the order each name is first targeted.
 * - **No line** where nothing is targeted, where the only creature named is the actor itself, or
 *   where the actor or the thing it used has no name.
 * - **A hidden token is read to the GM alone** (`dice/chat.mjs#hiddenFromReader`, the precedent
 *   the Resist lines set): each name is its own element carrying the tokens it stands for
 *   (`data-members`), and the render hook recounts them per reader through `visibleGroups`,
 *   dropping the line where nobody is left. The words come in a bag from the caller, so the
 *   localised template is the only place the sentence lives.
 */

/** One member of a group, as `data-members` writes it: `sceneId.tokenId`, `-` for a missing half. */
const MEMBER_SEP = " ";
const HALF_SEP = ".";

/**
 * The members of a group as an attribute value: `scene.token scene.token`.
 *
 * @param {Array<{tokenId?: string|null, sceneId?: string|null}>} members
 * @returns {string}
 */
export function membersAttr(members = []) {
  return (members ?? []).map(m => `${m?.sceneId || "-"}${HALF_SEP}${m?.tokenId || "-"}`).join(MEMBER_SEP);
}

/**
 * `membersAttr` read back.
 *
 * @param {string} attr
 * @returns {Array<{tokenId: string|null, sceneId: string|null}>}
 */
export function parseMembers(attr) {
  return String(attr ?? "").split(MEMBER_SEP).filter(Boolean).map(pair => {
    const [scene, token] = pair.split(HALF_SEP);
    return { sceneId: scene && scene !== "-" ? scene : null, tokenId: token && token !== "-" ? token : null };
  });
}

/**
 * Whether a target is the actor itself: its own token where the actor is a token's, else the
 * actor's own id. A linked actor's tokens share its id; an unlinked one's never do, which is why
 * the token is asked first.
 *
 * @param {{tokenId?: string|null, actorId?: string|null}} target
 * @param {{actorId?: string|null, tokenId?: string|null}} self
 */
export function isSelfTarget(target, self = {}) {
  if (!target) return false;
  if (self?.tokenId) return target.tokenId === self.tokenId;
  return Boolean(self?.actorId) && target.actorId === self.actorId;
}

/**
 * The targets by name, in the order each name first appears.
 *
 * @param {Array<{name?: string, tokenId?: string|null, sceneId?: string|null}>} targets
 * @returns {Array<{name: string, count: number, members: Array<{tokenId: string|null, sceneId: string|null}>}>}
 */
export function groupTargets(targets = []) {
  const groups = [];
  const byName = new Map();
  for (const t of targets ?? []) {
    const name = String(t?.name ?? "").trim();
    if (!name) continue;
    let g = byName.get(name);
    if (!g) { g = { name, count: 0, members: [] }; byName.set(name, g); groups.push(g); }
    g.count += 1;
    g.members.push({ tokenId: t?.tokenId ?? null, sceneId: t?.sceneId ?? null });
  }
  return groups;
}

/**
 * One group's words: the bare name, or the bag's `many` (*{name} ×{count}*) for two or more.
 *
 * @param {{name: string, count: number}} group
 * @param {{many?: string}} bag
 */
export function groupLabel(group, bag = {}) {
  const count = Math.max(1, Math.trunc(Number(group?.count)) || 1);
  if (count < 2) return group?.name ?? "";
  return fill(bag.many ?? "{name} ×{count}", { name: group?.name ?? "", count: String(count) });
}

/** Every `{key}` in `template` replaced in ONE pass, so a value holding `{what}` is never read again. */
function fill(template, values) {
  return String(template ?? "").replace(/\{(\w+)\}/g, (whole, key) => (Object.hasOwn(values, key) ? values[key] : whole));
}

/**
 * **THE LINE**, or null where there is nothing to say.
 *
 * @param {{who?: string, what?: string, targets?: Array<object>, self?: {actorId?: string|null, tokenId?: string|null}}} o
 * @param {{line?: string, many?: string, separator?: string}} bag  the localised words: `line` holds
 *   `{who}`, `{targets}` and `{what}`
 * @returns {null|{before: string, after: string, separator: string,
 *   groups: Array<{name: string, count: number, label: string, members: Array<object>, membersAttr: string}>, text: string}}
 */
export function targetsLine({ who = "", what = "", targets = [], self = null } = {}, bag = {}) {
  const actor = String(who ?? "").trim();
  const used = String(what ?? "").trim();
  if (!actor || !used) return null;
  const list = (targets ?? []).filter(Boolean);
  if (!list.length) return null;
  if (self && list.every(t => isSelfTarget(t, self))) return null;
  const grouped = groupTargets(list);
  if (!grouped.length) return null;
  const template = String(bag.line ?? "{who} targets {targets} with {what}.");
  const at = template.indexOf("{targets}");
  const head = at < 0 ? template : template.slice(0, at);
  const tail = at < 0 ? "" : template.slice(at + "{targets}".length);
  const values = { who: actor, what: used };
  const separator = String(bag.separator ?? ", ");
  const groups = grouped.map(g => ({ ...g, label: groupLabel(g, bag), membersAttr: membersAttr(g.members) }));
  const before = fill(head, values);
  const after = fill(tail, values);
  return { before, after, separator, groups, text: before + groups.map(g => g.label).join(separator) + after };
}

/**
 * **WHAT ONE READER IS SHOWN**: each group recounted over the members `hidden` does not refuse.
 * A group with none left goes; `changed` says whether anything moved, so the hook writes only
 * where it must.
 *
 * @param {Array<{name: string, members: Array<object>}>} groups
 * @param {(member: {tokenId: string|null, sceneId: string|null}) => boolean} hidden
 * @param {{many?: string}} bag
 * @returns {{changed: boolean, groups: Array<{name: string, count: number, label: string, members: Array<object>}>}}
 */
export function visibleGroups(groups = [], hidden = () => false, bag = {}) {
  let changed = false;
  const out = [];
  for (const g of groups ?? []) {
    // A group that records no token is nobody's secret, as a record naming no token is.
    if (!(g?.members ?? []).length) {
      out.push({ name: g?.name ?? "", count: g?.count ?? 1, members: [], label: groupLabel(g, bag) });
      continue;
    }
    const members = g.members.filter(m => !hidden(m));
    if (members.length !== g.members.length) changed = true;
    if (!members.length) continue;
    const next = { name: g.name, count: members.length, members };
    out.push({ ...next, label: groupLabel(next, bag) });
  }
  return { changed, groups: out };
}
