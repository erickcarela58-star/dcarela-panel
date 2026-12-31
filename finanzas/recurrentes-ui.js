// Pantalla «Pagos recurrentes» (Gestión). HTML puro sin DOM para poder probarlo, más un almacén local.
// Las reglas de emparejamiento viven en recurrentes-core.js; aquí solo se presentan y se recogen datos del formulario.
// Las definiciones se comparten por el servidor (recurrentes-nube.js); aquí se guarda la copia del teléfono. Los emparejamientos y las
// decisiones siguen solo en este teléfono, con los movimientos que la PWA ya conoce (ver reorganizacion/RECURRENTES-SERVIDOR.md).

const esc = x => String(x ?? '').replace(/[&<>"']/g, s => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[s]));

export const ESTADO_TXT = {
  programado: 'Programado',
  esperando_asiento: 'Esperando movimiento',
  pagado_automatico: 'Pagado automático',
  pagado_manual: 'Pagado',
  vencido_sin_asiento: 'Vencido sin movimiento',
  requiere_revision: 'Requiere revisión',
  pausado: 'En pausa',
};
export const ESTADO_TONO = {
  programado: 'neutral', esperando_asiento: 'warn', pagado_automatico: 'ok', pagado_manual: 'ok',
  vencido_sin_asiento: 'bad', requiere_revision: 'warn', pausado: 'neutral',
};
export const MOTIVO_TXT = {
  monto_distinto: 'El monto no coincide con lo configurado.',
  comercio_parecido: 'El comercio se parece, pero no es igual.',
  cargo_duplicado: 'Llegó un segundo cargo en un período ya pagado.',
  asiento_tardio: 'El movimiento llegó después de la tolerancia.',
  cuenta_distinta: 'El cargo salió de otra cuenta.',
  ambiguo_entre_recurrentes: 'Podría ser de dos pagos recurrentes.',
  dolares_sin_tasa: 'Es un cargo en dólares y falta la tasa del día.',
  puntaje_bajo: 'Coincide poco; revíselo.',
};
export const FRECUENCIA_TXT = { semanal: 'Cada semana', quincenal: 'Cada quincena', mensual: 'Cada mes', bimestral: 'Cada 2 meses', trimestral: 'Cada 3 meses', semestral: 'Cada 6 meses', anual: 'Cada año' };
const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

// ---- Almacén local (solo este dispositivo)
export function almacen(storage, clave) {
  const vacio = () => ({ items: [], registros: [], auditoria: [] });
  return {
    leer() {
      try { const d = JSON.parse(storage?.getItem(clave) || 'null'); return d && Array.isArray(d.items) ? { items: d.items, registros: d.registros || [], auditoria: d.auditoria || [] } : vacio(); } catch { return vacio(); }
    },
    guardar(d) { try { storage?.setItem(clave, JSON.stringify({ items: d.items, registros: d.registros, auditoria: (d.auditoria || []).slice(-300) })); return true; } catch { return false; } },
  };
}
export function nuevoId(items) { let n = items.length + 1; const ids = new Set(items.map(i => i.id)); while (ids.has('rec-' + n)) n++; return 'rec-' + n; }

// ---- Cambios a las definiciones. Las usan «Pagos recurrentes» y «Conciliar con una lista»: una sola forma de crear, pausar y quitar.
export function guardaDefinicion(store, def, normaliza) {
  const data = store.leer(), previa = def.id ? data.items.find(x => x.id === def.id) : null;
  const nueva = { ...def, id: def.id || nuevoId(data.items) }, res = normaliza(nueva);
  if (res.error) return { error: res.error };
  const guardado = { ...nueva, pausado: previa?.pausado === true };
  data.items = previa ? data.items.map(x => (x.id === previa.id ? guardado : x)) : [...data.items, guardado];
  return store.guardar(data) ? { id: guardado.id } : { error: 'No hay espacio para guardar en este teléfono.' };
}
// Sin `pausado` cambia al contrario de como está.
export function pausaDefinicion(store, id, pausado) {
  const data = store.leer();
  if (!data.items.some(x => x.id === id)) return false;
  data.items = data.items.map(x => (x.id === id ? { ...x, pausado: pausado === undefined ? !x.pausado : pausado === true } : x));
  return store.guardar(data);
}
// Devuelve lo quitado (definición y su historial de períodos) para poder devolverlo a su sitio, o null si no se pudo.
export function quitaDefinicion(store, id) {
  const data = store.leer(), lugar = data.items.findIndex(x => x.id === id);
  if (lugar < 0) return null;
  const quitado = { item: data.items[lugar], lugar, registros: data.registros.filter(r => r.recurrenteId === id) };
  data.items = data.items.filter(x => x.id !== id); data.registros = data.registros.filter(r => r.recurrenteId !== id);
  return store.guardar(data) ? quitado : null;
}
export function restauraDefinicion(store, quitado) {
  const data = store.leer();
  if (data.items.some(x => x.id === quitado.item.id)) return true;
  data.items = [...data.items.slice(0, quitado.lugar), quitado.item, ...data.items.slice(quitado.lugar)];
  const ids = new Set(data.registros.map(r => r.id));
  data.registros = [...data.registros, ...quitado.registros.filter(r => !ids.has(r.id))];
  return store.guardar(data);
}

// Movimientos del libro -> asientos para el módulo (solo salidas confirmadas).
export function asientosDesdeMovimientos(movs, cuentaMoneda = () => 'DOP') {
  return (movs || []).filter(m => m && m.tipo === 'gasto' && Number.isSafeInteger(Number(m.monto_centavos)) && m.fecha && m.id).map(m => ({
    id: String(m.id), fecha: String(m.fecha).slice(0, 10), montoCentavos: Math.abs(Number(m.monto_centavos)),
    moneda: m.moneda || cuentaMoneda(m.cuenta_id) || 'DOP', comercio: String(m.descripcion || m.comercio || ''), cuentaId: m.cuenta_id || null, tipo: 'compra',
  }));
}

// ---- Lectura del formulario
const centavos = t => {
  const s = String(t ?? '').replace(/RD\$|US\$|\s/g, '').replace(/,/g, '');
  const m = /^(\d{1,11})(?:\.(\d{1,2}))?$/.exec(s);
  return m ? Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0') || 0) : null;
};
export function defDesdeCampos(c, base = {}) {
  const rango = String(c.modoMonto || 'fijo') === 'rango';
  const palabras = String(c.palabras || '').split(/[,\n;]/).map(x => x.trim()).filter(Boolean);
  const def = {
    ...base, nombre: String(c.nombre || '').trim(), frecuencia: c.frecuencia, diaEsperado: Number(c.dia), inicio: c.inicio || base.inicio || c.hoy,
    moneda: c.moneda || 'DOP', cuentaId: c.cuentaId || null, palabras,
    toleranciaPct: c.toleranciaPct === '' || c.toleranciaPct == null ? undefined : Number(c.toleranciaPct),
    toleranciaDias: c.toleranciaDias === '' || c.toleranciaDias == null ? undefined : Number(c.toleranciaDias),
  };
  if (rango) { def.montoMinCentavos = centavos(c.montoMin); def.montoMaxCentavos = centavos(c.montoMax); def.montoCentavos = null; }
  else { def.montoCentavos = centavos(c.monto); def.montoMinCentavos = null; def.montoMaxCentavos = null; }
  return def;
}

// ---- HTML
const fechaCorta = f => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(f || ''); return m ? `${Number(m[3])} ${['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][Number(m[2]) - 1]}` : '—'; };
export function montoTexto(d, fmt) {
  if (d.montoMinCentavos != null) return `${fmt(d.montoMinCentavos, d.moneda)} – ${fmt(d.montoMaxCentavos, d.moneda)}`;
  return fmt(d.montoCentavos, d.moneda);
}
export function diaTexto(d) {
  if (d.frecuencia === 'semanal') return `los ${DIAS_SEMANA[d.diaEsperado]}`;
  if (d.frecuencia === 'quincenal') return `días ${d.diaEsperado} y ${d.diaEsperado + 15 > 31 ? d.diaEsperado - 15 : d.diaEsperado + 15}`;
  return `el día ${d.diaEsperado}`;
}
export const pill = estado => `<span class="state-pill" data-estado="${esc(estado)}" data-tono="${esc(ESTADO_TONO[estado] || 'neutral')}">${esc(ESTADO_TXT[estado] || estado)}</span>`;

// Lo que falta por llegar al servidor y lo que el servidor rechazó. `cola` = entradas de recurrentes-nube.js.
export function htmlEspera(cola = [], comparte = true) {
  const espera = cola.filter(e => e.estado !== 'rechazada'), mal = cola.filter(e => e.estado === 'rechazada'), quitar = espera.filter(e => e.op === 'quitar');
  return (espera.length ? `<div class="notice warning" role="status">En espera: ${espera.length === 1 ? '1 cambio todavía sin enviar' : espera.length + ' cambios todavía sin enviar'}. ${comparte ? `Se envía${espera.length === 1 ? '' : 'n'} solo${espera.length === 1 ? '' : 's'}.` : `${espera.length === 1 ? 'Queda guardado' : 'Quedan guardados'} en este teléfono.`}${quitar.length ? `<br><small>${quitar.map(e => `Quitar «${esc(e.nombre)}»`).join(' · ')}</small>` : ''}</div>` : '')
    + mal.map(e => `<div class="notice error" role="alert">No se guardó «${esc(e.nombre)}»: ${esc(e.error)}<div class="btn-pair"><button class="secondary-btn" type="button" data-do="recur-retry" data-id="${esc(e.requestId)}">Reintentar</button><button class="secondary-btn" type="button" data-do="recur-drop" data-id="${esc(e.requestId)}">Descartar</button></div></div>`).join('');
}

/* ctx: { items, resumen: Map(id -> {estado, periodo, fecha, registro}), proximo: Map(id -> {fecha}), ultimo: Map(id -> registro),
          fmt, puedeEscribir, hoy, enVivo, cola:[…], enEspera:Set(id), soloAqui:Set(id), comparte (false: el servidor no los recibe ahora) } */
// 36.17: lo de menos uso, a un toque. Al repintar se respeta lo que estaba abierto; `abrir`: trae algo y sale abierto.
const plegar = (id, titulo, html, abrir = '', previo = globalThis.document?.querySelector?.(`details[data-plegado="${id}"]`), firma = String(abrir || '').replace(/"/g, '')) => `<details class="plegado" data-plegado="${id}"${firma ? ` data-firma="${firma}"` : ''}${(firma && firma !== previo?.dataset?.firma) || previo?.open ? ' open' : ''}><summary><span>${titulo}</span><span class="chev" aria-hidden="true">›</span></summary>${html}</details>`;

export function htmlPantalla(ctx) {
  const { items, resumen, proximo, ultimo, fmt, puedeEscribir, enVivo, cola, enEspera, soloAqui, comparte = true } = ctx;
  const revisiones = [...resumen.values()].filter(r => r.estado === 'requiere_revision').length;
  // Que se marcan solos no se promete aquí: lo pone app.js solo si el servidor anuncia esa pasada encendida (auto.js).
  const aviso = '';
  // data-au-nota: app.js la quita cuando el servidor anuncia que los marca él (auto.js); así hay un solo texto.
  const nota = `<p class="soft-note" data-au-nota>${enVivo ? `${comparte ? 'La lista se comparte con sus otros teléfonos.' : 'La lista queda guardada en este teléfono.'} Los pagos hallados se calculan en este.` : 'Por ahora se calcula en este teléfono.'}${enVivo && comparte && soloAqui?.size ? ' Lo que dice «solo en este teléfono» se comparte al editarlo y guardarlo; pausarlo o quitarlo solo cambia este teléfono.' : ''}</p>`;
  if (!items.length) {
    return `${aviso}${htmlEspera(cola, comparte)}<div class="empty recur-empty"><b>Aún no hay pagos recurrentes</b><span>Configure el alquiler, la luz o una suscripción una sola vez.</span></div>`
      + (puedeEscribir ? '<button class="primary-btn full" type="button" data-do="recur-new">Nuevo pago recurrente</button>' : '') + nota;
  }
  const fila = d => {
    const r = resumen.get(d.id) || { estado: d.pausado ? 'pausado' : 'programado' };
    const px = proximo.get(d.id);
    const sub = [px ? 'próximo ' + fechaCorta(px.fecha) : FRECUENCIA_TXT[d.frecuencia] + ' · ' + diaTexto(d), enEspera?.has(d.id) ? 'en espera' : soloAqui?.has(d.id) ? 'solo en este teléfono' : ''].filter(Boolean).join(' · ');
    return `<button class="recur-row" type="button" data-do="recur-open" data-id="${esc(d.id)}"><span class="row-copy"><b>${esc(d.nombre)}</b><small>${esc(sub)}</small></span><span class="recur-side"><span class="row-amount">${esc(montoTexto(d, fmt))}</span>${pill(r.estado)}</span></button>`;
  };
  return `${aviso}${htmlEspera(cola, comparte)}${revisiones ? `<div class="notice warning" role="status">${revisiones} ${revisiones === 1 ? 'pago espera' : 'pagos esperan'} su revisión.</div>` : ''}`
    + `<div class="card recur-list">${items.map(fila).join('')}</div>`
    + (puedeEscribir ? '<button class="primary-btn full" type="button" data-do="recur-new">Nuevo pago recurrente</button>' : '<p class="soft-note">Su cuenta puede consultar, no cambiar pagos recurrentes.</p>') + nota;
}

export function htmlDetalle(d, info, ctx) {
  const { fmt, puedeEscribir } = ctx;
  const r = info.actual || { estado: d.pausado ? 'pausado' : 'programado' };
  const reg = r.registro;
  const motivo = reg && reg.estado === 'requiere_revision' ? `<div class="notice warning">${esc(MOTIVO_TXT[reg.motivo] || 'Revise este movimiento.')}<br><small>${esc(fmt(reg.montoAsientoCentavos, reg.monedaAsiento))} · ${esc(fechaCorta(reg.fechaEsperada))}</small></div>` : '';
  const acciones = !puedeEscribir ? '' : [
    reg && reg.estado === 'requiere_revision' ? `<div class="btn-pair"><button class="primary-btn" type="button" data-do="recur-approve" data-id="${esc(reg.id)}">Es este pago</button><button class="secondary-btn" type="button" data-do="recur-discard" data-id="${esc(reg.id)}">No es</button></div>` : '',
    reg && reg.estado === 'pagado_automatico' ? `<button class="secondary-btn full" type="button" data-do="recur-undo" data-id="${esc(reg.id)}">Deshacer pago automático</button>` : '',
    `<div class="btn-pair"><button class="secondary-btn" type="button" data-do="recur-edit" data-id="${esc(d.id)}">Editar</button><button class="secondary-btn" type="button" data-do="recur-pause" data-id="${esc(d.id)}">${d.pausado ? 'Reanudar' : 'Pausar'}</button></div>`,
    `<button class="danger-btn full" type="button" data-do="recur-delete" data-id="${esc(d.id)}">Eliminar pago recurrente</button>`,
  ].join('');
  const hist = info.historial.length
    ? info.historial.map(h => `<div class="info-line"><span>${esc(fechaCorta(h.fechaEsperada))} · ${esc(ESTADO_TXT[h.estado] || h.estado)}</span><strong>${esc(fmt(h.montoAsientoCentavos, h.monedaAsiento))}</strong></div>`).join('')
    : '<div class="empty">Todavía no hay movimientos emparejados.</div>';
  return `<div class="account-large"><small>${esc(FRECUENCIA_TXT[d.frecuencia])} · ${esc(diaTexto(d))}</small><strong>${esc(montoTexto(d, fmt))}</strong></div>
    <div class="recur-estado">${pill(r.estado)}</div>${motivo}
    <div class="card">${[['Próximo vencimiento', info.proximo ? fechaCorta(info.proximo.fecha) : '—'], ['Cuenta', info.cuentaNombre || 'Cualquiera'], ['Palabras del comercio', (d.palabras || []).join(', ') || '—'], ['Tolerancia', `${d.toleranciaPct ?? 2} % · ${d.toleranciaDias ?? 3} días`]].map(([a, b]) => `<div class="info-line"><span>${esc(a)}</span><strong>${esc(b)}</strong></div>`).join('')}</div>
    <h3>Últimos emparejamientos</h3><div class="card">${hist}</div>${acciones}`;
}

export function htmlFormulario(f, ctx) {
  const { cuentas, errores = [] } = ctx;
  const campo = (k, et, v = '', extra = '', tipo = 'text') => `<label class="field-label" for="rc-${k}">${esc(et)}</label><input class="field-control" id="rc-${k}" data-f="${k}" type="${tipo}" value="${esc(v)}" ${extra}>`;
  const lista = (k, et, ops, actual) => `<label class="field-label" for="rc-${k}">${esc(et)}</label><select class="field-select" id="rc-${k}" data-f="${k}">${ops.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(actual) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  const rango = f.modoMonto === 'rango';
  const diaOps = f.frecuencia === 'semanal' ? DIAS_SEMANA.map((t, i) => [i, t[0].toUpperCase() + t.slice(1)]) : Array.from({ length: 31 }, (_, i) => [i + 1, String(i + 1)]);
  return `${errores.length ? `<div class="notice error" role="alert">${errores.map(esc).join('<br>')}</div>` : ''}
    ${campo('nombre', 'Nombre', f.nombre, 'maxlength="80" placeholder="Ej. Alquiler del local"')}
    <div class="sheet-tabs two" role="group" aria-label="Tipo de monto"><button type="button" class="${rango ? '' : 'active'}" data-do="recur-modo" data-modo="fijo">Monto fijo</button><button type="button" class="${rango ? 'active' : ''}" data-do="recur-modo" data-modo="rango">Rango</button></div>
    ${rango ? `<div class="filter-grid">${'<div>' + campo('montoMin', 'Mínimo', f.montoMin, 'inputmode="decimal"') + '</div><div>' + campo('montoMax', 'Máximo', f.montoMax, 'inputmode="decimal"') + '</div>'}</div>` : campo('monto', 'Monto', f.monto, 'inputmode="decimal" placeholder="0.00"')}
    ${lista('frecuencia', 'Frecuencia', Object.entries(FRECUENCIA_TXT), f.frecuencia)}
    ${lista('dia', f.frecuencia === 'semanal' ? 'Día de la semana' : 'Día esperado del mes', diaOps, f.dia)}
    ${lista('cuentaId', 'Cuenta de donde sale', [['', 'Cualquiera'], ...cuentas.map(c => [c.id, c.nombre])], f.cuentaId)}
    ${plegar('recur-forma', 'Más opciones', `${lista('moneda', 'Moneda', [['DOP', 'Pesos (RD$)'], ['USD', 'Dólares (US$)']], f.moneda)}
    <label class="field-label" for="rc-palabras">Palabras del comercio</label><textarea class="field-area" id="rc-palabras" data-f="palabras" rows="2" placeholder="Separe con comas. Ej. inmobiliaria ejemplo">${esc(f.palabras)}</textarea>
    <div class="filter-grid"><div>${campo('toleranciaPct', 'Tolerancia de monto (%)', f.toleranciaPct, 'inputmode="decimal"')}</div><div>${campo('toleranciaDias', 'Tolerancia (días)', f.toleranciaDias, 'inputmode="numeric"')}</div></div>
    <p class="soft-note">Sin palabras del comercio ni cuenta, no se puede emparejar con seguridad. Lo que no coincida queda en revisión.</p>`, (errores.length > 0 || f.moneda !== 'DOP' || Boolean(f.palabras) || String(f.toleranciaPct) !== '2' || String(f.toleranciaDias) !== '3') && `forma:${f.id || ''}:${errores.join('|')}`)}
    <button class="primary-btn full" type="button" data-do="recur-save">${f.id ? 'Guardar cambios' : 'Crear pago recurrente'}</button>`;
}

export function formularioVacio(hoy, moneda = 'DOP') {
  return { id: '', nombre: '', modoMonto: 'fijo', monto: '', montoMin: '', montoMax: '', moneda, frecuencia: 'mensual', dia: Number(String(hoy).slice(8, 10)) || 1, cuentaId: '', palabras: '', toleranciaPct: '2', toleranciaDias: '3', inicio: hoy, hoy };
}
export function formularioDesdeDef(d, hoy) {
  const t = c => (c == null ? '' : (c / 100).toFixed(2));
  return { id: d.id, nombre: d.nombre, modoMonto: d.montoMinCentavos != null ? 'rango' : 'fijo', monto: t(d.montoCentavos), montoMin: t(d.montoMinCentavos), montoMax: t(d.montoMaxCentavos),
    moneda: d.moneda, frecuencia: d.frecuencia, dia: d.diaEsperado, cuentaId: d.cuentaId || '', palabras: (d.palabras || []).join(', '),
    toleranciaPct: String(d.toleranciaPct ?? 2), toleranciaDias: String(d.toleranciaDias ?? 3), inicio: d.inicio, hoy };
}
