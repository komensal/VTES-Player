/**
 * The slave trait (rulebook, Traits: "Some minions are identified as slaves
 * to a specified clan"). Only the Gargoyles print it, and only a handful:
 * each names the clan of the vampire it serves.
 *
 * Keyed by the printed name WITHOUT the group suffix ("Cedric (G4)" →
 * "Cedric"). Derived from the printed text of every Gargoyle in
 * `src/cards/catalog.json` ("Tremere slave", "Camarilla Tremere Slave",
 * "Sabbat Tremere antitribu Slave"); a Gargoyle that is not here prints no
 * slave trait. docs/jar-of-skin-eaters-design.md §3
 *
 * NOT built: the rulebook's other two slave clauses (cannot perform a
 * directed action without a ready member of the clan; lock to take over a
 * blocked master's combat). Only the card text that names "enslaved to"
 * reads this table.
 */
export const SLAVE_OF: Readonly<Record<string, string>> = {
  Cedric: "Tremere",
  Chalcedony: "Tremere",
  Grotesque: "Tremere",
  Porphyry: "Tremere",
  Verbruch: "Tremere",
  "Fidus, The Shrunken Beast": "Tremere",
  "Luma, Stone Beauty": "Tremere",
  Rusticus: "Tremere",
  "Saxum, Master of Slaves": "Tremere",
  "Ublo-Satha": "Tremere",
  Chaundice: "Tremere antitribu",
  Fustuk: "Tremere antitribu",
  Pugfar: "Tremere antitribu",
  "Sheela Na Gig": "Tremere antitribu",
  Tupdog: "Tremere antitribu",
};

/** The clan this minion is a slave to, or undefined. */
export function slaveOfClan(minionName: string): string | undefined {
  return SLAVE_OF[minionName.replace(/\s*\(G\d+(?:\s+ADV)?\)\s*$/, "")];
}
