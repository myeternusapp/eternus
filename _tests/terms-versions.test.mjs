// Each version of the Terms of Use has its own address, and every page says which version it is.
// The Android app and Eternus Web open the address of the version they record as accepted
// (eternus-app: LegalLinks.termsOfUse is built from LegalVersions.termsOfUse).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
const MONTHS = {
  '': ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  'pt/': ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'],
  'it/': ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'],
};
const shown = (date, dir) => {
  const [y, m, d] = date.split('-').map(Number);
  const month = MONTHS[dir][m - 1];
  return dir === 'pt/' ? `${d} de ${month} de ${y}` : `${d} ${month} ${y}`;
};
const updated = (html) => {
  const found = [...html.matchAll(/class="legal-updated">([^<]*)</g)];
  assert.equal(found.length, 1);
  return found[0][1].split(': ')[1];
};
// The version accepted by the released apps that open terms.html (Android versionCode 4, Web build 2).
// Change it only when that version stops being accepted by the Firestore rules.
const CURRENT = '2026-10-13';
const versioned = readdirSync(ROOT).filter((f) => /^terms-.*\.html$/.test(f));

test('there is at least one page for a dated version, with a real date in its name', () => {
  assert.ok(versioned.length >= 1);
  for (const f of versioned) assert.match(f, /^terms-\d{4}-\d{2}-\d{2}\.html$/);
});

// A dated version is published before it enters into force. Its page must say so: never "last updated",
// and always the date from which it can apply, which is the date in its address.
const IN_FORCE = { '': ['In force from: ', 'in advance'], 'pt/': ['Em vigor a partir de: ', 'com antecedência'], 'it/': ['In vigore dal: ', 'in anticipo'] };

for (const dir of ['', 'pt/', 'it/']) {
  test(`${dir || 'en/'}: early publication does not change when the new version enters into force`, () => {
    for (const f of versioned) {
      const html = read(dir + f);
      const date = shown(f.slice(6, 16), dir);
      assert.ok(html.includes(`class="legal-updated">${IN_FORCE[dir][0]}${date}<`), dir + f);
      const note = /class="legal-version">([\s\S]*?)<\/p>/.exec(html)[1];
      assert.ok(note.includes(IN_FORCE[dir][1]) && note.includes(date), dir + f);
    }
  });

  test(`${dir || 'en/'}: each page shows the date of its own version`, () => {
    for (const f of versioned) {
      assert.ok(existsSync(join(ROOT, dir + f)), dir + f);
      assert.equal(updated(read(dir + f)), shown(f.slice(6, 16), dir), dir + f);
    }
    assert.equal(updated(read(`${dir}terms.html`)), shown(CURRENT, dir));
  });

  test(`${dir || 'en/'}: each version names and links the other one`, () => {
    const current = read(`${dir}terms.html`);
    for (const f of versioned) {
      const note = (html) => /class="legal-version">([\s\S]*?)<\/p>/.exec(html)?.[1] ?? '';
      assert.ok(note(current).includes(`href="${f}"`) && note(current).includes(shown(f.slice(6, 16), dir)), f);
      assert.ok(note(read(dir + f)).includes('href="terms.html"') && note(read(dir + f)).includes(shown(CURRENT, dir)), f);
    }
  });

  test(`${dir || 'en/'}: links to a section reach a page that has it`, () => {
    for (const f of readdirSync(join(ROOT, dir || '.')).filter((x) => x.endsWith('.html'))) {
      for (const [, target, id] of read(dir + f).matchAll(/href="(terms[^"#]*\.html)#([^"]+)"/g)) {
        assert.ok(read(dir + target).includes(`id="${id}"`), `${dir + f} -> ${target}#${id}`);
      }
    }
  });
}
