export type IngestArea =
  | 'downtown-poblacion'
  | 'coastal-road'
  | 'matina-talomo'
  | 'bajada-lanang'
  | 'buhangin-cabantian'
  | 'toril-mintal'
  | 'samal';

export interface DavaoVenue {
  readonly id: string;
  readonly name: string;
  readonly area: IngestArea;
  readonly lat: number;
  readonly lng: number;
  readonly aliases: readonly string[];
}

export const DAVAO_BOUNDS = {
  minLat: 6.95,
  maxLat: 7.4,
  minLng: 125.25,
  maxLng: 125.85,
} as const;

export const DAVAO_VENUES: readonly DavaoVenue[] = [
  {
    id: 'rizal-park',
    name: 'Rizal Park / San Pedro Square',
    area: 'downtown-poblacion',
    lat: 7.0655,
    lng: 125.6087,
    aliases: ['rizal park', 'san pedro square', 'davao city hall', 'behind rizal park'],
  },
  {
    id: 'roxas-night-market',
    name: 'Roxas Night Market',
    area: 'downtown-poblacion',
    lat: 7.0718,
    lng: 125.6123,
    aliases: ['roxas', 'roxas avenue', 'roxas ave', 'roxas night market'],
  },
  {
    id: 'peoples-park',
    name: "People's Park",
    area: 'downtown-poblacion',
    lat: 7.0706,
    lng: 125.6086,
    aliases: ['peoples park', "people's park", 'palma gil'],
  },
  {
    id: 'magsaysay-park',
    name: 'Magsaysay Park',
    area: 'downtown-poblacion',
    lat: 7.0744,
    lng: 125.6256,
    aliases: ['magsaysay park', 'ramon magsaysay park', 'sta ana wharf', 'kadayawan tribal village'],
  },
  {
    id: 'gmall-davao',
    name: 'Gaisano Mall of Davao (GMall)',
    area: 'downtown-poblacion',
    lat: 7.078,
    lng: 125.6139,
    aliases: ['gmall', 'gmall davao', 'gaisano mall of davao', 'gaisano mall bajada'],
  },
  {
    id: 'poblacion-market-central',
    name: 'Poblacion Market Central',
    area: 'downtown-poblacion',
    lat: 7.0715,
    lng: 125.6104,
    aliases: ['poblacion market', 'poblacion market central', 'aldevinco'],
  },
  {
    id: 'addu-jacinto',
    name: 'Ateneo de Davao University (Jacinto)',
    area: 'downtown-poblacion',
    lat: 7.0719,
    lng: 125.6134,
    aliases: ['addu', 'ateneo de davao', 'jacinto campus'],
  },
  {
    id: 'suazo-bar',
    name: 'Suazo Bar',
    area: 'downtown-poblacion',
    lat: 7.0753,
    lng: 125.6186,
    aliases: ['suazo bar', 'suazo', 'd suazo'],
  },
  {
    id: 'huckleberry-davao',
    name: 'Huckleberry Southern Kitchen & Bar',
    area: 'downtown-poblacion',
    lat: 7.0663,
    lng: 125.6087,
    aliases: ['huckleberry', 'huckleberry southern kitchen', 'oboza compound'],
  },
  {
    id: 'coastal-recreation-events-area',
    name: 'Davao Coastal Recreation and Events Area',
    area: 'coastal-road',
    lat: 7.04358,
    lng: 125.59156,
    aliases: [
      'davao coastal recreation and events area',
      'coastal recreation',
      'coastal events area',
      'tulip drive rotunda',
      'coastal rotunda',
    ],
  },
  {
    id: 'coastal-road-tulip',
    name: 'Davao Coastal Road (Tulip Drive Esplanade)',
    area: 'coastal-road',
    lat: 7.0436,
    lng: 125.5918,
    aliases: ['coastal road', 'davao coastal road', 'coastal park', 'tulip drive esplanade', 'coastal esplanade'],
  },
  {
    id: 'coastal-road-bago-aplaya',
    name: 'Davao Coastal Road (Bago Aplaya Esplanade)',
    area: 'coastal-road',
    lat: 7.0442,
    lng: 125.5458,
    aliases: ['bago aplaya', 'bago aplaya esplanade', 'coastal bago aplaya'],
  },
  {
    id: 'coastal-road-bucana',
    name: 'Davao Coastal Road (Times Beach / Bucana)',
    area: 'coastal-road',
    lat: 7.0462,
    lng: 125.6032,
    aliases: ['times beach', 'bucana', 'coastal bucana'],
  },
  {
    id: 'matina-town-square',
    name: 'Matina Town Square (MTS)',
    area: 'matina-talomo',
    lat: 7.0638,
    lng: 125.5966,
    aliases: ['mts', 'matina town square', 'mcarthur highway matina'],
  },
  {
    id: 'sm-city-davao',
    name: 'SM City Davao (Ecoland)',
    area: 'matina-talomo',
    lat: 7.0492,
    lng: 125.5883,
    aliases: ['sm ecoland', 'sm city davao', 'sm davao', 'sm store ecoland', 'sm annex davao', 'ecoland'],
  },
  {
    id: 'davao-global-township',
    name: 'Davao Global Township (DGT)',
    area: 'matina-talomo',
    lat: 7.0558,
    lng: 125.5821,
    aliases: ['dgt', 'davao global township', 'dgt cultural center', 'matina golf'],
  },
  {
    id: 'three-yards',
    name: 'Three Yards (Tulip Drive)',
    area: 'matina-talomo',
    lat: 7.05244,
    lng: 125.58929,
    aliases: ['three yards', '3 yards', 'tulip drive'],
  },
  {
    id: 'jacks-ridge',
    name: "Jack's Ridge",
    area: 'matina-talomo',
    lat: 7.0691,
    lng: 125.5861,
    aliases: ['jacks ridge', "jack's ridge", 'shrine hills'],
  },
  {
    id: 'crocodile-park',
    name: 'Davao Crocodile Park & Riverfront',
    area: 'matina-talomo',
    lat: 7.0971,
    lng: 125.5993,
    aliases: ['crocodile park', 'riverfront', 'davao crocodile park', 'maa riverfront'],
  },
  {
    id: 'sunny-point',
    name: 'Sunny Point Hotel & Apartelle',
    area: 'matina-talomo',
    lat: 7.0943,
    lng: 125.5798,
    aliases: ['sunny point', 'sunny point hotel', 'sunny point maa'],
  },
  {
    id: 'dusit-thani-davao',
    name: 'Dusit Thani Residence Davao / dusitD2',
    area: 'bajada-lanang',
    lat: 7.1093,
    lng: 125.6507,
    aliases: ['dusit thani', 'dusitd2', 'dusit thani residence davao', 'dusit davao'],
  },
  {
    id: 'sm-lanang-smx',
    name: 'SM Lanang / SMX Convention Center Davao',
    area: 'bajada-lanang',
    lat: 7.0988,
    lng: 125.6311,
    aliases: ['sm lanang', 'sm store lanang', 'the atrium sm lanang', 'smx', 'smx davao', 'smx convention center', 'sm lanang premier'],
  },
  {
    id: 'abreeza',
    name: 'Ayala Malls Abreeza',
    area: 'bajada-lanang',
    lat: 7.0912,
    lng: 125.6118,
    aliases: ['abreeza', 'ayala malls abreeza', 'abreeza mall', 'activity center abreeza', 'bajada'],
  },
  {
    id: 'azuela-cove',
    name: 'Azuela Cove',
    area: 'bajada-lanang',
    lat: 7.1023,
    lng: 125.6448,
    aliases: ['azuela', 'azuela cove', 'the tent at azuela cove', 'lanang waterfront'],
  },
  {
    id: 'damosa-kahi',
    name: 'Kahi Estates (Libby Rd, Bago Gallera)',
    area: 'matina-talomo',
    lat: 7.06037,
    lng: 125.52339,
    aliases: ['kahi', 'kahi estates', 'bago gallera', 'libby road'],
  },
  {
    id: 'victoria-plaza',
    name: 'NCCC Victoria Plaza',
    area: 'bajada-lanang',
    lat: 7.0847,
    lng: 125.6114,
    aliases: ['victoria plaza', 'nccc victoria plaza', 'vp'],
  },
  {
    id: 'waterfront-insular',
    name: 'Waterfront Insular Hotel Davao',
    area: 'bajada-lanang',
    lat: 7.1058,
    lng: 125.6498,
    aliases: ['waterfront insular', 'insular hotel', 'pampanga lanang'],
  },
  {
    id: 'citygate-buhangin',
    name: 'Gaisano Grand Citygate Mall (Buhangin)',
    area: 'buhangin-cabantian',
    lat: 7.1157,
    lng: 125.6156,
    aliases: ['citygate', 'citygate buhangin', 'gaisano citygate', 'buhangin'],
  },
  {
    id: 'nccc-buhangin',
    name: 'NCCC Mall Buhangin',
    area: 'buhangin-cabantian',
    lat: 7.1095,
    lng: 125.6194,
    aliases: ['nccc buhangin', 'tigatto', 'cabantian'],
  },
  {
    id: 'up-mindanao-sports-complex',
    name: 'UP Mindanao / Davao City Sports Complex',
    area: 'toril-mintal',
    lat: 7.0857,
    lng: 125.4849,
    aliases: ['up mindanao', 'upmin', 'davao city sports complex', 'mintal', 'tugbok'],
  },
  {
    id: 'gmall-toril',
    name: 'Gaisano Mall of Toril',
    area: 'toril-mintal',
    lat: 7.0159,
    lng: 125.4979,
    aliases: ['gmall toril', 'gaisano toril', 'toril', 'toril proper'],
  },
  {
    id: 'eden-nature-park',
    name: 'Eden Nature Park & Resort',
    area: 'toril-mintal',
    lat: 7.0324,
    lng: 125.3982,
    aliases: ['eden', 'eden nature park', 'bayabas toril'],
  },
  {
    id: 'samal-babak',
    name: 'Babak District / Samal Ferry Wharf',
    area: 'samal',
    lat: 7.1259,
    lng: 125.6562,
    aliases: ['babak', 'samal wharf', 'igacos', 'samal'],
  },
  {
    id: 'samal-penaplata',
    name: 'Peñaplata Freedom Park (Samal)',
    area: 'samal',
    lat: 7.0754,
    lng: 125.7088,
    aliases: ['penaplata', 'peñaplata', 'samal city hall', 'freedom park samal'],
  },
] as const;

function normalizeVenueText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Matches a free-text venue name against curated Davao venues.
 * Prefers exact name/alias match, then longest substring match (>= 3 chars).
 */
export function matchDavaoVenue(venueName: string): DavaoVenue | null {
  const normalized = normalizeVenueText(venueName);
  if (normalized.length < 2) return null;

  let bestMatch: DavaoVenue | null = null;
  let bestScore = 0;

  for (const venue of DAVAO_VENUES) {
    const candidates = [venue.name, ...venue.aliases].map(normalizeVenueText);
    for (const candidate of candidates) {
      if (candidate === normalized) return venue;
      if (
        candidate.length >= 3 &&
        (normalized.includes(candidate) || candidate.includes(normalized))
      ) {
        const score = candidate.length;
        if (score > bestScore) {
          bestScore = score;
          bestMatch = venue;
        }
      }
    }
  }

  return bestMatch;
}

const OUTSIDE_STANDALONE_TOWN_RE =
  /^(santo\s+tomas|tagum(\s+city)?|panabo(\s+city)?|digos(\s+city)?|mati(\s+city)?|nabunturan|monkayo|kapalong|bansalan|malita|kidapawan(\s+city)?|general\s+santos(\s+city)?|gensan|koronadal(\s+city)?|butuan(\s+city)?|cagayan\s+de\s+oro(\s+city)?)$/i;

const OUTSIDE_SUFFIX_TOWN_RE =
  /(?:^|,\s*)(santo\s+tomas,?\s*davao|tagum\s+city|panabo\s+city|digos\s+city|mati\s+city|kidapawan\s+city|general\s+santos\s+city|cagayan\s+de\s+oro\s+city)\b/i;

const DAVAO_OR_SAMAL_LOCALITY_RE =
  /\b(davao(\s+city)?|samal|igacos|island\s+garden\s+city\s+of\s+samal|poblacion|talomo|buhangin|toril|agdao|baguio|calinan|marilog|paquibato|tugbok|bunawan|lanang|bajada|matina|ecoland|babak|pe[ñn]aplata)\b/i;

export function isOutsideDavaoAndSamal(
  venueName: string,
  locality?: string,
): boolean {
  const cleanVenue = venueName.trim();
  const cleanLoc = (locality ?? '').trim();
  if (cleanLoc) {
    if (OUTSIDE_STANDALONE_TOWN_RE.test(cleanLoc)) return true;
    if (!DAVAO_OR_SAMAL_LOCALITY_RE.test(cleanLoc)) return true;
  }
  if (OUTSIDE_STANDALONE_TOWN_RE.test(cleanVenue)) return true;
  if (OUTSIDE_SUFFIX_TOWN_RE.test(cleanVenue)) return true;
  return false;
}
