/* Lista «Por revisar»: facturas captadas (WhatsApp o correo) y cortes pendientes que trae pwaFinanceInbox.
   La bandeja «Por revisar» es de solo lectura. El modal de cortes puede solicitar un control propio.
   Los nombres de campo del servidor son los de capta-facturas.cjs y correo-captura.cjs. */

const MAX_CAPTURES = 60;
const MAX_TEXT = 500;
const CURRENCIES = { DOP: 'DOP', 'RD$': 'DOP', USD: 'USD', 'US$': 'USD', EUR: 'EUR', COP: 'COP' };
const CUT_STATUS = {
  pending_review: 'Por revisar',
  needs_review: 'Requiere revisión',
  awaiting_confirmation: 'Esperando confirmación',
  discrepancy: 'Con diferencia',
  mismatch_reported: 'Diferencia reportada',
  awaiting_panel_reconciliation: 'Pendiente de conciliación',
};
const completedCuts = new Set(['validated', 'validated_with_difference', 'confirmed']);

const text = (value) => (typeof value === 'string' ? value.trim().slice(0, MAX_TEXT) : '');
const cents = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : null);
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

function readSuggestion(raw) {
  if (!isRecord(raw)) return null;
  return {
    provider: text(raw.proveedor),
    rnc: text(raw.rnc),
    ncf: text(raw.ncf),
    date: text(raw.fecha),
    totalCents: cents(raw.total_centavos),
    taxCents: cents(raw.itbis_centavos),
    currency: text(raw.moneda),
  };
}

// Solo pasa lo que se muestra: ni identificadores de mensaje, rutas de archivo, huellas ni la cuenta de correo.
function readCapture(raw) {
  return {
    source: text(raw.origen),
    receivedAt: text(raw.recibido_en),
    fileType: text(raw.tipo_archivo),
    fileName: text(raw.nombre_archivo),
    caption: text(raw.pie),
    fileState: text(raw.archivo_estado),
    duplicate: Boolean(raw.duplicado_de),
    readingState: text(raw.lectura_estado),
    suggestion: readSuggestion(raw.lectura_sugerida),
    sender: text(raw.remitente),
    subject: text(raw.asunto),
    classification: text(raw.clasificacion),
    reason: text(raw.motivo),
    provider: text(raw.proveedor),
    amountCents: cents(raw.monto_centavos),
    currency: text(raw.moneda),
    reference: text(raw.referencia),
    attachments: Array.isArray(raw.adjuntos) ? raw.adjuntos.length : 0,
    alreadyNoted: raw.ya_anotado_antes === true,
    inBanks: raw.en_bancos === true,
  };
}

export function readInvoiceCaptures(source) {
  const raw = isRecord(source) ? source : {};
  if (raw.invoiceCapturesError === true) {
    return { invoiceCaptures: [], invoiceCapturesTotal: null, invoiceCapturesState: 'error' };
  }
  if (!Array.isArray(raw.invoiceCaptures)) {
    return { invoiceCaptures: [], invoiceCapturesTotal: null, invoiceCapturesState: 'missing' };
  }
  const invoiceCaptures = raw.invoiceCaptures
    .filter((row) => isRecord(row) && (row.estado === undefined || row.estado === 'por_revisar'))
    .slice(0, MAX_CAPTURES)
    .map(readCapture);
  const total = raw.invoiceCapturesTotal;
  return {
    invoiceCaptures,
    invoiceCapturesTotal: Number.isSafeInteger(total) && total >= invoiceCaptures.length ? total : null,
    invoiceCapturesState: 'ok',
  };
}

export function pendingReviewCuts(data) {
  return (Array.isArray(data?.cuts) ? data.cuts : [])
    .filter((cut) => cut && !completedCuts.has(cut.status));
}

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

// `cutsAlone`: en solo lectura no hay tarjeta de cortes, así que los pendientes por sí solos también llevan a esta lista.
export function reviewCardText(data, { cutsAlone = false, fromCopy = data?.inboxFromCopy } = {}) {
  if (!data) return null;
  const cuts = pendingReviewCuts(data).length;
  const cutsText = plural(cuts, 'corte por revisar', 'cortes por revisar');
  const detail = fromCopy ? 'Cortes en la copia' : cutsText;
  if (data.invoiceCapturesState === 'error') {
    return { title: 'Facturas captadas sin leer', detail: `No se sabe cuántas hay · ${detail}` };
  }
  const total = data.invoiceCapturesTotal ?? data.invoiceCaptures?.length ?? 0;
  if (!total) {
    return cutsAlone && cuts ? { title: fromCopy ? `Cortes en la copia (${cuts})` : cutsText, detail: 'Solo lectura: no se mueve dinero' } : null;
  }
  return { title: plural(total, 'factura captada por revisar', 'facturas captadas por revisar'), detail: `Sin registrar como gasto · ${detail}` };
}

function formatWhen(value) {
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return value || 'Sin fecha';
  return new Intl.DateTimeFormat('es-DO', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Santo_Domingo' }).format(new Date(ms));
}

function amountText(value, currency, money) {
  if (value === null) return '';
  const known = CURRENCIES[String(currency).toUpperCase()];
  return known ? money(value, known) : `${(value / 100).toFixed(2)} (moneda sin confirmar)`;
}

function sourceLabel(source) {
  if (source === 'whatsapp') return 'WhatsApp';
  return source === 'correo' ? 'Correo' : 'Origen sin identificar';
}

// La lectura de WhatsApp solo trae importes cuando están en pesos o el recibo no indica moneda.
function suggestionLines(item, money) {
  const s = item.suggestion;
  if (!s) {
    if (item.source !== 'whatsapp') return [];
    return [['Lectura', item.readingState === 'no_se_pudo' ? 'No se pudo leer: revise el archivo' : 'Todavía sin leer']];
  }
  const total = amountText(s.totalCents, s.currency || 'DOP', money);
  const tax = amountText(s.taxCents, s.currency || 'DOP', money);
  return [
    ['Lectura sugerida por IA', 'sin verificar con el original'],
    ['Proveedor', s.provider], ['RNC', s.rnc], ['NCF', s.ncf], ['Fecha del recibo', s.date],
    ['Total', total], ['ITBIS', tax], ['Moneda', total ? '' : s.currency],
  ];
}

function captureLines(item, money) {
  return [
    ['De', item.sender], ['Asunto', item.subject], ['Proveedor detectado', item.provider],
    ['Importe detectado', amountText(item.amountCents, item.currency, money)],
    ['Referencia', item.reference], ['Tipo', item.classification], ['Motivo', item.reason],
    ['Archivo', item.fileName || item.fileType], ['Nota', item.caption],
    ['Adjuntos', item.attachments ? String(item.attachments) : ''],
    ...suggestionLines(item, money),
  ];
}

function warnings(item) {
  return [
    item.fileState === 'pendiente_descarga' ? 'Archivo pendiente de descarga' : '',
    item.duplicate ? 'Posible repetida: mismo archivo que otra captura' : '',
    item.alreadyNoted ? 'Ya estaba anotado el correo: compruebe que no esté registrado' : '',
    item.inBanks ? 'También está en Bancos como propuesta: decídalo allí para no duplicarlo' : '',
  ].filter(Boolean);
}

function linesHtml(lines, esc) {
  return lines.filter(([, value]) => value)
    .map(([label, value]) => `<div class="info-line"><span>${esc(label)}</span><strong style="overflow-wrap:anywhere;min-width:0;text-align:right">${esc(value)}</strong></div>`)
    .join('');
}

const cardHtml = (title, subtitle, body, esc) => `<div class="card" style="padding:12px;margin-bottom:10px;overflow-wrap:anywhere">
  <div style="font-size:14px;font-weight:700">${esc(title)}</div>
  <div style="font-size:12px;opacity:.78;margin:3px 0 6px">${esc(subtitle)}</div>${body}</div>`;

function captureHtml(item, { esc, money }) {
  const title = `${sourceLabel(item.source)} · ${item.suggestion?.provider || item.provider || item.subject || item.fileName || 'Captura sin nombre'}`;
  const alerts = warnings(item).map((warning) => `<div class="notice warning">${esc(warning)}</div>`).join('');
  return cardHtml(title, `Recibido: ${formatWhen(item.receivedAt)}`, linesHtml(captureLines(item, money), esc) + alerts, esc);
}

function cutTitle(cut) {
  if (cut.kind === 'cash_cut') return 'Cierre de Caja';
  return cut.turnoId ? 'Corte de turno' : String(cut.title || 'Corte');
}

function cutHtml(cut, { esc, money, allowPosReview = false, showCutFiles = false, enEspera = null }) {
  const amounts = [cut.systemCentavos, cut.reportedCentavos, cut.differenceCentavos];
  const complete = cut.amountsComplete === true && amounts.every(Number.isSafeInteger)
    && cut.reportedCentavos - cut.systemCentavos === cut.differenceCentavos;
  const lines = [
    ['Estado', CUT_STATUS[cut.status] || String(cut.status || 'Sin estado')], ['Código de corte', cut.report_code],
    ['Cajero', cut.cashier], ['Turno', cut.shift],
    ...(complete
      ? [['Esperado', money(cut.systemCentavos, 'DOP')], ['Contado o reportado', money(cut.reportedCentavos, 'DOP')], ['Diferencia', money(cut.differenceCentavos, 'DOP')]]
      : [['Importes', 'Importes incompletos o que no cuadran: verifique en Caja']]),
  ];
  const MV = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const vf = (f) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(f ?? '')); return m ? `${Number(m[3])} ${MV[Number(m[2]) - 1]} ${m[1]}` : f; };
  const vh = (t) => { const m = /^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s?m\.?$/i.exec(String(t ?? '').trim()); return m ? `${Number(m[1])}:${m[2] || '00'} ${m[3].toUpperCase()}M` : t; };
  const when = [vf(cut.date), vh(cut.cutTime)].filter(Boolean).join(' · ') || 'Sin fecha';
  const canReview = allowPosReview && complete && cut.kind === 'pos_cut' && cut.id
    && cut.updatedAt && ['pending_review','needs_review'].includes(cut.status);
  const action = enEspera?.has(cut.id) ? '<span class="soft-note">Revisión anotada · pendiente de confirmar</span>' : canReview ? `<button type="button" class="secondary-btn" data-pos-cut-review="${esc(cut.id)}">${cut.differenceCentavos ? 'Validar con diferencia' : 'Validar corte'}</button>` : '';
  const attachments = showCutFiles && cut.kind==='pos_cut' && cut.id
    ? `<button type="button" class="secondary-btn" data-cut-files="${esc(cut.id)}">Adjuntos</button>` : '';
  return cardHtml(cutTitle(cut), when, linesHtml(lines, esc) + (action || attachments ? `<div class="cut-files-actions">${action}${attachments}</div>` : ''), esc);
}

const noteHtml = (message) => `<p class="soft-note">${message}</p>`;
const sectionHtml = (title, body) => `<h3 style="margin:18px 0 8px">${title}</h3>${body}`;

function invoicesSection(data, deps) {
  if (data.invoiceCapturesState === 'error') {
    return sectionHtml('Facturas y recibos captados', '<div class="notice warning" role="alert">No se pudieron leer las facturas captadas: no se sabe cuántas hay. Actualice más tarde.</div>');
  }
  if (data.invoiceCapturesState !== 'ok') {
    return sectionHtml('Facturas y recibos captados', noteHtml('Esta lectura del servidor no incluyó las facturas captadas: no se sabe cuántas hay.'));
  }
  const items = data.invoiceCaptures || [];
  const total = data.invoiceCapturesTotal;
  if (!items.length) {
    return sectionHtml('Facturas y recibos captados', noteHtml(total === 0 ? 'No hay facturas captadas por revisar en esta sucursal.' : 'No llegó el detalle de las facturas captadas.'));
  }
  const clipped = total !== null && total > items.length ? noteHtml(`Se muestran las ${items.length} más recientes de ${total}.`) : '';
  return sectionHtml(`Facturas y recibos captados (${total ?? items.length})`, clipped + items.map((item) => captureHtml(item, deps)).join(''));
}

export function financeTotalsHtml(totals, businessId, {esc, money}) {
  if (!totals || totals.businessId !== businessId) return '';
  const {sales, cuts} = totals;
  const countsValid = row => row && Number.isSafeInteger(row.records) && row.records >= 0
    && Number.isSafeInteger(row.verified) && row.verified >= 0 && row.verified <= row.records;
  const physical = businessId === 'dcarela' && totals.source === 'pos';
  if ((!physical && !(businessId === 'plaza-artesanal' && totals.source === 'sync'))
      || !countsValid(sales) || !countsValid(cuts)
      || ![sales.amount, cuts.expected, cuts.counted, cuts.counted-cuts.expected].every(Number.isSafeInteger)
      || !Number.isFinite(Date.parse(totals.asOf))) return '';
  const lines = [
    ['Ventas vigentes con importe (' + sales.verified + ')', money(sales.amount, 'DOP')],
    ['Efectivo esperado', money(cuts.expected, 'DOP')],
    ['Efectivo contado', money(cuts.counted, 'DOP')],
    ['Diferencia de los cierres', money(cuts.counted-cuts.expected, 'DOP')],
    ['Cierres con importes comparables', cuts.verified + ' de ' + cuts.records],
  ];
  if (sales.records > sales.verified) lines.push(['Ventas sin importe verificable', String(sales.records-sales.verified)]);
  if (sales.latest) lines.push(['Última venta en la fuente', formatWhen(sales.latest)]);
  if (cuts.latest) lines.push(['Último cierre en la fuente', formatWhen(cuts.latest)]);
  return cardHtml('Ventas y cierres acumulados', (physical ? 'Caja Central' : 'Eventos recibidos de Plaza')
    + ' · Consulta del ' + formatWhen(totals.asOf), linesHtml(lines, esc), esc);
}

function receivedCutsHtml(data, fromCopy, {esc, money, enEspera}) {
  if (!data?.recentCuts?.length) return '';
  const checked = data.cutProjectionChecked === true;
  let cuts = data.recentCuts.filter(cut => cut.review_state === 'awaiting_projection');
  if (!checked && fromCopy && !data.reviewedCutsError) {
    // Las copias anteriores no incluían el estado de proyección de cada cierre.
    const conFicha = [...(data.cuts || []), ...(data.reviewedCuts || [])];
    const ultimaFicha = Math.max(0, ...conFicha.map(cut => Date.parse(cut.closed_at || cut.closedAt || '') || 0));
    cuts = ultimaFicha ? data.recentCuts.filter(cut =>
      cut.received_at_cloud && Date.parse(cut.closed_at || '') > ultimaFicha) : [];
  }
  if (!cuts.length) return '';
  const title = checked ? 'Recibidos de Caja · esperando revisión' : 'Cierres posteriores al listado de revisión';
  const note = fromCopy && enEspera ? 'Podrá revisarlo cuando vuelva la conexión completa y aparezca su ficha.' : fromCopy ? 'La revisión estará disponible cuando vuelva SERVICIOS y el cierre tenga ficha.'
    : 'Caja ya envió el cierre. Podrá revisarlo cuando aparezca su ficha.';
  const rows = cuts.map(cut => {
    const code = cut.report_code ? ' · ' + cut.report_code : '';
    return cardHtml('Cierre de Caja' + code, formatWhen(cut.closed_at), linesHtml([
      ['Esperado', money(cut.expected_centavos, 'DOP')],
      ['Contado', money(cut.counted_centavos, 'DOP')],
      ['Diferencia', money(cut.difference_centavos, 'DOP')],
    ], esc), esc);
  });
  return sectionHtml(title + ' (' + cuts.length + ')', noteHtml(note) + rows.join(''));
}

export function renderPendingCutsHtml(data, {fromCopy = data?.inboxFromCopy, ...deps}) {
  const cuts = pendingReviewCuts(data);
  const title = fromCopy ? 'Cortes en la copia' : 'Cortes por revisar';
  const received = receivedCutsHtml(data, fromCopy, deps);
  if (!data || (!cuts.length && Number(data.counts?.cuts) > 0)) {
    return sectionHtml(title, noteHtml('El detalle de los cortes todavía no está disponible.')) + received;
  }
  if (!cuts.length) return received || sectionHtml(title, noteHtml(fromCopy ? 'La copia no contiene cortes por revisar.' : 'No hay cortes por revisar en esta lectura.'));
  const safeDeps = fromCopy && !deps.enEspera ? {...deps, allowPosReview: false} : deps;
  return sectionHtml(`${title} (${cuts.length})`, cuts.map(cut => cutHtml(cut, safeDeps)).join('')) + received;
}

export function renderReviewQueueHtml({ data, error, copyAt, fromCopy = Boolean(copyAt) || data?.inboxFromCopy }, deps) {
  const { esc } = deps;
  const intro = noteHtml('Solo lectura. Estar en esta lista no registra nada: una factura captada no está registrada como gasto ni entra al 606. Antes de anotar un gasto, compruebe que no esté ya anotado.');
  const copy = copyAt
    ? `<div class="notice" role="status">Copia sin conexión del ${esc(formatWhen(String(copyAt)))}: lo captado después no aparece.</div>`
    : (fromCopy ? '<div class="notice" role="status">Esta bandeja muestra la copia de Finanzas.</div>' : '');
  if (!data) {
    const cause = error ? `<div class="notice warning" role="alert">${esc(error)}</div>` : '';
    return `${intro}${copy}${cause}${noteHtml('Todavía no se ha podido leer el buzón: no se sabe cuántos hay por revisar.')}`;
  }
  const stale = error
    ? `<div class="notice warning" role="alert">No se pudo actualizar (${esc(error)}). Esto es de una lectura anterior.</div>`
    : '';
  const cuts = renderPendingCutsHtml(data, {...deps, fromCopy});
  const invoices = invoicesSection(data, deps);
  const sections = pendingReviewCuts(data).length ? cuts + invoices : invoices + cuts;
  return `${intro}${copy}${stale}${sections}`;
}
