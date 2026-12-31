// Lo registrado sin conexión completa: qué está pendiente de confirmar, cuánto suma aparte y qué se rechazó.
// Solo presenta. El saldo de las cuentas no cambia hasta que el registro se confirma.
const REGISTRO = 'pwaFinanceRegister';
const BANCO = {confirma: 'Movimiento del banco confirmado', ignora: 'Aviso del banco ignorado', reabre: 'Aviso del banco reabierto', enlaza_venta: 'Transferencia de una venta confirmada'};
export const enEspera = x => x.estado === 'pendiente';

export function tituloDe({cuerpo}) {
  if (cuerpo.action === 'pwaReviewPosCut') return 'Revisión de un corte';
  if (cuerpo.action === 'pwaBanco') return BANCO[cuerpo.operacion] || 'Movimiento del banco';
  return cuerpo.descripcion || {gasto: 'Gasto', ingreso: 'Ingreso', transferencia: 'Transferencia entre cuentas'}[cuerpo.tipo];
}

// `enLibro(id)`: el movimiento ya se ve en el libro; mostrarlo aparte lo contaría dos veces.
export function resumenCola(elementos, sucursal, enLibro = () => false) {
  const suyos = (elementos || []).filter(x => x.cuerpo?.sucursal_de_trabajo === sucursal);
  const vivos = suyos.filter(x => x.estado !== 'rechazado' && !(x.cuerpo.action === REGISTRO && enLibro(x.id)));
  const suma = tipo => vivos.reduce((n, x) => x.cuerpo.action === REGISTRO && x.cuerpo.tipo === tipo ? n + x.cuerpo.montoCentavos : n, 0);
  return {vivos, pendientes: vivos.filter(enEspera).length, rechazados: suyos.filter(x => x.estado === 'rechazado'), gastos: suma('gasto'), ingresos: suma('ingreso'), traspasos: suma('transferencia')};
}

const mismoDia = (a, b, dia) => dia.format(a) === dia.format(b);
export function horaCorta(value, ahora = new Date()) {
  const zona = {timeZone: 'America/Santo_Domingo'}, fecha = new Date(value);
  const hora = new Intl.DateTimeFormat('es-DO', {...zona, hour: 'numeric', minute: '2-digit'}).format(fecha);
  return mismoDia(fecha, ahora, new Intl.DateTimeFormat('en-CA', zona)) ? `a las ${hora}` : `el ${new Intl.DateTimeFormat('es-DO', {...zona, day: 'numeric', month: 'short'}).format(fecha)}, ${hora}`;
}

export function textoCinta({copyAt, pendientes, error, rechazados, ahora}) {
  const base = copyAt ? `Actualizado ${horaCorta(copyAt, ahora)}` : 'Al día';
  if (error) return `${base} · sin comprobar pendientes`;
  const texto = pendientes ? `${base} · ${pendientes} ${pendientes === 1 ? 'pendiente' : 'pendientes'}` : base;
  // Con algo rechazado no está «al día».
  return rechazados ? `${texto === 'Al día' ? '' : `${texto} · `}${rechazados} sin registrar` : texto;
}

export function tarjetaCola(resumen, {esc, dinero, cuenta}) {
  const {vivos, rechazados, gastos, ingresos, traspasos} = resumen;
  if (!vivos.length && !rechazados.length) return '';
  const monto = ({cuerpo: c}) => c.action !== REGISTRO ? '' : `${c.tipo === 'gasto' ? '−' : c.tipo === 'ingreso' ? '+' : ''}${dinero(c.montoCentavos)}`;
  const detalle = ({cuerpo: c}) => c.action !== REGISTRO ? '' : c.tipo === 'transferencia' ? `${cuenta(c.cuentaId)} → ${cuenta(c.cuentaDestinoId)}` : cuenta(c.cuentaId);
  const fila = (x, nota, extra = '') => `<div class="info-line"><span>${esc(tituloDe(x))}<small> · ${[detalle(x), nota].filter(Boolean).map(esc).join(' · ')}</small>${extra}</span><strong>${esc(monto(x))}</strong></div>`;
  const totales = [gastos && `Gastos −${dinero(gastos)}`, ingresos && `Ingresos +${dinero(ingresos)}`, traspasos && `Transferencias ${dinero(traspasos)}`].filter(Boolean);
  return `<section data-cola-nube aria-label="Pendientes de confirmar">${rechazados.length ? `<div class="section-head"><h2>No se pudo registrar</h2><small>${rechazados.length}</small></div><div class="card">${rechazados.map(x =>
    fila(x, '', `<div class="notice warning">${esc(x.motivo || 'No se aceptó.')}</div><button class="text-link" type="button" data-do="cola-leido" data-id="${esc(x.id)}">Entendido</button>`)).join('')}</div>` : ''}${
    vivos.length ? `<div class="section-head"><h2>Pendientes de confirmar</h2><small>${vivos.length}</small></div><div class="card">${vivos.map(x => fila(x, enEspera(x) ? 'pendiente' : 'confirmado')).join('')}${
    totales.length ? `<div class="info-line"><span>Suma aparte</span><strong>${esc(totales.join(' · '))}</strong></div>` : ''}</div><p class="soft-note">Ya quedaron anotados: no los registre otra vez. Los saldos cambian cuando se confirman.</p>` : ''}</section>`;
}

// Un aviso del banco que ya tiene una acción en espera no se ofrece otra vez.
export function sinRepetirBanco(lista, elementos) {
  const espera = new Set((elementos || []).filter(x => enEspera(x) && x.cuerpo.action === 'pwaBanco').flatMap(x => [x.cuerpo.id, x.cuerpo.venta]).filter(Boolean));
  if (!espera.size || lista?.ok !== true) return lista;
  const fuera = rows => Array.isArray(rows) ? rows.filter(x => !espera.has(x.id)) : rows;
  const nueva = {...lista};
  for (const k of ['pendientes', 'sin_reconocer', 'ignorados', 'por_confirmar']) nueva[k] = fuera(lista[k]);
  if (lista.totales) nueva.totales = {...lista.totales, ...Object.fromEntries(['pendientes', 'sin_reconocer'].map(k => [k, lista.totales[k] - (lista[k]?.length || 0) + (nueva[k]?.length || 0)]))};
  return nueva;
}
