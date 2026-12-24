// «Conciliar con una lista» · lectura del texto corrido. Reglas fijas en el teléfono: sin IA, sin red y sin guardar nada.
// Convierte «pagué ayer 4,000 a Ana de salario, falta internet, quita el recurrente de agua» en frases con acción, monto, fecha y cuenta.
// Lo que no se entiende sale como su propia frase (`accion: 'nada'`): nunca se tira en silencio ni se adivina.
// Moneda por defecto: PESOS DOMINICANOS (decisión del dueño). Solo US$, USD o «dólares» cambian la moneda; «$» solo son pesos.

export const MAX_TEXTO = 4000;
export const MAX_FRASES = 60;

// ============================================================ texto
// Sin tildes y en minúsculas, con EXACTAMENTE el mismo largo que el original (así las posiciones sirven en los dos).
export function plano(s) {
  let out = '';
  for (const c of String(s ?? '')) out += c.length > 1 ? ' '.repeat(c.length) : (c.normalize('NFD')[0] || ' ').toLowerCase().slice(0, 1);
  return out;
}
const DIA = 86_400_000;
const aMs = iso => Date.parse(iso + 'T12:00:00Z');
const aIso = ms => new Date(ms).toISOString().slice(0, 10);
export const sumaDias = (iso, n) => aIso(aMs(iso) + n * DIA);
export const diasEntre = (a, b) => Math.round((aMs(b) - aMs(a)) / DIA);
export const esFecha = f => /^\d{4}-\d{2}-\d{2}$/.test(String(f || '')) && Number.isFinite(aMs(f)) && aIso(aMs(f)) === f;
const finDeMes = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();                    // m: 1..12
const arma = (y, m, d) => { while (m > 12) { m -= 12; y++; } while (m < 1) { m += 12; y--; } return `${y}-${String(m).padStart(2, '0')}-${String(Math.min(d, finDeMes(y, m))).padStart(2, '0')}`; };
const MESES = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
const SEMANA = { domingo: 0, lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6 };
const reMeses = Object.keys(MESES).join('|'), reSemana = Object.keys(SEMANA).join('|');

// ============================================================ números
const CARD = { __proto__: null, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15,
  dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21, veintiuno: 21, veintiuna: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25,
  veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100,
  doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300, cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500, seiscientos: 600, seiscientas: 600,
  setecientos: 700, setecientas: 700, ochocientos: 800, ochocientas: 800, novecientos: 900, novecientas: 900 };
const MONEDAS = { __proto__: null, pesos: 'DOP', peso: 'DOP', rd: 'DOP', dop: 'DOP', dominicanos: 'DOP', dolares: 'USD', dolar: 'USD', usd: 'USD', us: 'USD', euros: 'EUR', euro: 'EUR', eur: 'EUR' };

// «37,800» y «37.800» son treinta y siete mil ochocientos; «12,50» y «12.50» son doce con cincuenta; «1,250.50» y «1.250,50» también se leen. Devuelve centavos o null.
export function leeNumero(t) {
  const s = String(t ?? '').replace(/\s/g, '');
  if (/^\d{1,9}$/.test(s)) return Number(s) * 100;
  if (/^[1-9]\d{0,2}(?:,\d{3})+$|^[1-9]\d{0,2}(?:\.\d{3})+$/.test(s)) return aCent(s.replace(/[.,]/g, ''), '');
  let m = /^(\d{1,3}(?:,\d{3})+|\d{1,9})\.(\d{1,2})$/.exec(s) || /^(\d{1,3}(?:\.\d{3})+|\d{1,9}),(\d{1,2})$/.exec(s);
  return m ? aCent(m[1].replace(/[.,]/g, ''), m[2]) : null;
}
const aCent = (ent, dec) => { const n = Number(ent) * 100 + Number((dec + '00').slice(0, 2)); return Number.isSafeInteger(n) && n < 1e13 ? n : null; };

// «el quince», «el veinte de noviembre»: el día dicho con palabras.
const DIAS_PAL = Object.keys(CARD).filter(w => CARD[w] <= 30 && !/^(?:un|una|uno|veintiuna)$/.test(w)).sort((a, b) => b.length - a.length);
const reDiaPal = `treinta y uno|${DIAS_PAL.join('|')}`, diaPal = w => (w === 'treinta y uno' ? 31 : CARD[w] || 1);

// ============================================================ fechas (se marcan antes de leer montos, para que «el 15» no sea un monto)
// `ref` describe la fecha; se vuelve AAAA-MM-DD con el sentido de la acción (un pago mira hacia atrás; un pendiente, hacia adelante).
const FECHAS = [
  [/\b(\d{4})-(\d{2})-(\d{2})\b/g, m => ({ k: 'iso', iso: m[0] })],
  [/\b(?:el |dia )?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/g, m => ({ k: 'abs', d: +m[1], m: +m[2], y: m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : null })],
  [/\b(?:el |los )?(?:dias? )?(\d{1,2}) de cada mes\b|\bcada mes el (?:dia )?(\d{1,2})\b|\b(?:cada|todos los) (?:dias? )?(\d{1,2})\b(?! ?(?:dias|meses|semanas|horas))/g, m => ({ k: 'cada', d: +(m[1] || m[2] || m[3]) })],
  [new RegExp(`\\b(del? |hasta el |la del )?(?:el |dia )?(\\d{1,2}|primero|1ro|1ero|${reDiaPal}) de (${reMeses})(?: del? (?:ano )?(\\d{4}))?\\b`, 'g'), m => ({ k: 'abs', d: /^\d+$/.test(m[2]) ? +m[2] : diaPal(m[2]), m: MESES[m[3]], y: m[4] ? +m[4] : null, periodo: !!m[1] })],
  [/\b(?:antes de ayer|anteayer|antier|antiel)\b/g, () => ({ k: 'rel', n: -2 })],
  [/\b(?:ayer|anoche)(?: (?:por|en) la (?:manana|tarde|noche))?\b/g, () => ({ k: 'rel', n: -1 })],
  [/\b(?:hoy(?: mismo)?|esta (?:manana|tarde|noche)|ahorita|ahora mismo)\b/g, () => ({ k: 'rel', n: 0 })],
  [/\bpasado manana\b/g, () => ({ k: 'rel', n: 2 })],
  [/\bmanana\b/g, () => ({ k: 'rel', n: 1 })],
  [/\bhace (\d{1,2}|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|diez|quince) (dias?|semanas?)\b/g, m => ({ k: 'rel', n: -(CARD[m[1]] || +m[1]) * (m[2][0] === 's' ? 7 : 1) })],
  [/\b(?:en|dentro de) (\d{1,2}|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|diez|quince) (dias?|semanas?)\b/g, m => ({ k: 'rel', n: (CARD[m[1]] || +m[1]) * (m[2][0] === 's' ? 7 : 1) })],
  [/\bla semana pasada\b/g, () => ({ k: 'rel', n: -7, aprox: true })],
  [/\b(?:la )?(?:proxima semana|semana que viene|semana proxima)\b/g, () => ({ k: 'rel', n: 7, aprox: true })],
  [/\b(?:a |para |el )*(?:fin|finales|final) de(?:l| este)? mes(?: que viene| proximo)?\b/g, m => ({ k: 'finmes', mas: /viene|proximo/.test(m[0]) ? 1 : 0 })],
  [/\b(?:el )?(?:proximo mes|mes que viene|mes proximo)\b/g, () => ({ k: 'mes', mas: 1, aprox: true })],
  [/\b(?:en |durante )?este (?:mismo )?mes\b/g, () => ({ k: 'estemes' })],                               // un pendiente vence a fin de mes; en un pago no dice el día
  [/\b(?:del?|entre el) (\d{1,2}) (?:al?|y el) (?:el )?(\d{1,2})\b(?! de |[.,]?\d)/g, m => ({ k: 'dia', d: +m[1], rango: +m[2] })],  // «del 8 al 9»: solo sirve para un recurrente
  [new RegExp(`\\b(?:el |este |para el )?(proximo )?(${reSemana})( pasado| anterior| proximo| que viene)?\\b`, 'g'), m => ({ k: 'sem', dow: SEMANA[m[2]], mod: m[1] || /proximo|viene/.test(m[3] || '') ? 1 : /pasado|anterior/.test(m[3] || '') ? -1 : 0 })],
  [new RegExp(`\\b(?:el dia|para el|el|al|dia) (${reDiaPal})\\b(?! (?:mil|y|con|cientos?|pesos|dolares|usd|de|por)\\b)`, 'g'), m => ({ k: 'dia', d: diaPal(m[1]) })],
  // Dice cuándo sin decir el día: se marca para preguntarlo, nunca se cambia por hoy.
  [new RegExp(`\\b(?:eso (?:fue|es) )?(?:(?:desde |de |en )?(?:el (?:mes|ano|fin de semana)|la (?:otra )?quincena)(?: pasad[oa]| anterior)|(?:en|durante|por) (?:${reMeses})(?: pasado)?(?: del? (?:ano )?(?:\\d{4}|pasado))?|(?:el|los) otros? dias?|la otra semana|hace (?:(?:unos|unas|varios|varias|algunos|algunas|pocos|pocas|muchos|muchas|como|mas de|\\d{1,2}|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez) )+(?:dias?|semanas?|meses|mes|anos?|quincenas?)|hace (?:tiempo|rato|poco|mucho)|(?:a |en |por )?(?:los )?(?:principios?|comienzos?|inicios?|mediados?) de(?:l| este)? ?(?:mes(?: pasado)?|ano|(?:${reMeses})))\\b`, 'g'), () => ({ k: 'vaga' })],
  [/\b(?:el dia|para el|el|al|dia) (\d{1,2})\b(?![.,]?\d|\/|-\d| ?(?:%|(?:mil|k|pesos|dolares|us|usd|rd|de)\b))/g, m => ({ k: 'dia', d: +m[1] })],
];
export function resuelveFecha(ref, hoy, sentido = -1) {
  const [y, m, d] = hoy.split('-').map(Number);
  const val = f => (esFecha(f) ? f : null);
  if (!ref) return null;
  if (ref.k === 'iso') return val(ref.iso);
  if (ref.k === 'rel') return sumaDias(hoy, ref.n);
  if (ref.k === 'finmes') return arma(y, m + ref.mas, 31);
  if (ref.k === 'estemes') return sentido > 0 ? arma(y, m, 31) : null;
  if (ref.k === 'mes') return arma(y, m + ref.mas, d);
  if (ref.k === 'sem') {
    const dow = new Date(aMs(hoy)).getUTCDay(), dir = ref.mod || sentido;
    const n = dir < 0 ? -(((dow - ref.dow + 7) % 7) || 7) : (((ref.dow - dow + 7) % 7) || 7);
    return sumaDias(hoy, n);
  }
  if (ref.k === 'dia' || ref.k === 'cada') {
    if (ref.d < 1 || ref.d > 31) return null;
    const este = arma(y, m, ref.d);
    if (sentido < 0) {
      const f = este <= hoy ? este : arma(y, m - 1, ref.d);
      return ref.k === 'dia' && Number(f.slice(8)) !== ref.d ? null : f;   // «el 31» en un mes de 30: se pregunta, no se cambia por el 30
    }
    return este >= hoy ? este : arma(y, m + 1, ref.d);
  }
  if (ref.k === 'abs') {
    if (ref.m < 1 || ref.m > 12 || ref.d < 1 || ref.d > finDeMes(ref.y || 2024, ref.m)) return null;
    if (ref.y) return arma(ref.y, ref.m, ref.d);
    const f = arma(y, ref.m, ref.d);
    if (sentido < 0) return f <= hoy ? f : arma(y - 1, ref.m, ref.d);
    return diasEntre(f, hoy) <= 120 ? f : arma(y + 1, ref.m, ref.d); // un pendiente de hace poco puede estar vencido; uno muy viejo es del año que viene
  }
  return null;
}

// ============================================================ verbos y banderas
const PRON = '(?:lo |la |los |las |le |les |se lo |se la |me |nos )?';
const PAGADOS = 'pague|pagamos|he pagado|hemos pagado|abone|abonamos|salde|saldamos|liquide|desembolse|gaste|gastamos|compre|compramos|transferi|mande|envie|entregue|deposite|cancele|di';
const imp = v => `${v}(?:r|rme|me|lo|la|los|las|le|melo|mela|selo)?`;
const VERBOS = [
  // «No debo nada de luz», «no tengo pagos de luz pendientes»: ni pago ni pendiente por sí solo.
  ['saldado', '(?:ya |yo )*no (?:le |les )?(?:debo|debemos|adeudo|adeudamos)(?! (?:pagar|haber))(?: (?:nada|ningun[oa]?|mas))*(?: (?:facturas?|recibos?|pagos?|cuentas?|cuotas?))?(?: pendientes?)?|(?:ya |yo )*no (?:tengo|tenemos|me quedan?|nos quedan?|quedan?) (?:(?:mas|nada|ningun[oa]?) )*(?:pagos?|facturas?|recibos?|deudas?|cuotas?|cuentas?|pendientes?)(?: pendientes?)?|(?:ya |yo )*no hay (?:(?:mas|nada|ningun[oa]?|pagos?|facturas?|recibos?|deudas?) )*pendientes?'],
  // Con monto, «saqué 500 del Popular» es dinero que se mueve; sin monto, «saque nómina de los recurrentes» es quitar.
  ['traspaso', '(?:saque|sacamos|retire|retiramos)(?=[^,.;\\n]{0,40}(?:\\d|\\b(?:mil|cien|ciento|[a-z]+cient[oa]s)\\b))(?![^,.;\\n]*recurren)|sali(?:o|eron)(?= del? )', { retiro: true }],
  // Pendiente: las negaciones y «hay que pagar» van primero y ganan por largo.
  ['falta', `(?:todavia |aun )?no (?:he |hemos |se )?(?:${PRON})(?:pagado|pague|pagamos|pago|abonado|abone|saldado|salde|cubierto)|(?:todavia |aun )?no se (?:ha|han|pago|pagaron)(?: pagado)?|(?:todavia |aun )?no (?:esta|estan|fue|fueron|quedo|quedaron|ha sido|han sido) (?:pag(?:ad[oa]s?|os?|as?)|sald[oa]d[oa]s?)|(?:nunca|tampoco) (?:lo |la |los |las )?(?:he |hemos )?(?:pague|pagamos|pagado|pago)|(?:todavia |aun )?no (?:he podido|hemos podido|pude|pudimos|alcance a|voy a|vamos a) (?:pagar|saldar|abonar)(?:lo|la|los|las)?|sin (?:pagar|saldar)|(?:se )?(?:me |nos )?(?:olvido|olvide|olvidamos) (?:de )?pagar|(?:tengo|tenemos|hay|queda|quedan|me toca|nos toca|toca|falta|faltan) (?:que |por )(?:pagar|comprar)(?:le|les|lo|la|los|las|selo|sela)?|(?:tengo|tenemos|hay|falta) (?:que |por )depositar(?:le|les|selo|sela)|(?:hace )?falta que (?:yo )?(?:lo |la |los |las |le |les |se lo |se la )?(?:${PAGADOS})|(?:(?:le|les|se lo|se la) )?(?:tengo|tenemos|hay|toca|falta) (?:que |por )(?:dar|entregar|mandar|transferir|enviar|abonar|completar|saldar)(?:le|les|lo|la|selo|sela)?|falta pagar|por pagar|(?:voy|vamos) a pagar|pagare|debo pagar|debemos pagar|(?:tengo|tenemos) (?:como )?pendientes?|(?:me |nos |solo )?(?:queda|quedan|quedo) pendientes?|(?:esta|estan|sigue|siguen) pendientes?|(?:deja|dejar|dejame|dejalo|dejala|pon|ponme|ponlo|poner) (?:como )?pendientes?|(?:me |nos |todavia |aun )?faltan?|debo|debemos|adeudo|adeudamos`],
  // «Tengo que pasar…», «hay que cobrarle…»: todavía no es nada que anotar.
  ['nada', '(?:tengo|tenemos|hay) que [a-z]+[aei]r(?:le|les|lo|la|los|las|me|nos|selo|sela)?'],
  ['nada', 'no (?:quites|quitar|borres|borrar|elimines|eliminar|canceles|cancelar|pauses|pausar|agregues|agregar|toques|tocar|saques|sacar)'],
  ['falta', 'pendientes?|(?:como|por|en) pendientes?', { blando: true }],
  // Dinero que alguien le tiene que dar a él: va al revés que un pago.
  ['cobrado', '(?:(?:necesito|necesitamos|quiero|espero|falta|ojala) que )?(?:me|nos) (?:pague|paguen|abone|abonen|entregue|entreguen|den|devuelva|devuelvan)|(?:me|nos) (?:tienen?|van?) (?:que|a) (?:dar|pagar|entregar|devolver|mandar|transferir|depositar|abonar)|tienen? que (?:dar|pagar|entregar|devolver|mandar|transferir|depositar|abonar)(?:me|nos|melo|mela)'],
  ['pagado', `(?:acabo|acabamos) de pagar|(?:tuve|tuvimos) que pagar|(?:ya )?${PRON}(?:${PAGADOS})|(?:ya )?(?:hice|hicimos|realice) (?:el |un |los )?(?:pagos?|abonos?)|(?:ya )?(?:esta|estan|fue|fueron|quedo|quedaron) pag(?:ad[oa]s?|os?|a)|(?:ya )?se (?:pago|pagaron)|ya pag(?:o|ue|ad[oa]s?)|(?:me|nos) (?:cobraron|cobro|descontaron|desconto|debitaron|debito|rebajaron)|se (?:debito|debitaron|desconto|cobro|cobraron)`],
  ['pagado', 'pagad[oa]s?|paga(?= (?:en|con|por|desde|ayer|hoy|el dia)\\b| *(?:$|[,.;\\n]))', { blando: true }],
  ['quitar', 'no (?:es|son|era|fue) (?:un |una |de los )?(?:pagos? |gastos? )?(?:recurrentes?|fijos?)', { noRec: true }],
  ['quitar', `${imp('quita')}|${imp('elimina')}|${imp('borra')}|${imp('saca')}|${imp('cancela')}|${imp('desactiva')}|remueve|ya no (?:va|van|pago|pagamos|uso|usamos|tengo|tenemos)|(?:da|dar|dale) de baja|elimine|quite|borre|saque`],
  ['pausar', `${imp('pausa')}|(?:pon|poner|ponlo|ponla|ponme|deja|dejar) en pausa|deten(?:er|lo|la)?|${imp('suspende')}|suspenda|pause|${imp('congela')}`],
  ['reanudar', `${imp('reanuda')}|${imp('reactiva')}|${imp('despausa')}|(?:quita|quitar|quitale)(?: de)? la pausa|${imp('activa')}`],
  ['agregar', `${imp('agrega')}|agregue|${imp('anade')}|anadir|incluye|incluir|crea(?:r|me)?|${imp('mete')}|nuevo (?:pago )?recurrente|nueva suscripcion`],
  ['agregar', `pon(?:er|me|lo|la)?|${imp('anota')}|anote|${imp('apunta')}|apunte|${imp('registra')}|registre`, { debil: true }],
  ['saldo', '(?:me |nos |solo )?(?:quedan?|sobran?)|(?:tengo|tenemos)(?! que\\b)|cuento con|contamos con|hay|(?:el |mi |mis )?(?:saldo|balance)(?: (?:es|esta en|actual|real))*', { conMonto: true }],
  ['cobrado', '(?:me|nos) (?:deben?|devolvieron|devolvio|prestaron|presto|pagaron|pago|depositaron|deposito|transfirieron|transfirio|mandaron|enviaron|dieron|dio)|cobre|cobramos|recibi|recibimos|vendi|vendimos|entraron|entro|ingresaron'],
  ['traspaso', 'traspase|traslade|pase|pasamos|movi|movimos|cambie de cuenta'],
  ['traspaso', 'meti|metimos|puse|pusimos|eche|echamos', { conCuenta: true }],                             // solo si dice a cuál de sus cuentas
].map(([accion, re, extra = {}]) => ({ accion, re: new RegExp(`\\b(?:${re})\\b`, 'g'), ...extra }));

const FRECUENCIAS = [['semanal', 'cada semana|todas las semanas|semanal(?:es|mente)?'], ['quincenal', 'cada quincena|cada 15 dias|quincenal(?:es|mente)?'], ['bimestral', 'cada (?:dos|2) meses|bimestral(?:es)?'], ['trimestral', 'cada (?:tres|3) meses|trimestral(?:es)?'],
  ['semestral', 'cada (?:seis|6) meses|semestral(?:es)?'], ['anual', 'cada ano|al ano|por ano|todos los anos|anual(?:es|mente)?'], ['mensual', 'cada mes|al mes|por mes|todos los meses|mensual(?:es|mente)?|mensualidad(?:es)?']];
const BANDERAS = [
  { b: 'sinCaja', re: /\b(?:sin (?:contar|incluir|sumar|tomar en cuenta|tocar)|no (?:cuento|cuentes|incluyas|incluye|cuenta)|aparte de|fuera de|menos|sin) (?:lo (?:de|que hay en) |(?:las )?ventas (?:de|en) |el (?:dinero|efectivo) de (?:(?:las )?ventas de )?)?(?:la caja|caja)(?: (?:registradora|del negocio|del estudio))?\b/g },
  ...FRECUENCIAS.map(([v, re]) => ({ b: 'frecuencia', v, re: new RegExp(`\\b(?:${re})\\b`, 'g') })),
  // Dicho junto al pago, lo desmiente: devuelto, rechazado, ya anotado, «olvídalo». Se pregunta; nunca se da por hecho.
  { b: 'retracta', re: /\b(?:(?:pero|y|aunque|despues|luego|eso|ya|que|al final) )*(?:(?:me |nos |se )?(?:lo|la|los|las) (?:devolvi(?:o|eron)|rechaz(?:o|aron)|revers(?:o|aron)|anul(?:e|o|aron)|regres(?:o|aron)|declin(?:o|aron))|(?:me|nos) (?:devolvi(?:o|eron)) (?:el dinero|los cuartos|el pago|todo)|(?:despues|luego|pero|y) (?:lo|la) cancel(?:e|o|aron)|(?:me |nos |se )?rebot(?:o|aron)|(?:(?:fue|quedo|salio|sale|esta) )?(?:rechazad|devuelt|anulad|reversad|declinad)[oa]s?|no (?:paso|llego|entro|se (?:hizo|completo|dio|pudo))|(?:es |era |fue )?(?:mentira|broma|embuste)|olvid(?:alo|ala|elo|ela|ate|ese|ense)(?: de eso)?|(?:ya )?(?:esta|estaba|quedo) (?:anotad|registrad|apuntad|puest)[oa]s?|ya (?:yo )?(?:lo|la|los|las) (?:anote|registre|apunte|puse|habia (?:anotado|registrado|puesto))|no (?:lo|la|los|las) (?:anotes?|registres?|apuntes?|pongas?|guardes?|metas?|cuentes?)|quise decir)(?: todavia| aun)?\b/g },
  // «cuando pase enero», «hasta enero»: lo que pide es para después.
  { b: 'condicion', re: new RegExp(`\\b(?:(?:cuando|hasta que|despues(?: de)? que|apenas|en cuanto|tan pronto(?: como)?) (?:se )?(?:pase|pasen|termine|llegue|acabe|empiece|entre|venga|sea)(?: (?:el |la |los |este |esta |mes de )*[a-z]+)?|(?:hasta|a partir de|despues de) (?:el |la )?(?:proximo |proxima )?(?:${reMeses}|mes|ano|quincena|semana|navidad|reyes)(?: que viene| proxim[oa])?)\\b`, 'g') },
  // «no es un gasto (es un compromiso)»: va antes que la afirmación.
  { b: 'noSuelto', re: /\b(?:(?:pero|eso|esto|ese|esa|que) )*no (?:es|fue|era|son|fueron|eran) (?:un |una |unos |ningun )?gastos?(?! (?:recurrente|fijo))(?: sueltos?)?(?:[,.;]? (?:sino|(?:sino que )?(?:es|fue|era)) (?:un |una )?(?:compromiso|deuda|factura))?\b/g },
  // Lo que el dueño llama gasto es un gasto: no se enlaza a ningún compromiso ni se le pregunta por uno.
  { b: 'suelto', re: /\b(?:(?:(?:ya )?(?:te |le |se lo )?(?:dije|digo|repito) )?que |pero |y |eso |esto |ese |esa |todo |solo )*(?:(?:fue|es|era|fueron|son|eran) (?:(?:solo|solamente|nada mas|todos?) )?(?:un |una |unos )?gastos?|(?:(?:anota|anote|registra|registre|apunta|apunte|pon|ponga|deja|deje|guarda|guarde|marca|marque|mete|meta)(?:me)?(?:lo|la|los|las|melo|mela)? )?(?:eso )?como (?:un |unos )?gastos?|gastos? sueltos?)(?! (?:recurrente|fijo))(?: sueltos?| normal(?:es)?| corrientes?)?\b/g },
  { b: 'suelto', re: /\b(?:(?:(?:(?:ya )?(?:te |le |se lo )?(?:dije|digo|repito) )?que |pero |eso |esto )*no (?:(?:es|fue|era|son|fueron|eran|como|hay|va|de) )*(?:un |una |ningun |ningunos )?compromisos?(?: ni (?:un |una )?(?:pagos? |gastos? )?(?:recurrentes?|fijos?))?|sin compromisos?|(?:sin|no) (?:tocar|toques?|enlazar|enlaces?|cerrar|cierres?|usar|uses?|ligar|ligues?)(?:lo|la)? (?:(?:a|al|el|los|ningun|con|de) )*compromisos?)\b/g },
  { b: 'error', re: /\b(?:pero |que |eso |esto |ese |esa )*(?:fue|es|era) (?:un |una |mi |por )?(?:error|equivocacion)\b/g },
  // «por el banco», «por transferencia»: salió de un banco, sin decir cuál.
  { b: 'porBanco', re: /\b(?:(?:por|desde) (?:el |mi )?banco(?= *(?:$|[,.;:!?\n]|(?:rd|us)?\$? ?\d| (?:y|e|ayer|hoy|antier|anteayer|la|el dia|pero|que)\b))|(?:por|con|via|mediante) (?:una )?transferencia(?: bancaria| del banco)?)/g },
  { b: 'varias', re: /\b(?:(?:abonad[oa]s?|abonando|repartid[oa]s?) )?(?:a|en|entre|para|de) (?:varias|varios|algunas|algunos|diferentes|distintas|distintos) (?:facturas|recibos|cuotas)\b/g },
  // «los 9,000 por Popular la dejan al día»: dice para qué fue ese pago, no cómo se llama.
  { b: 'alDia', re: /\b(?:(?:que|y|eso|me|nos|lo|la|los|las) )*(?:dej(?:a|an|o|aron|e|amos)|pon(?:e|en)|pus(?:o|ieron)) al dia\b(?! \d)/g },
  { b: 'deAhi', re: /\b(?:de|desde) (?:ahi|alli|alla)(?: mismo)?\b|\bcon (?:eso|ese dinero|esos cuartos|esa plata)\b/g },
  { b: 'recurrente', re: /\b(?:como |de |en |un |una |el |la |los |las )*(?:nuevos? |nuevas? )?(?:pagos? |gastos? |cargos? )?(?:recurrentes?|suscripcion(?:es)?)\b(?: (?:de|a|del|en|llamado|llamada)\b)?/g },
];
const RELLENO = /\b(?:y (?:pico|tantos|algo)|casi(?= (?:rd\$|us\$|\$)? ?\d)|(?:ya )?(?:te|le|se lo) (?:dije|digo|repito) que|creo que|me parece que|por favor|porfavor|porfa|gracias|bueno|mira|oye|ok|okay|okey|entonces|este|eh|ah|buen(?:os|as) (?:dias|tardes|noches)|hola|listo|ya eso|eso es todo|nada mas|mas nada|en total|total|mas o menos|aproximadamente|como unos|unos|unas|(?:por|en) la (?:manana|tarde|noche)|a las \d{1,2}(?::\d{2})?(?: (?:am|pm|de la (?:manana|tarde|noche)))?)\b/g;

const UNIDADES = new Set('meses mes cuotas cuota dias dia semanas semana veces vez anos ano facturas copias fotos gb tb mb megas mbps personas empleados empleadas horas hora unidades libras galones cajas resmas recurrentes compromisos pagos cuentas cosas am pm'.split(' '));
const REFERENCIAS = new Set('factura facturas numero no nro num ncf orden cuota cuotas office windows microsoft piso apto apartamento articulo plan version llega gpt codigo referencia contrato'.split(' '));
const VACIAS = new Set('a al de del la el los las lo por para en con que ya se me le les un una mi mis su sus esa ese esta estos estas esos esas y e o tambien ademas luego despues igual solo pero porque fue era es son como desde hasta tanto otro otra otros otras tengo eso esto uno unos unas quiero quisiera necesito puedes hay todavia aun'.split(' '));
const RUIDO_INICIO = new Set('mitad parte abono todavia aun tampoco pago pagos pagar gasto gastos recurrente recurrentes cuenta cobro cargo monto'.split(' '));
const MARCA_ACCION = ['falta', 'pagado', 'quitar', 'pausar', 'reanudar', 'agregar'];

// ============================================================ faltas de ortografía corrientes (sin tildes, como las deja `plano`)
// Se corrigen ANTES de leer; cada letra corregida recuerda su sitio en el original para poder citarlo tal cual.
const FALTAS = [['pague', 'page|paque|pagee|pajue|pgue'], ['pagado', 'pagao|pagdo|pagago'], ['pagar', 'pagal|pagr'], ['pagamos', 'pagamo'], ['quita', 'kita|qita|quta'], ['quitar', 'kitar|qitar|quital'], ['borra', 'vorra'], ['elimina', 'elimna|elimia|limina'],
  ['hice', 'hise|ise'], ['falta', 'falto|farta|flata|fata|falt'], ['faltan', 'fartan|flatan'], ['todavia', 'todabia|toavia|tovia|todvia|todavi'], ['pendiente', 'pendinte|pendente|pendiete|pendint'], ['debo', 'devo'], ['compre', 'conpre'], ['agrega', 'agrga|agega|ajrega'], ['agregue', 'agrege'],
  ['tengo', 'tenjo|tego|tngo'], ['contar', 'contal|cotar'], ['caja', 'cja'], ['deposite', 'depocite'], ['transferi', 'tranferi|trasferi'], ['ayer', 'aller|ayel|hayer|ayr|alluer'], ['hoy', 'oy'], ['manana', 'mañna'],
  ['lunes', 'lune'], ['martes', 'marte'], ['miercoles', 'miercole|mielcoles'], ['jueves', 'jueve|juebes'], ['viernes', 'vierne|biernes'], ['sabado', 'savado|sabdo'], ['efectivo', 'efectibo|efetivo|efetibo|efectvo|efectiv|esfectivo'], ['tarjeta', 'targeta|tajeta'], ['banco', 'vanco'],
  ['luz', 'lus|lu'], ['internet', 'internec|interne|enternet|intenet|interner|internt|interned'], ['nomina', 'nomia|nomna|nomima'], ['alquiler', 'alquile|alkiler|arquiler|alquiel'], ['prestamo', 'prestmo|presamo'],
  ['recurrente', 'recurente|recurrrente|recurrete|recurent|recurrent|recurriente'], ['recurrentes', 'recurentes|recurrents'], ['suscripcion', 'suscripsion|subscripcion|suscricion|suscrisión|suscripion'], ['dolares', 'dolare|dolars|dolarez|dorales'], ['pesos', 'pesso|pezos'],
  ['cinco', 'sinco'], ['quince', 'quinse|kince'], ['quinientos', 'kinientos|quiniento|quinientoz'], ['doscientos', 'dosciento|docientos'], ['trescientos', 'tresciento|trecientos'], ['cuatrocientos', 'cuatrociento'], ['seiscientos', 'seisciento'], ['setecientos', 'seteciento|sietecientos'], ['ochocientos', 'ochociento'], ['novecientos', 'noveciento|nuevecientos']];
const CORRIGE = new Map(FALTAS.flatMap(([bien, mal]) => mal.split('|').map(m => [plano(m), bien])));
function corrige(n) {
  let texto = '', ini = [], fin = [], hay = [];
  const pon = (bien, a, b, malo) => { for (let k = 0; k < bien.length; k++) { ini.push(malo ? a : a + k); fin.push(malo ? b : a + k + 1); hay.push(malo); } texto += bien; };
  let ult = 0;
  for (const m of n.matchAll(/[a-z]+/g)) {
    const w = m[0], a = m.index, b = a + w.length;
    // «e pagado», «emos pagado»: la hache que falta.
    const h = /^(?:e|emos|an)$/.test(w) && /^ (?:pagad|abonad|saldad|comprad|transferid|podid)/.test(n.slice(b, b + 12)) ? 'h' + w : null;
    const bien = h || (/[\d.@]/.test(n[a - 1] || '') || /^(?:\.[a-z]|\d|@)/.test(n.slice(b, b + 2)) ? null : CORRIGE.get(w));
    if (!bien || (w === 'page' && /(?:facebook|fan|fans|landing|web) $/.test(n.slice(0, a)))) continue;
    pon(n.slice(ult, a), ult, a, false); pon(bien, a, b, true); ult = b;
  }
  pon(n.slice(ult), ult, n.length, false);
  return { texto, ini, fin, hay };
}

// ============================================================ de texto a fichas
// «que pague», «cuando pague», «para que pague», «dile que pague»: lo que falta o se le encarga a otro no es «pagué».
const NO_AFIRMA = /\b(?:falta|faltan|necesit\w+|quier\w+|quisiera|esper\w+|recuerd\w+|acuerd\w+|dile|diles|digale|avisale|pidele|dejame|haz|ojala|para que|antes(?: de)? que|hasta que|hay que|si acaso)\b/;
const SUBJ = /(?:^|[^a-z])(?:yo |ya )?(?:que|cuando|ojala|quizas?|tal vez|apenas|en cuanto|alguien|si|supuestamente|a lo mejor|puede que)(?: (?:yo|ya|alguien|el|ella|usted))? $/, AFIRMA = /\b(?:dije|digo|repito|creo|parece|registr\w*|anot\w*|apunt\w*|agreg\w*|pon\w*|confirmo|aviso|informo|fue|es|ya)(?:me|le|lo)? que (?:yo |ya )?$/;
function incierto(n, m, dice) {
  const antes = n.slice(0, m.i), frase = antes.slice(Math.max(...[',', '.', ';', ':', '\n', '!', '?'].map(c => antes.lastIndexOf(c))) + 1), cabeza = SUBJ.exec(' ' + frase);
  if (!cabeza || !/(?:^| )(?:pague|abone|salde|liquide|desembolse|gaste|compre|mande|envie|entregue|deposite|cancele|pase|traspase|traslade|saque|retire)$/.test(m.verbo)) return false;
  if (NO_AFIRMA.test(frase) || !/que (?:\w+ )?$|si $/.test(cabeza[0])) return true;                      // con acento o sin él: el dictado lo pone donde no va
  if (AFIRMA.test(frase)) return false;
  return !/[é]\s*$/i.test(dice);
}
function fichas(original, cuentas = []) {
  const { texto: n, ini, fin, hay } = corrige(plano(original)), usado = new Uint8Array(n.length), fijas = [];
  const pon = (t, i, f, extra) => { for (let k = i; k < f; k++) usado[k] = 1; fijas.push({ t, i, f, ...extra }); };
  const libre = (i, f) => { for (let k = i; k < f; k++) if (usado[k]) return false; return true; };
  const cada = (re, fn) => { re.lastIndex = 0; let m; while ((m = re.exec(n))) { if (!m[0]) { re.lastIndex++; continue; } if (libre(m.index, m.index + m[0].length)) fn(m, m.index, m.index + m[0].length); } };
  // «… lo de Nuria fue un gasto» dicho de corrido es otra frase: no alcanza a los pagos de antes.
  for (const m of n.matchAll(/ (lo (?:de|del) [^,.;:!?\n]{2,40}? (?:(?:fue|es|era|son|fueron) (?:solo |todo )?(?:un |unos )?gastos?|no (?:fue|es|era|son|fueron) (?:un |una )?(?:gasto|compromiso)s?)\b)/g)) { const i = m.index + 1; if (/\w/.test(n.slice(0, i))) fijas.push({ t: 'pun', p: ',', i, f: i }); }
  cada(BANDERAS[0].re, (m, i, f) => pon('bandera', i, f, { b: 'sinCaja' }));
  cada(FECHAS[2][0], (m, i, f) => { const ref = FECHAS[2][1](m); if (ref.d >= 1 && ref.d <= 31) pon('fecha', i, f, { ref }); }); // «el 7 de cada mes» antes que «cada mes»
  for (const b of BANDERAS.slice(1, -1)) cada(b.re, (m, i, f) => pon('bandera', i, f, { b: b.b, v: b.v, todos: b.b === 'suelto' && /\btodos?\b/.test(m[0]) }));
  for (const [re, fn] of FECHAS) cada(re, (m, i, f) => { const ref = fn(m); if (!ref.periodo) pon('fecha', i, f, { ref }); });
  // Verbos: gana el que empieza antes; a igual comienzo, el más largo.
  const marcas = [];
  for (const v of VERBOS) cada(v.re, (m, i, f) => marcas.push({ i, f, accion: v.accion, blando: !!v.blando, debil: !!v.debil, conMonto: !!v.conMonto, noRec: !!v.noRec, retiro: !!v.retiro, conCuenta: !!v.conCuenta, verbo: m[0] }));
  for (const m of marcas) if (['pagado', 'traspaso'].includes(m.accion) && !m.blando) m.incierto = incierto(n, m, original.slice(ini[m.i], fin[m.f - 1])) && !(/ si $/.test(n.slice(0, m.i)) && /sí\s+$/i.test(original.slice(0, ini[m.i])));
  // «metí 500 en el Popular» es un pase solo si nombra una de sus cuentas; «eché gasolina» no.
  const aCuenta = m => { const ws = /\b(?:al?|en|para|hacia) ((?:(?:la|el|mi|cuenta|banco|del?) )*)([a-z0-9]+)/g, t = n.slice(m.f).split(/[,.](?!\d)|[;:!?\n]/)[0]; return [...t.matchAll(ws)].some(x => cuentasDe([x[2]], cuentas).length); };
  for (let k = marcas.length - 1; k >= 0; k--) if (marcas[k].conCuenta && !aCuenta(marcas[k])) marcas.splice(k, 1);
  marcas.sort((a, b) => a.i - b.i || b.f - a.f);
  for (const m of marcas) if (libre(m.i, m.f)) pon('marca', m.i, m.f, { accion: m.accion, blando: m.blando, debil: m.debil, conMonto: m.conMonto, noRec: m.noRec, retiro: m.retiro, incierto: !!m.incierto, verbo: m.verbo });
  cada(BANDERAS[BANDERAS.length - 1].re, (m, i, f) => pon('bandera', i, f, { b: 'recurrente' }));
  cada(RELLENO, (m, i, f) => pon('relleno', i, f, {}));
  fijas.sort((a, b) => a.i - b.i);

  const out = [];
  const reNum = /(us\$|u\$s|rd\$|usd ?\$?|\$|€)? ?(\d+(?:[.,]\d+)*)(k\b)?/y, rePal = /[a-z][a-z0-9&'’]*(?:\.(?:com|net|org|do|ai|io)\b)?/y, reAlfa = /\d+[a-z][a-z0-9]*/y;
  let i = 0, p = 0, signo = false;
  while (i < n.length) {
    while (p < fijas.length && fijas[p].f <= i && fijas[p].i < i) p++;
    if (p < fijas.length && fijas[p].i <= i) { out.push(fijas[p]); i = fijas[p++].f; continue; }
    if (/\s/.test(n[i]) && n[i] !== '\n') { i++; continue; }
    // «tengo -550»: pegado al número y después de una palabra o de «:» es un signo; al comienzo de un renglón es una viñeta.
    if (/[-−]/.test(n[i]) && /^(?:rd\$|us\$|\$)? ?\d/.test(n.slice(i + 1)) && /[\s$:(]/.test(n[i - 1] || '') && out.length && (out[out.length - 1].t !== 'pun' || [':', '$', '('].includes(out[out.length - 1].p))) { signo = true; i++; continue; }
    const pesosNeg = /^(?:rd)?\$ ?[-−] ?(?=\d)/.exec(n.slice(i, i + 8)); if (pesosNeg) { signo = true; i += pesosNeg[0].length; continue; }   // «RD$-550»
    reNum.lastIndex = i; const m = reNum.exec(n);
    if (m && m[2]) {
      reAlfa.lastIndex = i; const alfa = !m[1] && reAlfa.exec(n);
      if (alfa && !/^\d+(?:k|mil|pesos|dolares|usd|us|dop|rd)$/.test(alfa[0])) { out.push({ t: 'pal', i, f: i + alfa[0].length, p: alfa[0] }); i += alfa[0].length; continue; }
      const cent = leeNumero(m[2]), f = i + m[0].length;
      out.push({ t: 'num', i, f, cent: cent === null ? null : m[3] ? cent * 1000 : cent, moneda: m[1] ? (/^u/.test(m[1]) ? 'USD' : m[1] === '€' ? 'EUR' : 'DOP') : null, digitos: m[2], ilegible: cent === null, ...(signo ? { neg: true } : {}) });
      i = f; signo = false; continue;
    }
    rePal.lastIndex = i; const w = rePal.exec(n);
    if (w) { out.push({ t: 'pal', i, f: i + w[0].length, p: w[0] }); i += w[0].length; continue; }
    out.push({ t: 'pun', i, f: i + 1, p: n[i] }); i++;
  }
  return juntaNumeros(out).map(t => ({ ...t, i: ini[t.i], f: t.f > t.i ? fin[t.f - 1] : ini[t.i], ...(t.t === 'pal' && hay[t.i] ? { corregida: t.p } : {}) }));
}

// «veinticuatro mil quinientos», «10 mil», «1.5 mil», «dos millones», «cien pesos», «20 dólares».
function juntaNumeros(ts) {
  const out = [];
  const pal = k => (ts[k]?.t === 'pal' ? ts[k].p : null);
  for (let i = 0; i < ts.length;) {
    let j = i, total = 0, cur = 0, limite = Infinity, moneda = null, palabras = 0, magnitud = false, digitos = null, ilegible = false;
    for (;;) {
      const t = ts[j], w = pal(j);
      if (t?.t === 'num' && (j === i || (limite === 1000 && cur === 0 && !t.moneda && t.cent !== null && t.cent < 100000 && t.cent % 100 === 0 && !/[.,]/.test(t.digitos)))) {
        if (t.cent === null) { ilegible = true; digitos = t.digitos; j++; break; }
        cur = t.cent / 100; moneda ||= t.moneda; digitos ||= t.digitos; j++;
        if (limite === 1000 || !/^(?:mil|millon|millones)$/.test(pal(j) || '')) break;
        continue;
      }
      if (w === null) break;
      if (w === 'mil') { if (limite <= 1000) break; total += (cur || 1) * 1000; cur = 0; limite = 1000; palabras++; magnitud = true; j++; continue; }
      if (w === 'millon' || w === 'millones') { if (limite !== Infinity || !cur) break; total += cur * 1e6; cur = 0; limite = 1e6; palabras++; magnitud = true; j++; if (pal(j) === 'de' && MONEDAS[pal(j + 1)]) j++; continue; }
      if (CARD[w]) {
        const v = CARD[w], hueco = cur === 0 ? 1000 : cur % 100 === 0 ? 100 : cur % 10 === 0 && cur % 100 > 20 ? 10 : 0;
        if (digitos && !magnitud) break;
        if (v >= hueco) break;
        cur += v; palabras++; j++; continue;
      }
      if (w === 'y' && cur % 10 === 0 && cur % 100 >= 30 && CARD[pal(j + 1)] < 10) { j++; continue; }
      break;
    }
    const valor = total + cur, sig = pal(j), monedaSig = sig ? MONEDAS[sig] : null;
    const soloPalabra = !digitos && !magnitud;
    if (j > i && (digitos || palabras) && !(soloPalabra && valor < 20 && !monedaSig) && !(soloPalabra && !monedaSig && UNIDADES.has(sig || ''))) {
      let f = ts[j - 1].f;
      if (monedaSig && (sig !== 'us' && sig !== 'rd' || !moneda)) { moneda = monedaSig; f = ts[j].f; j++; if (pal(j) === 'dominicanos' || pal(j) === 'americanos') { f = ts[j].f; j++; } if (ts[j]?.t === 'pun' && ts[j].p === '$') { f = ts[j].f; j++; } }
      // «con 50 centavos»
      let cent = ilegible ? null : Math.round(valor * 100);
      if (cent !== null && pal(j) === 'con' && ts[j + 1]?.t === 'num' && pal(j + 2) === 'centavos') { cent += ts[j + 1].cent / 100; f = ts[j + 2].f; j += 3; }
      out.push({ t: 'num', i: ts[i].i, f, cent, moneda, digitos, ilegible, enPalabras: palabras > 0, ...(ts[i].neg ? { neg: true } : {}) });
      i = j; continue;
    }
    out.push(ts[i]); i++;
  }
  // Un número que cuenta cosas («3 meses», «factura 123», «Office 365», «del 15») no es dinero.
  out.forEach((t, k) => {
    if (t.t !== 'num' || t.moneda || t.ilegible || t.noMonto) return;
    const sig = out[k + 1], ant = out[k - 1], pel = !/[.,]/.test(t.digitos || '') && !t.enPalabras;
    if (sig?.t === 'pal' && UNIDADES.has(sig.p) || sig?.t === 'pun' && sig.p === '%') t.noMonto = true;
    else if (pel && ant?.t === 'pal' && REFERENCIAS.has(ant.p)) t.noMonto = true;
    else if (pel && ant?.t === 'pal' && ['del', 'el', 'al'].includes(ant.p) && t.cent <= 3100) t.noMonto = true;
    else if (pel && ant?.t === 'pal' && ['de', 'del', 'ano'].includes(ant.p) && t.cent >= 202000 && t.cent <= 203500) t.noMonto = true;
    // «cuota 3 de 12»
    if (t.noMonto && pel && ant?.t === 'pal' && /^cuotas?$/.test(ant.p) && sig?.t === 'pal' && sig.p === 'de' && out[k + 2]?.t === 'num' && !out[k + 2].moneda && /^\d{1,2}$/.test(out[k + 2].digitos || '')) out[k + 2].noMonto = true;
  });
  return out;
}

// ============================================================ cuentas nombradas
const GENERICAS = new Set('cuenta cuentas banco bancos demo corriente ahorro ahorros principal negocio estudio personal pesos dolares dop usd del de la el los las en mi empresarial tarjeta tarjetas credito debito'.split(' '));
export function palabrasDeCuenta(c) {
  const ws = plano(`${c.nombre || ''} ${c.banco || ''}`).split(/[^a-z0-9]+/).filter(w => w.length >= 3 && !GENERICAS.has(w));
  if (c.tipo === 'efectivo') ws.push('efectivo', 'cash');
  if (c.tipo === 'tarjeta_credito') ws.push('tarjeta');
  return [...new Set(ws)];
}
const casaPalabra = (w, k) => w === k || (w.length >= 5 && k.length >= 5 && (k.startsWith(w) || w.startsWith(k) || k.endsWith(w)));
// Cuentas que pueden ser lo dicho en `ws` (las que más palabras comparten). Varias = hay que elegir.
export function cuentasDe(ws, cuentas) {
  let mejor = 0, lista = [];
  for (const c of cuentas || []) {
    const ks = palabrasDeCuenta(c), n = ws.filter(w => ks.some(k => casaPalabra(w, k))).length;
    if (n > mejor) { mejor = n; lista = [c.id]; } else if (n && n === mejor) lista.push(c.id);
  }
  return lista;
}
// «la caja del estudio», «efectivo en mano»: el resto del nombre de esa cuenta también es la cuenta, no un concepto ni a dónde entró.
function restoDelNombre(ts, j, ws, cuentas) {
  const ids = cuentasDe(ws, cuentas); let quedan = cuentas.filter(c => ids.includes(c.id)).map(c => ({ id: c.id, n: plano(`${c.nombre || ''} ${c.banco || ''}`).split(/[^a-z0-9]+/).filter(w => w.length >= 3 && !VACIAS.has(w)) }));
  for (;;) {
    let k = j; while (k < j + 3 && ts[k]?.t === 'pal' && ['en', 'de', 'del', 'la', 'el'].includes(ts[k].p)) k++;
    const con = ts[k]?.t === 'pal' ? quedan.filter(x => x.n.includes(ts[k].p)) : [];
    if (!con.length) return { hasta: j, ids: quedan.map(x => x.id) };
    quedan = con; j = k + 1;
  }
}
// Cada cuenta nombrada en la frase, en orden: [{ desde, hasta, ids }]. «desde» incluye «en el», «la cuenta de…».
function menciones(ts, cuentas) {
  const out = [], es = t => t?.t === 'pal' && !VACIAS.has(t.p) && cuentas.some(c => palabrasDeCuenta(c).some(q => casaPalabra(t.p, q)));
  for (let k = 0; k < ts.length; k++) {
    if (!es(ts[k])) continue;
    let j = k; const ws = [];
    while (es(ts[j]) && ws.length < 3 && (!ws.length || cuentasDe([...ws, ts[j].p], cuentas).some(id => cuentasDe(ws, cuentas).includes(id)))) ws.push(ts[j++].p);
    const { ids, hasta } = restoDelNombre(ts, j, ws, cuentas);
    if (!ids.length) continue;
    let desde = k; while (desde > (out.length ? out[out.length - 1].hasta : 0) && ts[desde - 1].t === 'pal' && (NEXO_CUENTA.has(ts[desde - 1].p) || PREP_CUENTA.has(ts[desde - 1].p) || ['a', 'al'].includes(ts[desde - 1].p))) desde--;
    out.push({ desde, nombre: k, hasta, ids }); k = hasta - 1;
  }
  return out;
}
const PREP_CUENTA = new Set(['con', 'desde', 'por', 'en', 'del', 'de']);
const NEXO_CUENTA = new Set(['la', 'el', 'mi', 'cuenta', 'banco', 'tarjeta', 'de', 'del', 'los', 'las', 'credito', 'debito', 'ahorro', 'ahorros', 'corriente']);
function sacaCuenta(ts, cuentas, accion) {
  if (!cuentas?.length) return null;
  // «con», «desde», «por» y «en» dicen de dónde salió; «de» y «del» solo si no hay otra.
  const orden = ts.map((t, k) => k).filter(k => ts[k].t === 'pal' && PREP_CUENTA.has(ts[k].p)).sort((a, b) => /^del?$/.test(ts[a].p) - /^del?$/.test(ts[b].p) || a - b);
  for (const k of orden) {
    let j = k + 1, tarjeta = false;
    while (ts[j]?.t === 'pal' && NEXO_CUENTA.has(ts[j].p)) { if (ts[j].p === 'tarjeta') tarjeta = true; j++; }
    const ws = []; let f = j;
    while (ts[f]?.t === 'pal' && ws.length < 3 && cuentas.some(c => palabrasDeCuenta(c).some(q => casaPalabra(ts[f].p, q)))) { ws.push(ts[f].p); f++; }
    if (tarjeta && !ws.length) ws.push('tarjeta');
    if (!ws.length) continue;
    const { ids, hasta } = restoDelNombre(ts, f, tarjeta && ws[0] !== 'tarjeta' ? [...ws, 'tarjeta'] : ws, cuentas);
    f = hasta;
    if (!ids.length) continue;
    // «pagué 3,000 de la Visa»: si no queda nada más, la tarjeta es lo que se pagó, no de dónde salió el dinero.
    const quedan = ts.filter((t, q) => (q < k || q >= f) && t.t === 'pal' && !VACIAS.has(t.p) && !RUIDO_INICIO.has(t.p));
    if (accion !== 'saldo' && (ts[k].p === 'de' || ts[k].p === 'del') && !quedan.length) continue;
    return { ids, desde: k, hasta: f };
  }
  // «luz 3,200 popular»: el nombre de la cuenta suelto al final, después del monto.
  if (accion !== 'saldo') {
    const uNum = ts.map(t => t.t === 'num').lastIndexOf(true);
    let k = ts.length;
    while (k - 1 > uNum && ts[k - 1].t === 'pal' && cuentas.some(c => palabrasDeCuenta(c).some(q => casaPalabra(ts[k - 1].p, q)))) k--;
    if (k < ts.length && (uNum >= 0 ? tieneConcepto(ts.slice(0, k)) && !ts.slice(uNum + 1, k).some(util) : accion === 'otra' && k === 0)) { const ids = cuentasDe(ts.slice(k).map(t => t.p), cuentas); if (ids.length) return { ids, desde: k, hasta: ts.length }; }
  }
  if (accion === 'saldo') {
    const ws = ts.filter(t => t.t === 'pal' && !VACIAS.has(t.p)).map(t => t.p), ids = cuentasDe(ws, cuentas);
    if (ids.length) return { ids, desde: -1, hasta: -1 };
  }
  return null;
}

// «del efectivo al Popular», «en el BHD»: de cuál cuenta propia sale y a cuál entra. Devuelve también las fichas que lo dicen.
function sacaTraslado(ts, cuentas) {
  const out = { origen: [], destino: [], usadas: new Set() };
  const nombradas = menciones(ts, cuentas); let suelta = null;
  for (let k = 0; k < ts.length; k++) {
    if (ts[k].t !== 'pal') continue;
    // «el efectivo en mano lo deposité en…»: el nombre completo de la cuenta, sin «de» delante; su «en mano» no es a dónde entró.
    const n = nombradas.find(x => x.desde <= k && k < x.hasta);
    if (n && !ts.slice(n.desde, n.nombre).some(t => ['de', 'del', 'desde', 'a', 'al', 'en', 'hacia'].includes(t.p))) { suelta ||= n; k = n.hasta - 1; continue; }
    const lado = ['de', 'del', 'desde'].includes(ts[k].p) ? 'origen' : ['a', 'al', 'en', 'hacia'].includes(ts[k].p) ? 'destino' : null;
    if (!lado || out[lado].length) continue;
    let j = k + 1, tarjeta = false; const ws = [];
    while (ts[j]?.t === 'pal' && NEXO_CUENTA.has(ts[j].p)) { if (ts[j].p === 'tarjeta') tarjeta = true; j++; }
    while (ts[j]?.t === 'pal' && ws.length < 3 && cuentas.some(c => palabrasDeCuenta(c).some(q => casaPalabra(ts[j].p, q)))) { ws.push(ts[j].p); j++; }
    if (tarjeta) ws.push('tarjeta');
    const { ids, hasta } = ws.length ? restoDelNombre(ts, j, ws, cuentas) : { ids: [], hasta: j };
    j = hasta;
    if (!ids.length) continue;
    out[lado] = ids; for (let q = k; q < j; q++) out.usadas.add(ts[q]);
    k = j - 1;
  }
  if (suelta && out.destino.length && !out.origen.length) { out.origen = suelta.ids; for (let q = suelta.desde; q < suelta.hasta; q++) out.usadas.add(ts[q]); }
  return out;
}

// ============================================================ frases
const util = t => t.t === 'pal' && !VACIAS.has(t.p);
const tieneConcepto = ts => ts.some(t => util(t) && !RUIDO_INICIO.has(t.p));
const montosDe = ts => ts.filter(t => t.t === 'num' && !t.noMonto);

function concepto(ts, original, sinMas = false) {
  let l = ts.filter(t => (t.t === 'pal' && !(sinMas && t.p === 'mas')) || (t.t === 'num' && t.noMonto));
  while (l.length && l[0].t === 'pal' && (VACIAS.has(l[0].p) || RUIDO_INICIO.has(l[0].p))) l = l.slice(1);
  while (l.length && l[l.length - 1].t === 'pal' && VACIAS.has(l[l.length - 1].p)) l = l.slice(0, -1);
  l = l.filter((t, k) => !(k && t.t === 'pal' && VACIAS.has(t.p) && l[k - 1].p === t.p)); // «factura de 7,000 de X» sin el monto no dice «de de»
  return l.map(t => t.corregida || original.slice(t.i, t.f)).join(' ').replace(/\s+/g, ' ').trim().slice(0, 120);
}
// «… a Ana de regalía»: a quién se le pagó.
function beneficiario(ts, original) {
  const k = ts.findIndex((t, i) => t.t === 'pal' && t.p === 'a' && ts[i + 1]?.t === 'pal' && !VACIAS.has(ts[i + 1].p));
  if (k < 0) return '';
  const l = [];
  for (let j = k + 1; j < ts.length && ts[j].t === 'pal' && !VACIAS.has(ts[j].p) && l.length < 3; j++) l.push(original.slice(ts[j].i, ts[j].f));
  return l.join(' ');
}

const NIEGA = new Set(['no', 'ni', 'nunca', 'tampoco']);
const niega = (ts, k) => ts[k]?.t === 'pal' && NIEGA.has(ts[k].p) && !(ts[k + 1]?.t === 'num' && ts[k + 1].noMonto);   // «factura no 123» no niega nada; «no pasé 7,000» sí
const VERBO_DE = { saldado: 'saldado', nada: 'nada', falta: 'falta', pagado: 'pagado', quitar: 'quitar', pausar: 'pausar', reanudar: 'reanudar', agregar: 'agregar', saldo: 'saldo', cobrado: 'cobrado', traspaso: 'traspaso' };

const DE_UNO = ['suelto', 'noSuelto'];
// Palabras que caben en un saldo contado. Con cualquier otra («una deuda de», «casi», «sin», «que no reconozco») se pregunta: un cuadre no se deshace.
const DE_SALDO = new Set('a al de del el la los las lo en y e con mi mis me ya tambien ademas luego igual solo es son ahora hoy mismo dinero cuarto cuartos pesos efectivo contado contados disponible disponibles cuenta cuentas banco total suma saldo balance actual real mas exacto exactos exactamente justo justos negativo rojo sobregirado sobregirada sobregiro tarjeta ahorro ahorros corriente caja ahi aqui tengo hay'.split(' '));
const EXCLUYE = new Set(['sin', 'menos', 'excepto', 'salvo', 'aparte', 'fuera', 'no']);
// En el nombre de un pago, estas palabras delatan que dijo algo más («… o fue desde el BHD», «no, espera»).
const RARO = /(?:^| )(?:o|u|si|pero|sino|aunque|eso|creo|fue|fueron|era|eran|mejor|digo|quise|espera|mentira|cuando|despues|desde|menos|excepto|casi|nunca|alguien|pasando|moviendo|prestad[oa]s?|lo de|no(?! \d))(?= |$)/;

// Corta las fichas en trozos: por puntuación y donde empieza otro verbo.
function trozos(ts) {
  const out = []; let act = { ts: [], marca: null, corte: '' };
  const fuerte = c => (c === '.' ? 3 : c === '\n' ? 2 : c ? 1 : 0);
  const cierra = corte => {
    const lleno = act.ts.length || act.marca, antes = act.corte;
    if (lleno) out.push(act);
    act = { ts: [], marca: null, corte: !lleno && fuerte(antes) > fuerte(corte) ? antes : corte }; // «.\n- » cuenta como punto, no como guion
  };
  for (let k = 0; k < ts.length; k++) {
    const t = ts[k];
    if (t.t === 'pun') {
      if (t.p === '+' ) { act.ts.push({ ...t, t: 'mas' }); continue; }
      if (',;.:!?\n•·()«»"“”¿¡…-–—*'.includes(t.p)) cierra(t.p);
      continue;
    }
    if (t.t === 'marca') {
      const sig = [];
      for (let j = k + 1; j < ts.length && ts[j].t !== 'pun' && ts[j].t !== 'marca' && sig.length < 8; j++) sig.push(ts[j]);
      // «tengo», «hay», «quedan» solo hablan de un saldo si dicen cuánto; si no, son palabras corrientes. También «saldo en efectivo: 830».
      const tras = k + 1 + sig.length, dosPuntos = ts[tras]?.t === 'pun' && (tras === k + 1 || ts[tras].p === ':') && ts[tras + 1]?.t === 'num';
      if (t.conMonto && !montosDe(sig).length && !dosPuntos) continue;
      const previa = act.marca;
      // «la luz, 3,200 y no pagué el agua»: ese monto suelto es de lo anterior, no del verbo que viene.
      const ant = out[out.length - 1];
      if (!previa && ant && [',', ':'].includes(act.corte) && montosDe(act.ts).length && !tieneConcepto(act.ts) && tieneConcepto(ant.ts) && !montosDe(ant.ts).length && tieneConcepto(sig)) {
        const ultimo = act.ts[act.ts.length - 1], no = NIEGA.has(ultimo.p) ? [act.ts.pop()] : [];
        cierra(''); act.ts = no; act.marca = t; continue;
      }
      // «…, el agua 300 y falta pagar el internet»: lo de antes de la «y» ya estaba completo y no es de este verbo.
      const ultima = act.ts[act.ts.length - 1];
      if (!previa && ultima?.t === 'pal' && ['y', 'e', 'pero'].includes(ultima.p) && montosDe(act.ts).length && tieneConcepto(act.ts) && tieneConcepto(sig)) { act.ts.pop(); cierra(''); act.marca = t; continue; }
      if (!previa) { act.marca = t; continue; }
      if (previa.accion === 'falta' && t.accion === 'falta' && !tieneConcepto(act.ts) && !montosDe(act.ts).length) { act.marca = { ...t, i: previa.i, blando: false }; continue; } // «deja pendiente que le tengo que dar…»
      if (previa.accion === 'saldo' && t.accion === 'falta' && t.blando) { act.marca = { ...t, i: previa.i, blando: false }; continue; } // «me quedan 2,000 pendientes»
      if (t.blando && previa.accion !== 'agregar' && !previa.debil) continue;
      // «agrega la factura como pendiente», «registra que pagué la luz»: manda el segundo verbo.
      const recurrente = act.ts.some(x => x.t === 'bandera' && x.b === 'recurrente');
      // «pagué la luz no quites el agua»: ese «no» es del verbo que viene.
      const no = act.ts.length && NIEGA.has(act.ts[act.ts.length - 1].p) ? act.ts.pop() : null;
      if (previa.accion === 'agregar' && !recurrente && ['falta', 'pagado'].includes(t.accion)) { act.marca = { ...t, i: previa.i, blando: false }; continue; }
      if (t.blando) continue;
      // Lo que quedó después del monto del verbo anterior («… 3,200 internet falta») es de este verbo si él no dice nada más.
      let mueve = [];
      const uNum = act.ts.map(x => x.t === 'num' && !x.noMonto).lastIndexOf(true);
      if (uNum >= 0 && !tieneConcepto(sig) && !montosDe(sig).length && tieneConcepto(act.ts.slice(0, uNum)) && tieneConcepto(act.ts.slice(uNum + 1))) { mueve = act.ts.slice(uNum + 1); act.ts = act.ts.slice(0, uNum + 1); }
      while (!mueve.length && act.ts.length && act.ts[act.ts.length - 1].t === 'pal' && ['y', 'e', 'que', 'tambien', 'ademas', 'luego', 'pero'].includes(act.ts[act.ts.length - 1].p)) act.ts.pop();
      // «… en el Popular y de ahí pagué»: ese «de ahí» es del verbo que viene.
      if (!mueve.length && act.ts[act.ts.length - 1]?.b === 'deAhi') { mueve = [act.ts.pop()]; if (['y', 'e'].includes(act.ts[act.ts.length - 1]?.p)) act.ts.pop(); }
      cierra(''); act.ts = no ? [...mueve, no] : mueve; act.marca = t;
      continue;
    }
    act.ts.push(t);
  }
  cierra('');
  return out;
}

// «30,000 en el Popular 9,000 en el BHD»: un saldo por cada cuenta. Si no se sabe cuál es cuál, no se elige ninguna.
function divideSaldo(f, cuentas) {
  if (f.accion !== 'saldo') return [f];
  const ms = menciones(f.ts, cuentas).filter((m, k, l) => !l.slice(0, k).some(o => o.ids.some(id => m.ids.includes(id))));
  if (ms.length < 2) return [f];
  const nMonto = f.ts.findIndex(t => t.t === 'num' && !t.noMonto), detras = nMonto >= 0 && nMonto < ms[0].desde;
  const cortes = detras ? ms.slice(0, -1).map(m => m.hasta) : ms.slice(1).map(m => m.desde);
  const une = t => t.t === 'mas' || (t.t === 'pal' && ['y', 'e', 'mas'].includes(t.p));
  const partes = [0, ...cortes].map((a, k) => { let l = f.ts.slice(a, cortes[k] ?? f.ts.length); while (l.length && une(l[0])) l = l.slice(1); while (l.length && une(l[l.length - 1])) l = l.slice(0, -1); return l; });
  if (partes.some(l => !montosDe(l).length)) return [{ ...f, mezcla: true }];
  return partes.map((ts, k) => ({ ...f, ts, marca: k ? null : f.marca, heredada: f.heredada || k > 0 }));
}

// «la luz 3,200 y el agua 700» son dos; «regalía y salario» es una sola cosa.
function parteY(tr, cuentas) {
  const accion = tr.marca?.accion || tr.accion;
  const partes = []; let resto = tr.ts;
  for (;;) {
    let corte = -1;
    for (let k = 1; k < resto.length - 1; k++) {
      if (resto[k].t !== 'pal' || !['y', 'e', 'ni', 'pero'].includes(resto[k].p)) continue;
      const a = resto.slice(0, k), b = resto.slice(k + 1), mA = montosDe(a).length > 0, mB = montosDe(b).length > 0;
      const cB = tieneConcepto(b), articulo = b[0]?.t === 'pal' && ['el', 'la', 'los', 'las', 'lo', 'a', 'al'].includes(b[0].p);
      if (!cB || (!tieneConcepto(a) && !mA)) continue;
      if (accion === 'saldo') { if (mA && mB && tieneConcepto(a)) corte = k; }
      else if (mA && mB) corte = k;
      else if (articulo && tieneConcepto(a)) corte = k;
      else if (!mA && !mB && tieneConcepto(a) && ['falta', 'saldado', 'quitar', 'pausar', 'reanudar', 'agregar'].includes(accion)) corte = k;
      if (corte >= 0) break;
    }
    if (corte < 0) { partes.push(resto); break; }
    partes.push(resto.slice(0, corte)); resto = resto.slice(corte + 1);
  }
  return partes.map((ts, i) => ({ ...tr, ts, seguida: i > 0 }));
}

/* analiza(texto, { hoy, cuentas }) -> { frases: [...], recortado }
   frase: { id, texto, accion, concepto, beneficiario, montos:[{centavos,moneda}], suma, fecha, fechaDicha, fechaAprox, diaDelMes, frecuencia, recurrente, sinCaja, cuentas:[ids], heredada, avisos } */
export function analiza(texto, { hoy, cuentas = [] } = {}) {
  const original = String(texto ?? '').normalize('NFC').slice(0, MAX_TEXTO);
  const crudas = [];
  let previa = null, contexto = null, fechaSuelta = null, titulo = null, fechaLista = null;
  const heredaLista = (b, tit) => !!tit || b.corte === ',' || b.corte === ';';
  const absorbe = (dest, tr) => { dest.ts = [...dest.ts, ...tr.ts]; };
  // Un verbo sin nombre propio que solo termina de explicar la frase anterior. Devuelve true si ya quedó dicho en ella.
  const dichoYa = (a, b) => { const p = b.filter(t => util(t) && !RUIDO_INICIO.has(t.p) && t.p !== 'todo').map(t => t.p); return p.every(w => a.some(t => t.t === 'pal' && t.p === w)); };
  const completa = (prev, marca, ts, con) => {
    const deCuenta = con ? sacaCuenta(ts, cuentas, 'otra') : null, sinCuenta = deCuenta ? ts.filter((_, k) => k < deCuenta.desde || k >= deCuenta.hasta) : ts;
    if (marca.incierto) return false;
    const nombra = tieneConcepto(sinCuenta) && !dichoYa(prev.ts, sinCuenta), une = () => absorbe(prev, { ts: ts.filter(t => t.t !== 'pal' || !prev.ts.some(x => x.t === 'pal' && x.p === t.p && util(t))) });
    // «no debo nada de luz, ya la pagué por el banco» y «ya pagué la luz, no debo nada»: es UN pago, no dos cosas.
    if (!nombra && prev.accion === 'saldado' && marca.accion === 'pagado') { une(); prev.pagoDicho = true; return true; }
    if (!nombra && prev.accion === 'pagado' && marca.accion === 'saldado') { une(); prev.sinDeuda = prev.pagoDicho = true; return true; }
    // «pagué 500 de una lámpara, no es recurrente» no quita nada; «los 15 fue un error, no es recurrente» sí.
    if (marca.noRec && !con && !montosDe(ts).length) {
      if (['nada', 'sin_verbo'].includes(prev.accion)) { prev.accion = 'quitar'; prev.marca = marca; } else if (['pagado', 'agregar'].includes(prev.accion)) prev.suelto = true; else return false;
      absorbe(prev, { ts }); return true;
    }
    // «saqué 800 del efectivo, los deposité en el Popular»: un solo pase entre sus cuentas.
    if (prev.accion === 'traspaso' && (['traspaso', 'cobrado'].includes(marca.accion) || /deposite|transferi|mande|envie/.test(marca.verbo))) {
      const antes = sacaTraslado(prev.ts, cuentas), t = sacaTraslado(ts, cuentas), m = montosDe(ts), mp = montosDe(prev.ts), resto = ts.filter(x => !t.usadas.has(x));
      if (t.destino.length && !antes.destino.length && !tieneConcepto(resto) && (!m.length || !mp.length || (m.length === 1 && mp.length === 1 && m[0].cent === mp[0].cent))) { absorbe(prev, { ts: mp.length ? ts.filter(x => x.t !== 'num') : ts }); return true; }
    }
    return false;
  };
  for (const base of trozos(fichas(original, cuentas))) {
    if (previa?.encabezado) titulo = previa.accion;                                                       // «Pagué:» y debajo la lista
    if (base.marca) titulo = null;
    else if (titulo) contexto = titulo;
    else if (['.', '!', '?', '¿', '¡', '\n'].includes(base.corte)) contexto = null;                       // un punto o un renglón nuevo cierran la lista: no se supone la acción
    const ts = base.ts.filter(t => t.t !== 'relleno');
    const montos = montosDe(ts), con = tieneConcepto(ts), cta = !base.marca && previa ? sacaCuenta(ts, cuentas, 'otra') : null;
    const banderas = ts.filter(t => t.t === 'bandera'), fechas = ts.filter(t => t.t === 'fecha');
    if (!base.marca) {
      const soloCuenta = cta && !tieneConcepto(ts.filter((_, k) => k < cta.desde || k >= cta.hasta));
      if (!con || soloCuenta) {
        // Un trozo sin nombre propio completa el anterior: su monto, su fecha, su cuenta o «sin contar la Caja».
        if (!montos.length && !fechas.length && !banderas.length && !soloCuenta) continue;
        // «20 dólares, 1,260 pesos»: el mismo pago en las dos monedas.
        const mp = previa ? montosDe(previa.ts) : [], dosMonedas = previa?.accion === 'pagado' && montos.length === 1 && mp.length === 1 && [montos[0].moneda, mp[0].moneda].sort().join() === 'DOP,USD';
        if (dosMonedas) { absorbe(previa, { ts }); continue; }
        if (previa && !previa.encabezado && (previa.accion === 'saldo' || !montos.length || !montosDe(previa.ts).length)) { absorbe(previa, { ts }); continue; }
        if (!montos.length && fechas.length) { fechaSuelta = fechas[fechas.length - 1]; continue; }
      } else if (base.corte === ')' && previa?.accion === 'pagado' && !montos.length && !tieneConcepto(previa.ts)) { absorbe(previa, { ts }); continue;   // «US$20 (1,260 pesos) a Nubelab»
      } else if (previa && !previa.encabezado && contexto && !montos.length && ts[0]?.t === 'pal' && ['de', 'del', 'por', 'para', 'con', 'desde'].includes(ts[0].p) && base.corte === ',') { absorbe(previa, { ts }); continue; }
      if (con && previa?.accion === 'saldo' && !montos.length) contexto = null;
    }
    // «Lo de Ana fue un gasto»: vale solo para el pago de Ana que ya se dijo.
    if (!base.marca && !montos.length && banderas.some(t => ['suelto', 'noSuelto'].includes(t.b))) {
      const nombre = ts.filter(t => util(t) && !RUIDO_INICIO.has(t.p)), de = nombre.length ? [...crudas].reverse().find(x => ['pagado', 'sin_verbo'].includes(x.accion) && nombre.every(t => x.ts.some(y => y.t === 'pal' && y.p === t.p))) : null;
      if (de) { de.propias = [...(de.propias || []), ...banderas]; contexto = null; continue; }
    }
    const accion = base.marca ? (base.marca.incierto ? (base.marca.accion === 'traspaso' ? 'nada' : null) : VERBO_DE[base.marca.accion]) : contexto;
    // «luz: 3,200 pagada»: el nombre vino antes de la coma o los dos puntos; el verbo y el monto son suyos.
    const deAntes = base.marca && !con && (ts.length || base.corte === ':') && previa && !previa.marca && ['nada', 'sin_verbo'].includes(previa.accion) && [',', ':'].includes(base.corte);
    // «la luz, el agua y el internet están pagados»: el verbo en plural alcanza a lo que se nombró justo antes sin verbo.
    if (base.marca && base.marca.i > (ts[0]?.i ?? Infinity) && /\b(?:estan|fueron|quedaron|quedan|siguen|faltan|pagad[oa]s|pendientes)\b/.test(base.marca.verbo) && base.corte === ',')
      for (let k = crudas.length - 1; k >= 0 && !crudas[k].marca && ['nada', 'sin_verbo'].includes(crudas[k].accion); k--) { crudas[k].accion = accion; if (crudas[k].corte !== ',') break; }
    if (deAntes) { absorbe(previa, { ts }); previa.accion = contexto = accion; previa.marca = base.marca; continue; }
    if (base.marca && previa && !previa.encabezado && completa(previa, base.marca, ts, con)) { contexto = previa.accion === 'sin_verbo' ? null : previa.accion; continue; }
    const partes = parteY({ ts, marca: base.marca, accion, corte: base.corte }, cuentas);
    // Una fecha dicha junto al verbo («ayer pagué: luz, agua») vale para la lista; la dicha al final de la lista también, y se avisa.
    const fEnLista = base.marca ? null : fechaLista;
    if (base.marca) { const nMonto = ts.findIndex(t => t.t === 'num' && !t.noMonto), nF = ts.findIndex(t => t.t === 'fecha'); fechaLista = nF >= 0 && (nMonto < 0 || nF < nMonto) ? ts[nF] : null; }
    else if (!heredaLista(base, titulo)) fechaLista = null;
    const fFinal = partes.length > 1 && !fEnLista ? partes[partes.length - 1].ts.find((t, k, l) => t.t === 'fecha' && montosDe(l.slice(0, k)).length) || null : null;
    for (const p of partes) {
      const f = { ts: p.ts, accion: accion || (montosDe(p.ts).length ? 'sin_verbo' : 'nada'), marca: p.seguida ? null : base.marca, debil: !!base.marca?.debil, heredada: !base.marca || p.seguida, corte: base.corte, i: p.ts[0]?.i ?? base.marca?.i ?? 0 };
      if (p.seguida && previa) { // comparte verbo: también la fecha, la cuenta y «como recurrente»
        const h = partes.flatMap(x => x.ts);
        f.heredaFecha = previa.ts.find(t => t.t === 'fecha') || h.find(t => t.t === 'fecha') || null;
        f.banderas = h.filter(t => t.t === 'bandera' && !DE_UNO.includes(t.b));
      } else if (partes.length > 1) f.banderas = partes.flatMap(x => x.ts).filter(t => t.t === 'bandera' && !DE_UNO.includes(t.b));
      else if (f.heredada && previa && contexto) f.banderas = (previa.banderas || previa.ts.filter(t => t.t === 'bandera')).filter(t => t.b === 'recurrente');
      // «… eso fue un gasto» tras varios pagos: es seguro del último; «todo eso» alcanza a todos.
      if (partes.length > 1 && !p.ts.some(t => DE_UNO.includes(t.b))) { const g = partes.flatMap(x => x.ts).filter(t => DE_UNO.includes(t.b)); if (g.some(t => t.todos)) f.banderas = [...(f.banderas || []), ...g]; else if (g.length) f.quizaSuelto = true; }
      if (fechaSuelta && !f.ts.some(t => t.t === 'fecha')) { f.ts = [fechaSuelta, ...f.ts]; }
      fechaSuelta = null;
      if (f.heredada && !f.heredaFecha && fEnLista && accion && heredaLista(base, titulo)) f.heredaFecha = fEnLista;
      // «la luz ya está paga, el internet no»: termina negado, así que es lo contrario. Con cualquier otro «no» suelto se pregunta: nunca se da por pagado.
      const uk = f.ts.map(util).lastIndexOf(true), negada = f.ts.some((t, k) => niega(f.ts, k));
      if (f.accion === 'pagado' && f.ts.some((t, k) => t.t === 'pal' && ['menos', 'excepto', 'salvo'].includes(t.p) && f.ts[k + 1]?.t !== 'num')) f.accion = 'sin_verbo';   // «todo menos el internet»
      const kSi = f.ts.findIndex(t => t.t === 'pal' && t.p === 'si');
      if (kSi > 0 && f.heredada && f.accion === 'falta') { f.accion = 'sin_verbo'; f.ts = f.ts.filter((_, k) => k !== kSi); }   // «no pagué la luz, el agua sí»
      if (negada && f.accion !== 'nada') {
        const alFinal = uk > 0 && ['no', 'tampoco'].includes(f.ts[uk].p) && f.heredada;
        if (f.accion === 'pagado') f.accion = alFinal ? 'falta' : 'sin_verbo';
        else f.accion = f.accion === 'falta' ? 'sin_verbo' : 'nada';
        f.negada = true;
        if (f.accion !== 'nada') f.ts = f.ts.filter((t, k) => !niega(f.ts, k));
      }
      f.encabezado = !!base.marca && !tieneConcepto(f.ts) && !montosDe(f.ts).length && MARCA_ACCION.includes(f.accion);
      // «… y de ahí pagué el alquiler»: sale de la cuenta a la que se acaba de pasar el dinero.
      if (f.accion === 'pagado' && f.ts.some(t => t.b === 'deAhi')) {
        f.pase = [...crudas].reverse().find(x => x.accion === 'traspaso' || (/deposite|transferi|mande|envie/.test(x.marca?.verbo || '') && sacaTraslado(x.ts, cuentas).destino.length)) || null;
        const k = crudas.indexOf(f.pase), dueno = crudas[k - 1];
        // «el alquiler 800: salió del efectivo, entró al Popular y de ahí lo pagué»: el nombre y el monto se dijeron antes del pase.
        if (f.pase && !tieneConcepto(f.ts) && !montosDe(f.ts).length && dueno && ['sin_verbo', 'nada', 'pagado'].includes(dueno.accion) && tieneConcepto(dueno.ts)) {
          absorbe(dueno, f); dueno.accion = 'pagado'; dueno.pase = f.pase; if (!montosDe(f.pase.ts).length) f.pase.montoDe = dueno; previa = f.pase; continue;
        }
      }
      crudas.push(f); previa = f;
    }
    if (fFinal) for (let k = crudas.length - 2; k >= 0; k--) {
      const c = crudas[k];
      if (c.accion !== accion || c.ts.some(t => t.t === 'fecha') || c.heredaFecha) break;
      c.heredaFecha = fFinal; c.fechaFinal = true;
      if (c.marca || !(c.corte === ',' || k >= crudas.length - partes.length)) break;
    }
    if (accion) contexto = accion;
  }
  // Un verbo repetido sin nada nuevo («… ya está pagado») no es otra frase; tampoco un título («Pagué:») que sí tuvo renglones debajo.
  const limpias = crudas.filter((f, k) => !(f.encabezado && ((crudas[k + 1]?.heredada && crudas[k + 1].accion === f.accion) || (crudas[k - 1] && crudas[k - 1].accion === f.accion))));
  const frases = [];
  // «Todo eso fue gasto» en su propia oración alcanza a los pagos anteriores.
  limpias.forEach((f, k) => { const b = f.ts.find(t => t.b === 'suelto' && t.todos); if (b) for (let j = k - 1; j >= 0 && limpias[j].accion === 'pagado'; j--) limpias[j].banderas = [...(limpias[j].banderas || []), b]; });
  limpias.forEach((f, k) => { if (f.accion === 'quitar' && !tieneConcepto(f.ts) && montosDe(f.ts).length && k && tieneConcepto(limpias[k - 1].ts)) f.conceptoDe = limpias[k - 1]; }); // «Nubelab 60 al mes, y quita el de 15»
  for (const f of limpias.flatMap(l => divideSaldo(l, cuentas))) { const x = cierraFrase(f, original, { hoy, cuentas }); if (x) frases.push({ id: 'r' + (frases.length + 1), ...x }); }
  return { frases: frases.slice(0, MAX_FRASES), recortado: String(texto ?? '').length > MAX_TEXTO || frases.length > MAX_FRASES };
}

function cierraFrase(f, original, { hoy, cuentas }) {
  let ts = f.ts, accion = f.accion;
  const banderas = [...ts.filter(t => t.t === 'bandera'), ...(f.banderas || []), ...(f.propias || [])], hay = b => banderas.some(x => x.b === b);
  const recurrente = banderas.some(b => b.b === 'recurrente') || (accion === 'agregar' && (banderas.some(b => b.b === 'frecuencia') || ts.some(t => t.t === 'fecha' && t.ref.k === 'cada')));
  const verbo = f.marca?.verbo || '', gasta = accion === 'pagado' && /\b(?:gast|compr)/.test(verbo) && !recurrente;
  const suelto = !recurrente && !hay('noSuelto') && (f.suelto || gasta || banderas.some(b => b.b === 'suelto') || (accion === 'agregar' && ts.some(t => t.t === 'pal' && t.p === 'gasto')));
  if (suelto && !f.marca?.incierto && ['agregar', 'sin_verbo', 'nada'].includes(accion) && (tieneConcepto(ts) || montosDe(ts).length)) accion = 'pagado';   // «lo de Norma 800 fue un gasto»
  const sinDeuda = accion === 'saldado' || !!f.sinDeuda;
  if (accion === 'saldado') accion = 'pagado';
  // Entre dos cuentas suyas no hay gasto: «transferí 1,000 del efectivo al Popular».
  const tras = accion === 'traspaso' || (accion === 'pagado' && /deposite|transferi|mande|envie/.test(verbo)) ? sacaTraslado(ts, cuentas) : null;
  if (accion === 'pagado' && tras?.origen.length && tras.destino.length && !tieneConcepto(ts.filter(t => !tras.usadas.has(t)))) accion = 'traspaso';
  // «el alquiler 6,300 salió del efectivo»: eso sí es un pago, y dice de dónde.
  const salio = accion === 'traspaso' && /^sali/.test(verbo) && !tras.destino.length && tieneConcepto(ts.filter(t => !tras.usadas.has(t)));
  if (salio) accion = 'pagado';
  // «cancelé la suscripción de…» es quitarla, no pagarla.
  if (accion === 'pagado' && recurrente && /cancele\b/.test(f.marca?.verbo || '')) accion = 'quitar';
  let cta = f.mezcla ? null : sacaCuenta(ts, cuentas, accion);
  // «cancelé el internet» puede ser pagarlo o darlo de baja: sin monto, se pregunta.
  if (accion === 'pagado' && /cancele\b/.test(f.marca?.verbo || '') && !montosDe(ts).length) accion = 'cancelado';
  // «deposité 3,000 en el BHD» pasa dinero a su propia cuenta: no es un gasto.
  if (accion === 'pagado' && /deposite\b/.test(f.marca?.verbo || '') && cta && cta.desde >= 0 && ts[cta.desde].p === 'en' && !tieneConcepto(ts.filter((_, k) => k < cta.desde || k >= cta.hasta))) accion = 'traspaso';
  // «… desde el Popular o fue desde el BHD»: dos cuentas para un pago; se pregunta cuál.
  let otras = [];
  if (accion === 'pagado' && cta?.desde >= 0 && /^(?:con|desde|por)$/.test(ts[cta.desde].p)) {
    const o = menciones(ts, cuentas).filter(m => m.desde >= cta.hasta && /^(?:con|desde|por)$/.test(ts[m.desde].p) && !m.ids.some(id => cta.ids.includes(id)));
    if (o.length) { const q = new Set(o.flatMap(m => ts.slice(m.desde, m.hasta))), c = new Set(ts.slice(cta.desde, cta.hasta)); otras = o.flatMap(m => m.ids); ts = ts.filter(t => !q.has(t)); cta = { ids: [...cta.ids, ...otras], desde: ts.findIndex(t => c.has(t)), hasta: 0 }; cta.hasta = cta.desde + c.size; }
  }
  // En un saldo: el signo, y lo que se dijo de más.
  let negativo = false, saldoRaro = !!f.mezcla;
  if (accion === 'saldo') {
    const dichas = new Set(menciones(ts, cuentas).flatMap(m => ts.slice(m.desde, m.hasta))), primero = ts.findIndex(t => t.t === 'num' && !t.noMonto), signo = ts[primero - 1]?.p === 'menos' ? ts[primero - 1] : null;
    const uno = ts.filter(t => t.t === 'num' && !t.noMonto).length === 1;
    negativo = !!signo || ts.some(t => t.t === 'num' && t.neg) || ts.some(t => t.t === 'pal' && /^(?:negativo|rojo|sobregir\w+)$/.test(t.p));
    const resto = ts.filter(t => t.t === 'pal' && t !== signo && !(dichas.has(t) && !EXCLUYE.has(t.p)) && !DE_SALDO.has(t.p));
    saldoRaro ||= resto.length > 0 || (negativo && !uno) || ['suelto', 'noSuelto', 'error', 'retracta', 'varias', 'recurrente', 'condicion', 'deAhi'].some(hay);
    if (cta && resto.some(t => EXCLUYE.has(t.p) && !(t.p === 'menos' && ts[ts.indexOf(t) + 1]?.p === 'de'))) cta = null;
    if (negativo && uno) ts = ts.map(t => (t.t === 'num' && !t.noMonto && t.cent > 0 ? { ...t, cent: -t.cent } : t));
  }
  if ((accion === 'traspaso' || salio) && tras) ts = ts.filter(t => !tras.usadas.has(t));
  else if (cta && cta.desde >= 0) ts = ts.filter((_, k) => k < cta.desde || k >= cta.hasta);
  const montos = montosDe(f.montoDe && !montosDe(ts).length ? f.montoDe.ts : ts), sentido = ['falta', 'agregar'].includes(accion) ? 1 : -1;
  const sirve = t => t && !(t.ref.k === 'estemes' && sentido < 0) && !(t.ref.rango && !recurrente && !banderas.some(b => b.b === 'frecuencia'));
  const fRef = ts.find(t => t.t === 'fecha' && sirve(t)) || (sirve(f.heredaFecha) ? f.heredaFecha : null) || (f.pase && f.pase !== f && [...f.pase.ts.filter(t => t.t === 'fecha'), f.pase.heredaFecha].find(sirve)) || null;   // «y de ahí pagué…»: el mismo día del pase
  const fecha = fRef ? resuelveFecha(fRef.ref, hoy, sentido) : null;
  const avisos = [];
  if (fRef && !fecha) avisos.push('No se entendió la fecha «' + original.slice(fRef.i, fRef.f) + '».');
  if (f.fechaFinal && fecha) avisos.push('La fecha «' + original.slice(fRef.i, fRef.f) + '» se tomó del final de la lista: revísela.');
  if (fRef?.ref.rango) avisos.push(`Entre el ${fRef.ref.d} y el ${fRef.ref.rango}: se espera el ${fRef.ref.d}.`);
  if (fRef?.ref.aprox) avisos.push('La fecha es aproximada: revísela.');
  if (montos.some(m => m.ilegible)) avisos.push('Un monto no se pudo leer: ' + montos.filter(m => m.ilegible).map(m => m.digitos).join(', ') + '.');
  // «20 dólares que fueron 1,260 pesos»: un solo pago; los pesos son los que salieron.
  let pesos = null;
  if (accion === 'pagado' && montos.length === 2 && !montos.some(m => m.ilegible) && montos.map(m => m.moneda).sort().join() === 'DOP,USD') { pesos = montos.find(m => m.moneda === 'DOP').cent; montos.splice(montos.findIndex(m => m.moneda === 'DOP'), 1); ts = ts.filter(t => t.t !== 'pal' || !/^(?:que|fue|fueron|son|eran|sea|equivalen?)$/.test(t.p)); }
  const con = accion === 'saldo' && cta ? '' : concepto(f.conceptoDe ? f.conceptoDe.ts : ts, original, accion === 'saldo' || montos.length > 1);
  if (f.mezcla) avisos.push('Nombró varias cuentas y no quedó claro cuánto hay en cada una: dígalas en renglones aparte.');
  // Suma: «800 más 300 más 75». En los saldos también suman la coma y la «y».
  const buenos = montos.filter(m => !m.ilegible), monedas = [...new Set(buenos.map(m => m.moneda || 'DOP'))];
  const unidos = buenos.length > 1 && !f.mezcla && buenos.slice(1).every((m, k) => { const ent = ts.filter(t => t.i > buenos[k].i && t.i < m.i); return ent.some(t => t.t === 'mas' || (t.t === 'pal' && t.p === 'mas')) || (accion === 'saldo' && !ent.some(util)); });
  const inicio = Math.min(...f.ts.map(t => t.i), f.marca?.i ?? Infinity), fin = Math.max(...f.ts.map(t => t.f), f.marca?.f ?? 0);
  const texto = original.slice(Number.isFinite(inicio) ? inicio : 0, fin).replace(/\s+/g, ' ').trim();
  if (accion === 'nada' || accion === 'sin_verbo' || f.encabezado) {
    if (!con && !buenos.length && !f.encabezado) return null;
    if (!buenos.length || f.encabezado) return base('nada');
  }
  if (accion === 'saldo' && !buenos.length) return base('nada');
  return base(accion);
  // «por el banco» sin decir cuál: solo se ofrecen los bancos. «de ahí»: la cuenta del pase anterior.
  function cuentasDichas(a) {
    if ((a === 'traspaso' || salio) && tras) return tras.origen;
    if (cta?.ids.length) return cta.ids;
    if (f.pase) return sacaTraslado(f.pase.ts, cuentas).destino;
    return a === 'pagado' && banderas.some(b => b.b === 'porBanco') ? cuentas.filter(c => c.tipo === 'banco' && (c.moneda || 'DOP') === 'DOP').map(c => c.id) : [];
  }
  function base(a) {
    const pasado = f.pase ? montosDe(f.pase.ts).filter(m => !m.ilegible) : [];
    const raro = ['pagado', 'falta', 'traspaso'].includes(a) && RARO.test(plano(con)) || (a === 'saldo' && saldoRaro);
    return { texto, negada: !!f.negada, raro, retracta: hay('retracta'), noSuelto: hay('noSuelto'), quizaSuelto: !!f.quizaSuelto && !suelto, condicion: hay('condicion') || ts.some(t => t.t === 'pal' && ['cuando', 'hasta', 'apenas'].includes(t.p)) || (!!fRef && (['mes', 'finmes'].includes(fRef.ref.k) || (fRef.ref.k === 'rel' && fRef.ref.n > 0))), negativo, pesos, accion: a, concepto: con, beneficiario: a === 'pagado' ? beneficiario(ts, original) : '',
      montos: buenos.map(m => ({ centavos: m.cent, moneda: m.moneda || 'DOP' })), suma: unidos && monedas.length === 1 ? buenos.reduce((s, m) => s + m.cent, 0) : null,
      ilegible: montos.some(m => m.ilegible), fecha, fechaDicha: !!fRef, diaDelMes: fRef && ['cada', 'dia', 'abs'].includes(fRef.ref.k) ? fRef.ref.d : null, frecuencia: banderas.find(b => b.b === 'frecuencia')?.v || (fRef?.ref.k === 'cada' ? 'mensual' : null),
      recurrente, sinCaja: banderas.some(b => b.b === 'sinCaja'), cuentas: cuentasDichas(a), destinos: a === 'traspaso' && tras ? tras.destino : [], retiro: a === 'traspaso' && !!f.marca?.retiro,
      suelto: suelto && a === 'pagado',
      // «Gasto de imprenta 600»: no dice si ya se pagó (se pregunta), pero ya lo llamó gasto: no se le busca compromiso.
      llamaGasto: !recurrente && !hay('noSuelto') && /\bgastos? (?:de|del|en|por|con|para)\b/.test(plano(texto)), sinDeuda: sinDeuda && a === 'pagado', pagoDicho: !!f.pagoDicho, varias: a === 'pagado' && banderas.some(b => b.b === 'varias'), error: banderas.some(b => b.b === 'error'), montoDelPase: a === 'pagado' && pasado.length === 1 ? pasado[0].cent : null, heredada: f.heredada, debil: f.debil, avisos };
  }
}
