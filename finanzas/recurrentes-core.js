/* Pagos recurrentes que se autovalidan cuando llega el asiento contable del banco.
   Módulo puro: sin DOM, sin red, sin reloj, sin base de datos. Sirve igual en el navegador (global DcarelaRecurrentes)
   y en Node (CommonJS), para copiarlo tal cual al servidor.
   Montos en centavos enteros; fechas «AAAA-MM-DD»; el «hoy» siempre llega por parámetro.
   Nunca escribe en ningún sitio: devuelve decisiones y registros de auditoría para que quien lo llame los guarde. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.DcarelaRecurrentes = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = 1;
  const FRECUENCIAS = { semanal: 0, quincenal: 0, mensual: 1, bimestral: 2, trimestral: 3, semestral: 6, anual: 12 };
  const ESTADOS = ['programado', 'esperando_asiento', 'pagado_automatico', 'pagado_manual', 'vencido_sin_asiento', 'requiere_revision', 'pausado'];
  const UMBRAL_AUTO = 75;
  const GRACIA_DIAS = 10;
  const FX_TOLERANCIA_PCT = 8;

  // ---- Fechas (UTC puro, sin zona horaria)
  const FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;
  function dias(fecha) { const m = FECHA.exec(String(fecha || '')); if (!m) return null; const t = Date.UTC(+m[1], +m[2] - 1, +m[3]); const d = new Date(t); return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? Math.round(t / 86400000) : null; }
  function deDias(n) { return new Date(n * 86400000).toISOString().slice(0, 10); }
  function sumaDias(fecha, n) { const d = dias(fecha); return d === null ? null : deDias(d + n); }
  function difDias(a, b) { const x = dias(a), y = dias(b); return x === null || y === null ? null : x - y; }
  function finDeMes(anio, mes) { return new Date(Date.UTC(anio, mes, 0)).getUTCDate(); }
  function fechaMes(anio, mes, dia) { const d = Math.min(dia, finDeMes(anio, mes)); return `${String(anio).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`; }
  function sumaMeses(anio, mes, n) { const t = anio * 12 + (mes - 1) + n; return [Math.floor(t / 12), (t % 12) + 1]; }

  // ---- Texto
  function norm(t) { return String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function distancia(a, b) {
    if (a === b) return 0; if (Math.abs(a.length - b.length) > 2) return 3;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const cur = [i]; for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
    return prev[b.length];
  }
  // 'exacta' = la palabra clave entera aparece; 'parecida' = solo parte o con una letra distinta; null = nada.
  function coincidePalabra(clave, comercio) {
    const k = norm(clave), c = norm(comercio);
    if (!k || !c) return null;
    if ((' ' + c + ' ').includes(' ' + k + ' ') || c.includes(k)) return 'exacta';
    const kt = k.split(' '), ct = c.split(' ');
    const exactos = kt.filter(t => ct.includes(t)).length;
    if (exactos === kt.length) return 'exacta';
    const cerca = kt.filter(t => t.length >= 5 && ct.some(u => u.length >= 5 && distancia(t, u) <= 2)).length;
    if (exactos + cerca === kt.length && cerca > 0) return 'parecida';
    if (kt.length > 1 && exactos >= Math.ceil(kt.length / 2)) return 'parecida';
    return null;
  }

  // ---- Modelo
  function entero(v) { return Number.isSafeInteger(v) ? v : (typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v) : null); }

  function validaRecurrente(d) {
    const e = [];
    if (!d || typeof d !== 'object') return ['Falta el pago recurrente.'];
    if (!String(d.nombre || '').trim()) e.push('Falta el nombre.');
    if (!(d.frecuencia in FRECUENCIAS)) e.push('La frecuencia no es válida.');
    if (dias(d.inicio) === null) e.push('La fecha de inicio no es válida.');
    if (d.fin && dias(d.fin) === null) e.push('La fecha final no es válida.');
    if (d.fin && dias(d.inicio) !== null && dias(d.fin) < dias(d.inicio)) e.push('La fecha final es anterior al inicio.');
    if (d.frecuencia === 'semanal') { if (!(Number.isInteger(d.diaEsperado) && d.diaEsperado >= 0 && d.diaEsperado <= 6)) e.push('El día de la semana debe ir de 0 (domingo) a 6.'); }
    else if (!(Number.isInteger(d.diaEsperado) && d.diaEsperado >= 1 && d.diaEsperado <= 31)) e.push('El día del mes debe ir de 1 a 31.');
    const mon = d.moneda || 'DOP';
    if (mon !== 'DOP' && mon !== 'USD') e.push('La moneda debe ser DOP o USD.');
    const fijo = entero(d.montoCentavos), min = entero(d.montoMinCentavos), max = entero(d.montoMaxCentavos);
    if ((min === null) !== (max === null)) e.push('Un rango necesita mínimo y máximo.');
    if (min !== null && max !== null && min > max) e.push('El mínimo es mayor que el máximo.');
    if (fijo === null && min === null) e.push('Falta el monto o el rango.');
    if (fijo !== null && fijo <= 0) e.push('El monto debe ser mayor que cero.');
    if (min !== null && min <= 0) e.push('El rango debe ser mayor que cero.');
    if (d.toleranciaPct != null && !(d.toleranciaPct >= 0 && d.toleranciaPct <= 50)) e.push('La tolerancia debe estar entre 0 y 50 %.');
    for (const k of ['toleranciaDias', 'diasAntes']) if (d[k] != null && !(Number.isInteger(d[k]) && d[k] >= 0 && d[k] <= 15)) e.push(`${k === 'diasAntes' ? 'Los días de anticipo' : 'La tolerancia de días'} deben ir de 0 a 15.`);
    if (!(Array.isArray(d.palabras) && d.palabras.some(p => norm(p))) && !d.cuentaId) e.push('Indique palabras del comercio o la cuenta; sin ellas no se puede emparejar con seguridad.');
    return e;
  }

  function normalizaRecurrente(d) {
    const errores = validaRecurrente(d);
    if (errores.length) return { error: errores };
    const fijo = entero(d.montoCentavos), min = entero(d.montoMinCentavos), max = entero(d.montoMaxCentavos);
    return {
      recurrente: {
        id: String(d.id || ''), nombre: String(d.nombre).trim().slice(0, 80), frecuencia: d.frecuencia, diaEsperado: d.diaEsperado,
        inicio: d.inicio, fin: d.fin || null, moneda: d.moneda || 'DOP',
        montoCentavos: fijo, montoMinCentavos: min, montoMaxCentavos: max,
        toleranciaPct: d.toleranciaPct ?? 2, toleranciaCentavos: entero(d.toleranciaCentavos) ?? 0, toleranciaDias: d.toleranciaDias ?? 3, diasAntes: d.diasAntes ?? 3,
        cuentaId: d.cuentaId || null, palabras: [...new Set((d.palabras || []).map(p => String(p).trim()).filter(p => norm(p)))],
        pausado: d.pausado === true,
      },
    };
  }

  // Fechas esperadas dentro de [desde, hasta]. El período es el mes («2026-12») o, en semanal, la fecha.
  function periodosEsperados(def, desde, hasta) {
    const a = dias(desde), b = dias(hasta), ini = dias(def.inicio);
    if (a === null || b === null || ini === null || b < a) return [];
    const fin = def.fin ? dias(def.fin) : Infinity;
    const out = [];
    const mete = (fecha, periodo) => { const n = dias(fecha); if (n >= Math.max(a, ini) && n <= Math.min(b, fin)) out.push({ periodo, fecha }); };
    if (def.frecuencia === 'semanal') {
      const dow = n => (((n + 4) % 7) + 7) % 7; // 1970-01-01 fue jueves
      let n = Math.max(a, ini); n += (def.diaEsperado - dow(n) + 7) % 7;
      for (; n <= Math.min(b, fin); n += 7) out.push({ periodo: deDias(n), fecha: deDias(n) });
      return out;
    }
    const [ai, am] = [new Date((a - 40) * 86400000).getUTCFullYear(), new Date((a - 40) * 86400000).getUTCMonth() + 1];
    const meses = FRECUENCIAS[def.frecuencia] || 1;
    const [ii, im] = [new Date(ini * 86400000).getUTCFullYear(), new Date(ini * 86400000).getUTCMonth() + 1];
    for (let k = 0; k < 600; k++) {
      const [y, m] = sumaMeses(ai, am, k);
      if (dias(fechaMes(y, m, 1)) > b + 1) break;
      const delta = (y * 12 + m) - (ii * 12 + im);
      if (delta < 0 || delta % (def.frecuencia === 'quincenal' ? 1 : meses) !== 0) continue;
      const p = `${y}-${String(m).padStart(2, '0')}`;
      mete(fechaMes(y, m, def.diaEsperado), p);
      if (def.frecuencia === 'quincenal') { const seg = def.diaEsperado + 15; if (seg <= 31) mete(fechaMes(y, m, seg), p + '-b'); else mete(fechaMes(y, m, seg - 30), p + '-b'); }
    }
    return out.sort((x, y) => x.fecha.localeCompare(y.fecha));
  }

  function proximoVencimiento(def, hoy) { return periodosEsperados(def, hoy, sumaDias(hoy, 800) || hoy)[0] || null; }

  // ---- Puntuación de un asiento contra una fecha esperada
  function rangoMonto(def) {
    if (def.montoMinCentavos != null && def.montoMaxCentavos != null) return [def.montoMinCentavos, def.montoMaxCentavos];
    const base = def.montoCentavos, tol = Math.round(base * (def.toleranciaPct || 0) / 100) + (def.toleranciaCentavos || 0);
    return [base - tol, base + tol];
  }
  function montoEnPesos(def, asiento, tasaUsd) {
    // Devuelve { centavos, estimado, falta } en la moneda de la definición.
    const m = asiento.moneda || 'DOP', cant = Math.abs(asiento.montoCentavos);
    if (m === (def.moneda || 'DOP')) return { centavos: cant, estimado: false };
    if (!(tasaUsd > 0)) return { centavos: null, estimado: true, falta: true };
    return m === 'USD' ? { centavos: Math.round(cant * tasaUsd), estimado: true } : { centavos: Math.round(cant / tasaUsd), estimado: true };
  }

  function puntua(defIn, asiento, fechaEsperada, op = {}) {
    const def = defIn.toleranciaDias === undefined ? normalizaRecurrente(defIn).recurrente || defIn : defIn;
    const razones = [], problemas = [];
    let puntaje = 0;
    const fa = asiento.fecha, dd = difDias(fa, fechaEsperada);
    // Fecha
    let fechaEstado = 'fuera';
    if (dd !== null) {
      if (dd >= -def.diasAntes && dd <= def.toleranciaDias) { fechaEstado = 'ok'; puntaje += 15; razones.push('fecha_en_ventana'); }
      else if (dd > def.toleranciaDias && dd <= def.toleranciaDias + (op.graciaDias ?? GRACIA_DIAS)) { fechaEstado = 'tarde'; puntaje += 5; razones.push('asiento_tardio'); }
    }
    // Monto
    const mp = montoEnPesos(def, asiento, op.tasaUsd);
    const [lo, hi] = rangoMonto(def);
    let montoEstado = 'distinto';
    if (mp.falta) { montoEstado = 'sin_tasa'; razones.push('dolares_sin_tasa'); }
    else if (mp.centavos >= lo && mp.centavos <= hi) { montoEstado = 'ok'; puntaje += 40; razones.push('monto_en_rango'); }
    else if (mp.estimado) {
      const ref = def.montoCentavos ?? Math.round((lo + hi) / 2), tol = Math.round(ref * (op.fxTolerancia ?? FX_TOLERANCIA_PCT) / 100);
      if (Math.abs(mp.centavos - ref) <= tol || (mp.centavos >= lo - tol && mp.centavos <= hi + tol)) { montoEstado = 'ok'; puntaje += 35; razones.push('monto_estimado_en_pesos'); }
      else razones.push('monto_distinto');
    } else razones.push('monto_distinto');
    if (mp.estimado && montoEstado === 'ok') razones.push('conversion_estimada');
    // Palabras del comercio
    let palabras = 'sin';
    if (def.palabras.length) {
      const r = def.palabras.map(p => coincidePalabra(p, asiento.comercio));
      if (r.includes('exacta')) { palabras = 'exacta'; puntaje += 30; razones.push('palabra_exacta'); }
      else if (r.includes('parecida')) { palabras = 'parecida'; puntaje += 12; razones.push('comercio_parecido'); }
      else { palabras = 'ninguna'; razones.push('comercio_no_coincide'); }
    }
    // Cuenta
    let cuenta = 'sin';
    if (def.cuentaId) {
      if (asiento.cuentaId && asiento.cuentaId === def.cuentaId) { cuenta = 'ok'; puntaje += 15; razones.push('cuenta_coincide'); }
      else { cuenta = 'distinta'; puntaje -= 20; razones.push(asiento.cuentaId ? 'cuenta_distinta' : 'cuenta_desconocida'); }
    }
    if (!def.palabras.length && cuenta === 'ok') puntaje += 30; // sin palabras, la cuenta carga el peso
    puntaje = Math.max(0, Math.min(100, puntaje));
    const base = { puntaje, razones, fechaEstado, montoEstado, palabras, cuenta, estimado: mp.estimado === true };
    const identifica = palabras === 'exacta' || (palabras === 'sin' && cuenta === 'ok');
    const candidato = identifica || palabras === 'parecida';
    return { ...base, identifica, candidato, auto: identifica && montoEstado === 'ok' && fechaEstado === 'ok' && cuenta !== 'distinta' && puntaje >= (op.umbralAuto ?? UMBRAL_AUTO) };
  }

  // ---- Estados
  const ACTIVOS = new Set(['pagado_automatico', 'pagado_manual']);
  const clave = (id, periodo) => id + '|' + periodo;

  function estadoPeriodo(def, periodo, fechaEsperada, hoy, registros = []) {
    const mios = registros.filter(r => r.recurrenteId === def.id && r.periodo === periodo);
    const pago = mios.find(r => ACTIVOS.has(r.estado));
    if (pago) return { estado: pago.estado, registro: pago };
    const rev = mios.find(r => r.estado === 'requiere_revision');
    if (rev) return { estado: 'requiere_revision', registro: rev };
    if (def.pausado) return { estado: 'pausado' };
    const dd = difDias(hoy, fechaEsperada);
    if (dd < -def.diasAntes) return { estado: 'programado' };
    if (dd <= def.toleranciaDias) return { estado: 'esperando_asiento' };
    return { estado: 'vencido_sin_asiento' };
  }

  function esSalida(a) { return a && a.signo !== 1 && a.tipo !== 'entrada' && a.tipo !== 'deposito' && a.tipo !== 'transferencia_recibida' && a.tipo !== 'reverso' && Number.isSafeInteger(a.montoCentavos) && a.montoCentavos !== 0 && !!a.id && dias(a.fecha) !== null; }

  /* Concilia asientos contra pagos recurrentes.
     entrada: { recurrentes, asientos, registros, hoy, tasaUsd, ahora }
     salida:  { nuevos: [registro], auditoria: [entrada], estados: [{recurrenteId, periodo, fecha, estado}] }
     Es idempotente: con los `registros` resultantes aplicados, volver a correr no produce nada nuevo. */
  function concilia({ recurrentes = [], asientos = [], registros = [], hoy, tasaUsd, ahora } = {}, op = {}) {
    const defs = recurrentes.map(r => (r.toleranciaDias === undefined ? normalizaRecurrente(r).recurrente : r)).filter(Boolean);
    const sello = ahora || hoy;
    const usados = new Set(registros.filter(r => r.estado !== 'deshecho' && r.estado !== 'descartado' && r.asientoId).map(r => r.asientoId));
    const bloqueos = new Set(registros.filter(r => r.estado === 'deshecho' || r.estado === 'descartado').map(r => clave(r.recurrenteId, r.periodo) + '|' + r.asientoId));
    const nuevos = [], auditoria = [];
    const aplicados = [...registros];
    const audita = (e) => auditoria.push({ version: VERSION, en: sello, ...e });
    const lista = asientos.filter(esSalida).slice().sort((x, y) => (x.fecha + x.id).localeCompare(y.fecha + y.id));

    for (const a of lista) {
      if (usados.has(a.id)) continue;
      // Candidatos: cada definición con una fecha esperada cercana.
      const cands = [];
      for (const def of defs) {
        if (def.pausado) continue;
        const ventana = (def.frecuencia === 'semanal' ? 7 : 40) + GRACIA_DIAS + def.toleranciaDias;
        for (const p of periodosEsperados(def, sumaDias(a.fecha, -ventana), sumaDias(a.fecha, ventana))) {
          const dd = difDias(a.fecha, p.fecha);
          if (dd < -def.diasAntes || dd > def.toleranciaDias + GRACIA_DIAS) continue;
          if (bloqueos.has(clave(def.id, p.periodo) + '|' + a.id)) continue;
          const s = puntua(def, a, p.fecha, { ...op, tasaUsd });
          if (s.candidato || s.identifica) cands.push({ def, p, s });
        }
      }
      if (!cands.length) continue;
      cands.sort((x, y) => y.s.puntaje - x.s.puntaje || Math.abs(difDias(a.fecha, x.p.fecha)) - Math.abs(difDias(a.fecha, y.p.fecha)));
      const mejor = cands[0], empate = cands.length > 1 && cands[1].s.puntaje >= mejor.s.puntaje - 10 && cands[1].def.id !== mejor.def.id;
      const { def, p, s } = mejor;
      const yaPagado = vigentes(aplicados).some(r => r.recurrenteId === def.id && r.periodo === p.periodo && ACTIVOS.has(r.estado));
      let accion, motivo;
      if (empate) { accion = 'revision'; motivo = 'ambiguo_entre_recurrentes'; }
      else if (yaPagado) { accion = 'revision'; motivo = 'cargo_duplicado'; }
      else if (s.auto) { accion = 'pagar'; motivo = s.estimado ? 'emparejado_con_conversion_estimada' : 'emparejado'; }
      else if (s.palabras === 'parecida') { accion = 'revision'; motivo = 'comercio_parecido'; }
      else if (s.montoEstado === 'sin_tasa') { accion = 'revision'; motivo = 'dolares_sin_tasa'; }
      else if (s.identifica && s.montoEstado === 'distinto') { accion = 'revision'; motivo = 'monto_distinto'; }
      else if (s.identifica && s.fechaEstado === 'tarde') { accion = 'revision'; motivo = 'asiento_tardio'; }
      else if (s.identifica && s.cuenta === 'distinta') { accion = 'revision'; motivo = 'cuenta_distinta'; }
      else { accion = 'revision'; motivo = 'puntaje_bajo'; }
      const reg = {
        id: `rec:${def.id}:${p.periodo}:${a.id}`, recurrenteId: def.id, periodo: p.periodo, fechaEsperada: p.fecha, asientoId: a.id,
        estado: accion === 'pagar' ? 'pagado_automatico' : 'requiere_revision', motivo, puntaje: s.puntaje, razones: s.razones,
        montoAsientoCentavos: Math.abs(a.montoCentavos), monedaAsiento: a.moneda || 'DOP', decididoEn: sello,
      };
      nuevos.push(reg); aplicados.push(reg); usados.add(a.id);
      audita({ tipo: 'decision', recurrenteId: def.id, periodo: p.periodo, asientoId: a.id, accion, motivo, puntaje: s.puntaje, razones: s.razones });
    }

    const estados = [];
    if (hoy) for (const def of defs) {
      for (const p of periodosEsperados(def, sumaDias(hoy, -62), sumaDias(hoy, 62))) {
        estados.push({ recurrenteId: def.id, periodo: p.periodo, fecha: p.fecha, ...estadoPeriodo(def, p.periodo, p.fecha, hoy, vigentes(aplicados)) });
      }
    }
    return { nuevos, auditoria, estados };
  }

  // ---- Acciones del dueño (siempre devuelven un registro nuevo; nada se edita en sitio)
  function deshacer(registro, { ahora, motivo } = {}) {
    if (!registro || !ACTIVOS.has(registro.estado)) return { error: 'Solo se puede deshacer un pago ya registrado.' };
    const r = { ...registro, id: registro.id + ':deshecho', estado: 'deshecho', motivo: motivo || 'deshecho_por_el_dueno', decididoEn: ahora || null, deshaceA: registro.id };
    return { registro: r, auditoria: { version: VERSION, en: ahora || null, tipo: 'deshacer', recurrenteId: registro.recurrenteId, periodo: registro.periodo, asientoId: registro.asientoId, accion: 'deshacer', motivo: r.motivo } };
  }
  function resuelveRevision(registro, decision, { ahora } = {}) {
    if (!registro || registro.estado !== 'requiere_revision') return { error: 'Ese registro no está esperando revisión.' };
    if (decision !== 'aprobar' && decision !== 'descartar') return { error: 'La decisión debe ser aprobar o descartar.' };
    const r = { ...registro, id: registro.id + ':' + decision, estado: decision === 'aprobar' ? 'pagado_manual' : 'descartado', motivo: decision === 'aprobar' ? 'aprobado_por_el_dueno' : 'descartado_por_el_dueno', decididoEn: ahora || null, resuelve: registro.id };
    return { registro: r, auditoria: { version: VERSION, en: ahora || null, tipo: 'revision', recurrenteId: registro.recurrenteId, periodo: registro.periodo, asientoId: registro.asientoId, accion: decision, motivo: r.motivo } };
  }
  // Los registros en bruto incluyen las huellas de revisión resueltas o deshechas; esto deja solo el estado vigente.
  function vigentes(registros = []) {
    const reemplazados = new Set();
    for (const r of registros) { if (r.deshaceA) reemplazados.add(r.deshaceA); if (r.resuelve) reemplazados.add(r.resuelve); }
    return registros.filter(r => !reemplazados.has(r.id) && r.estado !== 'deshecho' && r.estado !== 'descartado');
  }
  function ultimoEmparejamiento(registros, recurrenteId) {
    return vigentes(registros).filter(r => r.recurrenteId === recurrenteId && ACTIVOS.has(r.estado)).sort((a, b) => String(b.decididoEn).localeCompare(String(a.decididoEn)))[0] || null;
  }

  return {
    VERSION, ESTADOS, FRECUENCIAS: Object.keys(FRECUENCIAS), UMBRAL_AUTO,
    validaRecurrente, normalizaRecurrente, periodosEsperados, proximoVencimiento, puntua, estadoPeriodo, concilia, deshacer, resuelveRevision, vigentes, ultimoEmparejamiento,
    _util: { norm, coincidePalabra, dias, sumaDias, difDias },
  };
});
