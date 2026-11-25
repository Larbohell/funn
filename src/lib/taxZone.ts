/*
 * Tiltakssonen: all of Finnmark and seven municipalities in Nord-Troms, where
 * skatt på alminnelig inntekt is 18.5 % instead of 22 % (Skatteetaten,
 * "Forskuddsutskrivingen 2026"). The rate follows where the taxpayer lives;
 * someone buying a home to live in moves there, so the home's place is a fair
 * stand-in.
 *
 * Postcodes and place names come from Bring's postnummerregister (November
 * 2026), kommune numbers from Kartverket's kommuneinfo. Place names are only
 * those that exist nowhere outside the zone, plus the kommune names.
 */

/** 18.5 % in tiltakssonen, 22 % elsewhere. */
export const ZONE_DEDUCTION_RATE = 0.185;
export const DEDUCTION_RATE = 0.22;

/** Karlsøy, Lyngen, Storfjord, Kåfjord, Skjervøy, Nordreisa, Kvænangen; Finnmark is every 56xx. */
const TROMS_ZONE = new Set(['5534', '5536', '5538', '5540', '5542', '5544', '5546']);

const ZONE_POSTCODES = new Set([
  '9046', '9060', '9062', '9064', '9068', '9069', '9130', '9132', '9134', '9135', '9136', '9137',
  '9138', '9140', '9142', '9143', '9144', '9145', '9146', '9147', '9148', '9149', '9151', '9152',
  '9153', '9154', '9155', '9156', '9157', '9158', '9159', '9161', '9162', '9163', '9169', '9180',
  '9181', '9182', '9184', '9185', '9186', '9187', '9189', '9190', '9192', '9193', '9194', '9195',
  '9197', '9501', '9502', '9503', '9504', '9505', '9506', '9507', '9508', '9509', '9510', '9511',
  '9512', '9513', '9514', '9515', '9516', '9517', '9518', '9519', '9520', '9521', '9522', '9523',
  '9524', '9525', '9527', '9528', '9529', '9531', '9532', '9533', '9536', '9537', '9538', '9540',
  '9541', '9545', '9550', '9552', '9580', '9582', '9583', '9584', '9585', '9586', '9587', '9590',
  '9591', '9593', '9595', '9600', '9601', '9602', '9603', '9609', '9610', '9611', '9612', '9615',
  '9616', '9620', '9621', '9624', '9650', '9651', '9653', '9657', '9664', '9670', '9672', '9690',
  '9691', '9692', '9700', '9709', '9710', '9711', '9712', '9713', '9714', '9715', '9716', '9717',
  '9722', '9730', '9731', '9732', '9733', '9734', '9735', '9736', '9737', '9740', '9742', '9750',
  '9751', '9760', '9762', '9763', '9764', '9765', '9766', '9768', '9770', '9771', '9772', '9773',
  '9775', '9782', '9790', '9800', '9801', '9802', '9803', '9804', '9810', '9811', '9815', '9820',
  '9826', '9840', '9841', '9842', '9843', '9844', '9845', '9846', '9900', '9901', '9910', '9911',
  '9912', '9914', '9915', '9916', '9917', '9925', '9926', '9930', '9935', '9950', '9951', '9952',
  '9955', '9960', '9980', '9981', '9982', '9990', '9991',
]);

/** Upper-case, as in Bring's register. */
const ZONE_PLACES = new Set([
  'AKKARFJORD', 'AKKARVIK', 'ALTA', 'ANDSNES', 'ARNØYHAMN', 'BERGSFJORD', 'BERLEVÅG', 'BIRTAVARRE',
  'BJØRNEVATN', 'BREIVIKBOTN', 'BUGØYNES', 'BURFJORD', 'BÅTSFJORD', 'BØRSELV', 'DYFJORD', 'FORSØL',
  'FURUFLATEN', 'GAMVIK', 'GJESVÆR', 'HAKKSTABBEN', 'HAMMERFEST', 'HAMNEIDET', 'HANSNES', 'HASVIK',
  'HAVNNES', 'HAVØYSUND', 'HELLEFJORD', 'HESSENG', 'HONNINGSVÅG', 'INDRE BILLEFJORD', 'INGØY',
  'JARFJORD', 'JØKELFJORD', 'KAMØYVÆR', 'KARASJOK', 'KARLSØY', 'KAUTOKEINO', 'KIBERG', 'KIRKENES',
  'KJØLLEFJORD', 'KOKELV', 'KONGSFJORD', 'KONGSHUS', 'KORSFJORDEN', 'KUNES', 'KVALFJORD',
  'KVALSUND', 'KVIBY', 'KVÆNANGEN', 'KÅFJORD', 'KÅRHAMN', 'LAKSELV', 'LANGFJORDBOTN',
  'LANGFJORDHAMN', 'LANGFJORDNES', 'LANGSTRAND', 'LAUKSLETTA', 'LEBESBY', 'LOPPA', 'LYNGEN',
  'LYNGSEIDET', 'MAZE', 'MEHAMN', 'MÅSØY', 'NEIDEN', 'NERVEI', 'NESSEBY', 'NIKKEBY',
  'NORD-LENANGEN', 'NORDKAPP', 'NORDRE SEILAND', 'NORDREISA', 'NORDVÅGEN', 'NUVSVÅG', 'OLDERDALEN',
  'OTEREN', 'PASVIK', 'PORSANGER', 'PORSANGMOEN', 'REBBENES', 'REINFJORD', 'REPVÅG', 'REVSNESHAMN',
  'ROTSUND', 'RUSSENES', 'RYPEFJORD', 'SAMUELSBERG', 'SANDLAND', 'SANDØYBOTN', 'SARNES', 'SEGLVIK',
  'SIRMA', 'SKARSVÅG', 'SKAVNAKK', 'SKIBOTN', 'SKJERVØY', 'SKJÅNES', 'SKOGANVARRE', 'SNEFJORD',
  'SPILDRA', 'STAKKVIK', 'STORFJORD', 'STORSLETT', 'SVANVIK', 'SVARTNES', 'SVENSBY',
  'SØR-TVERRFJORD', 'SØR-VARANGER', 'SØRKJOSEN', 'SØRSTRAUMEN', 'SØRVÆR', 'TALVIK', 'TANA',
  'TUFJORD', 'TVERRELVDALEN', 'ULØYBUKT', 'VADSØ', 'VALANHAMN', 'VANNAREID', 'VANNVÅG',
  'VARANGERBOTN', 'VARDØ', 'VEIDNES', 'VESTRE JAKOBSELV', 'ÅRVIKSAND', 'ØKSFJORD', 'ØKSFJORDEN',
]);

export function inZoneKommune(kommune: string | undefined): boolean | undefined {
  if (!kommune || !/^\d{4}$/.test(kommune)) return undefined;
  return kommune.startsWith('56') || TROMS_ZONE.has(kommune);
}

/**
 * Whether the home lies in tiltakssonen, from the best clue the listing gives:
 * the kommune in its matrikkel number, then its postcode, then the place name
 * at the end of a search card's address. Unknown counts as outside.
 */
export function inTaxZone(facts: { matrikkel?: string[]; postalCode?: string; city?: string }): boolean {
  const kommune = facts.matrikkel?.[0]?.match(/^(\d{4})-/)?.[1];
  const byKommune = inZoneKommune(kommune);
  if (byKommune !== undefined) return byKommune;
  const pc = facts.postalCode?.trim();
  if (pc && /^\d{4}$/.test(pc)) return ZONE_POSTCODES.has(pc);
  const place = facts.city?.trim().toLocaleUpperCase('nb-NO');
  return !!place && ZONE_PLACES.has(place);
}

/** The share of interest and loan fees that comes back as lower tax for this home. */
export function deductionRate(facts: { matrikkel?: string[]; postalCode?: string; city?: string }): number {
  return inTaxZone(facts) ? ZONE_DEDUCTION_RATE : DEDUCTION_RATE;
}
