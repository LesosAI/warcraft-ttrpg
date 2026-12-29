/** D-2242. The ordinary cast owns payment, dice, card, and the animation.
 * Secrets and target choices stay out of public roll flags. */
import {
  schoolExpansion,
  indexChoices,
  sandOpening,
  guardSplit,
  pursuitStep
} from "../rules/school-expansion.mjs";
import { feetApart } from "../canvas/footprints.mjs";
import { willingOf } from "../canvas/range.mjs";
import { refuseFalseHold } from "./perceptions.mjs";

const NS = "azeroth-rpg";
const QUERY = NS + ".schoolExpansion";
const ASK = NS + ".schoolAnswer";
const flags = (doc) => doc?.flags?.[NS] ?? {};
const state = (doc) => flags(doc).schoolEffect;
const flag = (doc, key) => doc?.getFlag?.(NS, key);
const live = (doc) => doc && !doc.disabled && !doc.isSuppressed && doc.active !== false;
const effects = (actor) => Array.from(actor?.effects ?? []).filter(live);
const now = () => game.time.worldTime;
const find = (uuid) => (uuid ? fromUuidSync(uuid) : null);
const tokenOf = (actor) => actor?.token ?? actor?.getActiveTokens?.(false, true)?.[0];
const tokens = (scene) => Array.from(scene?.tokens ?? []).filter((t) => t.actor);
const on = (row) => game.scenes.get(row?.sceneId)?.tokens?.get(row?.tokenId);
const subject = (row) => on(row)?.actor ?? game.actors.get(row?.actorId);
const knows = (a, id) => a?.items?.find((i) => i.type === "spell" && i.system.identifier === id);
const held = (a, id) =>
  effects(a).filter((e) => state(e)?.id === id && (!state(e).until || state(e).until > now()));
const gm = () => game.users.activeGM;
const owner = (a) => [...game.users].find((u) => u.active && !u.isGM && a.testUserPermission(u, "OWNER")) ?? gm();
const txt = (k, args = {}) => game.i18n.format("AZEROTH.Schools." + k, args);
const esc = (s) => foundry.utils.escapeHTML(String(s));
const refuse = (key = "Target") => {
  ui.notifications.warn(txt(key));
  return false;
};
const confirm = (title, body) =>
  foundry.applications.api.DialogV2.confirm({
    window: { title },
    content: "<p>" + esc(body) + "</p>",
    rejectClose: false,
    defaultYes: false
  });
const friends = (a, b) => Boolean(a && b && willingOf(a.actor, b.actor, { ownerToken: a, otherToken: b }));
function distance(a, b) {
  if (!a || !b || a.parent !== b.parent) return Infinity;
  return feetApart(a, b) ?? Infinity;
}

async function pick(title, choices, label = (v) => v.name) {
  if (!choices.length) return null;
  const content =
    "<select name='choice'>" +
    choices.map((v, i) => "<option value='" + i + "'>" + esc(label(v)) + "</option>").join("") +
    "</select>";
  const index = await foundry.applications.api.DialogV2.prompt({
    window: { title },
    content,
    ok: { callback: (_, button) => button.form.elements.choice.value },
    rejectClose: false
  });
  return typeof index === "string" ? choices[Number(index)] : null;
}

async function whisper(actor, body) {
  return ChatMessage.create({
    whisper: [...game.users].filter((u) => u.isGM || actor.testUserPermission(u, "OWNER")).map((u) => u.id),
    content: "<p>" + esc(body) + "</p>"
  });
}

function bond(t, kind, actor) {
  const b = flag(t?.actor, "bond");
  return b?.kind === kind && b.ownerUuid === actor.uuid && t.actor.system.health.value > 0;
}
function immolate(actor, target) {
  return effects(target).find(
    (e) =>
      e.origin === actor.uuid &&
      flags(e).identifier === "immolate" &&
      flags(e).tick &&
      (flag(actor, "sustaining") ?? []).some((r) => r.cast === flags(e).cast)
  );
}
const possessions = (a) => Array.from(a.items).filter((i) => ["gear", "armor", "weapon"].includes(i.type));
const blessing = (actor, target) =>
  effects(target).some(
    (e) =>
      ["blessingMight", "blessingWisdom", "blessingKings"].some((k) => flags(e)[k]?.by === actor.uuid) &&
      e.origin === actor.uuid
  );

export function indexed(actor, spell) {
  const grant = flag(actor, "indexOfDalaran");
  return Boolean(
    grant?.uuid &&
    spell?.uuid === grant.uuid &&
    actor.classItems?.some((c) => c.name === "Mage") &&
    !knows(actor, spell.system.identifier)
  );
}

async function borrowedSpell(actor, id) {
  const known = knows(actor, id);
  if (known) return known;
  const grant = flag(actor, "indexOfDalaran");
  if (grant?.id !== id) return null;
  const spell = await fromUuid(grant.uuid);
  return indexed(actor, spell) ? spell : null;
}

export async function prepare({ actor, spell, list, source, trigger }) {
  const id = spell.system.identifier;
  if (!schoolExpansion.has(id)) return null;
  const caster = on(source) ?? tokenOf(actor);
  const target = subject(list[0]);
  const t = on(list[0]) ?? tokenOf(target);
  const plan = { id, target: target?.uuid, token: t?.uuid, caster: caster?.uuid };
  if (id === "rime-pursuit") {
    const mover = find(trigger?.opportunity);
    return mover?.actor?.statuses.has("slowed") ? plan : refuse("Opportunity");
  }
  if (id === "index-of-dalaran") {
    const pack = game.packs.get(NS + ".spells");
    const rows = await pack.getIndex({
      fields: ["system.identifier", "system.school", "system.tier", "system.mana"]
    });
    const chosen = await pick(
      spell.name,
      indexChoices(rows, actor.items).sort((a, b) => a.name.localeCompare(b.name)),
      (s) => txt("IndexRow", { name: s.name, school: s.system.school, tier: s.system.tier, mana: s.system.mana })
    );
    return chosen
      ? { ...plan, index: { uuid: pack.getUuid(chosen._id), id: chosen.system.identifier, name: chosen.name } }
      : false;
  }
  if (!gm()) return refuse("GM");
  if (id === "pack-trail") {
    if (refuseFalseHold(actor, spell.name)) return false;
    const companions = [...game.user.targets].map((x) => x.document).filter((x) => x.actor && x.actor !== actor);
    if (!companions.length || companions.length > 5 || companions.some((x) => x.hidden || !friends(caster, x)))
      return refuse("Trail");
    return { ...plan, companions: companions.map((x) => x.actor.uuid) };
  }
  if (id === "nether-scar") return (await confirm(spell.name, txt("Surface"))) ? plan : false;
  if (id === "ley-concordance") {
    const pool = list.flatMap((row) => effects(subject(row)).filter((e) => flags(e).cast || flags(e).identifier));
    if (pool.length < 2 || list.some((row) => caster && on(row) && distance(caster, on(row)) > 5))
      return refuse("Compare");
    const a = await pick(spell.name, pool);
    const b =
      a &&
      (await pick(
        spell.name,
        pool.filter((e) => e !== a)
      ));
    return b ? { ...plan, effects: [a.uuid, b.uuid] } : false;
  }
  if (list.length !== 1 || !target) return refuse();
  const range = spell.system.range === "Touch" ? 5 : parseInt(spell.system.range, 10);
  if (caster && t && distance(caster, t) > range) return refuse();
  if (
    ["lights-reprisal", "crimson-warrant", "votive-light", "ossuary-guard"].includes(id) &&
    (target === actor || (caster && t && !friends(caster, t)))
  )
    return refuse();
  switch (id) {
    case "burnt-offering":
      plan.immolate = immolate(actor, target)?.uuid;
      if (!plan.immolate) return refuse("Flame");
      break;
    case "lights-reprisal":
      if (!blessing(actor, target)) return refuse("Blessing");
      break;
    case "crimson-warrant":
      if (!actor.preyMark?.()) return refuse("Prey");
      break;
    case "votive-light": {
      const item = await pick(spell.name, possessions(target));
      if (!item) return false;
      plan.item = item.id;
      break;
    }
    case "earthbind":
      if (!bond(t, "totem", actor) || !tokens(t.parent).some((x) => !friends(caster, x) && distance(t, x) <= 10))
        return refuse("Totem");
      if (!trigger?.totem && !(await confirm(spell.name, txt("Crossed")))) return false;
      break;
    case "ossuary-guard": {
      if (!trigger?.guard || trigger.target !== target.uuid || !t) return refuse("Guard");
      const dead = await pick(
        spell.name,
        tokens(t.parent).filter((x) => bond(x, "raised", actor) && distance(t, x) <= 5)
      );
      if (!dead) return false;
      const amount = await pick(
        spell.name,
        Array.from({ length: Math.min(trigger.damage, 4) }, (_, i) => i + 1),
        String
      );
      if (!amount) return false;
      plan.guard = { servant: dead.uuid, amount };
      break;
    }
    case "gift-of-the-winds":
      if (!(await confirm(spell.name, txt("Air")))) return false;
      break;
  }
  if (
    /willing/i.test(spell.system.target) &&
    target !== actor &&
    !(await ask(target, { type: "consent", title: spell.name }))
  )
    return false;
  return plan;
}

export async function resolveCast({ actor, spell, card, plan }) {
  if (plan.id === "index-of-dalaran") {
    await actor.setFlag(NS, "indexOfDalaran", { ...plan.index, card: card.id });
    return whisper(actor, txt("Borrowed", { name: plan.index.name }));
  }
  if (plan.id === "rime-pursuit" || plan.id === "sand-needle") return;
  if (plan.guard) {
    await card.setFlag(NS, "ossuary", plan.guard);
    return;
  }
  const done = await request({ op: "finish", actor: actor.uuid, card: card.id, plan });
  if (!done) refuse("Review");
}

// The GM resolves cross-owner effects from the paid card. A player cannot
// substitute a different target, spell or actor when requesting a write.
const jobs = new Map();
async function serial(key, work) {
  const next = (jobs.get(key) ?? Promise.resolve()).catch(() => {}).then(work);
  jobs.set(key, next);
  try {
    return await next;
  } finally {
    if (jobs.get(key) === next) jobs.delete(key);
  }
}
async function request(data) {
  if (!gm()) return null;
  return game.user === gm() ? handle(data, { user: game.user }) : gm().query(QUERY, data, { timeout: 180000 });
}
async function ask(actor, data) {
  const u = owner(actor);
  const payload = { ...data, actor: actor.uuid };
  if (u === game.user) return answer(payload, { user: game.user });
  return u?.query(ASK, payload, { timeout: 120000 });
}
async function answer(data, { user }) {
  const actor = find(data.actor);
  if (!actor?.isOwner) return false;
  if (data.type === "consent") return confirm(data.title, txt("Consent", { name: actor.name }));
  if (!user?.isGM) return false;
  if (data.type === "sand") return confirm(data.title, txt("Decay", { value: data.value }));
  const spell = knows(actor, data.type);
  const victim = find(data.token);
  if (!spell || !victim?.object || !(await confirm(spell.name, txt("React", { name: victim.name })))) return null;
  const { castWithDialog } = await import("../applications/actions.mjs");
  const { targetSnapshots } = await import("../applications/roll-dialog.mjs");
  const card = await castWithDialog(actor, spell, null, {
    targets: targetSnapshots([victim.object]),
    run: (args) => game.system.azeroth.workflows.castSpell({ ...args, schoolTrigger: data.trigger })
  });
  return card?.id ?? null;
}

async function mark(actor, spell, by, data = {}, seconds = 0, replace = true) {
  const id = spell.system.identifier;
  const old = replace ? held(actor, id) : [];
  const [made] = await actor.createEmbeddedDocuments("ActiveEffect", [
    {
      name: spell.name,
      img: spell.img,
      origin: by.uuid,
      ...(seconds ? { duration: { value: seconds, units: "seconds" } } : {}),
      flags: {
        [NS]: {
          schoolEffect: { id, ...data, ...(seconds ? { until: now() + seconds } : { combat: game.combat?.id }) }
        }
      }
    }
  ]);
  if (made && old.length)
    await actor.deleteEmbeddedDocuments(
      "ActiveEffect",
      old.map((e) => e.id)
    );
  return Boolean(made);
}

async function handle(data, { user }) {
  const actor = find(data.actor);
  if (game.user !== gm() || !actor?.testUserPermission(user, "OWNER")) return null;
  if (data.op === "opening") return serial("attack", () => claim(actor, find(data.target), data.weapon));
  if (data.op === "guard") return guard(actor, data.damage);
  if (data.op === "reprisal") return reprisal(actor, find(data.by));
  if (data.op === "ember")
    return serial(data.card, async () => {
      const card = game.messages.get(data.card);
      const f = flags(card);
      if (!f.success || f.spellLockCaster !== actor.uuid || f.schoolResolved) return;
      const spell = await fromUuid(f.spellUuid);
      const id = spell?.system.identifier;
      if (!["cinderpact", "soulfire"].includes(id)) return;
      const e = effects(subject(f.targets?.[0])).find(
        (e) => flags(e).burntOffering && (id === "cinderpact" || e.origin === actor.uuid)
      );
      await card.setFlag(NS, "schoolResolved", true);
      if (e) await e.delete();
    });
  if (data.op === "sand") return serial(data.card, () => spendDecay(actor, game.messages.get(data.card)));
  if (data.op !== "finish") return null;
  return serial(data.card, async () => {
    const card = game.messages.get(data.card);
    const f = flags(card);
    const p = data.plan;
    if (
      !f.success ||
      f.spellLockCaster !== actor.uuid ||
      !schoolExpansion.has(f.schoolSpell) ||
      f.schoolSpell !== p.id ||
      f.schoolResolved ||
      (!card?.author?.isGM && card?.author?.id !== user.id)
    )
      return false;
    const spell = await fromUuid(f.spellUuid);
    if (spell?.system.identifier !== p.id) return false;
    const target = find(p.target);
    if (
      target &&
      !["pack-trail", "ley-concordance", "nether-scar"].includes(p.id) &&
      !f.targets?.some((row) => subject(row) === target)
    )
      return false;
    await card.setFlag(NS, "schoolResolved", true);
    switch (p.id) {
      case "burnt-offering":
        return burn(actor, target, p.immolate);
      case "earthbind": {
        const totem = find(p.token);
        if (totem?.actor !== target || !bond(totem, "totem", actor)) return false;
        await mark(actor, spell, actor, { totem: p.token, dc: f.schoolDC }, 0, false);
        return pulse(actor, totem, f.schoolDC, spell);
      }
      case "lights-reprisal":
        return blessing(actor, target) && mark(actor, spell, actor, { protect: target.uuid });
      case "votive-light":
        return (
          possessions(target).some((i) => i.id === p.item) && mark(target, spell, actor, { item: p.item }, 28800)
        );
      case "gift-of-the-winds":
        return mark(target, spell, actor, {}, 60);
      case "veiled-thought":
        await whisper(target, txt("Memory"));
        return mark(target, spell, actor, {}, 28800);
      case "crimson-warrant": {
        const prey = actor.preyMark?.();
        if (!prey) return false;
        // The private record pins the original prey, never a live locator on the ally.
        await ChatMessage.create({
          whisper: [...game.users].filter((u) => u.isGM).map((u) => u.id),
          content: "<p>" + esc(txt("Warrant", { name: target.name, prey: prey.name })) + "</p>",
          flags: { [NS]: { warrant: { target: target.uuid, prey: prey.actorUuid, until: now() + 3600 } } }
        });
        return mark(target, spell, actor, {}, 3600);
      }
      case "pack-trail": {
        if (!Array.isArray(p.companions) || p.companions.length > 5) return false;
        for (const uuid of new Set(p.companions)) {
          const ally = find(uuid);
          if (ally && friends(tokenOf(actor), tokenOf(ally))) await mark(ally, spell, actor, {}, 14400);
        }
        return true;
      }
      case "ley-concordance": {
        const [a, b] = p.effects.map(find);
        const identity = (e) => {
          if (!live(e) || !f.targets?.some((row) => subject(row) === e.parent)) return null;
          const origin = find(e.origin);
          return origin?.documentName === "Actor" ? origin.uuid : origin?.actor?.uuid;
        };
        const one = identity(a),
          two = identity(b);
        return Boolean(
          await whisper(actor, txt(!one || !two || a === b ? "Unknown" : one === two ? "Same" : "Different"))
        );
      }
      case "nether-scar":
        return investigate(actor, f.schoolSL);
    }
    return false;
  });
}

export function consumeOffering(actor, card) {
  return request({ op: "ember", actor: actor.uuid, card: card.id });
}

async function burn(actor, target, uuid) {
  const e = immolate(actor, target);
  if (!e || e.uuid !== uuid) return false;
  const prior = find(flag(actor, "burntOffering"));
  const sustaining = flag(actor, "sustaining").filter((r) => r.cast !== flags(e).cast);
  await e.update({
    "flags.azeroth-rpg.sustained": false,
    "flags.azeroth-rpg.burntOffering": true,
    "flags.azeroth-rpg.tick.rounds": 2
  });
  await actor.update({ "flags.azeroth-rpg.sustaining": sustaining, "flags.azeroth-rpg.burntOffering": e.uuid });
  if (flags(prior).burntOffering && prior.origin === actor.uuid && prior !== e) await prior.delete();
  return true;
}

async function pulse(actor, totem, dc, spell) {
  if (!bond(totem, "totem", actor)) return false;
  const { untilEndOfNextTurn } = await import("./durations.mjs");
  for (const t of tokens(totem.parent)) {
    if (t === totem || friends(tokenOf(actor), t) || distance(t, totem) > 10 || t.actor.system.health.value <= 0)
      continue;
    const w = game.system.azeroth.workflows;
    const card = await w.rollTest({
      actor: t.actor,
      kind: "resilience",
      resilience: "reflex",
      dc,
      modifiers: w.resilienceModifiers(t.actor, "reflex")
    });
    if (card?.rolls?.[0]?.outcome?.success === false)
      await t.actor.createEmbeddedDocuments("ActiveEffect", [
        {
          name: spell.name,
          img: spell.img,
          origin: actor.uuid,
          statuses: ["slowed"],
          ...(untilEndOfNextTurn(t.actor) ?? { duration: { value: 6, units: "seconds" } })
        }
      ]);
  }
  return true;
}

export async function turn(actor, end = false) {
  if (!actor) return;
  if (!end) {
    for (const e of held(actor, "earthbind")) {
      const { totem, dc } = state(e);
      await e.delete();
      await pulse(actor, find(totem), dc, e);
    }
    for (const e of held(actor, "sand-needle")) await e.delete();
  }
  for (const e of held(actor, "lights-reprisal")) {
    if ((!end && state(e).protect) || (end && state(e).expires)) await e.delete();
    else if (!end) await e.update({ "flags.azeroth-rpg.schoolEffect.expires": true });
  }
}

export async function votive(actor) {
  const e = held(actor, "votive-light").find((e) => possessions(actor).some((item) => item.id === state(e).item));
  if (!e) return false;
  await e.delete();
  await whisper(actor, txt("Saved"));
  return true;
}

export async function reprisal(victim, by) {
  if (!by || friends(tokenOf(victim), tokenOf(by))) return;
  for (const a of actors())
    for (const e of held(a, "lights-reprisal")) {
      if (state(e).protect === victim.uuid && !state(e).enemy) {
        if (game.user !== gm()) return request({ op: "reprisal", actor: victim.uuid, by: by.uuid });
        await e.update({
          "flags.azeroth-rpg.schoolEffect.protect": null,
          "flags.azeroth-rpg.schoolEffect.enemy": by.uuid
        });
      }
    }
}

function actors() {
  return new Set([...game.actors, ...tokens(globalThis.canvas?.scene).map((t) => t.actor)]);
}

export async function afterNeedle(victim, card) {
  if (flags(card).schoolSpell !== "sand-needle" || flags(card).schoolSL < 2) return;
  await request({ op: "sand", actor: victim.uuid, card: card.id });
}
async function spendDecay(victim, card) {
  const f = flags(card);
  if (
    !f.success ||
    f.schoolSpell !== "sand-needle" ||
    f.sandDecided ||
    !f.targets?.some((t) => subject(t) === victim)
  )
    return;
  const caster = find(f.spellLockCaster);
  const decay = effects(victim).find((e) => sandOpening(flags(e).decay, caster.uuid, f.schoolSL));
  if (!decay) return;
  const value = flags(decay).decay.value;
  await card.setFlag(NS, "sandDecided", true);
  if (!(await ask(caster, { type: "sand", title: (await fromUuid(f.spellUuid)).name, value }))) return;
  if (!victim.effects.has(decay.id) || flags(decay).decay.by !== caster.uuid || flags(decay).decay.value !== value)
    return;
  await decay.delete();
  await mark(caster, await fromUuid(f.spellUuid), caster, { enemy: victim.uuid, pierce: 1 + value }, 0, false);
}

function openings(actor, target, weapon) {
  if (!target || !actor) return [];
  const sand = [...actors()]
    .flatMap((a) => held(a, "sand-needle"))
    .filter(
      (e) =>
        state(e).enemy === target.uuid && e.origin !== actor.uuid && friends(tokenOf(e.parent), tokenOf(actor))
    );
  return [
    ...sand,
    ...(weapon ? held(actor, "lights-reprisal").filter((e) => state(e).enemy === target.uuid) : [])
  ];
}
async function claim(actor, target, weapon) {
  const rows = openings(actor, target, weapon);
  for (const e of rows) await e.delete();
  return {
    names: rows.map((e) => e.name),
    boons: rows.length,
    pierce: rows.reduce((n, e) => n + (state(e).pierce ?? 0), 0)
  };
}
export async function attackOpenings(actor, target, weapon) {
  if (!target || !globalThis.game?.actors || !openings(actor, target, weapon).length) return null;
  return request({ op: "opening", actor: actor.uuid, target: target.uuid, weapon });
}

export async function offerPursuit(actor, mover, { messageId, event, castWithDialog }) {
  if (!messageId || !mover?.actor?.statuses?.has("slowed") || !actor.readyWeapons?.().length) return null;
  const spell = await borrowedSpell(actor, "rime-pursuit");
  if (!spell || !(await confirm(spell.name, txt("Pursuit", { name: mover.name })))) return null;
  const card = await castWithDialog(actor, spell, event, {
    targets: [],
    run: (args) => game.system.azeroth.workflows.castSpell({ ...args, schoolTrigger: { opportunity: mover.uuid } })
  });
  if (!card) return false;
  return { success: flags(card).success, follow: () => follow(actor, mover, spell) };
}

async function follow(actor, mover, spell) {
  const { reachOfActor } = await import("../canvas/engaged.mjs");
  const t = tokenOf(actor);
  if (
    !t?.object ||
    !mover?.object ||
    t.parent !== mover.parent ||
    ["entangled", "prone", "stunned", "unconscious"].some((id) => actor.statuses.has(id))
  )
    return;
  const grid = t.parent.grid;
  const start = t.getCenterPoint();
  const before = distance(t, mover);
  const reach = reachOfActor(actor);
  if (before <= reach) return;
  const options = [];
  const steps = Math.ceil(10 / grid.distance);
  for (let i = -steps; i <= steps; i++)
    for (let j = -steps; j <= steps; j++) {
      const x = t.x + grid.sizeX * i,
        y = t.y + grid.sizeY * j;
      const end = { x: start.x + x - t.x, y: start.y + y - t.y };
      const moved = feetApart(t, t, { to: { x, y } });
      const after = feetApart(t, mover, { from: { x, y } });
      if (!pursuitStep(before, after, moved, reach) || tokens(t.parent).some((a) => a.x === x && a.y === y))
        continue;
      if (!t.object.checkCollision(end, { origin: start, type: "move", mode: "any" }))
        options.push({ x, y, after, name: txt("Step", { x: i, y: j, moved }) });
    }
  const pos = await pick(
    spell.name,
    options.sort((a, b) => a.after - b.after)
  );
  if (pos && distance(t, mover) === before) await t.move({ x: pos.x, y: pos.y, action: "displace" });
}

export async function intercept(victim, damage) {
  if (!globalThis.game?.actors || !damage || !tokenOf(victim) || !gm()) return damage;
  if (![...actors()].some((a) => knows(a, "ossuary-guard"))) return damage;
  return (await request({ op: "guard", actor: victim.uuid, damage })) ?? damage;
}
async function guard(victim, damage) {
  const t = tokenOf(victim);
  if (!t || !Number.isInteger(damage) || damage <= 0) return damage;
  for (const a of tokens(t.parent)) {
    if (a.actor === victim || !friends(a, t) || !knows(a.actor, "ossuary-guard") || distance(a, t) > 30) continue;
    if (!tokens(t.parent).some((d) => bond(d, "raised", a.actor) && distance(t, d) <= 5)) continue;
    const cardId = await ask(a.actor, {
      type: "ossuary-guard",
      token: t.uuid,
      trigger: { guard: true, target: victim.uuid, damage }
    });
    const card = game.messages.get(cardId);
    const f = flags(card);
    if (
      !f.success ||
      f.schoolSpell !== "ossuary-guard" ||
      f.spellLockCaster !== a.actor.uuid ||
      f.schoolResolved ||
      !f.targets.some((r) => subject(r) === victim)
    )
      continue;
    const servant = find(f.ossuary?.servant);
    if (!bond(servant, "raised", a.actor) || distance(t, servant) > 5) continue;
    const split = guardSplit(damage, f.ossuary.amount);
    await card.setFlag(NS, "schoolResolved", true);
    await servant.actor.applyDamage(split.transferred, {
      attack: false,
      shared: true,
      moved: true,
      type: "physical"
    });
    return split.damage;
  }
  return damage;
}

async function investigate(actor, sl) {
  const title = txt("Scar");
  // The GM sees both unrecorded narrative events and mechanical crossings.
  const events = await pick(title, ["None", "Gate", "Travel", "Both"], (k) => txt(k));
  if (!events) return false;
  const report = [txt(events)];
  if (events !== "None") {
    const direction = await pick(title, ["Neither", "Arrived", "Departed", "BothWays"], (k) => txt(k));
    if (!direction) return false;
    report.push(
      txt(direction),
      txt((await confirm(title, txt("Fel"))) ? "WasFel" : "NoFel"),
      txt((await confirm(title, txt("Open"))) ? "StillOpen" : "Closed")
    );
    if (sl >= 2) {
      const hour = await pick(
        title,
        Array.from({ length: 25 }, (_, i) => i),
        (n) => txt("Hours", { n })
      );
      if (hour === null) return false;
      report.push(txt("Hours", { n: hour }));
    }
  }
  await whisper(actor, report.join(" "));
  return true;
}

async function movement(t, movement) {
  if (game.user !== gm() || !t.actor) return;
  if (t.actor.inShapeshiftForm && !t.hidden) {
    const grid = t.parent.grid;
    const from = movement.origin;
    if (from)
      for (const a of actors()) {
        if (held(a, "pack-trail").some((e) => e.origin === t.actor.uuid)) {
          const offset = grid.getOffset(from);
          await whisper(a, txt("Print", { scene: t.parent.name, row: offset.i + 1, column: offset.j + 1 }));
        }
      }
  }
  if (!game.combat?.started) return;
  const asked = new Set();
  for (const pole of tokens(t.parent)) {
    const b = flag(pole.actor, "bond");
    if (b?.kind !== "totem" || distance(t, pole) > 10 || asked.has(b.ownerUuid)) continue;
    const actor = find(b.ownerUuid);
    if (
      !knows(actor, "earthbind") ||
      !bond(pole, "totem", actor) ||
      friends(t, tokenOf(actor)) ||
      distance(tokenOf(actor), pole) > 30
    )
      continue;
    asked.add(actor.uuid);
    await ask(actor, { type: "earthbind", token: pole.uuid, trigger: { totem: pole.uuid } });
  }
}

export async function situational(actor, kind, key) {
  if (!actor?.effects) return 0;
  if (
    kind === "resilience" &&
    key === "body" &&
    held(actor, "gift-of-the-winds").length &&
    (await confirm(actor.name, txt("SkipAir")))
  )
    return null;
  if (
    kind === "resilience" &&
    key === "spirit" &&
    held(actor, "veiled-thought").length &&
    (await confirm(actor.name, txt("Extract")))
  )
    return 1;
  if (
    kind === "skill" &&
    key === "survival" &&
    held(actor, "pack-trail").length &&
    (await confirm(actor.name, txt("Following")))
  )
    return 1;
  return 0;
}

function control(html, label, run) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      await run();
    } finally {
      button.disabled = false;
    }
  });
  (html.querySelector(".message-content") ?? html).append(button);
}
async function castIndexed(actor, card) {
  const grant = flag(actor, "indexOfDalaran");
  const spell = grant && (await fromUuid(grant.uuid));
  if (!indexed(actor, spell) || grant.card !== card.id) return refuse("Expired");
  if (grant.id === "rime-pursuit") return refuse("Opportunity");
  const { castWithDialog } = await import("../applications/actions.mjs");
  return castWithDialog(actor, spell, null, {
    run: (args) => game.system.azeroth.workflows.castSpell({ ...args, schoolTrigger: { index: true } })
  });
}
function controls(card, html) {
  const f = flags(card);
  if (!f.success || !f.schoolSpell) return;
  const actor = find(f.spellLockCaster);
  if (f.schoolSpell === "index-of-dalaran" && actor?.isOwner) {
    control(html, txt("Use"), () => serial(actor.uuid, () => castIndexed(actor, card)));
  }
  if (!["veiled-thought", "crimson-warrant"].includes(f.schoolSpell)) return;
  const a = subject(f.targets?.[0]);
  if (!a?.isOwner) return;
  control(html, txt(f.schoolSpell === "veiled-thought" ? "Withhold" : "Disguise"), async () => {
    if (!held(a, f.schoolSpell).length) return refuse("Expired");
    const { resilienceWithDialog } = await import("../applications/actions.mjs");
    return resilienceWithDialog(a, "spirit");
  });
}

export function registerSchoolExpansion() {
  CONFIG.queries[QUERY] = handle;
  CONFIG.queries[ASK] = answer;
  Hooks.on("moveToken", movement);
  Hooks.on("deleteCombat", async (combat) => {
    if (game.user !== gm()) return;
    for (const a of new Set([...actors(), ...tokens(combat.scene).map((t) => t.actor)])) {
      const ids = effects(a)
        .filter((e) => state(e)?.combat === combat.id)
        .map((e) => e.id);
      if (ids.length) await a.deleteEmbeddedDocuments("ActiveEffect", ids);
    }
  });
  Hooks.on("renderChatMessageHTML", controls);
}
