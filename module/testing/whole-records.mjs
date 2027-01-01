/**
 * **A FAKE DOCUMENT THAT TAKES A WHOLE RECORD** (0.21.3). The item doors write a use's record through
 * `effects/use-receipts.mjs#writeRecord`, which is an `update` carrying core's `ForcedReplacement`. Most door tests
 * hold a fake actor whose `setFlag` REPLACES, which is what that write means, so this hands the real module a view of
 * the fake where such an update goes to `setFlag`:
 *
 *   vi.mock("./use-receipts.mjs", async real => (await import("../testing/whole-records.mjs")).throughSetFlag(await real()));
 *
 * A fake whose `setFlag` merges, as core's does, must NOT use it: `effects/use-receipts.test.mjs` is the one that
 * proves the merge is gone, against the real module.
 */
const NS = "azeroth-rpg", PREFIX = `flags.${NS}.`;
const WHOLE = Symbol("whole");
const operators = { ForcedReplacement: { create: value => ({ [WHOLE]: value }) } };

const view = doc => new Proxy(doc, {
  get(target, key) {
    if (key === "update") return async (patch, options) => {
      const rest = {};
      for (const [path, value] of Object.entries(patch)) {
        const flag = path.startsWith(PREFIX) ? path.slice(PREFIX.length) : null;
        if (flag && !flag.includes(".")) await target.setFlag(NS, flag, value?.[WHOLE] ?? value);
        else rest[path] = value;
      }
      return Object.keys(rest).length ? target.update(rest, options) : target;
    };
    const value = Reflect.get(target, key, target);
    return typeof value === "function" ? value.bind(target) : value;
  }
});

async function withOperators(run) {
  const held = globalThis.foundry;
  globalThis.foundry = { ...held, utils: held?.utils ?? {}, data: { ...held?.data, operators } };
  const pending = run();
  globalThis.foundry = held;
  return pending;
}

export function throughSetFlag(real) {
  return { ...real,
    writeRecord: (doc, ...rest) => withOperators(() => real.writeRecord(view(doc), ...rest)),
    clearReceipt: async (actor, key, how) => {
      // The record is read and judged by the real law; its two writes run in this same turn of the loop.
      const held = globalThis.foundry;
      if (!held?.data?.operators) (globalThis.foundry ??= {}).data = { ...held?.data, operators };
      return real.clearReceipt(view(actor), key, how);
    } };
}
