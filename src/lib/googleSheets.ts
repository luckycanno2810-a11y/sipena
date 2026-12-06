import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const SCOPES = ['https://www.googleapis.com/auth/spreadsheets'];

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}

// Strict in-memory access token cache (never stored in localStorage/sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;

// Exact 17-sheet database schema (Section 18)
export const SIPENA_SHEET_NAMES = [
  'USERS',
  'GURU',
  'SISWA',
  'KELAS',
  'MAPEL',
  'PENUGASAN_GURU',
  'WALI_KELAS',
  'TAHUN_PELAJARAN',
  'SEMESTER',
  'NILAI_FORMATIF',
  'NILAI_SUMATIF',
  'NILAI_SAS',
  'KKTP',
  'NILAI_AKHIR',
  'LEGER',
  'LOG_AKTIVITAS',
  'PENGATURAN',
] as const;

export function initGoogleWorkspaceAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
}

export async function signInGoogleSheets(): Promise<{ user: User; accessToken: string }> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Token akses Google Sheets tidak diperoleh dari autentikasi Google.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getGoogleAccessToken(): string | null {
  return cachedAccessToken;
}

export async function signOutGoogleSheets(): Promise<void> {
  await auth.signOut();
  cachedAccessToken = null;
}

export async function verifySpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<{ spreadsheetId: string; title: string; spreadsheetUrl: string; sheetTitles: string[] }> {
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties.title`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      err?.error?.message ||
        `Gagal mengakses spreadsheet (${res.status}). Pastikan ID benar dan akun Google memiliki izin edit.`
    );
  }
  const data = await res.json();
  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'SIPENA Spreadsheet',
    spreadsheetUrl: data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}`,
    sheetTitles: (data.sheets || []).map((s: any) => s.properties?.title).filter(Boolean),
  };
}

export async function createSipenaSpreadsheet(
  accessToken: string,
  title: string
): Promise<{ spreadsheetId: string; title: string; spreadsheetUrl: string }> {
  const res = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {
        title,
        locale: 'id_ID',
        timeZone: 'Asia/Jayapura',
      },
      sheets: SIPENA_SHEET_NAMES.map((name, idx) => ({
        properties: {
          title: name,
          index: idx,
          gridProperties: {
            frozenRowCount: 1,
          },
        },
      })),
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || `Gagal membuat Google Spreadsheet baru (${res.status}).`);
  }

  const data = await res.json();
  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || title,
    spreadsheetUrl: data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}`,
  };
}

export async function syncSnapshotToGoogleSheets(
  accessToken: string,
  spreadsheetId: string,
  sheetsData: Record<string, any[][]>
): Promise<{ updatedCells: number; sheetCount: number }> {
  const meta = await verifySpreadsheetMetadata(accessToken, spreadsheetId);
  const existingTitles = new Set(meta.sheetTitles);
  const missingTitles = SIPENA_SHEET_NAMES.filter((name) => !existingTitles.has(name));

  if (missingTitles.length > 0) {
    const addRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          requests: missingTitles.map((title) => ({
            addSheet: {
              properties: {
                title,
                gridProperties: { frozenRowCount: 1 },
              },
            },
          })),
        }),
      }
    );
    if (!addRes.ok) {
      const err = await addRes.json().catch(() => ({}));
      throw new Error(err?.error?.message || 'Gagal menambahkan struktur 17 tab sheet pada Google Spreadsheet.');
    }
  }

  const clearRanges = SIPENA_SHEET_NAMES.map((name) => `'${name}'!A:Z`);
  await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ranges: clearRanges }),
    }
  );

  const dataPayload = SIPENA_SHEET_NAMES.map((name) => ({
    range: `'${name}'!A1`,
    majorDimension: 'ROWS',
    values: sheetsData[name] || [[]],
  }));

  const writeRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: dataPayload,
      }),
    }
  );

  if (!writeRes.ok) {
    const err = await writeRes.json().catch(() => ({}));
    throw new Error(err?.error?.message || `Gagal menulis data ke Google Spreadsheet (${writeRes.status}).`);
  }

  const writeJson = await writeRes.json();
  return {
    updatedCells: Number(writeJson.totalUpdatedCells || 0),
    sheetCount: SIPENA_SHEET_NAMES.length,
  };
}
