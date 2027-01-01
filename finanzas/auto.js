// Lo automático del servidor (`pwaFinanzasAuto`, docs/CONTRATO-FINANZAS-3614.md). Puro: forma exacta de cada envío, lo que se puede
// enseñar según lo que el servidor anuncia y sus pantallas. Sin respuesta de `estado` no se ofrece ni se promete nada.

const CAMPOS = {
  estado: [], preguntas: [], reglas: [], llaves: [], descuadre: [], regla_baja: ['id'], llave_crea: ['nombre'], llave_revoca: ['id'],
  completa_monto: ['id', 'montoCentavos', 'comercio'], anula: ['asientoId', 'motivo'],
  responde_origen: ['id', 'respuesta', 'cuentaOrigenId', 'categoriaId', 'confirmaQueNoEsVenta', 'confirmaQueEsOtro', 'recordar'],
  tarjeta_estado: ['cuentaId', 'fechaCorte', 'fechaLimite', 'balanceCorteCentavos', 'minimoCentavos', 'disponibleCentavos'],
};
export function cuerpo(operacion, datos = {}) {
  const campos = CAMPOS[operacion];
  if (!campos) throw new Error('Operación no admitida.');
  return { action: 'pwaFinanzasAuto', sucursal_de_trabajo: 'dcarela', operacion, ...Object.fromEntries(campos.map(k => [k, datos[k] ?? null])) };
}

// 'si' guarda de verdad, 'ensayo' solo dice qué haría, 'no' apagado o sin noticia.
export function interruptor(estado, nombre) {
  const i = estado?.interruptores?.[nombre];
  return i?.encendido !== true ? 'no' : i.ensayo === true ? 'ensayo' : 'si';
}
// Lo que el servidor deja eliminar (finanzas-anula.cjs); si no, por qué y qué hacer.
const VIAS_ANULABLES = ['pwaFinanceRegister', 'pwaFinancePendientes'];
export function anulable(estado, m) {
  const no = razon => ({ ok: false, razon });
  if (m.estado === 'anulado') return no('Ya está anulado.');
  if (m.origen === 'conciliacion_propietario' || String(m.tipo).startsWith('ajuste')) return no('Es un cuadre de la cuenta: no se elimina. Si el saldo está mal, haga otro cuadre.');
  if (m.historial === true) return no('Es historial de antes de un cuadre y no movió el saldo: no se elimina desde aquí.');
  if (/^(pos|caja)/.test(m.origen || '') || m.venta_id) return no('Lo creó la Caja: anúlelo en la Caja.');
  if (/-(tax|fee)$/.test(m.id)) return no('Es el impuesto o la comisión de otro movimiento: elimine el movimiento principal y se quita junto con él.');
  if (!VIAS_ANULABLES.includes(m.registrado_via)) return no('Este movimiento se anotó por otra vía y todavía no se puede eliminar desde aquí.');
  if (!estado && m.business_id === 'plaza-artesanal') return no('En Plaza no se puede eliminar: solo se elimina en Central.');
  if (!estado) return no('No se pudo comprobar si se puede eliminar desde el teléfono. Toque actualizar.');
  if (interruptor(estado, 'anulaAsientos') === 'no') return no('El servidor todavía no permite eliminar desde el teléfono.');
  return { ok: true, razon: '' };
}
// Avisos del banco que esperan confirmación; los que ya salen como pregunta o sin monto no se cuentan dos veces.
export function porConfirmar(lista, preguntas = []) {
  const ya = new Set(preguntas.map(p => p.id));
  return (lista?.pendientes || []).filter(m => !m.falta && !ya.has(m.id)).length;
}
export const PROMESA = 'Se marcan pagados solos cuando llega el movimiento del banco';
export const SIN_PROMESA = 'Vea cuáles están pagados y cuáles faltan';
export const textoRecurrentes = estado => (interruptor(estado, 'recurrentesAuto') === 'si' ? PROMESA : SIN_PROMESA);

// ---------------- impuesto DGII (la misma tasa y redondeo que finanzas-impuesto.cjs) ----------------
const puntos = fecha => (fecha >= '2026-07-03' ? 20 : 15);
export function cargoPrevisto({ estado, tipo, medio, origen, destino, montoCentavos, fecha, texto = '' }) {
  if (!(montoCentavos > 0) || ['efectivo', 'tarjeta_credito'].includes(origen?.tipo)) return null;
  const pagoTarjeta = tipo === 'transferencia' && destino?.tipo === 'tarjeta_credito' && interruptor(estado, 'impuestoPagoTarjeta') !== 'no';
  if (interruptor(estado, 'impuestoTransferencias') === 'no' || !(pagoTarjeta || (tipo === 'gasto' && medio === 'transferencia'))) return null;
  if (/\b(dgii|tss|impuestos?)\b/i.test(texto)) return null;
  const centavos = Math.round(montoCentavos * puntos(fecha) / 10000);
  return centavos > 0 ? { centavos, tasa: `${(puntos(fecha) / 100).toFixed(2)} %`, ensayo: interruptor(estado, 'impuestoTransferencias') === 'ensayo' } : null;
}
export const htmlCargo = (c, dinero) => (!c ? '' : `<div class="notice" role="status">${c.ensayo ? 'En prueba (todavía no se descuenta): ' : 'Aparte, en su propio renglón: '}impuesto DGII ${c.tasa} = ${dinero(c.centavos)}. Si su banco cobra comisión, va en otro renglón.</div>`);
export const MEDIOS = [['transferencia', 'Transferencia'], ['tarjeta', 'Tarjeta'], ['efectivo', 'Efectivo']];

// Cuántas cosas esperan respuesta: en el Resumen solo va ese renglón.
export const cuantas = a => (a?.estado ? (a.preguntas?.length || 0) + (a.faltan?.length || 0) + (a.descuadres?.length || 0) : 0);
// Lo que las consultas pequeñas pueden ver cambiar: si cambia, vale la pena leer todo otra vez.
export const firma = a => JSON.stringify([(a.preguntas || []).map(p => p.id), (a.descuadres || []).map(d => [d.cuenta_id, d.diferencia_centavos]),
  a.estado?.recurrentes?.en ?? null, (a.estado?.tarjetas || []).map(t => [t.cuenta_id, t.pagado_centavos, t.fecha_corte])]);

// ---------------- la línea de internet que no cuenta ----------------
// La línea de Claro dada de baja no suma en lo pendiente; su historial no se toca. Se reconoce por el teléfono (ya público) en el nombre
// del compromiso, no en sus notas. El sitio es público: aquí no va el número de cuenta del servicio.
const LINEA_APAGADA = /809\D{0,2}757\D{0,2}5644/;
const NOMBRES = ['name', 'nombre', 'concepto', 'acreedor', 'suplidor', 'proveedor'];
export const esLineaApagada = item => [item, item?.raw].some(o => NOMBRES.some(k => LINEA_APAGADA.test(String(o?.[k] ?? ''))));

// ---------------- avisos del banco sin monto o que son el estado de la tarjeta ----------------
// En `pwaBanco` «lista» llegan en `sin_reconocer` (el servidor solo completa el monto de esos).
export const avisosSinDato = lista => [...(lista?.pendientes || []), ...(lista?.sin_reconocer || [])].filter(m => m.falta);

// ---------------- recibos que el servidor canceló solo ----------------
export function canceladosSolos(obligaciones = [], desde = '') {
  return obligaciones.filter(o => o.cancelada_sin_cobro === true && String(o.updated_at || o.venceEn || '') >= desde)
    .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || ''))).slice(0, 8);
}

// ---------------- Resumen: descuadres, preguntas, montos que faltan, reglas ----------------
const nombreDe = (lista, id) => lista.find(a => a.id === id)?.nombre || 'una cuenta';
const boton = (accion, texto, attrs = '', clase = 'secondary-btn') => `<button class="${clase} full" type="button" data-do="${accion}"${attrs} style="margin-top:8px">${texto}</button>`;

export function htmlResumen(a, { cuentas, categorias, bancos, esc, dinero, dia }) {
  if (!a?.estado) return '';
  const f = a.forma || {}, partes = [];
  for (const d of a.descuadres || []) partes.push(`<div class="card" style="margin-top:12px;padding:14px"><div class="notice warning" role="status">No cuadra ${esc(d.nombre || nombreDe(cuentas, d.cuenta_id))} al ${esc(dia(d.fecha))}: el banco dice ${dinero(d.banco_centavos)} y aquí salen ${dinero(d.calculado_centavos)} (diferencia ${dinero(d.diferencia_centavos)}).${d.pendientes ? ` Movimientos del banco por confirmar: ${d.pendientes}.` : ''}</div>${boton('au-cuadra', 'Revisar y cuadrar', ` data-id="${esc(d.cuenta_id)}"`)}</div>`);
  for (const p of a.preguntas || []) {
    const titulo = `${dinero(p.monto_centavos)} · ${esc(p.comercio || 'Movimiento del banco')}${p.fecha ? ` · ${esc(dia(p.fecha))}` : ''}`;
    if (p.pregunta !== 'pregunta_origen') {
      const [texto, ruta, etiqueta] = p.pregunta === 'recibo_sin_cerrar' ? ['El gasto ya está guardado, pero falta cerrar el recibo. No lo anote otra vez.', 'debts', 'Ir a Pagos']
        : p.gasto_previo ? ['Ese gasto ya está anotado: no lo registre otra vez. Cierre el recibo con él y marque el aviso «Ya está registrado».', 'bancos', 'Resolver en Bancos']
        : p.pregunta === 'pregunta_tarjeta' ? ['Parece un pago de tarjeta: confírmelo como transferencia hacia la tarjeta.', 'bancos', 'Resolver en Bancos']
          : ['Transferencia enviada sin un recibo claro: confírmela en Bancos.', 'bancos', 'Resolver en Bancos'];
      partes.push(`<div class="card" style="margin-top:12px;padding:14px"><p>${titulo}</p><p class="soft-note">${texto}</p>${boton('au-ir', etiqueta, ` data-route="${ruta}"`)}</div>`);
      continue;
    }
    const de = bancos?.[p.cuenta_id], abierto = f.id === p.id ? f : null;
    const elige = (accion, texto) => boton(accion, texto, ` data-id="${esc(p.id)}"`);
    let detalle = '';
    if (abierto) {
      const marca = (name, texto, on) => `<label class="check-line"><input type="checkbox" name="${name}"${on ? ' checked' : ''}><span>${texto}</span></label>`;
      const select = (name, rotulo, opciones, valor) => `<label class="field-label" for="${name}">${rotulo}</label><select class="field-select" id="${name}" name="${name}">${opciones.map(([v, t]) => `<option value="${esc(v)}"${v === valor ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
      detalle = (abierto.respuesta === 'externo' ? select('au-categoriaId', 'Categoría del ingreso', categorias.map(c => [c.id, c.nombre]), abierto.categoriaId)
        : select('au-cuentaOrigenId', abierto.respuesta === 'efectivo' ? '¿De qué efectivo salió?' : '¿De qué cuenta suya salió?',
          cuentas.filter(c => (abierto.respuesta === 'efectivo' ? c.tipo === 'efectivo' : c.tipo === 'banco') && c.id !== de).map(c => [c.id, c.nombre]), abierto.cuentaOrigenId))
        + (abierto.respuesta === 'otra_cuenta' ? marca('au-recordar', 'Hacerlo solo la próxima vez', abierto.recordar) : '')
        + (p.ventas?.length ? `<p class="soft-note">Parece la venta ${p.ventas.map(v => esc(String(v.folio ?? dia(v.fecha)))).join(', ')}: si es esa, enlácela en Bancos.</p>` + marca('au-confirmaQueNoEsVenta', 'No es esa venta', abierto.confirmaQueNoEsVenta) : '')
        + (abierto.duplicado ? marca('au-confirmaQueEsOtro', 'Ya hay un movimiento igual: este es otro distinto', abierto.confirmaQueEsOtro) : '')
        + (abierto.error ? `<div class="notice warning" role="alert">${esc(abierto.error)}</div>` : '')
        + boton('au-origen-guarda', 'Guardar respuesta', a.ocupado ? ' disabled' : '', 'primary-btn');
    }
    partes.push(`<div class="card" style="margin-top:12px;padding:14px"><p>Entró ${titulo}</p><p class="soft-note">¿De dónde salió?</p>${elige('au-origen-efectivo', 'Vino de mi efectivo')}${elige('au-origen-otra_cuenta', 'De otra cuenta mía')}${elige('au-origen-externo', 'Es otra y no toca el efectivo')}${detalle}</div>`);
  }
  for (const m of a.faltan || []) partes.push(m.falta === 'monto'
    ? `<div class="card" style="margin-top:12px;padding:14px"><p>${esc(m.comercio || 'Compra con la tarjeta')}${m.fecha ? ` · ${esc(dia(m.fecha))}` : ''}</p><p class="soft-note">El aviso llegó sin el monto.</p><label class="field-label" for="au-monto-${esc(m.id)}">Cuánto fue (RD$)</label><input class="field-control" id="au-monto-${esc(m.id)}" data-au-monto="${esc(m.id)}" inputmode="decimal" autocomplete="off" value="${esc(a.montos?.[m.id] || '')}">${boton('au-monto-guarda', 'Guardar monto', ` data-id="${esc(m.id)}"`)}</div>`
    : `<div class="card" style="margin-top:12px;padding:14px"><p class="soft-note">Llegó el estado de cuenta de la tarjeta. Sus cifras todavía no se leen solas: póngalas usted.</p>${boton('au-estado', 'Poner estado de cuenta')}</div>`);
  if (a.reglas?.length) partes.push(plegar('au-reglas', `Reglas guardadas · ${a.reglas.length}`, `<div class="card">${a.reglas.map(r => `<div class="info-line"><span>${esc(r.texto || 'Transferencia')}<br><small>${esc(nombreDe(cuentas, r.cuenta_origen_id))} → ${esc(nombreDe(cuentas, r.cuenta_destino_id))}</small></span><button class="text-link" type="button" data-do="au-regla-baja" data-id="${esc(r.id)}">Quitar</button></div>`).join('')}</div>`));
  return partes.join('');
}

// 36.17: lo de menos uso, a un toque. Al repintar se respeta lo que estaba abierto; `abrir`: trae algo y sale abierto.
const plegar = (id, titulo, html, abrir = '', previo = globalThis.document?.querySelector?.(`details[data-plegado="${id}"]`), firma = String(abrir || '').replace(/"/g, '')) => `<details class="plegado" data-plegado="${id}"${firma ? ` data-firma="${firma}"` : ''}${(firma && firma !== previo?.dataset?.firma) || previo?.open ? ' open' : ''}><summary><span>${titulo}</span><span class="chev" aria-hidden="true">›</span></summary>${html}</details>`;

// ---------------- estado de cuenta de la tarjeta ----------------
export function htmlEstadoTarjeta(e, { esc, dinero, dia }) {
  if (!e) return '';
  const linea = (t, v) => (v == null ? '' : `<div class="info-line"><span>${t}</span><strong>${v}</strong></div>`);
  return linea('Corte', esc(dia(e.fecha_corte))) + linea('Balance al corte', dinero(e.balance_corte_centavos)) + linea('Pago mínimo', e.minimo_centavos == null ? null : dinero(e.minimo_centavos))
    + linea('Fecha límite', esc(dia(e.fecha_limite))) + linea('Estado', e.estado === 'pagado' ? 'Pagado' : e.estado === 'minimo_cubierto' ? 'Mínimo cubierto' : 'Pendiente');
}
export function datosEstado(f, centavos) {
  const dia = v => /^20\d\d-\d\d-\d\d$/.test(v || ''), opcional = v => (String(v || '').trim() ? centavos(v) : null);
  if (!dia(f.fechaCorte) || !dia(f.fechaLimite)) throw new Error('Ponga la fecha de corte y la fecha límite.');
  if (!String(f.balance || '').trim()) throw new Error('Ponga el balance al corte.');
  const d = { cuentaId: f.cuentaId, fechaCorte: f.fechaCorte, fechaLimite: f.fechaLimite, balanceCorteCentavos: centavos(f.balance), minimoCentavos: opcional(f.minimo), disponibleCentavos: opcional(f.disponible) };
  if ([d.balanceCorteCentavos, d.minimoCentavos, d.disponibleCentavos].some(v => v !== null && v < 0)) throw new Error('Escriba las cifras sin signo.');
  return d;
}
export function htmlFormEstado(f, { tarjetas, esc, error, ocupado }) {
  const campo = (k, rotulo, tipo) => `<label class="field-label" for="au-e-${k}">${rotulo}</label><input class="field-control" id="au-e-${k}" name="au-e-${k}" ${tipo === 'date' ? 'type="date"' : 'inputmode="decimal" autocomplete="off"'} value="${esc(f[k] || '')}">`;
  return `<p class="soft-note">Copie lo que dice el estado de cuenta del banco. No mueve dinero.</p>
<label class="field-label" for="au-e-cuentaId">Tarjeta</label><select class="field-select" id="au-e-cuentaId" name="au-e-cuentaId">${tarjetas.map(t => `<option value="${esc(t.id)}"${t.id === f.cuentaId ? ' selected' : ''}>${esc(t.nombre)}</option>`).join('')}</select>
${campo('fechaCorte', 'Fecha de corte', 'date')}${campo('fechaLimite', 'Fecha límite de pago', 'date')}${campo('balance', 'Balance al corte (RD$)')}${campo('minimo', 'Pago mínimo (RD$, opcional)')}${campo('disponible', 'Disponible (RD$, opcional)')}
${error ? `<div class="notice warning" role="alert">${esc(error)}</div>` : ''}<button class="primary-btn full" type="button" data-do="au-estado-guarda"${ocupado ? ' disabled' : ''} style="margin-top:14px">Guardar</button>`;
}

// ---------------- Atajo del iPhone ----------------
export function htmlIphone({ llaves, nueva, url, ensayo, error, ocupado, esc, dia }) {
  const paso = (n, texto) => `<div class="info-line"><span><b>${n}.</b> ${texto}</span></div>`;
  return `${ensayo ? '<div class="notice warning">En prueba: los avisos llegan, pero todavía no se guardan.</div>' : ''}
${error ? `<div class="notice warning" role="alert">${esc(error)}</div>` : ''}
${nueva ? `<div class="card"><p><b>Su llave nueva. Se enseña una sola vez: cópiela ahora.</b></p><p style="word-break:break-all;user-select:all"><code>${esc(nueva)}</code></p>${boton('au-llave-lista', 'Ya la copié')}</div>` : ''}
<div class="section-head"><h2>Llaves</h2></div><div class="card">${(llaves || []).map(l => `<div class="info-line"><span>${esc(l.nombre)}<br><small>${l.activa ? 'Activa' : 'Revocada'} · ${esc(dia(String(l.creada_en).slice(0, 10)))}</small></span>${l.activa ? `<button class="text-link" type="button" data-do="au-llave-revoca" data-id="${esc(l.id)}">Revocar</button>` : ''}</div>`).join('') || '<div class="empty">No hay llaves.</div>'}</div>
<label class="field-label" for="au-llave-nombre">Nombre del teléfono</label><input class="field-control" id="au-llave-nombre" name="au-llave-nombre" maxlength="60" value="Mi iPhone">${boton('au-llave-crea', 'Generar llave', ocupado ? ' disabled' : '', 'primary-btn')}
<div class="section-head"><h2>Compras con Apple Pay</h2></div><div class="card">${paso(1, 'En Atajos: Automatización → nueva → «Transacción» (Apple Pay), y «Ejecutar inmediatamente».')}
${paso(2, `Acción «Obtener contenido de URL»: método POST, cuerpo JSON. Encabezado Authorization: <code>Bearer su-llave</code>. Campos: <code>monto</code>, <code>comercio</code>, <code>tarjeta</code> (últimos 4) y <code>fecha</code> con hora.<br><small style="word-break:break-all">${esc(url)}</small>`)}
${paso(3, 'Añada «Mostrar notificación» con el valor <code>mensaje</code> de la respuesta.')}</div>
<div class="section-head"><h2>SMS del banco</h2></div><div class="card">${paso(1, 'Automatización → nueva → «Mensaje»: elija el remitente de su banco.')}
${paso(2, 'La misma acción y el mismo encabezado. Campos: <code>origen</code> = <code>sms</code>, <code>remitente</code>, <code>texto</code> (el mensaje) y <code>recibido_en</code> con hora.')}
${paso(3, 'Notificación con <code>mensaje</code>. Los códigos de verificación se descartan sin guardarse.')}</div>
<p class="soft-note">iOS no deja leer las notificaciones de otras apps: solo Apple Pay y los mensajes SMS.</p>`;
}

// ---------------- vista previa (?mode=demo): todo inventado, no sale del teléfono ----------------
export function demo(cuentas = [], hoy) {
  const banco = cuentas.find(c => c.tipo === 'banco'), tarjeta = cuentas.find(c => c.tipo === 'tarjeta_credito');
  const si = { encendido: true, ensayo: false };
  return {
    estado: { interruptores: Object.fromEntries(['impuestoTransferencias', 'preguntaOrigen', 'iosAtajos', 'estadoTarjetaAuto', 'recurrentesAuto', 'anulaAsientos'].map(k => [k, si])),
      recurrentes: { ensayo: false, creadas: ['a', 'b'], pagadas: ['c'], canceladas: ['d'], retenidas: [{ id: 'e', motivo: 'Hay un cargo parecido sin confirmar.' }] },
      tarjetas: tarjeta ? [{ cuenta_id: tarjeta.id, fecha_corte: '2026-12-08', fecha_limite: '2027-01-02', balance_corte_centavos: 643200, minimo_centavos: 64300, estado: 'pendiente' }] : [] },
    bancos: { 'banco-demo': banco?.id },
    preguntas: [{ id: 'demo-origen', pregunta: 'pregunta_origen', fecha: hoy, monto_centavos: 950000, comercio: 'TRANSFERENCIA DEMO', cuenta_id: 'banco-demo', ventas: [], recibos: [] }],
    faltan: [{ id: 'demo-qik', falta: 'monto', fecha: hoy, comercio: 'Compra Qik · demo' }],
    descuadres: banco ? [{ cuenta_id: banco.id, nombre: banco.nombre, fecha: hoy, banco_centavos: 1000000, calculado_centavos: 1012500, diferencia_centavos: -12500, pendientes: 1 }] : [],
    reglas: [{ id: 'demo-regla', cuenta_origen_id: banco?.id, cuenta_destino_id: tarjeta?.id, texto: 'Envío demo' }],
    llaves: [{ id: 'll-demo', nombre: 'iPhone demo', activa: true, creada_en: hoy }],
  };
}
