import { UB_COMPLEXES } from '../data/ubComplexes';
import { ComplexPreset } from '../types/map';

export interface ParsedAddress {
  raw: string;
  complex: ComplexPreset | null;
  complexQuery: string;
  buildingNumber?: string;
  entrance?: string;
  floor?: string;
  apartment?: string;
  doorCode?: string;
  phones: string[];
  extraNotes?: string;
  isMessyInput: boolean;
}

const CYR_TO_LAT: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z',
  и: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', ө: 'o', п: 'p',
  р: 'r', с: 's', т: 't', у: 'u', ү: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch',
  ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya',
};

/**
 * Normalizes Mongolian Cyrillic & Latin text so typos like "мандалаа", "сүншиг",
 * "кинг туар", "гардэн", "resedence" match cleanly.
 */
export function normalizeMnLat(input: string): string {
  let s = input.toLowerCase().trim();
  let out = '';
  for (const ch of s) {
    out += CYR_TO_LAT[ch] ?? ch;
  }
  // Collapse double vowels & common spelling variations
  out = out
    .replace(/w/g, 'v')
    .replace(/ph/g, 'f')
    .replace(/kh/g, 'h')
    .replace(/shunshig|sunshig/g, 'shunshig')
    .replace(/taur|touer|tower|tuer|tover/g, 'tower')
    .replace(/garden|gardin/g, 'garden')
    .replace(/residence|resedence|rezidens/g, 'residence')
    .replace(/village|villaj|villa/g, 'villa')
    .replace(/([aeiou])\1+/g, '$1')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return out;
}

function scoreComplexMatch(normalizedInput: string, complex: ComplexPreset): number {
  const candidates = [complex.name, ...complex.aliases].map(normalizeMnLat);
  let best = 0;

  for (const cand of candidates) {
    if (!cand || cand.length < 3) continue;
    if (normalizedInput.includes(cand)) {
      best = Math.max(best, 100 + cand.length);
      continue;
    }
    const candTokens = cand.split(' ').filter((t) => t.length >= 2);
    if (candTokens.length === 0) continue;
    let matchedTokens = 0;
    for (const tok of candTokens) {
      if (normalizedInput.includes(tok)) matchedTokens++;
    }
    if (matchedTokens === candTokens.length) {
      best = Math.max(best, 80 + cand.length);
    } else if (matchedTokens >= 1 && candTokens[0].length >= 4 && normalizedInput.includes(candTokens[0])) {
      best = Math.max(best, 50 + candTokens[0].length);
    }
  }
  return best;
}

export function findBestComplexMatch(text: string): ComplexPreset | null {
  const norm = normalizeMnLat(text);
  if (!norm) return null;
  let bestComplex: ComplexPreset | null = null;
  let bestScore = 0;

  for (const c of UB_COMPLEXES) {
    const score = scoreComplexMatch(norm, c);
    if (score > bestScore) {
      bestScore = score;
      bestComplex = c;
    }
  }
  return bestScore >= 50 ? bestComplex : null;
}

export function parseMessyAddress(raw: string): ParsedAddress {
  const original = raw.trim();
  let work = original;

  // 1. Extract 8-digit phone numbers (e.g. 99112233, 88001122)
  const phones: string[] = [];
  work = work.replace(/\b([6-9]\d{7})\b/g, (_, p) => {
    phones.push(p);
    return ' ';
  });

  // 2. Extract door / intercom codes like (6401#), код 1234*, 6401#
  let doorCode: string | undefined;
  const codeMatch =
    work.match(/(?:код|code)[:\s]*([0-9*#]{3,8})/i) ||
    work.match(/\(([0-9*#]{3,8}[#*])\)/) ||
    work.match(/\b(\d{3,6}[#*])\b/);
  if (codeMatch) {
    doorCode = codeMatch[1];
    work = work.replace(codeMatch[0], ' ');
  }

  // 3. Extract apartment number (тоот)
  let apartment: string | undefined;
  const aptMatch = work.match(/(\d+[А-Яа-яA-Za-z]?)\s*[-]?\s*тоот/i);
  if (aptMatch) {
    apartment = aptMatch[1];
    work = work.replace(aptMatch[0], ' ');
  }

  // 4. Extract floor (давхар, давхарт, д)
  let floor: string | undefined;
  const floorMatch =
    work.match(/(\d{1,2})\s*[-]?\s*давхар(?:т)?/i) ||
    work.match(/(\d{1,2})\s*д(?:\s|$|,)/i);
  if (floorMatch) {
    floor = floorMatch[1];
    work = work.replace(floorMatch[0], ' ');
  }

  // 5. Extract entrance (орц)
  let entrance: string | undefined;
  const entMatch = work.match(/([0-9]+|[А-Яа-яA-Za-z])\s*[-]?\s*(?:р\s*)?орц/i);
  if (entMatch) {
    entrance = entMatch[1].toUpperCase();
    work = work.replace(entMatch[0], ' ');
  }

  // 6. Extract building number (1477байр, 303-Р БАЙР, 63-а байр, а-2 байр, 43-б байр, 2-1 байр, 7блок)
  let buildingNumber: string | undefined;
  const bldgPatterns = [
    /([А-Яа-яA-Za-z]\s*-\s*\d+)\s*[-]?\s*(?:р\s*)?байр/i,
    /(\d+\s*-\s*[А-Яа-яA-Za-z0-9]+)\s*[-]?\s*(?:р\s*)?байр/i,
    /(\d+[А-Яа-яA-Za-z]?)\s*[-]?\s*(?:р\s*)?байр/i,
    /(?:байр|блок)\s*[-]?\s*(\d+[А-Яа-яA-Za-z]?)/i,
    /(\d+[А-Яа-яA-Za-z]?)\s*блок/i,
  ];
  for (const pat of bldgPatterns) {
    const m = work.match(pat);
    if (m) {
      buildingNumber = m[1].replace(/\s+/g, '');
      work = work.replace(m[0], ' ');
      break;
    }
  }

  // Remove khoroo/district prefixes like "23-р хороо" so they don't pollute complex query
  work = work.replace(/\b\d{1,2}\s*[-]?\s*(?:р\s*)?хороо\b/gi, ' ');
  work = work.replace(/\b(?:ХУД|БЗД|БГД|СБД|СХД|ЧД|Хан-Уул|Баянзүрх|Баянгол|Сүхбаатар|Сонгинохайрхан|Чингэлтэй)\b/gi, ' ');

  // 7. Match complex in our curated directory
  const complex = findBestComplexMatch(original);

  // If no explicit "байр" keyword, check trailing number like "Хүннү 2222 105"
  if (!buildingNumber) {
    const trailing = work.trim().match(/\s+(\d+[А-Яа-яA-Za-z]?)$/);
    if (trailing && trailing[1] !== '2222') {
      buildingNumber = trailing[1];
    }
  }

  const cleanComplexQuery = work
    .replace(/["'(),.]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const isMessyInput = Boolean(
    floor || apartment || entrance || doorCode || phones.length > 0 || original.length > 26
  );

  return {
    raw: original,
    complex,
    complexQuery: complex ? complex.name : cleanComplexQuery || original,
    buildingNumber,
    entrance,
    floor,
    apartment,
    doorCode,
    phones,
    isMessyInput,
  };
}
