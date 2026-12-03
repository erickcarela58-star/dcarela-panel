import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { totalCountedDop } from './cut-review.js';
import { pendingReviewCuts, reviewCardText } from './review-queue.js';

const read = (file) => fs.readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8');

// DOM mínimo: guarda el HTML de la ventana y entrega botones falsos a los selectores de acción para poder pulsarlos.
const ACTION_SELECTORS = {
  '[data-quick-confirm-cut]': { quickConfirmCut: 'c1' },
  '[data-confirm-all-cuts]': { confirmAllCuts: '1' },
  '[data-submit-cut]': { submitCut: 'confirm', cutId: 'c1' },
};
const calls = [];
let modalRoot = null;
let bound = {};
let permission;

const fakeElement = () => ({
  id: '', className: '', innerHTML: '', textContent: '', hidden: false, dataset: {}, style: {},
  classList: { add() {}, remove() {}, toggle() {} },
  setAttribute() {}, addEventListener() {}, appendChild() {}, remove() { if (modalRoot === this) modalRoot = null; },
  querySelector(selector) {
    if (selector === '#v3526CloseModalBtn') return {};
    if (selector === '#v3526CutReviewed') return { checked: true };
    return null;
  },
  querySelectorAll(selector) {
    const dataset = ACTION_SELECTORS[selector];
    if (!dataset) return [];
    bound[selector] ??= { dataset, disabled: false };
    return [bound[selector]];
  },
});

const toastElement = fakeElement();
globalThis.requestAnimationFrame = () => 0;
globalThis.location = { search: '', href: 'https://panel.example.test/finanzas/' };
globalThis.document = {
  readyState: 'loading',
  addEventListener() {},
  documentElement: { dataset: {}, style: { setProperty() {} } },
  getElementById: (id) => {
    if (id === 'v3526ModalRoot') return modalRoot;
    if (id === 'v3526Toast') return toastElement;
    return null;
  },
  querySelector: () => null,
  querySelectorAll: () => [],
  createElement: () => fakeElement(),
  body: { appendChild(node) { if (node.id === 'v3526ModalRoot') modalRoot = node; } },
};
globalThis.window = {
  DcarelaFirebase: { assistantRequest: async (payload) => { calls.push(payload); return { ok: true, status: 'confirmed' }; } },
  DcarelaFinanzasActions: { getSnapshot: () => ({ state: {}, business: 'dcarela', accounts: [], categories: [], ...(permission === undefined ? {} : { canWriteCuts: permission }) }) },
};

await import('./v35-26-inbox-fiscal.js');
const inbox = globalThis.window.DcarelaInboxFiscal;

const payload = () => ({
  ok: true,
  cuts: [{ kind: 'cash_cut', id: 'c1', business_id: 'dcarela', day: '2026-11-29', closed_at: '2026-11-29T20:10:00-04:00', updated_at: '2026-11-29T20:11:00-04:00',
    expected_centavos: 500000, counted_centavos: 500000, difference_centavos: 0, transfer_centavos: 300000, amounts_complete: true, status: 'awaiting_confirmation' },
  { kind: 'cash_cut', id: 'c2', business_id: 'dcarela', day: '2026-11-28', closed_at: '2026-11-28T20:10:00-04:00', updated_at: '2026-11-28T20:11:00-04:00',
    expected_centavos: 400000, counted_centavos: 400000, difference_centavos: 0, transfer_centavos: 200000, amounts_complete: true, status: 'awaiting_confirmation' }],
  recentCuts: [{ id: 'h1', closed_at: '2026-11-28T00:00:00Z', branch_name: 'Central', expected_centavos: 100, counted_centavos: 100, difference_centavos: 0, status: 'closed_in_caja' }],
});

function open(type, allowed, extra) {
  permission = allowed;
  bound = {};
  calls.length = 0;
  modalRoot = null;
  const state = inbox.getState();
  state.mode = 'live';
  state.data = inbox.normalizeInbox(payload());
  inbox.openModal(type, extra);
  return modalRoot.innerHTML;
}

const FORBIDDEN = /data-quick-confirm-cut|data-confirm-all-cuts|data-submit-cut|data-toggle-custom-cut|data-custom-cut-input|data-review-cut|<input|<textarea|<select/;
const assertNoCutActions = (html) => {
  assert.doesNotMatch(html, FORBIDDEN);
  assert.doesNotMatch(html, />[^<]*(Confirmar|Reportar|Confirmación)[^<]*</);
};

for (const [name, allowed] of [['sin permiso de escritura', false], ['con el permiso sin comprobar', undefined]]) {
  test(`35.69 ${name} la ventana de cortes no ofrece confirmar ni reportar`, () => {
    const html = open('cuts', allowed);
    assertNoCutActions(html);
    assert.match(html, /Solo lectura/);
    assert.doesNotMatch(html, /data-jump-modal="review"/);
    assert.match(html, /Cortes por revisar \(2\)/);
    assert.ok(html.indexOf('Cortes por revisar') < html.indexOf('Cierres registrados por Caja'));
    assert.match(html, /2026-11-27 · Central/);
    assert.doesNotMatch(html, /2026-11-28 · Central/);
  });

  test(`35.69 ${name} el detalle de un corte tampoco se puede abrir con acciones`, () => {
    const html = open('cut-review', allowed, { id: 'c1' });
    assertNoCutActions(html);
    assert.match(html, /Solo lectura/);
  });
}

test('35.69 si el permiso se pierde con la ventana abierta, ningún botón antiguo envía nada al servidor', async () => {
  open('cuts', true);
  const buttons = Object.values(bound);
  assert.equal(buttons.length, 3, 'la ventana con escritura enlazó sus tres tipos de acción');
  permission = false;
  for (const button of buttons) await button.onclick();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(calls, []);
  assert.equal(inbox.getState().data.cuts.filter((cut) => cut.status === 'awaiting_confirmation').length, 2);
});

test('35.69 con escritura habilitada la ventana de cortes conserva confirmar y envía la decisión', async () => {
  const html = open('cuts', true);
  assert.match(html, /Confirmación de Cortes/);
  assert.match(html, /data-quick-confirm-cut="c1"/);
  assert.match(html, /data-confirm-all-cuts="1"/);
  assert.match(html, /Cierres registrados por Caja/);
  assert.doesNotMatch(html, /Solo lectura:/);
  bound['[data-quick-confirm-cut]'].onclick();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(calls[0]?.action, 'pwaConfirmCut');
  assert.equal(calls[0]?.id, 'c1');
  assert.match(open('cut-review', true, { id: 'c2' }), /data-submit-cut="confirm"/);
});

function stripHarness({ allowed, mode = 'live' }) {
  const source = read('v35-26-inbox-fiscal.js');
  const start = source.indexOf('function renderInboxStrip()');
  const end = source.indexOf('function simplifyHistoryFilters()');
  assert.ok(start > 0 && end > start);
  const opened = [];
  const timers = [];
  let created = 0;
  let removed = 0;
  const staleCard = { remove() { removed += 1; } };
  const state = { permission: allowed };
  const uiState = { mode, autoCutPrompted: false, activeModal: null, data: { counts: { cuts: 1 }, cuts: [{ id: 'c1', status: 'awaiting_confirmation', reportedCentavos: 100 }] } };
  const context = {
    uiState, pendingReviewCuts, totalCountedDop, formatCutAmount: String,
    document: {
      getElementById: (id) => (id === 'v3526CutActionCard' && !state.permission ? staleCard : null),
      querySelector: () => ({ parentElement: { insertBefore() {} } }),
      createElement: () => { created += 1; return { dataset: {}, querySelector: () => null }; },
    },
    window: {},
    setTimeout: (fn) => timers.push(fn),
    renderReviewCard() {},
    cutActionsAllowed: () => uiState.mode === 'demo' || state.permission === true,
    currentViewKey: () => 'home',
    appSnapshot: () => ({ state: {}, business: 'dcarela' }),
    canConfirmCutInUi: () => true,
    assessCut: () => ({}),
    getEffectiveCutEntry: () => ({ effectiveCentavos: 100 }),
    fmtMoney: String,
    ae: () => '',
    motionReduced: () => true,
    openModal: (type) => opened.push(type),
  };
  vm.runInNewContext(source.slice(start, end), context);
  return { context, state, uiState, opened, run: () => { context.renderInboxStrip(); timers.splice(0).forEach((fn) => fn()); }, timers, stats: () => ({ created, removed }) };
}

test('35.69 sin escritura la ventana de cortes no se abre sola ni deja la tarjeta Confirmar corte', () => {
  for (const allowed of [false, undefined]) {
    const h = stripHarness({ allowed });
    h.run();
    assert.deepEqual(h.opened, []);
    assert.deepEqual(h.stats(), { created: 0, removed: 1 });
    assert.equal(h.uiState.autoCutPrompted, false);
  }
});

test('35.69 si la escritura se cierra antes de abrirse la ventana automática, ya no se abre', () => {
  const h = stripHarness({ allowed: true });
  h.context.renderInboxStrip();
  h.state.permission = false;
  h.timers.splice(0).forEach((fn) => fn());
  assert.deepEqual(h.opened, []);
});

test('35.69 con escritura habilitada la tarjeta y la apertura automática siguen igual', () => {
  const h = stripHarness({ allowed: true });
  h.run();
  assert.deepEqual(h.opened, ['cuts']);
  assert.equal(h.stats().created, 1);
});

test('en solo lectura los cortes solos siguen visibles y una copia no se presenta como pendiente actual', () => {
  const data = { cuts: [{ id: 'c1', status: 'pending_review' }], invoiceCaptures: [], invoiceCapturesTotal: 0, invoiceCapturesState: 'ok' };
  assert.equal(reviewCardText(data), null);
  assert.match(reviewCardText(data, { cutsAlone: true }).title, /^1 corte por revisar$/);
  assert.match(reviewCardText({ ...data, invoiceCapturesState: 'missing' }, { cutsAlone: true }).title, /^1 corte por revisar$/);
  assert.equal(reviewCardText({ ...data, cuts: [] }, { cutsAlone: true }), null);
  assert.equal(reviewCardText({ ...data, inboxFromCopy: true }, { cutsAlone: true }).title, 'Cortes en la copia (1)');
  const copied = { ...data, inboxFromCopy: true, invoiceCapturesTotal: 12 };
  assert.equal(reviewCardText(copied).detail, 'Sin registrar como gasto · Cortes en la copia');
});

test('la copia de la bandeja no habilita controles aunque el principal haya anunciado escritura', () => {
  open('cuts', true);
  const state = inbox.getState();
  const input = payload();
  input.cuts = input.cuts.map(cut => ({ ...cut, id: `copia-${cut.id}`, kind: 'pos_cut', status: 'pending_review' }));
  state.data = inbox.normalizeInbox({ ...input, inboxFromCopy: true, inboxCopyAt: '2026-12-02T20:54:00Z' });
  inbox.openModal('cuts');
  assertNoCutActions(modalRoot.innerHTML);
  assert.doesNotMatch(modalRoot.innerHTML, /data-pos-cut-review/);
  assert.match(modalRoot.innerHTML, /Cortes en la copia \(2\)/);
  assert.doesNotMatch(modalRoot.innerHTML, /Cortes por revisar \(2\)/);
});

test('35.69 el permiso de cortes es el de escritura real y se revisa al terminar cada lectura', () => {
  const app = read('app.js');
  assert.match(app, /canWriteCuts:!isLive\|\|\(!state\.copyAt&&!state\.financeChecking&&canRegister\(\)\)/);
  assert.match(app, /canReviewPosCuts:!state\.copyAt&&!state\.financeChecking&&canReviewPosCuts\(\)/);
  const source = read('v35-26-inbox-fiscal.js');
  assert.match(source, /if \(!appSnapshot\(\)\.state\?\.loading\) syncCutModalAccess\(\);/);
  assert.match(source, /openModal\(cutActionsAllowed\(\) \? 'cuts' : 'review'\)/);
  assert.match(source, /\$\{cutActionsAllowed\(\) \? 'Confirmar' : 'Ver'\} \$\{Number\(caja\.pendingCutsCount\)\} corte/);
});


test('un cierre sin centavos informados no se muestra como RD$0', () => {
  const input = payload();
  input.recentCuts.push(
    { status: 'closed_in_caja', expected_centavos: null, counted_centavos: 0, difference_centavos: 0 },
    { status: 'closed_in_caja', expected_centavos: '  ', counted_centavos: '0', difference_centavos: 0 },
    { status: 'closed_in_caja', expected_centavos: 0, counted_centavos: 0, difference_centavos: 0 },
  );
  assert.equal(inbox.normalizeInbox(input).recentCuts.length, 2);
});


test('el resumen excluye los cortes validados con diferencia y conserva un contado de cero', () => {
  open('cuts', true);
  const state = inbox.getState();
  const data = payload();
  data.cuts[0] = {...data.cuts[0], id:'cero', counted_centavos:0, difference_centavos:-500000};
  data.cuts[1] = {...data.cuts[1], id:'resuelto', status:'validated_with_difference'};
  state.data = inbox.normalizeInbox(data);
  inbox.openModal('cuts');
  assert.equal(state.data.counts.cuts, 1);
  assert.match(modalRoot.innerHTML, /Cortes acumulados \(1\)<\/span><strong>RD\$0\.00/);
  assert.doesNotMatch(modalRoot.innerHTML, /data-cut-card="resuelto"/);
  data.cuts[0].amounts_complete = false;
  state.data = inbox.normalizeInbox(data);
  inbox.openModal('cuts');
  assert.match(modalRoot.innerHTML, /Cortes acumulados \(1\)<\/span><strong>Sin importe verificado/);
});
