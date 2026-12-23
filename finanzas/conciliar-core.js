// «Conciliar con una lista» · reglas: empareja cada frase con lo que YA está registrado, dice qué haría y arma el envío exacto.
// Todo puro (sin DOM, sin red, sin guardar): `renglones()` → `evalua()` → `pasosDe()`. Se recalcula completo con cada cambio.
// Regla del dueño: nada se duplica (mismo monto y fecha cercana = «ya está») y lo ambiguo queda «necesita que elija»: no se puede aplicar.
import { analiza, plano, esFecha, sumaDias, diasEntre, leeNumero } from './conciliar-texto.js?v=36.06';

export const ESTADOS = { listo: 'Listo', elegir: 'Necesita que elija', ya_esta: 'Ya está', no_disponible: 'No se puede desde aquí', no_entendi: 'No se entendió', omitido: 'Quitado' };
export const ACCIONES = [['pagar', 'Ya se pagó'], ['pendiente', 'Queda pendiente'], ['crear', 'Agregar pago recurrente'], ['pausar', 'Pausar recurrente'], ['reanudar', 'Reanudar recurrente'], ['quitar', 'Quitar recurrente'], ['cuadrar', 'Cuadrar una cuenta'], ['nada', 'No hacer nada']];
const DE_VERBO = { pagado: 'pagar', falta: 'pendiente', agregar: 'crear', quitar: 'quitar', pausar: 'pausar', reanudar: 'reanudar', saldo: 'cuadrar' };
export const DIAS_IGUAL = 3;          // «fecha cercana»: tres días antes o después
const DIAS_PARECIDO = 15;             // si no se dijo la fecha, un pago igual de hace poco se pregunta
const DIAS_BANCO = 4;
export const ROTULO_CAMBIO = 'gastos sin registrar del cambio de sistema';   // el único ajuste de efectivo, decidido por el dueño
export const esAjusteDelCambio = t => plano(t).includes(ROTULO_CAMBIO);
const MONTO_GRANDE = 100_000_000;     // RD$1,000,000.00: se pide confirmar, por si sobró un cero

export function dinero(cent, moneda = 'DOP') {
  if (!Number.isSafeInteger(cent)) return 'sin monto';
  const n = Math.abs(cent), ent = String(Math.floor(n / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${cent < 0 ? '−' : ''}${moneda === 'USD' ? 'US$' : moneda === 'DOP' ? 'RD$' : moneda + ' '}${ent}.${String(n % 100).padStart(2, '0')}`;
}
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const fechaCorta = f => (esFecha(f) ? `${Number(f.slice(8))} ${MES[Number(f.slice(5, 7)) - 1]}` : 'sin fecha');

// ============================================================ parecido de nombres
const SIN_PESO = new Set('demo pago pagos gasto gastos cargo compra compras servicio servicios mensual cuota factura recibo transferencia movimiento registrado para por con del las los una uno que desde hasta mes meses dia srl eirl dominicana dominicano republica com www tarjeta debito credito consumo aprobado aprobada cuenta banco local negocio estudio senora senor don dona recurrente suscripcion otros plus pro'.split(' '));
const GRUPOS = [
  ['luz', 'electricidad', 'energia', 'electrica', 'edeeste', 'edeste', 'edesur', 'edenorte', 'cepm'], ['internet', 'wifi', 'fibra', 'claro', 'codetel', 'altice', 'tricom', 'wind', 'starlink'],
  ['telefono', 'celular', 'claro', 'altice', 'viva', 'codetel'], ['agua', 'inapa', 'caasd', 'coraasan', 'coraaromana', 'acueducto'], ['alquiler', 'renta', 'arrendamiento'],
  ['nomina', 'salario', 'salarios', 'sueldo', 'sueldos', 'quincena', 'regalia', 'empleada', 'empleado', 'empleados'], ['contable', 'contabilidad', 'contador', 'contadora', 'iguala'], ['chatgpt', 'openai', 'gpt'], ['claude', 'anthropic'],
  ['basura', 'ayuntamiento'], ['gasolina', 'combustible', 'gasoil', 'diesel'], ['prestamo', 'financiamiento'], ['google', 'gemini', 'workspace'], ['meta', 'facebook', 'instagram'], ['microsoft', 'office', 'onedrive'], ['apple', 'icloud', 'itunes'], ['adobe', 'photoshop', 'lightroom', 'acrobat'],
];
const palabras = t => [...new Set(plano(t).split(/[^a-z0-9]+/).filter(w => w.length >= 3 && !SIN_PESO.has(w) && !/^\d+$/.test(w)))];
const gruposDe = ws => GRUPOS.map((g, i) => (ws.some(w => g.includes(w)) ? i : -1)).filter(i => i >= 0);
// 0 = nada en común · 2 = el mismo rubro («luz» y «Edeeste») · 3 o más = palabras iguales.
export function parecido(a, b) {
  const A = palabras(a), B = palabras(b);
  if (!A.length || !B.length) return 0;
  const iguales = A.filter(w => B.some(v => v === w || (w.length >= 5 && v.length >= 5 && (v.startsWith(w) || w.startsWith(v))))).length;
  const gb = gruposDe(B);
  const casi = !iguales && A.some(w => B.some(v => unaLetra(w, v)));
  return iguales * 3 + (casi || gruposDe(A).some(g => gb.includes(g)) ? 2 : 0);
}
// «Ramires» y «Ramírez», «antropic» y «anthropic»: una sola letra de diferencia en palabras de seis o más.
function unaLetra(a, b) {
  if (Math.min(a.length, b.length) < 6 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  return a.length === b.length ? a.slice(i + 1) === b.slice(i + 1) : a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}
const sinNombre = t => !palabras(t).length;
// Un compromiso junta su nombre, a quién se le paga y sus palabras clave; `ctx.coincide` son las reglas que la app ya usa para enlazar pagos.
const nombreDe = c => [c.nombre, c.acreedor, ...(c.palabras || [])].filter(Boolean).join(' ');
function puntos(c, texto, ctx) {
  const propio = parecido(texto, nombreDe(c));
  let app = 0;
  try { const r = ctx.coincide?.(c.item || c, texto); if (r?.matched) app = 2; } catch { /* sin reglas de la app: basta el parecido */ }
  return Math.max(propio, app);
}
const mejores = l => { const max = Math.max(0, ...l.map(x => x.puntos)); return max ? l.filter(x => x.puntos === max) : []; };

// ============================================================ de frases a renglones editables
export function renglones(texto, ctx) {
  const { frases, recortado } = analiza(texto, { hoy: ctx.hoy, cuentas: ctx.cuentas });
  dudas(texto, frases);
  return { recortado, renglones: frases.map(f => ({ id: f.id, frase: f, campos: camposDe(f, ctx) })) };
}
// Lo que el dueño dijo a medias no se da por pagado: «casi pagué», «¿pagué la luz?», «…, no, fueron 9,000» y «3 cuotas de 5,000».
const NUMERO = { dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12 };
function dudas(texto, frases) {
  const n = plano(texto).replace(/\s/g, ' ');
  let desde = 0, previa = null;
  for (const f of frases) {
    const t = plano(f.texto), i = n.indexOf(t, desde), fin = i < 0 ? desde : i + t.length;
    const entre = i < 0 ? '' : n.slice(desde, i);
    if (previa?.accion === 'pagado' && (/\b(?:perdon|digo|mejor dicho|corrijo|me equivoque)\b/.test(entre + ' ' + t) || /(?:^|[ ,.;])no[ ,.;]+(?:son|eran|era|fue|fueron)?\s*$/.test(entre) && /^(?:fueron|eran|son|era|fue)\b/.test(t) || /^(?:no[ ,.;]+)?(?:fueron|eran|era)\b/.test(t))) previa.duda = 'corrige';
    if (f.accion === 'pagado') {
      const signo = /^[ ,.;]*([?¿])/.exec(n.slice(fin));
      if (/^(?:ya )?casi\b|\bcasi (?:pag|sald|abon)/.test(t) || /\bcasi\s*$/.test(entre)) f.duda = 'casi';
      else if (/[?¿]/.test(t) || signo?.[1] === '?') f.duda = 'pregunta';
      const v = /(?:^|\s)(\d{1,2}|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce) (?:cuotas|facturas|recibos|meses|mensualidades|pagos)\b/.exec(t), k = v ? NUMERO[v[1]] || Number(v[1]) : 0;
      if (k > 1 && f.montos.length === 1) f.veces = k;
    }
    desde = fin; previa = f;
  }
}
function camposDe(f, ctx) {
  // «en efectivo, sin contar la Caja» y solo queda una cuenta de efectivo: es esa.
  const sinLaCaja = f.accion === 'saldo' && f.sinCaja ? f.cuentas.filter(id => !ctx.cuentas.find(a => a.id === id)?.esCaja) : [], cuentas = sinLaCaja.length === 1 ? sinLaCaja : f.cuentas;
  const accion = DE_VERBO[f.accion] || null;
  const uno = f.suma !== null ? { centavos: f.suma, moneda: f.montos[0].moneda } : f.montos.length === 1 ? f.montos[0] : null;
  return { accion: f.accion === 'agregar' && !f.recurrente ? null : accion, concepto: f.concepto, montoCentavos: uno?.centavos ?? null, moneda: uno?.moneda || f.montos[0]?.moneda || 'DOP', fecha: f.fecha,
    cuentaId: cuentas.length === 1 ? cuentas[0] : null, objetivo: null, igual: null, banco: null, seguro: null, sobrante: null, reparto: null, rotulo: null, pases: null, categoriaId: null, pesosCentavos: null, dia: f.diaDelMes, frecuencia: f.frecuencia || 'mensual', confirmado: false, omitido: false };
}

// ============================================================ evaluación
/* ctx: { hoy, puede:{ rama, servidor, bancos, recurrentes, anular }, cuentas:[{id,nombre,tipo,moneda,saldo,esCaja,recibeVentas,turno}], compromisos:[{id,nombre,acreedor,palabras,origen,vence,monto,saldo,enlace,tarjetaCuentaId,item}],
         movimientos:[{id,fecha,tipo,monto,moneda,descripcion,cuentaId,destinoId}], recurrentes:[{id,nombre,palabras,monto,moneda,pausado,dia,frecuencia}], banco:{ estado:'ok'|'no'|'error', pendientes:[…] },
         aplicados:[{fecha,monto,moneda,concepto}], categorias:[{id,nombre}], coincide }
   devuelve [{ id, estado, titulo, detalle, preguntas:[{campo,texto,opciones:[{v,texto,detalle}]}], avisos:[], efectos:[{cuentaId,centavos}|{cuentaId,objetivo}], plan }] en el mismo orden. */
export function evalua(rs, ctx) {
  const usados = { mov: new Set(), banco: new Set(ctx.cargosEnCurso || []), textos: [], abonos: new Map(), cuadres: new Map(), salidas: new Map(), cambio: false, pases: rs.filter(r => r.frase.accion === 'traspaso' && !r.campos.accion && !r.campos.omitido) }, out = new Map();
  const saldos = new Map(ctx.cuentas.map(c => [c.id, c.saldo ?? null]));
  const corre = r => { const e = { id: r.id, estado: 'listo', titulo: '', monto: Number.isSafeInteger(r.campos.montoCentavos) ? { centavos: r.campos.montoCentavos, moneda: r.campos.moneda } : null, detalle: '', preguntas: [], avisos: [...r.frase.avisos], efectos: [], plan: null, ...evaluaUno(r, ctx, usados, saldos) }; out.set(r.id, e); if (e.estado === 'listo') for (const x of e.efectos) if ('centavos' in x) { saldos.set(x.cuentaId, mas(saldos.get(x.cuentaId), x.centavos)); if (x.centavos < 0) { const s = usados.salidas.get(x.cuentaId) || { n: 0, centavos: 0 }; usados.salidas.set(x.cuentaId, { n: s.n + 1, centavos: s.centavos - x.centavos }); } } else saldos.set(x.cuentaId, x.objetivo); };
  for (const r of rs) if (accionDe(r) !== 'cuadrar') corre(r);
  for (const r of rs) if (accionDe(r) === 'cuadrar') corre(r); // el cuadre va después de los pagos: compara con el saldo que quedaría
  const falta = [...out.values()].some(e => ['elegir', 'no_entendi'].includes(e.estado) && [null, 'pagar'].includes(rs.find(r => r.id === e.id).campos.accion ?? null));
  if (falta) for (const e of out.values()) if (e.estado === 'listo' && e.plan?.tipo === 'cuadre') e.avisos.unshift('Espera a que elija qué hacer con los pagos que faltan: esta cuenta puede cambiar.');
  return rs.map(r => out.get(r.id));
}
const accionDe = r => (r.campos.omitido ? 'nada' : r.campos.accion);
// Una pregunta con sus respuestas de un toque. `pone` = lo que cada respuesta cambia en los campos del renglón.
const elige = (campo, texto, opciones, extra = {}) => ({ campo, texto, opciones: opciones.map(o => ({ texto: o.texto, detalle: o.detalle || '', pone: o.pone || { [o.campo || campo]: o.v } })), ...extra });
const mas = (saldo, n) => (Number.isSafeInteger(saldo) ? saldo + n : null);
const ACCION_OPC = lista => lista.map(k => ({ v: k, texto: ACCIONES.find(a => a[0] === k)[1] }));

function evaluaUno(r, ctx, usados, saldos) {
  const { frase: f, campos: c } = r;
  if (c.omitido || c.accion === 'nada') return { estado: 'omitido', titulo: mayus(c.concepto) || f.texto, detalle: 'No se hace nada con este renglón.' };
  if (f.accion === 'cobrado' && !c.accion) return { estado: 'no_disponible', titulo: mayus(c.concepto) || 'Dinero que entró', detalle: 'Aquí no se anotan ingresos. Use «Registrar movimiento» → Ingreso, para que no se cuente dos veces con las ventas de la Caja.' };
  if (f.accion === 'traspaso' && !c.accion) return { estado: 'no_disponible', titulo: mayus(c.concepto) || 'Pase entre cuentas', detalle: 'Aquí no se pasan fondos entre cuentas. Use «Registrar movimiento» → Transferencia.' };
  if (!c.accion && f.accion === 'nada') return { estado: 'no_entendi', titulo: f.texto || 'Renglón sin acción', detalle: /^no /i.test(f.texto) ? 'Usted dijo que no: no se hace nada, salvo que elija otra cosa.' : 'No se reconoce qué hacer. Elija una acción o quítelo.', preguntas: [elige('accion', '¿Qué hago con esto?', ACCION_OPC(['pagar', 'pendiente', 'crear', 'nada']))] };
  if (!c.accion && f.accion === 'cancelado') return { estado: 'elegir', titulo: tituloDe(c), detalle: `«${f.texto}»`, preguntas: [elige('accion', '¿Lo pagó o lo dio de baja?', ACCION_OPC(['pagar', 'quitar', 'nada']))] };
  if (!c.accion) return { estado: 'elegir', titulo: tituloDe(c), detalle: `«${f.texto}»`, preguntas: [elige('accion', f.accion === 'agregar' ? '¿Cómo lo agrego?' : '¿Ya se pagó o falta?', ACCION_OPC(f.accion === 'agregar' ? ['crear', 'pendiente', 'pagar', 'nada'] : ['pagar', 'pendiente', 'nada']))] };
  const e = ({ pagar: evaluaPago, pendiente: evaluaPendiente, crear: evaluaCrear, pausar: evaluaCambio, reanudar: evaluaCambio, quitar: evaluaCambio, cuadrar: evaluaCuadre }[c.accion])(r, ctx, usados, saldos);
  if (e.estado === undefined || e.estado === 'listo') e.estado = e.preguntas?.length ? 'elegir' : 'listo';
  return e;
}
const mayus = t => String(t || '').replace(/^./, x => x.toUpperCase());
const tituloDe = c => mayus(c.concepto) || 'Sin nombre';

function preguntaMonto(r, sugeridos = []) {
  const { frase: f, campos: c } = r;
  if (Number.isSafeInteger(c.montoCentavos) && c.montoCentavos > 0) {
    return c.montoCentavos >= MONTO_GRANDE && !c.confirmado ? elige('confirmado', `Es un monto muy grande: ${dinero(c.montoCentavos, c.moneda)}. ¿Está bien?`, [{ v: true, texto: 'Sí, está bien' }], { escribe: 'monto' }) : null;
  }
  const dichos = f.montos.length > 1 ? [...f.montos.map(m => ({ pone: { montoCentavos: m.centavos, moneda: m.moneda }, texto: dinero(m.centavos, m.moneda) })), ...(new Set(f.montos.map(m => m.moneda)).size === 1 ? [{ v: f.montos.reduce((s, m) => s + m.centavos, 0), texto: `La suma: ${dinero(f.montos.reduce((s, m) => s + m.centavos, 0), f.montos[0].moneda)}` }] : [])] : [];
  return elige('montoCentavos', dichos.length ? 'Dijo más de un monto. ¿Cuál es?' : '¿De cuánto es?', [...dichos, ...sugeridos], { escribe: 'monto' });
}
// Una cuenta cuadrada DESPUÉS de ese día ya incluye el pago: se anota, pero el saldo no baja otra vez (misma regla del libro).
const yaCuadrada = (cta, fecha, ctx) => !!cta && Number.isFinite(cta.corteMs) && fecha < ctx.hoy && Date.parse(fecha + 'T23:59:59-04:00') <= cta.corteMs;
const efectosPago = (cta, tarjeta, pesos, fecha, ctx, avisos) => {
  if (!cta || !pesos) return [];
  const tar = ctx.cuentas.find(a => a.id === tarjeta), out = [];
  if (yaCuadrada(cta, fecha, ctx)) avisos.push(`${cta.nombre} se cuadró después del ${fechaCorta(fecha)}: el pago se anota, pero su saldo no cambia.`);
  else {
    out.push({ cuentaId: cta.id, centavos: -pesos });
    if (fecha === ctx.hoy && Number.isFinite(cta.corteMs) && new Date(cta.corteMs - 4 * 3600e3).toISOString().slice(0, 10) === ctx.hoy) avisos.push(`${cta.nombre} ya se cuadró hoy. Si pagó esto antes de contar, vuelva a cuadrarla al final: si no, se resta dos veces.`);
  }
  if (tar && !yaCuadrada(tar, fecha, ctx)) out.push({ cuentaId: tar.id, centavos: pesos });
  return out;
};
const cuentasDePago = ctx => ctx.cuentas.filter(a => a.moneda === 'DOP');
function preguntaCuenta(r, ctx, usadas) {
  if (r.campos.cuentaId && cuentasDePago(ctx).some(a => a.id === r.campos.cuentaId)) return null;
  const dudosas = r.frase.cuentas.length > 1 ? cuentasDePago(ctx).filter(a => r.frase.cuentas.includes(a.id)) : cuentasDePago(ctx);
  return elige('cuentaId', '¿De qué cuenta salió?', dudosas.filter(a => a.id !== usadas).map(a => ({ v: a.id, texto: a.nombre, detalle: verSaldo(a) })));
}
const verSaldo = a => (!Number.isSafeInteger(a.saldo) ? 'saldo por verificar' : a.tipo === 'tarjeta_credito' && a.saldo < 0 ? `debe ${dinero(-a.saldo)}` : dinero(a.saldo));

// ---------------- «ya está»: movimientos del libro y lo aplicado desde esta pantalla
function yaEnLibro(r, ctx, usados) {
  const { frase: f, campos: c } = r, fecha = c.fecha || ctx.diaLista || ctx.hoy, tol = f.fechaDicha || c.fecha ? DIAS_IGUAL : DIAS_PARECIDO;
  const salidas = ctx.movimientos.filter(m => !usados.mov.has(m.id) && ['gasto', 'compra', 'comision', 'retiro', 'salida'].includes(m.tipo) || (m.tipo === 'transferencia' && !usados.mov.has(m.id) && ctx.cuentas.some(a => a.id === m.destinoId && a.tipo === 'tarjeta_credito')));
  const lista = [...salidas, ...(ctx.aplicados || []).filter(a => !ctx.movimientos.some(m => m.id === a.id)).map(a => ({ ...a, tipo: 'gasto', descripcion: a.concepto, local: true }))];
  // Un pago en dólares se guarda en pesos: se reconoce por su importe original, por el «(US$20.00)» de su descripción o por los pesos que salieron.
  // Uno repartido entre varias facturas queda en partes: cada una dice de qué pago salió.
  const igualMonto = m => (m.moneda || 'DOP') === c.moneda ? m.monto === c.montoCentavos || (Number.isSafeInteger(c.montoCentavos) && String(m.descripcion || '').includes(parteDe(c.montoCentavos)))
    : c.moneda !== 'DOP' && Number.isSafeInteger(c.montoCentavos) && (m.original === c.montoCentavos || String(m.descripcion || '').includes(`(${dinero(c.montoCentavos, c.moneda)})`) || (Number.isSafeInteger(c.pesosCentavos) && m.monto === c.pesosCentavos));
  // La parte de OTRO pago repartido puede tener el mismo monto: se pregunta, no se da por anotado.
  const deOtroPago = m => /\(parte de RD\$/.test(String(m.descripcion || '')) && !(Number.isSafeInteger(c.montoCentavos) && m.descripcion.includes(parteDe(c.montoCentavos)));
  const cerca = lista.map(m => ({ m, dias: Math.abs(diasEntre(m.fecha, fecha)), nombre: parecido(c.concepto, m.descripcion), comp: 0 })).filter(x => x.dias <= tol);
  if (!c.montoCentavos) return cerca.filter(x => x.nombre >= 2 && x.dias <= DIAS_IGUAL).sort((a, b) => a.dias - b.dias).map(x => ({ ...x, clase: 'dudoso' }));
  return cerca.filter(x => igualMonto(x.m)).map(x => ({ ...x, clase: x.dias <= DIAS_IGUAL && !deOtroPago(x.m) && (x.nombre >= 2 || sinNombre(x.m.descripcion) || sinNombre(c.concepto)) ? 'igual' : x.dias <= DIAS_IGUAL || x.nombre >= 2 ? 'dudoso' : null })).filter(x => x.clase)
    .sort((a, b) => (a.clase === 'igual' ? 0 : 1) - (b.clase === 'igual' ? 0 : 1) || b.nombre - a.nombre || a.dias - b.dias);
}
const parteDe = cent => `(parte de ${dinero(cent)})`;
const textoMov = m => `${m.descripcion || 'Movimiento sin descripción'} · ${dinero(m.monto, m.moneda)} · ${fechaCorta(m.fecha)}`;

// ---------------- pagar
function evaluaPago(r, ctx, usados) {
  const { frase: f, campos: c } = r, avisos = [...f.avisos], preguntas = [];
  const fecha = c.fecha || ctx.diaLista || ctx.hoy, concepto = c.concepto || '';
  const base = { titulo: tituloDe(c), avisos, preguntas };
  if (!ctx.puede.rama && !ctx.puede.servidor) return { ...base, estado: 'no_disponible', detalle: 'Desde este teléfono no se pueden registrar pagos ahora mismo.' };
  if (!f.fechaDicha && !c.fecha) avisos.push(fecha === ctx.hoy ? `No dijo la fecha: se usa hoy, ${fechaCorta(fecha)}.` : `No dijo la fecha: se usa el día de la lista, ${fechaCorta(fecha)}.`);
  // Dijo una fecha que no existe («el día 35»): no se cambia por hoy sin preguntar.
  if (f.fechaDicha && !f.fecha && !c.fecha) preguntas.push(elige('fecha', '¿Qué día se pagó?', [{ v: ctx.hoy, texto: 'Hoy' }, { v: sumaDias(ctx.hoy, -1), texto: 'Ayer' }], { escribe: 'fecha' }));
  if (fecha > ctx.hoy) { preguntas.push(elige('fecha', `Un pago no puede tener fecha futura (${fechaCorta(fecha)}).`, [{ v: ctx.hoy, texto: 'Fue hoy' }, { v: sumaDias(ctx.hoy, -1), texto: 'Fue ayer' }], { escribe: 'fecha' })); return { ...base, detalle: 'Corrija la fecha para seguir.' }; }

  // El teléfono carga primero lo reciente: de una fecha anterior no puede saber si el pago ya está.
  if (ctx.desde && fecha < ctx.desde && c.igual !== 'otro') preguntas.push(elige('igual', `El libro del ${fechaCorta(fecha)} no está cargado en el teléfono. ¿Seguro que ese pago no está anotado?`, [{ v: 'otro', texto: 'No está: anotarlo' }, { campo: 'accion', v: 'nada', texto: 'Ya estaba: no hacer nada' }]));

  // 1) ¿Ya está en el libro?
  const iguales = c.igual === 'otro' ? [] : yaEnLibro(r, ctx, usados);
  const elegido = c.igual && c.igual !== 'otro' ? iguales.find(x => x.m.id === c.igual) || { m: ctx.movimientos.find(m => m.id === c.igual) } : null;
  const seguro = elegido?.m ? elegido : iguales.find(x => x.clase === 'igual');
  if (seguro?.m) {
    usados.mov.add(seguro.m.id);
    // Repartido: todas sus partes son este mismo pago. Si no suman lo que se pagó, quedó a medias y se dice.
    const partes = c.montoCentavos && String(seguro.m.descripcion || '').includes(parteDe(c.montoCentavos)) ? ctx.movimientos.filter(m => m.fecha === seguro.m.fecha && String(m.descripcion || '').includes(parteDe(c.montoCentavos))) : [];
    for (const m of partes) usados.mov.add(m.id);
    const anotado = partes.reduce((s, m) => s + m.monto, 0);
    if (partes.length && anotado < c.montoCentavos) return { ...base, preguntas: [], estado: 'ya_esta', detalle: `Quedó a medias en el libro: ${dinero(anotado)} de ${dinero(c.montoCentavos)}. Falta anotar ${dinero(c.montoCentavos - anotado)}.`, avisos: [...f.avisos, 'Termínelo con «Reintentar» en el teléfono donde lo empezó. Si ya no está ahí, anote solo lo que falta.'] };
    const suelto = (ctx.banco?.pendientes || []).find(b => b.signo < 0 && b.monto === seguro.m.monto && b.moneda === (seguro.m.moneda || 'DOP') && Math.abs(diasEntre(b.fecha, seguro.m.fecha)) <= DIAS_BANCO);
    return { ...base, preguntas: [], avisos: [...f.avisos, ...(suelto ? [`En Bancos hay un cargo igual sin confirmar (${fechaCorta(suelto.fecha)}): confírmelo allí como «Ya está registrado».`] : [])], estado: 'ya_esta', detalle: `${seguro.m.enDuda ? 'Hay uno igual sin confirmar en esta lista: resuélvalo primero' : seguro.m.local ? 'Lo aplicó desde esta pantalla' : 'Ya está en el libro'}: ${textoMov(seguro.m)}.`, puedeOtro: true };
  }

  // 2) ¿A cuál compromiso corresponde? (se sabe antes de mirar el banco, porque el nombre ayuda a reconocer el cargo)
  const cand = ctx.compromisos.map(k => ({ k, puntos: puntos(k, concepto, ctx) })).filter(x => x.puntos > 0).sort((a, b) => b.puntos - a.puntos || String(a.k.vence || '9').localeCompare(String(b.k.vence || '9')));
  let top = mejores(cand);
  if (top.length > 1 && c.montoCentavos) { const m = top.filter(x => x.k.monto === c.montoCentavos); if (m.length === 1) top = m; }
  let obj = c.objetivo && c.objetivo !== 'suelto' ? ctx.compromisos.find(k => k.id === c.objetivo) || null : null;
  const sugerido = top.length === 1 ? top[0].k : null;

  // 3) ¿Hay un cargo del banco esperando confirmación?
  const texto = [concepto, sugerido && nombreDe(sugerido)].filter(Boolean).join(' ');
  const cargos = (ctx.banco?.pendientes || []).filter(b => !usados.banco.has(b.id) && (!b.estado || b.estado === 'pendiente') && b.signo < 0 && c.montoCentavos && b.monto === c.montoCentavos && b.moneda === c.moneda && Math.abs(diasEntre(b.fecha, fecha)) <= DIAS_BANCO)
    .map(b => ({ b, puntos: parecido(texto, b.comercio) })).sort((x, y) => y.puntos - x.puntos);
  let cargo = null;
  // Un cargo ya tomado por otro renglón (o en camino) no se puede usar dos veces: se vuelve a preguntar.
  if (String(c.banco || '').startsWith('b:')) cargo = (ctx.banco?.pendientes || []).find(b => 'b:' + b.id === c.banco && !usados.banco.has(b.id)) || null;
  if (!cargo && c.banco !== 'no' && cargos.length) {
    const claros = cargos.filter(x => x.puntos >= 2 || sinNombre(x.b.comercio));
    if (claros.length === 1) cargo = claros[0].b;
    else preguntas.push(elige('banco', cargos.length === 1 ? 'El banco tiene un cargo del mismo monto sin confirmar. ¿Es este pago?' : 'El banco tiene varios cargos del mismo monto. ¿Cuál es?', [...cargos.slice(0, 5).map(x => ({ v: 'b:' + x.b.id, texto: `${x.b.comercio || 'Cargo sin comercio'} · ${fechaCorta(x.b.fecha)}`, detalle: x.b.cuentaNombre || '' })), { v: 'no', texto: 'No, es otro pago' }]));
  }

  // 4) Parecidos que no alcanzan para decir «ya está»: se preguntan antes de crear otro.
  if (!cargo && !preguntas.length && iguales.length) preguntas.push(elige('igual', 'Hay un pago parecido en el libro. ¿Es el mismo?', [...iguales.slice(0, 3).map(x => ({ v: x.m.id, texto: `Sí: ${x.m.descripcion || 'sin descripción'}`, detalle: `${dinero(x.m.monto, x.m.moneda)} · ${fechaCorta(x.m.fecha)}` })), { v: 'otro', texto: 'No, es otro pago' }]));
  // Repetido en la misma lista (pasa al dictar).
  const clave = `${plano(concepto)}|${c.montoCentavos}|${c.moneda}|${fecha}`;
  if (usados.textos.includes(clave) && c.igual !== 'otro' && c.montoCentavos && !preguntas.length) preguntas.push(elige('igual', 'Lo dijo dos veces en la lista. ¿Son dos pagos?', [{ v: 'otro', texto: 'Sí, son dos pagos' }, { campo: 'accion', v: 'nada', texto: 'No, se repitió' }]));
  usados.textos.push(clave);

  // Dicho a medias, o varias cuotas con un solo monto.
  if (c.seguro !== true && c.montoCentavos) {
    if (f.duda) preguntas.push(elige('seguro', { casi: 'Dijo «casi». ¿Se pagó?', pregunta: 'Lo dijo como pregunta. ¿Se pagó?', corrige: `Parece que después lo corrigió. ¿Se pagaron ${dinero(c.montoCentavos, c.moneda)}?` }[f.duda], [{ v: true, texto: 'Sí, así fue' }, { campo: 'accion', v: 'pendiente', texto: 'No, queda pendiente' }, { campo: 'accion', v: 'nada', texto: 'No hacer nada' }]));
    else if (f.veces && c.montoCentavos === f.montos[0]?.centavos) preguntas.push(elige('seguro', `Dijo ${f.veces} con un solo monto. ¿Cuánto salió en total?`, [{ v: true, texto: `${dinero(c.montoCentavos, c.moneda)} en total` }, { pone: { montoCentavos: c.montoCentavos * f.veces, seguro: true }, texto: `${dinero(c.montoCentavos * f.veces, c.moneda)}`, detalle: `${f.veces} de ${dinero(c.montoCentavos, c.moneda)}` }]));
  }

  // Monto
  const monto = preguntaMonto(r, sugerido && Number.isSafeInteger(obj?.monto ?? sugerido.monto) && c.moneda === 'DOP' ? [{ v: (obj || sugerido).monto, texto: `${dinero((obj || sugerido).monto)} (lo que debe «${(obj || sugerido).nombre}»)` }] : []);
  if (monto) preguntas.push(monto);

  // Compromiso o gasto suelto
  const debe = k => k.saldo - (usados.abonos.get(k.id) || 0);   // descontando lo que esta misma lista ya le abona
  const sobra = k => c.montoCentavos - debe(k);
  // Con el registro del servidor las facturas no se marcan pagadas: no hay nada que repartir.
  const parte = k => ctx.puede.rama && c.moneda === 'DOP' && !!c.montoCentavos && Number.isSafeInteger(k.saldo) && !k.tarjetaCuentaId && debe(k) > 0;
  const grupo = top.length > 1 && top.every(x => parte(x.k)) ? top.map(x => x.k) : [], suma = grupo.reduce((s, k) => s + debe(k), 0);
  // El reparto elegido vale solo para esas facturas, con esos saldos y ese pago. Si algo cambió, se vuelve a preguntar.
  let partes = null;
  if (c.objetivo === 'reparto') {
    const fs = (c.reparto?.ids || []).map(id => ctx.compromisos.find(k => k.id === id)), total = fs.every(k => k && parte(k)) ? fs.reduce((s, k) => s + debe(k), 0) : null;
    if (fs.length > 1 && total !== null && total === c.reparto.suma && c.reparto.monto === c.montoCentavos && total <= c.montoCentavos) partes = fs.map(k => ({ obj: k, pesos: debe(k) }));
    else avisos.push('Cambió el pago o lo que se debe: elija otra vez cómo anotarlo.');
  }
  const pasa = k => c.montoCentavos && c.moneda === 'DOP' && k && Number.isSafeInteger(k.saldo) && c.montoCentavos > debe(k);
  if (!obj && !partes && c.objetivo !== 'suelto') {
    // Solo se da por hecho si el nombre coincide y el monto no lo contradice. Otro monto (abono, otra factura) se pregunta.
    const cuadra = k => !c.montoCentavos || !Number.isSafeInteger(k.monto) || [k.monto, debe(k)].includes(c.montoCentavos) || (top[0].puntos >= 3 && (k.variable || c.moneda !== 'DOP'));
    if (sugerido && !pasa(sugerido) && cuadra(sugerido)) obj = sugerido;
    else {
      const lista = (cand.length ? cand.map(x => x.k) : []).slice(0, 5);
      const abre = grupo.length > 1 && c.montoCentavos >= suma, que = grupo.every(k => k.origen === 'factura') ? 'facturas' : 'pendientes', resto = c.montoCentavos - suma;
      const junto = abre ? [{ pone: { objetivo: 'reparto', reparto: { ids: grupo.map(k => k.id), monto: c.montoCentavos, suma } }, texto: `Saldar ${grupo.length === 2 ? 'los dos' : `los ${grupo.length}`} pendientes${resto ? ` y dejar ${dinero(resto)} aparte` : ''}`, detalle: grupo.map(k => `${k.nombre}: ${dinero(debe(k))}`).join(' · ') + (resto ? ' · aparte: gasto sin factura' : '') }] : [];
      const espera = abre && resto || sugerido && pasa(sugerido) ? [{ campo: 'accion', v: 'nada', texto: 'No anotarlo todavía', detalle: 'falta registrar otra factura' }] : [];
      const solo = k => k === sugerido && pasa(k) && parte(k) ? opcionesSobra(k, true) : null;
      const motivo = abre ? (resto ? `Pagó ${dinero(c.montoCentavos)} y ${grupo.length} ${que} suman ${dinero(suma)}: sobran ${dinero(resto)}. ¿Cómo lo anoto?` : `${grupo.length} ${que} suman justo ese monto. ¿Cómo lo anoto?`) : sugerido && pasa(sugerido) ? `Son ${dinero(c.montoCentavos - debe(sugerido))} más de lo que debe «${sugerido.nombre}». ¿Cómo lo anoto?` : top.length > 1 ? 'Coincide con varios compromisos. ¿Cuál se pagó?' : sugerido ? `«${sugerido.nombre}» debe ${dinero(debe(sugerido))} y usted dijo ${dinero(c.montoCentavos)}. ¿Es un abono?` : 'No hay un compromiso con ese nombre. ¿Cómo lo anoto?';
      preguntas.push(elige('objetivo', motivo, [...junto, ...lista.flatMap(k => solo(k) || ({ v: k.id, texto: `${k === sugerido && Number.isSafeInteger(k.saldo) && c.moneda === 'DOP' && c.montoCentavos && c.montoCentavos < debe(k) ? 'Abono a' : 'Pago de'} «${k.nombre}»`, detalle: detalleCompromiso(k) })), { v: 'suelto', texto: 'Gasto suelto', detalle: 'sin compromiso' }, ...espera]));
    }
  }
  // Eligió una sola y pagó más de lo que debe: lo que sobra no se mete en esa factura sin preguntar.
  if (obj && !preguntas.length && parte(obj) && sobra(obj) > 0) {
    if (c.sobrante === 'aparte') { partes = [{ obj, pesos: debe(obj) }]; obj = null; }
    else if (c.sobrante !== 'todo') preguntas.push(elige('sobrante', `Son ${dinero(sobra(obj))} más de lo que debe «${obj.nombre}». ¿Qué hago con lo que sobra?`, opcionesSobra(obj)));
  }
  if (partes) {
    for (const x of partes) usados.abonos.set(x.obj.id, (usados.abonos.get(x.obj.id) || 0) + x.pesos);
    const resto = c.montoCentavos - partes.reduce((s, x) => s + x.pesos, 0);
    if (resto > 0) partes.push({ obj: null, pesos: resto });
    avisos.push(`En el libro quedan ${partes.length} gastos que suman ${dinero(c.montoCentavos)}. Sale una sola vez de la cuenta.`);
  }
  const tarjeta = obj?.tarjetaCuentaId || null;
  if (obj && Number.isSafeInteger(obj.saldo) && c.moneda === 'DOP' && c.montoCentavos) {
    const queda = debe(obj) - c.montoCentavos;
    if (queda > 0) avisos.push(`Es un abono: a «${obj.nombre}» le quedarían ${dinero(queda)}.`);
    else if (queda < 0) avisos.push(`Es más de lo que debe «${obj.nombre}» (${dinero(debe(obj))}).`);
    usados.abonos.set(obj.id, (usados.abonos.get(obj.id) || 0) + c.montoCentavos);
  }
  if (obj && !ctx.puede.rama && !tarjeta) avisos.push(`Se registra el gasto, pero «${obj.nombre}» NO se marca pagado desde el teléfono: hágalo en la Caja o el panel.`);

  if (diasEntre(fecha, ctx.hoy) > 60) avisos.push('Es de hace más de dos meses: revise la fecha.');

  // Dólares: los pesos que salieron los escribe el dueño; no se inventa una tasa.
  let pesos = c.moneda === 'DOP' ? c.montoCentavos : c.pesosCentavos;
  if (c.moneda !== 'DOP' && !Number.isSafeInteger(c.pesosCentavos)) preguntas.push(elige('pesosCentavos', `¿Cuántos pesos salieron por ${dinero(c.montoCentavos, c.moneda)}?`, [], { escribe: 'pesos' }));

  const desc = (obj ? `Pago ${obj.nombre}` : concepto || cargo?.comercio || 'Gasto') + (c.moneda !== 'DOP' && c.montoCentavos ? ` (${dinero(c.montoCentavos, c.moneda)})` : '');
  const categoriaId = c.categoriaId || obj?.categoriaId || ctx.categoriaDe?.(`${concepto} ${obj?.nombre || ''}`) || ctx.categoriaOtros || '';
  const nota = [concepto, f.beneficiario && !plano(concepto).includes(plano(f.beneficiario)) ? f.beneficiario : ''].filter(Boolean).join(' · ');
  const descripcion = (obj && nota && parecido(nota, obj.nombre) < 3 ? `${desc} · ${nota}` : desc).slice(0, 180);

  const reparto = partes && { partes: partes.map(x => ({ ...x, categoriaId: c.categoriaId || x.obj?.categoriaId || categoriaId, descripcion: `${(x.obj ? `Pago ${x.obj.nombre}` : `${mayus(concepto) || 'Gasto'} sin factura`).slice(0, 140)} ${parteDe(c.montoCentavos)}` })) };
  const enPartes = partes && partes.map(x => `${x.obj ? `«${x.obj.nombre}»` : 'sin factura'} ${dinero(x.pesos)}`).join(' · ');

  // --- cargo del banco: la cuenta es la enlazada a ese banco; el dinero no se descuenta dos veces.
  if (cargo) {
    usados.banco.add(cargo.id);
    const cta = ctx.cuentas.find(a => a.id === cargo.cuentaId) || null;
    if (!cta) { const q = preguntaCuenta(r, ctx); if (q) preguntas.push({ ...q, texto: 'La cuenta del banco no está enlazada. ¿De qué cuenta salió?' }); }
    const cuentaId = cta?.id || c.cuentaId, reciente = ctx.puede.servidor && !ctx.puede.rama;
    return { ...base, detalle: `Confirma el cargo del banco «${cargo.comercio || 'sin comercio'}» del ${fechaCorta(cargo.fecha)}${obj ? ` como pago de «${obj.nombre}»` : enPartes ? `, repartido: ${enPartes}` : ''}.`, efectos: efectosPago(ctx.cuentas.find(a => a.id === cuentaId), tarjeta, pesos, cargo.fecha, ctx, avisos),
      plan: { tipo: 'banco', via: reciente ? 'servidor' : 'rama', cargo, cuentaId, pesos, montoCentavos: c.montoCentavos, moneda: c.moneda, fecha: cargo.fecha, descripcion, categoriaId, obj, tarjeta, ...reparto } };
  }
  const q = preguntaCuenta(r, ctx, tarjeta); if (q) preguntas.push(q);
  const cta = ctx.cuentas.find(a => a.id === c.cuentaId);
  if (tarjeta && cta && cta.id === tarjeta) preguntas.push(elige('cuentaId', 'La tarjeta no se paga con ella misma. ¿De qué cuenta salió?', cuentasDePago(ctx).filter(a => a.id !== tarjeta).map(a => ({ v: a.id, texto: a.nombre, detalle: verSaldo(a) }))));
  return { ...base, detalle: [enPartes ? 'Pago repartido' : obj ? `Pago de «${obj.nombre}»` : c.objetivo === 'suelto' ? 'Gasto suelto' : 'Falta decir a qué corresponde', cta ? `desde ${cta.nombre}` : '', fechaCorta(fecha)].filter(Boolean).join(' · ') + (enPartes ? `. Partes: ${enPartes}.` : ''),
    efectos: efectosPago(cta, tarjeta, pesos, fecha, ctx, avisos),
    plan: { tipo: 'pago', cuentaId: cta?.id, pesos, montoCentavos: c.montoCentavos, moneda: c.moneda, fecha, descripcion, categoriaId, obj, tarjeta, ...reparto } };
}
const opcionesSobra = (k, conObjetivo = false) => { const o = conObjetivo ? { objetivo: k.id } : {}; return [{ pone: { ...o, sobrante: 'aparte' }, texto: `Saldar «${k.nombre}» y dejar lo que sobra aparte`, detalle: 'lo demás queda como gasto sin factura' }, { pone: { ...o, sobrante: 'todo' }, texto: `Todo es de «${k.nombre}»`, detalle: 'salió más caro: mora o recargo' }]; };
export function detalleCompromiso(k) { return [Number.isSafeInteger(k.monto) ? dinero(k.monto) : 'monto por verificar', k.vence ? `vence ${fechaCorta(k.vence)}` : 'sin fecha'].join(' · '); }

// ---------------- dejar pendiente
function evaluaPendiente(r, ctx, usados) {
  const { frase: f, campos: c } = r, avisos = [...f.avisos], preguntas = [], base = { titulo: tituloDe(c), avisos, preguntas };
  if (c.igual !== 'otro') {
    const top = mejores(ctx.compromisos.map(k => ({ k, puntos: puntos(k, c.concepto, ctx) })));
    const el = c.igual ? ctx.compromisos.find(k => k.id === c.igual) : null;
    const cuadra = k => !c.montoCentavos || c.moneda !== 'DOP' || [k.monto, k.saldo].includes(c.montoCentavos);
    const ya = el || (top.length === 1 && cuadra(top[0].k) ? top[0].k : null);
    if (ya) return { ...base, estado: 'ya_esta', detalle: `Ya está pendiente: «${ya.nombre}» · ${detalleCompromiso(ya)}.`, puedeOtro: true };
    if (top.length) { preguntas.push(elige('igual', top.length === 1 ? `Ya hay uno parecido con otro monto. ¿Es el mismo?` : 'Hay varios parecidos pendientes. ¿Es alguno de estos?', [...top.slice(0, 4).map(x => ({ v: x.k.id, texto: `Sí: «${x.k.nombre}»`, detalle: detalleCompromiso(x.k) })), { v: 'otro', texto: 'No, es otro: agregarlo' }])); return { ...base, detalle: 'Compare antes de agregar otro.' }; }
  }
  const rep = repetido('pendiente', r, usados); if (rep) preguntas.push(rep);
  const pagado = c.concepto ? ctx.movimientos.filter(m => m.tipo === 'gasto' && diasEntre(m.fecha, ctx.hoy) <= 10 && diasEntre(m.fecha, ctx.hoy) >= 0 && parecido(c.concepto, m.descripcion) >= 2)[0] : null;
  if (pagado) avisos.push(`Hay un pago parecido de hace poco: ${textoMov(pagado)}. ¿Seguro que falta?`);
  if (!ctx.puede.rama) return { ...base, estado: 'no_disponible', detalle: 'Desde el teléfono todavía no se pueden crear pendientes: agréguelo en la Caja o el panel.' };
  if (!c.concepto) preguntas.push(elige('concepto', '¿Qué queda pendiente?', [], { escribe: 'concepto' }));
  if (c.moneda !== 'DOP' && c.montoCentavos) { if (!Number.isSafeInteger(c.pesosCentavos)) preguntas.push(elige('pesosCentavos', `Los pendientes se guardan en pesos. ¿Cuánto son ${dinero(c.montoCentavos, c.moneda)}?`, [], { escribe: 'pesos' })); }
  const m = preguntaMonto(r, ultimoCargo(c.concepto, ctx)); if (m) preguntas.push(m);
  if (!c.fecha) preguntas.push(elige('fecha', '¿Para qué fecha?', [{ v: finMes(ctx.hoy), texto: `Fin de mes (${fechaCorta(finMes(ctx.hoy))})` }, { v: sumaDias(ctx.hoy, 7), texto: `En una semana (${fechaCorta(sumaDias(ctx.hoy, 7))})` }], { escribe: 'fecha' }));
  else if (c.fecha < ctx.hoy) avisos.push(`Queda como vencido: esa fecha ya pasó (${fechaCorta(c.fecha)}).`);
  const pesos = c.moneda === 'DOP' ? c.montoCentavos : c.pesosCentavos;
  return { ...base, detalle: `Queda en Compromisos${c.fecha ? ` · vence ${fechaCorta(c.fecha)}` : ''}. No mueve dinero.`,
    plan: { tipo: 'pendiente', concepto: c.concepto, pesos, fecha: c.fecha, categoriaId: c.categoriaId || ctx.categoriaDe?.(c.concepto) || ctx.categoriaOtros || '', nota: c.moneda !== 'DOP' && c.montoCentavos ? `Son ${dinero(c.montoCentavos, c.moneda)}.` : null } };
}
const finMes = hoy => { const [y, m] = hoy.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
// El último cargo con ese nombre sirve de sugerencia de un toque; nunca se usa sin que el dueño la elija.
function ultimoCargo(concepto, ctx, conDia = false) {
  if (!concepto) return [];
  const m = ctx.movimientos.filter(x => x.tipo === 'gasto' && parecido(concepto, x.descripcion) >= 2).sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
  return m ? [{ pone: { montoCentavos: m.monto, moneda: m.moneda || 'DOP', ...(conDia ? { dia: Number(m.fecha.slice(8)) } : {}) }, texto: `${dinero(m.monto, m.moneda)}`, detalle: `como el último, del ${fechaCorta(m.fecha)}${conDia ? ` · el día ${Number(m.fecha.slice(8))}` : ''}` }] : [];
}

// El mismo pendiente o recurrente dicho dos veces en la lista: no se crean dos sin preguntar.
function repetido(que, r, usados) {
  const c = r.campos, clave = `${que}|${plano(c.concepto)}|${c.montoCentavos}|${c.moneda}|${que === 'pendiente' ? c.fecha : ''}`, ya = !!c.concepto && usados.textos.includes(clave);
  usados.textos.push(clave);
  return ya && c.seguro !== true ? elige('seguro', 'Lo dijo dos veces en la lista. ¿Son dos distintos?', [{ v: true, texto: 'Sí, son dos' }, { campo: 'accion', v: 'nada', texto: 'No, se repitió' }]) : null;
}

// ---------------- recurrentes
function evaluaCrear(r, ctx, usados) {
  const { frase: f, campos: c } = r, avisos = [...f.avisos], preguntas = [], base = { titulo: tituloDe(c), avisos, preguntas };
  const ya = mejores(ctx.recurrentes.map(k => ({ k, puntos: parecido(c.concepto, nombreDe(k)) }))).filter(x => x.puntos >= 3)[0]?.k;
  if (ya && c.igual !== 'otro') return { ...base, estado: 'ya_esta', detalle: `Ya está en Pagos recurrentes: «${ya.nombre}» · ${dinero(ya.monto, ya.moneda)}${ya.pausado ? ' · en pausa' : ''}.`, puedeOtro: true };
  const libro = mejores(ctx.compromisos.filter(k => k.recurrente).map(k => ({ k, puntos: parecido(c.concepto, nombreDe(k)) }))).find(x => x.puntos >= 3)?.k;
  if (libro) avisos.push(`En Compromisos ya hay «${libro.nombre}» (${detalleCompromiso(libro)}).`);
  if (!ctx.puede.recurrentes) return { ...base, estado: 'no_disponible', detalle: 'Su cuenta puede consultar, no cambiar pagos recurrentes.' };
  if (!c.concepto) preguntas.push(elige('concepto', '¿Cómo se llama el pago?', [], { escribe: 'concepto' }));
  const rep = repetido('recurrente', r, usados); if (rep) preguntas.push(rep);
  if (c.moneda === 'EUR') return { ...base, estado: 'no_disponible', detalle: 'Los recurrentes solo aceptan pesos o dólares.' };
  const m = preguntaMonto(r, ultimoCargo(c.concepto, ctx, c.dia === null && c.frecuencia !== 'semanal')); if (m) preguntas.push(m);
  const semanal = c.frecuencia === 'semanal', diaOk = Number.isInteger(c.dia) && (semanal ? c.dia >= 0 && c.dia <= 6 : c.dia >= 1 && c.dia <= 31);
  if (!diaOk) preguntas.push(elige('dia', semanal ? '¿Qué día de la semana se cobra?' : '¿Qué día del mes se cobra?', semanal ? DIAS_SEMANA.map((t, i) => ({ v: i, texto: t })) : [], semanal ? {} : { escribe: 'dia' }));
  return { ...base, detalle: `Nuevo pago recurrente${diaOk ? ` · ${semanal ? 'los ' + DIAS_SEMANA[c.dia].toLowerCase() : 'el día ' + c.dia}` : ''}. No mueve dinero: se marca pagado cuando llega el cargo.`,
    plan: { tipo: 'recurrente', op: 'crear', nombre: c.concepto, montoCentavos: c.montoCentavos, moneda: c.moneda, frecuencia: c.frecuencia, dia: c.dia, cuentaId: c.cuentaId, inicio: ctx.hoy } };
}
export const DIAS_SEMANA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

function evaluaCambio(r, ctx) {
  const { frase: f, campos: c } = r, op = c.accion, avisos = [...f.avisos], preguntas = [], base = { titulo: tituloDe(c), monto: null, avisos, preguntas };
  const verbo = { quitar: 'quitar', pausar: 'pausar', reanudar: 'reanudar' }[op];
  const locales = ctx.recurrentes.map(k => ({ id: 'r:' + k.id, nombre: k.nombre, detalle: `Pagos recurrentes · ${dinero(k.monto, k.moneda)}${k.pausado ? ' · en pausa' : ''}`, k, local: true }));
  // Quitar alcanza también los compromisos recurrentes del libro (con la misma función de «Eliminar compromiso»); pausar solo existe en Pagos recurrentes.
  const delLibro = op === 'quitar' ? ctx.compromisos.filter(k => k.recurrente).map(k => ({ id: 'c:' + k.id, nombre: k.nombre, detalle: `Compromisos · ${detalleCompromiso(k)}`, k, local: false })) : [];
  const todos = [...locales, ...delLibro];
  if (!ctx.puede.recurrentes) return { ...base, estado: 'no_disponible', detalle: 'Su cuenta puede consultar, no cambiar pagos recurrentes.' };
  const cand = todos.map(t => ({ ...t, puntos: c.concepto ? (t.local ? parecido(c.concepto, nombreDe(t.k)) : puntos(t.k, c.concepto, ctx)) : 0 })), top = mejores(cand);
  let el = c.objetivo ? todos.find(t => t.id === c.objetivo) || null : top.length === 1 ? top[0] : null;
  if (!el) {
    if (!todos.length) return { ...base, estado: 'ya_esta', detalle: `No hay pagos recurrentes que ${verbo}.` };
    const lista = top.length > 1 ? top : todos;
    preguntas.push(elige('objetivo', top.length > 1 ? `Hay varios parecidos. ¿Cuál quiere ${verbo}?` : `No encontré «${c.concepto || 'ese pago'}». ¿Cuál quiere ${verbo}?`, [...lista.slice(0, 8).map(t => ({ v: t.id, texto: t.nombre, detalle: t.detalle })), { campo: 'accion', v: 'nada', texto: 'Ninguno: no hacer nada' }]));
    return { ...base, detalle: 'Elija antes de seguir.' };
  }
  const titulo = el.nombre;
  if (op === 'pausar' && el.k.pausado) return { ...base, titulo, estado: 'ya_esta', detalle: 'Ya está en pausa.' };
  if (op === 'reanudar' && !el.k.pausado) return { ...base, titulo, estado: 'ya_esta', detalle: 'Ya está activo.' };
  if (!el.local && !ctx.puede.rama) return { ...base, titulo, estado: 'no_disponible', detalle: `«${el.nombre}» está en Compromisos y desde el teléfono no se puede eliminar: hágalo en la Caja o el panel.` };
  return { ...base, titulo, detalle: op === 'quitar' ? `Se quita de ${el.local ? 'Pagos recurrentes' : 'Compromisos'}. Los pagos ya hechos se conservan.` : op === 'pausar' ? 'Queda en pausa: no espera más cargos hasta que lo reanude.' : 'Vuelve a esperar sus cargos.',
    plan: { tipo: el.local ? 'recurrente' : 'compromiso_quitar', op, objetivo: el.k, nombre: el.nombre } };
}

// ---------------- cuadrar
function evaluaCuadre(r, ctx, usados, saldos) {
  const { frase: f, campos: c } = r, avisos = [...f.avisos], preguntas = [];
  const partes = f.montos.length > 1 ? f.montos.map(m => dinero(m.centavos, m.moneda)).join(' + ') : '';
  const base = { titulo: 'Dinero contado', avisos, preguntas };
  if (c.moneda !== 'DOP') return { ...base, estado: 'no_disponible', detalle: 'Desde aquí solo se cuadran cuentas en pesos.' };
  if (f.fechaDicha && c.fecha && c.fecha !== ctx.hoy) avisos.push('El cuadre siempre es con el saldo de ahora mismo.');
  const pool = ctx.cuentas.filter(a => a.moneda === 'DOP' && a.tipo !== 'tarjeta_credito' && !(f.sinCaja && a.esCaja));
  const m = c.montoCentavos === null || c.montoCentavos < 0 ? elige('montoCentavos', '¿Cuánto tiene?', [], { escribe: 'monto' }) : null;
  if (m) { preguntas.push(m); return { ...base, detalle: 'Escriba cuánto tiene.' }; }
  const dif = s => { const d = c.montoCentavos - s; return d === 0 ? 'cuadra' : `${d > 0 ? 'sobran' : 'faltan'} ${dinero(Math.abs(d))}`; };
  if (c.objetivo === 'comparar') {
    const suma = pool.reduce((t, a) => t + (saldos.get(a.id) ?? 0) - (f.sinCaja ? a.turno || 0 : 0), 0);
    return { ...base, estado: 'ya_esta', detalle: `Solo comparación, no cambia nada: ${f.sinCaja ? 'sin contar la Caja, ' : ''}sus cuentas suman ${dinero(suma)} (${pool.map(a => a.nombre).join(', ') || 'ninguna'}); ${dif(suma)}.${partes ? ' Dijo ' + partes + '.' : ''}` };
  }
  const id = c.cuentaId, cta = id ? ctx.cuentas.find(a => a.id === id && a.moneda === 'DOP') : null;
  if (!cta) {
    const lista = f.cuentas.length > 1 ? pool.filter(a => f.cuentas.includes(a.id)) : pool;
    preguntas.push(elige('cuentaId', `${partes ? partes + '. ' : ''}¿De cuál cuenta es ese dinero?`, [...(lista.length ? lista : pool).map(a => ({ v: a.id, texto: a.nombre, detalle: `tiene ${dinero(saldos.get(a.id))} · ${dif(saldos.get(a.id))}` })), { campo: 'objetivo', v: 'comparar', texto: 'Solo comparar', detalle: 'suma las cuentas y no cambia nada' }]));
    return { ...base, detalle: f.sinCaja ? 'La Caja no se toca.' : 'Elija la cuenta que contó.' };
  }
  if (f.sinCaja && cta.esCaja) return { ...base, estado: 'no_disponible', detalle: `Dijo «sin contar la Caja» y ${cta.nombre} es la Caja. Elija la cuenta donde está ese dinero.` };
  // Comparar un conteo sin la Caja con un saldo que la incluye anotaría las ventas del turno como gastos.
  if (f.sinCaja && cta.turno) return { ...base, estado: 'no_disponible', detalle: `El saldo de ${cta.nombre} tiene dentro ${dinero(cta.turno)} de ventas de la Caja sin corte. Cierre el turno y confirme el corte; después cuadre sin contar la Caja.` };
  if (!f.sinCaja && cta.recibeVentas) avisos.push(cta.turno ? `Ese saldo tiene dentro ${dinero(cta.turno)} de ventas de la Caja: cuente también ese dinero.` : 'Cuente solo el dinero que está fuera de la Caja: las ventas del turno entran con su corte.');
  const antes = saldos.get(cta.id);
  if (!Number.isSafeInteger(antes)) return { ...base, estado: 'no_disponible', detalle: `No hay un saldo verificado de ${cta.nombre}.` };
  if (antes === c.montoCentavos) return { ...base, estado: 'ya_esta', detalle: `${cta.nombre} ya tiene ${dinero(antes)}: cuadra.` };
  if (!ctx.puede.rama && !ctx.puede.servidor) return { ...base, estado: 'no_disponible', detalle: 'Desde este teléfono no se puede cuadrar ahora mismo.' };
  const otro = usados.cuadres.get(cta.id);
  if (otro !== undefined && c.seguro !== true) { preguntas.push(elige('seguro', `Ya dijo que ${cta.nombre} tiene ${dinero(otro)}. ¿Cuál saldo vale?`, [{ v: true, texto: `Este: ${dinero(c.montoCentavos)}` }, { campo: 'accion', v: 'nada', texto: `El otro: ${dinero(otro)}` }])); return { ...base, titulo: `Cuadrar ${cta.nombre}`, detalle: 'Hay dos saldos para la misma cuenta.' }; }
  usados.cuadres.set(cta.id, c.montoCentavos);
  // Un pase dicho en la lista no se anota aquí: si se cuadra sin anotarlo, el ajuste lo tapa como si fuera gasto.
  const pase = c.pases === true ? null : usados.pases.find(r => !r.frase.cuentas.length || r.frase.cuentas.includes(cta.id) || cta.tipo === 'efectivo');
  if (pase) preguntas.push(elige('pases', `Dijo «${pase.frase.texto}» y aquí no se anotan pases. Regístrelo antes como Transferencia: si no, este cuadre lo cuenta como diferencia. ¿Ya está anotado?`, [{ v: true, texto: 'Sí, ya está anotado' }, { campo: 'accion', v: 'nada', texto: 'No: dejar el cuadre para después' }]));
  // Decisión del dueño: lo que falte en el efectivo se anota en UN solo ajuste, sin inventar gastos. Una vez hecho, los demás son cuadres corrientes.
  const deCambio = cta.tipo === 'efectivo' && !cta.esCaja && !cta.turno && c.montoCentavos < antes && (c.rotulo ? c.rotulo === 'cambio' : (f.sinCaja || !cta.recibeVentas) && !ctx.cambioHecho && !usados.cambio);
  if (deCambio) usados.cambio = true;
  const pagos = usados.salidas.get(cta.id);
  avisos.push('Un cuadre no se deshace: si se equivoca, se corrige con otro cuadre.');
  return { ...base, titulo: `Cuadrar ${cta.nombre}`, detalle: `De ${dinero(antes)} a ${dinero(c.montoCentavos)} (${dif(antes)}).${pagos ? ` Va al final, después de ${pagos.n === 1 ? 'su pago' : `sus ${pagos.n} pagos`} de esta lista (${dinero(pagos.centavos)}), que no se ${pagos.n === 1 ? 'resta' : 'restan'} de lo contado.` : ''}${deCambio ? ` Queda un solo ajuste: «${ROTULO_CAMBIO}».` : ''}`, efectos: [{ cuentaId: cta.id, objetivo: c.montoCentavos, antes }],
    plan: { tipo: 'cuadre', cuentaId: cta.id, objetivo: c.montoCentavos, esperado: antes, deCambio, motivo: `${deCambio ? ROTULO_CAMBIO : 'Conciliar con una lista'}: ${deCambio ? 'contado ' : ''}${partes || dinero(c.montoCentavos)}${f.sinCaja ? ' (sin contar la Caja)' : ''}` } };
}

// ============================================================ efecto en los saldos
export function efectoTotal(evs, ctx) {
  const s = new Map(ctx.cuentas.map(c => [c.id, c.saldo])), tocadas = new Set();
  const orden = [...evs.filter(e => !e.efectos.some(x => 'objetivo' in x)), ...evs.filter(e => e.efectos.some(x => 'objetivo' in x))];
  for (const e of orden) if (e.estado === 'listo') for (const x of e.efectos) { tocadas.add(x.cuentaId); s.set(x.cuentaId, 'objetivo' in x ? x.objetivo : mas(s.get(x.cuentaId), x.centavos)); }
  return ctx.cuentas.filter(c => tocadas.has(c.id)).map(c => ({ cuentaId: c.id, nombre: c.nombre, moneda: c.moneda, antes: c.saldo, despues: s.get(c.id) }));
}
export const cuenta = evs => { const n = { listo: 0, elegir: 0, ya_esta: 0, no_disponible: 0, no_entendi: 0, omitido: 0 }; for (const e of evs) n[e.estado]++; return n; };
// Orden para aplicar: pagos, cargos del banco, recurrentes, pendientes y al final los cuadres.
const PESO = { pago: 0, banco: 1, recurrente: 2, compromiso_quitar: 2, pendiente: 3, cuadre: 4 };
export const ordenAplicar = evs => evs.filter(e => e.estado === 'listo' && e.plan).sort((a, b) => PESO[a.plan.tipo] - PESO[b.plan.tipo]);

// ============================================================ envío: los MISMOS cuerpos que ya usan Registrar, Compromisos, Bancos y Recurrentes
/* Devuelve los pasos con su requestId fijo. Se guardan tal cual antes de enviar: el reintento manda exactamente lo mismo.
   { via:'libro', accion, entidad, datos } · { via:'banco', datos } · { via:'recurrente', op, … } · { via:'compromiso_quitar', id } */
export function pasosDe(plan, ctx, rid) {
  const pesos = plan.pesos;
  const enlaceDe = obj => (obj && ctx.puede.rama ? { obligacionId: obj.enlace?.obligacionId || null, compromisoId: obj.enlace?.compromisoId || null, recurrenteId: obj.enlace?.recurrenteId || null } : {}), enlace = enlaceDe(plan.obj);
  // Repartido: un gasto por factura, cada uno con su identificador fijo; juntos suman exactamente lo que salió.
  const gastos = () => (plan.partes ? plan.partes.map((x, i) => { const id = i ? `${rid}-p${i + 1}` : rid; return { via: 'libro', accion: 'fin.movement.create', entidad: id, datos: { cuentaId: plan.cuentaId, tipo: 'gasto', montoCentavos: x.pesos, categoriaId: x.categoriaId, descripcion: x.descripcion, fecha: plan.fecha, requestId: id, ...enlaceDe(x.obj) } }; }) : [plan.tarjeta
    ? { via: 'libro', accion: 'fin.transfer.create', entidad: rid, datos: { cuentaOrigenId: plan.cuentaId, cuentaDestinoId: plan.tarjeta, montoCentavos: pesos, comisionCentavos: 0, descripcion: plan.descripcion, fecha: plan.fecha, requestId: rid, ...(ctx.puede.rama && plan.obj?.enlace?.compromisoId ? { compromisoId: plan.obj.enlace.compromisoId } : {}) } }
    : { via: 'libro', accion: 'fin.movement.create', entidad: rid, datos: { cuentaId: plan.cuentaId, tipo: 'gasto', montoCentavos: pesos, categoriaId: plan.categoriaId, descripcion: plan.descripcion, fecha: plan.fecha, requestId: rid, ...enlace } }]);
  if (plan.tipo === 'pago') return gastos();
  if (plan.tipo === 'banco') {
    const cuerpo = modo => ({ via: 'banco', datos: { id: plan.cargo.id, modo, tipo: modo !== 'registrar' ? null : plan.tarjeta ? 'transferencia' : 'gasto', cuentaId: modo === 'registrar' ? plan.cuentaId : null, cuentaDestinoId: modo === 'registrar' ? plan.tarjeta : null, categoriaId: modo === 'registrar' && !plan.tarjeta ? plan.categoriaId : null, descripcion: plan.descripcion, fecha: modo === 'registrar' ? plan.fecha : null, montoCentavos: modo === 'registrar' && plan.moneda !== 'DOP' ? pesos : null } });
    // Con el registro del servidor, Bancos anota el gasto y cierra el cargo de una vez. Con el del libro, se anota enlazado al compromiso y el cargo queda como «ya registrado».
    return plan.via === 'servidor' ? [cuerpo('registrar')] : [...gastos(), cuerpo('ya_registrado')];
  }
  if (plan.tipo === 'pendiente') return [{ via: 'libro', accion: 'cost.obligation.upsert', entidad: rid, datos: { requestId: rid, obligacionId: rid, recurrenteId: null, categoriaId: plan.categoriaId, categoria: ctx.categorias.find(k => k.id === plan.categoriaId)?.nombre || 'Costos', acreedor: null, concepto: plan.concepto, numeroFactura: null, montoCentavos: pesos, saldoCentavos: pesos, emitidaEn: ctx.hoy < plan.fecha ? ctx.hoy : plan.fecha, venceEn: plan.fecha, estado: 'pendiente', nota: plan.nota, periodoClave: null } }];
  if (plan.tipo === 'recurrente') return [{ via: 'recurrente', op: plan.op, rid, ...(plan.op === 'crear' ? { def: { nombre: plan.nombre, montoCentavos: plan.montoCentavos, moneda: plan.moneda, frecuencia: plan.frecuencia, dia: plan.dia, cuentaId: plan.cuentaId, inicio: plan.inicio } } : { id: plan.objetivo.id }) }];
  if (plan.tipo === 'compromiso_quitar') return [{ via: 'compromiso_quitar', id: plan.objetivo.id, rid, motivo: 'Quitado desde «Conciliar con una lista»' }];
  if (plan.tipo === 'cuadre') return [{ via: 'cuadre', cuentaId: plan.cuentaId, objetivo: plan.objetivo, esperado: plan.esperado, motivo: plan.motivo, rid }];
  return [];
}
export { analiza, esFecha, leeNumero, plano, sumaDias, diasEntre };
