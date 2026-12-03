/**
 * The Short Rest window: what is eaten and what is drunk (05 §16, 08 §12;
 * D-733).
 *
 * `workflows.chooseOption` is the system's ONE chooser (D-673) and it answers
 * one pick or one checklist. A Short Rest is **two independent picks** - a
 * food and a drink, either of which may be declined - so this is its own small
 * `DialogV2.wait` on the roll dialog's model rather than a second general
 * chooser. D-673 still stands for a single list.
 *
 * Everything the window needs is in the first paint: the two selects, the
 * numbers each pick returns, and the reason the Rest button is greyed. The
 * `render` callback binds `change` and touches only the DOM - the footer
 * button's `disabled`, the reason text, and the food's own lines (its whole
 * Health, the hot meal note, the dish-is-the-drink note) - because **ApplicationV2
 * freezes `options`** and a write to `dialog.options.content` THROWS halfway
 * through a swap (D-731). State lives in the DOM and in the closure below.
 *
 * The roll dialog's skip setting is NOT consulted: the pick is the point of
 * the window, and a Short Rest with nothing chosen recovers nothing.
 */

import { bloodNeeded, bloodRestPlan, longRest, shortRest, shortRestPreview, vialUnits } from "../rules/rest.mjs";
import { drinkPreselect, foodQualityOf, isDrink, isFood, provisionOptions, qualityMultiplier, restPicks, restoresOf, tierAgain } from "../rules/provisions.mjs";
import { shownName } from "../helpers/identify-words.mjs";

/**
 * What the character carries to eat and drink, each row named as THIS user sees the thing (08 §4;
 * D-1435). `provisionOptions` is pure and reads the true name; the window disguises it here.
 */
function shownProvisions(actor) {
  const carried = provisionOptions(actor.items ?? []);
  // And what it restores and its quality (08 §12; D-2177, D-2178), read off the item as the door reads it.
  const shown = rows => rows.map(row => {
    const item = actor.items?.get?.(row.itemId) ?? null;
    if (!item) return row;
    const restores = restoresOf(item);
    return { ...row, name: shownName(item), foodHealth: restores.health, drinkMana: restores.mana, foodQuality: foodQualityOf(item) };
  });
  return { food: shown(carried.food), drink: shown(carried.drink), blood: shown(carried.blood) };
}

const TEMPLATE = "systems/azeroth-rpg/templates/dialog/rest.hbs";
/** A San'layn's window, both modes (02 §5; D-1141 to D-1144). */
const BLOOD_TEMPLATE = "systems/azeroth-rpg/templates/dialog/rest-blood.hbs";

/** The window's element id for an actor - fixed, so a second click focuses the first. */
export function restDialogId(actor) {
  return `azeroth-rest-${actor.id}`;
}

/**
 * What a rest would return, worked out ONCE through the pure rule on the
 * actor's own snapshot, so the window can never disagree with the card.
 *
 * Health and Mana are asked for separately - `eats` alone and `drinks` alone -
 * because the two picks are independent and the note under each row says what
 * THAT row is worth. The hot meal's extra is the rule's own `tierAgain` gain,
 * which lands after the rest's recovery and is capped with it: a character
 * one point below their maximum is told +1, not +1 and another +3.
 */
function restNumbers(actor) {
  const s = actor.system ?? {};
  const base = {
    // The character's OWN Constitution, as the door reads it (*Druid's own Health*, D-769):
    // a form's Constitution here promised a number the rest would not give.
    health: s.health, conMod: s.abilities?.con?.own?.mod ?? s.abilities?.con?.mod ?? 0, tier: s.tier ?? 1,
    fatigue: s.fatigue ?? 0, pools: actor.poolSnapshot?.() ?? []
  };
  const amountOf = (r, kind) => r.gains.find(g => g.kind === kind)?.amount ?? 0;
  const eaten = amountOf(shortRest({ ...base, eats: true }), "health");
  // The hot meal's OWN line, already capped by the rule. The card prints the
  // same gain, so the window cannot promise a point the maximum swallows.
  const hot = amountOf(shortRest({ ...base, eats: true, tierAgain: true }), "tierAgain");
  // **THE PICK, AS THE DOOR READS IT** (D-2177, D-2178): a row's Health, quality and Mana through
  // the door's own `restPicks`, so the window and the card are worked out by one rule.
  const picksOf = row => restPicks({
    foodKind: row.kind, foodHealth: row.foodHealth ?? 0, foodQuality: row.foodQuality ?? null,
    drinkMana: isDrink(row.kind) ? row.drinkMana ?? 0 : 0
  });
  // What a food row's own Health adds on top, capped as the card caps it.
  const foodGain = row => amountOf(shortRest({ ...base, ...picksOf(row) }), "food");
  // **THE HEALTH LINE IS THE PICK'S WHOLE HEALTH** (the final review's M1): every Health line the
  // card will print for that food, summed by `rest.mjs#shortRestPreview` through the door's own
  // `restPicks`, so a dish reads the rest's recovery plus its own Health and agrees with the card.
  const healthOf = row => shortRestPreview(base, picksOf(row)).health;
  const mana = shortRestPreview(base, { drinks: true }).mana;
  // **A DRINK'S OWN MANA ON TOP OF THE HALF** (08 §12; D-2177): the drink row's whole Mana, through
  // the door's own `restPicks`, so the line under the drink select and the card agree.
  const manaOf = row => shortRestPreview(base, restPicks({ hasDrink: true, drinkMana: row?.drinkMana ?? 0 })).mana;
  return {
    health: eaten,
    hotMeal: hot,
    foodGain,
    healthOf,
    mana,
    manaOf,
    // Whether there is a Mana pool for a drink to fill at all.
    hasMana: base.pools.some(p => p.kind === "power" && p.name === "mana"),
    // 05 §12 gives Focus back on a Short Rest and mentions no drink, so the
    // window says so wherever the character holds one.
    focus: base.pools.some(p => p.kind === "power" && p.name === "focus")
  };
}

/**
 * One select's rows: the `""` abstention first, then what is carried.
 * `gainOf(row)` is what a food row's own Health adds (08 §12; D-2177); the drink row passes none.
 * `selectedId` is the row preselected (the food's first row; the drink's from
 * `provisions.mjs#drinkPreselect`), or null for *Nothing*. `healthOf(row)` is a food row's whole
 * Health (`rest.mjs#shortRestPreview`), drawn on the option for the line under the select.
 */
function optionsFor(rows, selectedId = null, gainOf = null, healthOf = null, manaOf = null) {
  return rows.map(row => ({
    // What the line under the drink select reads when this row is chosen (D-2177): the half and
    // the drink's own Mana, capped as the card caps it.
    mana: manaOf ? manaOf(row) : null,
    // What the line under the food select reads when this row is chosen (M1): the pick's whole
    // Health, whether it is a hot meal, and whether it is the drink too.
    health: healthOf ? healthOf(row) : null,
    hot: tierAgain(row.kind),
    both: isFood(row.kind) && isDrink(row.kind),
    name: row.name,
    value: row.itemId,
    label: row.quantity > 1
      ? `${row.name} ${game.i18n.format("AZEROTH.Rest.Quantity", { n: row.quantity })}`
      : row.name,
    // 08 §12's hot meal and feast, marked so the choice is made with the rule
    // in view rather than by remembering which row it was. A food says what its
    // own Health adds (08 §12), the number the card will print.
    tag: foodTag(row, gainOf),
    // THE FIRST CARRIED FOOD IS PRESELECTED: the point of the rest is to eat
    // and drink, and *Nothing* is the explicit abstention.
    selected: selectedId !== null && row.itemId === selectedId
  }));
}

/**
 * **A FOOD ROW'S TAG** (08 §12; D-2177, D-2178): the hot meal's *tier again* or the food's own
 * Health, then its quality as *Constitution ×N*, the multiplier the rest gives the modifier. A
 * drink row (no `gainOf`) and a row that is no food carry neither. Null where there is nothing.
 */
function foodTag(row, gainOf = null) {
  const parts = [];
  if (tierAgain(row.kind)) parts.push(game.i18n.localize("AZEROTH.Rest.TierAgainTag"));
  else if (gainOf && (row.foodHealth ?? 0) > 0 && gainOf(row) > 0) parts.push(game.i18n.format("AZEROTH.Rest.FoodTag", { n: gainOf(row) }));
  if (gainOf && isFood(row.kind) && row.foodQuality !== null && row.foodQuality !== undefined) {
    parts.push(game.i18n.format("AZEROTH.Rest.ConTag", { m: row.foodQuality }));
  }
  return parts.length ? parts.join(" \u00b7 ") : null;
}

/**
 * Open the window and wait. Resolves to `{food, drink}` ids (either may be
 * null), or null when the window was dismissed or is already open.
 *
 * @param {Actor} actor
 * @returns {Promise<{food: string|null, drink: string|null}|null>}
 */
export async function promptRest(actor) {
  const { DialogV2 } = foundry.applications.api;
  const { renderTemplate } = foundry.applications.handlebars;
  const id = restDialogId(actor);

  // A second click focuses the window that is already open rather than
  // stacking a second one over it (the roll dialog's own rule).
  const open = foundry.applications.instances?.get(id);
  if (open?.rendered) {
    open.bringToFront();
    return null;
  }

  const carried = shownProvisions(actor);
  const {sharedFeastOptions}=await import("../effects/shared-feast.mjs");
  const sharedMeals=await sharedFeastOptions(actor);
  const numbers = restNumbers(actor);
  const firstFood = carried.food[0] ?? null;
  // A shared Feast is a hot meal (`actor.shortRest`'s `foodKind: sharedMeal ? "hotMeal"`), so its
  // option carries the hot meal's whole Health for the line under the select, at the Feast's own
  // quality (its session records the rarity; D-2178), and says that quality beside the tag.
  const feastRow = o => ({ kind: "hotMeal", foodHealth: 0, foodQuality: qualityMultiplier(o.rarity ?? "common") });
  const feastTag = o => [o.tag, game.i18n.format("AZEROTH.Rest.ConTag", { m: feastRow(o).foodQuality })].filter(Boolean).join(" \u00b7 ");
  const foodOptions=[...optionsFor(carried.food, firstFood?.itemId ?? null, numbers.foodGain, numbers.healthOf, numbers.manaOf),...sharedMeals.map(o => ({ ...o, tag: feastTag(o), name: o.label, health: numbers.healthOf(feastRow(o)), hot: true, both: false }))];
  const empty = !carried.food.length && !sharedMeals.length && !carried.drink.length;
  const drinkOptions = optionsFor(carried.drink, drinkPreselect({ food: carried.food, drink: carried.drink, hasMana: numbers.hasMana }), null, null, numbers.manaOf);
  const firstDrink = drinkOptions.find(o => o.selected) ?? null;
  const content = await renderTemplate(TEMPLATE, {
    name: actor.name,
    food: foodOptions,
    // A DRINK IS NOT PRESELECTED FOR A CHARACTER WITH NO MANA while there is
    // food to rest on: the default would spend an ale on a Warrior for nothing.
    // With no food carried it is the only way to rest at all, so it is offered.
    // **AND NEVER THE DISH PRESELECTED AS THE FOOD** (the final review's M1): a dish that counts as
    // both is the drink already (`provisions.mjs#drinkPreselect`).
    drink: drinkOptions,
    // The numbers each pick returns, in the row's own note: the preselected food's whole Health,
    // which the `render` callback redraws as the food select changes.
    eatReturns: game.i18n.format("AZEROTH.Rest.EatReturns", { n: firstFood ? numbers.healthOf(firstFood) : numbers.health }),
    // The hot meal's extra is said beside a pick that does not already count it.
    hotMealReturns: sharedMeals.length||carried.food.some(r => tierAgain(r.kind))
      ? game.i18n.format("AZEROTH.Rest.HotMealReturns", { n: numbers.hotMeal })
      : null,
    hotMealHidden: Boolean(firstFood && tierAgain(firstFood.kind)),
    // A dish that counts as food and as drink says so under the food: one is eaten for both.
    bothNote: firstFood && isFood(firstFood.kind) && isDrink(firstFood.kind)
      ? game.i18n.format("AZEROTH.Rest.DishIsDrink", { name: firstFood.name })
      : "",
    // The preselected drink's whole Mana, the half and its own (D-2177); the `render` callback
    // redraws it as the drink select changes.
    drinkReturns: numbers.hasMana
      ? game.i18n.format("AZEROTH.Rest.DrinkReturns", {
        n: firstDrink?.mana ?? (firstFood && isFood(firstFood.kind) && isDrink(firstFood.kind) ? numbers.manaOf(firstFood) : numbers.mana)
      })
      : game.i18n.localize("AZEROTH.Use.NoMana"),
    focus: numbers.focus,
    // The window opens saying why it cannot be pressed, where it cannot.
    reason: empty ? game.i18n.format("AZEROTH.Rest.NeedsProvision", { name: actor.name }) : ""
  });

  return DialogV2.wait({
    id,
    classes: ["azeroth", "azeroth-roll-dialog", "azeroth-rest"],
    window: { title: game.i18n.localize("AZEROTH.Sheet.ShortRest"), icon: "fa-solid fa-campground" },
    position: { width: 420 },
    content,
    rejectClose: false,
    render: (event, dialog) => {
      const form = dialog.element.querySelector("form");
      // Core's own footer button: DialogV2's button config has no live
      // `disabled`, so the greying is done here on the rendered element.
      const button = dialog.element.querySelector('button[data-action="rest"]');
      const line = form?.querySelector("[data-rest-reason]");
      const eatLine = form?.querySelector("[data-rest-eat]");
      const hotLine = form?.querySelector("[data-rest-hot]");
      const bothLine = form?.querySelector("[data-rest-both]");
      const drinkLine = form?.querySelector("[data-rest-drink]");
      const update = () => {
        // **THE FOOD'S LINE FOLLOWS THE FOOD PICKED** (the final review's M1): the option carries
        // its whole Health (`shortRestPreview`), whether it is a hot meal, and whether it is the
        // drink too. Text and `hidden` only; nothing is written to `options` (D-731).
        const chosen = form?.elements.food?.selectedOptions?.[0] ?? null;
        const data = chosen?.value ? chosen.dataset : null;
        if (eatLine) eatLine.textContent = game.i18n.format("AZEROTH.Rest.EatReturns", { n: data?.health !== undefined && data?.health !== "" ? Number(data.health) : numbers.health });
        if (hotLine) hotLine.hidden = data?.hot === "true";
        if (bothLine) bothLine.textContent = data?.both === "true" ? game.i18n.format("AZEROTH.Rest.DishIsDrink", { name: data.name ?? "" }) : "";
        // THE DRINK'S LINE FOLLOWS THE DRINK PICKED (D-2177): the half and the drink's own Mana.
        const sip = form?.elements.drink?.selectedOptions?.[0] ?? null;
        // With no drink picked, a dish that counts as both is the drink (D-1963), and its Mana is read.
        const dishMana = data?.both === "true" && data.mana !== undefined && data.mana !== "" ? Number(data.mana) : null;
        const sipMana = sip?.value && sip.dataset.mana !== undefined && sip.dataset.mana !== "" ? Number(sip.dataset.mana) : (dishMana ?? numbers.mana);
        if (drinkLine && numbers.hasMana) drinkLine.textContent = game.i18n.format("AZEROTH.Rest.DrinkReturns", { n: sipMana });
        // Undeath's rung at 5 needs no food (the F1 review's note): the rest may be taken with
        // nothing chosen, and a drink is still what returns Mana.
        const picked = Boolean(form?.elements.food?.value) || Boolean(form?.elements.drink?.value) || actor.system?.needsNoFood === true;
        if (button) button.disabled = !picked;
        // A REFUSAL IS SAID IN WORDS, never by the grey alone: nothing carried
        // is a different problem from nothing chosen.
        if (line) {
          line.textContent = picked
            ? ""
            : (empty
              ? game.i18n.format("AZEROTH.Rest.NeedsProvision", { name: actor.name })
              : game.i18n.localize("AZEROTH.Rest.PickOne"));
        }
      };
      // The selects carry no `data-action` - DialogV2 has no actions map, and
      // an action fires on click alone.
      form?.addEventListener("change", update);
      update();
    },
    buttons: [{
      action: "rest",
      label: "AZEROTH.Rest.Rest",
      icon: "fa-solid fa-campground",
      default: true,
      // ALWAYS an object: a callback that returns null falls through to the
      // button's own action (`DialogV2#_onClickButton`, 14.367), and the caller
      // would then be handed the string "rest".
      callback: (clicked, target) => {
        const food=target.form.elements.food?.value||null;
        if(food?.startsWith("feast:")){const value=food.slice(6),split=value.lastIndexOf(":");return {food:null,drink:target.form.elements.drink?.value||null,feast:{payerUuid:value.slice(0,split),sessionId:value.slice(split+1)}};}
        return {food,drink:target.form.elements.drink?.value||null};
      }
    }]
  });
}

/**
 * The sheet's Short Rest: ask what is eaten and drunk, then rest.
 *
 * A dismissed window rests not at all - the rest is not taken until the picks
 * are made - and `AzerothActor#shortRest` re-checks both of them at its own
 * door, because a window is a record of a moment.
 */
export async function shortRestWithDialog(actor) {
  if (!actor) return null;
  // **A SAN'LAYN IS ASKED FOR BLOOD, AND FOR NOTHING ELSE** (02 §5; D-1141). Before the
  // exemption below: a San'layn Death Knight still needs its blood (D-1142).
  if (actor.system?.bloodFed === true) return bloodRestWithDialog(actor, "short");
  // **A CHARACTER WHO DOES NOT EAT OR DRINK IS ASKED FOR NEITHER** (the lead: *"They do
  // recover health but do not have to eat or drink."*; D-946): the Death Knight, the
  // Forsaken and the Risen rest at once, and the card says why nothing was eaten.
  if (actor.system?.needsNoFood === true && actor.system?.needsNoDrink === true) return actor.shortRest({});
  const picks = await promptRest(actor);
  if (!picks) return null;
  return actor.shortRest(picks);
}

/**
 * **THE SHEET'S LONG REST** (02 §5; the plan's A.6 item 2, *for a blood-fed character, it opens
 * the dialog in long mode first, asking for `bloodLongRest` units*; D-1144). Anybody else rests at
 * once, exactly as the sheet's button always did.
 *
 * @param {Actor} actor
 */
export async function longRestWithDialog(actor) {
  if (!actor) return null;
  if (actor.system?.bloodFed === true) return bloodRestWithDialog(actor, "long");
  return actor.longRest();
}

/** The `bloodLongRest` world setting, or the rule's default where it cannot be read. */
function bloodLongRestSetting() {
  try { return game.settings.get("azeroth-rpg", "bloodLongRest"); } catch { return undefined; }
}

/**
 * **A SAN'LAYN'S REST, BOTH MODES** (02 §5, *Your hunger.*; D-1141 to D-1144). Where the feedings
 * since the last rest already cover it, or the GM's setting asks for none, the rest is taken at
 * once (the plan's F4: *the race's rest door counts it before asking for vials*); otherwise the
 * window asks, and the door re-judges what it is handed.
 *
 * @param {Actor} actor
 * @param {"short"|"long"} kind
 */
export async function bloodRestWithDialog(actor, kind = "short") {
  if (!actor) return null;
  const door = picks => (kind === "long" ? actor.longRest(picks) : actor.shortRest(picks));
  const needed = bloodNeeded(kind, kind === "long" ? bloodLongRestSetting() : 1);
  const since = Math.max(0, Number(actor.bloodSinceRest) || 0);
  if (needed === 0 || since >= needed) return door({});
  const picks = await promptBloodRest(actor, kind, { needed, since });
  if (!picks) return null;
  return door(picks);
}

/**
 * Open the San'layn's window and wait. Resolves to the door's picks - `{blood, fresh}` - or null
 * where it was dismissed or is already open.
 *
 * @param {Actor} actor
 * @param {"short"|"long"} kind
 * @param {{needed: number, since: number}} o
 */
export async function promptBloodRest(actor, kind, { needed, since }) {
  const { DialogV2 } = foundry.applications.api;
  const { renderTemplate } = foundry.applications.handlebars;
  const id = `${restDialogId(actor)}-blood-${kind}`;
  const open = foundry.applications.instances?.get(id);
  if (open?.rendered) {
    open.bringToFront();
    return null;
  }
  const short = kind !== "long";
  const carried = shownProvisions(actor).blood;
  // What the rest returns once its blood is met, worked out through the pure rule (D-1141).
  const s = actor.system ?? {};
  const base = { health: s.health, conMod: s.abilities?.con?.own?.mod ?? s.abilities?.con?.mod ?? 0, tier: s.tier ?? 1, fatigue: s.fatigue ?? 0, pools: actor.poolSnapshot?.() ?? [] };
  const r = short ? shortRest({ ...base, bloodFed: true, blood: true }) : longRest({ ...base });
  const health = r.gains.find(g => g.kind === "health")?.amount ?? 0;
  const power = r.gains.filter(g => g.kind === "pool").reduce((n, g) => n + g.amount, 0);
  const vials = carried.map((row, i) => ({
    value: row.itemId,
    quantity: row.quantity,
    label: row.quantity > 1 ? `${row.name} ${game.i18n.format("AZEROTH.Rest.Quantity", { n: row.quantity })}` : row.name,
    // Short: the first vial carried is preselected. Long: every vial is ticked, and the door
    // drinks only what the rest still needs.
    selected: short ? i === 0 : true
  }));
  const content = await renderTemplate(BLOOD_TEMPLATE, {
    id: actor.id,
    mode: kind,
    short,
    needed,
    vials,
    needLine: game.i18n.format(short ? "AZEROTH.Rest.BloodNeedShort" : "AZEROTH.Rest.BloodNeedLong", { name: actor.name, n: needed }),
    sinceLine: since > 0 ? game.i18n.format("AZEROTH.Rest.BloodSinceNote", { n: since }) : null,
    returns: game.i18n.format("AZEROTH.Rest.BloodReturns", { health, power }),
    reason: ""
  });
  const unitsFrom = form => {
    if (!form) return { fresh: 0, vials: 0 };
    const fresh = short ? (form.elements.fresh?.checked ? 1 : 0) : Math.max(0, Math.trunc(Number(form.elements.fresh?.value)) || 0);
    const picked = short
      ? (form.elements.blood?.value ? [{ quantity: carried.find(c => c.itemId === form.elements.blood.value)?.quantity ?? 1 }] : [])
      : [...form.querySelectorAll("[data-blood-vial]")].filter(el => el.checked).map(el => ({ quantity: Number(el.dataset.units) || 1 }));
    return { fresh, vials: vialUnits(picked) };
  };
  return DialogV2.wait({
    id,
    classes: ["azeroth", "azeroth-roll-dialog", "azeroth-rest", "azeroth-rest-blood"],
    window: { title: game.i18n.localize(short ? "AZEROTH.Sheet.ShortRest" : "AZEROTH.Sheet.LongRest"), icon: short ? "fa-solid fa-campground" : "fa-solid fa-bed" },
    position: { width: 440 },
    content,
    rejectClose: false,
    render: (event, dialog) => {
      const form = dialog.element.querySelector("form");
      const button = dialog.element.querySelector('button[data-action="rest"]');
      const line = form?.querySelector("[data-rest-reason]");
      const update = () => {
        const { fresh, vials: units } = unitsFrom(form);
        const plan = bloodRestPlan({ needed, sinceRest: since, fresh, vials: units });
        // A SHORT REST WITHOUT ITS UNIT IS REFUSED, AS A MEAL-LESS ONE IS; A LONG REST NEVER IS.
        // Either way the reason is said in words, never by the grey alone.
        if (button) button.disabled = short && !plan.met;
        if (line) {
          line.textContent = plan.met
            ? ""
            : (short
              ? game.i18n.format("AZEROTH.Rest.NeedsBlood", { name: actor.name })
              : game.i18n.format("AZEROTH.Rest.BloodShortLong", { n: needed - Math.min(needed, since + fresh + units) }));
        }
      };
      form?.addEventListener("change", update);
      form?.addEventListener("input", update);
      update();
    },
    buttons: [{
      action: "rest",
      label: "AZEROTH.Rest.Rest",
      icon: short ? "fa-solid fa-campground" : "fa-solid fa-bed",
      default: true,
      // ALWAYS an object (D-733's note on `DialogV2#_onClickButton`).
      callback: (clicked, target) => {
        const form = target.form;
        if (short) return { blood: form.elements.blood?.value || null, fresh: form.elements.fresh?.checked === true };
        return {
          blood: [...form.querySelectorAll("[data-blood-vial]")].filter(el => el.checked).map(el => el.value),
          fresh: Math.max(0, Math.trunc(Number(form.elements.fresh?.value)) || 0)
        };
      }
    }]
  });
}
