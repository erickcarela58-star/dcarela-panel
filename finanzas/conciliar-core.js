// «Conciliar con una lista» · reglas: empareja cada frase con lo que YA está registrado, dice qué haría y arma el envío exacto.
// Todo puro (sin DOM, sin red, sin guardar): `renglones()` → `evalua()` → `pasosDe()`. Se recalcula completo con cada cambio.
// Regla del dueño: nada se duplica (mismo monto y fecha cercana = «ya está») y lo ambiguo queda «necesita que elija»: no se puede aplicar.
import { analiza, plano, esFecha, sumaDias, diasEntre, leeNumero, cuentasDe } from './conciliar-texto.js?v=36.11';

export const ESTADOS = { listo: 'Listo', elegir: 'Necesita que elija', ya_esta: 'Ya está', no_disponible: 'No se puede desde aquí', no_entendi: 'No se entendió', omitido: 'Quitado' };
export const ACCIONES = [['pagar', 'Ya se pagó'], ['pendiente', 'Queda pendiente'], ['crear', 'Agregar pago recurrente'], ['pausar', 'Pausar recurrente'], ['reanudar', 'Reanudar recurrente'], ['quitar', 'Quitar recurrente'], ['trasladar', 'Pase entre cuentas'], ['cuadrar', 'Cuadrar una cuenta'], ['nada', 'No hacer nada']];
const DE_VERBO = { pagado: 'pagar', falta: 'pendiente', agregar: 'crear', quitar: 'quitar', pausar: 'pausar', reanudar: 'reanudar', saldo: 'cuadrar' };
export const DIAS_IGUAL = 3;          // «fecha cercana»: tres días antes o después
const DIAS_PARECIDO = 15;             // si no se dijo la fecha, un pago igual de hace poco se pregunta
const DIAS_BANCO = 4;
const DIAS_CUADRE = 31;              // sin fecha dicha, un cuadre de este último mes puede incluir ya ese pago
const DIAS_SERVICIO = 60;            // «no debo nada de luz»: hasta aquí se busca el pago que lo saldó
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
const SIN_PESO = new Set('compromiso compromisos demo pago pagos gasto gastos cargo compra compras servicio servicios mensual cuota factura recibo transferencia movimiento registrado para por con del las los una uno que desde hasta mes meses dia srl eirl dominicana dominicano republica com www tarjeta debito credito consumo aprobado aprobada cuenta banco local negocio estudio senora senor don dona recurrente suscripcion otros plus pro eso esto ese esa otra otro vez mismo misma todo'.split(' '));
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
// Comparten una palabra, pero cada uno trae otra que el otro no tiene: «Suplidora Norte» y «Suplidora Sur» no son el mismo.
function otroNombre(a, b) {
  const A = palabras(a), B = palabras(b), gA = gruposDe(A), gB = gruposDe(B);
  const esta = (w, l, g) => l.some(v => v === w || (w.length >= 5 && v.length >= 5 && (v.startsWith(w) || w.startsWith(v))) || unaLetra(w, v)) || gruposDe([w]).some(i => g.includes(i));
  const solosA = A.filter(w => !esta(w, B, gB)), solosB = B.filter(v => !esta(v, A, gA)), mes = w => MES_LARGO.includes(w);
  return solosA.length < A.length && (solosA.some(w => !mes(w)) && solosB.some(w => !mes(w)) || solosA.some(mes) && solosB.some(mes));   // un mes solo choca con otro mes
}
// Un compromiso junta su nombre, a quién se le paga y sus palabras clave; `ctx.coincide` son las reglas que la app ya usa para enlazar pagos.
const nombreDe = c => [c.nombre, c.acreedor, ...(c.palabras || [])].filter(Boolean).join(' ');
function puntos(c, texto, ctx) {
  const propio = parecido(texto, nombreDe(c));
  let app = 0;
  try { const r = ctx.coincide?.(c.item || c, texto); if (r?.matched) app = 2; } catch { /* sin reglas de la app: basta el parecido */ }
  return Math.max(propio, app);
}
const mejores = l => { const max = Math.max(0, ...l.map(x => x.puntos)); return max ? l.filter(x => x.puntos === max) : []; };

// El recurrente nuevo espera el cargo como lo escribe el banco: «Claude» llega como ANTHROPIC. Solo cuando no hay duda de quién cobra.
const COBRA_COMO = [[/\b(?:claude|anthropic)\b/, ['claude', 'anthropic']], [/\b(?:chat ?gpt|openai)\b/, ['chatgpt', 'openai']], [/\b(?:luz|electricidad)\b/, ['edeeste', 'edesur', 'edenorte']]];
export const palabrasRecurrente = nombre => [...new Set([String(nombre || '').trim(), ...COBRA_COMO.flatMap(([re, ps]) => (re.test(plano(nombre)) ? ps : []))].filter(Boolean))];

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
    if (['pagado', 'traspaso', 'saldo'].includes(f.accion)) {
      const signo = /^[ ,.;]*([?¿])/.exec(n.slice(fin));
      if (/^(?:ya )?casi\b|\bcasi (?:pag|sald|abon)/.test(t) || /\bcasi\s*$/.test(entre)) f.duda = 'casi';
      else if (/[?¿]/.test(t) || signo?.[1] === '?') f.duda = 'pregunta';
      const v = /(?:^|\s)(\d{1,2}|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce) (?:cuotas|facturas|recibos|meses|mensualidades|pagos)\b/.exec(t), k = v ? NUMERO[v[1]] || Number(v[1]) : 0;
      if (k > 1 && f.montos.length === 1) f.veces = k;
      if (f.montos.length === 1 && f.suma === null) {
        // «2 resmas a 350», «350 cada una»: se dijo el precio de una. «casi 5,000», «5,000 y tantos»: no es el monto exacto.
        const u = /(?:^|\s)(\d{1,3}|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce) (?:resmas|cajas|libras|galones|copias|fotos|horas|dias|unidades|facturas|recibos|cuotas)\b[^,.;]*? a (?:rd\$|us\$|\$)? ?\d/.exec(t), n = u ? NUMERO[u[1]] || Number(u[1]) : 0;
        if (n > 1 && !f.veces) f.veces = n;
        else if (!f.veces && /\b(?:cada un[oa]|c\/u|por (?:unidad|persona|cabeza))\b|\bcada un[oa]? a\b/.test(t)) f.unidad = true;
        const num = '(?:rd\\$|us\\$|\\$)? ?(?:\\d|(?:mil|cien|ciento|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|quince|veinte|treinta|cuarenta|cincuenta|[a-z]+cient[oa]s)\\b)(?![\\d.,a-z]* ?(?:dias?|semanas?|meses|horas|cuotas|veces)\\b)';
        f.aprox = new RegExp(`\\b(?:casi|como|unos|unas|(?:mas|menos) de|al menos|por lo menos|cerca de|alrededor de|aproximadamente|mas o menos) (?:unos |unas )?${num}`).test(t) || (f.accion === 'saldo' && /\b(?:casi|como|unos|unas|cerca de|mas o menos|aproximadamente) *$/.test(entre)) || /\by (?:pico|tantos)\b|\d(?: pesos| dolares)? (?:mas o menos|aproximadamente)\b/.test(t);
      }
      if (!f.duda && /\b(?:creo|me parece|supuestamente|quizas?|tal vez|a lo mejor|no (?:estoy|estaba) segur[oa]|no se si)\b/.test(entre + ' ' + t)) f.duda = 'quiza';
      if (f.error && !f.duda) f.duda = 'error';
      if (f.retracta && !f.duda) f.duda = 'retracta';
    }
    desde = fin; previa = f;
  }
}
function camposDe(f, ctx) {
  // «en efectivo, sin contar la Caja» y solo queda una cuenta de efectivo: es esa.
  const sinLaCaja = f.accion === 'saldo' && f.sinCaja ? f.cuentas.filter(id => !ctx.cuentas.find(a => a.id === id)?.esCaja) : [], cuentas = sinLaCaja.length === 1 ? sinLaCaja : f.cuentas;
  // Un pase solo se da por entendido si se dijo de dónde salió y a dónde entró; un retiro del banco, si se dijo de cuál.
  const accion = f.accion === 'traspaso' ? (f.cuentas.length && (f.destinos?.length || (f.retiro && !f.concepto)) ? 'trasladar' : null) : DE_VERBO[f.accion] || null;
  const uno = f.suma !== null ? { centavos: f.suma, moneda: f.montos[0].moneda } : f.montos.length === 1 ? f.montos[0] : null;
  return { accion: f.accion === 'agregar' && !f.recurrente ? null : accion, concepto: f.concepto, montoCentavos: uno?.centavos ?? null, moneda: uno?.moneda || f.montos[0]?.moneda || 'DOP', fecha: f.fecha,
    cuentaId: cuentas.length === 1 ? cuentas[0] : null, destinoId: f.destinos?.length === 1 ? f.destinos[0] : null, objetivo: f.suelto ? 'suelto' : null, igual: null, banco: null, bancoVisto: null, seguro: null, sobrante: null, reparto: null, rotulo: null, pases: null, cierre: null, fuera: null, antes: null, comoGasto: null, duplicado: null, categoriaId: null, pesosCentavos: f.pesos ?? null, dia: f.diaDelMes, frecuencia: f.frecuencia || 'mensual', confirmado: false, omitido: false };
}

// ============================================================ evaluación
/* ctx: { hoy, puede:{ rama, servidor, bancos, recurrentes, anular, pendientes?:{ modo:'ensayo'|'guardado', operaciones:[], maximo } }, cuentas:[{id,nombre,tipo,moneda,saldo,esCaja,recibeVentas,turno}], compromisos:[{id,nombre,acreedor,palabras,origen,vence,monto,saldo,enlace,tarjetaCuentaId,item}],
         movimientos:[{id,fecha,tipo,monto,moneda,descripcion,cuentaId,destinoId}], recurrentes:[{id,nombre,palabras,monto,moneda,pausado,dia,frecuencia}], banco:{ estado:'ok'|'no'|'error', pendientes:[…] },
         aplicados:[{fecha,monto,moneda,concepto}], categorias:[{id,nombre}], coincide }
   devuelve [{ id, estado, titulo, detalle, preguntas:[{campo,texto,opciones:[{v,texto,detalle}]}], avisos:[], efectos:[{cuentaId,centavos}|{cuentaId,objetivo}], plan }] en el mismo orden. */
export function evalua(rs, ctx) {
  const usados = { mov: new Set(), banco: new Set(ctx.cargosEnCurso || []), textos: [], pagos: [], abonos: new Map(), cuadres: new Map(), salidas: new Map(), cambio: false, pases: [], cerrados: new Set(), nuevos: [] }, out = new Map();
  const saldos = new Map(ctx.cuentas.map(c => [c.id, c.saldo ?? null]));
  const corre = r => { const e = { id: r.id, estado: 'listo', titulo: '', monto: Number.isSafeInteger(r.campos.montoCentavos) ? { centavos: r.campos.montoCentavos, moneda: r.campos.moneda } : null, detalle: '', preguntas: [], avisos: [...r.frase.avisos], efectos: [], plan: null, ...evaluaUno(r, ctx, usados, saldos) }; out.set(r.id, e); if (e.estado === 'listo') for (const x of e.efectos) if ('centavos' in x) { saldos.set(x.cuentaId, mas(saldos.get(x.cuentaId), x.centavos)); if (x.centavos < 0) { const s = usados.salidas.get(x.cuentaId) || { n: 0, centavos: 0, pases: false }; usados.salidas.set(x.cuentaId, { n: s.n + 1, centavos: s.centavos - x.centavos, pases: s.pases || accionDe(r) === 'trasladar' }); } } else saldos.set(x.cuentaId, x.objetivo); };
  for (const r of rs) if (accionDe(r) !== 'cuadrar') corre(r);
  usados.pases = rs.filter(r => accionDe(r) === 'trasladar' && out.get(r.id).estado === 'no_disponible' && !out.get(r.id).yaDentro);
  for (const r of rs) if (accionDe(r) === 'cuadrar') corre(r); // el cuadre va después de los pagos: compara con el saldo que quedaría
  if (pagosPorElegir([...out.values()], rs)) for (const e of out.values()) if (e.estado === 'listo' && e.plan?.tipo === 'cuadre') e.avisos.unshift('Espera a que elija qué hacer con los pagos o pases que faltan: esta cuenta puede cambiar.');
  return rs.map(r => out.get(r.id));
}
// Un pago o un pase sin resolver movería el saldo DESPUÉS de cuadrarlo: el cuadre espera. La misma regla sirve para el aviso y para aplicar.
export const pagosPorElegir = (evs, rs) => evs.some(e => e.porResolver || (['elegir', 'no_entendi'].includes(e.estado) && [null, 'pagar', 'trasladar'].includes(rs.find(r => r.id === e.id)?.campos.accion ?? null)));
const accionDe = r => (r.campos.omitido ? 'nada' : r.campos.accion);
// Una pregunta con sus respuestas de un toque. `pone` = lo que cada respuesta cambia en los campos del renglón.
const elige = (campo, texto, opciones, extra = {}) => ({ campo, texto, opciones: opciones.map(o => ({ texto: o.texto, detalle: o.detalle || '', pone: o.pone || { [o.campo || campo]: o.v } })), ...extra });
const mas = (saldo, n) => (Number.isSafeInteger(saldo) ? saldo + n : null);
const ACCION_OPC = lista => lista.map(k => ({ v: k, texto: ACCIONES.find(a => a[0] === k)[1] }));

function evaluaUno(r, ctx, usados, saldos) {
  const { frase: f, campos: c } = r;
  if (c.omitido || c.accion === 'nada') return { estado: 'omitido', titulo: mayus(c.concepto) || f.texto, detalle: 'No se hace nada con este renglón.' };
  if (f.accion === 'cobrado' && !c.accion) return { estado: 'no_disponible', titulo: mayus(c.concepto) || 'Dinero que entró', detalle: 'Aquí no se anotan ingresos. Use «Registrar movimiento» → Ingreso, para que no se cuente dos veces con las ventas de la Caja.' };
  if (f.accion === 'traspaso' && !c.accion) return { estado: 'no_disponible', etiqueta: 'Falta una cuenta', porResolver: true, titulo: mayus(c.concepto) || 'Pase entre cuentas', detalle: 'Es dinero que se mueve, no un gasto. Para anotarlo hace falta de qué cuenta salió y a cuál entró.', preguntas: [elige('accion', '¿Qué hago con esto?', [{ v: 'trasladar', texto: 'Anotar el pase entre cuentas' }, ...(f.retiro ? [{ v: 'pagar', texto: 'Fue para pagar algo' }] : []), { v: 'nada', texto: 'No hacer nada' }])] };
  if (!c.accion && f.accion === 'nada') return { estado: 'no_entendi', titulo: f.texto || 'Renglón sin acción', detalle: f.negada || /^no /i.test(f.texto) ? 'Usted dijo que no: no se hace nada, salvo que elija otra cosa.' : 'No se reconoce qué hacer. Elija una acción o quítelo.', preguntas: [elige('accion', '¿Qué hago con esto?', ACCION_OPC(['pagar', 'pendiente', 'crear', 'nada']))] };
  if (!c.accion && f.accion === 'cancelado') return { estado: 'elegir', titulo: tituloDe(c), detalle: `«${f.texto}»`, preguntas: [elige('accion', '¿Lo pagó o lo dio de baja?', ACCION_OPC(['pagar', 'quitar', 'nada']))] };
  if (!c.accion && (f.frecuencia || f.recurrente || f.error)) return { estado: 'elegir', titulo: tituloDe(c), detalle: `«${f.texto}»`, preguntas: [elige('accion', '¿Qué hago con esto?', ACCION_OPC(f.error ? ['quitar', 'pagar', 'nada'] : ['crear', 'pagar', 'pendiente', 'nada']))] };
  if (!c.accion) return { estado: 'elegir', titulo: tituloDe(c), detalle: `«${f.texto}»`, preguntas: [elige('accion', f.accion === 'agregar' ? '¿Cómo lo agrego?' : '¿Ya se pagó o falta?', ACCION_OPC(f.accion === 'agregar' ? ['crear', 'pendiente', 'pagar', 'nada'] : ['pagar', 'pendiente', 'nada']))] };
  const e = ({ pagar: evaluaPago, pendiente: evaluaPendiente, crear: evaluaCrear, pausar: evaluaCambio, reanudar: evaluaCambio, quitar: evaluaCambio, trasladar: evaluaTraslado, cuadrar: evaluaCuadre }[c.accion])(r, ctx, usados, saldos);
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
const efectosPago = (cta, tarjeta, pesos, fecha, ctx, avisos, preguntado = false) => {
  if (!cta || !pesos) return [];
  const tar = ctx.cuentas.find(a => a.id === tarjeta), out = [];
  if (yaCuadrada(cta, fecha, ctx)) avisos.push(`${cta.nombre} se cuadró después del ${fechaCorta(fecha)}: el pago se anota, pero su saldo no cambia.`);
  else {
    out.push({ cuentaId: cta.id, centavos: -pesos });
    // Sin decir el día se pregunta (`preguntaCorte`); si dijo «hoy», o lo dice el banco, se avisa.
    if (!preguntado && fecha === ctx.hoy && Number.isFinite(cta.corteMs) && diaCorte(cta) === ctx.hoy) avisos.push(`${cta.nombre} ya se cuadró hoy. Si esto fue antes de contar, vuelva a cuadrarla al final: si no, se resta dos veces.`);
  }
  if (tar && !yaCuadrada(tar, fecha, ctx)) out.push({ cuentaId: tar.id, centavos: pesos });
  return out;
};
// Sin fecha no se sabe si el pago es anterior al último cuadre, y entonces ese dinero ya está dentro del saldo contado: se pregunta.
const diaCorte = cta => new Date(cta.corteMs - 4 * 3_600_000).toISOString().slice(0, 10);
function preguntaCorte(r, ctas, fecha, ctx, historial = false) {
  // Dijo el mismo día del cuadre: antes o después cambia si el saldo baja. Solo se pregunta cuando el servidor puede anotar los dos casos.
  if (historial && r.campos.antes == null && ctas[0]?.corteIso && fecha === diaCorte(ctas[0])) return elige('antes', `«${ctas[0].nombre}» se cuadró ese mismo día, ${fechaCorta(fecha)}. ¿Esto fue antes o después de contar?`, [{ v: false, texto: 'Después del cuadre', detalle: 'baja el saldo' }, { v: true, texto: 'Antes del cuadre', detalle: 'historial: el saldo ya lo incluye' }], { escribe: 'fecha' });
  if (r.frase.fechaDicha || r.campos.fecha) return null;
  const cta = ctas.filter(a => a && Number.isFinite(a.corteMs) && diasEntre(diaCorte(a), ctx.hoy) <= DIAS_CUADRE && diaCorte(a) <= fecha).sort((a, b) => b.corteMs - a.corteMs)[0];
  if (!cta) return null;
  const dia = diaCorte(cta), antes = sumaDias(dia, -1);
  return elige('fecha', `«${cta.nombre}» se cuadró el ${fechaCorta(dia)}. ¿Esto fue antes o después?`, [{ v: fecha, texto: 'Después del cuadre', detalle: `${fecha === ctx.hoy ? 'hoy' : fechaCorta(fecha)} · baja el saldo` }, historial && cta.corteIso ? { pone: { fecha: dia, antes: true }, texto: 'Antes del cuadre', detalle: `historial del ${fechaCorta(dia)}: el saldo ya lo incluye` } : soloServidor(ctx) ? { campo: 'accion', v: 'nada', texto: 'Antes del cuadre', detalle: 'el saldo ya lo incluye: no se anota' } : { v: antes, texto: 'Antes del cuadre', detalle: `${fechaCorta(antes)} · el saldo ya lo incluye` }], { escribe: 'fecha' });
}
// El registro del servidor rechaza siempre un movimiento anterior al último cuadre: no se propone, se explica. Con el registro completo sí se anota.
const soloServidor = ctx => ctx.puede.servidor && !ctx.puede.rama;
const yaDentro = (ctas, fecha, ctx, avisoMs = null) => (soloServidor(ctx) ? ctas.find(a => yaCuadrada(a, fecha, ctx) || (a && Number.isFinite(a.corteMs) && Number.isFinite(avisoMs) && avisoMs <= a.corteMs)) : null) || null;
const textoDentro = (a, que) => `${que} es anterior al último cuadre de ${a.nombre} (${fechaCorta(diaCorte(a))}): ese dinero ya está dentro del saldo que contó. Desde el teléfono no se puede anotar con esa fecha, y no hace falta para que el saldo cuadre.`;

// ---------------- `pwaFinancePendientes`: solo lo que el servidor dijo que ofrece, y solo cuando el libro completo no se puede escribir desde aquí.
const ofrece = (ctx, op) => { const p = ctx.puede.rama ? null : ctx.puede.pendientes; return p && p.operaciones.includes(op) ? p : null; };
const guarda = (ctx, op) => { const p = ofrece(ctx, op); return p?.modo === 'guardado' ? p : null; };
// En ensayo el renglón queda como siempre («no se puede desde aquí») y además se puede probar en el servidor, que no guarda nada.
const enEnsayo = (e, detalle) => ({ ...e, estado: 'no_disponible', etiqueta: 'En ensayo: no se guarda', detalle, prueba: e.preguntas.length ? null : e.plan, plan: null, efectos: [] });
// ¿Cabe como historial? El servidor solo lo admite hasta el día del último cuadre y con el cuadre que usted tenía delante.
const cabeHistorial = (cta, fecha) => !!cta?.corteIso && fecha <= diaCorte(cta);
function preguntaComoGasto(r, cta, fecha, ctx) {
  if (typeof r.campos.comoGasto === 'boolean') return null;
  const sin = ctx.movimientos.filter(m => m.ajuste && m.cuentaId === cta.id && m.fecha >= fecha).reduce((s, m) => s + m.monto, 0), mes = MES_LARGO[Number(fecha.slice(5, 7)) - 1];
  return elige('comoGasto', `¿Lo cuento en los gastos de ${mes}? El saldo no cambia de ninguna forma.`, [{ v: true, texto: `Sí, es un gasto de ${mes}`, detalle: sin ? `ojo: ya hay ${dinero(sin)} en gastos no documentados de sus cuadres` : '' }, { v: false, texto: 'No, solo dejarlo anotado', detalle: 'si ya se contó de otra forma' }]);
}
const MES_LARGO = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
// Los recibos que se cerrarían con ese pago. `clave` ata su «sí» a esos recibos, con esos saldos y ese pago: si algo cambia, se pregunta otra vez.
function cuentaCierre(c, lista, pago, dicho = '') {
  const ks = lista.filter(k => !(c.fuera || []).includes(k.id)), suma = ks.some(k => k.recibo.saldo === null) ? null : ks.reduce((s, k) => s + k.recibo.saldo, 0), dif = suma === null || !pago ? null : pago - suma;
  const otro = ks.length === 1 && c.objetivo !== ks[0].id && otroNombre(dicho, nombreDe(ks[0])) ? dicho : '';
  return { ks, suma, dif, otro, clave: JSON.stringify([pago, ks.map(k => [k.recibo.tipo, k.recibo.id, k.recibo.saldo])]) };
}
const detalleRecibo = k => [k.recibo.saldo === null ? 'sin saldo anotado' : dinero(k.recibo.saldo), k.vence ? `vence ${fechaCorta(k.vence)}` : 'sin fecha', k.oculto ? 'no sale en Compromisos' : ''].filter(Boolean).join(' · ');
function preguntaCierre(c, x, pago, p, nuevo) {
  const n = x.ks.length, muchos = n > p.maximo;
  if (!pago || c.cierre === x.clave && !muchos || (n === 1 && x.dif === 0 && !x.otro)) return null;
  const que = n === 1 ? `el recibo «${x.ks[0].nombre}»` : `los ${n} recibos`;
  const cuentas = x.suma === null ? 'Uno no tiene saldo anotado, así que no se puede comparar con el pago.' : x.dif === 0 ? (n === 1 ? 'Es justo de ese monto.' : 'Suman justo eso.') : `${n === 1 ? 'Es de' : 'Suman'} ${dinero(x.suma)}: el pago es ${dinero(Math.abs(x.dif))} ${x.dif > 0 ? 'más alto' : 'más bajo'}.`;
  return elige('cierre', muchos ? `Son ${n} recibos y con un pago caben ${p.maximo}. Deje fuera los que no pagó.` : `¿Cierro ${que} con ${nuevo ? 'ese único pago' : 'ese pago'} de ${dinero(pago)}? ${cuentas}${x.otro ? ` Ojo: usted dijo «${x.otro}».` : ''}`,
    [...(muchos ? [] : [{ v: x.clave, texto: n === 1 ? 'Sí, cerrarlo' : `Sí, cerrar los ${n}`, detalle: x.suma === null ? 'sin comparar' : x.dif ? `con esa diferencia de ${dinero(Math.abs(x.dif))}` : '' }]),
      ...(n > 1 ? x.ks.map(k => ({ pone: { fuera: [...(c.fuera || []), k.id] }, texto: `Dejar fuera «${k.nombre}»`, detalle: detalleRecibo(k) })) : []),
      nuevo ? { v: 'no', texto: 'No cerrar ninguno', detalle: 'solo anotar el pago' } : { campo: 'accion', v: 'nada', texto: 'No cerrar ninguno' }]);
}
const recibosDe = x => ({ recibos: x.ks.map(k => ({ tipo: k.recibo.tipo, id: k.recibo.id, saldo: k.recibo.saldo, nombre: k.nombre })), aceptaDiferencia: x.dif !== 0 });
const textoRecibos = x => `${x.ks.length === 1 ? 'Cierra' : `Cierra ${x.ks.length} recibos:`} ${x.ks.slice(0, 4).map(k => `«${k.nombre}» (${detalleRecibo(k)})`).join(', ')}${x.ks.length > 4 ? ` y ${x.ks.length - 4} más` : ''}`;
const tomaRecibos = (x, usados) => { for (const k of x.ks) { usados.cerrados.add(k.id); if (Number.isSafeInteger(k.saldo)) usados.abonos.set(k.id, k.saldo); } };
// El servidor respondió «ya hay uno igual»: la respuesta es del dueño, nunca automática.
const preguntaDuplicado = c => (typeof c.duplicado === 'string' ? elige('duplicado', c.duplicado, [{ v: true, texto: 'Sí, es otro distinto' }, { campo: 'accion', v: 'nada', texto: 'No, es el mismo' }]) : null);
const cuentasDePago = ctx => ctx.cuentas.filter(a => a.moneda === 'DOP');
function preguntaCuenta(r, ctx, usadas) {
  if (r.campos.cuentaId && cuentasDePago(ctx).some(a => a.id === r.campos.cuentaId)) return null;
  const dudosas = r.frase.cuentas.length > 1 ? cuentasDePago(ctx).filter(a => r.frase.cuentas.includes(a.id)) : cuentasDePago(ctx);
  return elige('cuentaId', '¿De qué cuenta salió?', dudosas.filter(a => a.id !== usadas).map(a => ({ v: a.id, texto: a.nombre, detalle: verSaldo(a) })));
}
const pesosDe = c => (c.moneda === 'DOP' ? c.montoCentavos : c.pesosCentavos) || 0;
const verSaldo = a => (!Number.isSafeInteger(a.saldo) ? 'saldo por verificar' : a.tipo === 'tarjeta_credito' && a.saldo < 0 ? `debe ${dinero(-a.saldo)}` : dinero(a.saldo));

// Dicho a medias («casi», «¿pagué…?», «fue un error»), varias cosas con un solo monto o un monto que no es exacto.
function preguntaDuda(r) {
  const { frase: f, campos: c } = r, m = dinero(c.montoCentavos, c.moneda);
  if (c.seguro === true || !c.montoCentavos) return null;
  if (f.duda) return elige('seguro', { casi: 'Dijo «casi». ¿Se pagó?', pregunta: 'Lo dijo como pregunta. ¿Se pagó?', error: 'Dijo que fue un error. ¿Se hizo?', quiza: 'No lo dijo seguro. ¿Se hizo?', retracta: 'También dijo que se devolvió, que ya estaba o que no valía. ¿Lo anoto?', corrige: `Parece que después lo corrigió. ¿Se pagaron ${m}?` }[f.duda],
    [{ v: true, texto: 'Sí, así fue' }, ...(c.accion === 'pagar' ? [{ campo: 'accion', v: 'pendiente', texto: 'No, queda pendiente' }] : []), { campo: 'accion', v: 'nada', texto: 'No hacer nada' }]);
  if (f.raro) return elige('seguro', `Dijo algo más: «${f.texto.slice(0, 140)}». ¿Lo anoto como ${mayus(c.concepto) || 'pago'}, ${m}?`, [{ v: true, texto: 'Sí, está bien' }, { campo: 'accion', v: 'nada', texto: 'No hacer nada' }]);
  if (c.montoCentavos !== f.montos[0]?.centavos) return null;                                  // ya lo cambió
  if (f.veces) return elige('seguro', `Dijo ${f.veces} con un solo monto. ¿Cuánto salió en total?`, [{ v: true, texto: `${m} en total` }, { pone: { montoCentavos: c.montoCentavos * f.veces, seguro: true }, texto: dinero(c.montoCentavos * f.veces, c.moneda), detalle: `${f.veces} de ${m}` }]);
  if (f.unidad || f.aprox) return elige('seguro', f.unidad ? 'Ese parece el precio de una sola. ¿Cuánto salió en total?' : 'Dijo un monto aproximado. ¿Cuánto fue exactamente?', [{ v: true, texto: `${m} ${f.unidad ? 'en total' : 'exactos'}` }], { escribe: 'monto' });
  return null;
}

// ---------------- «ya está»: movimientos del libro y lo aplicado desde esta pantalla
function yaEnLibro(r, ctx, usados) {
  const { frase: f, campos: c } = r, fecha = c.fecha || ctx.diaLista || ctx.hoy, tol = f.fechaDicha || c.fecha ? DIAS_IGUAL : DIAS_PARECIDO;
  const salidas = ctx.movimientos.filter(m => !usados.mov.has(m.id) && ['gasto', 'compra', 'comision', 'retiro', 'salida'].includes(m.tipo) || (m.tipo === 'transferencia' && !usados.mov.has(m.id) && ctx.cuentas.some(a => a.id === m.destinoId && a.tipo === 'tarjeta_credito')));
  const lista = [...salidas, ...aplicadosDe(ctx).filter(a => a.tipo === 'gasto' || ctx.cuentas.some(x => x.id === a.destinoId && x.tipo === 'tarjeta_credito')), ...solosDelBanco(ctx).filter(m => !usados.mov.has(m.id))];
  // Un pago en dólares se guarda en pesos: se reconoce por su importe original, por el «(US$20.00)» de su descripción o por los pesos que salieron.
  // Uno repartido entre varias facturas queda en partes: cada una dice de qué pago salió.
  const igualMonto = m => (m.moneda || 'DOP') === c.moneda ? m.monto === c.montoCentavos || esParte(m, c)
    : c.moneda !== 'DOP' && Number.isSafeInteger(c.montoCentavos) && (m.original === c.montoCentavos || (c.moneda === 'USD' && usdEn(m.descripcion).includes(c.montoCentavos)) || (Number.isSafeInteger(c.pesosCentavos) && m.monto === c.pesosCentavos));
  // El mismo nombre con unos pesos que pueden ser esos dólares, sin decir cuántos fueron: se pregunta.
  const quizaMonto = m => c.moneda === 'USD' && c.montoCentavos > 0 && (m.moneda || 'DOP') === 'DOP' && !Number.isSafeInteger(m.original) && !usdEn(m.descripcion).length && m.monto >= c.montoCentavos * TASA_MIN && m.monto <= c.montoCentavos * TASA_MAX;
  // La parte de OTRO pago repartido puede tener el mismo monto: se pregunta, no se da por anotado.
  const deOtroPago = m => /\(parte de RD\$/.test(String(m.descripcion || '')) && !esParte(m, c);
  const cerca = lista.map(m => ({ m, dias: Math.abs(diasEntre(m.fecha, fecha)), nombre: parecido(c.concepto, m.descripcion), comp: 0 })).filter(x => x.dias <= tol);
  if (!c.montoCentavos) return cerca.filter(x => x.nombre >= 2 && x.dias <= DIAS_IGUAL).sort((a, b) => a.dias - b.dias).map(x => ({ ...x, clase: 'dudoso' }));
  return cerca.filter(x => igualMonto(x.m) || (x.nombre >= 2 && x.dias <= DIAS_IGUAL && quizaMonto(x.m))).map(x => ({ ...x, clase: !igualMonto(x.m) ? 'dudoso' : x.dias <= DIAS_IGUAL && !deOtroPago(x.m) && (x.nombre >= 2 || sinNombre(x.m.descripcion) || sinNombre(c.concepto)) ? 'igual' : x.dias <= DIAS_IGUAL || x.nombre >= 2 ? 'dudoso' : null })).filter(x => x.clase)
    .sort((a, b) => (a.clase === 'igual' ? 0 : 1) - (b.clase === 'igual' ? 0 : 1) || b.nombre - a.nombre || a.dias - b.dias);
}
// «(US$20.00)», «(US$ 20.00)» o «(automático, US$20.00 a 62.50, …)»: los dólares que dice la descripción.
const TASA_MIN = 40, TASA_MAX = 90;   // pesos por dólar entre los que un importe «puede ser» ese; solo sirve para preguntar
const usdEn = t => [...String(t || '').matchAll(/US\$ ?(\d[\d,]*(?:\.\d{1,2})?)/gi)].map(m => leeNumero(m[1])).filter(Number.isSafeInteger);
// El servidor anota un cargo de Bancos con el identificador «banco-…» del aviso: es el mismo pago, no otro.
const idDeCargo = id => 'banco-' + String(id).replace(/^bm-/, '');
const esElMismo = (a, id) => a.id === id || (!!a.cargo && idDeCargo(a.cargo) === id);
const aplicadosDe = ctx => (ctx.aplicados || []).filter(a => !ctx.movimientos.some(m => esElMismo(a, m.id)) && !(ctx.anulados || []).some(id => esElMismo(a, id))).map(a => ({ ...a, tipo: a.tipo || 'gasto', descripcion: a.concepto, local: true }));
// Lo que el banco registró solo y el libro del teléfono todavía no trae también cuenta como anotado.
const solosDelBanco = ctx => (ctx.banco?.confirmados || []).filter(b => b.signo < 0 && !ctx.movimientos.some(m => m.id === b.id) && !(ctx.anulados || []).includes(b.id));
// «No es el mismo» vale para los parecidos que el dueño tenía delante, no para uno que aparezca después.
export const parecidosDe = (r, ctx) => (r.campos.accion === 'pagar' ? yaEnLibro(r, ctx, { mov: new Set() }) : r.campos.accion === 'trasladar' ? pasesIguales(r, ctx, { mov: new Set() }) : []).map(x => String(x.m.id));
const sinVistos = (c, l) => (c.igual !== 'otro' ? l : Array.isArray(c.vistos) ? l.filter(x => !c.vistos.includes(String(x.m.id))) : []);
const parteDe = cent => `(parte de ${dinero(cent)})`;
const esParte = (m, c) => c.moneda === 'DOP' && Number.isSafeInteger(c.montoCentavos) && String(m.descripcion || '').includes(parteDe(c.montoCentavos));
const textoMov = m => `${m.descripcion || 'Movimiento sin descripción'} · ${dinero(m.monto, m.moneda)} · ${fechaCorta(m.fecha)}`;

const preguntaMedias = (b, que) => elige('bancoVisto', `En Bancos hay un aviso de ${dinero(b.monto, b.moneda)}${b.comercio ? ` de «${b.comercio}»` : ''} a medio confirmar (${fechaCorta(b.fecha)}). ¿Es este mismo ${que}?`, [{ campo: 'accion', v: 'nada', texto: 'Sí: lo termino en Bancos', detalle: 'aquí no se anota' }, { v: 'otra', texto: `No, es otro ${que}` }]);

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
  const sinLibro = ctx.desde && fecha < ctx.desde && c.igual !== 'otro' ? elige('igual', `El libro del ${fechaCorta(fecha)} no está cargado en el teléfono. ¿Seguro que ese pago no está anotado?`, [{ v: 'otro', texto: 'No está: anotarlo' }, { campo: 'accion', v: 'nada', texto: 'Ya estaba: no hacer nada' }]) : null;
  if (sinLibro) preguntas.push(sinLibro);

  // «No debo nada de…»: se cierra con UN pago; nunca uno por recibo.
  const deuda = f.sinDeuda && c.objetivo !== 'suelto' ? evaluaSinDeuda(r, ctx, usados, base) : null;
  if (deuda?.estado) return deuda;

  // 1) ¿Ya está en el libro?
  const iguales = sinVistos(c, yaEnLibro(r, ctx, usados));
  const clave = `${plano(concepto)}|${c.montoCentavos}|${c.moneda}|${fecha}`;
  const elegido = c.igual && c.igual !== 'otro' ? iguales.find(x => x.m.id === c.igual) || { m: ctx.movimientos.find(m => m.id === c.igual) } : null;
  const seguro = elegido?.m ? elegido : iguales.find(x => x.clase === 'igual');
  if (seguro?.m) {
    usados.mov.add(seguro.m.id);
    if (seguro.clase === 'igual' && !c.igual) usados.textos.push(clave);   // el segundo renglón igual se pregunta: puede ser otro pago o el mismo dicho dos veces
    const repartido = esParte(seguro.m, c);
    // Repartido: todas sus partes son este mismo pago. Si no suman lo que se pagó, quedó a medias y se dice.
    const partes = repartido ? ctx.movimientos.filter(m => m.fecha === seguro.m.fecha && esParte(m, c)) : [];
    for (const m of partes) usados.mov.add(m.id);
    const anotado = partes.reduce((s, m) => s + m.monto, 0);
    if (partes.length && anotado < c.montoCentavos) return { ...base, preguntas: [], estado: 'ya_esta', detalle: `Quedó a medias en el libro: ${dinero(anotado)} de ${dinero(c.montoCentavos)}. Falta anotar ${dinero(c.montoCentavos - anotado)}.`, avisos: [...f.avisos, 'Termínelo con «Reintentar» en el teléfono donde lo empezó. Si ya no está ahí, anote solo lo que falta.'] };
    const suelto = (ctx.banco?.pendientes || []).find(b => b.signo < 0 && b.monto === (repartido ? c.montoCentavos : seguro.m.monto) && b.moneda === (seguro.m.moneda || 'DOP') && Math.abs(diasEntre(b.fecha, seguro.m.fecha)) <= DIAS_BANCO);
    return { ...base, preguntas: [], avisos: [...f.avisos, ...(suelto ? [`En Bancos hay un cargo igual sin confirmar (${fechaCorta(suelto.fecha)}): confírmelo allí como «Ya está registrado».`] : []), ...(deuda?.quedan ? [guarda(ctx, 'cierra_recibos') ? deuda.quedan : `${deuda.quedan} ${CERRAR_ALLA}`] : [])], estado: 'ya_esta', detalle: `${seguro.m.enDuda ? 'Hay uno igual sin confirmar en esta lista: resuélvalo primero' : seguro.m.local ? 'Lo aplicó desde esta pantalla' : seguro.m.automatico ? 'Lo registró solo el banco' : 'Ya está en el libro'}: ${textoMov(seguro.m)}.`, puedeOtro: true };
  }

  // 2) ¿A cuál compromiso corresponde? (se sabe antes de mirar el banco, porque el nombre ayuda a reconocer el cargo)
  const cand = ctx.compromisos.map(k => ({ k, puntos: puntos(k, concepto, ctx) })).filter(x => x.puntos > 0).sort((a, b) => b.puntos - a.puntos || String(a.k.vence || '9').localeCompare(String(b.k.vence || '9')));
  let top = mejores(cand);
  // «El compromiso, 4,200»: sin nombre propio, solo se sugiere si hay uno y solo uno por ese monto.
  const porMonto = !cand.length && sinNombre(concepto) && c.montoCentavos && c.moneda === 'DOP' ? ctx.compromisos.filter(k => k.monto === c.montoCentavos) : [];
  if (top.length > 1 && c.montoCentavos) { const m = top.filter(x => x.k.monto === c.montoCentavos); if (m.length === 1) top = m; }
  let obj = c.objetivo && c.objetivo !== 'suelto' ? ctx.compromisos.find(k => k.id === c.objetivo) || null : null;
  // Lo que se debe y si el pago lo pasa: una sola cuenta para todo lo que sigue.
  const debe = k => k.saldo - (usados.abonos.get(k.id) || 0);   // descontando lo que esta misma lista ya le abona
  const sobra = k => c.montoCentavos - debe(k);
  // Con el registro del servidor las facturas no se marcan pagadas: no hay nada que repartir.
  const parte = k => ctx.puede.rama && c.moneda === 'DOP' && !!c.montoCentavos && Number.isSafeInteger(k.saldo) && !k.tarjetaCuentaId && debe(k) > 0;
  const grupo = top.length > 1 && top.every(x => parte(x.k)) ? top.map(x => x.k) : [], suma = grupo.reduce((s, k) => s + debe(k), 0);
  const pasa = k => c.montoCentavos && c.moneda === 'DOP' && k && Number.isSafeInteger(k.saldo) && c.montoCentavos > debe(k);
  const abre = grupo.length > 1 && c.montoCentavos >= suma, excede = top.length === 1 && parte(top[0].k) && pasa(top[0].k);
  // Un pago para varios recibos se anota entero y no se reparte solo. Si alcanza para saldarlos o se pasa, se pregunta.
  // Si el servidor los puede cerrar con ese mismo pago, se ofrecen todos juntos. A lo que él llama gasto no se le busca recibo.
  const cierra = c.cierre === 'no' || c.objetivo === 'suelto' || (!c.objetivo && esGasto(f)) ? null : guarda(ctx, 'cierra_recibos');
  const juntos = cierra && (c.objetivo === 'cierre' || (!c.objetivo && (deuda || (f.varias === true && cand.length > 0)))) ? recibosCerrables(concepto, ctx, usados) : [];
  const varios = !juntos.length && !c.objetivo && (deuda?.varios === true || (f.varias === true && cand.length > 0 && !abre && !excede));
  const suelto = c.objetivo === 'suelto' || (!c.objetivo && esGasto(f)) || varios || juntos.length > 0;   // lo que el dueño llama gasto no se enlaza ni se pregunta
  const sugerido = suelto ? null : top.length === 1 ? top[0].k : null;

  // 3) ¿Hay un cargo del banco esperando confirmación?
  const texto = [concepto, sugerido && nombreDe(sugerido), ...juntos.map(nombreDe)].filter(Boolean).join(' ');
  const esCargo = b => !usados.banco.has(b.id) && b.signo < 0 && b.tipo !== 'retiro' && c.montoCentavos && b.monto === c.montoCentavos && b.moneda === c.moneda && Math.abs(diasEntre(b.fecha, fecha)) <= DIAS_BANCO;
  const cargos = (ctx.banco?.pendientes || []).filter(b => esCargo(b) && (!b.estado || b.estado === 'pendiente'))
    .map(b => ({ b, puntos: parecido(texto, b.comercio) })).sort((x, y) => y.puntos - x.puntos);
  let cargo = null;
  // Un cargo ya tomado por otro renglón (o en camino) no se puede usar dos veces: se vuelve a preguntar.
  if (String(c.banco || '').startsWith('b:')) cargo = (ctx.banco?.pendientes || []).find(b => 'b:' + b.id === c.banco && !usados.banco.has(b.id)) || null;
  if (!cargo && c.banco !== 'no' && cargos.length) {
    // La cuenta que él dijo manda: un cargo de otra cuenta se pregunta. Sin comercio, solo es claro en esa misma cuenta y con un día de diferencia.
    const dichas = c.cuentaId ? [c.cuentaId] : f.cuentas, enOtra = b => !!b.cuentaId && dichas.length > 0 && !dichas.includes(b.cuentaId);
    const claros = cargos.filter(x => !enOtra(x.b) && (x.puntos >= 2 || (sinNombre(x.b.comercio) && dichas.includes(x.b.cuentaId) && Math.abs(diasEntre(x.b.fecha, fecha)) <= 1)));
    const cuentaN = id => ctx.cuentas.find(a => a.id === id)?.nombre || 'otra cuenta';
    if (claros.length === 1) cargo = claros[0].b;
    else preguntas.push(elige('banco', cargos.length === 1 && enOtra(cargos[0].b) ? `Hay un cargo del mismo monto en ${cuentaN(cargos[0].b.cuentaId)}, pero usted dijo ${dichas.map(cuentaN).join(' o ')}. ¿Es este pago?` : cargos.length === 1 ? 'El banco tiene un cargo del mismo monto sin confirmar. ¿Es este pago?' : 'El banco tiene varios cargos del mismo monto. ¿Cuál es?', [...cargos.slice(0, 5).map(x => ({ v: 'b:' + x.b.id, texto: `${x.b.comercio || 'Cargo sin comercio'} · ${fechaCorta(x.b.fecha)}`, detalle: x.b.cuentaNombre || ctx.cuentas.find(a => a.id === x.b.cuentaId)?.nombre || '' })), { v: 'no', texto: 'No, es otro pago' }]));
  }

  const retirado = !cargo && c.montoCentavos ? (ctx.banco?.pendientes || []).find(b => b.tipo === 'retiro' && b.monto === c.montoCentavos && b.moneda === c.moneda && Math.abs(diasEntre(b.fecha, fecha)) <= DIAS_BANCO) : null;
  if (retirado) avisos.push(`El banco tiene un retiro por ese monto sin confirmar (${fechaCorta(retirado.fecha)}). Si pagó con ese efectivo, el pago sale del efectivo y el retiro es un pase aparte.`);
  // Lo que Bancos ya advierte de ese cargo se dice aquí también, antes de confirmarlo.
  if (cargo?.alertas?.length && c.bancoVisto !== cargo.id) preguntas.push(elige('bancoVisto', `${cargo.alertas.join(' ')} ¿Lo confirmo como este pago?`, [{ v: cargo.id, texto: 'Sí, es este pago' }, { v: 'no', campo: 'banco', texto: 'No, es otro pago' }, { campo: 'accion', v: 'nada', texto: 'No hacer nada' }]));
  // El mismo comercio con un cargo en la otra moneda: anotarlo aquí y confirmarlo allá sería el mismo gasto dos veces.
  const otra = cargo || c.bancoVisto === 'otra' ? null : (ctx.banco?.pendientes || []).find(b => b.signo < 0 && !usados.banco.has(b.id) && b.moneda !== c.moneda && Math.abs(diasEntre(b.fecha, fecha)) <= DIAS_BANCO && parecido(texto, b.comercio) >= 2);
  // Una confirmación cortada a medias en Bancos se termina allá: con otro identificador aquí serían dos gastos.
  const aMedias = cargo || c.bancoVisto === 'otra' ? null : (ctx.banco?.pendientes || []).find(b => b.estado === 'confirmando' && esCargo(b));
  if (aMedias) preguntas.push(preguntaMedias(aMedias, 'pago'));
  else if (otra) preguntas.push(elige('bancoVisto', `El banco tiene un cargo de «${otra.comercio}» por ${dinero(otra.monto, otra.moneda)} sin confirmar (${fechaCorta(otra.fecha)}). ¿Es este mismo pago?`, [{ campo: 'accion', v: 'nada', texto: 'Sí: lo confirmo en Bancos', detalle: 'aquí no se anota' }, { v: 'otra', texto: 'No, es otro pago' }]));

  // 4) Parecidos que no alcanzan para decir «ya está»: se preguntan antes de crear otro.
  if (!cargo && !preguntas.length && iguales.length) preguntas.push(elige('igual', 'Hay un pago parecido en el libro. ¿Es el mismo?', [...iguales.slice(0, 3).map(x => ({ v: x.m.id, texto: `Sí: ${x.m.descripcion || 'sin descripción'}`, detalle: `${dinero(x.m.monto, x.m.moneda)} · ${fechaCorta(x.m.fecha)}` })), { v: 'otro', texto: 'No, es otro pago' }]));
  // Repetido en la misma lista (pasa al dictar).
  // El mismo monto dicho otra vez sin decir de qué («eso», «lo pagué») tampoco se guarda aparte sin preguntar.
  const enPesos = c.moneda === 'DOP' ? c.montoCentavos : c.pesosCentavos, gemelo = enPesos ? usados.pagos.find(p => p.pesos === enPesos && (sinNombre(p.concepto) || sinNombre(concepto)) && (p.fecha === fecha || !p.dicha || !(f.fechaDicha || c.fecha))) : null;
  if (enPesos) usados.pagos.push({ pesos: enPesos, concepto, fecha, dicha: !!(f.fechaDicha || c.fecha) });
  if ((usados.textos.includes(clave) || gemelo) && c.igual !== 'otro' && c.montoCentavos && !preguntas.length) preguntas.push(elige('igual', 'Lo dijo dos veces en la lista. ¿Son dos pagos?', [{ v: 'otro', texto: 'Sí, son dos pagos' }, { campo: 'accion', v: 'nada', texto: 'No, se repitió' }]));
  usados.textos.push(clave);

  const duda = preguntaDuda(r); if (duda) preguntas.push(duda);

  // Monto
  const monto = preguntaMonto(r, Number.isSafeInteger(f.montoDelPase) ? [{ v: f.montoDelPase, texto: `${dinero(f.montoDelPase)}`, detalle: 'lo mismo que pasó de una cuenta a otra' }] : sugerido && Number.isSafeInteger(obj?.monto ?? sugerido.monto) && c.moneda === 'DOP' ? [{ v: (obj || sugerido).monto, texto: `${dinero((obj || sugerido).monto)} (lo que debe «${(obj || sugerido).nombre}»)` }] : []);
  if (monto) preguntas.push(monto);

  // Un pago recurrente de este teléfono se da por pagado cuando el asiento trae sus palabras: con reconocerlo basta.
  const mensual = !obj && !suelto && !cand.length && c.objetivo !== 'reparto' ? mejores(ctx.recurrentes.filter(k => !k.pausado).map(k => ({ k, puntos: parecido(concepto, nombreDe(k)) }))).filter(x => x.puntos >= 3) : [];
  const fijo = mensual.length === 1 ? mensual[0].k : null;
  if (fijo) avisos.push(`Es su pago recurrente «${fijo.nombre}»${Number.isSafeInteger(fijo.monto) && fijo.moneda === c.moneda && c.montoCentavos && fijo.monto !== c.montoCentavos ? `, que suele ser de ${dinero(fijo.monto, fijo.moneda)}` : ''}.`);
  // ¿Se está pagando una tarjeta? Sus compras ya se contaron: es un pase hacia la tarjeta, no un gasto nuevo.
  const plasticos = ctx.cuentas.filter(a => a.tipo === 'tarjeta_credito' && a.moneda === 'DOP');
  const paga = !obj?.tarjetaCuentaId && !suelto && plasticos.length && (cargo?.tipo === 'pago_tarjeta' || (!obj && !cand.length && !/\btarjetas? (?:de|para) (?!credito)/.test(plano(concepto)) && (/\btarjetas?\b/.test(plano(concepto)) || cuentasDe(plano(concepto).split(/[^a-z0-9]+/), plasticos).length))) ? plasticos : [];
  if (paga.length && !paga.some(a => a.id === c.destinoId)) preguntas.push(elige('destinoId', 'Pagar una tarjeta no es un gasto nuevo: baja su deuda. ¿Cuál se pagó?', [...paga.map(a => ({ v: a.id, texto: a.nombre, detalle: verSaldo(a) })), { campo: 'objetivo', v: 'suelto', texto: 'No es una tarjeta', detalle: 'gasto suelto' }]));
  // El reparto elegido vale solo para esas facturas, con esos saldos y ese pago. Si algo cambió, se vuelve a preguntar.
  let partes = null;
  if (c.objetivo === 'reparto' && !paga.length) {
    const fs = (c.reparto?.ids || []).map(id => ctx.compromisos.find(k => k.id === id)), total = fs.every(k => k && parte(k)) ? fs.reduce((s, k) => s + debe(k), 0) : null;
    if (fs.length > 1 && total !== null && total === c.reparto.suma && c.reparto.monto === c.montoCentavos && total <= c.montoCentavos) partes = fs.map(k => ({ obj: k, pesos: debe(k) }));
    else avisos.push('Cambió el pago o lo que se debe: elija otra vez cómo anotarlo.');
  }
  if (!obj && !partes && !suelto && !fijo && !paga.length) {
    // Solo se da por hecho si el nombre coincide y el monto no lo contradice. Otro monto (abono, otra factura) se pregunta.
    const cuadra = k => !c.montoCentavos || !Number.isSafeInteger(k.monto) || [k.monto, debe(k)].includes(c.montoCentavos) || (top[0].puntos >= 3 && (k.variable || c.moneda !== 'DOP'));
    const aclara = f.noSuelto || (f.quizaSuelto && cand.length > 0);   // dijo que NO es un gasto, o no se sabe si «eso fue un gasto» lo alcanza
    const ajeno = !!sugerido && otroNombre(concepto, nombreDe(sugerido));
    if (sugerido && !aclara && !ajeno && ((!pasa(sugerido) && cuadra(sugerido)) || (f.sinDeuda && pasa(sugerido) && !parte(sugerido)))) obj = sugerido;   // «no debo nada»: ese pago lo cierra
    else {
      const lista = (cand.length ? cand.map(x => x.k) : porMonto.length === 1 ? porMonto : []).slice(0, 5);
      const que = grupo.every(k => k.origen === 'factura') ? 'facturas' : 'pendientes', resto = c.montoCentavos - suma;
      const junto = abre ? [{ pone: { objetivo: 'reparto', reparto: { ids: grupo.map(k => k.id), monto: c.montoCentavos, suma } }, texto: `Saldar ${grupo.length === 2 ? 'los dos' : `los ${grupo.length}`} pendientes${resto ? ` y dejar ${dinero(resto)} aparte` : ''}`, detalle: grupo.map(k => `${k.nombre}: ${dinero(debe(k))}`).join(' · ') + (resto ? ' · aparte: gasto sin factura' : '') }] : [];
      const espera = abre && resto || sugerido && pasa(sugerido) ? [{ campo: 'accion', v: 'nada', texto: 'No anotarlo todavía', detalle: 'falta registrar otra factura' }] : f.noSuelto ? [{ campo: 'accion', v: 'nada', texto: 'No hacer nada' }] : [];
      const solo = k => k === sugerido && pasa(k) && parte(k) ? opcionesSobra(k, true) : null;
      const motivo = f.noSuelto ? 'Dijo que no es un gasto. ¿A qué corresponde?' : aclara ? 'Dijo «fue un gasto» después de varios pagos. ¿Este también?' : abre ? (resto ? `Pagó ${dinero(c.montoCentavos)} y ${grupo.length} ${que} suman ${dinero(suma)}: sobran ${dinero(resto)}. ¿Cómo lo anoto?` : `${grupo.length} ${que} suman justo ese monto. ¿Cómo lo anoto?`) : ajeno ? `Lo más parecido es «${sugerido.nombre}», pero usted dijo «${concepto}». ¿Es ese?` : sugerido && pasa(sugerido) ? `Son ${dinero(c.montoCentavos - debe(sugerido))} más de lo que debe «${sugerido.nombre}». ¿Cómo lo anoto?` : top.length > 1 ? 'Coincide con varios compromisos. ¿Cuál se pagó?' : sugerido ? `«${sugerido.nombre}» debe ${dinero(debe(sugerido))} y usted dijo ${dinero(c.montoCentavos)}. ¿Es un abono?` : porMonto.length === 1 ? 'No dijo qué pago es, pero hay un compromiso por ese monto. ¿Es ese?' : 'No hay un compromiso con ese nombre. ¿Cómo lo anoto?';
      const todos = cierra && top.length > 1 ? recibosCerrables(concepto, ctx, usados) : [];
      preguntas.push(elige('objetivo', motivo, [...junto, ...(todos.length > 1 ? [{ v: 'cierre', texto: `Todos: cerrar los ${todos.length} con este pago`, detalle: `suman ${todos.some(k => k.recibo.saldo === null) ? 'un total sin verificar' : dinero(todos.reduce((s, k) => s + k.recibo.saldo, 0))}` }] : []), ...lista.flatMap(k => solo(k) || ({ v: k.id, texto: `${k === sugerido && Number.isSafeInteger(k.saldo) && c.moneda === 'DOP' && c.montoCentavos && c.montoCentavos < debe(k) ? 'Abono a' : 'Pago de'} «${k.nombre}»`, detalle: detalleCompromiso(k) })), { v: 'suelto', texto: 'Gasto suelto', detalle: 'sin compromiso' }, ...espera]));
    }
  }
  // Eligió una sola y pagó más de lo que debe: lo que sobra no se mete en esa factura sin preguntar.
  if (obj && !paga.length && parte(obj) && sobra(obj) > 0) {
    if (c.sobrante === 'aparte') { partes = [{ obj, pesos: debe(obj) }]; obj = null; }
    else if (c.sobrante !== 'todo' && !preguntas.length) preguntas.push(elige('sobrante', `Son ${dinero(sobra(obj))} más de lo que debe «${obj.nombre}». ¿Qué hago con lo que sobra?`, opcionesSobra(obj)));
  }
  if (partes) {
    for (const x of partes) usados.abonos.set(x.obj.id, (usados.abonos.get(x.obj.id) || 0) + x.pesos);
    const resto = c.montoCentavos - partes.reduce((s, x) => s + x.pesos, 0);
    if (resto > 0) partes.push({ obj: null, pesos: resto });
    avisos.push(`En el libro quedan ${partes.length} gastos que suman ${dinero(c.montoCentavos)}. Sale una sola vez de la cuenta.`);
  }
  if (varios) avisos.push(avisoVarios(recibosAbiertos(concepto, ctx)));
  if (suelto && !varios && !juntos.length && cand.length) avisos.push(`Se anota como gasto suelto: ${cand.slice(0, 2).map(x => `«${x.k.nombre}»`).join(' y ')} de Compromisos no se toca.${cand.slice(0, 2).some(x => Number.isSafeInteger(x.k.monto) && pesosDe(c) >= x.k.monto * 0.7) ? ' Ojo: esa pantalla puede dejar de mostrarlo si ve un gasto parecido en nombre y monto; la deuda sigue guardada y sin pagar.' : ''}`);
  if (suelto && c.montoCentavos && sinNombre(concepto)) avisos.push('No dijo qué fue: póngale un nombre en «Cambiar» para reconocerlo después.');
  const tarjeta = obj?.tarjetaCuentaId || (paga.length && paga.some(a => a.id === c.destinoId) ? c.destinoId : null);
  // Un recibo solo se cierra con lo que lo cubre; un abono deja el recibo abierto y se anota como hasta ahora.
  const enPesosPago = pesosDe(c), solo = cierra && obj?.recibo && !tarjeta && enPesosPago && !usados.cerrados.has(obj.id) && (obj.recibo.saldo === null || enPesosPago >= obj.recibo.saldo) ? [obj] : [];
  const cierre = juntos.length || solo.length ? cuentaCierre(c, juntos.length ? juntos : solo, enPesosPago, juntos.length ? concepto : '') : null;
  if (cierre) { const q = preguntaCierre(c, cierre, enPesosPago, cierra, true); if (q) preguntas.push(q); tomaRecibos(cierre, usados); }
  if (obj && !cierre && Number.isSafeInteger(obj.saldo) && c.moneda === 'DOP' && c.montoCentavos) {
    const queda = debe(obj) - c.montoCentavos;
    if (queda > 0) avisos.push(`Es un abono: a «${obj.nombre}» le quedarían ${dinero(queda)}.`);
    else if (queda < 0 && (c.sobrante === 'todo' || !parte(obj))) avisos.push(`Es más de lo que debe «${obj.nombre}» (${dinero(debe(obj))}): se anota completo y la diferencia, ${dinero(-queda)}, no se reparte a ninguna otra factura.`);
    usados.abonos.set(obj.id, (usados.abonos.get(obj.id) || 0) + c.montoCentavos);
  }
  if (obj && !ctx.puede.rama && !tarjeta && !cierre) avisos.push(`Se registra el gasto, pero «${obj.nombre}» NO se marca pagado desde el teléfono: hágalo en la Caja o el panel.`);

  if (diasEntre(fecha, ctx.hoy) > 60) avisos.push('Es de hace más de dos meses: revise la fecha.');

  // Dólares: los pesos que salieron los escribe el dueño; no se inventa una tasa.
  let pesos = c.moneda === 'DOP' ? c.montoCentavos : c.pesosCentavos;
  if (c.moneda !== 'DOP' && !Number.isSafeInteger(c.pesosCentavos)) preguntas.push(elige('pesosCentavos', `¿Cuántos pesos salieron por ${dinero(c.montoCentavos, c.moneda)}?`, [], { escribe: 'pesos' }));

  // El recurrente se reconoce por sus palabras: si el nombre no las lleva, se añade una.
  const seña = fijo?.palabras?.length && !fijo.palabras.some(w => plano(fijo.nombre).includes(plano(w))) ? ` · ${fijo.palabras[0]}` : '';
  const desc = (obj ? `Pago ${obj.nombre}` : fijo ? `Pago ${fijo.nombre}${seña}` : tarjeta ? `Pago ${ctx.cuentas.find(a => a.id === tarjeta).nombre}` : concepto || cargo?.comercio || 'Gasto') + (c.moneda !== 'DOP' && c.montoCentavos ? ` (${dinero(c.montoCentavos, c.moneda)})` : '');
  const categoriaId = c.categoriaId || obj?.categoriaId || ctx.categoriaDe?.(`${concepto} ${obj?.nombre || ''}`) || ctx.categoriaOtros || '';
  const nota = [concepto, f.beneficiario && !plano(concepto).includes(plano(f.beneficiario)) ? f.beneficiario : ''].filter(Boolean).join(' · ');
  const descripcion = (obj && nota && parecido(nota, obj.nombre) < 3 ? `${desc} · ${nota}` : desc).slice(0, 180);

  const reparto = partes && { partes: partes.map(x => ({ ...x, categoriaId: c.categoriaId || x.obj?.categoriaId || categoriaId, descripcion: `${(x.obj ? `Pago ${x.obj.nombre}` : `${mayus(concepto) || 'Gasto'} sin factura`).slice(0, 140)} ${parteDe(c.montoCentavos)}` })) };
  const enPartes = partes && partes.map(x => `${x.obj ? `«${x.obj.nombre}»` : 'sin factura'} ${dinero(x.pesos)}`).join(' · ');

  // Con recibos que cerrar o antes del cuadre, el pago va por `pwaFinancePendientes`; el resto, por el registro de siempre.
  const dup = preguntaDuplicado(c); if (dup) preguntas.push(dup);
  const cierraDesc = juntos.length ? `Pago ${concepto || 'de recibos'}${cierre.ks.length > 1 ? ` · ${cierre.ks.length} recibos` : ''}`.slice(0, 180) : descripcion;
  const porPendientes = (cta, dia, historial, delBanco) => {
    const igualEn = l => l.some(m => m.cuentaId === cta?.id && m.fecha === dia && m.monto === pesos), repetidoAqui = igualEn(usados.nuevos);
    usados.nuevos.push({ cuentaId: cta?.id, fecha: dia, monto: pesos });
    return { tipo: cierre ? 'cierre' : 'historial', modo: historial ? 'nuevo_historial' : 'nuevo', cuentaId: cta?.id, pesos, montoCentavos: c.montoCentavos, moneda: c.moneda, fecha: dia, descripcion: cierraDesc, categoriaId, cargo: delBanco || null,
      // «No es el mismo» o dos renglones distintos de esta lista ya contestaron lo del parecido; si el parecido no estaba a la vista, el servidor pregunta.
      confirmaDuplicado: c.duplicado === true || repetidoAqui || (c.igual === 'otro' && igualEn(ctx.movimientos.filter(m => m.tipo === 'gasto'))),
      ...(historial ? { cuadreVisto: cta.corteIso, cuentaComoGasto: c.comoGasto } : {}), ...(cierre ? recibosDe(cierre) : {}) };
  };
  const comoHistorial = (cta, dia, delBanco, explica) => {
    const q = preguntaComoGasto(r, cta, dia, ctx); if (q) preguntas.push(q);
    if (!f.fechaDicha && dia === diaCorte(cta)) avisos.push(`Queda con la fecha del cuadre, ${fechaCorta(dia)}: si fue otro día, corríjala en «Cambiar».`);
    const e = { ...base, detalle: `Historial del ${fechaCorta(dia)}, de antes del último cuadre de ${cta.nombre} (${fechaCorta(diaCorte(cta))}): se anota y el saldo no se mueve.${cierre ? ` ${textoRecibos(cierre)}.` : ''}${delBanco ? ' El cargo de Bancos queda como «Ya está registrado».' : ''}`, plan: porPendientes(cta, dia, true, delBanco) };
    return guarda(ctx, 'anota_historial') ? e : enEnsayo({ ...e, avisos: [...f.avisos] }, explica);   // los avisos son de lo que se anotaría
  };
  const historialDe = (cta, dia) => (!tarjeta && !partes && ofrece(ctx, 'anota_historial') && cabeHistorial(cta, dia) ? cta : null);

  // --- cargo del banco: la cuenta es la enlazada a ese banco; el dinero no se descuenta dos veces.
  if (cargo) {
    usados.banco.add(cargo.id);
    const cta = ctx.cuentas.find(a => a.id === cargo.cuentaId) || null;
    if (!cta) { const q = preguntaCuenta(r, ctx); if (q) preguntas.push({ ...q, texto: 'La cuenta del banco no está enlazada. ¿De qué cuenta salió?' }); }
    const dentro = yaDentro([cta || ctx.cuentas.find(a => a.id === c.cuentaId), ctx.cuentas.find(a => a.id === tarjeta)].filter(Boolean), cargo.fecha, ctx, cargo.recibidoMs);
    if (dentro) {
      const explica = `${textoDentro(dentro, `El cargo del banco del ${fechaCorta(cargo.fecha)}`)} En Bancos, márquelo «Ya está registrado».`, h = historialDe(cta || ctx.cuentas.find(a => a.id === c.cuentaId), cargo.fecha);
      return h ? comoHistorial(h, cargo.fecha, cargo, explica) : { ...base, preguntas: [], estado: 'no_disponible', detalle: explica };
    }
    if (cta && c.cuentaId && cta.id !== c.cuentaId) avisos.push(`Sale de ${cta.nombre}, como dice el banco.`);
    const cuentaId = cta?.id || c.cuentaId, reciente = ctx.puede.servidor && !ctx.puede.rama;
    return { ...base, detalle: `Confirma el cargo del banco «${cargo.comercio || 'sin comercio'}» del ${fechaCorta(cargo.fecha)}${obj ? ` como pago de «${obj.nombre}»` : enPartes ? `, repartido: ${enPartes}` : ''}.${cierre ? ` ${textoRecibos(cierre)}.` : ''}`, efectos: efectosPago(ctx.cuentas.find(a => a.id === cuentaId), tarjeta, pesos, cargo.fecha, ctx, avisos),
      plan: { tipo: 'banco', via: reciente ? 'servidor' : 'rama', cargo, cuentaId, pesos, montoCentavos: c.montoCentavos, moneda: c.moneda, fecha: cargo.fecha, descripcion: cierraDesc, categoriaId, obj, tarjeta, ...reparto, ...(cierre ? recibosDe(cierre) : {}) } };
  }
  const q = preguntaCuenta(r, ctx, tarjeta); if (q) preguntas.push(q);
  const cta = ctx.cuentas.find(a => a.id === c.cuentaId);
  const dentro = yaDentro([cta, ctx.cuentas.find(a => a.id === tarjeta)].filter(Boolean), fecha, ctx), anotable = !!guarda(ctx, 'anota_historial') && !tarjeta;
  if (anotable && c.antes === true && cabeHistorial(cta, fecha)) return comoHistorial(cta, fecha, null, '');
  if (dentro) {
    const explica = textoDentro(dentro, `El pago del ${fechaCorta(fecha)}`), h = historialDe(cta, fecha);
    return h ? comoHistorial(h, fecha, null, explica) : { ...base, preguntas: [], avisos: [...f.avisos], estado: 'no_disponible', detalle: explica };
  }
  const corte = preguntaCorte(r, [cta], fecha, ctx, anotable); if (corte) preguntas.push(corte);
  if (tarjeta && cta && cta.id === tarjeta) preguntas.push(elige('cuentaId', 'La tarjeta no se paga con ella misma. ¿De qué cuenta salió?', cuentasDePago(ctx).filter(a => a.id !== tarjeta).map(a => ({ v: a.id, texto: a.nombre, detalle: verSaldo(a) }))));
  if (cierre) return { ...base, detalle: [`${textoRecibos(cierre)} con un solo pago`, cta ? `desde ${cta.nombre}` : '', fechaCorta(fecha)].filter(Boolean).join(' · ') + '.', efectos: efectosPago(cta, null, pesos, fecha, ctx, avisos, !f.fechaDicha || c.antes === false), plan: porPendientes(cta, fecha, false, null) };
  return { ...base, detalle: [enPartes ? 'Pago repartido' : obj ? `Pago de «${obj.nombre}»` : fijo ? `Pago recurrente «${fijo.nombre}»` : tarjeta ? 'Pago de la tarjeta, no es un gasto nuevo' : suelto ? 'Gasto suelto' : 'Falta decir a qué corresponde', cta ? `desde ${cta.nombre}` : '', fechaCorta(fecha)].filter(Boolean).join(' · ') + (enPartes ? `. Partes: ${enPartes}.` : ''),
    efectos: efectosPago(cta, tarjeta, pesos, fecha, ctx, avisos, !f.fechaDicha || c.antes === false),
    plan: { tipo: 'pago', cuentaId: cta?.id, pesos, montoCentavos: c.montoCentavos, moneda: c.moneda, fecha, descripcion, categoriaId, obj, tarjeta, ...reparto } };
}
const opcionesSobra = (k, conObjetivo = false) => { const o = conObjetivo ? { objetivo: k.id } : {}; return [{ pone: { ...o, sobrante: 'aparte' }, texto: `Saldar «${k.nombre}» y dejar lo que sobra aparte`, detalle: 'lo demás queda como gasto sin factura' }, { pone: { ...o, sobrante: 'todo' }, texto: `Todo es de «${k.nombre}»`, detalle: 'salió más caro: mora o recargo' }]; };
// ---------------- «no debo nada de luz, ya la pagué por el banco»
// Un movimiento solo puede enlazarse a UN recibo (`obligacionId`): cerrar varios es anotar varias partes, y eso solo se hace si el dueño lo elige.
// Por eso: se busca ese pago, no se crea uno por recibo, no se reparte, y se dice qué recibos siguen abiertos.
// Si alguno se llama como lo dijo, los que solo comparten una palabra son de otro.
const suyos = (concepto, l) => { const p = l.filter(k => !otroNombre(concepto, nombreDe(k))); return p.length ? p : l; };
const recibosAbiertos = (concepto, ctx) => suyos(concepto, ctx.compromisos.filter(k => k.origen !== 'planificado' && !k.tarjetaCuentaId && puntos(k, concepto, ctx) >= 2)).sort((a, b) => String(a.vence || '9').localeCompare(String(b.vence || '9')));
// Para cerrarlos hacen falta todos los que siguen abiertos en el libro, también los que «Compromisos» esconde por parecerse a un pago.
const recibosCerrables = (concepto, ctx, usados) => suyos(concepto, [...ctx.compromisos, ...(ctx.ocultos || [])].filter(k => k.recibo && !usados.cerrados.has(k.id) && puntos(k, concepto, ctx) >= 2)).sort((a, b) => String(a.vence || '9').localeCompare(String(b.vence || '9')));
const textoAbiertos = l => (!l.length ? '' : `${l.length === 1 ? 'Sigue abierto' : `Siguen abiertos ${l.length} recibos:`} ${l.slice(0, 4).map(k => `«${k.nombre}» (${detalleCompromiso(k)})`).join(', ')}${l.length > 4 ? ` y ${l.length - 4} más` : ''}.`);
const avisoVarios = l => `Se anota UN solo pago por el total, sin repartirlo. ${textoAbiertos(l)} Un pago solo se puede enlazar a un recibo (elíjalo en «Cambiar»); los demás se marcan pagados en la Caja o el panel.`;
const CERRAR_ALLA = 'Desde aquí no se pueden cerrar con un pago ya anotado: márquelos pagados en la Caja o el panel.';
function evaluaSinDeuda(r, ctx, usados, base) {
  const { frase: f, campos: c } = r, concepto = c.concepto || '', hoy = ctx.hoy;
  if (!concepto) return { ...base, titulo: 'No debe nada', estado: 'elegir', detalle: `«${f.texto}»`, preguntas: [elige('concepto', '¿De qué no debe nada?', [], { escribe: 'concepto' })] };
  let quedan;
  const abiertos = recibosAbiertos(concepto, ctx), p = esGasto(f) ? null : ofrece(ctx, 'cierra_recibos'), cerrables = p ? recibosCerrables(concepto, p.modo === 'guardado' ? ctx : { ...ctx, ocultos: [] }, usados) : [];
  quedan = textoAbiertos([...cerrables, ...abiertos.filter(k => !cerrables.includes(k))]);   // también los que «Compromisos» esconde
  const nombres = [concepto, ...abiertos.map(nombreDe), ...cerrables.map(nombreDe)].join(' '), reciente = x => diasEntre(x.fecha, hoy) >= 0 && diasEntre(x.fecha, hoy) <= DIAS_SERVICIO && parecido(nombres, x.descripcion ?? x.comercio) >= 2;
  const conMonto = Number.isSafeInteger(c.montoCentavos);
  const libro = [...ctx.movimientos, ...aplicadosDe(ctx), ...solosDelBanco(ctx)].filter(m => ['gasto', 'compra'].includes(m.tipo || 'gasto') && !m.enDuda && !usados.mov.has(m.id) && (!conMonto || m.monto === c.montoCentavos));
  const elegido = c.igual && c.igual !== 'otro' ? libro.find(x => String(x.id) === c.igual) || null : null;
  // Es «ese pago» sin preguntar solo si cuadra con la fecha y la cuenta que dijo; sin fecha, si es de hace poco. Lo demás se pregunta, y con
  // una fecha dicha ni se mira lo que quede lejos: es el del mes pasado. Uno sin nombre («Transferencia») se ofrece, no se da por hecho.
  const dias = x => (c.fecha ? Math.abs(diasEntre(x.fecha, c.fecha)) : diasEntre(x.fecha, hoy)), cerca = x => dias(x) >= 0 && dias(x) <= (c.fecha ? DIAS_IGUAL : DIAS_PARECIDO);
  const claro = x => reciente(x) && cerca(x) && !(c.cuentaId && x.cuentaId && x.cuentaId !== c.cuentaId), anonimo = x => conMonto && cerrables.length > 0 && cerca(x) && sinNombre(x.descripcion);
  const parecidos = c.igual === 'otro' ? [] : libro.filter(x => x === elegido || anonimo(x) || (reciente(x) && !(conMonto && c.fecha && dias(x) > DIAS_PARECIDO))).sort((a, b) => (conMonto && c.fecha ? dias(a) - dias(b) : 0) || b.fecha.localeCompare(a.fecha));
  // Un pago cierra recibos una sola vez, y solo un gasto del libro puede cerrarlos.
  const usado = x => x.enlazado === true || (ctx.pagosUsados || []).includes(String(x.id)), libres = parecidos.filter(x => !usado(x) && (x.tipo || 'gasto') === 'gasto' && (x.moneda || 'DOP') === 'DOP' && !/^operation-cash-/.test(String(x.id))), hechos = cerrables.length ? libres : parecidos;
  const ocupado = cerrables.length && conMonto && !libres.some(claro) ? parecidos.find(x => !libres.includes(x) && (x === elegido || claro(x))) : null;
  if (ocupado) return { ...base, estado: 'no_disponible', detalle: `${usado(ocupado) ? `Ese pago ya está enlazado a otro recibo: ${textoMov(ocupado)}. Un pago no se usa dos veces.` : `Ese pago ya está anotado: ${textoMov(ocupado)}. Desde aquí no se puede usar para cerrar recibos: márquelos pagados en la Caja o el panel.`} ${quedan}`.trim(), puedeOtro: true };
  // Con el mismo monto es ese pago. Sin monto solo se parece el nombre: se ofrece, no se da por hecho.
  const m = hechos.includes(elegido) ? elegido : (conMonto ? hechos.find(claro) : !(abiertos.length + cerrables.length) ? hechos[0] : null) || null;
  const deFecha = base.preguntas.filter(q => q.campo === 'fecha');   // «el día 35»: la fecha se aclara aunque el pago ya esté
  if (!m && conMonto && hechos.length) return { ...base, estado: 'elegir', detalle: quedan || `No encontré nada abierto con el nombre «${concepto}».`, avisos: [...f.avisos],
    preguntas: [...deFecha, elige('igual', 'Hay un pago por ese monto en el libro. ¿Es el que usted dice?', [...hechos.slice(0, 3).map(x => ({ v: String(x.id), texto: `Sí: ${x.descripcion || 'sin descripción'}`, detalle: `${dinero(x.monto, x.moneda)} · ${fechaCorta(x.fecha)}` })), { v: 'otro', texto: 'No, es otro pago' }])] };
  if (m) {
    usados.mov.add(m.id);
    if (cerrables.length) {
      const x = cuentaCierre(c, cerrables, m.monto, concepto), q = preguntaCierre(c, x, m.monto, p, false), otros = abiertos.filter(k => !k.recibo);
      // Lo dicho a medias («creo que», «me lo devolvieron», «como 600») se pregunta igual que cuando el pago es nuevo.
      const duda = preguntaDuda(r) || (f.noSuelto && c.seguro !== true ? elige('seguro', `También dijo que no es un gasto. ¿Cierro ${x.ks.length === 1 ? 'ese recibo' : 'esos recibos'} con ese pago?`, [{ v: true, texto: 'Sí, así es' }, { campo: 'accion', v: 'nada', texto: 'No hacer nada' }]) : null);
      const preguntas = [...deFecha, duda, q].filter(Boolean);
      tomaRecibos(x, usados);
      const e = { ...base, preguntas, avisos: [...f.avisos, ...(otros.length ? [`Estos no se cierran desde aquí (préstamos, pagos que se repiten o saldos de proveedor): ${otros.slice(0, 4).map(k => `«${k.nombre}»`).join(', ')}.`] : [])], monto: { centavos: m.monto, moneda: 'DOP' }, efectos: [], detalle: `Ese pago ya está anotado: ${textoMov(m)}. No se crea otro gasto. ${textoRecibos(x)} con ese pago.`, puedeOtro: true,
        plan: { tipo: 'cierre', modo: 'existente', movimientoId: String(m.id), pesos: m.monto, moneda: 'DOP', ...recibosDe(x) } };
      return guarda(ctx, 'cierra_recibos') ? { ...e, estado: preguntas.length ? 'elegir' : 'listo' } : enEnsayo(e, `Ese pago ya está anotado: ${textoMov(m)}. No se crea otro gasto. ${quedan} ${CERRAR_ALLA}`);
    }
    if (!abiertos.length) return { ...base, estado: 'ya_esta', detalle: `No encontré nada abierto con el nombre «${concepto}». El último pago parecido: ${textoMov(m)}.`, puedeOtro: true };
    return { ...base, estado: 'no_disponible', detalle: `Ese pago ya está anotado: ${textoMov(m)}. No se crea otro gasto. ${quedan} ${CERRAR_ALLA}`, puedeOtro: true };
  }
  if (!abiertos.length && !cerrables.length && !f.pagoDicho && !conMonto) return { ...base, estado: 'ya_esta', detalle: `No encontré nada abierto con el nombre «${concepto}»: no hay nada que cerrar.` };
  // El pago puede estar entre los cargos del banco por confirmar: se ofrece, no se adivina.
  const cargos = conMonto ? [] : (ctx.banco?.pendientes || []).filter(b => b.signo < 0 && b.tipo !== 'retiro' && (!b.estado || b.estado === 'pendiente') && !usados.banco.has(b.id) && reciente(b)).slice(0, 4).map(b => ({ pone: { montoCentavos: b.monto, moneda: b.moneda, fecha: b.fecha, banco: 'b:' + b.id }, texto: `${dinero(b.monto, b.moneda)} · ${b.comercio || 'cargo del banco'}`, detalle: `cargo del banco del ${fechaCorta(b.fecha)}` }));
  if (!conMonto) return { ...base, estado: 'elegir', detalle: `${quedan || `No encontré nada abierto con el nombre «${concepto}».`} Para cerrar hace falta ese pago.`.trim(), avisos: [...f.avisos],
    preguntas: [elige('montoCentavos', '¿De cuánto fue ese pago? Se anota una sola vez.', [...hechos.slice(0, 3).map(x => ({ campo: 'igual', v: String(x.id), texto: `Ya está anotado: ${x.descripcion || 'sin descripción'}`, detalle: `${dinero(x.monto, x.moneda)} · ${fechaCorta(x.fecha)}` })), ...cargos, ...(abiertos.length === 1 && Number.isSafeInteger(abiertos[0].monto) ? [{ v: abiertos[0].monto, texto: dinero(abiertos[0].monto), detalle: 'lo que dice el recibo' }] : []), { campo: 'accion', v: 'nada', texto: 'No anotar ningún pago' }], { escribe: 'monto' })] };
  return { varios: abiertos.length > 1, quedan };
}

// ---------------- pase entre cuentas propias: un solo movimiento que baja una y sube la otra; nunca un gasto
function pasesIguales(r, ctx, usados) {
  const { frase: f, campos: c } = r, fecha = c.fecha || ctx.diaLista || ctx.hoy, tol = f.fechaDicha || c.fecha ? DIAS_IGUAL : DIAS_PARECIDO, dest = destinoDe(r, ctx);
  if (!c.montoCentavos) return [];
  return [...ctx.movimientos, ...aplicadosDe(ctx)].filter(m => m.tipo === 'transferencia' && !usados.mov.has(m.id) && m.monto === c.montoCentavos && Math.abs(diasEntre(m.fecha, fecha)) <= tol
    && (!c.cuentaId || !m.cuentaId || m.cuentaId === c.cuentaId) && (!dest || !m.destinoId || m.destinoId === dest)).map(m => ({ m, dias: Math.abs(diasEntre(m.fecha, fecha)), clase: Math.abs(diasEntre(m.fecha, fecha)) <= DIAS_IGUAL ? 'igual' : 'dudoso' })).sort((a, b) => a.dias - b.dias);
}
// Un retiro del banco entra al efectivo: si solo hay una cuenta de efectivo, es esa.
function destinoDe(r, ctx) {
  if (r.campos.destinoId) return r.campos.destinoId;
  const d = r.frase.destinos || [], ef = ctx.cuentas.filter(a => a.tipo === 'efectivo' && a.moneda === 'DOP');
  return d.length === 1 ? d[0] : !d.length && r.frase.retiro && ef.length === 1 && ef[0].id !== r.campos.cuentaId ? ef[0].id : null;
}
function evaluaTraslado(r, ctx, usados) {
  const { frase: f, campos: c } = r, avisos = [...f.avisos], preguntas = [], fecha = c.fecha || ctx.diaLista || ctx.hoy, base = { titulo: 'Pase entre cuentas', avisos, preguntas };
  if (!ctx.puede.rama && !ctx.puede.servidor) return { ...base, estado: 'no_disponible', detalle: 'Desde este teléfono no se pueden pasar fondos ahora mismo.' };
  if (c.moneda !== 'DOP') return { ...base, estado: 'no_disponible', detalle: 'Desde aquí solo se pasan pesos entre cuentas en pesos.' };
  const pool = cuentasDePago(ctx), destId = destinoDe(r, ctx), ori = pool.find(a => a.id === c.cuentaId) || null, dest = pool.find(a => a.id === destId) || null;
  const iguales = sinVistos(c, pasesIguales(r, ctx, usados)), ya = iguales.find(x => c.igual ? String(x.m.id) === c.igual : x.clase === 'igual');
  if (ya && ori && dest) { usados.mov.add(ya.m.id); return { ...base, estado: 'ya_esta', detalle: `${ya.m.local ? 'Lo aplicó desde esta pantalla' : 'Ya está en el libro'}: ${textoMov(ya.m)}.`, puedeOtro: true }; }
  if (iguales.length && ori && dest) preguntas.push(elige('igual', 'Hay un pase igual en el libro. ¿Es el mismo?', [...iguales.slice(0, 3).map(x => ({ v: String(x.m.id), texto: `Sí: ${x.m.descripcion || 'pase entre cuentas'}`, detalle: `${dinero(x.m.monto)} · ${fechaCorta(x.m.fecha)}` })), { v: 'otro', texto: 'No, es otro pase' }]));
  if (!f.fechaDicha && !c.fecha) avisos.push(`No dijo la fecha: se usa ${fecha === ctx.hoy ? 'hoy' : 'el día de la lista'}, ${fechaCorta(fecha)}.`);
  if (f.fechaDicha && !f.fecha && !c.fecha || fecha > ctx.hoy) preguntas.push(elige('fecha', '¿Qué día se pasó?', [{ v: ctx.hoy, texto: 'Hoy' }, { v: sumaDias(ctx.hoy, -1), texto: 'Ayer' }], { escribe: 'fecha' }));
  const clave = `pase|${c.montoCentavos}|${c.cuentaId}|${destId}|${fecha}`;
  if (c.montoCentavos && usados.textos.includes(clave) && c.seguro !== true) preguntas.push(elige('seguro', 'Lo dijo dos veces en la lista. ¿Son dos pases?', [{ v: true, texto: 'Sí, son dos' }, { campo: 'accion', v: 'nada', texto: 'No, se repitió' }]));
  usados.textos.push(clave);
  const duda = preguntaDuda(r); if (duda && !preguntas.some(q => q.campo === 'seguro')) preguntas.push(duda);
  const m = preguntaMonto(r); if (m) preguntas.push(m);
  const opc = (otro, ids) => pool.filter(a => a.id !== otro && (!ids?.length || ids.includes(a.id))).map(a => ({ v: a.id, texto: a.nombre, detalle: verSaldo(a) }));
  if (!ori) preguntas.push(elige('cuentaId', '¿De qué cuenta salió?', opc(destId, f.cuentas)));
  if (!dest) preguntas.push(elige('destinoId', '¿A qué cuenta entró?', opc(c.cuentaId, f.destinos)));
  else if (ori && dest.id === ori.id) preguntas.push(elige('destinoId', 'Salió y entró en la misma cuenta. ¿A cuál entró?', opc(ori.id)));
  if (dest && !c.destinoId && !f.destinos?.length) avisos.push(`Se toma que entró a «${dest.nombre}», su única cuenta de efectivo.`);
  if (c.concepto) avisos.push(`Aquí solo se anota el pase. Si de ahí pagó «${c.concepto}», dígalo en otro renglón: será un gasto aparte.`);
  // Si el banco ya avisó de ese dinero, se confirma ese aviso como pase: anotarlo aparte lo contaría dos veces.
  const avisosBanco = (ctx.banco?.pendientes || []).filter(b => !usados.banco.has(b.id) && (!b.estado || b.estado === 'pendiente') && !b.venta && b.moneda === 'DOP' && b.monto === c.montoCentavos && Math.abs(diasEntre(b.fecha, fecha)) <= DIAS_BANCO && ori && dest && b.cuentaId === (b.signo < 0 ? ori.id : dest.id));
  let cargo = String(c.banco || '').startsWith('b:') ? avisosBanco.find(b => 'b:' + b.id === c.banco) || null : null;
  if (!cargo && c.banco !== 'no' && avisosBanco.length) {
    if (avisosBanco.length === 1 && avisosBanco[0].traslado && !avisosBanco[0].alertas?.length) cargo = avisosBanco[0];
    else preguntas.push(elige('banco', 'El banco tiene un aviso por ese monto sin confirmar. ¿Es este pase?', [...avisosBanco.slice(0, 4).map(b => ({ v: 'b:' + b.id, texto: `${b.comercio || (b.signo < 0 ? 'Salida' : 'Entrada')} · ${fechaCorta(b.fecha)}`, detalle: (b.alertas || []).join(' ') || b.cuentaNombre || '' })), { v: 'no', texto: 'No, es otra cosa' }]));
  }
  if (!cargo) { const q = preguntaCorte(r, [ori, dest], fecha, ctx); if (q) preguntas.push(q); }
  const aMedias = cargo || c.bancoVisto === 'otra' ? null : (ctx.banco?.pendientes || []).find(b => b.estado === 'confirmando' && !usados.banco.has(b.id) && b.moneda === 'DOP' && b.monto === c.montoCentavos && Math.abs(diasEntre(b.fecha, fecha)) <= DIAS_BANCO && ori && dest && b.cuentaId === (b.signo < 0 ? ori.id : dest.id));
  if (aMedias) preguntas.push(preguntaMedias(aMedias, 'pase'));
  if (cargo) usados.banco.add(cargo.id);
  const dentro = yaDentro([ori, dest].filter(Boolean), cargo?.fecha || fecha, ctx, cargo?.recibidoMs);
  if (dentro && c.montoCentavos) return { ...base, preguntas: [], avisos: [...f.avisos], estado: 'no_disponible', yaDentro: true, detalle: `${textoDentro(dentro, `El pase del ${fechaCorta(cargo?.fecha || fecha)}`)}${cargo ? ' En Bancos, márquelo «Ya está registrado».' : ''}` };
  const dia = cargo?.fecha || fecha, titulo = ori && dest ? `De ${ori.nombre} a ${dest.nombre}` : base.titulo;
  return { ...base, titulo, detalle: `${cargo ? `Confirma el aviso del banco del ${fechaCorta(cargo.fecha)} como pase` : `Pase del ${fechaCorta(dia)}`}: baja una cuenta y sube la otra. No es un gasto.`, efectos: ori && dest && ori.id !== dest.id ? efectosPago(ori, dest.id, c.montoCentavos, dia, ctx, avisos, !cargo && !f.fechaDicha) : [],
    plan: { tipo: cargo ? 'banco' : 'traslado', via: cargo && ctx.puede.servidor && !ctx.puede.rama ? 'servidor' : 'rama', cargo, cuentaId: ori?.id, pesos: c.montoCentavos, montoCentavos: c.montoCentavos, moneda: 'DOP', fecha: dia, descripcion: ori && dest ? `Pase de ${ori.nombre} a ${dest.nombre}`.slice(0, 180) : 'Pase entre cuentas', categoriaId: '', obj: null, tarjeta: dest?.id } };
}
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
  const rep0 = usados.textos.includes(clavePendiente('pendiente', c)), rep = repetido('pendiente', r, usados); if (rep) preguntas.push(rep);
  else if ((f.raro || f.retracta) && c.seguro !== true && c.concepto) preguntas.push(elige('seguro', `Dijo algo más: «${f.texto.slice(0, 140)}». ¿Dejo pendiente ${mayus(c.concepto)}?`, [{ v: true, texto: 'Sí, queda pendiente' }, { campo: 'accion', v: 'nada', texto: 'No hacer nada' }]));
  else if (f.error && c.seguro !== true) preguntas.push(elige('seguro', 'Dijo que fue un error. ¿Lo dejo pendiente?', [{ v: true, texto: 'Sí, queda pendiente' }, { campo: 'accion', v: 'nada', texto: 'No hacer nada' }]));
  const pagado = c.concepto ? ctx.movimientos.filter(m => m.tipo === 'gasto' && diasEntre(m.fecha, ctx.hoy) <= 10 && diasEntre(m.fecha, ctx.hoy) >= 0 && parecido(c.concepto, m.descripcion) >= 2)[0] : null;
  if (pagado) avisos.push(`Hay un pago parecido de hace poco: ${textoMov(pagado)}. ¿Seguro que falta?`);
  const p = ofrece(ctx, 'crea_pendiente'), noAqui = 'Desde el teléfono todavía no se pueden crear pendientes: agréguelo en la Caja o el panel.';
  if (!ctx.puede.rama && !p) return { ...base, estado: 'no_disponible', detalle: noAqui };
  const dup = preguntaDuplicado(c); if (dup) preguntas.push(dup);
  if (!c.concepto) preguntas.push(elige('concepto', '¿Qué queda pendiente?', [], { escribe: 'concepto' }));
  if (c.moneda !== 'DOP' && c.montoCentavos) { if (!Number.isSafeInteger(c.pesosCentavos)) preguntas.push(elige('pesosCentavos', `Los pendientes se guardan en pesos. ¿Cuánto son ${dinero(c.montoCentavos, c.moneda)}?`, [], { escribe: 'pesos' })); }
  const m = preguntaMonto(r, ultimoCargo(c.concepto, ctx)); if (m) preguntas.push(m);
  if (!c.fecha) preguntas.push(elige('fecha', '¿Para qué fecha?', [{ v: finMes(ctx.hoy), texto: `Fin de mes (${fechaCorta(finMes(ctx.hoy))})` }, { v: sumaDias(ctx.hoy, 7), texto: `En una semana (${fechaCorta(sumaDias(ctx.hoy, 7))})` }], { escribe: 'fecha' }));
  else if (c.fecha < ctx.hoy) avisos.push(`Queda como vencido: esa fecha ya pasó (${fechaCorta(c.fecha)}).`);
  const pesos = c.moneda === 'DOP' ? c.montoCentavos : c.pesosCentavos;
  if (p) {
    const usd = c.moneda !== 'DOP' && c.montoCentavos ? ` (${dinero(c.montoCentavos, c.moneda)})` : '';
    const e = { ...base, detalle: `Queda en Compromisos${c.fecha ? ` · vence ${fechaCorta(c.fecha)}` : ''}. No mueve dinero.`, plan: { tipo: 'pendiente', via: 'pendientes', concepto: `${mayus(c.concepto)}${usd}`, pesos, fecha: c.fecha,
      confirmaDuplicado: c.duplicado === true || (c.igual === 'otro' && ctx.compromisos.some(k => k.saldo === pesos && k.vence === c.fecha)) || (c.seguro === true && !!rep0) } };
    return guarda(ctx, 'crea_pendiente') ? e : enEnsayo(e, noAqui);
  }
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

const clavePendiente = (que, c) => `${que}|${plano(c.concepto)}|${c.montoCentavos}|${c.moneda}|${que === 'pendiente' ? c.fecha : ''}`;
// Lo que él llama gasto no toca un compromiso, aunque no haya dicho si ya se pagó.
const esGasto = f => f.suelto === true || f.llamaGasto === true;
// El mismo pendiente o recurrente dicho dos veces en la lista: no se crean dos sin preguntar.
function repetido(que, r, usados) {
  const c = r.campos, clave = clavePendiente(que, c), ya = !!c.concepto && usados.textos.includes(clave);
  usados.textos.push(clave);
  return ya && c.seguro !== true ? elige('seguro', 'Lo dijo dos veces en la lista. ¿Son dos distintos?', [{ v: true, texto: 'Sí, son dos' }, { campo: 'accion', v: 'nada', texto: 'No, se repitió' }]) : null;
}

// ---------------- recurrentes
function evaluaCrear(r, ctx, usados) {
  const { frase: f, campos: c } = r, avisos = [...f.avisos], preguntas = [], base = { titulo: tituloDe(c), avisos, preguntas };
  const ya = mejores(ctx.recurrentes.map(k => ({ k, puntos: parecido(c.concepto, nombreDe(k)) }))).filter(x => x.puntos >= 3)[0]?.k;
  const otroMonto = ya && c.montoCentavos && Number.isSafeInteger(ya.monto) && (ya.monto !== c.montoCentavos || ya.moneda !== c.moneda);
  if (otroMonto && c.igual !== 'otro') { preguntas.push(elige('igual', `Ya hay «${ya.nombre}» por ${dinero(ya.monto, ya.moneda)}. ¿Agrego otro por ${dinero(c.montoCentavos, c.moneda)}?`, [{ v: 'otro', texto: 'Sí, agregarlo' }, { campo: 'accion', v: 'nada', texto: 'No hacer nada' }])); }
  else if (ya && c.igual !== 'otro') return { ...base, estado: 'ya_esta', detalle: `Ya está en Pagos recurrentes: «${ya.nombre}» · ${dinero(ya.monto, ya.moneda)}${ya.pausado ? ' · en pausa' : ''}.`, puedeOtro: true };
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
  const cand = todos.map(t => ({ ...t, puntos: c.concepto ? (t.local ? parecido(c.concepto, nombreDe(t.k)) : puntos(t.k, c.concepto, ctx)) : 0 }));
  let top = mejores(cand);
  // Dijo un monto y el de ese nombre es otro: no se toca sin que lo elija.
  const mismo = t => !c.montoCentavos || !Number.isSafeInteger(t.k.monto) || t.k.monto === c.montoCentavos, exactos = c.montoCentavos ? top.filter(t => t.k.monto === c.montoCentavos) : [];
  if (op === 'quitar' && exactos.length === 1) top = exactos;
  let el = c.objetivo ? todos.find(t => t.id === c.objetivo) || null : top.length === 1 && (op !== 'quitar' || mismo(top[0])) ? top[0] : null;
  if (!el) {
    if (!todos.length) return { ...base, estado: 'ya_esta', detalle: `No hay pagos recurrentes que ${verbo}.` };
    const lista = top.length ? top : todos;
    preguntas.push(elige('objetivo', top.length > 1 ? `Hay varios parecidos. ¿Cuál quiere ${verbo}?` : top.length ? `«${top[0].nombre}» no es de ${dinero(c.montoCentavos, c.moneda)}. ¿Cuál quiere ${verbo}?` : `No encontré «${c.concepto || 'ese pago'}». ¿Cuál quiere ${verbo}?`, [...lista.slice(0, 8).map(t => ({ v: t.id, texto: t.nombre, detalle: t.detalle })), { campo: 'accion', v: 'nada', texto: 'Ninguno: no hacer nada' }]));
    return { ...base, detalle: 'Elija antes de seguir.' };
  }
  const titulo = el.nombre;
  if (f.condicion && c.seguro !== true) preguntas.push(elige('seguro', `Dijo «${f.texto.slice(0, 140)}». Aquí el cambio se hace ahora mismo. ¿Quiere ${verbo} «${el.nombre}» ya?`, [{ v: true, texto: 'Sí, ahora' }, { campo: 'accion', v: 'nada', texto: 'No: lo hago después' }]));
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
  const m = c.montoCentavos === null ? elige('montoCentavos', '¿Cuánto tiene?', [], { escribe: 'monto' }) : null;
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
  if (ctx.enDuda?.includes(cta.id)) return { ...base, titulo: `Cuadrar ${cta.nombre}`, estado: 'no_disponible', etiqueta: 'Espera', detalle: `Hay algo «Sin confirmar» en ${cta.nombre}: resuélvalo primero. Si se cuadra antes, ese dinero se restaría dos veces.` };
  const otro = usados.cuadres.get(cta.id);
  if (otro !== undefined && c.seguro !== true) { preguntas.push(elige('seguro', `Ya dijo que ${cta.nombre} tiene ${dinero(otro)}. ¿Cuál saldo vale?`, [{ v: true, texto: `Este: ${dinero(c.montoCentavos)}` }, { campo: 'accion', v: 'nada', texto: `El otro: ${dinero(otro)}` }])); return { ...base, titulo: `Cuadrar ${cta.nombre}`, detalle: 'Hay dos saldos para la misma cuenta.' }; }
  // Un cuadre no se deshace: lo negativo, lo aproximado y lo dicho con algo más se confirman antes.
  const v = c.montoCentavos, dicho = v === (f.suma ?? f.montos[0]?.centavos) || f.raro;
  if (c.confirmado !== true && dicho && (f.negativo || f.raro || f.aprox || f.duda)) {
    preguntas.push(f.negativo && !f.raro && !f.aprox && !f.duda
      ? elige('confirmado', `Dijo que ${cta.nombre} está en negativo. ¿Tiene ${dinero(v)}?`, [{ v: true, texto: `Sí: ${dinero(v)}`, detalle: 'está sobregirada' }, { pone: { montoCentavos: -v, confirmado: true }, texto: `No: tiene ${dinero(-v)}`, detalle: 'a favor' }, { campo: 'accion', v: 'nada', texto: 'No hacer nada' }])
      : elige('confirmado', f.raro || f.duda ? `Dijo «${f.texto.slice(0, 140)}». ¿${cta.nombre} tiene ahora ${dinero(v)} exactos?` : `Dijo un monto aproximado. ¿${cta.nombre} tiene exactamente ${dinero(v)}?`, [{ v: true, texto: `Sí, tiene ${dinero(v)}` }, { campo: 'accion', v: 'nada', texto: 'No hacer nada' }], { escribe: 'monto' }));
    return { ...base, titulo: `Cuadrar ${cta.nombre}`, detalle: 'Para cuadrar hace falta el saldo exacto de ahora mismo.' };
  }
  usados.cuadres.set(cta.id, c.montoCentavos);
  avisos.push(`Es UN solo ajuste de ${dinero(Math.abs(c.montoCentavos - antes))} ${c.montoCentavos > antes ? 'a favor' : 'en contra'} por lo que quedó sin anotar. No crea gastos ni entradas.`);
  // Un pase que no se pudo anotar aquí: si se cuadra sin anotarlo, el ajuste lo tapa como si fuera gasto. Los que falta resolver no se preguntan aquí: su propio renglón pregunta y el cuadre espera.
  const pase = c.pases === true ? null : usados.pases.find(p => { const ids = [p.campos.cuentaId, p.campos.destinoId, ...p.frase.cuentas, ...(p.frase.destinos || [])].filter(Boolean); return !ids.length || ids.includes(cta.id) || cta.tipo === 'efectivo'; });
  if (pase) preguntas.push(elige('pases', `Dijo «${pase.frase.texto}» y ese pase no se puede anotar desde aquí. Regístrelo antes como Transferencia: si no, este cuadre lo cuenta como diferencia. ¿Ya está anotado?`, [{ v: true, texto: 'Sí, ya está anotado' }, { campo: 'accion', v: 'nada', texto: 'No: dejar el cuadre para después' }]));
  // Decisión del dueño: lo que falte en el efectivo se anota en UN solo ajuste, sin inventar gastos. Una vez hecho, los demás son cuadres corrientes.
  const deCambio = cta.tipo === 'efectivo' && !cta.esCaja && !cta.turno && c.montoCentavos < antes && (c.rotulo ? c.rotulo === 'cambio' : (f.sinCaja || !cta.recibeVentas) && !ctx.cambioHecho && !usados.cambio);
  if (deCambio) usados.cambio = true;
  const pagos = usados.salidas.get(cta.id);
  avisos.push('Un cuadre no se deshace: si se equivoca, se corrige con otro cuadre.');
  return { ...base, titulo: `Cuadrar ${cta.nombre}`, detalle: `De ${dinero(antes)} a ${dinero(c.montoCentavos)} (${dif(antes)}).${pagos ? ` Va al final, después de ${pagos.n === 1 ? (pagos.pases ? 'su pase' : 'su pago') : `sus ${pagos.n} pagos${pagos.pases ? ' y pases' : ''}`} de esta lista (${dinero(pagos.centavos)}), que no se ${pagos.n === 1 ? 'resta' : 'restan'} de lo contado.` : ''}${deCambio ? ` Se anota como «${ROTULO_CAMBIO}».` : ''}`, efectos: [{ cuentaId: cta.id, objetivo: c.montoCentavos, antes }],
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
// Orden para aplicar: historial (lleva el cuadre que usted ve: tiene que ir antes de cualquier cuadre nuevo), pagos, cierres, cargos del banco,
// recurrentes, pendientes y al final los cuadres.
const PESO = { historial: 0, traslado: 0, pago: 0, cierre: 1, banco: 1, recurrente: 2, compromiso_quitar: 2, pendiente: 3, cuadre: 4 };
export const ordenAplicar = evs => evs.filter(e => e.estado === 'listo' && e.plan).sort((a, b) => PESO[a.plan.tipo] - PESO[b.plan.tipo]);

// ============================================================ envío: los MISMOS cuerpos que ya usan Registrar, Compromisos, Bancos y Recurrentes
/* Devuelve los pasos con su requestId fijo. Se guardan tal cual antes de enviar: el reintento manda exactamente lo mismo.
   { via:'pendientes', operacion, campos } · { via:'libro', accion, entidad, datos } · { via:'banco', datos } · { via:'recurrente', op, … } · { via:'compromiso_quitar', id } */
export function pasosDe(plan, ctx, rid) {
  const pesos = plan.pesos;
  const enlaceDe = obj => (obj && ctx.puede.rama ? { obligacionId: obj.enlace?.obligacionId || null, compromisoId: obj.enlace?.compromisoId || null, recurrenteId: obj.enlace?.recurrenteId || null } : {}), enlace = enlaceDe(plan.obj);
  // Repartido: un gasto por factura, cada uno con su identificador fijo; juntos suman exactamente lo que salió.
  const gastos = () => (plan.partes ? plan.partes.map((x, i) => { const id = i ? `${rid}-p${i + 1}` : rid; return { via: 'libro', accion: 'fin.movement.create', entidad: id, datos: { cuentaId: plan.cuentaId, tipo: 'gasto', montoCentavos: x.pesos, categoriaId: x.categoriaId, descripcion: x.descripcion, fecha: plan.fecha, requestId: id, ...enlaceDe(x.obj) } }; }) : [plan.tarjeta
    ? { via: 'libro', accion: 'fin.transfer.create', entidad: rid, datos: { cuentaOrigenId: plan.cuentaId, cuentaDestinoId: plan.tarjeta, montoCentavos: pesos, comisionCentavos: 0, descripcion: plan.descripcion, fecha: plan.fecha, requestId: rid, ...(ctx.puede.rama && plan.obj?.enlace?.compromisoId ? { compromisoId: plan.obj.enlace.compromisoId } : {}) } }
    : { via: 'libro', accion: 'fin.movement.create', entidad: rid, datos: { cuentaId: plan.cuentaId, tipo: 'gasto', montoCentavos: pesos, categoriaId: plan.categoriaId, descripcion: plan.descripcion, fecha: plan.fecha, requestId: rid, ...enlace } }]);
  if (plan.tipo === 'pago' || plan.tipo === 'traslado') return gastos();
  // Cuerpos exactos de `pwaFinancePendientes` (la acción y la sucursal las pone data-source.js).
  const recibos = () => plan.recibos.map(k => ({ tipo: k.tipo, id: k.id, saldoVistoCentavos: k.saldo }));
  const cierra = (requestId, pago) => ({ via: 'pendientes', operacion: 'cierra_recibos', campos: { requestId, recibos: recibos(), pago, nota: '', aceptaDiferencia: plan.aceptaDiferencia } });
  const yaRegistrado = () => ({ via: 'banco', datos: { id: plan.cargo.id, modo: 'ya_registrado', tipo: null, cuentaId: null, cuentaDestinoId: null, categoriaId: null, descripcion: plan.descripcion, fecha: null, montoCentavos: null } });
  if (plan.tipo === 'cierre' && plan.modo === 'existente') return [cierra(rid, { modo: 'existente', movimientoId: plan.movimientoId, montoVistoCentavos: pesos })];
  if (plan.tipo === 'cierre' || plan.tipo === 'historial') {
    const gasto = { cuentaId: plan.cuentaId, montoCentavos: pesos, categoriaId: plan.categoriaId || null, descripcion: plan.descripcion, fecha: plan.fecha, confirmaDuplicado: plan.confirmaDuplicado,
      ...(plan.modo === 'nuevo_historial' ? { cuadreVisto: plan.cuadreVisto, antesDelCuadre: true, cuentaComoGasto: plan.cuentaComoGasto } : {}) };
    return [plan.tipo === 'cierre' ? cierra(rid, { modo: plan.modo, ...gasto }) : { via: 'pendientes', operacion: 'anota_historial', campos: { requestId: rid, ...gasto } }, ...(plan.cargo ? [yaRegistrado()] : [])];
  }
  if (plan.tipo === 'banco') {
    const cuerpo = modo => ({ via: 'banco', datos: { id: plan.cargo.id, modo, tipo: modo !== 'registrar' ? null : plan.tarjeta ? 'transferencia' : 'gasto', cuentaId: modo === 'registrar' ? plan.cuentaId : null, cuentaDestinoId: modo === 'registrar' ? plan.tarjeta : null, categoriaId: modo === 'registrar' && !plan.tarjeta ? plan.categoriaId : null, descripcion: plan.descripcion, fecha: modo === 'registrar' ? plan.fecha : null, montoCentavos: modo === 'registrar' && plan.moneda !== 'DOP' ? pesos : null } });
    // Con el registro del servidor, Bancos anota el gasto y cierra el cargo de una vez. Con el del libro, se anota enlazado al compromiso y el cargo queda como «ya registrado».
    // Con recibos: primero se confirma el cargo y luego se cierran con ese movimiento, que lleva el identificador del aviso.
    if (plan.recibos) return [cuerpo('registrar'), cierra(`${rid}-c`, { modo: 'existente', movimientoId: idDeCargo(plan.cargo.id), montoVistoCentavos: pesos })];
    return plan.via === 'servidor' ? [cuerpo('registrar')] : [...gastos(), cuerpo('ya_registrado')];
  }
  if (plan.tipo === 'pendiente' && plan.via === 'pendientes') return [{ via: 'pendientes', operacion: 'crea_pendiente', campos: { requestId: rid, concepto: plan.concepto, montoCentavos: pesos, venceEn: plan.fecha, confirmaDuplicado: plan.confirmaDuplicado } }];
  if (plan.tipo === 'pendiente') return [{ via: 'libro', accion: 'cost.obligation.upsert', entidad: rid, datos: { requestId: rid, obligacionId: rid, recurrenteId: null, categoriaId: plan.categoriaId, categoria: ctx.categorias.find(k => k.id === plan.categoriaId)?.nombre || 'Costos', acreedor: null, concepto: plan.concepto, numeroFactura: null, montoCentavos: pesos, saldoCentavos: pesos, emitidaEn: ctx.hoy < plan.fecha ? ctx.hoy : plan.fecha, venceEn: plan.fecha, estado: 'pendiente', nota: plan.nota, periodoClave: null } }];
  if (plan.tipo === 'recurrente') return [{ via: 'recurrente', op: plan.op, rid, ...(plan.op === 'crear' ? { def: { nombre: plan.nombre, montoCentavos: plan.montoCentavos, moneda: plan.moneda, frecuencia: plan.frecuencia, dia: plan.dia, cuentaId: plan.cuentaId, inicio: plan.inicio, palabras: palabrasRecurrente(plan.nombre) } } : { id: plan.objetivo.id }) }];
  if (plan.tipo === 'compromiso_quitar') return [{ via: 'compromiso_quitar', id: plan.objetivo.id, rid, motivo: 'Quitado desde «Conciliar con una lista»' }];
  if (plan.tipo === 'cuadre') return [{ via: 'cuadre', cuentaId: plan.cuentaId, objetivo: plan.objetivo, esperado: plan.esperado, motivo: plan.motivo, rid }];
  return [];
}
export { analiza, esFecha, leeNumero, plano, sumaDias, diasEntre };
