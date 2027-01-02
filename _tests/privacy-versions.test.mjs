// Two Privacy Policy pages while the new version waits to enter into force:
//  - privacy-policy.html describes what Eternus does today. The app and every page link to it;
//  - privacy-policy-YYYY-MM-DD.html is published in advance and is in force from the date in its address.
// Nothing that has not started may appear as a present practice, and the two pages may differ only in
// the passages listed here, so that no change goes unannounced.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const find = (re) => readdirSync(ROOT).filter((f) => re.test(f));
const LANGS = {
  '': {
    months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
    updated: 'Last updated: ', inForce: 'In force from: ', advance: 'in advance', crash: /crash/i, sameValue: 'the same value',
  },
  'pt/': {
    months: ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'],
    updated: 'Última atualização: ', inForce: 'Em vigor a partir de: ', advance: 'com antecedência', crash: /relatórios? de falhas/i, sameValue: 'o mesmo valor',
  },
  'it/': {
    months: ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'],
    updated: 'Ultimo aggiornamento: ', inForce: 'In vigore dal: ', advance: 'in anticipo', crash: /arresti anomali/i, sameValue: 'lo stesso valore',
  },
};
const shown = (date, dir) => {
  const [y, m, d] = date.split('-').map(Number);
  const month = LANGS[dir].months[m - 1];
  return dir === 'pt/' ? `${d} de ${month} de ${y}` : `${d} ${month} ${y}`;
};
const note = (html) => /class="legal-version">([\s\S]*?)<\/p>/.exec(html)[1];
const body = (html) => html.slice(html.indexOf('<!-- BODY -->'), html.indexOf('<!-- FOOTER -->'));
const blocks = (html) => [...body(html).matchAll(/<(p|li|h2)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => m[2].trim());

const CURRENT = 'privacy-policy.html';
const dated = find(/^privacy-policy-.*\.html$/);
const [NEW] = dated;
const DATE = NEW?.slice(15, 25);

test('one future version, in force on the same day as the new Terms', () => {
  assert.deepEqual(dated, [`privacy-policy-${DATE}.html`]);
  assert.match(DATE, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(find(/^terms-.*\.html$/), [`terms-${DATE}.html`]);
});

for (const [dir, t] of Object.entries(LANGS)) {
  const cur = read(dir + CURRENT);
  const next = read(dir + NEW);

  test(`${dir || 'en/'}: dates, notes and links between the two versions`, () => {
    assert.ok(next.includes(`class="legal-updated">${t.inForce}${shown(DATE, dir)}<`));
    assert.ok(note(next).includes(t.advance) && note(next).includes(shown(DATE, dir)) && note(next).includes(`href="${CURRENT}"`));
    assert.ok(note(cur).includes(shown(DATE, dir)) && note(cur).includes(`href="${NEW}"`));
    const label = /class="legal-updated">([^<]*)</.exec(cur)[1];
    assert.ok(label.startsWith(t.updated), label);
    const [, d, name, y] = /(\d+) (?:de )?(\S+) (?:de )?(\d{4})$/.exec(label);
    const published = `${y}-${String(t.months.indexOf(name) + 1).padStart(2, '0')}-${d.padStart(2, '0')}`;
    assert.ok(published < DATE, `${published} must be before ${DATE}`);
  });

  test(`${dir || 'en/'}: crash reports are not a present practice; the future version describes them`, () => {
    assert.doesNotMatch(body(cur), t.crash);
    assert.doesNotMatch(body(cur), /crashlytics/i);
    assert.match(note(cur), t.crash);
    assert.match(body(next), t.crash);
    assert.match(body(next), /Firebase Crashlytics/);
  });

  test(`${dir || 'en/'}: the two versions differ only where the notes say so`, () => {
    const a = blocks(cur);
    const b = blocks(next);
    const onlyCur = a.filter((x) => !b.includes(x));
    const onlyNext = b.filter((x) => !a.includes(x));
    const terms = (x) => /href="terms[^"]*"/.test(x);
    const isCrash = (x) => t.crash.test(x);
    // New: collection, purpose, place and retention; changed: providers and transfers.
    assert.equal(onlyNext.filter(isCrash).length, 6);
    assert.equal(onlyNext.filter((x) => x.includes(t.sameValue)).length, 1);
    // The moderation rules are in the new Terms; until then the policy links to the Terms in force.
    const mod = onlyNext.filter((x) => terms(x) && !isCrash(x));
    assert.equal(mod.length, 1);
    assert.ok(onlyCur.includes(mod[0].replace(`terms-${DATE}.html#moderation`, 'terms.html')));
    assert.equal(onlyNext.length, 8);
    assert.equal(onlyCur.length, 4);
    assert.ok(onlyCur.every((x) => !x.includes(t.sameValue)));
  });

  test(`${dir || 'en/'}: every page links to the policy in force, and only the policy links to the future one`, () => {
    for (const f of readdirSync(join(ROOT, dir || '.')).filter((x) => x.endsWith('.html'))) {
      const html = read(dir + f);
      if (f !== CURRENT && f !== NEW) assert.ok(!html.includes(`href="${NEW}`), dir + f);
      for (const [, target, id] of html.matchAll(/href="(privacy-policy[^"#]*\.html)#([^"]+)"/g)) {
        assert.ok(read(dir + target).includes(`id="${id}"`), `${dir + f} -> ${target}#${id}`);
      }
    }
  });
}
