// «Quitar aviso» de un pago. Puro: la próxima fecha, lo ocultado en este teléfono y la hoja. No envía nada por sí mismo.
const DIA = /^\d{4}-\d{2}-\d{2}$/;
const PREFIJO = 'dcarela-aviso-oculto:v1';
const MAX_OCULTOS = 300;

// La primera fecha del plan posterior a hoy. `siguiente` es `siguienteFecha` de ya-pague.js. El día original del mes se conserva:
// sin fijarlo, pasar por febrero dejaría el 31 en 28.
const conDiaFijo = (plan, vence) => {
  const [y, m, d] = vence.split('-').map(Number), guardado = Number(plan.definicion?.diaEsperado ?? plan.diaMes1 ?? plan.dia_mes_1);
  const dia = guardado && Math.min(guardado, new Date(Date.UTC(y, m, 0)).getUTCDate()) === d ? guardado : d;
  return ['semanal', 'quincenal'].includes(plan.frecuencia) ? plan : { ...plan, definicion: { ...plan.definicion, diaEsperado: dia } };
};
export function proximaDespues(plan, vence, hoy, siguiente) {
  if (!DIA.test(vence)) return '';
  const fijo = conDiaFijo(plan, vence);
  let fecha = siguiente(fijo, vence);
  for (let i = 0; fecha && fecha <= hoy && i < 2000; i++) fecha = siguiente(fijo, fecha);
  return fecha > hoy ? fecha : '';
}

// Cuántos períodos vencidos quedan saltados al pasar el plan: el de hoy también, igual que el avance.
export function vencidosSaltados(plan, vence, hoy, siguiente) {
  if (!DIA.test(vence)) return 0;
  const fijo = conDiaFijo(plan, vence);
  let n = 0;
  for (let fecha = vence; fecha && fecha <= hoy && n < 2000; fecha = siguiente(fijo, fecha)) n++;
  return n;
}

// Si cambia la fecha o el monto, es otro aviso y vuelve a salir.
export const huella = (id, vence, monto) => `${id}|${vence || ''}|${monto ?? ''}`;

// `almacen` es una función: con el almacenamiento bloqueado, hasta pedirlo lanza. Lo dañado se lee como vacío.
export function ocultos(almacen, modo, sucursal, uid = '') {
  const clave = `${PREFIJO}:${modo}:${sucursal}:${uid}`;
  const lee = () => { try { const v = JSON.parse(almacen().getItem(clave)); return Array.isArray(v) ? v.filter(x => typeof x === 'string') : []; } catch { return []; } };
  const escribe = l => { try { almacen().setItem(clave, JSON.stringify(l.slice(-MAX_OCULTOS))); return true; } catch { return false; } };
  return {
    tiene: h => lee().includes(h),
    oculta: h => escribe([...lee().filter(x => x !== h), h]),
    muestra: h => escribe(lee().filter(x => x !== h)),
  };
}

// Un cambio de ese plan que todavía no llegó al servidor y ya lo pasa de esa fecha.
export const yaEnCamino = (cola, planId, vence) => cola.some(e => e.estado !== 'rechazada' && e.cuerpo?.recurrenteId === planId && String(e.cuerpo.datos?.proximaFecha) > vence);

export function boton(id, nombre, oculto, esc) {
  const texto = oculto ? 'Volver a mostrar' : 'Quitar aviso';
  return `<button class="quitar-aviso" type="button" data-do="${oculto ? 'qa-show' : 'qa-open'}" data-id="${esc(id)}" aria-label="${texto}${oculto ? ' el aviso' : ''} de ${esc(nombre)}">${texto}</button>`;
}

// q = {modo: 'plan' | 'local', esPlan, nombre, vence, fecha, minima, error}
export function hoja(q, { esc, dia }) {
  const cabeza = `<p class="soft-note">${esc(q.nombre)}${q.vence ? ` · vence el ${esc(dia(q.vence))}` : ''}.</p>`;
  const cuerpo = q.modo === 'plan'
    ? `<div class="notice">No toca dinero ni anota un gasto. El próximo aviso queda para el <b id="qa-dia">${esc(q.fecha ? dia(q.fecha) : '…')}</b>. No anota que se pagó. Deja de contar como vencido y en los totales en todos los teléfonos.${q.saltados > 1 ? ` <b>Salta ${q.saltados} períodos vencidos.</b>` : ''}</div>
<label class="field-label" for="qa-fecha">Próximo aviso</label><input class="field-control" type="date" id="qa-fecha" name="qa-fecha" min="${esc(q.minima)}" value="${esc(q.fecha)}">`
    : `<div class="notice">${q.esPlan ? 'Se oculta en este teléfono. El aviso diario de WhatsApp seguirá saliendo.' : 'Solo se oculta de «Por pagar» del Resumen en este teléfono; sigue en Pagos y en los totales.'}</div>`;
  return `${cabeza}${cuerpo}${q.error ? `<div class="notice warning" role="alert">${esc(q.error)}</div>` : ''}<button class="primary-btn full" type="button" data-do="qa-save" style="margin-top:14px">Quitar aviso</button>`;
}
