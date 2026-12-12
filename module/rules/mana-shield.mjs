/** 07, Mana Shield: spend Mana one-for-one before damage reaches Health.
 * The caller supplies damage remaining at the Health boundary and the actual
 * casting pool. No selection, payment, document mutation or upkeep here.
 *
 * **AND 04's MANA SHIELD AT RANK 2** (the class talent audit, D-1890: *every 2 damage it
 * takes costs you 1 Mana, rounded up*): `ratio` is the damage one Mana takes - 1 by 07, 2 with
 * the talent - so the Mana due is the damage over the ratio, rounded up. A pool that cannot pay
 * it all takes what it can (`mana * ratio` damage) and the shield ends, as 07 says.
 *
 * **AND 07's PRISMATIC SHIELD** (D-2237: *Damage you take comes off your Mana instead of your
 * Health, one point for one, damage of the named school costs 1 Mana for every 2 damage*): `named`
 * is the share of the damage that is of the school named at the cast (`named-school.mjs#namedShare`),
 * costing 1 Mana for every 2, ROUNDED UP (MY READING, for the lead: the book gives no rounding, and
 * rounding up never charges less than 07's rate). Where the pool is short the named share is paid
 * first, since it takes the most damage a point (MY READING), and the shield ends. */
export function manaShieldDamage({damage,mana,ratio=1,named=0}={}) {
  if(!Number.isSafeInteger(damage)||damage<0||!Number.isSafeInteger(mana)||mana<0)return null;
  const r=Number.isSafeInteger(ratio)&&ratio>=1?ratio:1;
  const n=Number.isSafeInteger(named)&&named>0?Math.min(named,damage):0;
  if(n===0){
    const due=Math.ceil(damage/r);
    const absorbed=Math.min(damage,mana*r);
    const spent=Math.min(mana,Math.ceil(absorbed/r));
    return {spent,mana:mana-spent,absorbed,damage:damage-absorbed,ends:due>mana};
  }
  const other=damage-n;
  const due=Math.ceil(n/2)+Math.ceil(other/r);
  const namedPaid=Math.min(mana,Math.ceil(n/2));
  const namedAbsorbed=Math.min(n,namedPaid*2);
  const rest=mana-namedPaid;
  const otherAbsorbed=Math.min(other,rest*r);
  const otherPaid=Math.min(rest,Math.ceil(otherAbsorbed/r));
  const spent=namedPaid+otherPaid,absorbed=namedAbsorbed+otherAbsorbed;
  return {spent,mana:mana-spent,absorbed,damage:damage-absorbed,ends:due>mana};
}

/** The Sustains that take damage off Mana: 07's Mana Shield and Prismatic Shield (D-2237). */
export const MANA_SHIELD_SPELLS=Object.freeze(['mana-shield','prismatic-shield']);

/** Whether a Sustain entry is one of them (an entry written before identifiers by its name). */
export function isManaShieldEntry(entry){
  return Boolean(entry)&&(MANA_SHIELD_SPELLS.includes(entry.identifier)||(entry.identifier==null&&entry.name==='Mana Shield'));
}

/** Plan against the exact Sustain and casting pool, never the first Mana
 * pool on a multiclass character. Pending transfers cannot provide defense. */
export function manaShieldPlan({entry,pools,damage,ratio=1,named=0}={}) {
  const fail=reason=>({ok:false,reason});
  if(!isManaShieldEntry(entry)
    || typeof entry.cast!=='string' || !entry.cast.trim())return fail('cast');
  if(entry.sustainTransfer!=null)return fail('transfer');
  if(!Object.hasOwn(entry,'itemId') || !Array.isArray(pools))return fail('pool');
  const matches=pools.filter(pool=>pool.kind==='power'&&pool.itemId===entry.itemId
    && (pool.name==='mana'||(pool.itemId===null&&pool.name==null)));
  if(matches.length!==1)return fail('pool');
  const n=Number.isSafeInteger(named)&&named>0?named:0;
  const pool=matches[0],result=manaShieldDamage({damage,mana:pool.value,ratio,named:n});
  if(!result)return fail('values');
  return {ok:true,cast:entry.cast,...result,ratio:Number.isSafeInteger(ratio)&&ratio>=1?ratio:1,named:n,pool:{itemId:pool.itemId,kind:'power',value:result.mana},
    expected:{entry:structuredClone(entry),pool:structuredClone(pool)}};
}
