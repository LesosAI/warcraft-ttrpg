/**
 * The auction house: the GM's stock window, the shared window, and a sale made through both.
 *
 * `documents/auction.test.mjs` holds the sale's steps over a stubbed world. What it cannot see is whether
 * the live pack index gives a stock at all, whether a player may read a lot, whether the real controls
 * reach the doors, and whether core refuses what the doors count on it to refuse. A player's part is
 * handed to the handler as that player, as `quench-phase21.mjs` does: Quench runs as the one GM.
 */

import { PACK_FOR, cleanup, fromPack, makeCharacter, settle, warnings } from "./fixtures.mjs";
import { checkText } from "./geometry.mjs";
import { RecordingSounder } from "./ui-sound-recorder.mjs";
import { AUCTION_QUERY, auctionQueryHandler } from "../documents/auction.mjs";
import { AzerothAuctionSetup } from "../applications/auction-setup.mjs";
import { openAuctionHouse } from "../applications/auction-house.mjs";
import { AUCTION_FLAG, PAID_FLAG } from "../rules/auction.mjs";
import { coins } from "../helpers/coins.mjs";
import { UI_SOUNDS_SETTING } from "../helpers/ui-sound.mjs";
import { AUCTION_SETTING, auctionHouse, setAuctionHouse } from "../settings.mjs";

const NS = "azeroth-rpg";
const pause = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, what, ms = 20000) => {
  const t0 = Date.now();
  let value = await fn();
  while (!value) {
    if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what}`);
    await pause(30);
    value = await fn();
  }
  return value;
};

/** A draw that walks a fixed sequence, so a stock is the same every run. */
function stepping(values) {
  let i = 0;
  return () => values[i++ % values.length];
}

export function auctionBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe("The auction house", function () {
    this.timeout(180000);
    const sounds = new RecordingSounder();
    const kept = {};
    let player = null;
    let stranger = null;
    let mira = null;
    let setup = null;

    const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));
    const win = () => foundry.applications.instances.get("azeroth-auction-house") ?? null;
    const lotsOf = () => auctionHouse()?.lots ?? [];
    const lotBy = id => lotsOf().find(l => l.id === id);
    const forSale = () => lotsOf().filter(l => !l.sold && !l.sale);
    const row = id => win()?.element.querySelector(`[data-lot-id="${id}"]`);
    const text = node => (node?.textContent ?? "").replace(/\s+/g, " ").trim();
    const cards = kind => game.messages.filter(m => m.flags?.[NS]?.kind === kind);
    const as = (user, action, what = {}) => auctionQueryHandler({ auctionId: auctionHouse()?.id, ...what, action }, { user });
    const refusal = async fn => { try { await fn(); return null; } catch (err) { return err.message; } };
    const purse = async copper => mira.update({ "system.coin": copper });

    /** Press a control on a lot's row, once it stands and is on. */
    async function press(id, action) {
      const button = await until(() => {
        const el = row(id)?.querySelector(`[data-action="${action}"]`);
        return el && !el.disabled ? el : null;
      }, `${action} on the row`);
      button.click();
    }

    before(async function () {
      this.timeout(300000);
      kept.house = game.settings.get(NS, AUCTION_SETTING) ?? null;
      kept.sounds = game.settings.get(NS, UI_SOUNDS_SETTING);
      await game.settings.set(NS, UI_SOUNDS_SETTING, true);
      kept.sounder = game.system.azeroth.sounds.setSounder(sounds);
      if (auctionHouse()) await setAuctionHouse(null, "close");
      player = await User.create({ name: "ZZ Auction Bidder", role: CONST.USER_ROLES.PLAYER });
      stranger = await User.create({ name: "ZZ Auction Bystander", role: CONST.USER_ROLES.PLAYER });
      mira = await makeCharacter({ name: "ZZ Auction Mira" });
      await mira.update({ ownership: { [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } });
      await player.update({ character: mira.id });
    });

    after(async function () {
      this.timeout(180000);
      await setup?.close();
      const ids = lotsOf().map(l => l.id).filter(id => game.items.has(id));
      await setAuctionHouse(null, "close");
      if (ids.length) await Item.deleteDocuments(ids);
      await win()?.close();
      if (kept.house) await setAuctionHouse(kept.house, "act");
      const said = [...cards("auctionOpen"), ...cards("auctionSold")].map(m => m.id);
      if (said.length) await ChatMessage.deleteDocuments(said);
      if (!kept.house) for (const f of game.folders.filter(d => d.type === "Item" && d.getFlag(NS, AUCTION_FLAG))) await f.delete();
      game.system.azeroth.sounds.setSounder(kept.sounder);
      await game.settings.set(NS, UI_SOUNDS_SETTING, kept.sounds);
      await cleanup();
      for (const user of [player, stranger]) await user?.delete();
    });

    /* -------------------------------------------- */

    it("draws a priced stock off the live packs, with nothing in it that no auction sells", async function () {
      setup = new AzerothAuctionSetup({ random: stepping([0.41, 0.13, 0.77, 0.29, 0.93, 0.05, 0.61, 0.52, 0.36, 0.84, 0.19]) });
      await setup.setState({ place: "goblin", tier: 3, size: 40, epic: true });
      const lots = await setup.roll();
      assert.lengthOf(lots, 40);
      for (const lot of lots) {
        assert.isAbove(lot.price, 0, `${lot.name} has no price`);
        assert.include(["common", "uncommon", "rare", "epic"], lot.rarity, `${lot.name} is ${lot.rarity}`);
      }
      await setup.setState({ tier: 1, size: 12, epic: false, lots: [] });
      assert.notInclude((await setup.roll()).map(l => l.rarity), "epic", "an Epic was drawn with the box unticked");
    });

    it("draws an Epic where only Epics are asked for by hand, and refuses what no auction sells in words", async function () {
      const pack = game.packs.get(`${NS}.weapons`);
      const index = await pack.getIndex({ fields: ["system.rarity"] });
      const legendary = await pack.getDocument(index.find(e => e.system?.rarity === "legendary")._id);
      const epic = await pack.getDocument(index.find(e => e.system?.rarity === "epic")._id);
      const before = setup.state.lots.length;
      let said = await warnings(() => setup.addItem(legendary));
      assert.deepEqual(said, [t("AZEROTH.Auction.NotSold.Legendary", { name: legendary.name })]);
      said = await warnings(() => setup.addItem(epic));
      assert.deepEqual(said, [t("AZEROTH.Auction.NotSold.Epic", { name: epic.name })]);
      assert.lengthOf(setup.state.lots, before);
      await setup.setState({ epic: true });
      assert.isTrue(await setup.addItem(epic));
      await setup.setState({ epic: false, lots: setup.state.lots.slice(0, before) });
    });

    it("draws the stock window with every control answered and every line legible", async function () {
      await setup.render({ force: true });
      await until(() => setup.rendered && setup.element.querySelectorAll(".azeroth-auction-lots li[data-index]").length === 12, "the rows");
      await settle();
      const findings = checkText(setup.element);
      assert.deepEqual(findings, [], findings.map(f => `${f.kind} ${f.detail}`).join("; "));
      for (const el of setup.element.querySelectorAll(".azeroth-generator-frame [data-action]")) {
        assert.isFunction(setup.options.actions?.[el.dataset.action], `${el.dataset.action} has no handler`);
      }
      // Lock one and press Roll: it is the one that stays.
      setup.element.querySelector('[data-index="0"] [data-action="auctionLock"]').click();
      await until(() => setup.state.lots[0].locked, "the lock");
      const locked = setup.state.lots[0].name;
      setup.element.querySelector('[data-action="auctionRoll"]').click();
      await until(() => setup.state.lots.length === 12 && setup.state.lots.slice(1).every(l => !l.locked) && setup.state.lots[0].name === locked, "the new stock");
    });

    it("holds the house shut while a lot has no price, and takes one typed as it is printed", async function () {
      const input = setup.element.querySelector("[data-auction=price]");
      const index = Number(input.dataset.index);
      input.value = "";
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await until(() => setup.element.querySelector('button[type="submit"]').disabled, "Open to go off");
      const again = setup.element.querySelector(`[data-auction=price][data-index="${index}"]`);
      again.value = "1s 20c";
      again.dispatchEvent(new Event("change", { bubbles: true }));
      await until(() => setup.state.lots[index].price === 120 && !setup.element.querySelector('button[type="submit"]').disabled, "Open to come back");
    });

    it("opens to the players: a readable Item for each lot, one card, the window raised and heard", async function () {
      sounds.take();
      setup.element.querySelector('button[type="submit"]').click();
      await until(() => auctionHouse() && !setup.rendered, "the house to open");
      await until(() => win()?.rendered && win().element.querySelectorAll("[data-lot-id]").length === 12, "the window");
      for (const lot of lotsOf()) {
        const item = game.items.get(lot.id);
        assert.ok(item, `${lot.name} has no Item`);
        assert.isTrue(item.testUserPermission(stranger, "OBSERVER"), `a player may not read ${lot.name}`);
        assert.equal(item.getFlag(NS, "unidentified") ?? false, false, `${lot.name} came up unidentified`);
      }
      assert.lengthOf(cards("auctionOpen"), 1);
      assert.notInclude(JSON.stringify(auctionHouse()), "\"system\"", "the setting carries item data");
      await until(() => sounds.keys.includes("auction-open"), "the window's sound");
      await settle();
      const findings = checkText(win().element);
      assert.deepEqual(findings, [], findings.map(f => `${f.kind} ${f.detail}`).join("; "));
      for (const el of win().element.querySelectorAll(".azeroth-generator-frame [data-action]")) {
        assert.isFunction(win().options.actions?.[el.dataset.action], `${el.dataset.action} has no handler`);
      }
    });

    it("narrows the list as a name is typed, and keeps the caret's own box", async function () {
      const box = win().element.querySelector("#azeroth-auction-search");
      const name = lotsOf()[0].name;
      box.value = name;
      box.dispatchEvent(new Event("input", { bubbles: true }));
      const shown = [...win().element.querySelectorAll("[data-lot-id]")].filter(li => li.offsetParent);
      assert.isAbove(shown.length, 0);
      assert.isTrue(shown.every(li => li.dataset.lotName.includes(name)));
      assert.strictEqual(win().element.querySelector("#azeroth-auction-search"), box, "typing redrew the box");
      box.value = "zzzz nothing";
      box.dispatchEvent(new Event("input", { bubbles: true }));
      assert.ok(win().element.querySelector(".azeroth-auction-none").offsetParent, "an empty list says nothing");
      box.value = "";
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });

    it("refuses a player the GM's acts, and a player with no character an ask", async function () {
      const lot = forSale()[0];
      assert.isFunction(CONFIG.queries[AUCTION_QUERY]);
      for (const action of ["open", "close", "sell", "reprice", "remove", "resolve", "decline"]) {
        assert.equal(await refusal(() => as(player, action, { lotId: lot.id })), t("AZEROTH.Auction.Refuse.NotGM"), action);
      }
      // A world that has been used holds characters everybody owns, and a player with none assigned buys with
      // one of those (`characterFor`): this player owns nothing for as long as it takes to ask.
      const proto = CONFIG.Actor.documentClass.prototype;
      const owns = proto.testUserPermission;
      proto.testUserPermission = function (user, ...rest) { return user?.id === stranger.id ? false : owns.call(this, user, ...rest); };
      try {
        assert.equal(await refusal(() => as(stranger, "ask", { lotId: lot.id, seen: lot.price })), t("AZEROTH.Auction.Refuse.NoCharacter"));
      } finally {
        delete proto.testUserPermission;
      }
      assert.strictEqual(proto.testUserPermission, owns, "the actors' own test was not put back");
      assert.lengthOf(auctionHouse().requests, 0, "a refused ask was written down");
      await purse(lot.price - 1);
      assert.equal(await refusal(() => as(player, "ask", { lotId: lot.id, seen: lot.price })),
        t("AZEROTH.Auction.Refuse.TooDear", { name: lot.name, who: mira.name }));
    });

    it("keeps a lot off a sheet: a player reads it and cannot take it", async function () {
      const lot = forSale()[0];
      const said = await warnings(async () => {
        const out = await mira.createEmbeddedDocuments("Item", [game.items.get(lot.id).toObject()]);
        assert.lengthOf(out.filter(Boolean), 0, "a lot was taken for nothing");
      });
      assert.include(said, t("AZEROTH.Auction.UpForSale", { name: lot.name }));
    });

    it("sells to a player who asked, off the GM's own row: one item, the coin once, one card", async function () {
      const lot = forSale()[0];
      await purse(lot.price + 7);
      await as(player, "ask", { lotId: lot.id, seen: lot.price });
      await until(() => text(row(lot.id)).includes(mira.name), "the request on the row");
      const held = mira.items.size;
      await press(lot.id, "auctionConfirm");
      await until(() => lotBy(lot.id).sold && !game.items.has(lot.id), "the sale");
      assert.equal(mira.items.size, held + 1);
      assert.equal(mira.system.coin, 7);
      assert.equal(mira.getFlag(NS, PAID_FLAG), lotBy(lot.id).sold.saleId);
      assert.isUndefined(mira.items.contents.at(-1).getFlag(NS, AUCTION_FLAG), "the bought thing is still marked as a lot");
      const card = await until(() => cards("auctionSold").at(-1), "the card");
      assert.include(card.content, mira.name);
      await until(() => text(row(lot.id)).includes(t("AZEROTH.Auction.State.Sold", { name: mira.name, coins: coins(lot.price) })), "the row to say it is sold");
    });

    it("does one sale once, however often it is asked for", async function () {
      const lot = forSale()[0];
      await purse(lot.price * 3);
      const what = { lotId: lot.id, actorUuid: mira.uuid, price: lot.price, saleId: foundry.utils.randomID(), itemId: foundry.utils.randomID() };
      const held = mira.items.size;
      await Promise.all([as(game.user, "sell", what), as(game.user, "sell", what)]);
      assert.equal(mira.items.size, held + 1);
      assert.equal(mira.system.coin, lot.price * 2);
    });

    it("shows a request made at an old price beside the new one, and sells at the new one", async function () {
      const lot = forSale()[0];
      await purse(lot.price * 4);
      await as(player, "ask", { lotId: lot.id, seen: lot.price });
      const input = await until(() => row(lot.id)?.querySelector("[data-price-of]"), "the price box");
      input.value = String(lot.price * 2);
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await until(() => lotBy(lot.id).price === lot.price * 2, "the new price");
      const request = await until(() => row(lot.id)?.querySelector(".azeroth-auction-who"), "the request");
      assert.include(text(request), coins(lot.price));
      assert.include(text(request), coins(lot.price * 2));
      await press(lot.id, "auctionConfirm");
      await until(() => lotBy(lot.id).sold, "the sale");
      assert.equal(mira.system.coin, lot.price * 2);
    });

    it("turns a request down, and takes a lot off the list with its Item", async function () {
      const lot = forSale()[0];
      await purse(lot.price);
      await as(player, "ask", { lotId: lot.id, seen: lot.price });
      await press(lot.id, "auctionDecline");
      await until(() => !auctionHouse().requests.length, "the request to go");
      assert.isNull(lotBy(lot.id).sold);
      await press(lot.id, "auctionRemove");
      await until(() => !lotBy(lot.id) && !game.items.has(lot.id), "the lot to go");
    });

    it("asks the GM about a sale that stopped halfway, and puts the thing back", async function () {
      const lot = forSale()[0];
      await purse(lot.price);
      const itemId = foundry.utils.randomID();
      const [given] = await mira.createEmbeddedDocuments("Item", [{ ...(await fromPack(PACK_FOR.equipment, "Torch")).toObject(), _id: itemId }], { keepId: true });
      const house = auctionHouse();
      house.lots.find(l => l.id === lot.id).sale = { saleId: "zzStalledSale001", itemId, actorUuid: mira.uuid, actorName: mira.name, price: lot.price };
      await setAuctionHouse(house, "act");
      assert.equal(await refusal(() => as(game.user, "close")), t("AZEROTH.Auction.Refuse.Selling"));
      await press(lot.id, "auctionUndoSale");
      await until(() => !lotBy(lot.id).sale, "the claim to go");
      assert.isFalse(mira.items.has(given.id));
      assert.equal(mira.system.coin, lot.price);
    });

    it("puts new stock up and keeps the sold on the list, then closes with nothing left behind", async function () {
      const sold = lotsOf().filter(l => l.sold).length;
      const old = forSale().map(l => l.id);
      setup = new AzerothAuctionSetup({ random: stepping([0.37, 0.71, 0.08, 0.55, 0.92, 0.24]) });
      await setup.setState({ place: "frontier", tier: 1, size: 12, epic: false });
      await setup.roll();
      assert.isTrue((await setup.open()).ok);
      assert.lengthOf(lotsOf().filter(l => l.sold), sold);
      await until(() => old.every(id => !game.items.has(id)), "the old lots to go");
      const ids = forSale().map(l => l.id);
      assert.lengthOf(ids, 12);
      await openAuctionHouse();
      sounds.take();
      // Pressed, as the GM does it: the window's sound answers a press and nothing else.
      win().element.querySelector('[data-action="auctionClose"]').click();
      const yes = await until(() => [...document.querySelectorAll('dialog.azeroth-roll-dialog [data-action="yes"], .application.azeroth-roll-dialog [data-action="yes"]')]
        .find(b => b.closest(".application, dialog").textContent.includes(t("AZEROTH.Auction.CloseAsk"))), "the question before it closes");
      yes.click();
      await until(() => !auctionHouse() && !win()?.rendered, "the house to close");
      await until(() => ids.every(id => !game.items.has(id)), "the lots to go");
      assert.isTrue(ids.every(id => !game.items.has(id)), "a lot was left behind");
      // Core calls a window closed while it still fades, and the sound comes after the fade.
      await until(() => sounds.keys.includes("auction-close"), "the closing sound");
    });
  });
}
