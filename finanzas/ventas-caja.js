// Tickets y cortes de la Caja guardados en la nube por mes. Solo consulta: sirve igual con las PC apagadas.
const DIAS_AVISO = 2;
const sinTildes = v => String(v ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const partesRD = iso => new Date(Date.parse(iso) - 4 * 3600000).toISOString();
export const diaRD = iso => partesRD(iso).slice(0, 10);
export const horaRD = iso => {const [h, m] = partesRD(iso).slice(11, 16).split(':'); return `${h % 12 || 12}:${m} ${h < 12 ? 'a. m.' : 'p. m.'}`;};
export const newVentasView = (key = '') => ({key, tipo:'', indice:null, comprobadoEn:'', respaldo:null, meses:new Map(), mes:'', search:'', todo:false, page:0, loading:false, error:'', serial:0});

// Una fecha lleva a su día; un número busca el ticket o el monto; lo demás, artículo, cajero, cliente o forma de pago.
export function leeBusqueda(texto) {
  const q = String(texto || '').trim();
  if (!q) return null;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(q), f = m && [m[1], m[2], m[3]];
  if (!f && (m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d{2})$/.exec(q))) f = [m[3].length === 2 ? '20' + m[3] : m[3], m[2], m[1]];
  if (f) {
    const dia = `${f[0]}-${f[1].padStart(2, '0')}-${f[2].padStart(2, '0')}`, d = new Date(dia + 'T12:00:00Z');
    if (Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === dia) return {dia};
  }
  const n = q.replace(/^(rd)?\$|^#/i, '').replace(/[\s,]/g, '');
  if (/^\d+(\.\d{1,2})?$/.test(n)) return {numero:n.includes('.') ? null : String(Number(n)), centavos:Math.round(Number(n) * 100)};
  return {texto:sinTildes(q)};
}
export function coincide(x, b) {
  if (!b) return true;
  if (b.dia) return diaRD(x.f) === b.dia;
  if (b.texto) return sinTildes([x.c, x.r, x.x, x.q, ...(x.m && Array.isArray(x.m) ? x.m.map(p => p[0]) : [x.m]), ...(x.l || []).map(l => l[0])].join(' ')).includes(b.texto);
  if (x.k === 'c') return [x.o, x.e, x.g, x.d].some(c => Number.isInteger(c) && Math.abs(c) === b.centavos);
  return b.numero !== null && (x.n === b.numero || x.k === 'd' && x.v === b.numero) || x.t === b.centavos;
}
export const mesesDe = view => (view.indice || []).map(m => m.m);
// Se busca en el mes elegido; `todo` amplía la búsqueda a todo el historial.
export const mesesEnVista = view => view.todo ? mesesDe(view) : mesesDe(view).filter(m => m === view.mes);
export function filasEnVista(view) {
  const b = leeBusqueda(view.search), cortes = view.tipo === 'cortes';
  return mesesEnVista(view).flatMap(m => view.meses.get(m) || []).filter(x => (x.k === 'c') === cortes && coincide(x, b)).sort((a, z) => a.f < z.f ? 1 : -1);
}

export function textoRespaldo(r, ahora = Date.now()) {
  if (!r) return {texto:'Respaldo en Google Drive: todavía no hay ninguno.', alerta:false};
  const dia = iso => iso ? `${diaRD(iso).split('-').reverse().join('/')} ${horaRD(iso)}` : 'ninguno todavía';
  const viejo = [r.en, r.archivosEn, r.baseEn].some(v => v && ahora - Date.parse(v) > DIAS_AVISO * 86400000);
  const aviso = {sin_espacio:'Google Drive no tiene espacio: las copias nuevas no están subiendo.', falta_clave:'Falta su clave de recuperación para respaldar la base.',
    fallo:'El último intento no se completó; se repite solo.'}[r.aviso] || (viejo ? 'El respaldo está atrasado. Revise que la PC ERICK esté encendida con Google Drive abierto.' : '');
  return {texto:`Último respaldo entregado a Google Drive: ventas y cortes, ${dia(r.archivosEn)}; base, ${dia(r.baseEn)}. Sube cuando la PC ERICK está encendida; lo ya subido se abre siempre.`, aviso, alerta:Boolean(aviso)};
}

export function ventasHtml(view, {esc, dinero, bloqueFecha, nombreMes}) {
  const cortes = view.tipo === 'cortes', b = leeBusqueda(view.search);
  const nota = (t, extra = '') => `<p class="soft-note"${extra}>${t}</p>`;
  if (view.error && !view.indice) return `<div class="card error-screen" role="alert"><h2>Lectura pendiente</h2><p>${esc(view.error)}</p><button class="primary-btn" data-do="ventas-refresh">Reintentar consulta</button></div>`;
  if (!view.indice) return '<div class="card" role="status" aria-busy="true"><div class="empty">Consultando las ventas de la Caja…</div></div>';
  if (!view.indice.length) return '<div class="card"><div class="empty">Todavía no hay ventas guardadas de esta sucursal.</div></div>';
  const mes = view.indice.find(m => m.m === view.mes), listo = mesesEnVista(view).every(m => view.meses.has(m));
  const linea = (t, v) => v === undefined || v === null || v === '' ? '' : `<div class="info-line"><span>${t}</span><strong>${v}</strong></div>`;
  const plata = c => Number.isInteger(c) ? dinero(c) : undefined;
  const cuando = x => `${esc(nombreMes(diaRD(x.f)))} · ${horaRD(x.f)}`;
  const pill = (t, c = '') => `<span class="facturador-pill ${c}">${esc(t)}</span>`;
  const detalle = x => {
    let titulo, total, estado, cuerpo, clase = '';
    if (x.k === 'c') {
      const d = x.d ?? 0;
      titulo = `Corte de ${esc(x.c || 'cajero sin nombre')}`; total = plata(x.o) ?? 'Sin conteo';
      estado = Number.isInteger(x.d) ? d === 0 ? pill('Cuadró', 'facturador-pill-checked') : pill(`${d < 0 ? 'Faltó' : 'Sobró'} ${dinero(Math.abs(d))}`, d < 0 ? 'facturador-pill-rejected' : 'facturador-pill-pending') : '';
      cuerpo = linea('Caja', esc(x.q || '')) + linea('Esperado', plata(x.e)) + linea('Contado', plata(x.o)) + linea('Efectivo a entregar', plata(x.g)) + linea('Ventas en efectivo', plata(x.ef)) + linea('Tarjeta', plata(x.tj))
        + linea('Transferencia', plata(x.tr)) + linea('Cheque', plata(x.ch)) + linea('Crédito', plata(x.cr)) + linea('Entradas', plata(x.en)) + linea('Salidas', plata(x.sa)) + linea('Ventas', x.nv) + linea('Anulaciones', x.na) + linea('Devoluciones', x.nd) + linea('Nota', esc(x.x || ''));
    } else {
      const dev = x.k === 'd', pagos = Array.isArray(x.m) ? x.m : x.m ? [[x.m, null]] : [];
      titulo = `${dev ? 'Devolución' : 'Ticket'} ${esc(x.n || 'sin número')}`; clase = x.a ? 'muted' : dev ? 'expense-text' : '';
      total = (dev && Number.isInteger(x.t) ? '−' : '') + (Number.isInteger(x.t) ? dinero(x.t) : 'No verificado');
      estado = x.a ? pill('Anulada', 'facturador-pill-rejected') : x.b?.length ? pill('Con devolución', 'facturador-pill-pending') : '';
      cuerpo = linea('Cajero', esc(x.c || 'No indicado')) + linea('Caja', esc(x.q || '')) + linea('Cliente', esc(x.r || '')) + linea('Ticket de la venta', dev ? esc(x.v || '') : '')
        + pagos.map(p => linea(dev ? 'Reembolso' : 'Forma de pago', esc(p[0]) + (Number.isInteger(p[1]) ? ` · ${dinero(p[1])}` : ''))).join('') + linea('Descuento', plata(x.d)) + linea('ITBIS', plata(x.i))
        + (x.a ? linea('Anulada', x.a.f ? cuando({f:x.a.f}) : 'Sí') + linea('Motivo', esc(x.a.x || '')) : '') + linea('Motivo', dev ? esc(x.x || '') : '')
        + (x.b || []).map(d => linea(`Devolución ${esc(d[0])}`, `${cuando({f:d[1]})}${Number.isInteger(d[2]) ? ` · −${dinero(d[2])}` : ''}`)).join('')
        + (x.l?.length ? `<ul class="facturador-items">${x.l.map(l => `<li>${esc(l[0])} × ${esc(l[1])}${Number.isInteger(l[2]) ? ` · ${dinero(l[2])}` : ''}</li>`).join('')}</ul>` : '');
    }
    return `<details class="facturador-sale"><summary>${bloqueFecha(diaRD(x.f))}<span class="facturador-sale-id"><b>${titulo}</b><small>${horaRD(x.f)}${x.k === 'c' ? '' : ` · ${esc(x.r || x.c || '')}`}</small></span><strong class="facturador-sale-amount ${clase}">${total}</strong><span class="facturador-sale-chevron" aria-hidden="true"></span><span class="facturador-sale-status">${estado}</span></summary><div class="facturador-sale-body">${cuerpo}</div></details>`;
  };
  const filas = filasEnVista(view), ultima = Math.max(0, Math.ceil(filas.length / 30) - 1), page = Math.min(view.page, ultima);
  const respaldo = textoRespaldo(view.respaldo), que = cortes ? 'cortes' : 'tickets';
  const lista = listo ? filas.slice(page * 30, page * 30 + 30).map(detalle).join('') || `<div class="empty">${b ? `No hay ${que} que coincidan.` : `No hay ${que} en este mes.`}</div>`
    : view.error ? `<div class="empty" role="alert">${esc(view.error)} <button class="text-link" type="button" data-do="ventas-refresh">Reintentar</button></div>` : `<div class="empty" role="status">${view.todo ? 'Buscando en todo el historial…' : 'Abriendo…'}</div>`;
  return `<div class="card facturador-filter"><label class="field-label" for="ventas-mes">Mes</label>
   <select class="field-select" id="ventas-mes" name="ventas-mes">${[...view.indice].reverse().map(m => `<option value="${m.m}" ${m.m === view.mes ? 'selected' : ''}>${esc(nombreMes(m.m))}</option>`).join('')}</select>
   ${nota(`Guardado en la nube · comprobado el ${esc(nombreMes(diaRD(view.comprobadoEn)))}, ${horaRD(view.comprobadoEn)}`)}</div>
  ${mes ? `<section class="card facturador-totals" aria-label="Totales del mes"><div class="facturador-net"><p>${cortes ? 'Cortes del mes' : 'Vendido en la Caja'} <span>DOP</span></p><strong>${cortes ? mes.c : dinero(mes.t)}</strong></div>${cortes ? '' : `<dl class="facturador-totals-grid"><div><dt>Tickets</dt><dd>${mes.v}</dd></div><div><dt>Anulados</dt><dd>${mes.a}</dd></div><div><dt>Devuelto</dt><dd>${mes.d ? '−' : ''}${dinero(mes.d)}</dd></div><div><dt>Cortes</dt><dd>${mes.c}</dd></div></dl>`}</section>` : ''}
  <form id="ventas-search" class="card facturador-search" role="search" aria-label="Búsqueda de ${que}"><label class="field-label" for="ventas-query">Buscar ${que}</label>
   <div class="facturador-search-fields"><input class="field-control" id="ventas-query" maxlength="80" inputmode="search" autocomplete="off" placeholder="${cortes ? 'Fecha, cajero o monto' : 'Fecha, número o monto'}" value="${esc(view.search)}"><button class="secondary-btn" type="submit">Buscar</button></div>
   ${view.search ? '<button type="button" class="facturador-search-clear" data-do="ventas-search-clear">Quitar búsqueda</button>' : ''}</form>
  <div class="section-head"><h2 id="facturador-results-heading" tabindex="-1">${cortes ? 'Cortes' : 'Tickets'}</h2><small>${listo ? filas.length : ''}</small></div>
  <div class="card facturador-sales-list">${lista}</div>
  ${listo && ultima ? `<div class="btn-pair facturador-pagination"><button class="secondary-btn" data-do="ventas-page" data-step="-1" ${page === 0 ? 'disabled' : ''}>Anterior</button><button class="secondary-btn" data-do="ventas-page" data-step="1" ${page === ultima ? 'disabled' : ''}>Siguiente</button></div>${nota(`Página ${page + 1} de ${ultima + 1}`)}` : ''}
${b && !b.dia && listo ? view.todo ? nota('Se buscó en todo el historial guardado.') : view.indice.length > 1 ? '<button class="secondary-btn full" type="button" data-do="ventas-todo">Buscar en todo el historial</button>' : '' : ''}
  ${nota(esc(respaldo.texto))}${respaldo.alerta ? nota(esc(respaldo.aviso), ' role="alert"') : ''}`;
}
