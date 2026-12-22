// The public report page (report.html): the parts that need no browser, so
// they can be tested with node (_tests/report.test.mjs). The server checks
// everything again (eternus-app functions/src/moderation_public.ts); these
// checks only spare people a round trip.

// The general emergency number by country (ISO 3166-1 alpha-2). The same
// table is in the app (lib/features/moderation/emergency_numbers.dart): keep
// them in step. An unknown or unlisted country shows no number at all, never
// one that could be wrong. To be checked by the legal review before launch.
export const EMERGENCY_NUMBERS = Object.freeze({
  AT: '112', BE: '112', BG: '112', HR: '112', CY: '112', CZ: '112', DK: '112', EE: '112', FI: '112', FR: '112',
  DE: '112', GR: '112', HU: '112', IE: '112', IT: '112', LV: '112', LT: '112', LU: '112', MT: '112', NL: '112',
  PL: '112', PT: '112', RO: '112', SK: '112', SI: '112', ES: '112', SE: '112', IS: '112', LI: '112', NO: '112',
  CH: '112',
  GB: '999', US: '911', CA: '911', MX: '911', AR: '911', BR: '190', AU: '000', NZ: '111', IN: '112', JP: '110',
});

export const CATEGORIES = Object.freeze(['child-safety', 'violence-threats', 'harassment', 'hate', 'sexual-content',
  'private-information', 'impersonation', 'rights', 'spam-scam', 'underage', 'other']);
export const CHILD_SAFETY = 'child-safety';
export const HOSTS = Object.freeze(['myeternusapp.com', 'www.myeternusapp.com', 'app.myeternusapp.com',
  'eternus-af226.web.app', 'eternus-af226.firebaseapp.com']);
export const LANGS = Object.freeze(['en', 'pt', 'it']);
export const DETAILS_MAX = 500;
export const OTHER_MIN = 10;
export const NAME_MAX = 80;
export const FUNCTIONS_ORIGIN = 'https://us-central1-eternus-af226.cloudfunctions.net';

export const emergencyNumberFor = (country) =>
  (typeof country === 'string' && Object.hasOwn(EMERGENCY_NUMBERS, country.toUpperCase())) ? EMERGENCY_NUMBERS[country.toUpperCase()] : null;

// The page language from <html lang> ("pt-PT" -> "pt").
export function pageLang(htmlLang) {
  const l = String(htmlLang || '').slice(0, 2).toLowerCase();
  return LANGS.includes(l) ? l : 'en';
}

// The country to preselect: the first browser language with a region in the
// table, else the page language's own country (PT, IT), else none. No IP
// geolocation and nothing sent anywhere.
export function defaultCountry(languages, lang) {
  for (const tag of languages || []) {
    const m = /^[a-z]{2,3}[-_]([A-Za-z]{2})\b/.exec(String(tag));
    if (m && emergencyNumberFor(m[1])) return m[1].toUpperCase();
  }
  return { pt: 'PT', it: 'IT' }[lang] || '';
}

export function isEternusLink(raw) {
  let u;
  try { u = new URL(String(raw).trim()); } catch (_) { return false; }
  return u.protocol === 'https:' && !u.username && !u.password && !u.port && HOSTS.includes(u.hostname.toLowerCase());
}

const codePoints = (s) => Array.from(s).length;

// The fields as the callable takes them, or { error } naming the message.
export function buildReport(fields, { lang, elapsedMs }) {
  const email = String(fields.email || '').trim();
  const category = String(fields.category || '');
  const childSafety = category === CHILD_SAFETY;
  const targetUrl = String(fields.targetUrl || '').trim();
  const targetName = childSafety ? '' : String(fields.targetName || '').trim();
  const details = childSafety ? '' : String(fields.details || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) return { error: 'invalid' };
  if (!CATEGORIES.includes(category)) return { error: 'invalid' };
  if (targetUrl && !isEternusLink(targetUrl)) return { error: 'link' };
  if (childSafety && !targetUrl) return { error: 'link-required' };
  if (!targetUrl && !targetName) return { error: 'invalid' };
  if (codePoints(targetName) > NAME_MAX || codePoints(details) > DETAILS_MAX) return { error: 'invalid' };
  if (category === 'other' && codePoints(details) < OTHER_MIN) return { error: 'other' };
  const country = emergencyNumberFor(fields.country) ? String(fields.country).toUpperCase() : null;
  return { data: {
    lang: LANGS.includes(lang) ? lang : 'en',
    ...(country ? { country } : {}),
    email,
    category,
    ...(targetUrl ? { targetUrl } : {}),
    ...(targetName ? { targetName } : {}),
    ...(details ? { details } : {}),
    website: String(fields.website || ''),
    elapsedMs: Math.max(0, Math.round(Number(elapsedMs) || 0)),
  } };
}

// The callable's answer as one outcome the page shows in its dialog.
//   { result: { status } } | { error: { status, details } }
export function outcomeOf(httpOk, body) {
  if (body && body.result && typeof body.result.status === 'string') {
    return { 'check-email': 'check-email', confirmed: 'confirmed', expired: 'expired' }[body.result.status] || 'failed';
  }
  const status = body && body.error && body.error.status;
  if (status === 'RESOURCE_EXHAUSTED') return 'rate-limited';
  if (status === 'UNAVAILABLE') return 'unavailable';
  if (status === 'INVALID_ARGUMENT') return 'invalid';
  return 'failed';
}

// The confirmation token from the page address (?confirm=), if any.
export function confirmToken(search) {
  const t = new URLSearchParams(search || '').get('confirm');
  return t && /^[A-Za-z0-9_-]{43}$/.test(t) ? t : null;
}

export async function call(fetchFn, name, data) {
  let res;
  try {
    res = await fetchFn(`${FUNCTIONS_ORIGIN}/${name}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data }),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
  } catch (_) {
    return 'failed';
  }
  let body = null;
  try { body = await res.json(); } catch (_) { body = null; }
  return outcomeOf(res.ok, body);
}
