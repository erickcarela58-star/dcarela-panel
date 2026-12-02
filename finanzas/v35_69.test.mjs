import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { readInvoiceCaptures, renderReviewQueueHtml, pendingReviewCuts, reviewCardText } from './review-queue.js';
import { unrecordedExpenseBlock, unrecordedExpenseFieldsHtml } from './reconcile-guard.js';

const read = (file) => fs.readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8');
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
));
const money = (cents, currency = 'DOP') => `${currency} ${(cents / 100).toFixed(2)}`;
const render = (data, extra = {}) => renderReviewQueueHtml({ data, error: '', copyAt: null, ...extra }, { esc, money });

// Mismos nombres de campo que guardan capta-facturas.cjs y correo-captura.cjs.
const whatsappCapture = (extra = {}) => ({
  id: 'wa-abc', business_id: 'dcarela', origen: 'whatsapp', linea: 'web', mensaje_id: 'SECRETO-MENSAJE', wamid: 'SECRETO-WAMID',
  recibido_en: '2026-11-29T14:30:00.000Z', tipo_archivo: 'image/jpeg', nombre_archivo: 'factura.jpg', pie: 'papel de foto',
  media_id: 'fbs:SECRETO-RUTA', sha256: 'SECRETO-HUELLA', tamano: 1200, archivo_estado: 'guardado', duplicado_de: null,
  lectura_estado: 'leida', estado: 'por_revisar',
  lectura_sugerida: { tipo: 'fiscal_invoice', proveedor: 'Suplidor Prueba', rnc: '101000000', ncf: 'B0100000001',
    fecha: '2026-11-28', total_centavos: 123450, itbis_centavos: 18831, moneda: 'DOP', confianza: 0.8 },
  ...extra,
});
const mailCapture = (extra = {}) => ({
  id: 'mail-abc', business_id: 'dcarela', origen: 'correo', cuenta_gmail: 'SECRETO-CUENTA@example.test', mensaje_id: 'SECRETO-MENSAJE',
  remitente: 'Cobros <cobros@example.test>', asunto: 'Su factura', recibido_en: 'Thu, 27 Nov 2026 10:00:00 GMT',
  clasificacion: 'factura_servicio', motivo: 'Factura detectada', proveedor: 'Servicio Prueba', monto_centavos: 5000, moneda: 'USD',
  referencia: 'REF-1', adjuntos: [{ media_id: 'fbs:SECRETO-RUTA', nombre: 'a.pdf', sha256: 'SECRETO-HUELLA' }],
  ya_anotado_antes: true, estado: 'por_revisar', ...extra,
});
const cut = (extra = {}) => ({
  id: 'c1', kind: 'pos_cut', title: 'Corte TPV POS A1', date: '2026-11-29', cutTime: '8:10 PM', cashier: 'Caja', turnoId: 't1',
  systemCentavos: 500000, reportedCentavos: 495000, differenceCentavos: -5000, amountsComplete: true, status: 'pending_review', ...extra,
});

test('35.69 las capturas del servidor llegan sin identificadores, rutas, huellas ni cuenta de correo', () => {
  const read69 = readInvoiceCaptures({ invoiceCaptures: [whatsappCapture(), mailCapture()], invoiceCapturesTotal: 2 });
  assert.equal(read69.invoiceCapturesState, 'ok');
  assert.equal(read69.invoiceCapturesTotal, 2);
  assert.equal(read69.invoiceCaptures.length, 2);
  assert.doesNotMatch(JSON.stringify(read69), /SECRETO/);
});

test('35.69 distingue lista no enviada, lectura fallida y lista vacía: nunca inventa un cero', () => {
  assert.deepEqual(readInvoiceCaptures({ ok: true }), { invoiceCaptures: [], invoiceCapturesTotal: null, invoiceCapturesState: 'missing' });
  assert.deepEqual(readInvoiceCaptures({ invoiceCaptures: [], invoiceCapturesTotal: null, invoiceCapturesError: true }),
    { invoiceCaptures: [], invoiceCapturesTotal: null, invoiceCapturesState: 'error' });
  assert.deepEqual(readInvoiceCaptures({ invoiceCaptures: [], invoiceCapturesTotal: 0 }),
    { invoiceCaptures: [], invoiceCapturesTotal: 0, invoiceCapturesState: 'ok' });

  const missing = render({ cuts: [], ...readInvoiceCaptures({ ok: true }) });
  assert.match(missing, /no incluyó las facturas captadas/);
  assert.doesNotMatch(missing, /No hay facturas captadas/);
  const failed = render({ cuts: [], ...readInvoiceCaptures({ invoiceCaptures: [], invoiceCapturesTotal: null, invoiceCapturesError: true }) });
  assert.match(failed, /No se pudieron leer las facturas captadas/);
  assert.doesNotMatch(failed, /No hay facturas captadas/);
  const empty = render({ cuts: [], ...readInvoiceCaptures({ invoiceCaptures: [], invoiceCapturesTotal: 0 }) });
  assert.match(empty, /No hay facturas captadas por revisar/);
});

test('35.69 sin buzón leído no afirma que no hay nada por revisar', () => {
  const html = render(null, { error: 'Sin <conexión>' });
  assert.match(html, /no se sabe cuántos hay/);
  assert.match(html, /Sin &lt;conexión&gt;/);
  assert.doesNotMatch(html, /No hay facturas|No hay cortes/);
});

test('35.69 si falla una actualización avisa que la lista puede estar vieja', () => {
  const html = render({ cuts: [], ...readInvoiceCaptures({ invoiceCaptures: [], invoiceCapturesTotal: 0 }) }, { error: 'timeout' });
  assert.match(html, /lectura anterior/);
});

test('35.69 escapa todo texto que viene de WhatsApp, correo, la IA y la Caja', () => {
  const evil = '"><img src=x onerror=alert(1)><script>alert(2)</script>\'';
  const data = {
    cuts: [cut({ title: evil, cashier: evil, shift: evil, date: evil, cutTime: evil, status: evil, turnoId: '', kind: evil })],
    ...readInvoiceCaptures({
      invoiceCaptures: [
        whatsappCapture({ pie: evil, nombre_archivo: evil, tipo_archivo: evil, recibido_en: evil, archivo_estado: evil, lectura_estado: 'leida',
          lectura_sugerida: { tipo: evil, proveedor: evil, rnc: evil, ncf: evil, fecha: evil, total_centavos: evil, itbis_centavos: evil, moneda: evil, confianza: evil } }),
        mailCapture({ remitente: evil, asunto: evil, recibido_en: evil, clasificacion: evil, motivo: evil, proveedor: evil, moneda: evil, referencia: evil }),
        mailCapture({ origen: evil }),
      ],
      invoiceCapturesTotal: 3,
    }),
  };
  const html = render(data, { error: evil, copyAt: evil });
  assert.doesNotMatch(html, /<img|<script|onerror=alert\(1\)>/);
  assert.match(html, /&lt;img src=x/);
});

test('35.69 la lista Por revisar es de solo lectura: sin controles, enlaces ni acciones', () => {
  const html = render({ cuts: [cut(), cut({ id: 'c2', kind: 'cash_cut', status: 'awaiting_confirmation' })],
    ...readInvoiceCaptures({ invoiceCaptures: [whatsappCapture(), mailCapture()], invoiceCapturesTotal: 2 }) });
  assert.doesNotMatch(html, /<(button|input|select|textarea|form|a)\b/i);
  assert.doesNotMatch(html, /\sdata-|\son[a-z]+=|href=|src=/i);
  assert.match(html, /Solo lectura/);
  assert.match(html, /no está registrada como gasto/);
});

test('35.69 muestra los datos captados y marca la lectura de IA como sin verificar', () => {
  const html = render({ cuts: [], ...readInvoiceCaptures({ invoiceCaptures: [whatsappCapture(), mailCapture()], invoiceCapturesTotal: 2 }) });
  assert.match(html, /Suplidor Prueba/);
  assert.match(html, /B0100000001/);
  assert.match(html, /DOP 1234\.50/);
  assert.match(html, /sin verificar/);
  assert.match(html, /Servicio Prueba/);
  assert.match(html, /USD 50\.00/);
  assert.match(html, /Ya estaba anotado/);
  assert.match(html, /29\/11\/26|29\/11\/2026/);
});

test('35.69 no rotula como pesos un importe de moneda desconocida ni muestra importes que no llegaron', () => {
  const html = render({ cuts: [], ...readInvoiceCaptures({ invoiceCaptures: [
    mailCapture({ moneda: null, monto_centavos: 7700 }),
    mailCapture({ moneda: 'USD', monto_centavos: null }),
    whatsappCapture({ lectura_sugerida: { proveedor: 'X', total_centavos: null, moneda: 'USD' } }),
  ], invoiceCapturesTotal: 3 }) });
  assert.match(html, /77\.00 \(moneda sin confirmar\)/);
  assert.doesNotMatch(html, /DOP 77\.00|USD 0\.00|DOP 0\.00/);
});

test('35.69 avisa de archivo pendiente, repetido y de la lista recortada', () => {
  const html = render({ cuts: [], ...readInvoiceCaptures({ invoiceCaptures: [
    whatsappCapture({ archivo_estado: 'pendiente_descarga', lectura_estado: 'sin_leer', lectura_sugerida: undefined }),
    whatsappCapture({ id: 'wa-2', duplicado_de: 'wa-abc' }),
  ], invoiceCapturesTotal: 75 }) });
  assert.match(html, /Archivo pendiente de descarga/);
  assert.match(html, /Posible repetida/);
  assert.match(html, /2 más recientes de 75/);
  assert.match(html, /\(75\)/);
});

test('35.69 los cortes por revisar excluyen los confirmados y no inventan importes incompletos', () => {
  const cuts = [cut(), cut({ id: 'ok', status: 'confirmed' }), cut({ id: 'ok2', status: 'validated' }),
    cut({ id: 'inc', amountsComplete: false, reportedCentavos: 500000, differenceCentavos: 0, status: 'needs_review' })];
  assert.deepEqual(pendingReviewCuts({ cuts }).map((c) => c.id), ['c1', 'inc']);
  const html = render({ cuts: [cuts[3]], ...readInvoiceCaptures({ invoiceCaptures: [], invoiceCapturesTotal: 0 }) });
  assert.match(html, /Importes incompletos/);
  assert.doesNotMatch(html, /DOP 5000\.00/);
});

test('35.69 en la copia sin SERVICIOS la lista dice de qué hora es', () => {
  const html = render({ cuts: [cut()], ...readInvoiceCaptures({ invoiceCaptures: [mailCapture()], invoiceCapturesTotal: 1 }) },
    { copyAt: '2026-11-30T12:00:00.000Z' });
  assert.match(html, /Copia sin conexión/);
  assert.match(html, /Servicio Prueba/);
  assert.match(html, /DOP 4950\.00/);
});

test('35.69 la tarjeta de inicio solo aparece con facturas captadas o con una lectura fallida', () => {
  assert.equal(reviewCardText(null), null);
  assert.equal(reviewCardText({ cuts: [cut()], ...readInvoiceCaptures({ invoiceCaptures: [], invoiceCapturesTotal: 0 }) }), null);
  assert.equal(reviewCardText({ cuts: [], ...readInvoiceCaptures({ ok: true }) }), null);
  assert.match(reviewCardText({ cuts: [cut()], ...readInvoiceCaptures({ invoiceCaptures: [mailCapture()], invoiceCapturesTotal: 1 }) }).title, /1 factura captada por revisar/);
  assert.match(reviewCardText({ cuts: [], ...readInvoiceCaptures({ invoiceCapturesError: true, invoiceCaptures: [] }) }).title, /sin leer/);
});

test('35.69 el buzón real de la PWA conserva las facturas captadas al normalizar la respuesta', async () => {
  const previous = { window: globalThis.window, document: globalThis.document, location: globalThis.location };
  globalThis.window = {};
  globalThis.document = { readyState: 'loading', addEventListener() {} };
  globalThis.location = { search: '', href: 'https://panel.example.test/finanzas/' };
  try {
    await import('./v35-26-inbox-fiscal.js');
    const data = globalThis.window.DcarelaInboxFiscal.normalizeInbox({ ok: true, cuts: [], invoiceCaptures: [mailCapture()], invoiceCapturesTotal: 1 });
    assert.equal(data.invoiceCapturesState, 'ok');
    assert.equal(data.invoiceCaptures[0].provider, 'Servicio Prueba');
    assert.equal(data.invoiceCapturesTotal, 1);
  } finally {
    Object.assign(globalThis, previous);
  }
});

test('35.69 la ventana Por revisar está conectada al buzón y al centro de avisos', () => {
  const inbox = read('v35-26-inbox-fiscal.js');
  assert.match(inbox, /type === 'review'/);
  assert.match(inbox, /data-jump-modal="review"/);
  assert.match(inbox, /renderReviewCard\(\)/);
  assert.match(read('sw.js'), /'\.\/review-queue\.js\?v=35\.76'/);
  assert.match(read('sw.js'), /'\.\/reconcile-guard\.js\?v=35\.76'/);
});

test('35.69 gastos no documentados viene desmarcado, con aviso y pregunta de antes o después del conteo', () => {
  const html = unrecordedExpenseFieldsHtml();
  assert.match(html, /name="reconcile-unrecorded-expense"/);
  assert.doesNotMatch(html, /\bchecked\b/);
  assert.match(html, /contarían dos veces/);
  assert.match(html, /hora en que guarda/);
  assert.match(html, /antes o después del conteo/);
  for (const value of ['ninguno', 'despues', 'antes']) assert.match(html, new RegExp(`name="reconcile-expense-timing" value="${value}"`));
});

test('35.69 marcar el faltante como gasto exige una respuesta que no duplique gastos', () => {
  assert.equal(unrecordedExpenseBlock({ unrecorded: false, timing: '' }), '');
  assert.equal(unrecordedExpenseBlock({ unrecorded: false, timing: 'antes' }), '');
  assert.match(unrecordedExpenseBlock({ unrecorded: true, timing: '' }), /antes o después/);
  assert.match(unrecordedExpenseBlock({ unrecorded: true, timing: 'cualquiera' }), /antes o después/);
  assert.match(unrecordedExpenseBlock({ unrecorded: true, timing: 'antes' }), /dos veces/);
  assert.equal(unrecordedExpenseBlock({ unrecorded: true, timing: 'despues' }), '');
  assert.equal(unrecordedExpenseBlock({ unrecorded: true, timing: 'ninguno' }), '');
});

test('35.69 la pantalla de conciliación usa la guarda antes de guardar', () => {
  const app = read('app.js');
  assert.match(app, /function modalReconcile\(\)[\s\S]{0,1500}\$\{unrecordedExpenseFieldsHtml\(\)\}/);
  assert.doesNotMatch(app, /reconcile-unrecorded-expense" value="1" checked/);
  const save = app.slice(app.indexOf("if(action==='reconcile-save')"), app.indexOf("if(action==='movement-edit')"));
  assert.ok(save.indexOf('unrecordedExpenseBlock(') > 0);
  assert.ok(save.indexOf('unrecordedExpenseBlock(') < save.indexOf("commit('fin.account.reconcile'"));
  assert.match(save, /gastoNoDocumentado:unrecorded,/);
});

test('35.69 el acceso y las cabeceras de la PWA no muestran el rótulo Firebase', () => {
  const visible = read('app.js') + read('v35-26-inbox-fiscal.js') + read('index.html') + read('plaza.html');
  assert.doesNotMatch(visible, /Firebase CRM|Base Firebase|Libro Firebase|Firebase \(erikccarela\)|Base de datos Firestore|Base de datos · Firestore/);
});


test('Por revisar muestra primero los cortes si también hay correos pendientes', () => {
  const html = render({ cuts: [cut()], ...readInvoiceCaptures({ invoiceCaptures: [mailCapture()], invoiceCapturesTotal: 1 }) });
  assert.ok(html.indexOf('Cortes por revisar') < html.indexOf('Facturas y recibos captados'));
});
