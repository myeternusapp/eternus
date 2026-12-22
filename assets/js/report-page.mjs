// report.html: the form, the confirmation link and the emergency number.
// The visible messages are data-i18n-* attributes of #report-messages, so the
// website build translates them with the page (_i18n/README.md).
import { buildReport, call, confirmToken, defaultCountry, emergencyNumberFor, pageLang, CHILD_SAFETY } from './report-core.mjs';

const $ = (id) => document.getElementById(id);
const msg = (key) => $('report-messages').getAttribute(`data-i18n-${key}`) || '';
const lang = pageLang(document.documentElement.lang);
const openedAt = Date.now();

// ── the dialog (stays until closed) ──
const dialog = $('report-dialog');
function show(titleKey, textKey, vars = {}) {
  $('report-dialog-title').textContent = msg(titleKey);
  let text = msg(textKey);
  for (const [k, v] of Object.entries(vars)) text = text.split(`{${k}}`).join(v);
  $('report-dialog-text').textContent = text;
  if (typeof dialog.showModal === 'function') { if (!dialog.open) dialog.showModal(); } else dialog.setAttribute('open', '');
  $('report-dialog-close').focus();
}
$('report-dialog-close').addEventListener('click', () => { if (typeof dialog.close === 'function') dialog.close(); else dialog.removeAttribute('open'); });

const OUTCOMES = {
  'check-email': ['title-check-email', 'check-email'],
  confirmed: ['title-confirmed', 'confirmed'],
  expired: ['title-expired', 'expired'],
  'rate-limited': ['title-not-sent', 'rate-limited'],
  unavailable: ['title-not-sent', 'unavailable'],
  invalid: ['title-check-fields', 'invalid'],
  link: ['title-check-fields', 'link'],
  'link-required': ['title-check-fields', 'link-required'],
  other: ['title-check-fields', 'other'],
  failed: ['title-not-sent', 'failed'],
};
const showOutcome = (o, vars) => show(...(OUTCOMES[o] || OUTCOMES.failed), vars);

// ── the emergency number, by the country chosen ──
const country = $('report-country');
function updateEmergency() {
  const number = emergencyNumberFor(country.value);
  $('report-emergency').textContent = number ? msg('emergency').split('{number}').join(number) : msg('emergency-local');
}
country.value = defaultCountry(navigator.languages || [navigator.language], lang);
if (country.selectedIndex < 0) country.value = '';
country.addEventListener('change', updateEmergency);
updateEmergency();

// ── child safety: a link only ──
const category = $('report-category');
function updateCategory() {
  const childSafety = category.value === CHILD_SAFETY;
  $('report-child-note').hidden = !childSafety;
  for (const id of ['report-name-field', 'report-details-field']) $(id).hidden = childSafety;
  if (childSafety) { $('report-name').value = ''; $('report-details').value = ''; }
  $('report-url').required = childSafety;
}
category.addEventListener('change', updateCategory);
updateCategory();

// ── sending ──
const form = $('report-form');
const submit = $('report-submit');
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const built = buildReport({
    email: $('report-email').value, category: category.value, targetUrl: $('report-url').value,
    targetName: $('report-name').value, details: $('report-details').value, country: country.value,
    website: $('report-website').value,
  }, { lang, elapsedMs: Date.now() - openedAt });
  if (built.error) { showOutcome(built.error); return; }
  submit.disabled = true;
  const label = submit.textContent;
  submit.textContent = msg('sending');
  const outcome = await call(fetch, 'submitPublicReport', built.data);
  submit.disabled = false;
  submit.textContent = label;
  if (outcome === 'check-email') form.reset();
  if (outcome === 'check-email') { country.value = defaultCountry(navigator.languages || [navigator.language], lang); updateEmergency(); updateCategory(); }
  showOutcome(outcome, { email: built.data.email });
});

// ── the confirmation link ──
const token = confirmToken(location.search);
if (token) {
  // The token leaves the address bar (and the history) at once.
  history.replaceState(null, '', location.pathname + location.hash);
  show('title-confirming', 'confirming');
  call(fetch, 'confirmPublicReport', { token }).then((o) => showOutcome(o === 'invalid' ? 'expired' : o));
}
