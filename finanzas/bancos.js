// «Bancos» en Central Finanzas: cuentas bancarias vinculadas, propuestas pendientes, avisos sin reconocer, estados de cuenta y conciliación.
// Regla del dueño: cada movimiento es una propuesta y se confirma con un toque de dueño/administrador; el servidor (acción `pwaBanco`)
// lo registra por el mismo camino que «Registrar movimiento». Excepción (16/12): las salidas que el banco confirma pueden registrarse
// solas en el servidor (apagado de fábrica); aquí se ven marcadas. «Cobros por confirmar» (antes «Por confirmar») son ventas de la Caja cobradas por
// transferencia de otro banco: NADA que ver con las compras de tarjeta; esas, si no se descontaron solas, están en «Pendientes» con su motivo.
// Aquí no hay montos ni nombres en consola: los errores se muestran en pantalla y no se escriben en el registro.
import { leeEstadoDeCuenta, lotes } from './bancos-archivos.js?v=36.18';

const BRANCH = 'dcarela';
const TIPOS = [['compra', 'Compra'], ['retiro', 'Retiro'], ['deposito', 'Depósito'], ['transferencia_recibida', 'Transferencia recibida'],
  ['transferencia_enviada', 'Transferencia enviada'], ['pago_tarjeta', 'Pago de tarjeta'], ['comision', 'Comisión'], ['reverso', 'Reverso']];
const TIPO_TXT = Object.fromEntries([...TIPOS, ['salida', 'Salida'], ['entrada', 'Entrada'], ['rechazo', 'Rechazo'], ['informativo', 'Informativo']]);
const TIPOS_CUENTA = [['corriente', 'Cuenta corriente'], ['ahorro', 'Cuenta de ahorro'], ['tarjeta_credito', 'Tarjeta de crédito']];
const ESTADO_ARCHIVO = { nueva: 'Nueva', ya_recibida: 'Ya llegó por aviso', ya_importada: 'Ya importada' };
const PESTANAS = [['pendientes', 'Pendientes'], ['confirmar', 'Cobros por confirmar'], ['cuentas', 'Cuentas'], ['sin', 'Sin reconocer'], ['importar', 'Importar']];

// Por qué un cargo del banco sigue en «Pendientes» sin descontarse solo, en palabras del dueño (el servidor manda el código en auto_motivo_codigo).
export const ETIQUETA_MOTIVO = {
  tasa: 'Falta la tasa del dólar', ya_registrado_a_mano: 'Parece que ya lo anotó a mano', duplicado_banco: 'Parece repetido', antes_del_cuadre: 'Entró antes del último cuadre',
  tarjeta_sin_cuenta: 'Tarjeta sin cuenta enlazada', varias_cuentas: 'Varias cuentas posibles', cuenta_en_dolares: 'Cuenta en dólares', cuenta_sin_enlace: 'Cuenta sin enlace a Finanzas',
  cuenta_inactiva: 'Cuenta de Finanzas inactiva', sin_categoria: 'Falta una categoría para este gasto', reembolso: 'Reembolso o devolución', reverso: 'Reverso o anulación',
  formato_sin_verificar: 'Formato de aviso sin verificar', no_aprobado: 'El banco no lo marca como aprobado', fecha_dudosa: 'Fecha dudosa', moneda_dudosa: 'Moneda dudosa',
  no_es_salida: 'No es una compra, comisión ni retiro', antes_de_encender: 'Anterior al débito automático', simulacion: 'Demostración: no se registró nada',
  cuenta_por_pagar: 'Parece el pago de una cuenta por pagar', factura_captada: 'Hay una factura del mismo importe', sin_cuenta_efectivo: 'Falta la cuenta de efectivo',
  registro_rechazado: 'Finanzas no lo aceptó', otro: 'Necesita su confirmación',
};

const esc = x => String(x ?? '').replace(/[&<>"']/g, s => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[s]));
const nulo = v => (v === '' || v === undefined ? null : v);
// El servidor nuevo siempre manda `por_confirmar`; el anterior no, y rechaza `otrosUltimos4` y `enlaza_venta`.
const servidorNuevo = data => Array.isArray(data?.por_confirmar);
const entero = v => (/^-?\d+$/.test(String(v ?? '').trim()) ? Number(v) : null);

export function pesos(centavos, moneda = 'DOP') {
  if (!Number.isSafeInteger(centavos)) return '—';
  const signo = centavos < 0 ? '-' : '';
  const n = Math.abs(centavos), enteros = String(Math.floor(n / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ','), dec = String(n % 100).padStart(2, '0');
  return `${signo}${moneda === 'USD' ? 'US$' : 'RD$'} ${enteros}.${dec}`;
}
// «1,250.50» escrito por el dueño -> centavos.
export function aCentavos(texto) {
  const t = String(texto ?? '').replace(/RD\$|US\$|\s/g, '').replace(/,/g, '');
  const m = /^(-?)(\d{1,11})(?:\.(\d{1,2}))?$/.exec(t);
  return m ? (m[1] ? -1 : 1) * (Number(m[2]) * 100 + Number((m[3] || '').padEnd(2, '0') || 0)) : null;
}

// ---- Cuerpos de las peticiones: la forma exacta que acepta la entrada y el servidor (cualquier campo de más o de menos se rechaza).

export const cuerpo = {
  lista: () => base('lista', {}),
  cuentaGuarda: c => base('cuenta_guarda', { id: nulo(c.id), banco: c.banco, alias: c.alias, tipo: c.tipo, ultimos4: c.ultimos4, moneda: c.moneda,
    correos: c.correos || [], remitentes: c.remitentes || [], cuentaFinanzasId: nulo(c.cuentaFinanzasId), aperturaCentavos: c.aperturaCentavos ?? null, aperturaFecha: nulo(c.aperturaFecha),
    ...(c.otrosUltimos4 ? { otrosUltimos4: c.otrosUltimos4 } : {}) }),
  enlazaVenta: (id, venta) => base('enlaza_venta', { id: nulo(id), venta }),
  cuentaBaja: id => base('cuenta_baja', { id }),
  saldo: (id, saldoCentavos, fecha) => base('saldo', { id, saldoCentavos, fecha }),
  edita: m => base('edita', { id: m.id, tipo: m.tipo, montoCentavos: m.montoCentavos, comercio: nulo(m.comercio), fecha: m.fecha, cuentaId: nulo(m.cuentaId) }),
  ignora: (id, motivo = null) => base('ignora', { id, motivo: nulo(motivo) }),
  reabre: id => base('reabre', { id }),
  resuelveDuda: (id, candidato, respuesta) => base('resuelve_duda', { id, candidato, respuesta }),
  confirma: c => base('confirma', { id: c.id, modo: c.modo, tipo: nulo(c.tipo), cuentaId: nulo(c.cuentaId), cuentaDestinoId: nulo(c.cuentaDestinoId),
    categoriaId: nulo(c.categoriaId), descripcion: String(c.descripcion || ''), fecha: nulo(c.fecha), montoCentavos: c.montoCentavos ?? null }),
  ensenaPrueba: p => base('ensena_prueba', { tipo: p.tipo, plantillas: p.plantillas, muestra: p.muestra, mesPrimero: p.mesPrimero === true }),
  ensenaGuarda: p => base('ensena_guarda', { id: null, nombre: p.nombre, banco: p.banco, remitente: p.remitente, asuntoContiene: p.asuntoContiene, tipo: p.tipo,
    plantillas: p.plantillas, mesPrimero: p.mesPrimero === true, movimientoId: nulo(p.movimientoId), muestra: nulo(p.muestra) }),
  reglaBaja: id => base('regla_baja', { id }),
  importaVista: (cuentaId, filas) => base('importa_vista', { cuentaId, filas }),
  importaConfirma: (cuentaId, filas) => base('importa_confirma', { cuentaId, filas }),
};
function base(operacion, campos) { return { action: 'pwaBanco', operacion, sucursal_de_trabajo: BRANCH, ...campos }; }

// ---- Pantallas (HTML puro: sin DOM, para poder probarlas)

const campo = (clave, etiqueta, valor = '', extra = '') => `<label class="field-label" for="bn-${clave}">${esc(etiqueta)}</label><input class="field-control" id="bn-${clave}" data-f="${clave}" value="${esc(valor)}" ${extra}>`;
const area = (clave, etiqueta, valor = '', filas = 4) => `<label class="field-label" for="bn-${clave}">${esc(etiqueta)}</label><textarea class="field-area" id="bn-${clave}" data-f="${clave}" rows="${filas}">${esc(valor)}</textarea>`;
const lista = (clave, etiqueta, opciones, actual) => `<label class="field-label" for="bn-${clave}">${esc(etiqueta)}</label><select class="field-select" id="bn-${clave}" data-f="${clave}">${opciones.map(([v, t]) => `<option value="${esc(v)}"${v === actual ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
const boton = (accion, texto, clase = 'secondary-btn', datos = {}) => `<button class="${clase}" type="button" data-bn="${accion}"${Object.entries(datos).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('')}>${esc(texto)}</button>`;
const etiquetaFormato = f => (f === 'verificado' || f === 'ensenado' || f === 'estado_cuenta' ? '' : f === 'heredado' ? '<small> · lector de siempre</small>' : '<small> · formato sin verificar con un aviso real</small>');

// 36.17: lo de menos uso, a un toque. Al repintar se respeta lo que estaba abierto; `abrir`: trae algo y sale abierto.
const plegar = (id, titulo, html, abrir = '', previo = globalThis.document?.querySelector?.(`details[data-plegado="${id}"]`), firma = String(abrir || '').replace(/"/g, '')) => `<details class="plegado" data-plegado="${id}"${firma ? ` data-firma="${firma}"` : ''}${(firma && firma !== previo?.dataset?.firma) || previo?.open ? ' open' : ''}><summary><span>${titulo}</span><span class="chev" aria-hidden="true">›</span></summary>${html}</details>`;

export function htmlPendiente(m, ctx, abierto) {
  const cuenta = (ctx.cuentas || []).find(c => c.id === m.cuenta_id);
  const sug = m.sugerencia || {};
  const signo = m.signo > 0 ? '+' : '-';
  const notas = (sug.notas || []).map(n => `<div class="notice">${esc(n)}</div>`).join('');
  const dudosa = !m.cuenta_id && (m.cuentas_candidatas || []).length ? '<div class="notice warning">Hay varias cuentas posibles: elija la cuenta al editar.</div>' : '';
  // Los botones solo si «lista» anunció `resuelve_duda`; con ese anuncio, `candidatos` es la lista completa de lo que queda por responder.
  const candidatos = Array.isArray(m.candidatos) ? m.candidatos
    : [...(m.duda_libro ? [{ clase: 'asiento', id: m.duda_libro }] : []), ...(m.posible_duplicado_de ? [{ clase: 'movimiento', id: m.posible_duplicado_de }] : [])];
  const dup = ctx.resuelveDuda ? candidatos.map(c => {
    const otro = c.clase === 'movimiento' && (ctx.movimientos || []).find(x => x.id === c.id);
    const texto = c.clase === 'asiento' ? 'Se parece a un gasto que usted ya anotó.' : `Se parece a otro aviso del banco${otro ? `: ${esc(otro.comercio || 'sin comercio')} · ${esc(otro.fecha || 'sin fecha')}` : ''}.`;
    const responde = (respuesta, rotulo) => boton('duda', rotulo, 'secondary-btn', { id: m.id, mov: c.id, p: `${c.clase}:${respuesta}` });
    return `<div class="notice warning">${texto}<div class="btn-pair">${responde('es_el_mismo', 'Es el mismo')}${responde('son_distintos', 'Son distintos')}</div></div>`;
  }).join('') : (m.duda_libro ? '<div class="notice warning">Se parece a un gasto que usted ya anotó. Revíselo antes de confirmar.</div>' : '')
    + (m.posible_duplicado_de ? '<div class="notice warning">Parece repetido con otro movimiento del banco. Revíselo antes de confirmar.</div>' : '');
  const moneda = m.moneda_inferida ? '<small> · moneda tomada de la cuenta</small>' : '';
  const etiqueta = ETIQUETA_MOTIVO[m.auto_motivo_codigo];
  const motivo = m.auto_motivo ? `<div class="notice">${etiqueta ? `<b>${esc(etiqueta)}.</b> ` : ''}No se registró solo: ${esc(m.auto_motivo)}${m.auto_motivo_codigo === 'tasa' ? ' Si usted escribe los pesos que le cobraron y confirma, queda igual que si lo hubiera hecho el sistema: no se descuenta dos veces.' : ''}</div>` : '';
  // Depósito de una venta ya contada: se enlaza, no se ofrece el formulario de registro (saldría como ingreso).
  const venta = sug.venta && !sug.corte ? sug.venta : null;
  const primero = venta ? boton('enlaza', 'Enlazar con la venta ' + (venta.folio || ''), ctx.secundario ? 'secondary-btn' : 'primary-btn', { id: venta.id, mov: m.id }) : boton('abre-confirma', 'Confirmar', ctx.secundario ? 'secondary-btn' : 'primary-btn', { id: m.id });
  return `<article class="card small-card" data-id="${esc(m.id)}"><div class="info-line"><span><b>${esc(TIPO_TXT[m.tipo] || m.tipo)}</b>${etiquetaFormato(m.formato)}</span><strong>${signo} ${esc(pesos(m.monto_centavos, m.moneda))}${moneda}</strong></div>
    <p>${esc(m.comercio || 'Sin comercio')} · ${esc(m.fecha || 'sin fecha')}${cuenta ? ' · ' + esc(cuenta.alias) + ' ····' + esc(cuenta.ultimos4) : ''}${m.en_estado_cuenta ? ' · también en el estado de cuenta' : ''}${m.estado === 'confirmando' ? ' · confirmando…' : ''}</p>${dudosa}${dup}${notas}${motivo}
    ${abierto === 'confirma:' + m.id ? htmlConfirma(m, ctx) : abierto === 'edita:' + m.id ? htmlEdita(m, ctx) : `<div class="btn-pair">${primero}${boton('ignora', 'Ignorar', 'secondary-btn', { id: m.id })}</div>${plegar('bn-' + esc(m.id), 'Más opciones', `${venta ? boton('abre-confirma', 'Ya está registrado', 'secondary-btn full', { id: m.id }) : ''}${boton('abre-edita', 'Editar', 'secondary-btn full', { id: m.id })}`)}`}</article>`;
}

export function htmlConfirma(m, ctx) {
  const sug = m.sugerencia || {};
  // Venta ya contada: ni ingreso ni transferencia (el servidor solo frena el ingreso); únicamente marcarlo visto.
  if (sug.venta && !sug.corte) return `<div data-form="confirma" data-id="${esc(m.id)}"><div class="notice warning">El depósito queda como visto: no se crea ningún ingreso y la venta ${esc(sug.venta.folio || '')} sigue en «Cobros por confirmar». No se puede deshacer desde aquí. Si es el cobro de esa venta, cancele y use «Enlazar con la venta». Si es otro dinero, anótelo también en «Registrar movimiento».</div>
    <div class="btn-pair">${boton('confirma', 'Confirmar', 'primary-btn', { id: m.id })}${boton('cierra', 'Cancelar')}</div></div>`;
  const finanzas = (ctx.cuentasFinanzas || []).filter(c => c.moneda === 'DOP' || !c.moneda);
  const tipo = sug.tipo_finanzas || (m.signo > 0 ? 'ingreso' : 'gasto');
  const cuentaBanco = (ctx.cuentas || []).find(c => c.id === m.cuenta_id);
  const sugerida = cuentaBanco?.cuenta_finanzas_id && finanzas.some(c => c.id === cuentaBanco.cuenta_finanzas_id) ? cuentaBanco.cuenta_finanzas_id : finanzas[0]?.id;
  // Dinero que entra al banco (p. ej. el efectivo de un corte) sale de otra cuenta: la del banco va de destino. Si sale del banco, va de origen.
  const otra = finanzas.find(c => c.id !== sugerida)?.id;
  const entra = tipo === 'transferencia' && m.signo > 0;
  const origen = entra ? otra : sugerida, destino = tipo === 'transferencia' ? (entra ? sugerida : otra) || '' : '';
  const otraMoneda = m.moneda !== 'DOP';
  const puedeRegistrar = ctx.puedeRegistrar === true && (!otraMoneda || m.signo < 0);
  const categorias = (ctx.categorias || []).filter(c => c.tipo === (m.signo > 0 ? 'ingreso' : 'gasto'));
  const modos = [...(puedeRegistrar ? [['registrar', 'Registrar en Finanzas']] : []), ['ya_registrado', 'Ya está registrado (solo marcar visto)']];
  const aviso = puedeRegistrar ? '' : `<div class="notice">${m.moneda === 'DOP' ? 'El registro desde el teléfono no está disponible ahora.' : 'Este dinero en dólares solo se puede marcar como ya registrado: anótelo en el panel.'}</div>`;
  const pesosCobrados = otraMoneda && puedeRegistrar ? campo('montoDop', 'Pesos que le cobraron (los ve en la app del banco)', '', 'inputmode="decimal"') : '';
  return `<div data-form="confirma" data-id="${esc(m.id)}">${aviso}${lista('modo', 'Qué hacer', modos, modos[0][0])}${pesosCobrados}
    ${lista('tipo', 'Tipo en Finanzas', [['gasto', 'Gasto'], ['ingreso', 'Ingreso'], ['transferencia', 'Transferencia']], tipo)}
    ${lista('cuentaId', tipo === 'transferencia' ? 'Cuenta de origen' : 'Cuenta en Finanzas', finanzas.map(c => [c.id, c.nombre]), origen)}
    ${lista('cuentaDestinoId', 'Cuenta destino (solo transferencias)', [['', '—'], ...finanzas.map(c => [c.id, c.nombre])], destino)}
    ${lista('categoriaId', 'Categoría', [['', 'Sin categoría'], ...categorias.map(c => [c.id, c.nombre])], sug.categoria_id || '')}
    ${campo('descripcion', 'Descripción', m.comercio || '')}${campo('fecha', 'Fecha', m.fecha || '', 'type="date"')}
    <div class="btn-pair">${boton('confirma', 'Confirmar', 'primary-btn', { id: m.id })}${boton('cierra', 'Cancelar')}</div></div>`;
}

export function htmlEdita(m, ctx) {
  const cuentas = (ctx.cuentas || []).filter(c => c.activa !== false && c.moneda === m.moneda).map(c => [c.id, `${c.alias} ····${c.ultimos4}`]);
  return `<div data-form="edita" data-id="${esc(m.id)}">${lista('tipo', 'Tipo', TIPOS, m.tipo)}${campo('monto', 'Importe', (m.monto_centavos / 100).toFixed(2), 'inputmode="decimal"')}
    ${campo('comercio', 'Comercio', m.comercio || '')}${campo('fecha', 'Fecha', m.fecha || '', 'type="date"')}${lista('cuentaId', 'Cuenta bancaria', [['', 'Sin elegir'], ...cuentas], m.cuenta_id || '')}
    <div class="btn-pair">${boton('guarda-edita', 'Guardar', 'primary-btn', { id: m.id })}${boton('cierra', 'Cancelar')}</div></div>`;
}

function htmlConciliacion(c, moneda) {
  if (!c) return '';
  const dif = c.diferencia_centavos;
  const estado = dif === null ? 'Sin saldo declarado: escriba el saldo que ve en el banco.' : c.cuadra ? 'Cuadra con el banco.' : `Diferencia ${pesos(dif, moneda)}${c.explicada_por_pendientes ? ' (la explican los pendientes sin confirmar)' : ''}.`;
  return `<div class="notice${dif === null || c.cuadra ? '' : ' warning'}">${esc(estado)}</div>
    <div class="info-line"><span>Esperado (inicial + confirmados)</span><strong>${esc(pesos(c.esperado_centavos, moneda))}</strong></div>
    <div class="info-line"><span>Saldo declarado${c.saldo_declarado_fecha ? ' al ' + esc(c.saldo_declarado_fecha) : ''}</span><strong>${esc(pesos(c.saldo_declarado_centavos, moneda))}</strong></div>
    <div class="info-line"><span>Pendientes sin confirmar</span><strong>${c.pendientes} · ${esc(pesos(c.pendientes_neto_centavos, moneda))}</strong></div>
    ${c.sin_apertura ? '<div class="notice">Falta el saldo inicial: sin él la comparación no es completa.</div>' : ''}
    ${c.cortes?.sin_deposito ? `<div class="notice">${c.cortes.sin_deposito} ${c.cortes.sin_deposito===1?'corte revisado sin depósito parecido':'cortes revisados sin depósito parecido'} en esta cuenta (solo lectura).</div>` : ''}`;
}

// Cobros de la Caja «otro banco, por confirmar»: la venta ya se contó; confirmar solo la enlaza con el depósito.
export function htmlPorConfirmar(data, abierto) {
  if (!servidorNuevo(data)) return '<div class="card small-card"><p>«Cobros por confirmar» estará disponible cuando se actualice el sistema del negocio. Lo demás de Bancos funciona igual.</p></div>';
  const tarjetas = (data.por_confirmar || []).map(v => {
    const titulo = v.clase === 'abono' ? 'Abono' : 'Venta ' + (v.folio || '');
    const depositos = (v.sugerencias || []).map(d => `<div class="info-line"><span>Depósito ${esc(d.fecha || 'sin fecha')}${d.comercio ? ' · ' + esc(d.comercio) : ''} · ${esc(pesos(d.monto_centavos))}</span>${boton('enlaza', 'Es este', 'primary-btn', { id: v.id, mov: d.movimiento_id })}</div>`).join('')
      || '<div class="notice">Todavía no llegó un aviso del banco que coincida.</div>';
    return `<article class="card small-card" data-id="${esc(v.id)}"><div class="info-line"><span><b>${esc(titulo)}</b>${v.sucursal === 'dcarela' ? '' : ' · Plaza'}</span><strong>${esc(pesos(v.monto_centavos))}</strong></div>
      <p>${esc(v.cliente || 'Cliente sin nombre')} · ${esc(v.fecha || '')}${v.cuenta_nombre ? ' · ' + esc(v.cuenta_nombre) : ''}</p>${depositos}
      ${abierto === 'yacayo:' + v.id
        ? `<div class="notice warning">Quedará como recibido sin prueba del banco. No se puede deshacer desde aquí.${v.sugerencias?.length ? ' Si el depósito de arriba es este cobro, use «Es este».' : ''}</div><div class="btn-pair">${boton('enlaza', 'Sí, ya cayó', 'primary-btn', { id: v.id })}${boton('cierra', 'Cancelar')}</div>`
        : boton('abre-yacayo', 'Ya cayó (sin aviso del banco)', 'secondary-btn full', { id: v.id })}</article>`;
  }).join('') || '<div class="card small-card"><p>No hay transferencias por confirmar.</p></div>';
  const hechas = (data.confirmados || []).filter(m => m.venta).slice(0, 10).map(m => `<div class="info-line"><span>Venta ${esc(m.venta.folio || '')} · ${esc(pesos(m.monto_centavos, m.moneda))}</span>${boton('reabre', 'Deshacer', 'secondary-btn', { id: m.id })}</div>`).join('');
  return `<div class="notice">Aquí solo van las ventas cobradas por transferencia a otro banco. Las compras con tarjeta que no se descontaron solas están en «Pendientes», con su motivo.</div>${data.por_confirmar_error ? '<div class="notice warning">No se pudieron leer las ventas. Reintente.</div>' : ''}${tarjetas}${hechas ? `<h3>Confirmadas con depósito</h3><div class="card">${hechas}</div>` : ''}`;
}

function htmlAutomaticos(data) {
  const original = m => (m.original?.moneda === 'USD' ? ` <small>(US$ ${esc((m.original.monto_centavos / 100).toFixed(2))}${m.pesos_estimados ? ', pesos estimados' : ''})</small>` : '');
  const fila = m => `<div class="info-line"><span>${esc(m.fecha || '')} · ${esc(m.comercio || TIPO_TXT[m.tipo] || m.tipo)}${original(m)}</span><strong>- ${esc(pesos(m.monto_centavos, m.moneda))}</strong></div>`;
  const filas = (data.confirmados || []).filter(m => m.automatico).slice(0, 15).map(fila).join('');
  const enlazados = (data.confirmados || []).filter(m => m.auto_enlazado).slice(0, 15).map(fila).join('');
  return (filas ? `<h3>Registrados solos por aviso del banco</h3><div class="notice">Estos ya están descontados. Si usted también los anota en Registrar movimiento, quedarán dos veces.</div><div class="card">${filas}</div>` : '')
    + (enlazados ? `<h3>Ya estaban anotados a mano: enlazados solos, sin descontar otra vez</h3><div class="card">${enlazados}</div>` : '');
}

export function htmlCuentas(data, ctx, abierto) {
  const catalogo = data.catalogo || [];
  const tarjetas = (data.cuentas || []).map(c => {
    const banco = catalogo.find(b => b.id === c.banco);
    const activa = c.activa !== false;
    return `<article class="card small-card" data-id="${esc(c.id)}"><div class="info-line"><span><b>${esc(c.alias)}</b> · ${esc(banco?.nombre || c.banco)}</span><strong>····${esc([c.ultimos4, ...(c.otros_ultimos4 || [])].join(' · ····'))}</strong></div>
      <p>${esc((TIPOS_CUENTA.find(t => t[0] === c.tipo) || [])[1] || c.tipo)} · ${esc(c.moneda)}${activa ? '' : ' · desactivada'}</p>
      ${activa ? htmlConciliacion(c.conciliacion, c.moneda) : ''}
      ${abierto === 'saldo:' + c.id ? `<div data-form="saldo" data-id="${esc(c.id)}">${campo('saldo', 'Saldo que ve en el banco', '', 'inputmode="decimal"')}${campo('fecha', 'Al día', ctx.hoy || '', 'type="date"')}<div class="btn-pair">${boton('guarda-saldo', 'Guardar saldo', 'primary-btn', { id: c.id })}${boton('cierra', 'Cancelar')}</div></div>`
        : activa ? `<div class="btn-pair">${boton('abre-saldo', 'Declarar saldo', 'secondary-btn', { id: c.id })}${boton('abre-cuenta', 'Editar', 'secondary-btn', { id: c.id })}</div>${plegar('bn-cuenta-' + esc(c.id), 'Más opciones', boton('baja-cuenta', 'Quitar cuenta', 'danger-btn full', { id: c.id }))}` : ''}</article>`;
  }).join('') || '<div class="card small-card"><p>Todavía no vinculó ninguna cuenta. Mientras no haya una, los avisos del banco no se leen aquí.</p></div>';
  return `${tarjetas}${abierto === 'cuenta' || String(abierto).startsWith('cuenta:') ? htmlFormCuenta(data, ctx, abierto) : boton('abre-cuenta', 'Vincular cuenta', 'primary-btn full')}`;
}

export function htmlFormCuenta(data, ctx, abierto) {
  const actual = String(abierto).startsWith('cuenta:') ? (data.cuentas || []).find(c => c.id === String(abierto).slice(7)) : null;
  const bancos = (data.catalogo || []).map(b => [b.id, b.nombre]);
  const banco = actual?.banco || bancos[0]?.[0];
  const sugerido = (data.catalogo || []).find(b => b.id === banco)?.sugeridos?.[0] || '';
  const fin = [['', 'Sin enlazar'], ...(ctx.cuentasFinanzas || []).map(c => [c.id, c.nombre])];
  return `<div class="card small-card" data-form="cuenta" data-id="${esc(actual?.id || '')}"><h3>${actual ? 'Editar cuenta' : 'Vincular cuenta'}</h3>
    <div class="notice">Solo los últimos 4 dígitos: nunca el número completo ni claves.</div>
    ${lista('banco', 'Banco', bancos, banco)}${campo('alias', 'Nombre', actual?.alias || '')}${lista('tipo', 'Tipo', TIPOS_CUENTA, actual?.tipo || 'corriente')}
    ${campo('ultimos4', 'Últimos 4 dígitos', actual?.ultimos4 || '', 'inputmode="numeric" maxlength="4"')}${lista('moneda', 'Moneda', [['DOP', 'Pesos (DOP)'], ['USD', 'Dólares (USD)']], actual?.moneda || 'DOP')}
    ${servidorNuevo(data) ? campo('otros', 'Otros últimos 4 (tarjeta de débito; separe con coma)', (actual?.otros_ultimos4 || []).join(', '), 'inputmode="numeric"') : '<div class="notice">Los otros últimos 4 (tarjeta de débito) se podrán escribir cuando se actualice el sistema.</div>'}
    ${campo('correos', 'Gmail donde llegan los avisos (separe con coma)', (actual?.correos || []).join(', '), 'placeholder="negocio@gmail.com"')}
    ${campo('remitentes', 'Remitente de los avisos (obligatorio si el banco no tiene dominio verificado)', (actual?.remitentes || []).join(', '), `placeholder="${esc(sugerido || 'banco.com.do')}"`)}
    ${lista('cuentaFinanzasId', 'Cuenta de Finanzas que le corresponde (opcional)', fin, actual?.cuenta_finanzas_id || '')}
    ${campo('apertura', 'Saldo inicial (opcional)', actual?.apertura_centavos == null ? '' : (actual.apertura_centavos / 100).toFixed(2), 'inputmode="decimal"')}${campo('aperturaFecha', 'Fecha del saldo inicial', actual?.apertura_fecha || '', 'type="date"')}
    <div class="btn-pair">${boton('guarda-cuenta', 'Guardar', 'primary-btn', { id: actual?.id || '' })}${boton('cierra', 'Cancelar')}</div></div>`;
}

export function htmlSinReconocer(data, abierto, prueba) {
  const items = (data.sin_reconocer || []).map(m => `<article class="card small-card" data-id="${esc(m.id)}"><div class="info-line"><span>${esc(m.remitente || 'Remitente desconocido')}</span><strong>${esc(m.banco)}</strong></div>
    <p>${esc(m.asunto || '(sin asunto)')}</p><p><small>${esc(m.motivo || '')}</small></p>
    <div class="btn-pair">${boton('abre-ensena', 'Enseñar patrón', 'primary-btn', { id: m.id })}${boton('ignora', 'Ignorar', 'secondary-btn', { id: m.id })}</div></article>`).join('')
    || '<div class="card small-card"><p>No hay avisos sin reconocer.</p></div>';
  const form = String(abierto).startsWith('ensena') ? htmlEnsena(data, abierto, prueba) : '';
  const reglas = (data.reglas || []).map(r => `<div class="info-line"><span>${esc(r.nombre)} · ${esc(TIPO_TXT[r.tipo] || r.tipo)}</span>${boton('baja-regla', 'Quitar', 'danger-btn', { id: r.id })}</div>`).join('');
  const ign = (data.ignorados || []).map(m => `<div class="info-line"><span>${esc(m.asunto || m.comercio || m.tipo || 'Aviso')}${m.ignorado_auto ? ' · ignorado solo' : ''}</span>${boton('reabre', 'Reabrir', 'secondary-btn', { id: m.id })}</div>`).join('');
  return `${items}${form || boton('abre-ensena', 'Enseñar un patrón nuevo', 'secondary-btn full')}
    ${reglas ? `<h3>Patrones enseñados</h3><div class="card">${reglas}</div>` : ''}${ign ? `<h3>Ignorados</h3><div class="card">${ign}</div>` : ''}`;
}

export function htmlEnsena(data, abierto, prueba) {
  const movimiento = String(abierto).startsWith('ensena:') ? (data.sin_reconocer || []).find(m => m.id === String(abierto).slice(7)) : null;
  const bancos = (data.catalogo || []).map(b => [b.id, b.nombre]);
  const resultado = !prueba ? '' : prueba.reconocido
    ? `<div class="notice">Se leería: ${esc(TIPO_TXT[prueba.tipo] || prueba.tipo || '')} ${esc(pesos(prueba.campos?.monto_centavos, prueba.campos?.moneda))}${prueba.campos?.comercio ? ' · ' + esc(prueba.campos.comercio) : ''}${prueba.campos?.fecha ? ' · ' + esc(prueba.campos.fecha) : ''}</div>`
    : `<div class="notice warning">No se pudo leer con esa plantilla: ${esc(prueba.motivo || prueba.error || 'revise las palabras y los marcadores')}.</div>`;
  return `<div class="card small-card" data-form="ensena" data-mov="${esc(movimiento?.id || '')}"><h3>Enseñar un patrón</h3>
    <div class="notice">Pegue el texto del correo. Escriba la frase con marcadores: <b>{monto} {moneda} {comercio} {fecha} {ultimos4} {referencia} {*}</b>. El texto pegado no se guarda.</div>
    ${lista('banco', 'Banco', bancos, movimiento?.banco || bancos[0]?.[0])}${campo('remitente', 'Remitente', movimiento?.remitente || '')}${campo('asunto', 'Palabras del asunto (coma)', '')}
    ${lista('tipo', 'Tipo de movimiento', TIPOS, 'compra')}${area('plantillas', 'Plantillas (una por línea)', '', 3)}${area('muestra', 'Texto del correo', '', 5)}
    <label class="option-line"><input type="checkbox" data-f="mesPrimero"><span>Las fechas vienen mes/día/año</span></label>${campo('nombre', 'Nombre del patrón', '')}${resultado}
    <div class="btn-pair">${boton('prueba-ensena', 'Probar', 'secondary-btn')}${boton('guarda-ensena', 'Guardar', 'primary-btn')}</div>${boton('cierra', 'Cancelar', 'secondary-btn full')}</div>`;
}

export function htmlImportar(data, imp) {
  const cuentas = (data.cuentas || []).filter(c => c.activa !== false).map(c => [c.id, `${c.alias} ····${c.ultimos4}`]);
  if (!cuentas.length) return '<div class="card small-card"><p>Vincule primero una cuenta para poder importar su estado de cuenta.</p></div>';
  const vista = imp?.filas;
  const resumen = vista ? ['nueva', 'ya_recibida', 'ya_importada'].map(k => `${vista.filter(f => f.estado === k).length} ${ESTADO_ARCHIVO[k].toLowerCase()}`).join(' · ') : '';
  const tabla = vista ? `<div class="card">${vista.slice(0, 60).map(f => `<div class="info-line"><span>${esc(f.f)} · ${esc((f.d || '').slice(0, 40))}<small> · ${esc(ESTADO_ARCHIVO[f.estado] || f.estado)}${f.duda_libro ? ' · se parece a un gasto que usted ya anotó' : ''}</small></span><strong>${esc(pesos(f.m, imp.moneda))}</strong></div>`).join('')}</div>${vista.length > 60 ? `<small>Se muestran 60 de ${vista.length}.</small>` : ''}` : '';
  return `<div class="card small-card"><div class="notice">CSV u OFX descargado del banco. Excel y PDF no se admiten. Nada se registra: lo nuevo queda como pendiente.</div>
    ${lista('cuentaId', 'Cuenta', cuentas, imp?.cuentaId || cuentas[0][0])}
    <label class="field-label" for="bn-archivo">Archivo</label><input class="field-control" id="bn-archivo" data-f="archivo" type="file" accept=".csv,.ofx,.qfx,.txt,text/csv,text/plain">
    <label class="option-line"><input type="checkbox" data-f="mesPrimero"${imp?.mesPrimero ? ' checked' : ''}><span>Las fechas vienen mes/día/año</span></label>
    ${imp?.error ? `<div class="notice warning">${esc(imp.error)}</div>` : ''}${imp?.omitidas ? `<div class="notice">${imp.omitidas} ${imp.omitidas===1?'línea sin fecha o importe se omitió':'líneas sin fecha o importe se omitieron'}.</div>` : ''}
    ${boton('lee-archivo', 'Ver vista previa', 'secondary-btn full')}</div>
    ${vista ? `<div class="notice">${esc(resumen)}</div>${tabla}${vista.some(f => f.estado !== 'ya_importada') ? boton('importa', 'Importar como pendientes', 'primary-btn full') : ''}` : ''}`;
}

function htmlImpuestos(imp) {
  if (!imp) return '';
  const filas = (imp.lineas || []).map(l => `<div class="info-line"><span>${esc(l.fecha)} · ${esc(l.concepto || '')}</span><strong>${esc(pesos(l.monto_centavos))}</strong></div>`).join('');
  return `<div class="card small-card"><div class="info-line"><span><b>Impuestos DGII según el banco</b></span><strong>Este mes ${esc(pesos(imp.mes_centavos))}</strong></div>
    <div class="info-line"><span>Este año</span><strong>${esc(pesos(imp.anio_centavos))}</strong></div>
    ${filas || '<p>Aparecen al importar el estado de cuenta (pestaña Importar): los avisos por correo no los traen.</p>'}</div>`;
}

export function htmlPrincipal(estado, ctx) {
  const { data, pestana, abierto } = estado;
  if (estado.cargando && !data) return '<div class="card error-screen"><h2>Consultando Bancos…</h2></div>';
  if (estado.apagado) return `<div class="card small-card"><h3>Bancos no está disponible</h3><p>${esc(estado.apagado)}</p>${boton('recarga', 'Reintentar', 'secondary-btn full')}</div>`;
  if (!data) return `<div class="card error-screen"><div class="error-symbol">!</div><p>${esc(estado.error || 'No se pudo leer Bancos.')}</p>${boton('recarga', 'Reintentar', 'secondary-btn')}</div>`;
  const cuentaCtx = { ...ctx, cuentas: data.cuentas, resuelveDuda: data.resuelve_duda === true, movimientos: [...(data.pendientes || []), ...(data.confirmados || [])] };
  const contenido = pestana === 'cuentas' ? htmlCuentas(data, ctx, abierto)
    : pestana === 'confirmar' ? htmlPorConfirmar(data, abierto)
    : pestana === 'sin' ? htmlSinReconocer(data, abierto, estado.prueba)
      : pestana === 'importar' ? htmlImportar(data, estado.importa)
        : ((data.pendientes || []).length ? '<div class="notice">' + ((data.pendientes || []).some(m => m.auto_motivo) ? 'Pendientes: movimientos del banco que el sistema no descontó solo. Cada uno dice por qué.' : 'Pendientes: movimientos del banco por confirmar.') + '</div>' : '') + ((data.pendientes || []).map((m, i) => htmlPendiente(m, { ...cuentaCtx, secundario: i > 0 }, abierto)).join('') || '<div class="card small-card"><p>No hay movimientos pendientes.</p></div>') + htmlAutomaticos(data) + (data.impuestos ? plegar('bn-impuestos', 'Impuestos DGII', htmlImpuestos(data.impuestos)) : '');
  const cuenta = n => (n ? ` (${n})` : '');
  const nums = { pendientes: data.totales?.pendientes, confirmar: (data.por_confirmar || []).length, sin: data.totales?.sin_reconocer };
  return `<div class="sheet-tabs" style="grid-template-columns:repeat(5,auto);gap:2px;overflow-x:auto">${PESTANAS.map(([k, t]) => `<button type="button" class="${k === pestana ? 'active' : ''}" data-bn="pestana" data-p="${k}">${esc(t)}${cuenta(nums[k])}</button>`).join('')}</div>
    ${estado.mensaje ? `<div class="notice">${esc(estado.mensaje)}</div>` : ''}${estado.error ? `<div class="notice warning">${esc(estado.error)}</div>` : ''}${contenido}`;
}

// ---- Controlador: la lógica de cada toque, sin DOM. `valores` son los campos del formulario abierto (data-f -> valor).

const lis = t => String(t ?? '').split(/[,\n]/).map(x => x.trim()).filter(Boolean);
const mensajeDe = e => String(e?.message || 'No se pudo completar. No se registró nada.').slice(0, 300);

export function crea({ pedir, contexto = () => ({}) }) {
  const estado = { data: null, pestana: 'pendientes', abierto: null, cargando: false, error: null, mensaje: null, apagado: null, prueba: null, importa: null };
  const usa = async p => {
    try { return await pedir(p); } catch (e) {
      // Servidor ya actualizado pero la entrada en la nube todavía no: responde «migración» a las formas nuevas.
      if (e?.code === 'migration_in_progress' && (p.operacion === 'enlaza_venta' || p.operacion === 'resuelve_duda' || 'otrosUltimos4' in p))
        throw new Error('La entrada en la nube todavía no acepta esta función: falta actualizarla. No se cambió nada.');
      throw e;
    }
  };
  const falla = e => { estado.error = mensajeDe(e); estado.mensaje = null; };
  async function cargar() {
    estado.cargando = true;
    try {
      const r = await usa(cuerpo.lista());
      if (r?.ok !== true) throw new Error('Bancos no respondió.');
      estado.data = r; estado.error = null; estado.apagado = null;
    } catch (e) {
      estado.data = null;
      estado.apagado = e?.status === 409 ? mensajeDe(e) : null;
      if (!estado.apagado) falla(e);
    } finally { estado.cargando = false; }
  }
  // `alFallar`: la respuesta a una duda puede quedar vieja (409), así que se vuelve a pedir la lista y el aviso se pone después.
  // `hecho(data)`: con la respuesta perdida, la lista recién leída puede decir que sí se guardó.
  async function conRecarga(fn, ok, alFallar, hecho) {
    estado.error = null; estado.mensaje = null;
    try { const r = await fn(); estado.mensaje = r?.queued ? 'Anotado. Queda pendiente de confirmar; no lo repita.' : ok; estado.abierto = null; estado.prueba = null; } catch (e) {
      if (hecho && (!e?.status || e.status >= 409)) { await cargar(); if (!estado.error && hecho(estado.data)) { estado.mensaje = ok; estado.abierto = null; return; } }
      else if (alFallar && e?.status === 409) await cargar();
      falla(e); return; }
    await cargar();
  }
  const movimiento = id => [...(estado.data?.pendientes || []), ...(estado.data?.sin_reconocer || [])].find(m => m.id === id);
  const acciones = {
    pestana: async (_, { p }) => { estado.pestana = p; estado.abierto = null; estado.error = null; estado.mensaje = null; },
    cierra: async () => { estado.abierto = null; estado.prueba = null; },
    recarga: async () => cargar(),
    'abre-confirma': async (_, { id }) => { estado.abierto = 'confirma:' + id; },
    'abre-edita': async (_, { id }) => { estado.abierto = 'edita:' + id; },
    'abre-saldo': async (_, { id }) => { estado.abierto = 'saldo:' + id; },
    'abre-cuenta': async (_, { id }) => { estado.abierto = id ? 'cuenta:' + id : 'cuenta'; },
    'abre-yacayo': async (_, { id }) => { estado.abierto = 'yacayo:' + id; estado.error = null; estado.mensaje = null; },
    'abre-ensena': async (_, { id }) => { estado.abierto = id ? 'ensena:' + id : 'ensena'; estado.prueba = null; },
    ignora: (v, { id }) => conRecarga(() => usa(cuerpo.ignora(id)), 'Ignorado. Puede reabrirlo desde «Sin reconocer».'),
    reabre: (v, { id }) => conRecarga(() => usa(cuerpo.reabre(id)), 'Reabierto.'),
    duda: (v, { id, mov, p }) => { const [clase, respuesta] = String(p).split(':');
      // Un 409 se dice en palabras sencillas; la respuesta a una duda nunca mueve saldo.
      const responde = () => usa(cuerpo.resuelveDuda(id, { clase, id: mov }, respuesta)).catch(e => {
        if (e?.status !== 409) throw e;
        throw Object.assign(new Error(`Su respuesta no se guardó: ${e.message} No se movió ningún saldo. Revise la lista, ya actualizada.`), { status: 409 });
      });
      return conRecarga(responde, respuesta === 'es_el_mismo' ? 'Anotado como el mismo: no se registra dos veces.' : 'Anotado: son distintos.', true); },
    enlaza: (v, { id, mov }) => conRecarga(() => usa(cuerpo.enlazaVenta(mov, id)), 'Transferencia confirmada. No se creó ningún ingreso.'),
    confirma: (v, { id }) => {
      const m = movimiento(id), modo = v.modo === 'registrar' ? 'registrar' : 'ya_registrado';
      if (modo === 'registrar' && (!v.cuentaId || !v.fecha)) { estado.error = 'Elija la cuenta de Finanzas y la fecha.'; return null; }
      const cobrado = modo === 'registrar' && m?.moneda && m.moneda !== 'DOP' ? aCentavos(v.montoDop) : null;
      if (modo === 'registrar' && m?.moneda && m.moneda !== 'DOP' && !(cobrado > 0 && v.tipo === 'gasto')) { estado.error = 'Escriba los pesos que le cobraron y déjelo como Gasto.'; return null; }
      return conRecarga(() => usa(cuerpo.confirma({ id, modo, tipo: modo === 'registrar' ? v.tipo : null, cuentaId: modo === 'registrar' ? v.cuentaId : null,
        cuentaDestinoId: modo === 'registrar' && v.tipo === 'transferencia' ? v.cuentaDestinoId : null, categoriaId: modo === 'registrar' && v.tipo !== 'transferencia' ? v.categoriaId : null,
        descripcion: v.descripcion || m?.comercio || '', fecha: modo === 'registrar' ? v.fecha : null, montoCentavos: cobrado })), modo === 'registrar' ? 'Registrado en Finanzas.' : 'Marcado como ya registrado.', true,
        data => (data?.confirmados || []).some(x => x.id === id && (modo === 'registrar' ? x.modo === 'registrado' : x.modo === 'ya_registrado' || x.modo === undefined)));
    },
    'guarda-edita': (v, { id }) => {
      const monto = aCentavos(v.monto);
      if (!monto || monto <= 0 || !v.fecha) { estado.error = 'Revise el importe y la fecha.'; return null; }
      return conRecarga(() => usa(cuerpo.edita({ id, tipo: v.tipo, montoCentavos: monto, comercio: v.comercio, fecha: v.fecha, cuentaId: v.cuentaId })), 'Cambios guardados.');
    },
    'guarda-cuenta': (v, { id }) => {
      const apertura = String(v.apertura || '').trim() ? aCentavos(v.apertura) : null;
      if (!/^\d{4}$/.test(v.ultimos4 || '') || !String(v.alias || '').trim()) { estado.error = 'Escriba el nombre y los últimos 4 dígitos.'; return null; }
      if (String(v.apertura || '').trim() && apertura === null) { estado.error = 'El saldo inicial no es un importe válido.'; return null; }
      if (apertura !== null && !v.aperturaFecha) { estado.error = 'Indique la fecha del saldo inicial.'; return null; }
      const otros = lis(v.otros);
      if (otros.length > 5 || otros.some(x => !/^\d{4}$/.test(x))) { estado.error = 'Los otros últimos 4 deben ser grupos de 4 dígitos.'; return null; }
      // Solo va si hay algo que decir: el servidor nuevo conserva lo guardado si falta y lo borra con [].
      const actual = (estado.data?.cuentas || []).find(c => c.id === id);
      const mandaOtros = servidorNuevo(estado.data) && (otros.length > 0 || actual?.otros_ultimos4?.length > 0);
      return conRecarga(() => usa(cuerpo.cuentaGuarda({ otrosUltimos4: mandaOtros ? otros : undefined, id: id || null, banco: v.banco, alias: v.alias.trim(), tipo: v.tipo, ultimos4: v.ultimos4, moneda: v.moneda,
        correos: lis(v.correos), remitentes: lis(v.remitentes), cuentaFinanzasId: v.cuentaFinanzasId, aperturaCentavos: apertura, aperturaFecha: apertura === null ? null : v.aperturaFecha })), 'Cuenta guardada.');
    },
    'baja-cuenta': (v, { id }) => conRecarga(() => usa(cuerpo.cuentaBaja(id)), 'Cuenta desactivada. Sus movimientos se conservan.'),
    'guarda-saldo': (v, { id }) => {
      const saldo = aCentavos(v.saldo);
      if (saldo === null || !v.fecha) { estado.error = 'Revise el saldo y la fecha.'; return null; }
      return conRecarga(() => usa(cuerpo.saldo(id, saldo, v.fecha)), 'Saldo declarado guardado.');
    },
    'prueba-ensena': async v => {
      estado.error = null;
      const plantillas = String(v.plantillas || '').split('\n').map(x => x.trim()).filter(Boolean);
      if (!plantillas.length || !String(v.muestra || '').trim()) { estado.error = 'Escriba al menos una plantilla y pegue el texto del correo.'; return; }
      try { estado.prueba = await usa(cuerpo.ensenaPrueba({ tipo: v.tipo, plantillas, muestra: v.muestra, mesPrimero: v.mesPrimero === true })); } catch (e) { falla(e); }
    },
    'guarda-ensena': (v, { mov }) => {
      const plantillas = String(v.plantillas || '').split('\n').map(x => x.trim()).filter(Boolean), asunto = lis(v.asunto);
      if (!plantillas.length || !asunto.length || !String(v.remitente || '').trim() || !String(v.nombre || '').trim()) { estado.error = 'Falta el nombre, el remitente, las palabras del asunto o la plantilla.'; return null; }
      return conRecarga(() => usa(cuerpo.ensenaGuarda({ nombre: v.nombre.trim(), banco: v.banco, remitente: v.remitente.trim(), asuntoContiene: asunto, tipo: v.tipo, plantillas,
        mesPrimero: v.mesPrimero === true, movimientoId: mov || null, muestra: mov ? v.muestra : null })), 'Patrón guardado. Vale para los avisos nuevos.');
    },
    'baja-regla': (v, { id }) => conRecarga(() => usa(cuerpo.reglaBaja(id)), 'Patrón quitado.'),
    'lee-archivo': async (v, datos) => {
      estado.error = null; estado.mensaje = null;
      const texto = datos.texto, cuenta = (estado.data?.cuentas || []).find(c => c.id === v.cuentaId);
      if (typeof texto !== 'string' || !cuenta) { estado.importa = { cuentaId: v.cuentaId, error: 'Elija la cuenta y el archivo.' }; return; }
      const r = leeEstadoDeCuenta(texto, { mesPrimero: v.mesPrimero === true });
      if (r.error) { estado.importa = { cuentaId: v.cuentaId, mesPrimero: v.mesPrimero === true, error: r.error }; return; }
      const vistas = [];
      try { for (const lote of lotes(r.filas)) vistas.push(...(await usa(cuerpo.importaVista(cuenta.id, lote))).filas); } catch (e) { estado.importa = { cuentaId: cuenta.id, error: mensajeDe(e) }; return; }
      estado.importa = { cuentaId: cuenta.id, mesPrimero: v.mesPrimero === true, moneda: cuenta.moneda, filas: vistas, omitidas: r.omitidas, crudas: r.filas };
    },
    importa: async () => {
      const imp = estado.importa;
      if (!imp?.crudas?.length) return;
      estado.error = null; estado.mensaje = null;
      let nuevas = 0, recibidas = 0;
      try {
        for (const lote of lotes(imp.crudas)) { const r = await usa(cuerpo.importaConfirma(imp.cuentaId, lote)); nuevas += r.nuevas || 0; recibidas += r.ya_recibidas || 0; }
      } catch (e) { falla(e); return; }
      estado.importa = null; estado.pestana = 'pendientes';
      estado.mensaje = `Importado: ${nuevas} ${nuevas===1?'nuevo como pendiente':'nuevos como pendientes'} y ${recibidas} que ya habían llegado por aviso.`;
      await cargar();
    },
  };
  async function accion(nombre, valores = {}, datos = {}) {
    const fn = acciones[nombre];
    if (!fn) return false;
    await fn(valores, datos);
    return true;
  }
  return { estado, cargar, accion, html: () => htmlPrincipal(estado, contexto()) };
}

// ---- Montaje en la pantalla: toda la interacción cuelga del contenedor y usa data-bn (no choca con data-do de la app).

export function monta(host, deps) {
  if (!host || host.dataset.bancosMontado === '1') return null;
  host.dataset.bancosMontado = '1';
  const ctrl = crea(deps);
  let pintado = null; // pestaña y formulario que están en pantalla
  // Al repintar el mismo formulario (Probar, un error, «Actualizar») se conserva lo escrito; si cambió, se pinta limpio.
  const pinta = () => {
    const pantalla = ctrl.estado.pestana + '|' + ctrl.estado.abierto;
    const escritos = pantalla === pintado ? [...host.querySelectorAll('[data-f]')] : [];
    host.innerHTML = ctrl.html();
    pintado = pantalla;
    for (const viejo of escritos) {
      const nuevo = host.querySelector(`[data-f="${viejo.dataset.f}"]`);
      if (!nuevo) continue;
      if (viejo.type === 'file') nuevo.replaceWith(viejo); // el archivo elegido solo vive en el nodo original
      else if (viejo.type === 'checkbox') nuevo.checked = viejo.checked;
      else nuevo.value = viejo.value;
    }
  };
  // Los campos del formulario abierto (o, en «Importar», los de toda la pantalla).
  const valores = desde => {
    const caja = desde?.closest('[data-form]') || host;
    const v = {};
    for (const el of caja.querySelectorAll('[data-f]')) v[el.dataset.f] = el.type === 'checkbox' ? el.checked : el.value;
    return v;
  };
  host.addEventListener('click', async ev => {
    const b = ev.target.closest('[data-bn]');
    if (!b || !host.contains(b)) return;
    b.disabled = true;
    try {
      let texto;
      if (b.dataset.bn === 'lee-archivo') {
        const f = host.querySelector('[data-f="archivo"]')?.files?.[0];
        if (f && f.size <= 1_600_000) texto = await f.text();
      }
      await ctrl.accion(b.dataset.bn, valores(b), { id: b.dataset.id, p: b.dataset.p, mov: b.dataset.mov ?? b.closest('[data-form]')?.dataset.mov, texto });
    } finally { pinta(); }
  });
  // «Actualizar» de la cabecera: vuelve a consultar sin borrar lo escrito en el formulario abierto.
  ctrl.actualiza = async () => {
    if (ctrl.estado.cargando || host.querySelector('button[disabled]')) return; // hay un toque en curso: él mismo recarga
    const antes = ctrl.estado.data;
    await ctrl.cargar();
    if (!ctrl.estado.data && !ctrl.estado.apagado) ctrl.estado.data = antes; // fallo de red: se avisa sin vaciar la pantalla
    if (host.querySelector('button[disabled]')) return; // se tocó un botón mientras tanto: su repintado muestra lo nuevo
    pinta();
  };
  ctrl.cargar().finally(pinta);
  pinta();
  return ctrl;
}
