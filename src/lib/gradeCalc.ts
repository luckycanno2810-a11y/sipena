import { ComputedGrade, DEFAULT_PREDIKAT_RANGES, GradeRecord, KktpConfig, PredikatRange } from '../types/sipena';

export const SCHOOL_IDENTITY = {
  name: 'SMAS KRISTEN AMAHAI',
  npsn: '60100343',
  address: 'Jalan Salaiku Haruru',
  location: 'Haruru, Amahai, Maluku',
  timezone: 'Asia/Jayapura',
  timezoneLabel: 'WIT (UTC+9)',
} as const;

/**
 * Normalizes class codes so variants like "X.1", "X 1", "x-1" map consistently to "X-1",
 * and "XI.IPA" / "XI IPA" map consistently to "XI-IPA".
 */
export function normalizeClassCode(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[.\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function formatWitDateTime(isoOrSql?: string | null): string {
  if (!isoOrSql) return '-';
  const normalized = isoOrSql.includes('T')
    ? isoOrSql
    : `${isoOrSql.replace(' ', 'T')}Z`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return isoOrSql;
  try {
    return `${new Intl.DateTimeFormat('id-ID', {
      timeZone: SCHOOL_IDENTITY.timezone,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d)} WIT`;
  } catch {
    return d.toLocaleString('id-ID');
  }
}

export function formatWitDate(date: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: SCHOOL_IDENTITY.timezone,
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    }).format(date);
  } catch {
    return date.toLocaleDateString('id-ID');
  }
}

export function parseScore(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = typeof val === 'number' ? val : Number(String(val).replace(',', '.').trim());
  if (!Number.isFinite(num)) return null;
  return num;
}

export function isValidScore(val: number | null): boolean {
  if (val === null) return true;
  return Number.isFinite(val) && val >= 0 && val <= 100;
}

export function normalizeArrayScores(arr: unknown, length: number): (number | null)[] {
  const result: (number | null)[] = Array(length).fill(null);
  if (!Array.isArray(arr)) return result;
  for (let i = 0; i < length; i++) {
    result[i] = parseScore(arr[i]);
  }
  return result;
}

export function resolvePredikat(
  score: number,
  batasTuntas: number,
  ranges?: PredikatRange[]
): { label: string; deskripsi: string } {
  const effective = ranges && ranges.length > 0 ? ranges : DEFAULT_PREDIKAT_RANGES;
  if (score < batasTuntas) {
    const below = effective.find((r) => r.label.toLowerCase().includes('belum')) || effective[0];
    return {
      label: below?.label || 'Belum Tuntas',
      deskripsi: below?.deskripsi || 'Belum mencapai kriteria ketercapaian tujuan pembelajaran.',
    };
  }
  const sortedDesc = [...effective].sort((a, b) => b.min - a.min);
  for (const r of sortedDesc) {
    if (score >= r.min) {
      return { label: r.label, deskripsi: r.deskripsi };
    }
  }
  const fallback = sortedDesc[sortedDesc.length - 1];
  return { label: fallback.label, deskripsi: fallback.deskripsi };
}

/**
 * Exact SIPENA Grade Calculation Formula (Section 23):
 * - Rata-rata Formatif = sum(filled F1..F8) / count(filled F1..F8)
 * - Rata-rata Sumatif  = sum(filled S1..S6) / count(filled S1..S6)
 * - Empty cells are NEVER treated as 0.
 * - Intermediate component averages are NOT rounded before final weighted calculation.
 * - Nilai Akhir = (rawRataFormatif * 0.40) + (rawRataSumatif * 0.40) + (SAS * 0.20), rounded to 2 decimals.
 * - If any of the 3 categories is missing, status is BELUM LENGKAP and nilaiAkhir is null.
 */
export function computeGrade(
  record: Pick<GradeRecord, 'formatif' | 'sumatif' | 'sas'> | null | undefined,
  kktp?: Pick<KktpConfig, 'batasTuntas' | 'ranges'> | null
): ComputedGrade {
  const batasTuntas = kktp?.batasTuntas ?? 70;
  const ranges = kktp?.ranges ?? DEFAULT_PREDIKAT_RANGES;

  const formatifArr = normalizeArrayScores(record?.formatif, 8);
  const sumatifArr = normalizeArrayScores(record?.sumatif, 6);
  const sasVal = parseScore(record?.sas);

  const filledFormatif = formatifArr.filter((v): v is number => v !== null);
  const filledSumatif = sumatifArr.filter((v): v is number => v !== null);

  const rawRataFormatif =
    filledFormatif.length > 0
      ? filledFormatif.reduce((acc, v) => acc + v, 0) / filledFormatif.length
      : null;

  const rawRataSumatif =
    filledSumatif.length > 0
      ? filledSumatif.reduce((acc, v) => acc + v, 0) / filledSumatif.length
      : null;

  const rataFormatif = rawRataFormatif !== null ? Number(rawRataFormatif.toFixed(2)) : null;
  const rataSumatif = rawRataSumatif !== null ? Number(rawRataSumatif.toFixed(2)) : null;

  const missingCategories: string[] = [];
  if (rawRataFormatif === null) missingCategories.push('Formatif');
  if (rawRataSumatif === null) missingCategories.push('Sumatif');
  if (sasVal === null) missingCategories.push('SAS');

  const isComplete = missingCategories.length === 0;

  if (!isComplete || rawRataFormatif === null || rawRataSumatif === null || sasVal === null) {
    return {
      rataFormatif,
      filledFormatifCount: filledFormatif.length,
      rataSumatif,
      filledSumatifCount: filledSumatif.length,
      sas: sasVal,
      missingCategories,
      isComplete: false,
      nilaiAkhir: null,
      nilaiAkhirBulat: null,
      predikat: '-',
      deskripsiPredikat: '',
      ketuntasan: 'BELUM LENGKAP',
    };
  }

  // Exact unrounded intermediate calculation per Section 23
  const rawNilaiAkhir = rawRataFormatif * 0.4 + rawRataSumatif * 0.4 + sasVal * 0.2;
  const nilaiAkhir = Number(rawNilaiAkhir.toFixed(2));
  const nilaiAkhirBulat = Math.round(nilaiAkhir);
  const ketuntasan = nilaiAkhir >= batasTuntas ? 'TUNTAS' : 'BELUM TUNTAS';
  const pred = resolvePredikat(nilaiAkhir, batasTuntas, ranges);

  return {
    rataFormatif,
    filledFormatifCount: filledFormatif.length,
    rataSumatif,
    filledSumatifCount: filledSumatif.length,
    sas: sasVal,
    missingCategories: [],
    isComplete: true,
    nilaiAkhir,
    nilaiAkhirBulat,
    predikat: pred.label,
    deskripsiPredikat: pred.deskripsi,
    ketuntasan,
  };
}

export function formatScoreDisplay(val: number | null, round = false): string {
  if (val === null || val === undefined) return '-';
  return round ? String(Math.round(val)) : val.toFixed(2);
}
