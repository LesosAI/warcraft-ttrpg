/** Exact 08 §13 identities. Unnamed ranges, fuses and DCs stay unnamed. */
export const EXPLOSIVES=Object.freeze({
  "flash-powder":Object.freeze({condition:"blinded",resist:{resilience:"reflex",dc:12},nextTurn:true}),
  "concussion-charge":Object.freeze({condition:"stunned",resist:{resilience:"reflex",dc:17}}),
  "dynamite":Object.freeze({}),
  "blasting-charge":Object.freeze({placed:true,radius:10}),
  "incendiary-flask":Object.freeze({repeat:3}),
  "frost-grenade":Object.freeze({condition:"slowed"}),
  "sappers-satchel":Object.freeze({action:"full",placed:true,radius:15}),
  "thermite-stick":Object.freeze({metal:true}),
  "goblin-land-mine":Object.freeze({mine:true}),
  "smoke-bomb":Object.freeze({smoke:true}),
  // 08 §13's Engineering charges (D-1919, D-1945): *placed and fused*, the Blasting charge's own shape.
  "small-seaforium-charge":Object.freeze({placed:true,radius:10}),
  "large-seaforium-charge":Object.freeze({placed:true,radius:10}),
  "powerful-seaforium-charge":Object.freeze({placed:true,radius:15}),
  "the-big-one":Object.freeze({placed:true,radius:20}),
  // 08 §18's learned bombs, nets and bolas (0.23.0). `damage` is a blow the Test does not stop; `lasting` a
  // condition that ends as the condition itself says, so no duration is asked of the GM.
  "caltrop-bomb":Object.freeze({condition:"slowed"}),
  "snap-flash":Object.freeze({condition:"blinded",resist:{resilience:"reflex",dc:12},nextTurn:true}),
  "hide-bolas":Object.freeze({condition:"prone",resist:{resilience:"reflex",dc:12},lasting:true}),
  "weighted-net":Object.freeze({condition:"entangled",resist:{resilience:"reflex",dc:12},nextTurn:true}),
  "heavy-woolen-net":Object.freeze({condition:"entangled",resist:{resilience:"reflex",dc:14},nextTurn:true}),
  "flash-bomb":Object.freeze({condition:"frightened",resist:{resilience:"spirit",dc:14},nextTurn:true}),
  "mithril-shrapnel-bomb":Object.freeze({condition:"bleeding",value:2,resist:{resilience:"reflex",dc:16},damage:true,lasting:true})
});
/**
 * **A WOUND-UP SHEEP RUNS AND GOES OFF** (08 §13's Explosive Sheep: *A wound-up sheep that runs 30 feet and
 * goes off: 3 damage in 10 feet*; D-2553). The parser stamps `use.runs`, and the sheep takes the Blasting
 * charge's placed door with no fuse: the user picks the point it runs to, no farther than its run, and it
 * goes off there at once. MY READING (D-2553): the run is measured in a straight line from the user's
 * token, and a point the user has no token to measure from is refused.
 */
export function runnerRule(item){
  const use=item?.type==="gear"?item.system?.use:null;
  if(use?.kind!=="explosive"||!Number.isInteger(use.runs)||use.runs<=0)return null;
  const radius=Number(/^(\d+) ft radius$/.exec(String(use.area??""))?.[1])||null;
  return radius?Object.freeze({placed:true,radius,runs:use.runs,fuse:0}):null;
}
/**
 * A runner's rule as a card records it (`equipmentExplosive.rule`, D-2553), made valid, or null. The GM's
 * authorization and the blast card it places carry it, because a sheep's rule is read off its Use and
 * `EXPLOSIVES` has no row for it.
 */
export function runnerFromRecord(raw){
  if(!raw||typeof raw!=="object"||raw.placed!==true||raw.fuse!==0)return null;
  const radius=Number(raw.radius),runs=Number(raw.runs);
  return Number.isInteger(radius)&&radius>0&&Number.isInteger(runs)&&runs>0?Object.freeze({placed:true,radius,runs,fuse:0}):null;
}
/** Why a run to a point is refused, as a lang key, or null: too far, or not measured at all. */
export function runRefusal(feet,runs){
  if(!Number.isFinite(feet))return "AZEROTH.Explosives.RunUnmeasured";
  return feet>runs+1e-6?"AZEROTH.Explosives.RunTooFar":null;
}
export function explosiveRule(item){return item?.type==="gear"?EXPLOSIVES[item.system?.identifier]??runnerRule(item):null;}
export function explosiveAction(item,use){return explosiveRule(item)?.action??use?.action??null;}
