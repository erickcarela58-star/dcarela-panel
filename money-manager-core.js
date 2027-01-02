(function(root, factory) {
  const finance = typeof module === "object" && module.exports
    ? require("./finance-core.js")
    : root?.DcarelaFinanceCore;
  const api = factory(finance);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.DcarelaMoneyManagerCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function(financeCore) {
  "use strict";

  if (!financeCore) throw new Error("Money Manager necesita finance-core.js.");

  const number = value => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  };
  const text = value => String(value ?? "").trim();
  const lower = value => text(value).toLocaleLowerCase("es");
  const monthKey = value => financeCore.businessDay(value).slice(0, 7);
  const activeState = value => !["anulada", "anulado", "cancelada", "cancelado", "pagada", "pagado", "saldada", "saldado", "liquidada", "liquidado", "inactiva", "inactivo", "eliminada", "eliminado"]
    .includes(lower(value));

  function monthBounds(month) {
    const safe = /^\d{4}-\d{2}$/.test(text(month)) ? text(month) : financeCore.businessDay(new Date()).slice(0, 7);
    const [year, monthNumber] = safe.split("-").map(Number);
    const lastDay = new Date(year, monthNumber, 0).getDate();
    return { month: safe, from: `${safe}-01`, to: `${safe}-${String(lastDay).padStart(2, "0")}` };
  }

  function sourceOf(movement) {
    if (movement?.origen === "pos_venta") return "venta_automatica";
    if (movement?.tipo === "transferencia") return "transferencia";
    if (["conciliacion", "reconciliacion", "ajuste"].includes(lower(movement?.origen))
      || /^ajuste(?:_|$)/.test(lower(movement?.tipo))) return "conciliacion";
    if (["asistente", "ia"].includes(lower(movement?.origen))) return "asistente";
    if (["pos", "windows", "caja"].includes(lower(movement?.origen))) return "caja_windows";
    return "manual";
  }

  function activeMovements(rows) {
    return financeCore.deduplicateMovements(rows)
      .filter(financeCore.isActiveMovement)
      .sort((left, right) => `${right.fecha || ""} ${right.hora || ""}`.localeCompare(`${left.fecha || ""} ${left.hora || ""}`));
  }

  function summarizeMovements(rows, month) {
    const range = monthBounds(month);
    const totals = financeCore.summarizeMovements(rows, range.from, range.to);
    const movements = totals.movements;
    const income = totals.ingresos_centavos;
    const expenses = totals.gastos_centavos;
    const transfers = movements.filter(item => item.tipo === "transferencia").reduce((sum, item) => sum + number(item.monto_centavos), 0);
    const sales = movements.filter(item => sourceOf(item) === "venta_automatica").reduce((sum, item) => sum + number(item.monto_centavos), 0);
    const manualIncome = movements.filter(item => item.tipo === "ingreso" && item.afecta_resultado !== false && sourceOf(item) !== "venta_automatica")
      .reduce((sum, item) => sum + number(item.monto_centavos), 0);
    return { ...range, movements, income, expenses, transfers, sales, manualIncome, result: income - expenses };
  }

  function accountSummary(accounts, projectedMovements) {
    const rows = (accounts || []).filter(item => item.estado !== "eliminada");
    const balances = rows.map(account => ({
      ...account,
      effective_balance_cents: financeCore.effectiveAccountBalance(account, projectedMovements || []),
    }));
    const netWorth = balances.filter(item => item.incluir_en_total && financeCore.accountCurrency(item) === 'DOP')
      .reduce((sum, item) => sum + item.effective_balance_cents, 0);
    const cardDebt = balances.filter(item => item.tipo === "tarjeta_credito" && financeCore.accountCurrency(item) === 'DOP')
      .reduce((sum, item) => sum + Math.max(0, -item.effective_balance_cents), 0);
    const available = balances.filter(item => item.tipo !== "tarjeta_credito" && item.incluir_en_total && financeCore.accountCurrency(item) === 'DOP')
      .reduce((sum, item) => sum + item.effective_balance_cents, 0);
    const availableByCurrency = financeCore.accountTotalsByCurrency(rows, projectedMovements || [], item => item.tipo !== 'tarjeta_credito' && item.incluir_en_total);
    return { rows: balances, netWorth, cardDebt, available, availableByCurrency };
  }

  const KEYWORD_STOPWORDS = new Set([
    "para", "como", "desde", "hasta", "entre", "sobre", "tras", "bajo", "pago", "pagos",
    "cuota", "cuotas", "factura", "facturas", "recibo", "consumo", "banco", "popular",
    "banreservas", "transferencia", "efectivo", "cheque", "pendiente", "abono", "mensual", "quincenal",
    "semanal", "estudio", "central", "plaza", "artesanal", "carela", "dcarela", "local",
    "enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre",
    "octubre", "noviembre", "diciembre", "prestamo", "prestamos", "deuda", "servicio",
    "servicios", "suscripcion", "compra", "cargo", "credito", "debito", "identificar",
    "motor", "medico", "viajante", "gasto", "proveedor",
    "por", "con", "sin", "del", "las", "los", "una", "uno", "unos", "unas", "the", "and",
    "com", "net", "org", "www", "dop", "usd", "eirl", "srl", "inc", "corp"
  ]);

  const KEYWORD_SYNONYM_GROUPS = [
    { key: "fotoquimsa", phrases: ["fotoquimsa", "ramon martinez", "viajante fotoquimsa", "quimsa"], tokens: ["fotoquimsa", "quimsa"] },
    { key: "alquiler", phrases: ["alquiler", "renta", "arrendamiento", "factura local", "pago local", "pago del local", "alquiler local", "renta local", "local comercial"], tokens: ["alquiler", "renta", "arrendamiento"] },
    { key: "pion", phrases: ["pion", "motoprestamo", "motoprestamos", "motoprestamos pion"], tokens: ["pion", "motoprestamo", "motoprestamos"] },
    { key: "paredes", phrases: ["paredes", "adrian paredes", "adrian paredes prestamos"], tokens: ["paredes", "adrian"] },
    { key: "edeeste", phrases: ["edeeste", "edeste", "energia electrica", "factura luz"], tokens: ["edeeste", "edeste"] },
    { key: "wind", phrases: ["wind", "wind telecom", "windtelecom"], tokens: ["wind", "windtelecom"] },
    { key: "claro", phrases: ["claro", "codetel", "claro dominicana"], tokens: ["claro", "codetel"] },
    { key: "altice", phrases: ["altice", "tricom"], tokens: ["altice", "tricom"] },
    { key: "adobe", phrases: ["adobe", "creative cloud", "lightroom", "photoshop", "acrobat"], tokens: ["adobe", "lightroom", "photoshop", "acrobat"] },
    { key: "antigravity", phrases: ["google antigravity", "google ai pro", "google ai ultra", "google one"], tokens: ["antigravity", "googleone"] },
    { key: "chatgpt", phrases: ["chatgpt", "openai", "codex"], tokens: ["chatgpt", "openai", "codex"] },
    { key: "claude", phrases: ["claude", "anthropic", "antropic"], tokens: ["claude", "anthropic", "antropic"] },
    { key: "viegas", phrases: ["viegas", "viegas academy", "skool", "skool.com"], tokens: ["viegas", "skool"] },
    { key: "contable", phrases: ["contable", "contabilidad", "contador", "iguala contable", "auditoria"], tokens: ["contable", "contabilidad", "contador", "auditoria"] },
    { key: "nomina", phrases: ["nomina", "salario", "salarios", "sueldo", "sueldos", "quincena", "empleada", "empleados", "empleado"], tokens: ["nomina", "salario", "salarios", "sueldo", "sueldos", "quincena"] },
    { key: "genesis", phrases: ["genesis", "genesis br\u0069to"], tokens: ["genesis"] },
    { key: "google", phrases: ["google", "google cloud", "google workspace", "gsuite", "gemini"], tokens: ["google", "gsuite", "gemini"] },
    { key: "apple", phrases: ["apple", "icloud", "apple.com", "itunes", "app store"], tokens: ["apple", "icloud", "itunes"] },
    { key: "meta", phrases: ["meta", "facebook", "facebk", "instagram"], tokens: ["meta", "facebook", "facebk", "instagram"] },
    { key: "microsoft", phrases: ["microsoft", "office 365", "microsoft 365", "onedrive"], tokens: ["microsoft", "onedrive"] },
    { key: "agua", phrases: ["inapa", "caasd", "coraasan", "botellon", "botellones"], tokens: ["inapa", "caasd", "coraasan", "botellon", "botellones"] },
    { key: "basura", phrases: ["basura", "ayuntamiento", "recogida de basura"], tokens: ["basura", "ayuntamiento"] }
  ];

  function normalizeKeywordText(value) {
    return lower(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9.]+/g, " ").replace(/\s+/g, " ").trim();
  }

  function parseExplicitKeywords(rawValue) {
    const items = Array.isArray(rawValue)
      ? rawValue
      : typeof rawValue === "string"
        ? rawValue.split(/[,;\n|]+/)
        : [];
    return [...new Set(items.map(v => normalizeKeywordText(v).replace(/\./g, " ").replace(/\s+/g, " ").trim()).filter(v => v.length >= 2))];
  }

  function extractLineNumbers(value) {
    const matches = String(value || "").match(/\b\d{4}\b/g) || [];
    return [...new Set(matches.filter(n => {
      const y = Number(n);
      return !(y >= 2020 && y <= 2035);
    }))];
  }

  function isSyntheticTaxMovement(movement) {
    const id = text(movement?.id);
    const desc = normalizeKeywordText(movement?.descripcion);
    return id.endsWith("-tax") || text(movement?.subtipo) === "impuesto_dgii_020" || desc.startsWith("impuesto dgii 0.20");
  }

  function extractCommitmentKeywords(item) {
    const raw = item?.raw && typeof item.raw === "object" ? item.raw : (item || {});
    const meta = raw?.metadata && typeof raw.metadata === "object" ? raw.metadata : {};
    // Nota libre suele mencionar bancos ("Popular") o fechas y generaría falsos positivos.
    const headingParts = [
      item?.name,
      raw?.nombre,
      raw?.concepto,
      raw?.descripcion,
      raw?.acreedor,
      raw?.proveedor,
      raw?.grupo_factura,
      raw?.recurrenteNombre,
      raw?.recurrente_nombre,
      meta?.acreedor,
      meta?.proveedor
    ].filter(Boolean);
    const explicitList = [
      ...parseExplicitKeywords(item?.palabras_clave ?? item?.palabrasClave ?? item?.keywords),
      ...parseExplicitKeywords(raw?.palabras_clave ?? raw?.palabrasClave ?? raw?.keywords),
      ...parseExplicitKeywords(meta?.palabras_clave ?? meta?.palabrasClave ?? meta?.keywords)
    ];
    const headingNorm = normalizeKeywordText(headingParts.join(" "));
    const baseWords = headingNorm
      .replace(/\./g, " ")
      .split(/\s+/)
      .filter(w => w.length >= 4 && !KEYWORD_STOPWORDS.has(w) && !/^\d+$/.test(w));

    const phrases = new Set(explicitList.filter(k => k.includes(" ")));
    const tokens = new Set([...baseWords, ...explicitList.filter(k => !k.includes(" "))]);
    const groups = new Set();
    const paddedHeading = ` ${headingNorm} ${explicitList.join(" ")} `;

    for (const grp of KEYWORD_SYNONYM_GROUPS) {
      const hitPhrase = grp.phrases.some(p => paddedHeading.includes(` ${p} `));
      const hitToken = grp.tokens.some(t => tokens.has(t));
      if (hitPhrase || hitToken) {
        groups.add(grp.key);
        grp.phrases.forEach(p => { if (p.includes(" ")) phrases.add(p); });
        grp.tokens.forEach(t => tokens.add(t));
      }
    }

    const lineNumbers = extractLineNumbers(`${headingParts.join(" ")} ${explicitList.join(" ")}`);
    return {
      phrases: [...phrases],
      tokens: [...tokens],
      explicit: [...new Set(explicitList)],
      lineNumbers,
      groups: [...groups],
      headingNorm
    };
  }

  function targetKeywordContext(target) {
    if (typeof target === "string") {
      const norm = normalizeKeywordText(target);
      return { norm, tokens: norm.replace(/\./g, " ").split(/\s+/).filter(Boolean), lineNumbers: extractLineNumbers(target), rawText: target };
    }
    const meta = target?.metadata && typeof target.metadata === "object" ? target.metadata : {};
    const fields = [
      target?.name,
      target?.nombre,
      target?.concepto,
      target?.descripcion,
      target?.payee,
      target?.proveedor,
      target?.acreedor,
      target?.recurrenteNombre,
      target?.recurrente_nombre,
      target?.referencia,
      meta?.acreedor,
      meta?.proveedor,
      meta?.merchant,
      ...(Array.isArray(target?.palabras_clave) ? target.palabras_clave : []),
      ...(Array.isArray(target?.raw?.palabras_clave) ? target.raw.palabras_clave : []),
      target?.raw?.nombre,
      target?.raw?.concepto,
      target?.raw?.acreedor,
      target?.raw?.proveedor
    ].filter(Boolean);
    const rawText = fields.join(" ");
    const norm = normalizeKeywordText(rawText);
    return { norm, tokens: norm.replace(/\./g, " ").split(/\s+/).filter(Boolean), lineNumbers: extractLineNumbers(rawText), rawText };
  }

  function matchesCommitmentKeywords(commitmentOrKw, target) {
    if (!target) return { matched: false, score: 0, matchedTerms: [] };
    if (typeof target === "object" && isSyntheticTaxMovement(target)) {
      return { matched: false, score: 0, matchedTerms: [] };
    }
    const kw = Array.isArray(commitmentOrKw?.tokens) ? commitmentOrKw : extractCommitmentKeywords(commitmentOrKw);
    if (!kw.phrases.length && !kw.tokens.length && !kw.explicit.length) {
      return { matched: false, score: 0, matchedTerms: [] };
    }
    const ctx = targetKeywordContext(target);
    if (!ctx.norm) return { matched: false, score: 0, matchedTerms: [] };

    if (kw.groups.includes("edeeste")) {
      const descNorm = normalizeKeywordText(typeof target === "object" ? (target?.descripcion || target?.name || "") : target);
      const descTokens = descNorm.replace(/\./g, " ").split(/\s+/).filter(Boolean);
      const hasCasa = ctx.tokens.includes("casa") || descTokens.includes("casa");
      const hasCommercial = descTokens.some(t => t === "estudio" || t === "local" || t === "dcarela") ||
        (!hasCasa && ctx.tokens.some(t => t === "edeeste" || t === "edeste" || t === "estudio" || t === "local"));
      if (hasCasa && !hasCommercial) return { matched: false, score: 0, matchedTerms: [] };
    }

    if (kw.groups.includes("alquiler")) {
      const idText = normalizeKeywordText(typeof target === "object"
        ? [target?.descripcion, target?.name, target?.nombre, target?.concepto, target?.payee, target?.proveedor, target?.acreedor].filter(Boolean).join(" ")
        : target);
      const hasOtherDomain = /\b(nomina|salario|salarios|sueldo|sueldos|contable|contabilidad|contador|auditoria|prestaciones|vacaciones|genesis|ashley|denni)\b/.test(idText);
      const hasExplicitRent = /\b(alquiler|renta|arrendamiento|local)\b/.test(idText);
      if (hasOtherDomain && !hasExplicitRent) return { matched: false, score: 0, matchedTerms: [] };
    }

    if (kw.groups.includes("contable")) {
      const idText = normalizeKeywordText(typeof target === "object"
        ? [target?.descripcion, target?.name, target?.nombre, target?.concepto, target?.payee, target?.proveedor, target?.acreedor].filter(Boolean).join(" ")
        : target);
      const hasOtherDomain = /\b(alquiler|renta|arrendamiento|nomina|sueldo|sueldos|salario|salarios|genesis|ashley)\b/.test(idText);
      const hasExplicitAccounting = /\b(contable|contabilidad|contador|auditoria|denni)\b/.test(idText);
      if (hasOtherDomain && !hasExplicitAccounting) return { matched: false, score: 0, matchedTerms: [] };
    }

    if (kw.lineNumbers.length > 0 && ctx.lineNumbers.length > 0) {
      const commonLine = kw.lineNumbers.some(n => ctx.lineNumbers.includes(n));
      if (!commonLine) return { matched: false, score: 0, matchedTerms: [] };
    }

    const padded = ` ${ctx.norm.replace(/\./g, " ")} `;
    const paddedRawNorm = ` ${ctx.norm} `;
    const targetTokenSet = new Set(ctx.tokens);
    let score = 0;
    const matchedTerms = [];

    for (const phrase of kw.phrases) {
      if (padded.includes(` ${phrase} `) || paddedRawNorm.includes(` ${phrase} `)) {
        score += 3;
        matchedTerms.push(phrase);
      }
    }

    for (const token of kw.tokens) {
      if (targetTokenSet.has(token)) {
        score += 2;
        if (!matchedTerms.includes(token)) matchedTerms.push(token);
      } else if (token.length >= 5) {
        const stemHit = ctx.tokens.some(t => t.length >= 5 && (t.startsWith(token) || token.startsWith(t)) && Math.min(t.length, token.length) >= 5);
        if (stemHit) {
          score += 1;
          if (!matchedTerms.includes(token)) matchedTerms.push(token);
        }
      }
    }

    if (kw.lineNumbers.some(n => ctx.lineNumbers.includes(n))) {
      score += 2;
    }

    return { matched: score >= 2, score, matchedTerms };
  }

  function itemPreferenceRank(item) {
    const positiveBonus = Math.max(0, number(item?.outstanding), number(item?.periodAmount)) > 0 ? 10 : 0;
    const loanBonus = isLoanType(item?.type) || item?.capital != null || Number(item?.raw?.cuotas_totales) > 0 ? 4 : 0;
    const sourceScore = item?.source === "factura" ? 3 : item?.source === "compromiso" ? 2 : 1;
    const keywordBonus = Array.isArray(item?.raw?.palabras_clave) && item.raw.palabras_clave.length > 0 ? 1 : 0;
    return positiveBonus + loanBonus + sourceScore + keywordBonus;
  }

  function duplicateRefFrom(item) {
    const raw = item?.raw || {};
    return {
      id: item.id,
      legacyId: item.legacyId || (item.source === "factura" ? text(raw.id || raw.obligacionId) : "") || null,
      recurringId: item.recurringId || (item.source === "planificado" ? text(raw.id || raw.recurrenteId) : "") || null,
      nativeId: item.source === "compromiso" ? text(item.id || raw.id) : null,
      source: item.source,
      name: item.name
    };
  }

  function effectiveObligationAmount(item) {
    if (!item || typeof item !== "object") return 0;
    const out = Number(item.outstanding);
    const per = number(item.periodAmount);
    if (isLoanType(item.type)) return Number.isSafeInteger(out) ? Math.max(0, out) : per;
    if (Number.isSafeInteger(out) && out > 0) return out;
    if (per > 0) return per;
    return Math.max(0, Number.isSafeInteger(out) ? out : 0);
  }

  function deduplicateObligationItems(items) {
    const ordered = items.slice().sort((a, b) => itemPreferenceRank(b) - itemPreferenceRank(a));
    const kept = [];
    for (const item of ordered) {
      if (!item?.active) {
        kept.push(item);
        continue;
      }
      const amtA = effectiveObligationAmount(item);
      const dueA = text(item.due);
      const monthA = dueA.slice(0, 7);
      const existing = kept.find(prev => {
        if (!prev?.active) return false;
        // Solo colapsa duplicados entre colecciones distintas y con mismo monto/vencimiento.
        if (prev.source === item.source) return false;
        const dueB = text(prev.due);
        const monthB = dueB.slice(0, 7);
        const sameDue = Boolean(dueA && dueB && dueA === dueB);
        const amtB = effectiveObligationAmount(prev);
        if (amtB === 0 && amtA > 0) return false;
        if (amtA > 0 && amtB > 0 && Math.abs(amtA - amtB) > 100) return false;
        const sameMonthAndAmount = Boolean(monthA && monthB && monthA === monthB && amtA > 0 && amtB > 0 && Math.abs(amtA - amtB) <= 100);
        if (!sameDue && !sameMonthAndAmount) return false;
        const hit = matchesCommitmentKeywords(prev, item);
        return hit.matched;
      });
      if (!existing) {
        kept.push(item);
      } else {
        const refs = Array.isArray(existing.duplicateRefs) ? existing.duplicateRefs : [];
        refs.push(duplicateRefFrom(item));
        existing.duplicateRefs = refs;
      }
    }
    return kept;
  }

  function linkedPaymentsForCommitment(item, { commitmentPayments = [], costPayments = [], movements = [], costObligations = [] } = {}) {
    if (!item) return [];
    const raw = item.raw || {};
    if (item.source === 'tarjeta') return activeMovements(movements).filter(m => m.tipo === 'transferencia'
      && text(m.cuenta_destino_id) === text(raw.cuenta_tarjeta_id)).map(m => ({
        id:m.id,movimientoId:m.id,fecha:financeCore.businessDay(m.fecha),monto_centavos:m.monto_centavos,
        descripcion:m.descripcion || 'Pago de tarjeta',estado:m.estado,linkedBy:'direct',metodoPago:'transferencia',matchedTerms:[]
      }));
    const dupRefs = Array.isArray(item.duplicateRefs) ? item.duplicateRefs : [];
    const facturaIds = new Set([
      item.source === "factura" ? text(raw.id || raw.obligacionId || item.legacyId) : "",
      ...dupRefs.map(d => text(d.legacyId))
    ].filter(Boolean));
    const nativeIds = new Set([
      item.source === "compromiso" ? text(raw.id || item.id) : "",
      ...dupRefs.map(d => text(d.nativeId))
    ].filter(Boolean));
    const recurringIds = new Set([
      item.recurringId,
      raw.recurrente_id,
      raw.recurrenteId,
      ...dupRefs.map(d => text(d.recurringId))
    ].map(text).filter(Boolean));

    const siblingFacturaIds = new Set();
    for (const ob of costObligations) {
      const recId = text(ob?.recurrenteId || ob?.recurrente_id);
      const obId = text(ob?.id || ob?.obligacionId);
      if (recId && recurringIds.has(recId) && obId && !facturaIds.has(obId)) {
        siblingFacturaIds.add(obId);
      }
    }

    const out = [];
    const seenIds = new Set();
    const seenMovementIds = new Set();
    const seenDayAmount = new Set();

    const pushRow = row => {
      const key = `${row.linkedBy}:${row.id}`;
      if (seenIds.has(key)) return;
      seenIds.add(key);
      if (row.movimientoId) seenMovementIds.add(text(row.movimientoId));
      const dayAmt = row.fecha && Number.isSafeInteger(row.monto_centavos) ? `${row.fecha}|${row.monto_centavos}` : "";
      if (dayAmt) seenDayAmount.add(dayAmt);
      out.push(row);
    };

    for (const p of costPayments) {
      const obId = text(p?.obligacionId || p?.obligacion_id);
      if (!obId || (!facturaIds.has(obId) && !siblingFacturaIds.has(obId))) continue;
      const isDirect = facturaIds.has(obId);
      pushRow({
        id: text(p?.id || p?.pagoId || `${obId}:${p?.pagadoEn || p?.fecha}`),
        fecha: financeCore.businessDay(p?.pagadoEn || p?.fecha || p?.created_at || "") || text(p?.pagadoEn || p?.fecha),
        monto_centavos: number(p?.montoCentavos ?? p?.monto_centavos),
        descripcion: text(p?.nota || p?.referencia || item.name),
        estado: text(p?.estado || "Registrado"),
        metodoPago: text(p?.metodoPago || p?.metodo_pago),
        referencia: text(p?.referencia),
        movimientoId: text(p?.movimientoId || p?.movimiento_id) || null,
        linkedBy: isDirect ? "direct" : "sibling",
        matchedTerms: []
      });
    }

    for (const p of commitmentPayments) {
      const cId = text(p?.compromiso_id || p?.compromisoId);
      if (!cId || !nativeIds.has(cId)) continue;
      pushRow({
        id: text(p?.id || `${cId}:${p?.fecha}`),
        fecha: financeCore.businessDay(p?.fecha || p?.created_at || "") || text(p?.fecha),
        monto_centavos: number(p?.monto_centavos ?? p?.montoCentavos),
        descripcion: text(p?.nota || item.name),
        estado: text(p?.estado || "Registrado"),
        metodoPago: text(p?.metodo_pago || p?.metodoPago),
        referencia: text(p?.referencia),
        movimientoId: text(p?.movimiento_id || p?.movimientoId) || null,
        linkedBy: "direct",
        matchedTerms: []
      });
    }

    const kw = extractCommitmentKeywords(item);
    const claimedByOtherIds = new Set();
    for (const p of costPayments || []) {
      const oid = text(p?.obligacionId || p?.obligacion_id);
      if (oid && !facturaIds.has(oid) && !siblingFacturaIds.has(oid)) {
        const pMid = text(p?.movimientoId || p?.movimiento_id);
        if (pMid) claimedByOtherIds.add(pMid);
      }
    }
    for (const o of costObligations || []) {
      const oid = text(o?.id || o?.obligacionId);
      if (oid && !facturaIds.has(oid) && !siblingFacturaIds.has(oid)) {
        const pMid = text(o?.ultimo_pago_movimiento_id || o?.ultimoPagoMovimientoId);
        if (pMid) claimedByOtherIds.add(pMid);
      }
    }
    for (const p of commitmentPayments || []) {
      const cid = text(p?.compromiso_id || p?.compromisoId);
      if (cid && !nativeIds.has(cid)) {
        for (const cand of [p?.movimiento_id, p?.movimientoId, ...(Array.isArray(p?.ledger_ids) ? p.ledger_ids : [])]) {
          const pMid = text(cand);
          if (pMid) claimedByOtherIds.add(pMid);
        }
      }
    }

    for (const m of activeMovements(movements)) {
      if (m?.tipo && m.tipo !== "gasto") continue;
      if (isSyntheticTaxMovement(m)) continue;
      const mid = text(m?.id);
      if (mid && seenMovementIds.has(mid)) continue;
      const mDate = financeCore.businessDay(m?.fecha || m?.created_at || "") || text(m?.fecha);
      const mCents = number(m?.monto_centavos ?? m?.montoCentavos);
      const directOb = text(m?.obligacion_id || m?.obligacionId);
      const directComp = text(m?.compromiso_id || m?.compromisoId);
      const directRec = text(m?.recurrente_id || m?.recurrenteId);
      const explicitMatch =
        (directOb && (facturaIds.has(directOb) || siblingFacturaIds.has(directOb))) ||
        (directComp && nativeIds.has(directComp)) ||
        (directRec && recurringIds.has(directRec));

      if (!explicitMatch) {
        if (directOb || directComp) continue;
        if (mid && claimedByOtherIds.has(mid)) continue;
        if (mDate && mCents > 0 && seenDayAmount.has(`${mDate}|${mCents}`)) continue;
      }

      const hit = explicitMatch ? { matched: true, matchedTerms: [] } : matchesCommitmentKeywords(kw, m);
      if (!hit.matched) continue;

      pushRow({
        id: mid || `${mDate}:${mCents}`,
        fecha: mDate,
        monto_centavos: mCents,
        descripcion: text(m?.descripcion || m?.payee || m?.categoria || item.name),
        estado: explicitMatch ? "Vinculado en libro" : "Asociado por palabras clave",
        metodoPago: text(m?.metodo_pago || m?.metodoPago),
        referencia: text(m?.referencia),
        movimientoId: mid || null,
        linkedBy: explicitMatch ? "direct" : "keyword",
        matchedTerms: hit.matchedTerms || []
      });
    }

    return out.sort((a, b) => String(b.fecha || "").localeCompare(String(a.fecha || "")));
  }

  function matchFixedCommitmentForMovement(movementOrText, items = []) {
    const activeItems = (items || []).filter(item => item && item.active !== false);
    if (!activeItems.length) return null;
    const target = typeof movementOrText === "string" ? { descripcion: movementOrText } : (movementOrText || {});
    if (isSyntheticTaxMovement(target)) return null;
    const expectedCents = number(target?.monto_centavos ?? target?.montoCentavos);
    const scored = [];
    for (const item of activeItems) {
      const hit = matchesCommitmentKeywords(item, target);
      if (!hit.matched) continue;
      let bonus = 0;
      const refCents = number(item.periodAmount || item.outstanding);
      if (expectedCents > 0 && refCents > 0 && Math.abs(expectedCents - refCents) <= Math.max(100, Math.round(refCents * 0.1))) {
        bonus = 1;
      }
      scored.push({ item, score: hit.score + bonus, matchedTerms: hit.matchedTerms });
    }
    if (!scored.length) return null;
    scored.sort((a, b) => b.score - a.score);
    if (scored.length > 1 && scored[0].score === scored[1].score) return null;
    return scored[0];
  }

  function legacyObligation(item) {
    const state = lower(item?.estado || "pendiente");
    const due = financeCore.businessDay(item?.venceEn || item?.vence_en || item?.fechaVencimiento || item?.proximo_vencimiento || "");
    const balance = number(item?.saldoCentavos ?? item?.saldo_centavos ?? item?.saldoPendienteCentavos ?? item?.saldo_pendiente_centavos ?? item?.montoCentavos ?? item?.monto_centavos);
    return {
      id: `legacy:${item?.id || item?.obligacionId || item?.concepto || due}`,
      legacyId: item?.id || item?.obligacionId || null,
      source: "factura",
      name: item?.concepto || item?.descripcion || "Obligacion",
      type: lower(item?.tipo || item?.categoria),
      due,
      periodAmount: balance,
      outstanding: balance,
      active: balance > 0 && state !== "pago_por_verificar" && activeState(state),
      state,
      raw: item,
    };
  }

  function nativeCommitment(item) {
    const state = lower(item?.estado || (item?.activo === false ? "inactivo" : "activo"));
    const outstanding = item?.saldo_pendiente_centavos == null ? null : number(item.saldo_pendiente_centavos);
    const loan = isLoanType(item?.tipo);
    const oneTime = ["unica", "unico", "una vez", "única", "único", "one_time", "once"].includes(lower(item?.frecuencia || item?.frequency));
    const complete = number(item?.cuotas_totales) > 0 && number(item?.cuotas_pagadas) >= number(item.cuotas_totales);
    const settled = (loan && (outstanding === 0 || (complete && outstanding == null))) || (oneTime && outstanding === 0);
    const periodAmount = number(item?.monto_centavos);
    return {
      id: text(item?.id),
      source: "compromiso",
      name: item?.nombre || "Compromiso",
      type: lower(item?.tipo),
      due: financeCore.businessDay(item?.proximo_vencimiento || item?.fecha_inicio || ""),
      periodAmount: loan && outstanding != null ? Math.min(periodAmount, Math.max(0, outstanding)) : periodAmount,
      outstanding,
      capital: item?.capital_pendiente_centavos == null ? null : number(item.capital_pendiente_centavos),
      active: item?.activo !== false && activeState(state) && !settled,
      needsReview: loan && complete && outstanding > 0,
      state,
      raw: item,
    };
  }

  function isLoanType(value) {
    // "Deuda de internet" o "cuota de servicio" no clasifican un prestamo.
    return ["prestamo", "prestamos", "loan"].includes(lower(value).normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
  }

  function plannedObligation(item) {
    return {
      id: `plan:${item?.id || item?.recurrenteId || item?.nombre}`,
      recurringId: item?.id || item?.recurrenteId || null,
      source: "planificado",
      name: item?.nombre || item?.descripcion || "Pago planificado",
      type: lower(item?.categoria || item?.tipo || "servicio"),
      due: financeCore.businessDay(item?.proximaFecha || item?.proxima_fecha || ""),
      periodAmount: number(item?.montoEstimadoCentavos ?? item?.monto_estimado_centavos),
      outstanding: number(item?.montoEstimadoCentavos ?? item?.monto_estimado_centavos),
      active: item?.activo !== false && item?.activo !== 0,
      state: "previsto",
      raw: item,
    };
  }

  function creditCardSchedule({ accounts = [], cards = [], movements = [], asOf = financeCore.businessDay(new Date()) } = {}) {
    const month = monthBounds(String(asOf).slice(0, 7));
    return accounts.filter(a => a.tipo === 'tarjeta_credito' && a.estado !== 'eliminada' && a.activa !== false).map(account => {
      const card = cards.find(c => text(c.cuenta_id || c.cuentaId || c.id) === text(account.id)) || {};
      const balance = financeCore.effectiveAccountBalance(account, movements);
      const debt = Number.isSafeInteger(balance) ? Math.max(0, -balance) : null;
      const day = Number(card.dia_pago ?? account.dia_pago);
      const explicit=text(card.proximo_vencimiento || card.fecha_vencimiento);
      let due = Number.isInteger(day) && day >= 1 && day <= 31
        ? `${month.month}-${String(Math.min(day, Number(month.to.slice(-2)))).padStart(2, '0')}` : '';
      if(due && due < String(asOf).slice(0,10)){
        const [year,m]=month.month.split('-').map(Number),next=monthBounds(new Date(Date.UTC(year,m,1)).toISOString().slice(0,7));
        due=`${next.month}-${String(Math.min(day,Number(next.to.slice(-2)))).padStart(2,'0')}`;
      }
      const explicitDate=new Date(explicit+'T12:00:00Z');
      if(/^\d{4}-\d{2}-\d{2}$/.test(explicit)&&Number.isFinite(explicitDate.valueOf())&&explicitDate.toISOString().slice(0,10)===explicit)due=explicit;
      return { account, card, accountId:account.id, currency:financeCore.accountCurrency(account), debt, due };
    });
  }

  function obligationSummary({
    commitments = [],
    accounts = [],
    cards = [],
    asOf,
    costObligations = [],
    costRecurrents = [],
    month,
    movements = null,
    costPayments = [],
    commitmentPayments = [],
    excludeCoveredByMovements = false,
    // Estados de cuenta vigentes de las tarjetas (los trae el servidor). Sin ellos la tarjeta no entra en los totales.
    estadosTarjeta = [],
  } = {}) {
    const range = monthBounds(month);
    const native = commitments.map(nativeCommitment);
    const nativeIds = new Set(native.map(item => item.id).filter(Boolean));
    const legacy = costObligations.map(legacyObligation)
      .filter(item => !nativeIds.has(text(item.legacyId)));
    const materializedRecurringKeys = new Set(costObligations.flatMap(item => {
      const recurringId = text(item?.recurrenteId || item?.recurrente_id);
      const due = financeCore.businessDay(item?.venceEn || item?.vence_en || item?.fechaVencimiento || "");
      // Una fecha movida desde el teléfono guarda la original: el plan de esa cuota no vuelve como otra deuda.
      const original = financeCore.businessDay(item?.venceOriginal || "");
      return [text(item?.periodoClave || item?.periodo_clave), recurringId && due ? `${recurringId}:${due}` : "",
        recurringId && original ? `${recurringId}:${original}` : ""];
    }).filter(Boolean));
    // Algunas facturas anteriores no guardaron recurrenteId. El mismo concepto
    // y vencimiento ya materializados representan esa cuota, incluso si fue
    // pagada parcialmente. No se infiere un pago ni se modifica su saldo.
    const materializedNames = new Set(costObligations.flatMap(item => {
      const name = lower(item?.concepto || item?.descripcion).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ");
      return [item?.venceEn || item?.vence_en || item?.fechaVencimiento, item?.venceOriginal]
        .map(d => financeCore.businessDay(d || "")).map(due => name && due ? `${name}|${due}` : "");
    }).filter(Boolean));
    const planned = costRecurrents.map(plannedObligation).filter(item => {
      if (!item.active || !item.due || item.periodAmount <= 0) return false;
      if (item.recurringId && materializedRecurringKeys.has(`${text(item.recurringId)}:${item.due}`)) return false;
      const name = lower(item.name).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ");
      if (materializedNames.has(`${name}|${item.due}`)) return false;
      return item.due <= range.to;
    });
    const dedupedActive = deduplicateObligationItems([...native, ...legacy, ...planned].filter(item => item.active));
    const activeMovs = Array.isArray(movements) ? movements : [];
    // El gasto con que se pagó una cuota desde el teléfono ya corrió su fecha: no tapa la siguiente por parecido.
    // Si ese pago se deshizo, tampoco: la cuota volvió a deberse.
    const usadosEnCuotas = new Set(commitmentPayments.filter(p => p?.vencimiento_pagado)
      .map(p => text(p.movimiento_id || p.movimiento_revertido)).filter(Boolean));
    const movsQueCubren = usadosEnCuotas.size ? activeMovs.filter(m => !usadosEnCuotas.has(text(m?.id))) : activeMovs;
    const paidObligationMonthKeys = new Set(
      costObligations
        .filter(o => ["pagada", "pagado"].includes(lower(o?.estado)) || Number(o?.saldoCentavos ?? o?.saldo_centavos) === 0)
        .map(o => {
          const kw = extractCommitmentKeywords({ name: o?.concepto || o?.descripcion || "", raw: o });
          const d = financeCore.businessDay(o?.venceEn || o?.vence_en || "");
          const key = kw.groups[0] || kw.tokens[0] || "";
          return key && d ? `${key}|${d.slice(0, 7)}|${kw.lineNumbers.join(",")}` : "";
        })
        .filter(Boolean)
    );
    const positiveGroups = new Set();
    for (const item of dedupedActive) {
      if (effectiveObligationAmount(item) <= 0) continue;
      const kw = extractCommitmentKeywords(item);
      for (const g of kw.groups) positiveGroups.add(g);
    }
    const nonZeroPreferred = dedupedActive.filter(item => {
      if (effectiveObligationAmount(item) > 0) return true;
      const kw = extractCommitmentKeywords(item);
      return !kw.groups.some(g => positiveGroups.has(g));
    });
    const SUPPLIER_DEBT_GROUPS = new Set(["fotoquimsa", "pion", "paredes"]);
    const SUPPLIER_DEBT_TYPES = new Set(["deuda", "proveedor", "compra", "cheque", "factura_proveedor", "credito", "cuentas_por_pagar"]);
    const allItemsInScope = [...native, ...legacy, ...planned];
    let rows = excludeCoveredByMovements ? nonZeroPreferred.filter(item => {
      if (!item.due || item.due > range.to) return true;
      // 36.19: con un abono anotado a ESTA cuota, mientras falte dinero la fila sigue; el gasto del abono no la tapa.
      if (item.source === "compromiso" && number(item.raw?.pago_periodo_centavos) > 0
        && String(item.raw.pago_periodo_vencimiento || "").slice(0, 10) === item.due
        && obligationDueAmount(item, estadosTarjeta, asOf).amount > 0) return true;
      const kw = extractCommitmentKeywords(item);
      const itemGroup = kw.groups[0] || kw.tokens[0] || "";
      const normType = lower(item.type).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      // Un pendiente escrito a mano por el dueño solo se cierra con su pago: nunca se oculta porque otro gasto se le parezca.
      const skipFuzzySuppression =
        text(item.raw?.source) === "panel_telefono" ||
        isLoanType(item.type) ||
        SUPPLIER_DEBT_TYPES.has(normType) ||
        kw.groups.some(g => SUPPLIER_DEBT_GROUPS.has(g));
      const isFrequent = /^(quincenal|semanal|biweekly|weekly)$/i.test(text(item.raw?.frecuencia || item.raw?.frequency)) || /quincen/i.test(text(item.name));
      const groupMonthCount = itemGroup
        ? allItemsInScope.filter(other => {
            const okw = extractCommitmentKeywords(other);
            return (okw.groups[0] || okw.tokens[0] || "") === itemGroup && text(other.due).slice(0, 7) === item.due.slice(0, 7);
          }).length
        : 0;
      if (!skipFuzzySuppression && itemGroup && !isFrequent && groupMonthCount <= 1 && paidObligationMonthKeys.has(`${itemGroup}|${item.due.slice(0, 7)}|${kw.lineNumbers.join(",")}`)) {
        return false;
      }
      const links = linkedPaymentsForCommitment(item, {
        commitmentPayments: [],
        costPayments: [],
        movements: movsQueCubren,
        costObligations,
      });
      if (!links.length) return true;
      const dueMs = /^\d{4}-\d{2}-\d{2}$/.test(item.due) ? Date.parse(`${item.due}T12:00:00Z`) : NaN;
      const emitidaDay = financeCore.businessDay(item.raw?.emitida_en || item.raw?.emitidaEn || item.raw?.fecha_emision || "");
      const targetAmt = effectiveObligationAmount(item);
      const strictWindow = isFrequent || groupMonthCount > 1;
      const maxWindowDays = strictWindow ? 6 : 20;
      const covered = links.some(p => {
        if (skipFuzzySuppression) {
          if (p?.linkedBy !== "direct") return false;
          if (Number.isSafeInteger(item.outstanding) && item.outstanding > 0 && number(p?.monto_centavos) < item.outstanding) {
            return false;
          }
        }
        const pDay = text(p?.fecha).slice(0, 10);
        if (emitidaDay && (!pDay || pDay < emitidaDay)) return false;
        const pMs = /^\d{4}-\d{2}-\d{2}$/.test(pDay) ? Date.parse(`${pDay}T12:00:00Z`) : NaN;
        if (Number.isFinite(dueMs) && Number.isFinite(pMs)) {
          const diffDays = Math.abs(pMs - dueMs) / 86400000;
          const sameMonth = pDay.slice(0, 7) === item.due.slice(0, 7);
          if (diffDays > maxWindowDays && !(!strictWindow && sameMonth)) return false;
        }
        if (targetAmt > 0 && number(p?.monto_centavos) < Math.round(targetAmt * 0.7)) return false;
        return true;
      });
      return !covered;
    }) : nonZeroPreferred;
    // La deuda de la tarjeta procede de su cuenta: pagarla es una transferencia,
    // no un segundo gasto por compras que ya figuran en el libro.
    const schedule = creditCardSchedule({accounts,cards,movements:activeMovs,asOf});
    const cardAccountIds = new Set(schedule.map(c => c.accountId));
    const linkedCard = raw => text(raw?.cuenta_tarjeta_id || raw?.tarjeta_cuenta_id);
    rows = rows.filter(item => !cardAccountIds.has(linkedCard(item.raw)));
    rows.push(...schedule.filter(c => c.currency === 'DOP' && c.debt > 0).map(c => {
      const nativeLink = commitments.find(item => linkedCard(item) === c.accountId && item.activo !== false && activeState(item.estado));
      // Con un estado de cuenta por pagar manda su fecha límite, no el día configurado.
      const e = (estadosTarjeta || []).find(t => t?.cuenta_id === c.accountId);
      const limite = e?.estado === 'pendiente' && /^\d{4}-\d{2}-\d{2}$/.test(e.fecha_limite || '') ? e.fecha_limite : '';
      return {id:'card:'+c.accountId,source:'tarjeta',name:'Pago '+c.account.nombre,type:'tarjeta_credito',
        due:limite||c.due,...(limite?{fechaDeEstado:true}:{}),periodAmount:c.debt,outstanding:c.debt,active:true,state:limite?'Saldo de tarjeta · fecha del estado de cuenta':c.due?'Saldo de tarjeta · fecha configurada':'Configurar fecha de pago',
        raw:{...c.card,cuenta_tarjeta_id:c.accountId,compromiso_id:nativeLink?.id || null}};
    }));
    // Un pago declarado pero sin conciliación no equivale a una deuda saldada.
    // Se muestra para revisión, fuera de los totales pagaderos, sin reabrirlo.
    const review = legacy.filter(item => item.state === "pago_por_verificar" && item.outstanding > 0);
    const current = rows.filter(item => item.due >= range.from && item.due <= range.to);
    const overdue = rows.filter(item => item.due && item.due < range.from);
    const dueNow = [...overdue, ...current];
    const isLoan = item => isLoanType(item.type);
    const nativeLoans = rows.filter(item => item.source === "compromiso" && isLoan(item));
    const legacyLoans = rows.filter(item => item.source === "factura" && isLoan(item));
    const unknownLoanBalances = nativeLoans.filter(item => item.outstanding == null).length;
    const unknownLoanCapitals = nativeLoans.filter(item => item.capital == null).length;
    const loanDebt = nativeLoans.reduce((sum, item) => sum + Math.max(0, item.outstanding || 0), 0);
    // Los compromisos viejos viven como cuotas materializadas. Se suman sus
    // saldos pendientes una sola vez; no se confunden servicios o nomina con
    // deuda, ni se agrega de nuevo el plan recurrente que las genero.
    const legacyLoanDebt = legacyLoans.reduce((sum, item) => sum + Math.max(0, item.outstanding || 0), 0);
    const loanCapital = nativeLoans.reduce((sum, item) => sum + Math.max(0, item.capital || 0), 0);
    // Los totales suman lo que toca pagar, nunca la deuda entera.
    const toca = item => obligationDueAmount(item, estadosTarjeta, asOf).amount;
    const suma = lista => lista.reduce((sum, item) => sum + Math.max(0, toca(item) || 0), 0);
    return {
      ...range,
      rows,
      review,
      current,
      overdue,
      dueNow,
      currentDue: suma(current),
      overdueDue: suma(overdue),
      payableNow: suma(dueNow),
      // Una tarjeta sin estado de cuenta queda fuera del total venza cuando venza, con fecha o sin ella.
      sinDato: rows.filter(item => (item.source === "tarjeta" || dueNow.includes(item)) && toca(item) === null).length,
      atrasadas: dueNow.filter(item => obligationDueAmount(item, estadosTarjeta, asOf).atrasada),
      loanDebt: unknownLoanBalances ? null : loanDebt + legacyLoanDebt,
      loanCapital: unknownLoanCapitals || legacyLoans.length ? null : loanCapital,
      unknownLoanBalances,
      unknownLoanCapitals: unknownLoanCapitals + legacyLoans.length,
      plannedMissing: planned,
    };
  }

  function calendar(rows, month) {
    const range = monthBounds(month);
    const [year, monthNumber] = range.month.split("-").map(Number);
    const first = new Date(year, monthNumber - 1, 1, 12);
    const leading = (first.getDay() + 6) % 7;
    const daysInMonth = Number(range.to.slice(-2));
    const byDay = new Map();
    const allMovements = financeCore.deduplicateMovements(rows);
    activeMovements(allMovements).filter(item => monthKey(item.fecha) === range.month).forEach(item => {
      const day = item.fecha;
      const summary = byDay.get(day) || { income: 0, expenses: 0, transfers: 0, count: 0 };
      if (item.tipo === "ingreso" && item.afecta_resultado !== false) summary.income += number(item.monto_centavos);
      if (item.tipo === "gasto" && item.afecta_resultado !== false) summary.expenses += number(item.monto_centavos);
      summary.expenses += financeCore.transferCommissionCents(item, allMovements);
      if (item.tipo === "transferencia") summary.transfers += number(item.monto_centavos);
      summary.count += 1;
      byDay.set(day, summary);
    });
    const cells = [];
    for (let index = 0; index < leading; index++) cells.push({ outside: true });
    for (let day = 1; day <= daysInMonth; day++) {
      const date = `${range.month}-${String(day).padStart(2, "0")}`;
      cells.push({ outside: false, day, date, ...(byDay.get(date) || { income: 0, expenses: 0, transfers: 0, count: 0 }) });
    }
    while (cells.length % 7) cells.push({ outside: true });
    return { ...range, cells };
  }

  function filterMovements(rows, filters = {}) {
    const query = lower(filters.query);
    return activeMovements(rows).filter(item => {
      if (filters.type && item.tipo !== filters.type) return false;
      if (filters.accountId && item.cuenta_id !== filters.accountId && item.cuenta_destino_id !== filters.accountId) return false;
      if (filters.source && sourceOf(item) !== filters.source) return false;
      if (filters.day && item.fecha !== filters.day) return false;
      if (!query) return true;
      return [item.descripcion, item.payee, item.nota, item.venta_folio].some(value => lower(value).includes(query));
    });
  }

  function obligationDisplayAmount(item) {
    if (!item || typeof item !== "object") return { amount: null, verified: false, kind: "unverified" };
    const loan = isLoanType(item.type);
    if (Number.isSafeInteger(item.outstanding) && (loan || item.outstanding > 0)) {
      return { amount: item.outstanding, verified: true, kind: "balance" };
    }
    const period = Number(item.periodAmount);
    if (!loan && Number.isSafeInteger(period) && period > 0) {
      return { amount: period, verified: true, kind: "installment" };
    }
    if (Number.isSafeInteger(item.outstanding)) {
      return { amount: item.outstanding, verified: true, kind: "balance" };
    }
    return { amount: null, verified: false, kind: "unverified" };
  }

  // Un estado ya cubierto vale hasta el corte siguiente; después falta el nuevo.
  const DIAS_ENTRE_CORTES = 35;

  // Lo que toca pagar ahora (`amount`) y, aparte, todo lo que se debe (`total`). La deuda entera no es una cuota.
  function obligationDueAmount(item, estadosTarjeta = [], asOf = financeCore.businessDay(new Date())) {
    const total = Number.isSafeInteger(item?.outstanding) ? Math.max(0, item.outstanding) : null;
    const res = (amount, kind) => ({ amount, verified: amount !== null, kind, total });
    const raw = item?.raw || {};
    if (item?.source === "tarjeta") {
      const e = (estadosTarjeta || []).find(t => t?.cuenta_id === raw.cuenta_tarjeta_id);
      if (!e) return res(null, "sin_estado");
      if (e.estado === "pagado" || e.estado === "minimo_cubierto") {
        const dias = (Date.parse(`${String(asOf).slice(0, 10)}T12:00:00Z`) - Date.parse(`${e.fecha_corte}T12:00:00Z`)) / 86400000;
        return dias > DIAS_ENTRE_CORTES ? res(null, "sin_estado") : res(0, "cubierto");
      }
      const pedido = Number.isSafeInteger(e.minimo_centavos) ? e.minimo_centavos : e.balance_corte_centavos;
      if (!Number.isSafeInteger(pedido)) return res(null, "sin_estado");
      const falta = Math.max(0, pedido - (Number(e.pagado_centavos) || 0));
      return res(total === null ? falta : Math.min(falta, total), "estado_cuenta");
    }
    if (item?.source === "compromiso") {
      const cuota = raw.monto_centavos;
      const loan = isLoanType(item.type);
      if (Number.isSafeInteger(cuota) && cuota > 0) {
        // La misma cuenta que `cuotaDe` (finanzas/cuotas.js): lo abonado a este vencimiento se resta una vez.
        const vence = String(raw.proximo_vencimiento || raw.fecha_vencimiento || raw.due_date || raw.fecha_inicio || "").slice(0, 10);
        const abonado = raw.pago_periodo_vencimiento === vence ? Number(raw.pago_periodo_centavos) || 0 : 0;
        const falta = cuota - abonado;
        const tope = total > 0 || (loan && total === 0) ? Math.min(falta, total) : falta;
        const r = res(Math.max(0, tope), "cuota");
        // Vencida desde un mes anterior, o un periodo entero si es de menos de un mes: no se inventa cuántas debe, se suma una y se avisa.
        const frecuencia = lower(raw.frecuencia || raw.frequency);
        const unica = ["unica", "unico", "una vez", "única", "único", "one_time", "once"].includes(frecuencia);
        const periodo = { semanal: 7, quincenal: 15, personalizada: Number(raw.intervalo_dias) }[frecuencia];
        const vencidos = (Date.parse(`${String(asOf).slice(0, 10)}T12:00:00Z`) - Date.parse(`${vence}T12:00:00Z`)) / 86400000;
        const atrasada = r.amount > 0 && !unica && /^\d{4}-\d{2}/.test(vence) && (vence.slice(0, 7) < String(asOf).slice(0, 7) || (periodo > 0 && vencidos >= periodo)) && !(total > 0 && total <= r.amount);
        return atrasada ? { ...r, atrasada: true } : r;
      }
      if (loan) return res(null, "sin_cuota");
    }
    const { amount, verified, kind } = obligationDisplayAmount(item);
    return { amount, verified, kind, total };
  }

  // Buscar por monto: «1500» encuentra RD$1,500.xx; «1,500.00» solo esa cifra exacta.
  function matchesAmount(query, centavos) {
    const q = String(query ?? "").trim().replace(/^(rd\$|us\$|\$)\s*/i, "");
    if (!/^(\d{1,3}(,\d{3})+|\d+)(\.\d{0,2})?$/.test(q)) return false;
    const [entero, decimales = ""] = q.replace(/,/g, "").split(".");
    const n = Math.abs(Number(centavos));
    return decimales ? n === Number(entero) * 100 + Number(decimales.padEnd(2, "0")) : Math.floor(n / 100) === Number(entero);
  }

  return {
    monthBounds,
    sourceOf,
    activeMovements,
    summarizeMovements,
    accountSummary,
    creditCardSchedule,
    obligationSummary,
    obligationDisplayAmount,
    obligationDueAmount,
    matchesAmount,
    isLoanType,
    normalizeKeywordText,
    parseExplicitKeywords,
    extractCommitmentKeywords,
    matchesCommitmentKeywords,
    deduplicateObligationItems,
    linkedPaymentsForCommitment,
    matchFixedCommitmentForMovement,
    calendar,
    filterMovements,
  };
});
