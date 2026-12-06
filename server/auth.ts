import crypto from 'crypto';

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 1000 * 60 * 60 * 8; // 8 hours server token validity (client also enforces inactivity logout)

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt$')) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  const [, salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function generateSecureTempPassword(length = 4): string {
  if (length === 4) {
    return String(crypto.randomInt(1000, 10000));
  }
  let out = String(crypto.randomInt(1, 10));
  for (let i = 1; i < length; i++) {
    out += String(crypto.randomInt(0, 10));
  }
  return out;
}

export function generateUsernameFromName(fullName: string): string {
  // Strip common Indonesian academic titles
  const cleaned = fullName
    .replace(/\b(Pdt|Drs|Dra|Dr|Ir|H|Hj)\.\s*/gi, '')
    .replace(/,?\s*(S\.Pd\.Gr|S\.Pd\.,Gr|S\.Pd|S\.Si\.Teol|S\.Si|S\.P\.W\.K|S\.S|SE|S\.E|M\.M|M\.Pd|Gr)\.?/gi, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s.]/g, '')
    .replace(/\s+/g, '.')
    .replace(/\.+/g, '.')
    .replace(/^\.|\.$/g, '');
  return cleaned || `guru.${crypto.randomBytes(2).toString('hex')}`;
}

export interface TokenPayload {
  userId: string;
  username: string;
  role: string;
  iat: number;
  exp: number;
}

export function createSessionToken(user: { id: string; username: string; role: string }): {
  token: string;
  expiresAt: number;
} {
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  const payload: TokenPayload = {
    userId: user.id,
    username: user.username,
    role: user.role,
    iat: now,
    exp: expiresAt,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  return { token: `${payloadB64}.${sig}`, expiresAt };
}

export function verifySessionToken(token: string): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payloadB64, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(payloadB64)
      .digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as TokenPayload;
    if (!payload.userId || typeof payload.exp !== 'number' || Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}
