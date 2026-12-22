// The public report page (report.html, assets/js/report-*.mjs).
//   node --test _tests/report.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import * as core from '../assets/js/report-core.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(resolve(root, p), 'utf8');
const base = { email: 'someone@example.org', category: 'harassment', targetUrl: 'https://app.myeternusapp.com/moment/abc', country: 'PT' };

test('emergency numbers: the whole EU and EEA use 112; the others listed; no number for an unknown country', () => {
  for (const c of ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL',
    'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO', 'CH']) assert.equal(core.emergencyNumberFor(c), '112', c);
  assert.equal(core.emergencyNumberFor('gb'), '999');
  assert.equal(core.emergencyNumberFor('US'), '911');
  assert.equal(core.emergencyNumberFor('BR'), '190');
  assert.equal(core.emergencyNumberFor('AU'), '000');
  assert.equal(core.emergencyNumberFor('ZZ'), null);
  assert.equal(core.emergencyNumberFor(''), null);
  assert.equal(core.emergencyNumberFor('constructor'), null);
  assert.equal(Object.keys(core.EMERGENCY_NUMBERS).length, 41);
});

test('the country: from the browser languages, else the page language, never from a lookup', () => {
  assert.equal(core.defaultCountry(['en-GB', 'en'], 'en'), 'GB');
  assert.equal(core.defaultCountry(['pt-BR'], 'pt'), 'BR');
  assert.equal(core.defaultCountry(['en', 'fr'], 'pt'), 'PT');
  assert.equal(core.defaultCountry(['en'], 'it'), 'IT');
  assert.equal(core.defaultCountry(['en'], 'en'), '');
  assert.equal(core.defaultCountry(['es-419', 'es-ZZ'], 'en'), '');
  assert.equal(core.pageLang('pt-PT'), 'pt');
  assert.equal(core.pageLang('fr'), 'en');
});

test('the report: Eternus links only; child safety sends a link and nothing else; no file field exists', () => {
  const ok = core.buildReport({ ...base, targetName: 'Owen', details: '  It insults me.  ', website: '' }, { lang: 'pt', elapsedMs: 5300.4 });
  assert.deepEqual(ok.data, { lang: 'pt', country: 'PT', email: 'someone@example.org', category: 'harassment',
    targetUrl: 'https://app.myeternusapp.com/moment/abc', targetName: 'Owen', details: 'It insults me.', website: '', elapsedMs: 5300 });
  const child = core.buildReport({ ...base, category: 'child-safety', targetName: 'Owen', details: 'should never be sent' }, { lang: 'en', elapsedMs: 9000 });
  assert.equal(child.data.targetName, undefined);
  assert.equal(child.data.details, undefined);
  assert.equal(child.data.targetUrl, base.targetUrl);
  assert.deepEqual(core.buildReport({ ...base, category: 'child-safety', targetUrl: '' }, { lang: 'en' }), { error: 'link-required' });
  assert.deepEqual(core.buildReport({ ...base, targetUrl: 'https://evil.example/x' }, { lang: 'en' }), { error: 'link' });
  assert.deepEqual(core.buildReport({ ...base, targetUrl: 'http://myeternusapp.com/x' }, { lang: 'en' }), { error: 'link' });
  assert.deepEqual(core.buildReport({ ...base, targetUrl: '', targetName: '' }, { lang: 'en' }), { error: 'invalid' });
  assert.deepEqual(core.buildReport({ ...base, email: 'nope' }, { lang: 'en' }), { error: 'invalid' });
  assert.deepEqual(core.buildReport({ ...base, category: 'other', details: 'short' }, { lang: 'en' }), { error: 'other' });
  assert.equal(core.buildReport({ ...base, country: 'ZZ' }, { lang: 'en' }).data.country, undefined);
  // The hidden field is sent as it is: the server decides, with the same answer.
  assert.equal(core.buildReport({ ...base, website: 'spam' }, { lang: 'en' }).data.website, 'spam');
  for (const page of ['report.html', 'pt/report.html', 'it/report.html']) {
    const html = read(page);
    assert.equal(/type="file"|enctype=|accept="/i.test(html), false, `${page}: no attachment field`);
    assert.match(html, /id="report-website"[^>]*tabindex="-1"/, `${page}: the hidden field`);
  }
});

test('answers: one outcome each; the confirmation token leaves nothing else to read', () => {
  assert.equal(core.outcomeOf(true, { result: { status: 'check-email' } }), 'check-email');
  assert.equal(core.outcomeOf(true, { result: { status: 'confirmed' } }), 'confirmed');
  assert.equal(core.outcomeOf(true, { result: { status: 'expired' } }), 'expired');
  assert.equal(core.outcomeOf(false, { error: { status: 'RESOURCE_EXHAUSTED', details: { urgentChannel: 'support-email' } } }), 'rate-limited');
  assert.equal(core.outcomeOf(false, { error: { status: 'UNAVAILABLE' } }), 'unavailable');
  assert.equal(core.outcomeOf(false, { error: { status: 'INVALID_ARGUMENT' } }), 'invalid');
  assert.equal(core.outcomeOf(false, null), 'failed');
  const token = 'A'.repeat(43);
  assert.equal(core.confirmToken(`?confirm=${token}`), token);
  assert.equal(core.confirmToken('?confirm=short'), null);
  assert.equal(core.confirmToken(''), null);
});

test('calls: the callable protocol, no cookies, no referrer; a network failure is "failed"', async () => {
  const seen = [];
  const fetchFn = async (url, init) => { seen.push({ url, init }); return { ok: true, json: async () => ({ result: { status: 'check-email' } }) }; };
  assert.equal(await core.call(fetchFn, 'submitPublicReport', { a: 1 }), 'check-email');
  assert.equal(seen[0].url, 'https://us-central1-eternus-af226.cloudfunctions.net/submitPublicReport');
  assert.deepEqual(JSON.parse(seen[0].init.body), { data: { a: 1 } });
  assert.equal(seen[0].init.credentials, 'omit');
  assert.equal(seen[0].init.referrerPolicy, 'no-referrer');
  assert.equal(await core.call(async () => { throw new Error('offline'); }, 'x', {}), 'failed');
});

test('the page: every message the script shows exists in all three languages; translated; no referrer; the module path', () => {
  const script = read('assets/js/report-page.mjs');
  const keys = new Set([...script.matchAll(/'([a-z-]+)'/g)].map((m) => m[1]).filter((k) => /^(title-|check-email|confirmed|expired|rate-limited|unavailable|invalid|link|link-required|other|failed|sending|emergency|emergency-local|confirming)/.test(k)));
  for (const k of ['sending', 'emergency', 'emergency-local', 'title-check-email', 'check-email', 'confirming', 'title-confirmed']) assert.ok(keys.has(k), k);
  for (const page of ['report.html', 'pt/report.html', 'it/report.html']) {
    const html = read(page);
    for (const k of keys) assert.match(html, new RegExp(`data-i18n-${k}="[^"]+"`), `${page}: ${k}`);
    assert.match(html, /<meta name="referrer" content="no-referrer" \/>/);
    assert.match(html, /data-i18n-emergency="[^"]*\{number\}[^"]*"/);
    assert.match(html, /data-i18n-check-email="[^"]*\{email\}[^"]*"/);
  }
  assert.match(read('pt/report.html'), /<script type="module" src="\.\.\/assets\/js\/report-page\.mjs"><\/script>/);
  assert.match(read('pt/report.html'), /<html lang="pt-PT">/);
  assert.match(read('pt/report.html'), /Denunciar conteúdos ou uma conta/);
  assert.match(read('it/report.html'), /Segnala contenuti o un account/);
  // No paid or third-party service: no CAPTCHA, no App Check, no geolocation.
  for (const f of ['report.html', 'assets/js/report-core.mjs', 'assets/js/report-page.mjs'])
    assert.equal(/recaptcha|appcheck|app-check|geolocation|ipapi|ipinfo/i.test(read(f).replace(/^\s*\/\/.*$/gm, '').replace(/<!--[\s\S]*?-->/g, '')), false, f);
});
