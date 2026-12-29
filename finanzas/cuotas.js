// Pagar UNA cuota de un compromiso que se repite y mover la fecha de un pendiente (`pwaFinancePendientes`: cierra_cuota y
// cambia_vencimiento). Aquí solo se arman los cuerpos exactos y la hoja; el servidor decide y vuelve a comprobar todo.
const DIA = /^\d{4}-\d{2}-\d{2}$/;
const REPITE = new Set(['semanal', 'quincenal', 'mensual', 'bimestral', 'trimestral', 'semestral', 'anual']);
const CERRADOS = new Set(['anulado', 'anulada', 'cancelado', 'cancelada', 'eliminado', 'eliminada']);
const plano = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
export const MODOS = [['nuevo', 'Gasto nuevo (descuenta la cuenta)'], ['existente', 'Ya está en el libro'], ['nuevo_historial', 'Se pagó antes del último cuadre']];

// La versión del documento que se está viendo, como en recurrentes-nube.js.
export function versionDe(d) {
  const v = d?.updated_at;
  if (v == null || v === '') return null;
  const ms = typeof v.toDate === 'function' ? v.toDate().getTime() : Date.parse(v);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}
export const venceDe = item => String(item.source === 'factura' ? item.raw?.venceEn || item.raw?.vence_en || ''
  : item.raw?.proximo_vencimiento || item.raw?.fecha_vencimiento || item.raw?.due_date || item.raw?.fecha_inicio || '').slice(0, 10);
const conCuota = item => item?.source === 'compromiso' && !item.raw?.cuenta_tarjeta_id && !item.raw?.tarjeta_cuenta_id
  && REPITE.has(plano(item.raw?.frecuencia || item.raw?.frequency));
const esPrestamo = v => /^(prestamos?|loan)$/.test(plano(v?.tipo));
// Un préstamo con intereses o cargos hay que separarlo del capital: eso solo lo hace el panel.
export const cuotaEnPanel = item => conCuota(item) && esPrestamo(item.raw) && item.raw.cargos_intereses_pendientes_centavos > 0;
export const admiteCuota = item => conCuota(item) && !cuotaEnPanel(item);
// La deuda que solo es el saldo de un suplidor no es un documento con fecha propia.
export const admiteVence = item => item?.source === 'factura' && item.raw?.source !== 'supplier_balance' && !String(item.raw?.id || '').startsWith('supplier:')
  || item?.source === 'compromiso' && !item.raw?.cuenta_tarjeta_id && !item.raw?.tarjeta_cuenta_id;
// Cuando la lista junta la factura y el compromiso de la misma cuota puede quedar la factura a la vista: el compromiso se busca por su id.
export function compromisoDe(item, compromisos = []) {
  if (item?.source === 'compromiso') return item;
  const ids = new Set((item?.duplicateRefs || []).map(d => String(d.nativeId || '')).filter(Boolean));
  const raw = compromisos.find(c => ids.has(String(c.id)));
  return raw ? { ...item, source: 'compromiso', raw } : null;
}
// El id del documento en el libro: la factura puede venir con otro id en la fila.
export const idDe = item => String(item.source === 'factura' ? item.raw?.obligacionId || item.raw?.id || item.legacyId || '' : item.raw?.id || item.id);

export const cuotaDe = item => {
  const v = item.raw || {}, monto = Number.isSafeInteger(v.monto_centavos) && v.monto_centavos > 0 ? v.monto_centavos : null;
  if (monto === null) return null;
  const abonado = v.pago_periodo_vencimiento === venceDe(item) ? Number(v.pago_periodo_centavos) || 0 : 0;
  // Igual que el servidor: la última cuota de un préstamo no pasa de lo que se debe.
  const tope = esPrestamo(v) && Number.isSafeInteger(v.saldo_pendiente_centavos) ? Math.min(monto, v.saldo_pendiente_centavos + abonado) : monto;
  return Math.max(0, tope - abonado);
};
export const cuadreDe = cuenta => {
  const v = cuenta?.reconciled_at, ms = typeof v?.toDate === 'function' ? v.toDate().getTime() : Date.parse(v ?? '');
  return Number.isFinite(ms) ? new Date(ms).toISOString() : '';
};

export const cuentasPara = accounts => accounts.filter(a => a.tipo !== 'tarjeta_credito' && (a.moneda || 'DOP') === 'DOP' && (a.estado || 'activa') === 'activa');
// Gastos sin usar de los últimos 90 días, más los que el servidor pregunta si son cuota (sin importar la fecha).
// Fuera los ya enlazados a un recibo, a un pago anotado o a un cierre activo (`usados`); el servidor lo vuelve a mirar.
const LARGA = 60;
export function pagosSueltos(movimientos, hoy, { commitmentPayments = [], costPayments = [], usados = [], porPreguntar = [] } = {}) {
  const desde = new Date(Date.parse(hoy + 'T12:00:00Z') - 90 * 86400000).toISOString().slice(0, 10);
  const ya = new Set([...usados, ...[...commitmentPayments, ...costPayments]
    .filter(p => !CERRADOS.has(plano(p.estado)) && plano(p.estado) !== 'revertido').flatMap(p => [p.movimiento_id, p.movimientoId])].filter(Boolean).map(String));
  const preguntados = new Set(porPreguntar.map(x => String(x.id))), cargados = new Set(movimientos.map(m => String(m.id)));
  const sinCargar = porPreguntar.filter(x => !cargados.has(String(x.id))).map(x => ({ id: x.id, tipo: 'gasto', fecha: x.fecha, monto_centavos: x.monto, descripcion: x.descripcion }));
  return [...movimientos.filter(m => m.tipo === 'gasto' && (m.moneda || 'DOP') === 'DOP' && !CERRADOS.has(plano(m.estado))
    && !m.obligacion_id && !m.obligacionId && !m.compromiso_id && !m.compromisoId && (preguntados.has(String(m.id)) || String(m.fecha).slice(0, 10) >= desde)), ...sinCargar]
    .filter(m => !ya.has(String(m.id))).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
}

export function formCuota(item, { cuentas, hoy }) {
  const cuota = cuotaDe(item);
  return { modo: 'nuevo', monto: cuota ? (cuota / 100).toFixed(2) : '', cuentaId: cuentas[0]?.id || '', categoriaId: item.raw?.categoriaId || item.raw?.categoria_id || '',
    descripcion: `Cuota ${item.name}`.slice(0, 500), fecha: hoy, movimientoId: '', nota: '', aceptaDiferencia: false, confirmaDuplicado: false, cuentaComoGasto: true };
}

export function cuerpoCuota(item, f, { cuentas, movimientos, categorias, centavos }) {
  const vence = venceDe(item);
  if (!DIA.test(vence)) throw new Error('Este compromiso no tiene fecha de vencimiento. Póngasela con «Cambiar fecha».');
  let pago;
  if (f.modo === 'existente') {
    const m = movimientos.find(x => x.id === f.movimientoId);
    if (!m) throw new Error('Elija el pago que ya está en el libro.');
    pago = { modo: 'existente', movimientoId: m.id, montoVistoCentavos: m.monto_centavos };
  } else {
    const montoCentavos = centavos(f.monto), cuenta = cuentas.find(c => c.id === f.cuentaId);
    if (!(montoCentavos > 0)) throw new Error('Introduzca un monto mayor que cero.');
    if (!cuenta) throw new Error('Elija la cuenta.');
    if (!DIA.test(f.fecha)) throw new Error('Elija la fecha del pago.');
    pago = { modo: f.modo, cuentaId: cuenta.id, montoCentavos, categoriaId: categorias.some(c => c.id === f.categoriaId) ? f.categoriaId : null,
      descripcion: String(f.descripcion || '').trim() || `Cuota ${item.name}`.slice(0, 500), fecha: f.fecha, confirmaDuplicado: f.confirmaDuplicado === true };
    if (f.modo === 'nuevo_historial') {
      const cuadreVisto = cuadreDe(cuenta);
      if (!cuadreVisto) throw new Error('Esa cuenta no tiene un cuadre: regístrelo como gasto nuevo.');
      Object.assign(pago, { cuadreVisto, antesDelCuadre: true, cuentaComoGasto: f.cuentaComoGasto !== false });
    }
  }
  return { compromisoId: idDe(item), venceVisto: vence, vistoEn: versionDe(item.raw),
    saldoVistoCentavos: Number.isSafeInteger(item.raw?.saldo_pendiente_centavos) ? item.raw.saldo_pendiente_centavos : null,
    pago, nota: String(f.nota || '').trim().slice(0, 500), aceptaDiferencia: f.aceptaDiferencia === true };
}

export function cuerpoVence(item, venceEn) {
  if (!DIA.test(venceEn)) throw new Error('Elija la nueva fecha.');
  const actual = venceDe(item);
  if (actual === venceEn) throw new Error('Ya vence en esa fecha.');
  return { tipo: item.source === 'factura' ? 'obligacion' : 'compromiso', id: idDe(item), venceVisto: DIA.test(actual) ? actual : null, vistoEn: versionDe(item.raw), venceEn };
}

export function htmlCuota(item, f, { cuentas, movimientos, categorias, esc, dinero, dia = String, ocupado, error, sinComprobar }) {
  const opciones = (lista, elegido) => lista.map(([v, t]) => `<option value="${esc(v)}"${v === elegido ? ' selected' : ''}>${esc(t)}</option>`).join('');
  const campo = (id, rotulo, control) => `<label class="field-label" for="${id}">${rotulo}</label>${control}`;
  const marca = (name, texto, on) => `<label class="check-line"><input type="checkbox" name="${name}"${on ? ' checked' : ''}><span>${texto}</span></label>`;
  const nuevo = f.modo !== 'existente';
  return `<p class="soft-note">${esc(item.name)} · vence el ${esc(dia(venceDe(item)))}. Se paga solo esta cuota; el compromiso sigue con la fecha siguiente.</p>
${campo('cuota-modo', 'Cómo se pagó', `<select class="field-select" id="cuota-modo" name="cuota-modo">${opciones(MODOS, f.modo)}</select>`)}
${nuevo ? `${campo('cuota-monto', 'Monto (RD$)', `<input class="field-control" id="cuota-monto" name="cuota-monto" inputmode="decimal" value="${esc(f.monto)}">`)}
${campo('cuota-cuentaId', 'Cuenta', `<select class="field-select" id="cuota-cuentaId" name="cuota-cuentaId">${opciones(cuentas.map(c => [c.id, c.nombre]), f.cuentaId)}</select>`)}
${campo('cuota-categoriaId', 'Categoría', `<select class="field-select" id="cuota-categoriaId" name="cuota-categoriaId">${opciones([['', 'Sin categoría'], ...categorias.map(c => [c.id, c.nombre])], f.categoriaId)}</select>`)}
${campo('cuota-fecha', 'Fecha del pago', `<input class="field-control" type="date" id="cuota-fecha" name="cuota-fecha" value="${esc(f.fecha)}">`)}
${campo('cuota-descripcion', 'Descripción', `<input class="field-control" id="cuota-descripcion" name="cuota-descripcion" maxlength="500" value="${esc(f.descripcion)}">`)}
${f.modo === 'nuevo_historial' ? marca('cuota-cuentaComoGasto', 'Cuenta como gasto del mes (quite la marca si ya entró en «gastos no documentados»)', f.cuentaComoGasto) : ''}
${marca('cuota-confirmaDuplicado', 'Es un pago distinto aunque haya otro igual', f.confirmaDuplicado)}`
    : campo('cuota-movimientoId', 'Pago del libro', `<select class="field-select" id="cuota-movimientoId" name="cuota-movimientoId">${opciones([['', 'Elija el pago'],
      ...movimientos.map(m => [m.id, `${dia(String(m.fecha).slice(0, 10))} · ${dinero(m.monto_centavos)} · ${m.descripcion || 'Gasto'}`])], f.movimientoId)}</select>`)
  + (movimientos.length > LARGA ? `<p class="soft-note">La lista es larga: ${movimientos.length} gastos sin usar. Están todos, del más reciente al más antiguo.</p>` : '')
  + (sinComprobar ? '<p class="soft-note">No se pudo comprobar qué gastos ya cerraron recibos: el servidor lo revisa al guardar.</p>' : '')}
${marca('cuota-aceptaDiferencia', 'Dar la cuota por pagada aunque el monto no coincida', f.aceptaDiferencia)}
${error ? `<div class="notice warning" role="alert">${esc(error)}</div>` : ''}
<button class="primary-btn full" type="button" data-do="cuota-save"${ocupado ? ' disabled' : ''}>Pagar esta cuota</button>`;
}

export function htmlVence(item, fecha, { esc, dia = String, ocupado, error }) {
  return `<p class="soft-note">${esc(item.name)} · ${venceDe(item) ? 'vence el ' + esc(dia(venceDe(item))) : 'sin fecha'}. Solo cambia la fecha.${item.source === 'compromiso' && REPITE.has(plano(item.raw?.frecuencia || item.raw?.frequency)) ? ' Las cuotas siguientes vuelven a su día de siempre.' : ''}</p>
<label class="field-label" for="vence-fecha">Nueva fecha</label><input class="field-control" type="date" id="vence-fecha" name="vence-fecha" value="${esc(fecha)}">
${error ? `<div class="notice warning" role="alert">${esc(error)}</div>` : ''}
<button class="primary-btn full" type="button" data-do="vence-save"${ocupado ? ' disabled' : ''}>Guardar fecha</button>`;
}
