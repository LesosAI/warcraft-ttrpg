/** 08 Elixirs: the generic catalogue entry has not yet named its brewed school. */
export function wardingElixir(use,name,schools=[]) {
  if (!["draught","elixir"].includes(use?.kind)) return null;
  const match=/^Ward (\d+) in one named school\.?$/i.exec(String(use.note??'').trim());
  if(!match || !(Number(match[1])>0))return null;
  const named=String(name??'').trim().toLowerCase();
  return {amount:Number(match[1]),school:schools.find(s=>named===`elixir of ${s} warding`)??null,
    duration:{value:1,units:'hours'}};
}

export function wardingElixirChange(spec,school,schools=[]) {
  if(!spec||!schools.includes(school)||spec.school&&spec.school!==school)return null;
  return {key:`system.ward.${school}`,type:'upgrade',value:String(spec.amount),phase:'final'};
}
export const SUPREME_POWER_FLAG = 'supremePower';

/**
 * **SPELLPOWER IN ONE SCHOOL CHOSEN WHEN YOU DRINK IT, OF ANY AMOUNT** (08 section 12's Flask of
 * Supreme Power gives 2; Elderspring Water's rider gives 1, D-2551): the spec a chosen-school bonus
 * carries. A whole amount above 0, or nothing.
 */
export function schoolSpellpower(amount, duration = {value:1, units:'hours'}) {
  const n = Math.trunc(Number(amount));
  if (!Number.isFinite(n) || n <= 0) return null;
  return {amount:n, duration:{...duration}};
}

/** Recognizes existing held copies; one chosen-school bonus is refreshed per actor. */
export function supremePower(use) {
  if (!['draught', 'elixir'].includes(use?.kind)
    || typeof use.note !== 'string') return null;
  const note = use.note.trim();
  if (/^For one hour, gain 2 Spellpower in one school chosen when you drink it\.$/i.test(note)) return schoolSpellpower(2);
  // The Enchanter's wizard oils (08 section 13): any amount, for an hour or until a Long Rest.
  const oil = /^\+(\d+) Spellpower in one school chosen when you use it, (for one hour|until your next Long Rest)\.?$/i.exec(note);
  if (!oil) return null;
  return schoolSpellpower(oil[1], /hour/i.test(oil[2]) ? {value:1, units:'hours'} : {value:1, units:'longRest'});
}

/** The change a chosen-school spec lays, in the `final` phase, on one of the damage schools. */
export function schoolSpellpowerChange(spec, school, schools = []) {
  if (!spec || !schools.includes(school)) return null;
  return {key:`system.spellpower.${school}`, type:'add', value:String(spec.amount), phase:'final'};
}

/** The Flask's own name for the change, kept for its callers. */
export const supremePowerChange = schoolSpellpowerChange;
