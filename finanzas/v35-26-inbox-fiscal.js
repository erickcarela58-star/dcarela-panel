import { assessCut, cutCentavos, totalCountedDop, effectiveCutTransferCentavos } from './cut-review.js?v=36.18';
import { loadFacturadorSales } from './data-source.js?v=36.18';
import { financeTotalsHtml, pendingReviewCuts, readInvoiceCaptures, renderPendingCutsHtml, renderReviewQueueHtml, reviewCardText } from './review-queue.js?v=36.18';
import { cutAttachments } from './cut-attachments.js?v=36.18';
import { monta as montaFactura, nuevoEstado as nuevaFactura } from './subir-factura.js?v=36.18';
import {
  reducedMotion as motionReduced,
  stop as motionStop,
  motion as appleMotion,
  reveal as motionReveal,
  pop as motionPop,
  glassExpand as motionGlassExpand,
  revealText as motionRevealText
} from './apple-motion.mjs?v=36.18';

/* ==========================================================================
   v35.26 Unified Inbox, Mail/Cash-Codes, Theme Palettes, Web Push & Fiscal UI
   D' Carela Studio & Events · Finanzas PWA (iPhone 15 393x852)
   ========================================================================== */

const PALETTE_KEY = 'dcarela-mm-palette';
const CUSTOM_ACCENT_KEY = 'dcarela-mm-accent';
const GLASS_CFG_KEY = 'dcarela-mm-glass-config';

const DEFAULT_GLASS_CFG = Object.freeze({
  visualStyle: 'glass',
  solidBg: 'default',
  accentHue: 218,
  accentSat: 84,
  accentLight: 53,
  orbMode: 'sync',
  orbHues: [218, 190, 245],
  orbColors: ['#2563eb', '#06b6d4', '#6366f1'],
  orbBlur: 52,
  orbOpacity: 78,
  orbScale: 100,
  orbSpeed: 1.0,
  glassAlpha: 54
});

const SOLID_BG_PRESETS = Object.freeze([
  { id: 'default', name: 'Sistema', darkBg: '#090b10', darkSurface: '#121620', lightBg: '#f3f5f8', lightSurface: '#ffffff' },
  { id: 'midnight', name: 'Medianoche', darkBg: '#070b14', darkSurface: '#101829', lightBg: '#eef3fb', lightSurface: '#ffffff' },
  { id: 'slate', name: 'Pizarra', darkBg: '#0e131b', darkSurface: '#18202c', lightBg: '#f1f5f9', lightSurface: '#ffffff' },
  { id: 'emerald', name: 'Bosque', darkBg: '#071310', darkSurface: '#0f211c', lightBg: '#eff8f4', lightSurface: '#ffffff' },
  { id: 'amethyst', name: 'Noche Uva', darkBg: '#100a19', darkSurface: '#1b1229', lightBg: '#f6f2fc', lightSurface: '#ffffff' },
  { id: 'pureblack', name: 'OLED Puro', darkBg: '#000000', darkSurface: '#101014', lightBg: '#f8fafc', lightSurface: '#ffffff' }
]);

const BANK_URLS = Object.freeze({
  banreservas: 'https://www.banreservas.com/calculadoras/divisas',
  bhd: 'https://www.infodolar.com.do/',
  popular: 'https://www.infodolar.com.do/',
  scotiabank: 'https://www.infodolar.com.do/',
  qik: 'https://www.infodolar.com.do/',
  promedio_bancos: 'https://www.infodolar.com.do/'
});

function getBankUrl(bankKey) {
  const key = String(bankKey || '').trim().toLowerCase();
  return BANK_URLS[key] || BANK_URLS.promedio_bancos;
}

const DEFAULT_BANKS = [
  { key: 'banreservas', label: 'Banreservas', rateSell: 61.10, usdCompra: 58.40, confirmedToday: true, bankUrl: BANK_URLS.banreservas },
  { key: 'bhd', label: 'Banco BHD', rateSell: 61.35, usdCompra: 58.20, confirmedToday: true, bankUrl: BANK_URLS.bhd },
  { key: 'popular', label: 'Banco Popular', rateSell: 61.25, usdCompra: 58.15, confirmedToday: true, bankUrl: BANK_URLS.popular },
  { key: 'scotiabank', label: 'Scotiabank', rateSell: 61.40, usdCompra: 58.10, confirmedToday: true, bankUrl: BANK_URLS.scotiabank }
];

const uiState = {
  data: null,
  loading: false,
  error: '',
  ecosystem: null,
  ecosystemLoading: false,
  ecosystemError: '',
  cajaCrmTab: 'overview',
  clientSearch: '',
  mode: new URLSearchParams(location.search).get('mode') === 'demo' ? 'demo' : 'live',
  activeModal: null,
  autoCutPrompted: false,
  cutCustomAmounts: {},
  mailFilter: 'pending',
  fiscalTab: 'revisar',
  facturadorSales: [],
  facturadorBusiness: '',
  facturadorLoadedAt: 0,
  facturadorLoading: false,
  facturadorError: '',
  searchMoreFilters: false,
  pushConfig: null,
  pushSubscribed: false,
  pushBusy: false,
  busy: false,
  inboxInFlight: null,
  resolvedCuts: new Map(),
  toastTimer: null,
  renderQueued: false,
  mountedHooks: false
};

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

function parseIsoMsClient(val) {
  if (!val) return 0;
  if (typeof val === 'object') {
    const secs = Number(val._seconds ?? val.seconds);
    if (Number.isFinite(secs)) return Math.round(secs * 1000);
    return 0;
  }
  const ms = Date.parse(String(val));
  return Number.isFinite(ms) ? ms : 0;
}

function resolveCashReconciledMs(src = {}, srcAccounts = []) {
  const topMs = parseIsoMsClient(src.cash_reconciled_at || src.cashReconciledAt);
  if (topMs > 0) return topMs;
  const list = [...(Array.isArray(srcAccounts) ? srcAccounts : []), ...((typeof appSnapshot === 'function' ? appSnapshot()?.accounts : null) || [])];
  const dopCash = list.find((a) =>
    String(a?.tipo || '').toLowerCase() === 'efectivo'
    && String(a?.moneda || 'DOP').toUpperCase() === 'DOP'
    && !/caja\s*chica|plaza|d[oó]lar|usd/i.test(String(a?.nombre || ''))
    && parseIsoMsClient(a?.reconciled_at || a?.reconciledAt) > 0
  );
  return parseIsoMsClient(dopCash?.reconciled_at || dopCash?.reconciledAt);
}

function isCutSupersededClient(cut = {}, cashReconciledMs = 0) {
  if (!cashReconciledMs || !Number.isFinite(cashReconciledMs)) return false;
  let cutMs = parseIsoMsClient(cut.closedAt || cut.closed_at || cut.createdAt || cut.created_at);
  if (!cutMs) {
    const d = String(cut.date || cut.day || cut.business_date || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
      cutMs = parseIsoMsClient(`${d}T23:59:59.999-04:00`);
    }
  }
  return cutMs > 0 && cutMs <= cashReconciledMs;
}

function formatCutTime12h(iso) {
  const ms = parseIsoMsClient(iso);
  if (!ms) return '';
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Santo_Domingo',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(ms));
  } catch {
    return '';
  }
}

const CUT_DATE_IN_RD = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Santo_Domingo', year: 'numeric', month: '2-digit', day: '2-digit',
});

function formatCutDate(iso) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const ms = parseIsoMsClient(iso);
  if (!ms) return 'Sin fecha';
  const parts = Object.fromEntries(CUT_DATE_IN_RD.formatToParts(new Date(ms)).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function parsePesosToCentavos(raw) {
  const cleaned = String(raw ?? '').replace(/[RD$,\s]/gi, '').trim();
  if (!cleaned) return null;
  const val = Number(cleaned);
  if (!Number.isFinite(val) || val < 0) return null;
  return Math.round(val * 100);
}

function getEffectiveCutEntry(cut = {}) {
  const st = uiState.cutCustomAmounts?.[cut.id];
  const baseTransfer = effectiveCutTransferCentavos(cut, null);
  if (!st || !st.enabled || cut.kind !== 'cash_cut') {
    return { enabled: false, rawPesos: '', note: '', validCustom: false, customCentavos: null, effectiveCentavos: baseTransfer };
  }
  const parsed = parsePesosToCentavos(st.rawPesos);
  return {
    enabled: true,
    rawPesos: String(st.rawPesos ?? ''),
    note: String(st.note ?? ''),
    validCustom: parsed !== null,
    customCentavos: parsed,
    effectiveCentavos: parsed !== null ? parsed : baseTransfer,
  };
}

function canConfirmCutInUi(cut = {}, review = {}) {
  const custom = getEffectiveCutEntry(cut);
  if (custom.enabled) return Boolean(review.canConfirmCustom);
  return Boolean(review.canConfirm || review.canConfirmWithReview);
}

function linker() {
  return window.DcarelaCategoryLinker || {
    PALETTES: [
      { id: 'obsidian', name: 'Grafito', swatch: 'linear-gradient(135deg,#334155,#64748b)' },
      { id: 'sapphire', name: 'Zafiro', swatch: 'linear-gradient(135deg,#2563eb,#06b6d4)' },
      { id: 'emerald', name: 'Esmeralda', swatch: 'linear-gradient(135deg,#059669,#14b8a6)' },
      { id: 'amber', name: 'Ámbar', swatch: 'linear-gradient(135deg,#d97706,#f97316)' },
      { id: 'amethyst', name: 'Amatista', swatch: 'linear-gradient(135deg,#7c3aed,#ec4899)' },
      { id: 'crimson', name: 'Carmín', swatch: 'linear-gradient(135deg,#dc2626,#f43f5e)' }
    ],
    appleEmojiHtml: (e) => esc(e),
    emojiForCategory: () => '🏷️',
    emojiForAccount: () => '💳',
    emojiForMerchant: () => '💳',
    resolveClientExpenseCategory: () => ({ categoria_id: '', categoria: '' }),
    buildDemoInboxData: () => ({ ok: true, counts: {}, cuts: [], consumptions: [], paymentAlerts: [], fx: { banks: DEFAULT_BANKS, confirmedToday: true }, mail: { accounts: [], movements: [] }, fiscal: { compras: [], revisar: [], ventas: [] } })
  };
}

function ae(emoji, size = 16, cls = '') {
  const fn = linker().appleEmojiHtml;
  if (typeof fn === 'function') return fn(emoji, size, cls);
  return `<span>${esc(emoji)}</span>`;
}

function hslToHex(h, s = 84, l = 53) {
  const hue = ((Number(h) % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, Number(s))) / 100;
  const light = Math.max(0, Math.min(100, Number(l))) / 100;
  const k = (n) => (n + hue / 30) % 12;
  const a = sat * Math.min(light, 1 - light);
  const f = (n) => Math.round(255 * (light - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
  return `#${[f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function getGlassConfig() {
  try {
    const raw = JSON.parse(localStorage.getItem(GLASS_CFG_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      return {
        ...DEFAULT_GLASS_CFG,
        ...raw,
        orbHues: Array.isArray(raw.orbHues) && raw.orbHues.length === 3 ? raw.orbHues.map((n) => Number(n) || 0) : [...DEFAULT_GLASS_CFG.orbHues],
        orbColors: Array.isArray(raw.orbColors) && raw.orbColors.length === 3 ? [...raw.orbColors] : [...DEFAULT_GLASS_CFG.orbColors]
      };
    }
  } catch {}
  return { ...DEFAULT_GLASS_CFG, orbHues: [...DEFAULT_GLASS_CFG.orbHues], orbColors: [...DEFAULT_GLASS_CFG.orbColors] };
}

let lastGlassSig = '';
function applyGlassConfig(patch, persist = true) {
  const cfg = { ...getGlassConfig(), ...(patch || {}) };
  if (Array.isArray(patch?.orbHues)) {
    cfg.orbHues = patch.orbHues.slice(0, 3).map((n) => Number(n) || 0);
    cfg.orbColors = cfg.orbHues.map((h) => hslToHex(h, 86, 54));
  }
  const visualStyle = cfg.visualStyle === 'solid' ? 'solid' : 'glass';
  cfg.visualStyle = visualStyle;
  const solidPreset = SOLID_BG_PRESETS.find((p) => p.id === cfg.solidBg) || SOLID_BG_PRESETS[0];
  cfg.solidBg = solidPreset.id;
  const isDark = document.documentElement.dataset.theme === 'dark';
  const blurPx = Math.max(12, Math.min(96, Number(cfg.orbBlur || 52)));
  const alpha = Math.max(0.12, Math.min(1, Number(cfg.orbOpacity || 78) / 100));
  const scale = Math.max(0.55, Math.min(1.6, Number(cfg.orbScale || 100) / 100));
  const speed = Math.max(0.35, Math.min(2.5, Number(cfg.orbSpeed || 1)));
  const glassA = Math.max(0.18, Math.min(0.9, Number(cfg.glassAlpha || 54) / 100));
  const orbMode = cfg.orbMode === 'custom' ? 'custom' : 'sync';
  const sig = `${visualStyle}|${solidPreset.id}|${isDark}|${orbMode}|${blurPx}|${alpha}|${scale}|${speed}|${glassA}|${cfg.orbColors.join(',')}`;
  if (!patch && !persist && sig === lastGlassSig) return cfg;
  lastGlassSig = sig;

  const rootStyle = document.documentElement.style;
  document.documentElement.dataset.visualStyle = visualStyle;
  document.documentElement.dataset.solidBg = solidPreset.id;
  document.documentElement.dataset.orbMode = orbMode;
  rootStyle.setProperty('--v3526-solid-bg-custom', isDark ? solidPreset.darkBg : solidPreset.lightBg);
  rootStyle.setProperty('--v3526-solid-surface-custom', isDark ? solidPreset.darkSurface : solidPreset.lightSurface);
  cfg.orbColors.forEach((col, i) => {
    if (/^#[0-9a-f]{6}$/i.test(col || '')) rootStyle.setProperty(`--v3526-orb-custom-${i + 1}`, col);
  });
  const blurT = Math.max(0, Math.min(1, (blurPx - 16) / 76));
  rootStyle.setProperty('--v3526-orb-blur', `${blurPx}px`);
  rootStyle.setProperty('--v3526-orb-blur-scale', (0.88 + blurT * 0.44).toFixed(3));
  rootStyle.setProperty('--v3526-orb-peak', `${Math.round(100 - blurT * 24)}%`);
  rootStyle.setProperty('--v3526-orb-s1', `${(24 - blurT * 20).toFixed(1)}%`);
  rootStyle.setProperty('--v3526-orb-s2', `${(46 - blurT * 20).toFixed(1)}%`);
  rootStyle.setProperty('--v3526-orb-s3', `${(68 - blurT * 18).toFixed(1)}%`);
  rootStyle.setProperty('--v3526-orb-s4', `${(86 - blurT * 10).toFixed(1)}%`);
  rootStyle.setProperty('--v3526-orb-alpha', String(alpha));
  rootStyle.setProperty('--v3526-orb-scale', String(scale));
  rootStyle.setProperty('--v3526-orb-speed', String(speed));
  rootStyle.setProperty('--v3526-glass-alpha', String(glassA));
  if (persist) {
    try { localStorage.setItem(GLASS_CFG_KEY, JSON.stringify(cfg)); } catch {}
  }
  return cfg;
}

function inferBankKeyFromText(text) {
  const s = String(text || '').toLowerCase();
  if (/popular|\bbpd\b/.test(s)) return 'popular';
  if (/banreservas|reservas|\bbrrd\b/.test(s)) return 'banreservas';
  if (/\bbhd\b|le[oó]n/.test(s)) return 'bhd';
  if (/scotia/.test(s)) return 'scotiabank';
  if (/\bqik\b/.test(s)) return 'qik';
  return '';
}

function resolveLinkedAccountBank(item, allAccounts = [], cardLinks = {}) {
  const links = cardLinks || {};
  const last4 = String(item?.cardLast4 || '').trim();
  const linkByCard = last4 ? (links[last4] || Object.values(links).find((cl) => String(cl?.cardLast4 || '') === last4)) : null;
  const matchedAcc = allAccounts.find((a) => a.id === (item?.accountId || linkByCard?.accountId)) || null;
  const bankKey = String(
    item?.bankKey
    || linkByCard?.bankKey
    || linkByCard?.bank_key
    || matchedAcc?.bankKey
    || inferBankKeyFromText(matchedAcc?.nombre || linkByCard?.accountName || linkByCard?.account_name || item?.bankName || item?.bank || '')
    || ''
  ).toLowerCase();
  const bankLabel = matchedAcc?.nombre || linkByCard?.accountName || linkByCard?.account_name || item?.bankName || item?.bank || '';
  const bankUrl = getBankUrl(bankKey);
  return { matchedAcc, bankKey, bankLabel, bankUrl };
}

function isCashFinAccount(a) {
  if (!a) return false;
  const t = String(a.tipo || '').toLowerCase();
  return t === 'efectivo' || /\b(caja|efectivo|petty)\b/i.test(String(a.nombre || ''));
}

function findLinkedBankAccountForMail(m, allAccounts = []) {
  const nonCash = allAccounts.filter((a) => !isCashFinAccount(a));
  if (!nonCash.length) return null;
  if (m?.suggestedAccountId) {
    const direct = nonCash.find((a) => a.id === m.suggestedAccountId);
    if (direct) return direct;
  }
  const mailCur = String(m?.currency || 'DOP').toUpperCase();
  const curMatches = nonCash.filter((a) => String(a.moneda || 'DOP').toUpperCase() === mailCur);
  const pool = curMatches.length ? curMatches : nonCash;
  const textKey = inferBankKeyFromText(`${m?.bank || ''} ${m?.subject || ''}`);
  if (textKey) {
    const byBank = pool.find((a) => (a.bankKey || inferBankKeyFromText(a.nombre)) === textKey);
    if (byBank) return byBank;
  }
  if (m?.kind === 'retiro_codigo_cash') {
    return pool.find((a) => a.tipo === 'banco') || pool[0] || null;
  }
  return null;
}

function getPalette() {
  try { return localStorage.getItem(PALETTE_KEY) || 'sapphire'; } catch { return 'sapphire'; }
}

function getCustomAccent() {
  try { return localStorage.getItem(CUSTOM_ACCENT_KEY) || '#2563eb'; } catch { return '#2563eb'; }
}

function applyPalette(paletteId, customHex, skipSync = false) {
  const id = String(paletteId || 'sapphire').trim() || 'sapphire';
  const hex = /^#[0-9a-f]{6}$/i.test(String(customHex || '')) ? String(customHex) : getCustomAccent();
  try {
    localStorage.setItem(PALETTE_KEY, id);
    if (customHex && /^#[0-9a-f]{6}$/i.test(customHex)) {
      localStorage.setItem(CUSTOM_ACCENT_KEY, hex);
    }
  } catch {}
  document.documentElement.dataset.palette = id;
  document.documentElement.style.setProperty('--v3526-accent-custom', hex);
  if (!skipSync) scheduleSync();
}

const ACTIONABLE_MAIL_KINDS = new Set([
  'retiro_codigo_cash',
  'transferencia_salida',
  'transferencia_enviada',
  'transferencia_entrada',
  'transferencia_recibida'
]);

function isActionableMailMovement(m) {
  return ACTIONABLE_MAIL_KINDS.has(String(m?.kind || '').toLowerCase());
}

function isNonActionableMailNoise(m) {
  const kind = String(m?.kind || '').toLowerCase();
  if (ACTIONABLE_MAIL_KINDS.has(kind)) return false;
  if (['consumo_bancario', 'cobro_servicio', 'factura', 'pago_servicio', 'aviso_banco', 'estado_de_cuenta', 'rechazado'].includes(kind)) {
    return true;
  }
  return /notificaci[oó]n de consumo|consumo bancario|cargo a tarjeta/i.test(`${m?.subject || ''} ${m?.motivo || ''}`);
}

function normalizeClientCurrency(rawCur, amountMinor = 0, hintText = '') {
  const s = String(rawCur || 'DOP').trim().toUpperCase();
  if (/COP|COL\$|CO\$|PESO.*COLOMB/.test(s)) return 'COP';
  if (/EUR|€/.test(s)) return 'EUR';
  if (/USD|US\$|DOLAR/.test(s)) return 'USD';
  if ((s === 'DOP' || s === 'RD$' || !s) && Number(amountMinor || 0) >= 2500000 && /\badobe\b/i.test(String(hintText || ''))) {
    return 'COP';
  }
  return 'DOP';
}

/* Presentación: fecha «21 dic 2026» y hora «1:00 PM» (los datos y las llaves siguen en ISO). */
const MESES_VISTA = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const verFecha = (f) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(f ?? '')); return m ? `${Number(m[3])} ${MESES_VISTA[Number(m[2]) - 1]} ${m[1]}` : String(f ?? ''); };
const verHora = (t) => { const m = /^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s?m\.?$/i.exec(String(t ?? '').trim()); return m ? `${Number(m[1])}:${m[2] || '00'} ${m[3].toUpperCase()}M` : String(t ?? ''); };

function formatCutAmount(centavos, currency) {
  return Number.isSafeInteger(centavos) ? fmtMoney(centavos, currency) : 'Sin importe verificado';
}

// Venta de hoy menos lo devuelto hoy, como el reporte de la Caja. Un servidor viejo no manda el neto: queda el bruto.
function ventaNetaHoy(caja) {
  return Number.isFinite(caja.netSalesTodayCentavos) ? caja.netSalesTodayCentavos : Number(caja.salesTodayCentavos) || 0;
}

function fmtMoney(centavos, currency = 'DOP') {
  const n = Number(centavos || 0) / 100;
  const cur = String(currency || 'DOP').toUpperCase();
  const prefix = cur === 'USD' ? 'US$' : (cur === 'COP' ? 'Col$' : (cur === 'EUR' ? '€' : 'RD$'));
  const sign = n < 0 ? '\u2212' : '';
  return `${sign}${prefix}${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const plural = (n, uno, varios) => `${n} ${Number(n) === 1 ? uno : varios}`;
/* Dentro de una frase («Acuse hace 3 min») va en minúscula. */
const relEn = (iso) => { const t = relTime(iso); return t.charAt(0).toLowerCase() + t.slice(1); };
function relTime(iso) {
  const ms = Date.parse(iso || '');
  if (!Number.isFinite(ms)) return 'Reciente';
  const mins = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (mins < 2) return 'Justo ahora';
  if (mins < 60) return `Hace ${mins} min`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `Hace ${hrs} h`;
  return String(iso).slice(0, 10);
}

function showToast(msg, isWarn = false, iconEmoji = '') {
  uiState.toastSeq = (uiState.toastSeq || 0) + 1;
  const seq = uiState.toastSeq;
  let el = document.getElementById('v3526Toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'v3526Toast';
    document.body.appendChild(el);
  }
  el.className = 'toast-host v3526-toast-host';
  el.style.display = '';
  let panel = el.querySelector('[data-motion-panel]');
  if (!panel) {
    panel = document.createElement('div');
    panel.setAttribute('data-motion-panel', '');
    el.innerHTML = '';
    el.appendChild(panel);
  }
  panel.className = 'toast toast-panel';
  panel.setAttribute('role', 'status');
  panel.dataset.tone = isWarn ? 'warn' : 'info';
  panel.innerHTML = `<span>${esc(msg)}</span>`;
  motionStop(panel);
  panel.style.opacity = '1';
  panel.style.transform = '';
  if (typeof panel.animate === 'function') {
    if (window.DcarelaMovimiento?.toastEntrada) window.DcarelaMovimiento.toastEntrada(panel);
    else if (!motionReduced()) motionGlassExpand(panel, { duration: 420 });
  }
  clearTimeout(uiState.toastTimer);
  uiState.toastTimer = setTimeout(() => {
    if (seq !== uiState.toastSeq || !panel) return;
    if (typeof panel.animate === 'function') {
      const anim = window.DcarelaMovimiento?.toastSalida
        ? window.DcarelaMovimiento.toastSalida(panel)
        : appleMotion(panel, { y: 0, sx: 1, sy: 1, opacity: 1 }, { y: 10, sx: 0.96, sy: 0.96, opacity: 0 }, { preset: 'smooth', duration: 240 });
      Promise.resolve(anim)
        .catch(() => {})
        .finally(() => {
          if (seq === uiState.toastSeq && el && panel) {
            panel.style.opacity = '0';
            el.style.display = 'none';
          }
        });
    } else {
      panel.style.opacity = '0';
      el.style.display = 'none';
    }
  }, 3600);
}

function normalizeInbox(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawFx = src.fx || {};
  let banksList = [];
  if (Array.isArray(rawFx.banks)) {
    banksList = rawFx.banks.map((b) => ({
      ...b,
      bankUrl: b.bankUrl || b.bank_url || getBankUrl(b.key)
    }));
  } else if (rawFx.banks && typeof rawFx.banks === 'object') {
    banksList = Object.entries(rawFx.banks).map(([key, val]) => ({
      key,
      label: val?.bank_name || val?.label || key,
      rateSell: Number(val?.usd_venta || val?.dop_por_usd || val?.rateSell || 0),
      usdCompra: Number(val?.usd_compra || 0),
      source: val?.fuente || val?.source || 'web_banco',
      bankUrl: val?.bank_url || val?.bankUrl || getBankUrl(key),
      confirmedDate: val?.confirmed_date || rawFx.confirmed_date || rawFx.confirmedDate || '',
      confirmedToday: Boolean(val?.confirmed_today ?? rawFx.confirmed_today ?? rawFx.confirmedToday)
    }));
  }
  // Las tasas de ejemplo son solo de la demostración: en vivo se muestra lo que devuelve el servidor.
  const isDemoFx = uiState.mode === 'demo';
  if (isDemoFx && !banksList.length) banksList = DEFAULT_BANKS.map((b) => ({ ...b }));
  banksList = banksList.filter((b) => Number(b.rateSell) > 0);
  // Cada banco vale por la fecha de su cotización: el servidor marca «hoy» aunque no haya podido refrescarla.
  const todayRd = formatCutDate(new Date().toISOString());
  if (!isDemoFx) banksList = banksList.map((b) => {
    const own = Array.isArray(rawFx.banks) ? b : rawFx.banks?.[b.key];
    const stamp = own?.confirmedDate || own?.confirmed_date || own?.publicada_en || own?.actualizado_en;
    const date = stamp ? formatCutDate(String(stamp)) : '';
    return { ...b, confirmedDate: date, confirmedToday: date === todayRd };
  });
  // Sin cotización guardada el servidor envía valores fijos marcados «referencia»: en vivo no son una tasa.
  const sentMarket = rawFx.market || rawFx.tasas_mercado || {};
  const reserveMarket = !isDemoFx && sentMarket.fuente === 'referencia';
  const rawMarket = reserveMarket ? {} : sentMarket;
  // Los pesos que el servidor calculó con esa reserva tampoco se muestran.
  const hasAverage = banksList.some((b) => b.key === 'promedio_bancos');
  const reservePesos = (original) => reserveMarket
    && (/^\s*(col\$|cop|€|eur)/i.test(original || '') || (!hasAverage && /^\s*(us\$|usd)/i.test(original || '')));
  const fxMarket = {
    dop_por_usd: Number(rawMarket.dop_por_usd) || (isDemoFx ? Number(banksList[0]?.rateSell || 0) : 0),
    cop_por_usd: Number(rawMarket.cop_por_usd) || (isDemoFx ? 4150 : 0),
    usd_por_eur: Number(rawMarket.usd_por_eur) || (isDemoFx ? 1.08 : 0)
  };

  const rawCardLinks = src.cardLinks || src.card_links || {};
  const cardLinks = Array.isArray(rawCardLinks)
    ? Object.fromEntries(rawCardLinks.map((cl) => [cl.last4 || cl.id, cl]))
    : rawCardLinks;
  const srcAccounts = Array.isArray(src.accounts) ? src.accounts : [];
  const cashReconciledMs = resolveCashReconciledMs(src, srcAccounts);

  const cuts = Array.isArray(src.cuts) ? src.cuts
    .filter((c) => !isCutSupersededClient(c, cashReconciledMs))
    .map((c) => {
      const closedAt = String(c.closedAt || c.closed_at || '');
      const createdAt = String(c.createdAt || c.created_at || '');
      const cutTime = String(c.cutTime || c.cut_time || formatCutTime12h(closedAt || createdAt) || '');
      const amountsAvailable = c.amounts_complete !== false && c.amountsComplete !== false;
      const expected = amountsAvailable ? cutCentavos(c.systemCentavos ?? c.expected_centavos) : null;
      const counted = amountsAvailable ? cutCentavos(c.reportedCentavos ?? c.counted_centavos) : null;
      const difference = c.differenceCentavos ?? c.difference_centavos
        ?? (counted !== null && expected !== null ? counted - expected : null);
      return {
        id: String(c.id || ''),
        kind: c.kind || 'pos_cut',
        title: c.title || (c.kind === 'cash_cut' ? 'Cierre de Caja' : `Corte TPV POS ${c.report_code || ''}`),
        date: String(c.date || c.day || c.created_at || '').slice(0, 10),
        cutTime,
        report_code: String(c.report_code || ''),
        closedAt,
        createdAt,
        systemCentavos: expected,
        reportedCentavos: counted,
        differenceCentavos: cutCentavos(difference),
        transferCentavos: Number(c.transferCentavos ?? c.transfer_centavos ?? 0),
        amountsComplete: expected !== null && counted !== null,
        updatedAt: typeof c.updatedAt === 'string' ? c.updatedAt : (typeof c.updated_at === 'string' ? c.updated_at : (parseIsoMsClient(c.updatedAt ?? c.updated_at) ? new Date(parseIsoMsClient(c.updatedAt ?? c.updated_at)).toISOString() : '')),
        turnoId: String(c.turno_id || ''),
        cashier: String(c.cashier || ''),
        shift: String(c.shift || ''),
        salesCashCentavos: Number(c.salesCashCentavos ?? c.ventas_efectivo_centavos ?? c.sales_centavos ?? 0),
        depositsCashCentavos: Number(c.depositsCashCentavos ?? c.abonos_efectivo_centavos ?? 0),
        entriesCentavos: Number(c.entriesCentavos ?? c.entradas_centavos ?? c.entries_centavos ?? 0),
        exitsCentavos: Number(c.exitsCentavos ?? c.salidas_centavos ?? c.exits_centavos ?? 0),
        pettyCashRemainingCentavos: Number(c.pettyCashRemainingCentavos ?? c.petty_cash_remaining_centavos ?? 0),
        currency: c.currency || 'DOP',
        status: (() => {
          const cid = String(c.id || '');
          const resolved = uiState.resolvedCuts?.get(cid);
          if (resolved && (Date.now() - resolved.at) < 60000) return resolved.status;
          if (resolved) uiState.resolvedCuts.delete(cid);
          return c.status || 'pending_review';
        })(),
        summary: c.summary || `${c.cashier ? `Cajero: ${c.cashier} · ` : ''}${c.branch_name || 'Estudio'}`
      };
    }) : [];

  const recentCuts = Array.isArray(src.recentCuts) ? src.recentCuts.flatMap((cut) => {
    if (cut?.status !== 'closed_in_caja') return [];
    const amounts = [cut.expected_centavos, cut.counted_centavos, cut.difference_centavos];
    if (!amounts.every((value) => typeof value === 'number' || (typeof value === 'string' && /^-?\d+$/.test(value.trim())))) return [];
    const [expected, counted, difference] = amounts.map(Number);
    if (![expected, counted, difference].every(Number.isSafeInteger) || counted - expected !== difference) return [];
    return [{ ...cut, expected_centavos: expected, counted_centavos: counted, difference_centavos: difference }];
  }).slice(0, 30) : [];
  const reviewedCuts = Array.isArray(src.reviewedCuts) ? src.reviewedCuts.filter((cut) =>
    ['validated','validated_with_difference'].includes(cut?.review_status)
    && [cut.expected_centavos,cut.counted_centavos,cut.difference_centavos].every(Number.isSafeInteger)
    && cut.counted_centavos-cut.expected_centavos===cut.difference_centavos).slice(0,60) : [];

  const consumptions = Array.isArray(src.consumptions) ? src.consumptions.map((c) => {
    const merchant = c.merchant || c.comercio || 'Consumo tarjeta';
    const isDigital = Boolean(c.isDigital ?? c.is_digital ?? /openai|claude|anthropic|google|apple|meta|adobe|canva|netflix|cursor|github|spotify/i.test(merchant));
    const resolved = resolveLinkedAccountBank({
      accountId: c.accountId || c.selected_account_id || '',
      cardLast4: c.cardLast4 ?? c.last4 ?? '',
      bankKey: c.bankKey || c.bank_key || '',
      bankName: c.bankName || c.bank || ''
    }, srcAccounts, cardLinks);
    return {
      id: String(c.id || ''),
      merchant,
      cardLast4: String(c.cardLast4 ?? c.last4 ?? ''),
      bankName: c.bankName || c.bank || resolved.bankLabel || 'Cuenta vinculada',
      bankKey: resolved.bankKey || '',
      accountId: c.accountId || c.selected_account_id || resolved.matchedAcc?.id || '',
      currency: normalizeClientCurrency(c.currency, Number(c.originalCentavos ?? c.amount_minor ?? 0), `${merchant} ${c.bankName || c.bank || ''}`),
      originalCentavos: Number(c.originalCentavos ?? c.amount_minor ?? 0),
      computedDopMinor: reserveMarket && !['USD', 'DOP'].includes(normalizeClientCurrency(c.currency, Number(c.originalCentavos ?? c.amount_minor ?? 0), `${merchant} ${c.bankName || c.bank || ''}`))
        ? Number(c.exact_dop_minor || 0) : Number(c.computedDopMinor ?? c.computed_dop_minor ?? 0),
      date: String(c.date || c.transaction_date || c.received_at || '').slice(0, 10),
      isDigital,
      autoDebitSuggested: Boolean(c.autoDebitSuggested ?? c.auto_debit_suggested ?? isDigital),
      suggestedCategoryId: c.suggestedCategoryId || c.suggested_category_id || '',
      suggestedCategoryName: c.suggestedCategoryName || c.suggested_category_name || '',
      status: c.status || 'pending_review',
      reference: c.reference || ''
    };
  }) : [];

  const paymentAlerts = Array.isArray(src.paymentAlerts) ? src.paymentAlerts.map((a) => ({
    id: String(a.id || ''),
    title: a.title || a.concepto || a.nombre || 'Pago pendiente',
    dueDate: String(a.dueDate || a.vence_en || a.proxima_fecha || '').slice(0, 10),
    amountCentavos: Number(a.amountCentavos ?? a.saldo_centavos ?? a.monto_centavos ?? 0),
    currency: normalizeClientCurrency(a.currency, Number(a.amountCentavos ?? a.saldo_centavos ?? a.monto_centavos ?? 0), a.title || a.concepto || a.nombre || ''),
    severity: a.severity || 'hoy',
    categoryName: a.categoryName || a.categoria || 'Servicios',
    raw: a
  })) : [];

  const subscriptions = Array.isArray(src.subscriptions) ? src.subscriptions.map((sub) => ({
    id: String(sub.id || ''),
    proveedor: String(sub.proveedor || sub.provider || '').toLowerCase(),
    nombre: sub.nombre || sub.name || sub.proveedor || 'Suscripción',
    plan: sub.plan || null,
    subscription_slot: sub.subscription_slot ?? null,
    cuenta_gmail: sub.cuenta_gmail || sub.accountEmail || null,
    estado: String(sub.estado || 'activa').toLowerCase(),
    origen: sub.origen || null,
    importe_original: sub.importe_original || null,
    importe_rd_centavos: !reservePesos(sub.importe_original) && Number.isSafeInteger(Number(sub.importe_rd_centavos)) ? Number(sub.importe_rd_centavos) : null,
    ultimo_evento: sub.ultimo_evento || null,
    ultimo_evento_at: sub.ultimo_evento_at || null,
    proxima_fecha: sub.proxima_fecha || sub.proximaFecha || null,
    ultimo_resumen: sub.ultimo_resumen || null,
    suggested_category_id: sub.suggested_category_id || '',
    suggested_category_name: sub.suggested_category_name || ''
  })) : [];

  const rawMail = src.mail || {};
  const mailAccounts = Array.isArray(rawMail.accounts) ? rawMail.accounts.map((acc) => ({
    email: acc.email || acc.cuenta || '',
    label: acc.label || 'Correo conectado',
    solo_servicios: Boolean(acc.solo_servicios),
    include_transfers: acc.include_transfers !== false,
    include_cash_codes: acc.include_cash_codes !== false,
    lastHeartbeatAt: acc.lastHeartbeatAt || acc.last_seen_at || acc.visto_en || acc.updated_at || null,
    status: acc.status || 'activo'
  })) : [];

  const rawMailMovements = Array.isArray(rawMail.movements) ? rawMail.movements.map((m) => {
    const rawCls = String(m.kind || m.clasificacion || '').toLowerCase();
    const kind = (rawCls === 'retiro_cajero' || rawCls === 'retiro_codigo_cash' || /codigo cash|cash code/i.test(`${m.asunto || ''} ${m.subject || ''}`))
      ? 'retiro_codigo_cash'
      : (rawCls.includes('transferencia') ? rawCls : (rawCls || 'otro'));
    const amountCentavos = Number(m.amountCentavos ?? m.monto_centavos ?? 0);
    const currency = normalizeClientCurrency(
      m.currency || m.moneda || 'DOP',
      amountCentavos,
      `${m.proveedor || ''} ${m.bank || ''} ${m.subject || m.asunto || ''}`
    );
    return {
      id: String(m.id || ''),
      kind,
      proveedor: String(m.proveedor || ''),
      bank: m.bank || m.proveedor || 'Banco',
      accountEmail: m.accountEmail || m.cuenta_gmail || m.cuenta || '',
      subject: m.subject || m.asunto || m.motivo || 'Notificación bancaria',
      amountCentavos,
      currency,
      reference: m.reference || m.referencia || '',
      date: String(m.date || m.recibido_en || m.creado_en || m.procesado_en || '').slice(0, 10),
      registered: Boolean(m.registered ?? m.pwa_registered ?? m.conciliado),
      suggestedAccountId: String(m.suggested_account_id || m.suggestedAccountId || ''),
      suggestedAccountName: String(m.suggested_account_name || m.suggestedAccountName || ''),
      suggestedAccountMoneda: String(m.suggested_account_moneda || m.suggestedAccountMoneda || '')
    };
  }) : [];
  const mailMovements = rawMailMovements.filter((m) => !isNonActionableMailNoise(m));

  const rawFiscal = src.fiscal || {};
  const mapCompra = (x) => ({
    id: String(x.id || ''),
    correction_revision: Number(x.correction_revision || 0),
    ncf: x.ncf || 'Sin NCF',
    rnc: x.rnc || 'Sin RNC',
    proveedor: x.proveedor || x.supplier || 'Proveedor',
    fecha: String(x.fecha || x.invoice_date || '').slice(0, 10),
    montoCentavos: Number(x.montoCentavos ?? x.total_centavos ?? 0),
    itbisCentavos: Number(x.itbisCentavos ?? x.itbis_centavos ?? 0),
    estado: x.estado || x.status || 'por_revisar',
    motivo: x.motivo || x.problema || '',
    origen: x.origen || '606',
    nota_fiscal: x.nota_fiscal || ''
  });
  const mapVenta = (x) => ({
    id: String(x.id || ''),
    correction_revision: Number(x.correction_revision || 0),
    ncf: x.ncf || 'Sin e-CF',
    rncCliente: x.rncCliente || x.rnc_cliente || '000000000',
    cliente: x.cliente || x.client || 'Consumidor Final',
    fecha: String(x.fecha || x.date || '').slice(0, 10),
    montoCentavos: Number(x.montoCentavos ?? x.total_centavos ?? (Number(x.monto || 0) * 100)),
    itbisCentavos: Number(x.itbisCentavos ?? x.itbis_centavos ?? 0),
    estado: (x.estado === 'validado' || x.validada) ? 'validado' : 'pendiente_validar',
    origen: x.origen || x.source || 'Hermes',
    nota_fiscal: x.nota_fiscal || '',
    forma_pago: x.forma_pago || 'Por confirmar'
  });

  const compras = Array.isArray(rawFiscal.compras) ? rawFiscal.compras.map(mapCompra) : [];
  const revisar = Array.isArray(rawFiscal.revisar) ? rawFiscal.revisar.map(mapCompra) : [];
  const ventas = Array.isArray(rawFiscal.ventas) ? rawFiscal.ventas.map(mapVenta) : [];

  const pendingMailCount = mailMovements.filter((m) => !m.registered && isActionableMailMovement(m)).length;
  const pendingFiscalCount = revisar.length + ventas.filter((v) => v.estado !== 'validado').length;
  const pendingCutsCount = pendingReviewCuts({cuts}).length;
  const pendingConsCount = consumptions.filter((c) => c.status !== 'registered' && c.status !== 'rejected').length;

  const counts = {
    cuts: Array.isArray(src.cuts) ? pendingCutsCount : Number(src.counts?.cuts || 0),
    consumptions: Array.isArray(src.consumptions) ? pendingConsCount : Number(src.counts?.consumptions || 0),
    paymentAlerts: Array.isArray(src.paymentAlerts) ? paymentAlerts.length : Number(src.counts?.paymentAlerts || 0),
    mailAttention: Array.isArray(src.mail?.movements) ? pendingMailCount : Number(src.counts?.mailAttention || 0),
    fiscalReview: (Array.isArray(src.fiscal?.revisar) || Array.isArray(src.fiscal?.ventas)) ? pendingFiscalCount : Number(src.counts?.fiscalReview || 0)
  };
  counts.totalPending = counts.cuts + counts.consumptions + counts.paymentAlerts + counts.mailAttention + counts.fiscalReview;

  const confirmedDate = isDemoFx
    ? rawFx.confirmedDate || rawFx.confirmed_date || new Date().toISOString().slice(0, 10)
    : banksList.map((b) => b.confirmedDate).sort().pop() || '';
  const confirmedToday = isDemoFx
    ? rawFx.confirmedToday ?? rawFx.confirmed_today ?? banksList.some((b) => Boolean(b.confirmedToday))
    : banksList.length > 0 && banksList.every((b) => b.confirmedToday);

  return {
    ok: true,
    inboxFromCopy: src.inboxFromCopy === true,
    inboxCopyAt: src.inboxCopyAt || null,
    cash_reconciled_at: cashReconciledMs > 0 ? new Date(cashReconciledMs).toISOString() : null,
    counts,
    cuts,
    recentCuts,
    reviewedCuts,
    reviewedCutsError: src.reviewedCutsError === true,
    cutProjectionChecked: src.cutProjectionChecked,
    financeTotals: src.financeTotals || null,
    ...readInvoiceCaptures(src),
    consumptions,
    paymentAlerts,
    subscriptions,
    fx: {
      confirmedDate,
      confirmedToday: Boolean(confirmedToday),
      updatedAt: rawFx.updatedAt || rawFx.actualizado_en || new Date().toISOString(),
      banks: banksList,
      market: fxMarket
    },
    cardLinks,
    categories: Array.isArray(src.categories) ? src.categories : [],
    accounts: srcAccounts,
    mail: {
      endpointUrl: rawMail.endpointUrl || 'https://crmfacturasgmail-o2uqjp6fra-uc.a.run.app',
      accounts: mailAccounts,
      movements: mailMovements,
      summary: {
        total: mailMovements.length,
        pending: pendingMailCount,
        registered: mailMovements.filter((m) => m.registered).length
      }
    },
    fiscal: {
      compras,
      revisar,
      ventas,
      hermes: rawFiscal.hermes || { keepaliveActive: false, sessionState: 'idle' },
      summary: { compras: compras.length, ventas: ventas.length, revisar: revisar.length }
    }
  };
}

function showSyncOutcome(okIcon) {
  if (uiState.error || uiState.ecosystemError || appSnapshot().state?.error) {
    showToast('No se pudo actualizar todo. Se muestra lo último consultado.', true, '⚠️');
    return;
  }
  showToast('Caja y CRM actualizados.', false, okIcon);
}

async function apiCall(payload) {
  if (uiState.mode === 'demo') {
    throw new Error('demo_local_only');
  }
  const fn = window.DcarelaFirebase?.assistantRequest;
  if (typeof fn !== 'function') {
    throw new Error('No se pudo conectar. Actualice la app.');
  }
  const biz = appSnapshot().business || appSnapshot().state?.business;
  const body = (payload && typeof payload === 'object' && !payload.sucursal_de_trabajo && biz)
    ? { ...payload, sucursal_de_trabajo: biz }
    : payload;
  return fn(body);
}

async function loadInbox(forceRefreshRates = false, opts = {}) {
  const finance = window.DcarelaFinanzasActions?.getSnapshot?.().state;
  // El libro financiero puede estar en modo lectura desde Servicios. El buzón
  // sigue disponible en ese modo y contiene los cierres ya sincronizados.
  if (uiState.mode === 'live' && finance?.loading && !finance.data) return;
  const force = Boolean(opts?.force);
  while (uiState.inboxInFlight) {
    if (!force) return uiState.inboxInFlight;
    await uiState.inboxInFlight.catch(() => null);
  }
  uiState.loading = true;
  uiState.ecosystemLoading = true;
  uiState.error = '';
  uiState.ecosystemError = '';
  let run = null;
  let settled = false;
  let inboxSourceChanged = false;
  const execute = async () => {
    try {
      if (uiState.mode === 'demo') {
        if (!uiState.data) {
          uiState.data = normalizeInbox(linker().buildDemoInboxData());
        }
        uiState.ecosystem = linker().buildDemoInboxData().ecosystem || null;
      } else {
        const user = window.DcarelaFirebase?.getCurrentUser?.();
        if (!user) return;
        const [inboxSettled, ecoSettled, pushSettled] = await Promise.allSettled([
          apiCall({ action: 'pwaFinanceInbox', refresh_rates: forceRefreshRates }),
          apiCall({ action: 'pwaEcosystemStatus' }),
          apiCall({ action: 'pwaPushConfig' }),
        ]);
        if (inboxSettled.status === 'fulfilled') {
          const next = normalizeInbox(inboxSettled.value);
          inboxSourceChanged = (uiState.data?.inboxFromCopy === true) !== (next.inboxFromCopy === true);
          uiState.data = next;
          if (uiState.data.inboxFromCopy && !finance?.copyAt && opts.retryCopy !== false) {
            const business = appSnapshot().business;
            setTimeout(() => {
              if (uiState.data?.inboxFromCopy && appSnapshot().business === business) {
                loadInbox(false, { retryCopy: false });
              }
            }, 2500);
          }
        } else {
          uiState.error = inboxSettled.reason?.message || 'No se pudo consultar el buzón.';
        }
        if (ecoSettled.status === 'fulfilled' && ecoSettled.value?.ok) {
          uiState.ecosystem = ecoSettled.value;
        } else {
          uiState.ecosystemError = ecoSettled.reason?.message || 'Todavía no llegan los datos en vivo.';
        }
        if (pushSettled.status === 'fulfilled') {
          uiState.pushConfig = pushSettled.value;
          uiState.pushSubscribed = Boolean(pushSettled.value?.mySubscriptions?.length);
        }
      }
    } catch (err) {
      uiState.error = err?.message || 'No se pudo consultar el buzón.';
    } finally {
      settled = true;
      if (run && uiState.inboxInFlight === run) uiState.inboxInFlight = null;
      uiState.loading = false;
      uiState.ecosystemLoading = false;
      updateLiveRibbonDOM();
      scheduleSync();
      if (inboxSourceChanged && ['review', 'cuts'].includes(uiState.activeModal?.type)) renderModalRoot();
    }
  };
  run = execute();
  if (!settled) uiState.inboxInFlight = run;
  return run;
}

function getEcosystemSummary() {
  const eco = uiState.ecosystem;
  const liveConn = appSnapshot().state?.liveConn;
  const connDevices = (liveConn?.devices || []).filter((d) => d?.status === 'activa' && d?.last_seen_at && (Date.now() - Date.parse(d.last_seen_at)) < 600000);
  return {
    connected: Boolean(eco?.database?.connected || liveConn?.connected || uiState.mode === 'demo'),
    onlineDevices: eco?.caja ? Number(eco.caja.onlineDevices || 0) : connDevices.length,
    hasOpenShift: Boolean(eco?.caja?.activeShift || liveConn?.openShifts?.length),
    bridgeOnline: Boolean(eco?.crm?.bridgeStatus?.online),
    unreadConversations: Number(eco?.crm?.unreadConversations || 0),
    pendingCutsCount: Number(eco?.caja?.pendingCutsCount || 0)
  };
}

function updateLiveRibbonDOM() {
  const rightEl = document.getElementById('v3526LiveRibbonRight');
  // Con cola, el texto de la cinta lo pone app.js: aquí se borraría «pendientes» o «sin comprobar».
  if (!rightEl || uiState.mode === 'demo' || appSnapshot().state?.queue) return;
  const s = getEcosystemSummary();
  if (s.onlineDevices > 0 && s.bridgeOnline) {
    rightEl.textContent = `Base + Caja (${s.onlineDevices} PC) + CRM`;
  } else if (s.onlineDevices > 0) {
    rightEl.textContent = `Base + Caja POS (${s.onlineDevices} PC)`;
  } else if (s.hasOpenShift) {
    rightEl.textContent = 'Base + Turno abierto + CRM';
  } else if (s.bridgeOnline) {
    rightEl.textContent = 'Base + CRM en línea';
  } else if (s.connected) {
    rightEl.textContent = 'Base · Caja y CRM listos';
  }
}

function getActiveBankRate(bankKey) {
  const banks = uiState.data?.fx?.banks || (uiState.mode === 'demo' ? DEFAULT_BANKS : []);
  const key = String(bankKey || '').trim().toLowerCase();
  if (key) {
    const exact = banks.find((b) => String(b.key || '').toLowerCase() === key);
    if (exact) return exact;
  }
  const avg = banks.length
    ? banks.reduce((sum, b) => sum + Number(b.rateSell || 0), 0) / banks.length
    : Number(uiState.data?.fx?.market?.dop_por_usd || 0);
  return {
    key: '',
    label: banks.length ? 'Promedio bancario RD' : (avg > 0 ? 'Tasa de mercado' : 'por identificar'),
    rateSell: Number(avg.toFixed(2)),
    confirmedToday: Boolean(uiState.data?.fx?.confirmedToday ?? banks[0]?.confirmedToday),
    confirmedDate: uiState.data?.fx?.confirmedDate || banks[0]?.confirmedDate || ''
  };
}

function computeDopCentavos(amountMinor, currency, bankKey, fxData = null) {
  const cur = String(currency || 'DOP').toUpperCase();
  const minor = Number(amountMinor || 0);
  if (cur === 'DOP') return Math.round(minor);
  // Sin tasa conocida no hay equivalente: se devuelve null y la pantalla lo dice.
  const rate = Number(getActiveBankRate(bankKey)?.rateSell || 0);
  if (!(rate > 0)) return null;
  const market = fxData?.market || uiState.data?.fx?.market || {};
  if (cur === 'COP') {
    const copPerUsd = Number(market.cop_por_usd || 0);
    return copPerUsd > 0 ? Math.round(minor * (rate / copPerUsd)) : null;
  }
  if (cur === 'EUR') {
    const usdPerEur = Number(market.usd_por_eur || 0);
    return usdPerEur > 0 ? Math.round(minor * rate * usdPerEur) : null;
  }
  return Math.round(minor * rate);
}

function fmtDopEstimate(minor) {
  return minor == null ? 'sin tasa guardada' : fmtMoney(minor, 'DOP');
}

function fxRateSummary(currency, rateSell) {
  if (!(Number(rateSell) > 0)) return 'no guardada';
  const market = uiState.data?.fx?.market || {};
  const usdDop = `RD$${Number(rateSell).toFixed(2)}`;
  if (currency === 'COP' && market.cop_por_usd > 0) return `1 USD = ${usdDop} · Col$${Number(market.cop_por_usd).toLocaleString('en-US')}`;
  if (currency === 'EUR' && market.usd_por_eur > 0) return `1 EUR = US$${Number(market.usd_por_eur).toFixed(2)} · 1 USD = ${usdDop}`;
  return usdDop;
}

function appSnapshot() {
  return window.DcarelaFinanzasActions?.getSnapshot?.() || { state: {}, isLive: uiState.mode === 'live', accounts: [], categories: [], business: 'dcarela' };
}

function openNativeRoute(route) {
  window.DcarelaFinanzasActions?.openRoute?.(route);
}

function openNativePrefilled(opts) {
  closeModal();
  window.DcarelaFinanzasActions?.openPrefilledEntry?.(opts);
}

// La ventana de cortes solo ofrece acciones con permiso de escritura comprobado; sin ese dato queda en solo lectura. La demo solo simula.
function cutActionsAllowed() {
  const snap = appSnapshot();
  return uiState.mode === 'demo' || (!uiState.data?.inboxFromCopy && !snap.state?.copyAt && snap.canWriteCuts === true);
}

// El servidor todavía rechaza estas acciones desde el teléfono: se apagan con la misma señal de escritura que los cortes.
const PHONE_LOCKED = 'Todavía no disponible desde el teléfono.';
const lockedAttr = () => (cutActionsAllowed() ? '' : `disabled title="${PHONE_LOCKED}"`);
const lockedNote = () => (cutActionsAllowed() ? '' : `<p class="soft-note">${PHONE_LOCKED}</p>`);
function blockedFromPhone() {
  if (cutActionsAllowed()) return false;
  showToast(PHONE_LOCKED, true);
  return true;
}

function syncCutModalAccess() {
  const type = uiState.activeModal?.type;
  if (!['cuts','cut-review','cut-files','review'].includes(type)) return;
  if (type==='cut-files' && uiState.activeModal.payload?.busy) return;
  const root = document.getElementById('v3526ModalRoot');
  if (root && root.dataset.cutConnection !== cutConnectionKey()) renderModalRoot();
}

function cutConnectionKey() {
  const snap=appSnapshot();
  return [cutActionsAllowed(),snap.canReviewPosCuts===true,...(snap.enCola?['cola',snap.cortesEnEspera.size]:[]),snap.state?.cutFiles===true,
    Boolean(uiState.data?.inboxFromCopy || snap.state?.copyAt),Boolean(uiState.error)].join(':');
}

function closeModal() {
  uiState.activeModal = null;
  uiState.modalSerial = (uiState.modalSerial || 0) + 1;
  const serial = uiState.modalSerial;
  const root = document.getElementById('v3526ModalRoot');
  if (!root) return;
  const sheet = root.querySelector('.v3526-modal-sheet');
  const M = window.DcarelaMovimiento;
  if (sheet && typeof sheet.animate === 'function' && M?.cerrarHoja) {
    motionStop(root);
    motionStop(sheet);
    root.style.pointerEvents = 'none';
    Promise.resolve(M.cerrarHoja(root, sheet))
      .catch(() => {})
      .finally(() => {
        if (serial === uiState.modalSerial) { root.remove(); M.liberarModal?.(); }
      });
    return;
  }
  if (motionReduced() || !sheet || typeof sheet.animate !== 'function') {
    root.remove();
    return;
  }
  motionStop(root);
  motionStop(sheet);
  root.style.pointerEvents = 'none';
  appleMotion(root, { opacity: 1 }, { opacity: 0 }, { preset: 'smooth', duration: 200 });
  const sheetAnim = appleMotion(
    sheet,
    { y: 0, sx: 1, sy: 1, opacity: 1 },
    { y: 22, sx: 0.96, sy: 0.96, opacity: 0 },
    { preset: 'smooth', duration: 220 }
  );
  Promise.resolve(sheetAnim)
    .catch(() => {})
    .finally(() => {
      if (serial === uiState.modalSerial) root.remove();
    });
}

function openModal(type, payload = null) {
  // Se abre desde botones, avisos y enlaces, que no traen datos: la sucursal y la persona se fijan aquí.
  uiState.activeModal = { type, payload: type === 'subir-factura' ? payload || nuevaFactura({
    branch: appSnapshot().business, uid: currentUid(), demo: uiState.mode === 'demo' }) : payload };
  renderModalRoot();
}

/* ==========================================================================
   DOM Sync Hooks (Header Bell, Apple PNG Icons, Auto Cuts Popup, Routes)
   ========================================================================== */

function currentViewKey() {
  return document.documentElement.dataset.activeView || '';
}

function enhanceHeaderAndQuickActions() {
  const topActions = document.querySelector('.topbar .top-actions');
  if (topActions) {
    let bell = document.getElementById('v3526BellBtn');
    if (!bell) {
      bell = document.createElement('button');
      bell.id = 'v3526BellBtn';
      bell.type = 'button';
      bell.className = 'round-button v3526-bell-btn';
      bell.setAttribute('aria-label', 'Centro de alertas y confirmaciones');
      bell.innerHTML = `<svg class="ico"><use href="#ic-bell"/></svg><span class="v3526-bell-badge" hidden>0</span>`;
      bell.addEventListener('click', () => openModal('alerts-hub'));
      topActions.prepend(bell);
    }
    const total = Number(uiState.data?.counts?.totalPending || 0);
    const badge = bell.querySelector('.v3526-bell-badge');
    if (badge) {
      const nextHidden = total <= 0;
      const nextText = total > 9 ? '9+' : String(total);
      if (badge.hidden !== nextHidden) badge.hidden = nextHidden;
      if (badge.textContent !== nextText) badge.textContent = nextText;
    }
  }

  // Preserve crisp SF-style SVG vector medallions in Resumen quick actions
  document.querySelectorAll('.quick-actions .quick-action .quick-icon').forEach((iconBox) => {
    delete iconBox.dataset.v3526Emoji;
  });

  // Bloom Negro: sin emojis decorativos en las filas; el icono de dirección (entra/sale) lo genera app.js.
}

// El primer .section-head de una vista puede estar dentro de un panel (p. ej. Gastos por categoría):
// la tarjeta se coloca antes del bloque de primer nivel, nunca dentro de un panel.
function topLevelFinanceBlock(el) {
  const body = el?.closest('.finance-view-body');
  if (!body) return el;
  let node = el;
  while (node.parentElement && node.parentElement !== body) node = node.parentElement;
  return node;
}

function renderReviewCard() {
  const view = currentViewKey();
  // 22/12/2026: el dueño pidió ocultar «facturas captadas por revisar». Aquí solo quedan los cortes; la lista sigue en el buzón.
  const copy = reviewCardText(uiState.data && { ...uiState.data, invoiceCapturesState: 'hidden', invoiceCaptures: [], invoiceCapturesTotal: 0 }, { cutsAlone: !cutActionsAllowed(),
    fromCopy: uiState.data?.inboxFromCopy || Boolean(appSnapshot().state?.copyAt) });
  let card = document.getElementById('v3569ReviewCard');
  const anchor = view === 'home'
    ? document.querySelector('main.page #autoAviso')
    : (view === 'finance' ? topLevelFinanceBlock(document.querySelector('main.page .finance-view-body .section-head')) : null);
  if (!copy || !anchor) {
    card?.remove();
    return;
  }
  if (!card) {
    card = document.createElement('div');
    card.id = 'v3569ReviewCard';
    card.className = 'v3526-cut-action-card';
  }
  if (card.nextElementSibling !== anchor) anchor.parentElement.insertBefore(card, anchor);
  const sig = `${view}:${copy.title}:${copy.detail}`;
  if (card.dataset.sig === sig) return;
  card.dataset.sig = sig;
  card.innerHTML = `
    <div class="v3526-cut-action-copy">
      <div class="v3526-cut-action-title"><span class="pulse-dot" aria-hidden="true"></span> <span>${esc(copy.title)}</span></div>
      <div class="v3526-cut-action-sub">${esc(copy.detail)}</div>
    </div>
    <button type="button" class="secondary-btn v3526-cut-action-btn">Ver lista</button>
  `;
  card.querySelector('button').onclick = () => openModal('review');
}

function renderInboxStrip() {
  // Never render the legacy pill strip; mount an unobtrusive Confirmar Corte action card when cuts await confirmation
  document.getElementById('v3526InboxStrip')?.remove();
  renderReviewCard();

  const view = currentViewKey();
  const snap = appSnapshot();
  const pendingCuts = cutActionsAllowed()
    ? pendingReviewCuts(uiState.data)
    : [];
  const existingCard = document.getElementById('v3526CutActionCard');

  if (!pendingCuts.length || (view !== 'home' && view !== 'finance')) {
    existingCard?.remove();
  } else {
    const confirmable = pendingCuts.filter((c) => canConfirmCutInUi(c, assessCut(c, snap.business)));
    const totalTransfer = confirmable.reduce((s, c) => s + getEffectiveCutEntry(c).effectiveCentavos, 0);
    const totalReported = totalCountedDop(pendingCuts);
    const sig = `${view}:${pendingCuts.map((c) => `${c.id}:${c.status}`).join(',')}:${totalTransfer}:${totalReported}`;

    const slot = view === 'finance' ? document.getElementById('v3526DayCutSlot') : null;
    // Va después del saldo: la deuda de la tarjeta y «Pagar tarjeta» tienen que verse al abrir.
    const anchorHome = view === 'home' ? (document.querySelector('main.page #autoAviso') || document.querySelector('main.page .hero')) : null;
    const anchorFin = view === 'finance' && !slot ? topLevelFinanceBlock(document.querySelector('main.page .finance-view-body .section-head')) : null;
    const hostReady = Boolean(slot || anchorHome || anchorFin);

    if (hostReady) {
      let card = existingCard;
      if (!card) {
        card = document.createElement('div');
        card.id = 'v3526CutActionCard';
        card.className = 'v3526-cut-action-card';
      }
      if (slot && card.parentElement !== slot) {
        slot.appendChild(card);
      } else if (!slot && anchorHome && (card.parentElement !== anchorHome.parentElement || card.nextElementSibling !== anchorHome)) {
        anchorHome.parentElement.insertBefore(card, anchorHome);
      } else if (!slot && anchorFin && (card.parentElement !== anchorFin.parentElement || card.nextElementSibling !== anchorFin)) {
        anchorFin.parentElement.insertBefore(card, anchorFin);
      }
      /* En Finanzas la tarjeta es una línea compacta con acción secundaria: el botón primario "Confirmar corte" vive solo en Resumen y en la ventana de cortes. */
      const compactCard = view === 'finance';
      card.className = `v3526-cut-action-card${compactCard ? ' is-compact' : ''}`;
      if (card.dataset.sig !== sig) {
        card.dataset.sig = sig;
        const subText = totalTransfer > 0
          ? `Contado ${formatCutAmount(totalReported, 'DOP')} · Suma <span class="v3526-cut-action-sum">+${fmtMoney(totalTransfer, 'DOP')}</span> a Efectivo`
          : `Reportado ${formatCutAmount(totalReported, 'DOP')} · Toca para validar y sumar el cuadre`;
        card.innerHTML = `
          <div class="v3526-cut-action-copy">
            <div class="v3526-cut-action-title"><span class="pulse-dot" aria-hidden="true"></span> <span>${pendingCuts.length} corte${pendingCuts.length > 1 ? 's' : ''} por confirmar</span></div>
            <div class="v3526-cut-action-sub">${subText}</div>
          </div>
          <button type="button" class="${compactCard ? 'secondary-btn compact' : 'primary-btn'} v3526-cut-action-btn" id="v3526OpenCutsCta">${compactCard ? 'Ver cortes' : (confirmable.length ? 'Confirmar corte' : 'Revisar corte')}</button>
        `;
        const cta = card.querySelector('#v3526OpenCutsCta');
        if (cta) cta.onclick = () => openModal('cuts');
        window.DcarelaAppleMotion?.applyApplePress?.(card);
        window.DcarelaAppleMotion?.animateCountUps?.(card);
        if (!motionReduced() && typeof card.animate === 'function') {
          motionReveal(card, { y: 10, scale: 0.985, duration: 380 });
          const ico = card.querySelector('.v3526-cut-action-title img, .v3526-cut-action-title svg');
          if (ico) motionPop(ico, { delay: 40, duration: 340 });
        }
      }
    }
  }

  if (
    view === 'home'
    && !uiState.autoCutPrompted
    && !uiState.activeModal
    && !appSnapshot().state?.modal
    && pendingCuts.length > 0
  ) {
    uiState.autoCutPrompted = true;
    setTimeout(() => {
      if (!uiState.activeModal && !appSnapshot().state?.modal && cutActionsAllowed() && currentViewKey() === 'home' && Number(uiState.data?.counts?.cuts || 0) > 0) {
        openModal('cuts');
      }
    }, 360);
  }
}

function simplifyHistoryFilters() {
  if (currentViewKey() !== 'route:search') return;
  const searchPage = document.querySelector('[data-v3526-page="search"]');
  if (!searchPage) return;
  const chipsRow = searchPage.querySelector('.search-chips');
  if (!chipsRow) return;

  const extraNodes = searchPage.querySelectorAll('.search-advanced-fields, .filter-grid, .search-accounts');
  extraNodes.forEach((n) => {
    n.style.display = uiState.searchMoreFilters ? '' : 'none';
  });

  const labelHtml = `<svg class="ico ico-14" style="width:14px;height:14px"><use href="#ic-filter"/></svg><span>${uiState.searchMoreFilters ? 'Menos filtros' : 'Más filtros'}</span>`;
  let btn = document.getElementById('v3526MoreFiltersBtn');
  if (!btn) {
    btn = document.createElement('button');
    btn.id = 'v3526MoreFiltersBtn';
    btn.type = 'button';
    btn.onclick = () => {
      uiState.searchMoreFilters = !uiState.searchMoreFilters;
      simplifyHistoryFilters();
      if (uiState.searchMoreFilters && !motionReduced()) {
        searchPage.querySelectorAll('.search-advanced-fields, .filter-grid, .search-accounts').forEach((n, idx) => {
          if (typeof n.animate === 'function') {
            motionReveal(n, { y: 10, delay: idx * 35, duration: 360 });
          }
        });
      }
      window.DcarelaAppleMotion?.applyApplePress?.(searchPage);
    };
    chipsRow.appendChild(btn);
  }
  btn.className = `chip ${uiState.searchMoreFilters ? 'is-active' : ''}`;
  btn.innerHTML = labelHtml;
}

async function loadFacturadorForBooks(businessId) {
  if (uiState.facturadorLoading) return;
  uiState.facturadorLoading = true;
  uiState.facturadorBusiness = businessId;
  uiState.facturadorError = '';
  try {
    const result = await loadFacturadorSales(businessId);
    if (uiState.facturadorBusiness !== businessId) return;
    uiState.facturadorSales = result.sales;
  } catch (err) {
    if (uiState.facturadorBusiness !== businessId) return;
    uiState.facturadorSales = [];
    uiState.facturadorError = err?.message || 'No se pudo leer el Facturador.';
  } finally {
    if (uiState.facturadorBusiness === businessId) uiState.facturadorLoadedAt = Date.now();
    uiState.facturadorLoading = false;
    renderFiscalHost();
  }
}

function invalidateFiscalRender() {
  const host = document.getElementById('v3526FiscalHost');
  if (host) delete host.dataset.renderedSig;
}

async function refreshFiscalAfterRevisionConflict(error, kind) {
  if (error?.status !== 409 || error?.code !== 'fiscal_revision_conflict') return false;
  closeModal();
  invalidateFiscalRender();
  let refreshed = false;
  if (kind === 'facturador') {
    await loadFacturadorForBooks(uiState.facturadorBusiness || appSnapshot().business || '');
    refreshed = !uiState.facturadorError;
  } else {
    await loadInbox(false, { force: true });
    renderFiscalHost();
    refreshed = !uiState.error;
  }
  showToast(refreshed
    ? 'El comprobante cambió en otra sesión. Se recargó la vista; ábrelo de nuevo antes de guardar.'
    : 'El comprobante cambió en otra sesión y no se pudo recargar. Actualiza la página antes de editar.', true);
  return true;
}

function isDgiiEcf(row) {
  return [row?.ncf, row?.id].some(value => /^E\d{12}(?:[_#]\d+)?$/i.test(String(value || '').trim()));
}

function facturadorItems(row) {
  try {
    const items = JSON.parse(row.items_json || '[]');
    return Array.isArray(items) ? items.slice(0, 60) : [];
  } catch { return []; }
}

// 36.17 · plegado del buzón
const plegarBuzon = (id, titulo, html) => `<details class="plegado" data-plegado="${id}"${appSnapshot().state?.abiertos?.[id] ? ' open' : ''}><summary><span>${titulo}</span><span class="chev" aria-hidden="true">›</span></summary>${html}</details>`;
// fin plegado del buzón

function renderFiscalHost() {
  document.getElementById('v3526FinanceFiscalShortcut')?.remove();
  const host = document.getElementById('v3526FiscalHost');
  if (!host) return;
  const snap = appSnapshot();
  const businessId = snap.business || '';
  if (businessId && businessId !== uiState.facturadorBusiness) {
    uiState.facturadorBusiness = businessId;
    uiState.facturadorSales = [];
    uiState.facturadorLoadedAt = 0;
    uiState.facturadorError = '';
  }
  if (uiState.mode === 'live' && businessId && !snap.state?.authRequired &&
      !uiState.facturadorLoading && Date.now() - uiState.facturadorLoadedAt > 120000) {
    void loadFacturadorForBooks(businessId);
  }
  const fiscal = uiState.data?.fiscal || { compras: [], revisar: [], ventas: [], hermes: {}, summary: {} };
  const tab = uiState.fiscalTab;
  const rows = tab === 'revisar' ? fiscal.revisar : tab === 'compras' ? fiscal.compras : tab === 'facturador' ? uiState.facturadorSales : fiscal.ventas;
  const nextSig = `${businessId}|${tab}|${fiscal.revisar.length}|${fiscal.compras.length}|${fiscal.ventas.length}|${uiState.facturadorSales.length}|${uiState.facturadorLoadedAt}|${uiState.facturadorLoading ? 1 : 0}|${uiState.facturadorError}|${cutActionsAllowed() ? 1 : 0}`;
  if (host.dataset.renderedSig === nextSig && host.children.length) return;
  host.dataset.renderedSig = nextSig;
  delete host.dataset.dcHostAnimated;

  host.innerHTML = `
    <div class="v3526-card">
      <div class="v3526-card-head">
        <h3>${ae('🖥️', 17)} Hermes Facturador DGII</h3>
        <span class="v3526-tag ${uiState.mode === 'live' && uiState.facturadorLoadedAt && !uiState.facturadorError ? 'ok' : 'warn'}">${uiState.mode === 'demo' ? 'Vista previa' : uiState.facturadorLoading ? 'Consultando' : uiState.facturadorError ? 'Lectura fallida' : uiState.facturadorLoadedAt ? 'Lectura confirmada' : 'Sin comprobar'}</span>
      </div>
      <p class="soft-note" style="margin:0 0 8px">Las propuestas 607 pueden traer ventas sin validar. No suman cobros.</p>
      <div class="search-chips" style="margin:6px 0 10px">
        <button type="button" class="chip ${tab === 'revisar' ? 'is-active' : ''}" data-ftab="revisar">${ae('⚠️', 13)} Por revisar (${fiscal.revisar.length})</button>
        <button type="button" class="chip ${tab === 'compras' ? 'is-active' : ''}" data-ftab="compras">${ae('🛒', 13)} Compras 606 (${fiscal.compras.length})</button>
        <button type="button" class="chip ${tab === 'ventas' ? 'is-active' : ''}" data-ftab="ventas">${ae('🧾', 13)} Propuestas 607 (${fiscal.ventas.length})</button>
        <button type="button" class="chip ${tab === 'facturador' ? 'is-active' : ''}" data-ftab="facturador">${ae('📄', 13)} Facturador (${uiState.facturadorSales.length})</button>
      </div>
      ${lockedNote()}
      ${tab === 'facturador' && uiState.facturadorLoading ? '<p class="soft-note">Consultando comprobantes de esta sucursal…</p>' : ''}
      ${tab === 'facturador' && uiState.facturadorError ? `<p class="notice warning" role="alert">${esc(uiState.facturadorError)}</p>` : ''}
      ${tab === 'facturador' ? (rows.length ? rows.map((row) => {
        const items = facturadorItems(row);
        const needsHermes = Boolean(row.requiere_verificacion_hermes || (!row.verificado_hermes && (/por confirmar/i.test(String(row.forma_pago || '')) || /por confirmar/i.test(String(row.cliente || '')))));
        const statusBadge = row.estado === 'anulado_irreal'
          ? '<span class="v3526-tag danger">Dato irreal descartado</span>'
          : row.verificado_hermes
            ? '<span class="v3526-tag ok">Verificado</span>'
            : needsHermes
              ? '<span class="v3526-tag warn">Por verificar con Hermes</span>'
              : '<span class="v3526-tag ok">Emitido</span>';
        return `<details class="v3526-list-row v3526-fiscal-detail"><summary><span><b>${esc(row.encf || 'e-CF sin número')}</b> ${statusBadge}<br><small>${esc(row.fecha || 'Sin fecha')} · ${esc(row.cliente || 'Consumidor final')}</small></span><b class="v3526-fiscal-total">${fmtMoney(row.total_centavos, 'DOP')}</b></summary>
          <div class="v3526-fiscal-body">
          <div class="info-line"><span>RNC</span><strong>${esc(row.rnc || 'No indicado')}</strong></div>
          <div class="info-line"><span>Subtotal</span><strong>${fmtMoney(row.subtotal_centavos, 'DOP')}</strong></div>
          <div class="info-line"><span>ITBIS</span><strong>${fmtMoney(row.itbis_centavos, 'DOP')}</strong></div>
          <div class="info-line"><span>Forma de pago</span><strong>${esc(row.forma_pago || 'No indicada')}</strong></div>
          <div class="info-line"><span>Estado</span><strong>${esc(row.estado || 'No indicado')}</strong></div>
          <p class="soft-note">${items.length ? items.map(item => `${esc(item.nombre || 'Artículo')} × ${esc(item.cantidad || '1')} · ${fmtMoney(item.monto_centavos || 0, 'DOP')}`).join('<br>') : 'El origen no incluyó desglose de artículos.'}</p>
          <div class="v3526-btn-row" style="margin-top:8px">
            <button type="button" class="secondary-btn compact" data-fval="${esc(row.id)}" data-fkind="facturador" ${lockedAttr()}>Verificar / Editar</button>
            <button type="button" class="secondary-btn compact" data-fhermes="${esc(row.id)}" ${lockedAttr()}>Pedir verificación a Hermes</button>
          </div></div>
        </details>`;
      }).join('') : uiState.facturadorLoading || uiState.facturadorError ? '' : '<p class="soft-note">Hermes todavía no ha registrado e-CF para esta sucursal.</p>') : rows.length ? rows.map((row) => {
        const isSale = tab === 'ventas';
        const statusOk = row.estado === 'validado';
        return `
          <div class="v3526-list-row">
            <div style="min-width:0;flex:1">
              <div style="font-size:13px;font-weight:700">${ae(isSale ? '🧾' : '🛒', 15)} ${esc(isSale ? row.cliente : row.proveedor)}</div>
              <div style="font-size:12px;opacity:.75">${esc(row.fecha)}${row.motivo ? ` · ${esc(row.motivo)}` : ''}</div>
              <details class="fila-detalle"><summary>Detalle</summary>NCF: ${esc(row.ncf)} · RNC: ${esc(isSale ? row.rncCliente : row.rnc)} · ${esc(row.origen)}</details>
            </div>
            <div style="text-align:right;flex-shrink:0">
              <div style="font-size:13px;font-weight:700">${fmtMoney(row.montoCentavos, 'DOP')}</div>
              <div class="v3526-btn-row" style="justify-content:flex-end;margin-top:4px">
                <span class="v3526-tag ${statusOk ? 'ok' : 'warn'}">${statusOk ? 'Validado' : 'Validar'}</span>
                <button type="button" class="secondary-btn compact" data-fval="${esc(row.id)}" data-fkind="${isSale ? '607' : '606'}" ${lockedAttr()}>${statusOk ? 'Editar' : 'Validar'}</button>
              </div>
            </div>
          </div>
        `;
      }).join('') : '<p class="soft-note" style="margin:6px 0">Sin comprobantes en esta pestaña.</p>'}
    </div>
  `;
  host.querySelectorAll('[data-ftab]').forEach((b) => {
    b.onclick = () => { uiState.fiscalTab = b.dataset.ftab; renderFiscalHost(); };
  });
  host.querySelectorAll('[data-fval]').forEach((b) => {
    b.onclick = () => {
      const list = b.dataset.fkind === 'facturador' ? uiState.facturadorSales : b.dataset.fkind === '607' ? fiscal.ventas : [...fiscal.revisar, ...fiscal.compras];
      const item = list.find((x) => x.id === b.dataset.fval);
      if (item) openModal('fiscal-validate', { kind: b.dataset.fkind, item });
    };
  });
  host.querySelectorAll('[data-fhermes]').forEach((b) => {
    b.onclick = async () => {
      const id = b.dataset.fhermes;
      const item = uiState.facturadorSales.find((x) => x.id === id);
      if (!item || blockedFromPhone()) return;
      if (uiState.mode === 'demo') {
        item.requiere_verificacion_hermes = true;
        item.verificado_hermes = false;
        showToast('Solicitud de verificación con Hermes marcada.');
        renderFiscalHost();
        return;
      }
      b.disabled = true;
      try {
        await apiCall({ action: 'pwaValidateFiscal', kind: 'facturador', id, decision: 'request_hermes', expected_revision: Number(item.correction_revision || 0) });
        await loadFacturadorForBooks(businessId);
        showToast('Solicitud enviada a Hermes.');
      } catch (err) {
        b.disabled = false;
        if (!await refreshFiscalAfterRevisionConflict(err, 'facturador')) showToast(err.message, true);
      }
    };
  });
}

function renderMailHost() {
  const host = document.getElementById('v3526MailHost');
  if (!host) return;
  const mail = uiState.data?.mail || { accounts: [], movements: [], summary: {} };
  const f = uiState.mailFilter;
  const isSubMail = (m) => ['suscripcion', 'cobro_servicio', 'consumo_digital'].includes(m.kind)
    || /suscrip|adobe|antigravity|google\s*one|google\s*ai|claude|chatgpt|openai|skool/i.test(`${m.subject || ''} ${m.bank || ''} ${m.proveedor || ''}`);

  const filtered = mail.movements.filter((m) => {
    if (f === 'pending') return !m.registered && isActionableMailMovement(m);
    if (f === 'retiro_codigo_cash') return m.kind === 'retiro_codigo_cash';
    if (f === 'transferencia') return m.kind.includes('transferencia');
    if (f === 'suscripcion') return isSubMail(m);
    if (f === 'consumo') return m.kind.includes('consumo') || m.kind === 'cobro_servicio';
    return true;
  });
  const pendingActionableMail = mail.movements.filter((m) => !m.registered && isActionableMailMovement(m)).length;

  const kindLabel = (m) => {
    const k = String(m?.kind || '');
    if (k === 'retiro_codigo_cash') return `${ae('🏧', 14)} Código Cash`;
    if (k.includes('entrada') || k.includes('recibida')) return `${ae('📥', 14)} Transferencia recibida`;
    if (k.includes('transferencia')) return `${ae('🔁', 14)} Transferencia enviada`;
    if (k === 'suscripcion' || isSubMail(m)) return `${ae('✨', 14)} Suscripción`;
    if (k === 'cobro_servicio') return `${ae('🧾', 14)} Servicio`;
    return `${ae('💳', 14)} Consumo bancario`;
  };

  const cuentas = `
    <div class="v3526-card">
      <div class="v3526-card-head">
        <h3>${ae('✉️', 17)} Correos Gmail conectados</h3>
        <button type="button" class="secondary-btn compact" id="v3526AddMailBtn" ${lockedAttr()}>+ Agregar correo</button>
      </div>
      ${mail.accounts.length ? mail.accounts.map((a) => `
        <div class="v3526-list-row">
          <div style="min-width:0;flex:1">
            <div style="font-size:13px;font-weight:700;word-break:break-word">${esc(a.email)}</div>
            <div style="font-size:11px;opacity:.75">${esc(a.label)} · ${esc(relTime(a.lastHeartbeatAt))}</div>
            <div style="margin-top:4px;display:flex;flex-wrap:wrap;gap:4px">
              <span class="v3526-tag ok">Activo</span>
              ${a.include_cash_codes ? `<span class="v3526-tag">${ae('🏧', 12)} Códigos Cash</span>` : ''}
              ${a.include_transfers ? `<span class="v3526-tag">${ae('🔁', 12)} Transferencias</span>` : ''}
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:5px;flex-shrink:0">
            <button type="button" class="secondary-btn compact" data-mail-script="${esc(a.email)}" ${lockedAttr()}>${ae('📋', 13)} Script .gs</button>
            ${mail.accounts.length > 1 ? `<button type="button" class="secondary-btn compact" data-mail-remove="${esc(a.email)}" ${lockedAttr()}>Quitar</button>` : ''}
          </div>
        </div>
      `).join('') : '<p class="soft-note">Agregue sus cuentas Gmail para leer transferencias y Códigos Cash.</p>'}
      <p class="soft-note" style="margin-top:8px">Actualice el <b>Script .gs</b> en sus cuentas Gmail para buscar también recibos de <b>Antigravity</b>, <b>Google AI</b> y <b>Adobe</b>.</p>
    </div>`;

  host.innerHTML = `
    ${lockedNote()}
    ${mail.accounts.length ? '' : cuentas}
    <div class="v3526-card">
      <div class="v3526-card-head">
        <h3>${ae('🏧', 17)} Códigos Cash y Transferencias</h3>
        <span class="v3526-tag warn">${pendingActionableMail} pendientes</span>
      </div>
      <div class="search-chips" style="margin:6px 0 10px">
        <button type="button" class="chip ${f === 'pending' ? 'is-active' : ''}" data-mfilter="pending">Pendientes</button>
        <button type="button" class="chip ${f === 'retiro_codigo_cash' ? 'is-active' : ''}" data-mfilter="retiro_codigo_cash">${ae('🏧', 13)} Códigos Cash</button>
        <button type="button" class="chip ${f === 'transferencia' ? 'is-active' : ''}" data-mfilter="transferencia">${ae('🔁', 13)} Transferencias</button>
        <button type="button" class="chip ${f === 'suscripcion' ? 'is-active' : ''}" data-mfilter="suscripcion">${ae('✨', 13)} Suscripciones</button>
        <button type="button" class="chip ${f === 'all' ? 'is-active' : ''}" data-mfilter="all">Todos</button>
      </div>
      ${filtered.length ? filtered.map((m) => {
        const mailAccountsList = appSnapshot().accounts?.length ? appSnapshot().accounts : (uiState.data?.accounts || []);
        const linkedAcc = findLinkedBankAccountForMail(m, mailAccountsList);
        const linkedLabel = linkedAcc?.nombre || m.suggestedAccountName || '';
        return `
        <div class="v3526-list-row">
          <div style="min-width:0;flex:1">
            <div style="font-size:12px;font-weight:700">${kindLabel(m)} · ${esc(m.bank)}</div>
            <div style="font-size:13px;font-weight:600;margin:2px 0">${esc(m.subject)}</div>
            <div style="font-size:11px;opacity:.75">${esc(verFecha(m.date))}</div>
            <details class="fila-detalle"><summary>Detalle</summary>${esc(m.accountEmail)}${m.reference ? ` · Ref: ${esc(m.reference)}` : ''}${linkedLabel ? ` · Cuenta vinculada: <b>${esc(linkedLabel)}</b>` : ''}</details>
          </div>
          <div style="text-align:right;flex-shrink:0">
            <div style="font-size:14px;font-weight:700">${fmtMoney(m.amountCentavos, m.currency)}</div>
            ${String(m.currency || 'DOP').toUpperCase() !== 'DOP' ? `<div style="font-size:11px;opacity:.72">≈ ${fmtDopEstimate(computeDopCentavos(m.amountCentavos, m.currency, linkedAcc?.bankKey || m.bank))}</div>` : ''}
            ${m.registered
              ? `<span class="v3526-tag ok" style="margin-top:5px">${ae('✅', 12)} Registrado</span>`
              : `<button type="button" class="primary-btn compact" style="margin-top:5px" data-mail-reg="${esc(m.id)}" ${lockedAttr()}>${ae('⚡', 13)} Anotar</button>`}
          </div>
        </div>
      `; }).join('') : '<p class="soft-note">No hay movimientos en este filtro.</p>'}
    </div>
    ${mail.accounts.length ? plegarBuzon('correos', `Correos conectados · ${mail.accounts.length}`, cuentas) : ''}
  `;

  host.querySelector('#v3526AddMailBtn').onclick = () => openModal('mail-add');
  host.querySelectorAll('[data-mfilter]').forEach((b) => {
    b.onclick = () => { uiState.mailFilter = b.dataset.mfilter; renderMailHost(); };
  });
  host.querySelectorAll('[data-mail-script]').forEach((b) => {
    b.onclick = () => openMailScriptModal(b.dataset.mailScript);
  });
  host.querySelectorAll('[data-mail-remove]').forEach((b) => {
    b.onclick = () => handleRemoveMailAccount(b.dataset.mailRemove);
  });
  host.querySelectorAll('[data-mail-reg]').forEach((b) => {
    b.onclick = () => {
      const mov = mail.movements.find((x) => x.id === b.dataset.mailReg);
      if (mov) openModal('mail-register', mov);
    };
  });
}

function subProviderEmoji(sub) {
  const key = `${sub?.proveedor || ''} ${sub?.nombre || ''}`.toLowerCase();
  if (/antigravity|google\s*ai|google\s*\*?\s*one/.test(key)) return '✨';
  if (/adobe/.test(key)) return '🅰️';
  if (/claude|anthropic/.test(key)) return '🧠';
  if (/chatgpt|openai/.test(key)) return '🤖';
  if (/skool/.test(key)) return '🎓';
  if (/apple/.test(key)) return '🍎';
  if (/google/.test(key)) return '☁️';
  return '💳';
}

function renderDebtsSubsHost() {
  const host = document.getElementById('v3526DebtsSubsHost');
  if (!host) return;
  const subs = Array.isArray(uiState.data?.subscriptions) ? uiState.data.subscriptions : [];
  const sig = `${uiState.mode}:${subs.map((s) => `${s.id}:${s.estado}:${s.ultimo_evento_at || ''}:${s.importe_rd_centavos || ''}:${s.importe_original || ''}`).join('|')}`;
  if (host.dataset.renderedKey === sig && host.childElementCount > 0) return;
  host.dataset.renderedKey = sig;

  if (!subs.length) {
    host.innerHTML = '';
    return;
  }

  // 36.17: lo que pide decisión queda a la vista; lo demás, plegado con su número.
  const pideDecision = (s) => ['pago_rechazado', 'requiere_atencion', 'pendiente_cobro'].includes(s.estado);
  const fila = (s) => {
        const icon = ae(subProviderEmoji(s), 16);
        const isWarn = pideDecision(s);
        const noRenueva = s.estado === 'cancelada' || /no se renovar/i.test(s.ultimo_resumen || '');
        const amountHtml = s.importe_rd_centavos != null && s.importe_rd_centavos > 0
          ? fmtMoney(s.importe_rd_centavos, 'DOP')
          : esc(s.importe_original || (noRenueva ? '—' : 'Activa'));
        const subMeta = [
          s.plan || '',
          s.subscription_slot ? `Ciclo ${s.subscription_slot}` : '',
          s.cuenta_gmail ? `Gmail: ${s.cuenta_gmail}` : '',
          s.importe_rd_centavos && s.importe_original ? s.importe_original : '',
          s.ultimo_evento_at ? String(s.ultimo_evento_at).slice(0, 10) : ''
        ].filter(Boolean).join(' · ');
        return `
          <div class="v3526-list-row" data-sub-id="${esc(s.id)}">
            <div style="min-width:0;flex:1">
              <div style="font-size:13px;font-weight:700;display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <span>${icon}</span>
                <span>${esc(s.nombre || 'Suscripción')}</span>
                <span class="v3526-tag ${isWarn ? 'danger' : noRenueva ? 'warn' : 'ok'}">${isWarn ? 'Revisar' : noRenueva ? 'No se renovará' : 'Activa'}</span>
              </div>
              ${subMeta ? `<div style="font-size:11px;opacity:.75;margin-top:2px">${esc(subMeta)}</div>` : ''}
              ${s.ultimo_resumen ? `<div style="font-size:11px;opacity:.82;margin-top:3px">${esc(s.ultimo_resumen)}</div>` : ''}
            </div>
            <div style="text-align:right;flex-shrink:0">
              <div style="font-size:13px;font-weight:700">${amountHtml}</div>
              ${s.proxima_fecha ? `<div style="font-size:10px;opacity:.7">Próx: ${esc(String(s.proxima_fecha).slice(0, 10))}</div>` : ''}
            </div>
          </div>`;
  };
  const revisar = subs.filter(pideDecision);
  const resto = subs.filter((s) => !pideDecision(s));
  const abierto = appSnapshot().state?.abiertos?.subs ? ' open' : '';
  host.innerHTML = (revisar.length ? `
    <div class="section-head"><h2>Suscripciones por revisar</h2><small>${revisar.length}</small></div>
    <div class="card">${revisar.map(fila).join('')}</div>` : '') + (resto.length ? `
    <details class="plegado" data-plegado="subs"${abierto}><summary><span>Suscripciones · ${resto.length}</span><span class="chev" aria-hidden="true">›</span></summary><div class="card">${resto.map(fila).join('')}</div></details>` : '');
  window.DcarelaPintaCobros?.();
}

function getEffectiveEcosystem() {
  if (uiState.mode === 'demo') {
    return uiState.ecosystem || linker().buildDemoInboxData().ecosystem || null;
  }
  if (uiState.ecosystem) return uiState.ecosystem;
  const snap = appSnapshot();
  const st = snap.state || {};
  const conn = st.liveConn || null;
  const biz = snap.business || 'dcarela';
  const devices = (conn?.devices || []).map((d) => ({
    id: d.id,
    name: d.nombre || d.name || d.id,
    status: d.status || 'activa',
    version: d.app_version || d.version || null,
    lastSeenAt: d.last_seen_at || null,
    online: Boolean(d.status === 'activa' && d.last_seen_at && (Date.now() - Date.parse(d.last_seen_at)) < 600000)
  }));
  return {
    ok: false,
    fallbackOnly: true,
    businessId: biz,
    branchName: snap.branchDisplayName || biz,
    checkedAt: null,
    database: {
      projectId: window.__DCARELA_FIREBASE_CONFIG?.projectId || 'erikccarela',
      connected: Boolean(conn?.connected || st.data),
      accountsCount: (snap.accounts || []).filter((a) => a.estado !== 'eliminada').length,
      movementsCount: (st.data?.movements || []).length,
      obligationsCount: (st.data?.costObligations || []).length + (st.data?.commitments || []).length,
      syncedAt: null
    },
    caja: {
      activeShift: conn?.openShifts?.[0] || null,
      openShifts: conn?.openShifts || [],
      recentClosings: [],
      devices,
      onlineDevices: devices.filter((d) => d.online).length,
      totalDevices: devices.length,
      salesTodayCount: 0,
      salesTodayCentavos: 0,
      recentSales: [],
      pendingCutsCount: Number(uiState.data?.counts?.cuts || 0)
    },
    crm: null
  };
}

function crmUrlForCurrentBranch() {
  const snap = appSnapshot();
  const isPlaza = Boolean(snap.isPlazaBranch);
  const base = location.hostname.includes('panel.dcarelacompufoto.com') ? 'https://crm.dcarelacompufoto.com/' : '../panel.html';
  return isPlaza ? `${base}?sucursal=plaza-artesanal` : base;
}

function renderConnectionHost() {
  const host = document.getElementById('v3526ConnectionHost');
  if (!host) return;
  const snap = appSnapshot();
  const eco = getEffectiveEcosystem();
  const userEmail = uiState.mode === 'demo' ? 'demo@dcarelacompufoto.com' : (window.DcarelaFirebase?.getCurrentUser?.()?.email || 'Sesión activa');
  const dbInfo = eco?.database || {};
  const cajaInfo = eco?.caja || {};
  const crmInfo = eco?.crm || {};
  const bridge = crmInfo.bridgeStatus || {};
  const nextSig = [
    uiState.mode, userEmail, uiState.ecosystemLoading ? 1 : 0, uiState.ecosystemError || '',
    dbInfo.connected ? 1 : 0, dbInfo.accountsCount || 0, dbInfo.movementsCount || 0, dbInfo.syncedAt || '',
    cajaInfo.onlineDevices || 0, cajaInfo.totalDevices || 0, cajaInfo.activeShift?.cajaNombre || '', cajaInfo.lastAppliedEventAt || '',
    bridge.online ? 1 : 0, crmInfo.unreadConversations || 0, crmInfo.quotesPending || 0, crmInfo.clientsCount || 0
  ].join('|');
  if (host.dataset.renderedSig === nextSig && host.children.length) return;
  host.dataset.renderedSig = nextSig;
  // Con un fallo de conexión, «Más opciones» sale abierto.
  const pliegue = host.closest?.('details');
  if (pliegue && uiState.mode !== 'demo' && (uiState.ecosystemError || (eco?.database && !dbInfo.connected))) pliegue.open = true;

  host.innerHTML = `
    <div class="section-head"><h2>Caja y CRM</h2></div>
    <div class="v3526-card">
      <div class="v3526-card-head">
        <h3>${ae('🔗', 17)} Ecosistema en vivo</h3>
        <span class="v3526-tag ${uiState.mode === 'demo' ? 'warn' : dbInfo.connected ? 'ok' : 'warn'}">${uiState.mode === 'demo' ? 'Vista Demo' : dbInfo.connected ? 'Conectado' : 'Verificando'}</span>
      </div>
      <div class="v3526-list-row">
        <div>
          <b>${ae('🗄️', 14)} Datos del negocio</b>
          <div style="font-size:11px;opacity:.74">${esc(userEmail)} · ${Number(dbInfo.accountsCount || 0)} cuentas · ${Number(dbInfo.movementsCount || 0)}${dbInfo.movementsSampled ? '+' : ''} mov.</div>
        </div>
        <span class="v3526-tag ${dbInfo.connected ? 'ok' : 'warn'}">${dbInfo.syncedAt ? relTime(dbInfo.syncedAt) : (uiState.mode === 'demo' ? 'Demo' : 'Activa')}</span>
      </div>
      <div class="v3526-list-row">
        <div>
          <b>${ae('🖥️', 14)} Caja POS · Terminales y Turnos</b>
          <div style="font-size:11px;opacity:.74">${cajaInfo.activeShift ? `Turno abierto: ${esc(cajaInfo.activeShift.cajaNombre || 'Caja')}` : 'Sin turno abierto ahora'} · ${Number(cajaInfo.onlineDevices || 0)}/${Number(cajaInfo.totalDevices || 0)} PC activas</div>
        </div>
        <span class="v3526-tag ${cajaInfo.onlineDevices > 0 || cajaInfo.activeShift ? 'ok' : ''}">${cajaInfo.lastAppliedEventAt ? `Respondió ${relEn(cajaInfo.lastAppliedEventAt)}` : (cajaInfo.onlineDevices > 0 ? 'En línea' : 'En espera')}</span>
      </div>
      <div class="v3526-list-row">
        <div>
          <b>${ae('💬', 14)} CRM · Chats, Cotizaciones y Clientes</b>
          <div style="font-size:11px;opacity:.74">${eco?.crm ? `${Number(crmInfo.unreadConversations || 0)} sin leer · ${Number(crmInfo.quotesPending || 0)} cotiz. · ${Number(crmInfo.clientsCount || 0)} clientes` : (uiState.ecosystemError || 'Consulta en espera')}</div>
        </div>
        <span class="v3526-tag ${bridge.online ? 'ok' : ''}">${bridge.online ? 'WA Online' : (eco?.crm ? 'CRM Activo' : 'Sincronizar')}</span>
      </div>
      <div class="v3526-btn-row">
        <button type="button" class="primary-btn compact" id="v3526EcoSyncBtn" ${uiState.ecosystemLoading ? 'disabled' : ''}>${ae('🔄', 13)} ${uiState.ecosystemLoading ? 'Actualizando…' : 'Probar y actualizar'}</button>
        <button type="button" class="secondary-btn compact" id="v3526OpenCajaCrmBtn">${ae('🖥️', 13)} Abrir Caja y CRM</button>
      </div>
    </div>
  `;

  host.querySelector('#v3526EcoSyncBtn').onclick = async () => {
    await window.DcarelaFinanzasReload?.();
    await loadInbox(false);
    showSyncOutcome('✅');
  };
  host.querySelector('#v3526OpenCajaCrmBtn').onclick = () => openNativeRoute('caja_crm');
}

function renderCajaCrmHost() {
  const host = document.getElementById('v3526CajaCrmHost');
  if (!host) return;
  const activeFocusedId = document.activeElement?.id || '';
  const activeSelStart = document.activeElement?.selectionStart;
  const activeSelEnd = document.activeElement?.selectionEnd;

  const snap = appSnapshot();
  const eco = getEffectiveEcosystem();
  const sub = uiState.cajaCrmTab || 'overview';
  const dbInfo = eco?.database || {};
  const caja = eco?.caja || {};
  const crm = eco?.crm || null;
  const bridge = crm?.bridgeStatus || {};
  const crmHref = crmUrlForCurrentBranch();
  const isPlaza = Boolean(snap.isPlazaBranch);

  const subTabs = [
    ['overview', '📊', 'Resumen'],
    ['caja', '🖥️', 'Caja'],
    ['crm', '💬', 'Chats'],
    ['clients', '👥', 'Clientes']
  ];

  let sectionHtml = '';
  // Lo primero a la vista; el resto de la lista, a un toque.
  const conResto = (id, lista, n, fila) => lista.slice(0, n).map(fila).join('') + (lista.length > n ? plegarBuzon(id, `Ver ${lista.length - n} más`, lista.slice(n).map(fila).join('')) : '');

  if (sub === 'overview') {
    const base = `
      <div class="v3526-card">
        <div class="v3526-card-head">
          <h3>${ae('🗄️', 17)} Datos del negocio</h3>
          <span class="v3526-tag ${dbInfo.connected ? 'ok' : 'warn'}">${dbInfo.connected ? 'En línea' : 'Sin conexión'}</span>
        </div>
        <div class="v3526-kpi-row">
          <div class="v3526-kpi"><small>Sucursal</small><strong>${esc(snap.branchDisplayName || (isPlaza ? 'Plaza Artesanal' : 'Central'))}</strong></div>
          <div class="v3526-kpi"><small>Cuentas activas</small><strong>${Number(dbInfo.accountsCount || 0)}</strong></div>
          <div class="v3526-kpi"><small>Obligaciones</small><strong>${Number(dbInfo.obligationsCount || 0)}</strong></div>
        </div>
        <div class="v3526-btn-row">
          <button type="button" class="secondary-btn compact" data-eco-action="refresh" ${uiState.ecosystemLoading ? 'disabled' : ''}>${ae('🔄', 13)} ${uiState.ecosystemLoading ? 'Actualizando…' : 'Actualizar ahora'}</button>
          <a class="secondary-btn compact" href="${esc(crmHref)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;display:inline-flex;align-items:center;gap:5px">${ae('🔗', 13)} Abrir CRM web</a>
        </div>
      </div>`;
    sectionHtml = `
      <div class="v3526-card">
        <div class="v3526-card-head">
          <h3>${ae('🖥️', 17)} Caja POS en tiempo real</h3>
          <span class="v3526-tag ${caja.onlineDevices > 0 || caja.activeShift ? 'ok' : ''}">${caja.onlineDevices > 0 ? `${caja.onlineDevices} PC en línea` : caja.activeShift ? 'Turno abierto' : 'En espera'}</span>
        </div>
        <div class="v3526-kpi-row is-montos">
          <div class="v3526-kpi"><small>Ventas de hoy</small><strong>${fmtMoney(ventaNetaHoy(caja), 'DOP')}</strong><span>${plural(Number(caja.salesTodayCount || 0), 'ticket', 'tickets')}${Number(caja.returnsTodayCentavos) > 0 ? ` · ya sin ${fmtMoney(caja.returnsTodayCentavos, 'DOP')} devueltos` : ''}</span></div>
          <div class="v3526-kpi"><small>Cortes pendientes</small><strong>${Number(caja.pendingCutsCount || 0)}</strong><span>${caja.lastAppliedEventAt ? `Respondió ${relEn(caja.lastAppliedEventAt)}` : 'Caja al día'}</span></div>
        </div>
        ${caja.activeShift ? `
          <div class="v3526-list-row" style="margin-top:6px">
            <div>
              <b>${ae('🟢', 13)} ${esc(caja.activeShift.cajaNombre || 'Caja activa')}</b>
              <div style="font-size:11px;opacity:.75">Abierta ${esc(relEn(caja.activeShift.openedAt))} · Base ${fmtMoney(caja.activeShift.montoAperturaCentavos || 0, 'DOP')}</div>
            </div>
            <button type="button" class="secondary-btn compact" data-eco-sub="caja">Ver POS</button>
          </div>
        ` : `<p class="soft-note" style="margin:6px 0 0">No hay turno de Caja abierto en este momento.</p>`}
        ${Number(caja.pendingCutsCount || 0) > 0 ? `<div class="v3526-btn-row"><button type="button" class="primary-btn compact" data-eco-open-cuts="1">${ae('🧾', 13)} ${cutActionsAllowed() ? 'Confirmar' : 'Ver'} ${Number(caja.pendingCutsCount)} corte${Number(caja.pendingCutsCount) === 1 ? '' : 's'}</button></div>` : ''}
      </div>

      <div class="v3526-card">
        <div class="v3526-card-head">
          <h3>${ae('💬', 17)} CRM, Clientes y Tareas</h3>
          <span class="v3526-tag ${bridge.online ? 'ok' : ''}">${bridge.online ? 'WhatsApp conectado' : 'Canal CRM'}</span>
        </div>
        ${crm ? `
          <div class="v3526-kpi-row is-montos">
            <div class="v3526-kpi"><small>Chats sin leer</small><strong>${Number(crm.unreadConversations || 0)}</strong><span>${Number(crm.handoffPending || 0)} atención humana</span></div>
            <div class="v3526-kpi"><small>Por cobrar POS</small><strong>${fmtMoney(crm.clientsReceivableCentavos || 0, 'DOP')}</strong><span>${Number(crm.clientsCount || 0)} clientes · ${Number(crm.quotesPending || 0)} cotiz.</span></div>
          </div>
          <div class="v3526-btn-row">
            <button type="button" class="secondary-btn compact" data-eco-sub="crm">Ver chats y cotizaciones</button>
            <button type="button" class="secondary-btn compact" data-eco-sub="clients">Clientes (${Number(crm.clientsCount || 0)}) y Tareas (${Number(crm.tasksPending || 0)})</button>
          </div>
        ` : `<div class="notice warning">${esc(uiState.ecosystemError || 'En «Más opciones», toque Actualizar ahora.')}</div>`}
      </div>
      ${plegarBuzon('cajacrm', 'Más opciones', base)}
    `;
  } else if (sub === 'caja') {
    const devs = caja.devices || [];
    const closings = (caja.recentClosings || []).slice(0, 4);
    const sales = caja.recentSales || [];
    const equipos = `
      ${devs.length ? devs.map((d) => `
        <div class="v3526-list-row">
          <div>
            <b>${ae(d.online ? '🟢' : '⚪', 13)} ${esc(d.name)}</b>
            <div style="font-size:11px;opacity:.75">Última señal: ${d.lastSeenAt ? esc(relEn(d.lastSeenAt)) : 'Sin señal reciente'}</div>
          </div>
          <span class="v3526-tag ${d.online ? 'ok' : ''}">${d.online ? 'En línea' : esc(d.status || 'Inactiva')}</span>
        </div>
      `).join('') : '<p class="soft-note">No hay cajas registradas en esta sucursal.</p>'}
      ${caja.lastAppliedEventAt ? `<div class="soft-note" style="margin-top:8px">Lo último llegó a Caja <b>${esc(relEn(caja.lastAppliedEventAt))}</b></div>` : ''}`;
    const cierre = (cl) => `
      <div class="v3526-list-row">
        <div>
          <b>${esc(cl.cajaNombre || 'Cierre de Caja')}</b>
          <div style="font-size:11px;opacity:.72">Cerrado ${esc(verFecha(relEn(cl.closedAt)))} · ${Number(cl.saleCount || 0)} ventas</div>
        </div>
        <div style="text-align:right">
          <strong>${fmtMoney(cl.efectivoAEntregarCentavos || cl.grossSalesCentavos || 0, 'DOP')}</strong>
          <div style="font-size:10px;opacity:.7">Efectivo cierre</div>
        </div>
      </div>`;
    const venta = (s) => `
      <div class="v3526-list-row">
        <div style="min-width:0;flex:1">
          <b>${esc(s.cliente || 'Consumidor Final')}</b>
          <div style="font-size:11px;opacity:.74">${s.folio ? `#${esc(s.folio)} · ` : ''}${esc(s.metodo || 'Pago')} · ${s.at ? esc(relTime(s.at)) : esc(s.fecha || '')}</div>
        </div>
        <strong class="income-text">${fmtMoney(s.totalCentavos || 0, 'DOP')}</strong>
      </div>`;
    sectionHtml = `
      <div class="v3526-card">
        <div class="v3526-card-head">
          <h3>${ae('🖥️', 17)} Turno actual</h3>
          <span class="v3526-tag">${Number(caja.salesTodayCount || 0)} ventas hoy</span>
        </div>
        <div class="info-line"><span>Ventas de hoy</span><strong>${fmtMoney(ventaNetaHoy(caja), 'DOP')}</strong></div>
        ${caja.activeShift ? `
          <div class="v3526-list-row">
            <div>
              <b>${ae('🟢', 13)} Turno abierto · ${esc(caja.activeShift.cajaNombre || 'Caja')}</b>
              <div style="font-size:11px;opacity:.75">Apertura: ${fmtMoney(caja.activeShift.montoAperturaCentavos || 0, 'DOP')} · Ventas turno: ${Number(caja.activeShift.saleCount || 0)}</div>
            </div>
            <strong class="income-text">${fmtMoney(caja.activeShift.grossSalesCentavos || 0, 'DOP')}</strong>
          </div>
        ` : '<div class="soft-note">Ningún turno abierto ahora.</div>'}
      </div>
      ${sales.length ? `<div class="v3526-card">
        <div class="v3526-card-head"><h3>${ae('🛍️', 17)} Ventas recientes de Caja</h3></div>
        ${conResto('caja-ventas', sales, 3, venta)}
      </div>` : ''}
      ${closings.length ? `<div class="v3526-card">
        <div class="v3526-card-head"><h3>${ae('🧾', 17)} Últimos cierres</h3></div>
        ${conResto('caja-cierres', closings, 1, cierre)}
      </div>` : ''}
      <div class="v3526-card">${plegarBuzon('caja-equipos', `Cajas conectadas · ${Number(caja.onlineDevices || 0)}`, equipos)}</div>
    `;
  } else if (sub === 'crm') {
    const convs = crm?.recentConversations || [];
    const quotes = crm?.recentQuotes || [];
    const pideAtencion = (c) => c.unreadCount > 0 || c.handoff;
    const chat = (c) => `
      <div class="v3526-list-row">
        <div style="min-width:0;flex:1">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
            <b>${esc(c.name)}</b>
            ${c.unreadCount > 0 ? `<span class="v3526-tag warn">${c.unreadCount === 1 ? '1 nuevo' : `${c.unreadCount} nuevos`}</span>` : ''}
            ${c.handoff ? `<span class="v3526-tag danger">Atender</span>` : ''}
          </div>
          <div style="font-size:12px;opacity:.78;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.preview || c.phone || 'Conversación')}</div>
        </div>
        <div style="font-size:11px;opacity:.7;flex-shrink:0">${esc(relTime(c.lastMessageAt))}</div>
      </div>`;
    const cotizacion = (q) => `
      <div class="v3526-list-row">
        <div style="min-width:0;flex:1">
          <b>${esc(q.cliente || 'Cliente')} · ${esc(q.folio || 'COT')}</b>
          <div style="font-size:11px;opacity:.74">${esc(q.titulo || 'Cotización')} · ${esc(q.creada ? verFecha(String(q.creada).slice(0, 10)) : '')}</div>
          <span class="v3526-tag ${q.estado === 'aprobada' || q.estado === 'en_caja' ? 'ok' : ''}" style="margin-top:4px">${esc(q.estado)}</span>
        </div>
        <div style="text-align:right;flex-shrink:0">
          <div style="font-weight:750">${fmtMoney(q.totalCentavos || 0, 'DOP')}</div>
          ${q.estado === 'enviada' ? `<div class="v3526-btn-row" style="margin-top:5px;justify-content:flex-end"><button type="button" class="secondary-btn compact" data-eco-quote-approve="${esc(q.id)}" ${lockedAttr()}>${ae('✅', 12)} Aprobar</button></div>` : ''}
        </div>
      </div>`;
    // La lista con lo que espera respuesta a la vista; lo demás, plegado.
    const lista = (id, titulo, filas, urge, fila) => {
      const ya = filas.filter(urge), otras = filas.filter((x) => !urge(x));
      return ya.map(fila).join('') + (otras.length ? plegarBuzon(id, `${titulo} · ${otras.length}`, otras.map(fila).join('')) : '');
    };
    sectionHtml = `
      <div class="v3526-card">
        <div class="v3526-card-head">
          <h3>${ae('📱', 17)} WhatsApp de ${esc(snap.branchDisplayName || 'la sucursal')}</h3>
          <span class="v3526-tag ${bridge.online ? 'ok' : 'warn'}">${bridge.online ? 'Conectada' : esc(bridge.status || 'En espera')}</span>
        </div>
        <div class="v3526-btn-row">
          <a class="primary-btn compact" href="${esc(crmHref)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;display:inline-flex;align-items:center;gap:6px">${ae('💬', 13)} Responder en el CRM</a>
        </div>
        ${plegarBuzon('crm-linea', 'Datos de la línea', `
          <div class="info-line"><span>Número vinculado</span><strong>${esc(bridge.connectedPhone || 'No configurado')}</strong></div>
          <div class="info-line"><span>Asistente automático</span><strong>${bridge.botEnabled ? 'Activo' : 'Manual'}</strong></div>
          <div class="info-line"><span>Conversaciones activas / sin leer</span><strong>${Number(crm?.conversationsTotal || 0)} · ${Number(crm?.unreadConversations || 0)} sin leer</strong></div>`)}
      </div>
      ${lockedNote()}
      ${convs.length ? `<div class="v3526-card">
        <div class="v3526-card-head">
          <h3>${ae('💬', 17)} Chats</h3>
          <span class="v3526-tag ${Number(crm?.handoffPending || 0) > 0 ? 'warn' : ''}">${Number(crm?.handoffPending || 0)} atención</span>
        </div>
        ${lista('crm-chats', 'Otros chats', convs, pideAtencion, chat)}
      </div>` : ''}
      ${quotes.length ? `<div class="v3526-card">
        <div class="v3526-card-head">
          <h3>${ae('🧾', 17)} Cotizaciones</h3>
          <span class="v3526-tag">${Number(crm?.quotesPending || 0)} pendientes</span>
        </div>
        ${lista('crm-cotizaciones', 'Otras cotizaciones', quotes, (q) => q.estado === 'enviada', cotizacion)}
      </div>` : ''}
    `;
  } else {
    const q = String(uiState.clientSearch || '').trim().toLocaleLowerCase('es');
    const clients = (crm?.recentClients || []).filter((c) => !q || `${c.nombre} ${c.telefono}`.toLocaleLowerCase('es').includes(q));
    const tasks = [...(crm?.pendingTasks || [])].sort((a, b) => Number(Boolean(b.vencida)) - Number(Boolean(a.vencida)));
    const todayStr = new Date().toISOString().slice(0, 10);
    const cliente = (cl) => `
      <div class="v3526-list-row">
        <div style="min-width:0;flex:1">
          <b>${esc(cl.nombre)}</b>
          <div style="font-size:11px;opacity:.74">${esc(cl.telefono || 'Sin teléfono')}${cl.diasCredito ? ` · Crédito ${cl.diasCredito}d` : ''}</div>
        </div>
        <div style="text-align:right;flex-shrink:0">
          <div class="${cl.saldoCentavos > 0 ? 'expense-text' : ''}" style="font-weight:750">${cl.saldoCentavos > 0 ? `Debe ${fmtMoney(cl.saldoCentavos, 'DOP')}` : 'Al día'}</div>
          <button type="button" class="secondary-btn compact" style="margin-top:4px" data-eco-client="${esc(cl.id)}" data-eco-client-name="${esc(cl.nombre)}" ${lockedAttr()}>Ver compras</button>
        </div>
      </div>`;
    const tarea = (t) => `
      <div class="v3526-list-row">
        <div style="min-width:0;flex:1">
          <b>${esc(t.titulo)}</b>
          <div style="font-size:11px;opacity:.74">${esc(t.empleadoNombre || 'Equipo')} · ${esc(t.fechaLimite ? verFecha(t.fechaLimite) : 'Sin fecha')}${t.horaLimite ? ` ${esc(t.horaLimite)}` : ''}${t.vencida ? ' · Vencida' : ''}</div>
        </div>
        <button type="button" class="secondary-btn compact" data-eco-task-done="${esc(t.id)}" ${lockedAttr()}>${ae('✔️', 12)} Listo</button>
      </div>`;
    const deben = q ? clients : clients.filter((c) => c.saldoCentavos > 0);
    const alDia = q ? [] : clients.filter((c) => !(c.saldoCentavos > 0));
    const vencidas = tasks.filter((t) => t.vencida).length;
    sectionHtml = `
      ${lockedNote()}
      <div class="v3526-card">
        <div class="v3526-card-head">
          <h3>${ae('👥', 17)} Clientes de Caja</h3>
          <span class="v3526-tag">${Number(crm?.clientsCount || 0)} total</span>
        </div>
        <input type="search" class="field-control" id="v3526ClientSearchInput" value="${esc(uiState.clientSearch || '')}" placeholder="Buscar cliente o teléfono..." autocomplete="off" style="margin-bottom:8px">
        ${deben.map(cliente).join('')}
        ${alDia.length ? plegarBuzon('cli-aldia', `Al día · ${alDia.length}`, alDia.map(cliente).join('')) : ''}
        ${clients.length ? '' : '<p class="soft-note">Sin coincidencias en los clientes recientes.</p>'}
      </div>
      <div class="v3526-card">
        <div class="v3526-card-head">
          <h3>${ae('✅', 17)} Tareas del equipo</h3>
          <span class="v3526-tag ${Number(crm?.tasksOverdue || 0) > 0 ? 'warn' : ''}">${Number(crm?.tasksPending || 0)} pend.</span>
        </div>
        ${tasks.length ? conResto('cli-tareas', tasks, Math.max(3, vencidas), tarea) : '<p class="soft-note">No hay tareas pendientes.</p>'}
        ${plegarBuzon('cli-nueva', 'Nueva tarea', `
          <form id="v3526NewTaskForm" style="display:grid;gap:8px">
            <input type="text" class="field-control" name="task-title" placeholder="Qué hay que hacer" maxlength="140" required>
            <div class="filter-grid filter-grid-dates">
              <input type="date" class="field-control" name="task-date" value="${esc(todayStr)}" aria-label="Fecha límite">
              <button type="submit" class="primary-btn compact" ${lockedAttr()}>${ae('➕', 13)} Crear tarea</button>
            </div>
          </form>`)}
      </div>
    `;
  }

  host.innerHTML = `
    <div class="v3526-seg-tabs v3526-eco-tabs" role="tablist" aria-label="Vistas de Caja y CRM">
      ${subTabs.map(([id, em, label]) => `<button type="button" class="chip ${sub === id ? 'is-active' : ''}" data-eco-tab="${id}">${ae(em, 13)} ${label}</button>`).join('')}
    </div>
    ${!dbInfo.connected || uiState.ecosystemError ? `<div class="notice warning" role="status">Sin conexión. Los datos pueden estar atrasados.<button type="button" class="secondary-btn full" data-eco-action="refresh">Actualizar ahora</button></div>` : ''}
    ${sectionHtml}
  `;

  if (activeFocusedId === 'v3526ClientSearchInput') {
    const inp = host.querySelector('#v3526ClientSearchInput');
    if (inp) {
      inp.focus();
      if (typeof activeSelStart === 'number') inp.setSelectionRange(activeSelStart, activeSelEnd ?? activeSelStart);
    }
  }

  host.querySelectorAll('[data-eco-tab], [data-eco-sub]').forEach((b) => {
    b.onclick = () => {
      uiState.cajaCrmTab = b.dataset.ecoTab || b.dataset.ecoSub || 'overview';
      delete host.dataset.dcHostAnimated;
      renderCajaCrmHost();
      window.DcarelaMotionRefresh?.(host);
    };
  });
  host.querySelectorAll('[data-eco-action="refresh"]').forEach((b) => {
    b.onclick = async () => {
      await loadInbox(false);
      showSyncOutcome('🔄');
    };
  });
  host.querySelectorAll('[data-eco-open-cuts]').forEach((b) => {
    b.onclick = () => openModal(cutActionsAllowed() ? 'cuts' : 'review');
  });
  host.querySelector('#v3526ClientSearchInput')?.addEventListener('input', (ev) => {
    uiState.clientSearch = ev.target.value || '';
    renderCajaCrmHost();
  });
  host.querySelectorAll('[data-eco-quote-approve]').forEach((b) => {
    b.onclick = async () => {
      const id = b.dataset.ecoQuoteApprove;
      if (blockedFromPhone()) return;
      if (uiState.mode === 'demo') {
        const qItem = uiState.ecosystem?.crm?.recentQuotes?.find((x) => x.id === id);
        if (qItem) qItem.estado = 'aprobada';
        renderCajaCrmHost();
        showToast('Cotización aprobada en la demostración.', false, '✅');
        return;
      }
      try {
        await apiCall({ action: 'cotizacionEstado', id, estado: 'aprobada' });
        await loadInbox(false);
        showToast('Cotización aprobada en CRM.', false, '✅');
      } catch (err) { showToast(err.message || 'No se pudo aprobar la cotización.', true); }
    };
  });
  host.querySelectorAll('[data-eco-task-done]').forEach((b) => {
    b.onclick = async () => {
      const id = b.dataset.ecoTaskDone;
      if (blockedFromPhone()) return;
      if (uiState.mode === 'demo') {
        if (uiState.ecosystem?.crm?.pendingTasks) {
          uiState.ecosystem.crm.pendingTasks = uiState.ecosystem.crm.pendingTasks.filter((t) => t.id !== id);
          uiState.ecosystem.crm.tasksPending = uiState.ecosystem.crm.pendingTasks.length;
        }
        renderCajaCrmHost();
        showToast('Tarea completada en la demostración.', false, '✔️');
        return;
      }
      try {
        await apiCall({ action: 'tareaEstado', id, estado: 'completada' });
        await loadInbox(false);
        showToast('Tarea marcada como completada.', false, '✔️');
      } catch (err) { showToast(err.message || 'No se pudo completar la tarea.', true); }
    };
  });
  host.querySelector('#v3526NewTaskForm')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const fd = new FormData(ev.target);
    const titulo = String(fd.get('task-title') || '').trim();
    const fecha = String(fd.get('task-date') || '').trim() || null;
    if (!titulo || blockedFromPhone()) return;
    if (uiState.mode === 'demo') {
      uiState.ecosystem?.crm?.pendingTasks?.unshift({
        id: `demo-task-${Date.now()}`,
        titulo,
        fechaLimite: fecha,
        empleadoNombre: 'Erick',
        estado: 'pendiente',
        vencida: false
      });
      if (uiState.ecosystem?.crm) uiState.ecosystem.crm.tasksPending = uiState.ecosystem.crm.pendingTasks.length;
      renderCajaCrmHost();
      showToast('Tarea creada en la demostración.', false, '✅');
      return;
    }
    try {
      await apiCall({ action: 'tareaCrear', titulo, fecha, prioridad: 'normal' });
      ev.target.reset();
      await loadInbox(false);
      showToast('Tarea guardada en CRM de la sucursal.', false, '✅');
    } catch (err) { showToast(err.message || 'No se pudo crear la tarea.', true); }
  });
  host.querySelectorAll('[data-eco-client]').forEach((b) => {
    b.onclick = async () => {
      const cid = b.dataset.ecoClient;
      const cname = b.dataset.ecoClientName || 'Cliente';
      if (blockedFromPhone()) return;
      if (uiState.mode === 'demo') {
        const cl = uiState.ecosystem?.crm?.recentClients?.find((x) => x.id === cid) || { nombre: cname, saldoCentavos: 0, diasCredito: 15 };
        openModal('client-pos-detail', {
          nombre: cl.nombre,
          telefono: cl.telefono || '809-555-0000',
          balance_centavos: cl.saldoCentavos || 0,
          credit_days: cl.diasCredito || 0,
          compras: [{ fecha: new Date().toISOString().slice(0, 10), total_centavos: 480000, folio: 'DEMO-41', lineas: [{ nombre: 'Sesión / Impresión Demo', cantidad: 1 }] }]
        });
        return;
      }
      try {
        showToast(`Consultando historial POS de ${cname}…`, false, '🔍');
        const det = await apiCall({ action: 'posClienteDetalle', customer_id: cid });
        openModal('client-pos-detail', det);
      } catch (err) { showToast(err.message || 'No se pudo cargar el cliente.', true); }
    };
  });
}

function renderSettingsHost() {
  const host = document.getElementById('v3526SettingsTopHost');
  if (!host) return;

  const snap = appSnapshot();
  const isDemoFx = uiState.mode === 'demo';
  const banks = uiState.data?.fx?.banks || (isDemoFx ? DEFAULT_BANKS : []);
  const fxConfirmedToday = Boolean(uiState.data?.fx?.confirmedToday ?? banks.some((b) => b.confirmedToday));
  const fxDate = uiState.data?.fx?.confirmedDate || new Date().toISOString().slice(0, 10);
  const cardLinks = Object.values(uiState.data?.cardLinks || {});
  const isIosBrowser = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.matchMedia('(display-mode: standalone)').matches && !window.navigator.standalone;

  const botonAlertas = `<button type="button" class="${uiState.pushSubscribed ? 'secondary-btn' : 'primary-btn'} compact" id="v3526PushEnableBtn" ${uiState.pushBusy ? 'disabled' : ''} ${lockedAttr()}>${ae(uiState.pushSubscribed ? '🔄' : '🔔', 14)} ${uiState.pushSubscribed ? 'Renovar alertas' : 'Activar alertas'}</button>`;
  const botonProbar = `<button type="button" class="secondary-btn compact" id="v3526PushTestBtn" ${uiState.pushBusy ? 'disabled' : ''} ${lockedAttr()}>${ae('🧪', 14)} Probar alerta</button>`;
  // La tasa que usa la app cuando la cuenta no es de un banco (la misma de getActiveBankRate).
  const enUso = getActiveBankRate('');

  host.innerHTML = `
    <div class="v3526-card">
      ${uiState.pushSubscribed ? `${lockedNote()}${plegarBuzon('aj-push', 'Alertas en iPhone: activas', `<div class="v3526-btn-row">${botonAlertas}${botonProbar}</div>`)}` : `
      <div class="v3526-card-head">
        <h3>${ae('🔔', 17)} Alertas en iPhone</h3>
        <span class="v3526-tag warn">Sin activar</span>
      </div>
      ${isIosBrowser ? '<div class="notice warning" style="margin-bottom:8px">En iPhone, toque <b>Compartir → Añadir a pantalla de inicio</b> y abra la app desde el ícono.</div>' : ''}
      <p class="soft-note" style="margin:0 0 8px">Avisos en su teléfono, sin WhatsApp.</p>
      ${lockedNote()}
      <div class="v3526-btn-row">${botonAlertas}</div>
      ${plegarBuzon('aj-push', 'Más opciones', botonProbar)}`}
    </div>

    <div class="v3526-card">
      <div class="v3526-card-head">
        <h3>${ae('💱', 17)} Tasa del dólar</h3>
        <span class="v3526-tag ${banks.length && fxConfirmedToday ? 'ok' : 'warn'}">${!banks.length ? 'Sin tasas guardadas' : (fxConfirmedToday ? `Confirmado ${esc(verFecha(fxDate))}` : 'Sin confirmar hoy')}</span>
      </div>
      ${enUso.rateSell > 0 ? `<div class="info-line"><span>${esc(enUso.label)}</span><strong>RD$${Number(enUso.rateSell).toFixed(2)}</strong></div>` : ''}
      <p class="soft-note" style="margin:0 0 8px">${isDemoFx ? 'Tasas ficticias de demostración.' : banks.length ? 'Una cuenta de un banco usa la tasa de ese banco.' : 'Sin tasa no se calcula el equivalente en pesos. Confírmela en la página del banco.'}</p>
      ${banks.length ? plegarBuzon('aj-tasas', 'Ver las demás', banks.map((b) => `
          <div class="v3526-list-row" style="padding:7px 0">
            <div style="font-size:12px;font-weight:700">${ae('🏦', 14)} ${esc(b.label)}</div>
            <div style="text-align:right;font-variant-numeric:tabular-nums">
              <div style="font-size:13px;font-weight:750">Venta RD$${Number(b.rateSell).toFixed(2)}</div>
              ${b.usdCompra ? `<div style="font-size:11px;opacity:.7">Compra RD$${Number(b.usdCompra).toFixed(2)}</div>` : ''}
            </div>
          </div>
        `).join('')) : ''}
      <div class="v3526-btn-row">
        <button type="button" class="secondary-btn compact" id="v3526FxRefreshBtn">${ae('🔄', 13)} Volver a consultar tasas</button>
      </div>
      ${cardLinks.length ? plegarBuzon('aj-debito', 'Débito automático por tarjeta', `
        <div>
          ${lockedNote()}
          ${cardLinks.map((cl) => `
            <div class="v3526-list-row" style="align-items:center">
              <div style="font-size:12px">
                <b>${esc(cl.accountName || `Tarjeta ****${cl.cardLast4 || cl.last4 || ''}`)}</b>
                <div style="opacity:.72">Débito automático al detectar compras digitales</div>
              </div>
              <button type="button" class="switch ${cl.auto_debit_digital ? 'on' : ''}" role="switch" aria-label="Débito automático digital: ${esc(cl.accountName || `Tarjeta ****${cl.cardLast4 || cl.last4 || ''}`)}" aria-checked="${cl.auto_debit_digital ? 'true' : 'false'}" data-autodebit="${esc(cl.id || cl.cardLast4 || cl.last4 || '')}" ${lockedAttr()}><span></span></button>
            </div>
          `).join('')}
        </div>
      `) : ''}
    </div>
  `;

  host.querySelector('#v3526FxRefreshBtn').onclick = async () => {
    await loadInbox(true);
    if (uiState.error) showToast('No se pudieron consultar las tasas.', true, '⚠️');
    else if (!uiState.data?.fx?.banks?.length) showToast('No hay tasas guardadas.', true, '⚠️');
    else showToast(uiState.mode === 'demo' ? 'Tasas de ejemplo recargadas.' : 'Tasas consultadas.', false, '💱');
    renderSettingsHost();
  };
  host.querySelector('#v3526PushEnableBtn').onclick = () => handleEnablePush();
  host.querySelector('#v3526PushTestBtn').onclick = () => handleTestPush();
  host.querySelectorAll('[data-autodebit]').forEach((b) => {
    b.onclick = () => handleToggleAutoDebit(b.dataset.autodebit);
  });
}

/* ==========================================================================
   Modal Renderers & Interactive Flows
   ========================================================================== */

function investigateBankRateForMovement(bankKey, isFxMovement = true) {
  const rateObj = getActiveBankRate(bankKey);
  const resolvedKey = String(bankKey || rateObj?.key || '').trim().toLowerCase();
  const bankUrl = rateObj?.bankUrl || getBankUrl(resolvedKey);
  const shortUrl = String(bankUrl).replace(/^https?:\/\//, '').replace(/\/$/, '');
  if (!isFxMovement) {
    return { ok: true, bankKey: resolvedKey, label: rateObj?.label || '', rateSell: 1, bankUrl, shortUrl };
  }
  const todayStr = new Date().toISOString().slice(0, 10);
  if (uiState.mode === 'demo' && rateObj && typeof rateObj === 'object') {
    rateObj.confirmedToday = true;
    rateObj.confirmedDate = todayStr;
    rateObj.bankUrl = bankUrl;
  }
  if (uiState.mode === 'demo' && uiState.data?.fx) {
    uiState.data.fx.confirmedToday = true;
    uiState.data.fx.confirmedDate = todayStr;
  }
  return {
    ok: true,
    bankKey: resolvedKey,
    label: rateObj?.label || 'Promedio bancario RD',
    rateSell: Number(rateObj?.rateSell || 0),
    bankUrl,
    shortUrl
  };
}

function recentCutsHtml(data) {
  const recentCuts = data.recentCuts || [];
  if (!recentCuts.length) return '';
  return `
      <h3 style="margin:22px 0 8px">Cierres registrados por Caja</h3>
      <p class="soft-note" style="margin:0 0 12px">Historial. Estos cierres no se vuelven a confirmar ni a sumar desde aquí.</p>
      ${recentCuts.map((cut) => `<div class="v3526-list-row">
        <div><b>${esc(verFecha(formatCutDate(cut.closed_at || '')))} · ${esc(cut.branch_name || 'Caja')}</b>
          <div style="font-size:12px;opacity:.75">${esc(verHora(formatCutTime12h(cut.closed_at || '')))} · ${cut.received_at_cloud ? 'Recibido del POS' : 'Sin confirmar en la nube'}</div></div>
        <div style="text-align:right"><strong>${fmtMoney(cut.counted_centavos, 'DOP')}</strong>
          <div class="${cut.difference_centavos ? 'expense-text' : 'income-text'}" style="font-size:12px">Dif. ${fmtMoney(cut.difference_centavos, 'DOP')}</div></div>
      </div>`).join('')}`;
}

function reviewedCutsHtml(data, showCutFiles = false) {
  if (data.reviewedCutsError) return '<p class="soft-note">No se pudieron cargar los cortes revisados.</p>';
  if (!data.reviewedCuts?.length) return '';
  return `<details class="card" style="padding:12px;margin-top:14px">
    <summary><strong>Cortes revisados (${data.reviewedCuts.length})</strong></summary>
    ${data.reviewedCuts.map(cut => `<div class="v3526-list-row"><div>
      <b>${esc(verFecha(formatCutDate(cut.closed_at || '')))}${cut.report_code ? ' · '+esc(cut.report_code) : ''}</b>
      <div class="soft-note">${cut.review_status==='validated_with_difference'||cut.difference_centavos ? 'Validado con diferencia' : 'Validado'}</div>
      ${showCutFiles && cut.id ? `<button type="button" class="secondary-btn cut-files-link" data-cut-files="${esc(cut.id)}">Adjuntos</button>` : ''}
    </div><div style="text-align:right"><strong>${fmtMoney(cut.counted_centavos,'DOP')}</strong>
      <div class="${cut.difference_centavos?'expense-text':'income-text'}">Dif. ${fmtMoney(cut.difference_centavos,'DOP')}</div>
    </div></div>`).join('')}</details>`;
}

const currentUid = () => window.DcarelaFirebase?.getCurrentUser?.()?.uid || '';

const currentFactura = (payload) => uiState.activeModal?.payload === payload &&
  appSnapshot().business === payload.branch && currentUid() === payload.uid;

function currentCutFiles(payload) {
  return Boolean(payload) && uiState.activeModal?.type==='cut-files' && uiState.activeModal.payload===payload &&
    appSnapshot().business===payload.branch && window.DcarelaFirebase?.getCurrentUser?.()?.uid===payload.uid;
}

async function loadCutFiles(payload) {
  if (payload.busy || !currentCutFiles(payload)) return;
  payload.busy=true;
  payload.error='';
  renderModalRoot();
  try {
    const result=await cutAttachments(payload.branch,payload.id);
    Object.assign(payload,result,{loaded:true});
  } catch (error) {
    payload.error=error.message || 'No se pudieron leer los adjuntos.';
  } finally {
    payload.busy=false;
    if (currentCutFiles(payload)) renderModalRoot();
  }
}

function cutFilesBody(payload,snap,fromCopy) {
  if (!currentCutFiles(payload)) return '<p role="status">Abra un corte de la sucursal activa.</p>';
  // Adjuntar guarda el archivo en Cloudflare y no valida ni suma el corte.
  // La lectura de la copia ya verificó la sesión, la sucursal y el corte.
  const canAttach=uiState.mode==='live' && snap.state?.cutFiles===true && payload.loaded && !payload.error && !uiState.error;
  const files=payload.files.map(item=>`<div class="v3526-list-row"><div><b>${esc(item.name)}</b><div class="soft-note">${Math.max(1,Math.round(item.size/1024))} KB</div></div>
    <button type="button" class="secondary-btn cut-files-link" data-cut-file-download="${esc(item.id)}">Descargar</button></div>`).join('');
  return `<div class="cut-files-actions"><button type="button" class="secondary-btn" data-jump-modal="cuts">Volver a cortes</button>
    <button type="button" class="secondary-btn" data-cut-files-refresh ${payload.busy?'disabled':''}>Actualizar adjuntos</button></div>
    <p class="soft-note">${esc(payload.code ? 'Corte '+payload.code : payload.date)}${(fromCopy || payload.fromCopy)?' · Copia de Finanzas; los importes siguen en solo lectura':''}</p>
    ${payload.busy?'<p role="status">Consultando adjuntos…</p>':''}${payload.error?`<p class="notice" role="alert">${esc(payload.error)}</p>`:''}
    ${files||(!payload.busy && payload.loaded?'<p class="soft-note">Este corte aún no tiene adjuntos.</p>':'')}
    ${canAttach && payload.files.length<4 ? `<div class="cut-files-picker"><label class="field-label" for="v3526CutFile">Agregar respaldo</label>
      <input type="file" id="v3526CutFile" accept=".pdf,.jpeg,.jpg,.png" class="field-control" ${payload.busy?'disabled':''}>
      <p class="soft-note" data-cut-file-selection aria-live="polite" ${payload.selectedFile?'':'hidden'}>${payload.selectedFile?esc(payload.selectedFile.name):''}</p>
      <p class="soft-note">PDF, JPEG o PNG de hasta 5 MB. Máximo cuatro archivos por corte.</p>
      <button type="button" class="primary-btn" data-cut-file-upload ${!payload.selectedFile||payload.busy?'disabled':''}>Guardar adjunto</button></div>` : ''}`;
}

function renderModalRoot() {
  const existingRoot = document.getElementById('v3526ModalRoot');
  const prevModalType = existingRoot?.dataset?.modalType || '';
  const nextModalType = uiState.activeModal?.type || '';
  const previousScroll = existingRoot?.querySelector('.v3526-modal-sheet')?.scrollTop || 0;
  existingRoot?.remove();
  if (!uiState.activeModal) return;
  uiState.modalSerial = (uiState.modalSerial || 0) + 1;
  const isFreshOpen = !prevModalType || prevModalType !== nextModalType;

  const { type, payload } = uiState.activeModal;
  const data = uiState.data || (uiState.mode === 'demo' ? normalizeInbox(linker().buildDemoInboxData()) : normalizeInbox({ ok: true, counts: {}, cuts: [], consumptions: [], paymentAlerts: [] }));
  const snap = appSnapshot();
  const expenseCats = (snap.categories || []).filter((c) => c.tipo === 'gasto');
  const allAccounts = (snap.accounts || []).filter((a) => a.estado !== 'eliminada');

  let titleHtml = '';
  let titleText = '';
  let bodyHtml = '';
  const isCutModal = type === 'cuts' || type === 'cut-review';
  const cutActions = isCutModal && cutActionsAllowed();
  const copyAt = data.inboxCopyAt || snap.state?.copyAt || null;
  const inboxFromCopy = data.inboxFromCopy || Boolean(copyAt);
  const canReviewPos = snap.canReviewPosCuts && (!inboxFromCopy || snap.enCola) && !uiState.error;
  const showCutFiles = uiState.mode==='live' && snap.state?.cutFiles===true;

  if (type === 'alerts-hub') {
    titleText = 'Avisos';
    titleHtml = `${ae('🔔', 18)} <span>Avisos</span>`;
    const c = data.counts || {};
    bodyHtml = `${uiState.error ? `<div class="notice" role="alert">No se pudieron actualizar los avisos: ${esc(uiState.error)}</div>` : ''}
${(() => {
      // Solo lo que tiene algo pendiente queda a la vista; el resto sigue a un toque.
      const fila = (hay, icono, titulo, detalle, destino, n, verbo = 'Ver') => [hay, `<div class="v3526-list-row"><div><b>${ae(icono, 14)} ${titulo}</b>${detalle ? `<div style="font-size:12px;opacity:.75">${detalle}</div>` : ''}</div><button type="button" class="secondary-btn" ${destino}>${n > 0 ? `Ver · ${n}` : verbo}</button></div>`];
      const filas = [
        fila(c.cuts > 0 || inboxFromCopy, '🧾', 'Cortes de Caja', inboxFromCopy ? 'Datos de la copia' : '', 'data-jump-modal="cuts"', inboxFromCopy ? 0 : c.cuts),
        fila(Boolean(reviewCardText(data, { fromCopy: inboxFromCopy })), '📑', 'Por revisar: facturas y cortes', 'Solo lectura; no registra nada', 'data-jump-modal="review"', data.invoiceCapturesTotal ?? data.invoiceCaptures?.length ?? 0),
        fila(false, '🧾', 'Subir factura', 'Foto o PDF, a la carpeta del mes', 'data-jump-modal="subir-factura"', 0, 'Subir'),
        fila(c.consumptions > 0, '💳', 'Consumos y compras USD', '', 'data-jump-modal="consumptions"', c.consumptions),
        fila(c.paymentAlerts > 0, '⏰', 'Alertas de pagos', 'Vencimientos de hoy y próximos', 'data-jump-modal="alerts"', c.paymentAlerts),
        fila(c.mailAttention > 0, '✉️', 'Correos y Códigos Cash', 'Transferencias y retiros', 'data-jump-route="mail"', c.mailAttention),
        fila(c.fiscalReview > 0, '📑', 'Libros fiscales', 'Compras 606 y ventas 607', 'data-jump-route="books"', c.fiscalReview),
      ];
      const pendientes = filas.filter(([hay]) => hay).map(([, h], i) => i ? h : h.replace('secondary-btn', 'primary-btn')).join('');
      const quietas = filas.filter(([hay]) => !hay).map(([, h]) => h).join('');
      const nada = pendientes || uiState.error || inboxFromCopy ? '' : `<p class="soft-note">${uiState.data || uiState.mode === 'demo' ? 'No tiene avisos pendientes.' : 'Todavía no se han cargado los avisos.'}</p>`;
      return nada + pendientes + (quietas ? plegarBuzon('campana', 'Más opciones', quietas) : '');
    })()}
    `;
  } else if (type === 'review') {
    titleText = 'Por revisar';
    titleHtml = `${ae('📑', 18)} <span>Por revisar</span>`;
    bodyHtml = renderReviewQueueHtml(
      { data: uiState.data, error: uiState.error, copyAt, fromCopy: inboxFromCopy },
      { esc, money: fmtMoney },
    );
    if (uiState.data) {
      bodyHtml='<button type="button" class="secondary-btn" data-jump-modal="cuts">Ver cortes e historial</button>'+bodyHtml;
    }
    bodyHtml = '<button type="button" class="secondary-btn" data-jump-modal="subir-factura">Subir factura</button> ' + bodyHtml;
  } else if (type === 'cut-files') {
    titleText = 'Adjuntos del corte';
    titleHtml = '<span>Adjuntos del corte</span>';
    bodyHtml = cutFilesBody(payload,snap,inboxFromCopy);
  } else if (type === 'subir-factura') {
    titleText = 'Subir factura';
    titleHtml = '<span>Subir factura</span>';
    bodyHtml = '<div class="sf" data-factura-host></div>';
  } else if (isCutModal && !cutActions) {
    titleText = 'Cortes de Caja';
    titleHtml = `${ae('🧾', 18)} <span>Cortes de Caja</span>`;
    bodyHtml = `${uiState.error ? `<div class="notice" role="alert">No se pudieron actualizar los cierres: ${esc(uiState.error)}</div>` : ''}
      <div class="notice" role="status">${canReviewPos ? (inboxFromCopy ? 'Puede validar cortes de turno: quedan pendientes de confirmar.' : 'Puede validar cortes de turno. Se conservan las diferencias registradas por Caja.') : (inboxFromCopy ? 'Copia de Finanzas · solo lectura.' : 'Solo lectura. Los cortes se pueden consultar aquí.')}</div>
      ${renderPendingCutsHtml(uiState.data, { esc, money: fmtMoney, fromCopy: inboxFromCopy, allowPosReview: canReviewPos, showCutFiles, ...(snap.enCola && inboxFromCopy ? { enEspera: snap.cortesEnEspera } : {}) })}
      ${financeTotalsHtml(data.financeTotals,snap.business,{esc,money:fmtMoney})}${reviewedCutsHtml(data,showCutFiles)}${recentCutsHtml(data)}`;
  } else if (type === 'cuts') {
    titleText = 'Confirmar cortes';
    titleHtml = `${ae('🧾', 18)} <span>Confirmar cortes</span>`;
    const pendingCuts = pendingReviewCuts(data);
    const confirmableCuts = pendingCuts.filter((cut) => canConfirmCutInUi(cut, assessCut(cut, snap.business)));
    const totalReported = totalCountedDop(pendingCuts);
    const totalTransfer = confirmableCuts.reduce((sum, cut) => sum + getEffectiveCutEntry(cut).effectiveCentavos, 0);

    const summaryBanner = pendingCuts.length ? `
      <div class="v3526-cut-sum-banner" id="v3526CutSumBanner">
        <div class="info-line" style="margin:0"><span>Cortes acumulados (${pendingCuts.length})</span><strong>${formatCutAmount(totalReported, 'DOP')}</strong></div>
        <div class="info-line" style="margin:0"><span>Total a sumar a Efectivo disponible</span><strong class="${totalTransfer > 0 ? 'income-text' : ''}" id="v3526CutTotalTransfer">${totalTransfer > 0 ? `+${fmtMoney(totalTransfer, 'DOP')}` : fmtMoney(0, 'DOP')}</strong></div>
        ${confirmableCuts.length > 1 ? `<button type="button" class="primary-btn full" id="v3526ConfirmAllCutsBtn" data-confirm-all-cuts="1">Confirmar ${confirmableCuts.length} cortes${totalTransfer > 0 ? ` (+${fmtMoney(totalTransfer, 'DOP')})` : ''}</button>` : ''}
      </div>
    ` : '';

    bodyHtml = `${uiState.error ? `<div class="notice" role="alert">No se pudieron actualizar los cierres: ${esc(uiState.error)}</div>` : ''}${pendingCuts.length ? `${summaryBanner}${pendingCuts.map((cut) => {
      const review = assessCut(cut, snap.business);
      const custom = getEffectiveCutEntry(cut);
      const canConfirmCard = canConfirmCutInUi(cut, review);
      const effective = custom.effectiveCentavos;
      const suggestedPesos = (review.transfer / 100).toFixed(review.transfer % 100 === 0 ? 0 : 2);
      const confirmLabel = custom.enabled && !custom.validCustom
        ? 'Confirmar otra cantidad'
        : (effective > 0 ? `Confirmar${review.difference < 0 ? ' con faltante' : ''} (+${fmtMoney(effective, cut.currency)})` : (cut.kind === 'cash_cut' ? 'Confirmar en RD$0.00' : 'Confirmar corte'));
      return `
      <div class="card" data-cut-card="${esc(cut.id)}" style="padding:12px;margin-bottom:10px">
        <div class="v3526-cut-card-head">
          <div style="font-size:14px;font-weight:700;display:flex;align-items:center;gap:6px">${ae(cut.kind === 'cash_cut' ? '💵' : '🖥️', 16)} ${esc(cut.title)}</div>
          <div class="v3526-cut-badges">
            ${cut.cutTime ? `<span class="v3526-cut-time-pill">🕒 ${esc(verHora(cut.cutTime))}</span>` : ''}
            ${review.difference ? `<span class="v3526-cut-diff-pill is-diff">Dif. ${fmtMoney(review.difference, cut.currency)}</span>` : ''}
          </div>
        </div>
        <div style="font-size:12px;opacity:.78;margin:4px 0">${esc(cut.summary)} · ${esc(verFecha(cut.date))}${cut.shift ? ` · ${esc(cut.shift)}` : ''}</div>
        <div class="info-line"><span>Esperado</span><strong>${formatCutAmount(cut.systemCentavos, cut.currency)}</strong></div>
        <div class="info-line"><span>Contado / Reportado</span><strong>${formatCutAmount(cut.reportedCentavos, cut.currency)}</strong></div>
        <div class="info-line"><span>Diferencia</span><strong class="${review.difference ? 'expense-text' : ''}"${review.difference ? ' style="font-weight:700"' : ''}>${review.consistent ? fmtMoney(review.difference, cut.currency) : 'Requiere revisión'}</strong></div>
        ${cut.kind === 'cash_cut' ? `<div class="info-line"><span>Se suma a Efectivo</span><strong data-cut-effective="${esc(cut.id)}" class="${review.transferSupported && effective > 0 ? 'income-text' : ''}">${review.transferSupported ? (custom.enabled && !custom.validCustom ? 'Ingresa RD$' : (effective > 0 ? `+${fmtMoney(effective, cut.currency)}${custom.enabled ? ' (otra)' : ''}` : `${fmtMoney(0, cut.currency)}${custom.enabled ? ' (sin mov.)' : ''}`)) : 'Requiere config. sucursal'}</strong></div>` : ''}
        ${review.canConfirmCustom ? `
          <div class="v3526-cut-custom-box" data-custom-box="${esc(cut.id)}" ${custom.enabled ? '' : 'hidden'}>
            <label for="v3526CutCustom_${esc(cut.id)}">Otra cantidad recibida para sumar a Efectivo (RD$)</label>
            <div class="v3526-cut-custom-row">
              <span class="v3526-cut-custom-prefix">RD$</span>
              <input id="v3526CutCustom_${esc(cut.id)}" type="number" inputmode="decimal" min="0" step="0.01" class="field-control" data-custom-cut-input="${esc(cut.id)}" value="${esc(custom.rawPesos)}" placeholder="Ej: ${suggestedPesos} (o 0 si no entró efectivo)">
            </div>
            <input type="text" class="field-control" data-custom-cut-note="${esc(cut.id)}" value="${esc(custom.note)}" maxlength="200" placeholder="Nota opcional (por qué entra otra cantidad)">
          </div>
        ` : ''}
        <div class="v3526-btn-row">
          ${canConfirmCard ? `<button type="button" class="${confirmableCuts.length > 1 ? 'secondary-btn' : 'primary-btn'}" data-quick-confirm-cut="${esc(cut.id)}" data-cut-confirm-btn="${esc(cut.id)}">${esc(confirmLabel)}</button>` : ''}
          ${review.canConfirmCustom ? `<button type="button" class="secondary-btn" data-toggle-custom-cut="${esc(cut.id)}">${custom.enabled ? 'Usar monto caja' : 'Otra cantidad'}</button>` : ''}
          <button type="button" class="secondary-btn" data-review-cut="${esc(cut.id)}">${canConfirmCard ? 'Ver detalle' : 'Revisar corte'}</button>
        </div>
      </div>
    `; }).join('')}` : `<div class="notice">No hay cortes pendientes de revisión en esta sucursal.</div>`}`;
    bodyHtml += financeTotalsHtml(data.financeTotals,snap.business,{esc,money:fmtMoney})+reviewedCutsHtml(data,showCutFiles)+recentCutsHtml(data);
  } else if (type === 'cut-review') {
    const cut = data.cuts.find((x) => x.id === payload?.id);
    if (!cut) { closeModal(); return; }
    const review = assessCut(cut, snap.business);
    const custom = getEffectiveCutEntry(cut);
    const canConfirmModal = canConfirmCutInUi(cut, review);
    const effective = custom.effectiveCentavos;
    const suggestedPesos = (review.transfer / 100).toFixed(review.transfer % 100 === 0 ? 0 : 2);
    titleText = 'Revisar corte antes de confirmar';
    titleHtml = '<span>Revisar corte</span>';
    bodyHtml = `
      <div class="card v3526-cut-review" data-review-cut-id="${esc(cut.id)}">
        <b>${esc(cut.title)} · ${esc(verFecha(cut.date))}${cut.cutTime ? ` · ${esc(verHora(cut.cutTime))}` : ''}${cut.shift ? ` · ${esc(cut.shift)}` : ''}</b>
        <p class="soft-note">${esc(cut.summary)}${cut.cashier ? ` · ${esc(cut.cashier)}` : ''}</p>
        <div class="info-line"><span>Esperado por Caja</span><strong>${formatCutAmount(cut.systemCentavos, cut.currency)}</strong></div>
        <div class="info-line"><span>${cut.kind === 'cash_cut' ? 'Efectivo contado' : 'Reportado por terminal'}</span><strong>${formatCutAmount(cut.reportedCentavos, cut.currency)}</strong></div>
        <div class="info-line"><span>Diferencia</span><strong class="${review.difference ? 'expense-text' : ''}">${review.consistent ? fmtMoney(review.difference, cut.currency) : 'Datos inconsistentes'}</strong></div>
        ${cut.kind === 'cash_cut' ? plegarBuzon('corte-detalle', 'Más opciones', `
          <div class="info-line"><span>Ventas en efectivo</span><strong>${fmtMoney(cut.salesCashCentavos, cut.currency)}</strong></div>
          <div class="info-line"><span>Abonos en efectivo</span><strong>${fmtMoney(cut.depositsCashCentavos, cut.currency)}</strong></div>
          <div class="info-line"><span>Entradas / Salidas</span><strong>${fmtMoney(cut.entriesCentavos, cut.currency)} / ${fmtMoney(cut.exitsCentavos, cut.currency)}</strong></div>
          <div class="info-line"><span>Fondo que queda en Caja Chica</span><strong>${fmtMoney(cut.pettyCashRemainingCentavos, cut.currency)}</strong></div>`) : ''}
        ${cut.kind === 'cash_cut' ? `<div class="info-line"><span>${review.transferSupported ? 'Se suma a Efectivo al confirmar' : 'Transferencia interna'}</span><strong data-review-effective="${esc(cut.id)}" class="${review.transferSupported && effective > 0 ? 'income-text' : ''}">${review.transferSupported ? (custom.enabled && !custom.validCustom ? 'Ingresa RD$' : `${effective > 0 ? '+' : ''}${fmtMoney(effective, cut.currency)}${custom.enabled ? ' (otra cantidad)' : ''}`) : 'No configurada en esta sucursal'}</strong></div>` : ''}
        ${review.canConfirmCustom ? `
          <div class="v3526-cut-custom-box" data-review-custom-box="${esc(cut.id)}" ${custom.enabled ? '' : 'hidden'}>
            <label for="v3526CutCustomReview">Otra cantidad recibida para sumar a Efectivo (RD$)</label>
            <div class="v3526-cut-custom-row">
              <span class="v3526-cut-custom-prefix">RD$</span>
              <input id="v3526CutCustomReview" type="number" inputmode="decimal" min="0" step="0.01" class="field-control" data-custom-cut-input="${esc(cut.id)}" value="${esc(custom.rawPesos)}" placeholder="Ej: ${suggestedPesos} (o 0 si no entró efectivo)">
            </div>
          </div>
        ` : ''}
        ${canConfirmModal ? (cut.kind === 'cash_cut'
          ? (review.difference !== 0
            ? `<p class="soft-note">Diferencia de ${fmtMoney(review.difference, cut.currency)} vs esperado. Puedes confirmar con los ${fmtMoney(review.transfer, cut.currency)} del cierre o pulsar <b>Otra cantidad</b> si recibiste distinto.</p>`
            : '<p class="soft-note">Al confirmar, se transferirá el importe indicado de Caja Chica a Efectivo una sola vez (o usa <b>Otra cantidad</b> si recibiste un monto diferente).</p>')
          : '<p class="soft-note">Al confirmar, se validará el reporte de la terminal. No se moverá dinero.</p>')
          : `<p class="soft-note expense-text">${!review.transferSupported ? 'La transferencia de esta sucursal requiere configuración propia. Solo puede reportar el corte para revisión.' : review.canReport ? 'Este corte requiere revisión. Reportar la diferencia no moverá dinero.' : 'Este corte ya está enviado a revisión. Actualiza la bandeja para ver su estado.'}</p>`}
        <label class="v3526-cut-check"><input type="checkbox" id="v3526CutReviewed"> Revisé la fecha, el importe reportado, la diferencia${cut.kind === 'cash_cut' && review.transferSupported ? ' y la cantidad a sumar a Efectivo' : ''}.</label>
        <label class="v3526-cut-note-label" for="v3526CutNote">Nota / motivo (obligatorio si reportas diferencia)</label>
        <textarea id="v3526CutNote" class="field-control" rows="2" maxlength="300" placeholder="Explica lo que falta verificar o por qué entra otra cantidad">${esc(custom.note)}</textarea>
        <div class="v3526-btn-row">
          ${canConfirmModal ? `<button type="button" class="primary-btn" data-submit-cut="confirm" data-cut-id="${esc(cut.id)}" data-review-confirm-btn="${esc(cut.id)}">Confirmar corte</button>` : ''}
          ${review.canConfirmCustom ? `<button type="button" class="secondary-btn" data-toggle-custom-cut="${esc(cut.id)}">${custom.enabled ? 'Usar monto caja' : 'Otra cantidad'}</button>` : ''}
          ${review.canReport ? `<button type="button" class="secondary-btn" data-submit-cut="mismatch" data-cut-id="${esc(cut.id)}">Reportar diferencia</button>` : ''}
          <button type="button" class="secondary-btn" data-back-cuts="1">Volver</button>
        </div>
      </div>`;
  } else if (type === 'consumptions') {
    titleText = 'Confirmar consumos bancarios';
    titleHtml = `${ae('💳', 18)} <span>Confirmar consumos bancarios</span>`;
    const pending = data.consumptions.filter((x) => x.status !== 'registered' && x.status !== 'rejected');
    bodyHtml = pending.length ? lockedNote() + pending.map((item) => {
      const matchedAcc = allAccounts.find((a) => a.id === item.accountId)
        || allAccounts.find((a) => item.bankKey && inferBankKeyFromText(a.nombre) === item.bankKey)
        || allAccounts[0];
      const resolved = resolveLinkedAccountBank({
        accountId: matchedAcc?.id || item.accountId,
        cardLast4: item.cardLast4,
        bankKey: item.bankKey || matchedAcc?.bankKey || '',
        bankName: item.bankName || matchedAcc?.nombre || ''
      }, allAccounts, data.cardLinks);
      const bankKey = resolved.bankKey || '';
      const bankUrl = resolved.bankUrl || getBankUrl(bankKey);
      const shortUrl = String(bankUrl).replace(/^https?:\/\//, '').replace(/\/$/, '');
      const rateObj = getActiveBankRate(bankKey);
      const cur = String(item.currency || 'DOP').toUpperCase();
      const isFx = cur !== 'DOP';
      const dopMinor = isFx
        ? (item.computedDopMinor > 0 && item.bankKey === bankKey ? item.computedDopMinor : computeDopCentavos(item.originalCentavos, cur, bankKey))
        : item.originalCentavos;
      const rateSummary = fxRateSummary(cur, rateObj.rateSell);
      const autoCat = linker().resolveClientExpenseCategory({ descripcion: `${item.merchant} ${item.suggestedCategoryName}` }, expenseCats);
      const chosenCatId = item.suggestedCategoryId || autoCat.categoria_id || '';
      return `
        <div class="card v3526-cons-card" data-cid="${esc(item.id)}" data-currency="${esc(cur)}" data-amount="${Number(item.originalCentavos || 0)}" data-bank-key="${esc(bankKey)}" data-bank-url="${esc(bankUrl)}" style="padding:12px;margin-bottom:10px">
          <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start">
            <div>
              <div style="font-size:14px;font-weight:700;display:flex;align-items:center;gap:6px">${ae(linker().emojiForMerchant(item.merchant), 16)} ${esc(item.merchant)}</div>
              <div style="font-size:12px;opacity:.78">${esc(resolved.bankLabel || item.bankName)}${item.cardLast4 ? ` · ****${esc(item.cardLast4)}` : ''} · ${esc(verFecha(item.date))}</div>
            </div>
            <div style="text-align:right">
              <div style="font-size:15px;font-weight:700">${fmtMoney(item.originalCentavos, cur)}</div>
              ${item.isDigital ? `<span class="v3526-tag">${ae('🌐', 12)} Digital / App</span>` : ''}
            </div>
          </div>
          ${isFx ? `
            <div class="notice v3526-cons-rate-box" style="margin:8px 0">
              <div style="font-size:12px;opacity:.86">Banco vinculado: <b class="v3526-cons-bank-label">${esc(rateObj.label)}</b> · Tasa <b class="v3526-cons-rate-val">${esc(rateSummary)}</b></div>
              <div style="font-size:11px;opacity:.68">Consulta del banco: <span class="v3526-cons-bank-url">${esc(shortUrl)}</span></div>
              <div style="margin-top:3px">Débito calculado: <b class="v3526-cons-dop">${fmtDopEstimate(dopMinor)}</b></div>
            </div>
          ` : ''}
          <label class="field-label">Cuenta / Tarjeta a debitar</label>
          <select class="field-select v3526-cons-acc">
            ${allAccounts.map((a) => `<option value="${esc(a.id)}" ${matchedAcc?.id === a.id ? 'selected' : ''}>${esc(a.nombre)} (${esc(a.moneda)})</option>`).join('')}
          </select>
          <label class="field-label">Categoría</label>
          <select class="field-select v3526-cons-cat">
            ${expenseCats.map((c) => `<option value="${esc(c.id)}" ${chosenCatId === c.id ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}
          </select>
          ${item.isDigital || item.cardLast4 ? `
            <label class="check-line" style="margin-top:8px">
              <input type="checkbox" class="v3526-cons-autodebit" checked>
              <span>${ae('⚡', 13)} Auto-debitar futuras notificaciones de consumo de esta tarjeta</span>
            </label>
          ` : ''}
          <div class="v3526-btn-row">
            <button type="button" class="primary-btn" data-cons-accept="${esc(item.id)}" ${lockedAttr()}>${ae('✅', 14)} Confirmar y debitar ${isFx ? '<span class="v3526-cons-btn-dop">' + (dopMinor == null ? '' : fmtMoney(dopMinor, 'DOP')) + '</span>' : fmtMoney(dopMinor, 'DOP')}</button>
            <button type="button" class="secondary-btn" data-cons-reject="${esc(item.id)}" ${lockedAttr()}>Omitir</button>
          </div>
        </div>
      `;
    }).join('') : `<div class="notice">${ae('✅', 14)} No hay consumos bancarios pendientes de confirmar.</div>`;
  } else if (type === 'alerts') {
    titleText = 'Alertas de pago';
    titleHtml = `${ae('⏰', 18)} <span>Alertas de pago</span>`;
    bodyHtml = data.paymentAlerts.length ? data.paymentAlerts.map((al) => `
      <div class="v3526-list-row">
        <div style="flex:1">
          <div style="font-size:13px;font-weight:700;display:flex;align-items:center;gap:5px">${ae(al.severity === 'vencido' ? '🚨' : '⏰', 14)} ${esc(al.title)}</div>
          <div style="font-size:12px;opacity:.75">Vence: ${esc(al.dueDate)} · ${esc(al.categoryName)}</div>
        </div>
        <div style="text-align:right">
          <div style="font-size:14px;font-weight:700">${fmtMoney(al.amountCentavos, al.currency)}</div>
          <button type="button" class="primary-btn" style="padding:5px 9px;font-size:11px;margin-top:4px" data-pay-alert="${esc(al.id)}">${ae('💸', 12)} Pagar</button>
        </div>
      </div>
    `).join('') : `<div class="notice">${ae('✅', 14)} No hay pagos urgentes pendientes.</div>`;
  } else if (type === 'fiscal-validate' && payload?.item) {
    const it = payload.item;
    const isFact = payload.kind === 'facturador';
    const is607 = payload.kind === '607';
    const isSale = is607 || isFact;
    const isEcf = isFact || (is607 && isDgiiEcf(it));
    titleText = isFact ? 'Verificar e-CF con Hermes' : is607 ? 'Validar Venta 607 / Hermes' : 'Corregir y Validar Compra 606';
    titleHtml = `${ae(isFact ? '📄' : is607 ? '🧾' : '🛒', 18)} <span>${esc(titleText)}</span>`;
    bodyHtml = `
      <form id="v3526FiscalForm">
        <label class="field-label" style="margin-top:0">${isSale ? 'Cliente' : 'Proveedor'}</label>
        <input class="field-control" name="f-party" required ${isEcf ? 'readonly' : ''} value="${esc(isFact ? (it.cliente || 'Consumidor final') : is607 ? it.cliente : it.proveedor)}">
        <div class="filter-grid">
          <div><label class="field-label">NCF / e-CF</label><input class="field-control" name="f-ncf" required ${isEcf ? 'readonly' : ''} value="${esc(isFact ? (it.encf || it.ncf || '') : (it.ncf || ''))}"></div>
          <div><label class="field-label">RNC</label><input class="field-control" name="f-rnc" ${isEcf ? 'readonly' : ''} value="${esc(isFact ? (it.rnc || '') : is607 ? it.rncCliente : it.rnc)}"></div>
        </div>
        <div class="filter-grid filter-grid-dates">
          <div><label class="field-label">Fecha</label><input class="field-control" type="date" name="f-date" ${isEcf ? 'readonly' : ''} value="${esc(it.fecha || '')}"></div>
          <div><label class="field-label">Monto RD$</label><input class="field-control" type="number" step="0.01" name="f-amount" ${isEcf || !isSale ? 'readonly' : ''} value="${((Number(isFact ? it.total_centavos : it.montoCentavos) || 0) / 100).toFixed(2)}"></div>
        </div>
        ${isSale ? `<label class="field-label">Forma de pago</label><input class="field-control" name="f-pay" maxlength="60" value="${esc(it.forma_pago || 'Por confirmar')}">` : ''}
        <label class="field-label">Nota fiscal</label><textarea class="field-control" name="f-note" maxlength="300" rows="2">${esc(it.nota_fiscal || '')}</textarea>
        ${isEcf ? '<p class="soft-note">Los datos del e-CF vienen de DGII y son de solo lectura. Puedes verificar la forma de pago y añadir una nota.</p>' : !isSale ? '<p class="soft-note">El importe 606 se conserva con su desglose original de subtotal e ITBIS.</p>' : ''}
        ${lockedNote()}
        <div class="v3526-btn-row">
          <button type="submit" class="primary-btn" ${lockedAttr()}>${ae('✅', 14)} ${isFact ? 'Validar e-CF' : `Validar en libro ${is607 ? '607' : '606'}`}</button>
          <button type="button" class="secondary-btn" id="v3526FiscalVoidBtn" ${lockedAttr()}>${isFact ? 'Descartar dato irreal' : 'Descartar'}</button>
        </div>
      </form>
    `;
  } else if (type === 'mail-add') {
    titleText = 'Conectar otra cuenta Gmail';
    titleHtml = `${ae('✉️', 18)} <span>Conectar otra cuenta Gmail</span>`;
    bodyHtml = `
      <form id="v3526MailAddForm">
        <label class="field-label" style="margin-top:0">Correo Gmail</label>
        <input class="field-control" type="email" name="m-email" required placeholder="tucorreo@gmail.com">
        <label class="field-label">Etiqueta descriptiva</label>
        <input class="field-control" name="m-label" placeholder="Ej. Cuenta personal · Transferencias">
        <label class="check-line"><input type="checkbox" name="m-cash" checked><span>Detectar Códigos Cash y retiros</span></label>
        <label class="check-line"><input type="checkbox" name="m-trans" checked><span>Detectar Transferencias (LBTR, ACH, Toke)</span></label>
        ${lockedNote()}
        <div class="v3526-btn-row">
          <button type="submit" class="primary-btn full" ${lockedAttr()}>Guardar cuenta y generar script .gs</button>
        </div>
      </form>
    `;
  } else if (type === 'mail-script' && payload) {
    titleText = `Script Gmail (${payload.email})`;
    titleHtml = `${ae('📋', 18)} <span>${esc(titleText)}</span>`;
    bodyHtml = `
      <div class="notice">En el Gmail de <b>${esc(payload.email)}</b>, abre <b>script.google.com</b>, pega este código y ejecuta <code>instala()</code>.</div>
      <textarea class="v3526-code-box" readonly id="v3526GsCode">${esc(payload.script || '')}</textarea>
      <div class="v3526-btn-row">
        <button type="button" class="primary-btn full" id="v3526CopyGsBtn">${ae('📋', 14)} Copiar código completo</button>
      </div>
    `;
  } else if (type === 'mail-register' && payload) {
    const m = payload;
    const isCash = m.kind === 'retiro_codigo_cash';
    const isIn = m.kind.includes('entrada') || m.kind.includes('recibida');
    const titleEmoji = isCash ? '🏧' : isIn ? '📥' : '🔁';
    titleText = isCash ? 'Anotar Código Cash' : isIn ? 'Anotar Transferencia Recibida' : 'Anotar Transferencia';
    titleHtml = `${ae(titleEmoji, 18)} <span>${esc(titleText)}</span>`;
    const mailCurrency = String(m.currency || 'DOP').toUpperCase();
    const nonCashAccounts = allAccounts.filter((a) => !isCashFinAccount(a));
    const bankPool = isCash
      ? (nonCashAccounts.filter((a) => a.tipo === 'banco').length ? nonCashAccounts.filter((a) => a.tipo === 'banco') : nonCashAccounts)
      : nonCashAccounts;
    const curBankPool = bankPool.filter((a) => String(a.moneda || 'DOP').toUpperCase() === mailCurrency);
    const accPool = curBankPool.length ? curBankPool : bankPool;
    const linkedAcc = findLinkedBankAccountForMail(m, accPool.length ? accPool : nonCashAccounts);
    const mBankKey = inferBankKeyFromText(`${linkedAcc?.nombre || ''} ${m.bank || ''} ${m.subject || ''}`);
    const strictMatches = mBankKey
      ? accPool.filter((a) => (a.bankKey || inferBankKeyFromText(a.nombre)) === mBankKey || a.id === linkedAcc?.id)
      : (linkedAcc ? [linkedAcc] : accPool);
    const finalBankOptions = strictMatches.length ? strictMatches : accPool;
    const cashDestPool = (() => {
      const sameCur = allAccounts.filter((a) => isCashFinAccount(a) && String(a.moneda || 'DOP').toUpperCase() === mailCurrency);
      return sameCur.length ? sameCur : allAccounts.filter((a) => isCashFinAccount(a));
    })();
    const modalCats = (snap.categories || []).filter((c) => c.tipo === (isIn ? 'ingreso' : 'gasto'));
    const lockedSingleBank = finalBankOptions.length === 1 ? finalBankOptions[0] : null;
    const mailDopEq = mailCurrency !== 'DOP' ? computeDopCentavos(m.amountCentavos, mailCurrency, mBankKey || linkedAcc?.bankKey || '') : m.amountCentavos;
    const mailMoneyText = mailCurrency !== 'DOP'
      ? `${fmtMoney(m.amountCentavos, mailCurrency)} (≈ ${fmtDopEstimate(mailDopEq)})`
      : fmtMoney(m.amountCentavos, mailCurrency);
    bodyHtml = `
      <div class="card" style="padding:11px;margin-bottom:10px">
        <div style="font-size:13px;font-weight:700">${esc(m.subject)}</div>
        <div style="font-size:12px;opacity:.78">${esc(m.bank)} · ${mailMoneyText} · ${esc(verFecha(m.date))}</div>
      </div>
      <form id="v3526MailRegForm">
        <label class="field-label" style="margin-top:0">Tipo de registro</label>
        <select class="field-select" name="mr-mode" id="v3526MrMode">
          ${isCash ? '<option value="transfer_cash">Retiro Código Cash: Banco → Caja / Efectivo</option>' : ''}
          ${isCash ? '' : `<option value="${isIn ? 'ingreso' : 'gasto'}">${isIn ? 'Registrar como Ingreso en banco' : 'Registrar como Gasto desde banco'}</option>`}
          ${isCash ? '<option value="gasto">Registrar retiro como Gasto bancario</option>' : ''}
          <option value="mark_registered">Solo marcar como ya anotado</option>
        </select>
        <label class="field-label">${lockedSingleBank ? 'Banco vinculado (bloqueado)' : (isCash ? 'Banco origen (sin efectivo)' : 'Cuenta bancaria vinculada')}</label>
        ${lockedSingleBank ? `
          <div class="v3526-locked-field">
            <span>${ae('🏦', 14)} <b>${esc(lockedSingleBank.nombre)}</b> (${esc(lockedSingleBank.moneda || 'DOP')})</span>
            <span class="v3526-tag ok">Vinculada</span>
          </div>
          <input type="hidden" name="mr-acc" value="${esc(lockedSingleBank.id)}">
        ` : finalBankOptions.length ? `
          <select class="field-select" name="mr-acc">
            ${finalBankOptions.map((a) => `<option value="${esc(a.id)}" ${linkedAcc?.id === a.id ? 'selected' : ''}>${esc(a.nombre)} (${esc(a.moneda || 'DOP')})</option>`).join('')}
          </select>
        ` : '<div class="notice warning">No se encontró una cuenta bancaria en esta sucursal. Crea o vincula el banco antes de anotar.</div>'}
        ${isCash ? `
          <div id="v3526MrDestWrap">
            <label class="field-label">Caja / Efectivo destino</label>
            ${cashDestPool.length ? `
              <select class="field-select" name="mr-dest">
                ${cashDestPool.map((a) => `<option value="${esc(a.id)}">${esc(a.nombre)} (${esc(a.moneda || 'DOP')})</option>`).join('')}
              </select>
            ` : '<div class="notice warning">No hay caja de efectivo activa en esta sucursal.</div>'}
          </div>
        ` : ''}
        <div id="v3526MrCatWrap" ${isCash ? 'style="display:none"' : ''}>
          <label class="field-label">${isIn ? 'Categoría de ingreso' : 'Categoría de gasto'}</label>
          <select class="field-select" name="mr-cat">
            ${(modalCats.length ? modalCats : expenseCats).map((c) => `<option value="${esc(c.id)}">${esc(c.nombre)}</option>`).join('')}
          </select>
        </div>
        ${lockedNote()}
        <div class="v3526-btn-row">
          <button type="submit" class="primary-btn full" ${!finalBankOptions.length || (isCash && !cashDestPool.length) ? 'disabled' : ''} ${lockedAttr()}>Confirmar y anotar (${mailMoneyText})</button>
        </div>
      </form>
    `;
  } else if (type === 'client-pos-detail' && payload) {
    titleText = `Cliente POS · ${payload.nombre || 'Detalle'}`;
    titleHtml = `${ae('👥', 18)} <span>${esc(payload.nombre || 'Cliente POS')}</span>`;
    const compras = Array.isArray(payload.compras) ? payload.compras : [];
    bodyHtml = `
      <div class="card" style="padding:12px;margin-bottom:10px">
        <div class="info-line"><span>Teléfono</span><strong>${esc(payload.telefono || 'Sin teléfono')}</strong></div>
        <div class="info-line"><span>Saldo por cobrar</span><strong class="${Number(payload.balance_centavos || 0) > 0 ? 'expense-text' : ''}">${fmtMoney(payload.balance_centavos || 0, 'DOP')}</strong></div>
        <div class="info-line"><span>Días de crédito</span><strong>${Number(payload.credit_days || 0)} días</strong></div>
      </div>
      <h4 style="margin:8px 0;font-size:13px">Compras registradas en Caja (${compras.length})</h4>
      ${compras.length ? compras.map((c) => `
        <div class="v3526-list-row">
          <div>
            <b>${c.folio ? `Ticket #${esc(c.folio)}` : 'Venta POS'}</b>
            <div style="font-size:11px;opacity:.75">${esc(String(c.fecha || c.at || '').slice(0, 10))}${Array.isArray(c.lineas) && c.lineas.length ? ` · ${esc(c.lineas.map((l) => l.nombre || l.descripcion || '').filter(Boolean).slice(0, 2).join(', '))}` : ''}</div>
          </div>
          <strong>${fmtMoney(c.total_centavos || c.totalCentavos || 0, 'DOP')}</strong>
        </div>
      `).join('') : '<p class="soft-note">Sin compras POS recientes asociadas.</p>'}
    `;
  }

  const root = document.createElement('div');
  root.id = 'v3526ModalRoot';
  root.className = 'v3526-modal-backdrop';
  root.dataset.modalType = nextModalType;
  root.dataset.cutActions = isCutModal ? String(cutActions) : '';
  root.dataset.cutConnection = cutConnectionKey();
  root.innerHTML = `
    <section class="v3526-modal-sheet" role="dialog" aria-modal="true" aria-label="${esc(titleText)}">
      <div class="sheet-grab"></div>
      <div class="sheet-header">
        <h2 style="margin:0;font-size:17px;display:flex;align-items:center;gap:7px">${titleHtml}</h2>
        <button type="button" class="round-button" id="v3526CloseModalBtn" aria-label="Cerrar">✕</button>
      </div>
      <div class="v3526-modal-content" style="margin-top:8px">${bodyHtml}</div>
    </section>
  `;
  root.addEventListener('click', (ev) => {
    if (ev.target === root) closeModal();
  });
  document.body.appendChild(root);
  root.querySelector('#v3526CloseModalBtn').onclick = closeModal;

  bindModalEvents(root, payload);

  const sheet = root.querySelector('.v3526-modal-sheet');
  window.DcarelaAppleMotion?.applyApplePress?.(root);
  if (sheet) {
    if (!isFreshOpen) sheet.scrollTop = previousScroll;
    window.DcarelaAppleMotion?.animateCountUps?.(sheet);
    const M = window.DcarelaMovimiento;
    if (M?.activarModal) M.activarModal(root, { inertar: [document.getElementById('app')] });
    if (isFreshOpen && typeof sheet.animate === 'function') {
      if (M?.abrirHoja) M.abrirHoja(root, sheet, { cascada: false });
      else if (!motionReduced()) {
        appleMotion(root, { opacity: 0 }, { opacity: 1 }, { preset: 'smooth', duration: 220 });
        motionGlassExpand(sheet, { duration: 440, damping: 0.78 });
      }
    }
    if (!motionReduced() && typeof sheet.animate === 'function') {
      const modalItems = [...sheet.querySelectorAll('.v3526-cut-sum-banner, .v3526-card, .v3526-kpi, .v3526-list-row')].slice(0, 12);
      modalItems.forEach((node, idx) => {
        motionReveal(node, {
          y: 12,
          scale: 0.985,
          delay: (isFreshOpen ? 60 : 0) + Math.min(idx, 8) * 28,
          duration: 350
        });
      });
    }
  }
}

function bindModalEvents(root, payload) {
  const facturaHost = root.querySelector('[data-factura-host]');
  if (facturaHost) montaFactura(facturaHost, payload, { vigente: () => currentFactura(payload), avisa: showToast,
    registraGasto: (nota) => openNativePrefilled({ type: 'gasto', note: nota }) });
  root.querySelectorAll('[data-jump-modal]').forEach((b) => {
    b.onclick = () => openModal(b.dataset.jumpModal);
  });
  root.querySelectorAll('[data-jump-route]').forEach((b) => {
    b.onclick = () => { closeModal(); openNativeRoute(b.dataset.jumpRoute); };
  });
  root.querySelectorAll('[data-cut-files]').forEach(button=>{
    button.onclick=()=>{
      const snap=appSnapshot();
      const uid=window.DcarelaFirebase?.getCurrentUser?.()?.uid;
      const id=button.dataset.cutFiles;
      const cut=[...(uiState.data?.cuts || []),...(uiState.data?.reviewedCuts || [])].find(row=>row.id===id);
      if (!uid || !snap.state?.cutFiles || !cut || !id.startsWith(snap.business+':')) return;
      const selection={id,branch:snap.business,uid,code:cut.report_code,date:cut.date || formatCutDate(cut.closed_at || ''),files:[]};
      openModal('cut-files',selection);
      void loadCutFiles(selection);
    };
  });
  const refreshFiles=root.querySelector('[data-cut-files-refresh]');
  if (refreshFiles) refreshFiles.onclick=()=>{void loadCutFiles(payload);};
  root.querySelectorAll('[data-cut-file-download]').forEach(button=>{
    button.onclick=async()=>{
      if (button.disabled || !currentCutFiles(payload)) return;
      const picked=payload.files.find(file=>file.id===button.dataset.cutFileDownload);
      if (!picked) return;
      button.disabled=true;
      try {
        const blob=await cutAttachments(payload.branch,payload.id,{fileId:picked.id});
        if (!currentCutFiles(payload)) return;
        const link=document.createElement('a');
        link.href=URL.createObjectURL(blob);
        link.download=picked.name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      } catch (error) { if (currentCutFiles(payload)) showToast(error.message,true); }
      finally { button.disabled=false; }
    };
  });
  const cutFile=root.querySelector('#v3526CutFile');
  const uploadFile=root.querySelector('[data-cut-file-upload]');
  if (cutFile && uploadFile) {
    cutFile.onchange=()=>{
      if(cutFile.files?.[0])payload.selectedFile=cutFile.files[0];
      const selection=root.querySelector('[data-cut-file-selection]');
      if(selection){
        selection.textContent=payload.selectedFile?.name||'';
        selection.hidden=!payload.selectedFile;
      }
      uploadFile.disabled=!payload.selectedFile;
    };
    uploadFile.onclick=async()=>{
      const file=payload.selectedFile;
      if (!file || payload.busy || !currentCutFiles(payload) || uiState.mode!=='live' ||
        appSnapshot().state?.cutFiles!==true || uiState.error || payload.error) return;
      payload.busy=true;
      uploadFile.disabled=true;
      cutFile.disabled=true;
      uploadFile.textContent='Guardando…';
      try {
        const result=await cutAttachments(payload.branch,payload.id,{file});
        payload.busy=false;
        if (!currentCutFiles(payload)) return;
        payload.selectedFile=null;
        showToast(result.duplicate?'Ese archivo ya estaba adjunto.':'Adjunto guardado en el corte.');
        await loadCutFiles(payload);
      } catch (error) {
        payload.busy=false;
        if (!currentCutFiles(payload)) return;
        showToast(error.message || 'No se pudo guardar el adjunto.',true);
        renderModalRoot();
      }
    };
  }
  root.querySelectorAll('[data-pos-cut-review]').forEach(btn=>{
    btn.onclick=async()=>{
      const snap=appSnapshot(),enCola=snap.enCola&&uiState.data?.inboxFromCopy;
      if(!snap.canReviewPosCuts||uiState.data?.inboxFromCopy&&!enCola||uiState.error||btn.disabled)return;
      const cut=uiState.data?.cuts.find(row=>row.id===btn.dataset.posCutReview);
      if(!cut||cut.kind!=='pos_cut')return;
      btn.disabled=true;
      try{
        const res=await (enCola?snap.anotaEnCola:apiCall)({action:'pwaReviewPosCut',...(enCola?{sucursal_de_trabajo:snap.business}:{}),id:cut.id,observed_updated_at:cut.updatedAt,
          observed_expected_centavos:cut.systemCentavos,observed_counted_centavos:cut.reportedCentavos,
          acknowledge_difference:cut.differenceCentavos!==0});
        if(!res?.ok)throw new Error('No se confirmó la revisión.');
        if(res.queued){showToast('Revisión anotada. Queda pendiente de confirmar.');renderModalRoot();return;}
        cut.status=res.status;
        uiState.resolvedCuts.set(cut.id, {status:res.status, at:Date.now()});
        showToast(res.status==='validated_with_difference'?'Corte validado con diferencia.':'Corte validado.');
        await loadInbox(false,{force:true});
        if(uiState.activeModal?.type==='cuts')renderModalRoot();
      }catch(err){
        btn.disabled=false;
        showToast(err?.message||'No se pudo validar el corte.',true);
      }
    };
  });

  async function submitCutDecision(cut, decision, note = '', btn = null, { stayOpenIfRemaining = true, manualAmountCentavos = null, acceptDiscrepancy = false } = {}) {
    if (!cut) return false;
    if (!cutActionsAllowed()) {
      showToast('Solo lectura: no se envió nada y no se movió dinero.', true);
      return false;
    }
    const review = assessCut(cut, appSnapshot().business);
    const hasManualAmount = manualAmountCentavos !== null && manualAmountCentavos !== undefined;
    if (hasManualAmount && (!Number.isSafeInteger(manualAmountCentavos) || manualAmountCentavos < 0)) {
      showToast('Indica una cantidad válida en RD$ (puede ser 0).', true);
      return false;
    }
    const allowOwnerConfirm = review.canConfirm
      || (hasManualAmount && review.canConfirmCustom)
      || (acceptDiscrepancy && review.canConfirmWithReview);
    if (decision === 'confirm' && !allowOwnerConfirm) {
      showToast('Hay una diferencia o falta configuración: no se puede confirmar este corte.', true);
      return false;
    }
    if (decision === 'mismatch' && !note) {
      showToast('Indica el motivo de la diferencia.', true);
      return false;
    }
    if (!review.complete || !review.consistent || !cut.updatedAt) {
      showToast('Los datos del corte están incompletos. Actualiza la bandeja.', true);
      return false;
    }
    if (btn) btn.disabled = true;
    const finalTransfer = hasManualAmount ? manualAmountCentavos : review.transfer;
    if (uiState.mode === 'demo') {
      const target = uiState.data.cuts.find((x) => x.id === cut.id);
      if (target) target.status = decision === 'confirm' ? 'validated' : 'mismatch';
      let demoRes = null;
      if (decision === 'confirm') {
        demoRes = window.DcarelaFinanzasActions?.applyDemoCut?.(target || cut, {
          manualAmountCentavos: hasManualAmount ? manualAmountCentavos : null,
        }) || null;
        if (uiState.cutCustomAmounts) delete uiState.cutCustomAmounts[cut.id];
      }
      uiState.data = normalizeInbox(uiState.data);
      const addedText = decision === 'confirm'
        ? (cut.kind === 'cash_cut' && finalTransfer > 0
          ? `Corte confirmado · +${fmtMoney(finalTransfer, cut.currency)} sumado a Efectivo${hasManualAmount ? ' (otra cantidad)' : ''}`
          : (cut.kind === 'cash_cut'
            ? 'Corte confirmado en RD$0.00 (sin movimiento en Efectivo)'
            : `Corte validado · ${formatCutAmount(cut.reportedCentavos, cut.currency)} conciliado`))
        : 'Descuadre reportado.';
      showToast(addedText, decision !== 'confirm', decision === 'confirm' ? '✅' : '⚠️');
      const remaining = pendingReviewCuts(uiState.data);
      if (stayOpenIfRemaining && remaining.length) openModal('cuts');
      else if (stayOpenIfRemaining) closeModal();
      scheduleSync();
      return { ok: true, transfer_centavos: finalTransfer, demoRes };
    }
    try {
      const payload = {
        action: 'pwaConfirmCut',
        kind: cut.kind,
        id: cut.id,
        decision,
        note,
        accept_discrepancy: decision === 'confirm' && (acceptDiscrepancy || review.difference !== 0),
        observed_updated_at: cut.updatedAt,
        observed_expected_centavos: cut.systemCentavos,
        observed_counted_centavos: cut.reportedCentavos,
        observed_transfer_centavos: review.transfer
      };
      if (decision === 'confirm' && hasManualAmount) {
        payload.manual_amount_centavos = manualAmountCentavos;
      }
      const res = await apiCall(payload);
      const nextStatus = decision === 'confirm'
        ? (res?.status || (cut.kind === 'cash_cut' ? 'confirmed' : 'validated'))
        : (res?.status || (cut.kind === 'cash_cut' ? 'mismatch_reported' : 'needs_review'));
      if (decision === 'confirm') {
        uiState.resolvedCuts.set(cut.id, { status: nextStatus, at: Date.now() });
      }
      const localCut = uiState.data?.cuts?.find((x) => x.id === cut.id);
      if (localCut) localCut.status = nextStatus;
      if (decision === 'confirm' && uiState.cutCustomAmounts) {
        delete uiState.cutCustomAmounts[cut.id];
      }
      if (uiState.data) {
        uiState.data = normalizeInbox(uiState.data);
      }
      let msg = 'Diferencia enviada a revisión. No se movió dinero.';
      if (decision === 'confirm') {
        const moved = Number(res?.transfer_centavos ?? finalTransfer ?? 0);
        if (cut.kind === 'cash_cut' && moved > 0 && !res?.sin_movimiento) {
          msg = res?.new_dest_balance != null
            ? `Corte confirmado · +${fmtMoney(moved, cut.currency)} sumado a Efectivo (${fmtMoney(res.new_dest_balance, cut.currency)})`
            : `Corte confirmado · +${fmtMoney(moved, cut.currency)} sumado a Efectivo`;
        } else if (cut.kind === 'cash_cut' && res?.sin_movimiento) {
          msg = 'Corte confirmado en RD$0.00 (sin movimiento en Efectivo).';
        } else if (cut.kind === 'pos_cut') {
          msg = `Corte validado · ${formatCutAmount(cut.reportedCentavos, cut.currency)} confirmado en libro`;
        } else {
          msg = 'Corte confirmado.';
        }
      }
      showToast(msg, false, '✅');
      if (stayOpenIfRemaining) {
        const remNow = pendingReviewCuts(uiState.data);
        if (remNow.length) openModal('cuts');
        else closeModal();
      }
      renderInboxStrip();
      await Promise.all([
        loadInbox(false, { force: true }),
        Promise.resolve(window.DcarelaFinanzasReload?.()).catch(() => null)
      ]);
      if (stayOpenIfRemaining) {
        const remAfter = pendingReviewCuts(uiState.data);
        if (remAfter.length && uiState.activeModal?.type === 'cuts') openModal('cuts');
        else if (!remAfter.length && uiState.activeModal?.type === 'cuts') closeModal();
      }
      scheduleSync();
      return res;
    } catch (err) {
      if (btn) btn.disabled = false;
      showToast(err.message, true);
      return null;
    }
  }

  function refreshCutCustomLiveDom() {
    const biz = appSnapshot().business;
    const pendingCuts = pendingReviewCuts(uiState.data);
    for (const cut of pendingCuts) {
      const rv = assessCut(cut, biz);
      const custom = getEffectiveCutEntry(cut);
      const eff = custom.effectiveCentavos;
      const effEl = root.querySelector(`[data-cut-effective="${cut.id}"]`);
      if (effEl && cut.kind === 'cash_cut') {
        effEl.className = rv.transferSupported && eff > 0 ? 'income-text' : '';
        effEl.textContent = !rv.transferSupported
          ? 'Requiere config. sucursal'
          : (custom.enabled && !custom.validCustom
            ? 'Ingresa RD$'
            : (eff > 0 ? `+${fmtMoney(eff, cut.currency)}${custom.enabled ? ' (otra)' : ''}` : `${fmtMoney(0, cut.currency)}${custom.enabled ? ' (sin mov.)' : ''}`));
      }
      const btnEl = root.querySelector(`[data-cut-confirm-btn="${cut.id}"]`);
      if (btnEl) {
        btnEl.textContent = custom.enabled && !custom.validCustom
          ? 'Confirmar otra cantidad'
          : (eff > 0 ? `Confirmar${rv.difference < 0 ? ' con faltante' : ''} (+${fmtMoney(eff, cut.currency)})` : (cut.kind === 'cash_cut' ? 'Confirmar en RD$0.00' : 'Confirmar corte'));
      }
      const revEffEl = root.querySelector(`[data-review-effective="${cut.id}"]`);
      if (revEffEl && cut.kind === 'cash_cut') {
        revEffEl.className = rv.transferSupported && eff > 0 ? 'income-text' : '';
        revEffEl.textContent = !rv.transferSupported
          ? 'No configurada en esta sucursal'
          : (custom.enabled && !custom.validCustom ? 'Ingresa RD$' : `${eff > 0 ? '+' : ''}${fmtMoney(eff, cut.currency)}${custom.enabled ? ' (otra cantidad)' : ''}`);
      }
    }
    const confirmable = pendingCuts.filter((c) => canConfirmCutInUi(c, assessCut(c, biz)));
    const totalTransfer = confirmable.reduce((s, c) => s + getEffectiveCutEntry(c).effectiveCentavos, 0);
    const totalEl = root.querySelector('#v3526CutTotalTransfer');
    if (totalEl) {
      totalEl.className = totalTransfer > 0 ? 'income-text' : '';
      totalEl.textContent = totalTransfer > 0 ? `+${fmtMoney(totalTransfer, 'DOP')}` : fmtMoney(0, 'DOP');
    }
    const allBtn = root.querySelector('#v3526ConfirmAllCutsBtn');
    if (allBtn) {
      allBtn.textContent = `Confirmar ${confirmable.length} cortes${totalTransfer > 0 ? ` (+${fmtMoney(totalTransfer, 'DOP')})` : ''}`;
    }
    renderInboxStrip();
  }

  root.querySelectorAll('[data-toggle-custom-cut]').forEach((btn) => {
    btn.onclick = () => {
      const id = btn.dataset.toggleCustomCut;
      const cut = uiState.data?.cuts?.find((x) => x.id === id);
      if (!cut) return;
      if (!uiState.cutCustomAmounts) uiState.cutCustomAmounts = {};
      const prev = uiState.cutCustomAmounts[id];
      const nextEnabled = !(prev && prev.enabled);
      uiState.cutCustomAmounts[id] = {
        enabled: nextEnabled,
        rawPesos: prev?.rawPesos || '',
        note: prev?.note || '',
      };
      const inReview = Boolean(root.querySelector(`[data-review-cut-id="${id}"]`));
      const box = root.querySelector(inReview ? `[data-review-custom-box="${id}"]` : `[data-custom-box="${id}"]`);
      if (box) box.hidden = !nextEnabled;
      btn.textContent = nextEnabled ? 'Usar monto caja' : 'Otra cantidad';
      refreshCutCustomLiveDom();
      if (nextEnabled) {
        const input = box?.querySelector(`[data-custom-cut-input="${id}"]`);
        if (input) setTimeout(() => input.focus(), 30);
      }
    };
  });

  root.querySelectorAll('[data-custom-cut-input]').forEach((input) => {
    input.oninput = () => {
      const id = input.dataset.customCutInput;
      if (!uiState.cutCustomAmounts) uiState.cutCustomAmounts = {};
      const prev = uiState.cutCustomAmounts[id] || { enabled: true, rawPesos: '', note: '' };
      uiState.cutCustomAmounts[id] = { ...prev, enabled: true, rawPesos: input.value };
      refreshCutCustomLiveDom();
    };
  });

  root.querySelectorAll('[data-custom-cut-note]').forEach((input) => {
    input.oninput = () => {
      const id = input.dataset.customCutNote;
      if (!uiState.cutCustomAmounts) uiState.cutCustomAmounts = {};
      const prev = uiState.cutCustomAmounts[id] || { enabled: true, rawPesos: '', note: '' };
      uiState.cutCustomAmounts[id] = { ...prev, note: input.value };
    };
  });

  root.querySelectorAll('[data-review-cut]').forEach((btn) => {
    btn.onclick = () => openModal('cut-review', { id: btn.dataset.reviewCut });
  });
  root.querySelectorAll('[data-back-cuts]').forEach((btn) => {
    btn.onclick = () => openModal('cuts');
  });
  root.querySelectorAll('[data-quick-confirm-cut]').forEach((btn) => {
    btn.onclick = () => {
      const cut = uiState.data?.cuts?.find((x) => x.id === btn.dataset.quickConfirmCut);
      if (!cut) return;
      const custom = getEffectiveCutEntry(cut);
      if (custom.enabled && !custom.validCustom) {
        showToast('Escriba la cantidad en RD$ (o 0 si no entró efectivo).', true);
        root.querySelector(`[data-custom-cut-input="${cut.id}"]`)?.focus();
        return;
      }
      const rv = assessCut(cut, appSnapshot().business);
      submitCutDecision(cut, 'confirm', custom.note || '', btn, {
        manualAmountCentavos: custom.enabled ? custom.customCentavos : null,
        acceptDiscrepancy: rv.difference !== 0,
      });
    };
  });
  root.querySelectorAll('[data-confirm-all-cuts]').forEach((btn) => {
    btn.onclick = async () => {
      const biz = appSnapshot().business;
      const pendingList = pendingReviewCuts(uiState.data).filter((x) => canConfirmCutInUi(x, assessCut(x, biz)));
      if (!pendingList.length) return;
      for (const cut of pendingList) {
        const c = getEffectiveCutEntry(cut);
        if (c.enabled && !c.validCustom) {
          showToast(`Completa la otra cantidad en ${cut.title} o desactívala.`, true);
          root.querySelector(`[data-custom-cut-input="${cut.id}"]`)?.focus();
          return;
        }
      }
      btn.disabled = true;
      let confirmedCount = 0;
      let totalMoved = 0;
      for (const cut of pendingList) {
        const rv = assessCut(cut, biz);
        const custom = getEffectiveCutEntry(cut);
        const res = await submitCutDecision(cut, 'confirm', custom.note || '', null, {
          stayOpenIfRemaining: false,
          manualAmountCentavos: custom.enabled ? custom.customCentavos : null,
          acceptDiscrepancy: rv.difference !== 0,
        });
        if (!res) break;
        confirmedCount++;
        const fallbackEff = custom.enabled && custom.validCustom ? custom.customCentavos : (cut.kind === 'cash_cut' ? rv.transfer : 0);
        totalMoved += Number(res.transfer_centavos ?? fallbackEff ?? 0);
      }
      if (confirmedCount > 0) {
        if (uiState.mode === 'live') {
          await Promise.all([
            loadInbox(false, { force: true }),
            Promise.resolve(window.DcarelaFinanzasReload?.()).catch(() => null)
          ]);
        }
        showToast(totalMoved > 0
          ? `${confirmedCount} cortes confirmados · +${fmtMoney(totalMoved, 'DOP')} sumado a Efectivo`
          : `${confirmedCount} cortes validados.`, false, '✅');
        const remaining = pendingReviewCuts(uiState.data);
        if (remaining.length) openModal('cuts');
        else closeModal();
        scheduleSync();
      } else {
        btn.disabled = false;
      }
    };
  });
  root.querySelectorAll('[data-submit-cut]').forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.dataset.cutId;
      const decision = btn.dataset.submitCut;
      const cut = uiState.data?.cuts?.find((x) => x.id === id);
      if (!cut) return;
      if (decision === 'mismatch' && !root.querySelector('#v3526CutReviewed')?.checked) {
        showToast('Revise los importes y marca la casilla antes de continuar.', true);
        return;
      }
      const custom = getEffectiveCutEntry(cut);
      if (decision === 'confirm' && custom.enabled && !custom.validCustom) {
        showToast('Escriba la cantidad en RD$ (o 0 si no entró efectivo).', true);
        root.querySelector('#v3526CutCustomReview')?.focus();
        return;
      }
      const rv = assessCut(cut, appSnapshot().business);
      const note = root.querySelector('#v3526CutNote')?.value?.trim() || '';
      await submitCutDecision(cut, decision, note, btn, {
        manualAmountCentavos: decision === 'confirm' && custom.enabled ? custom.customCentavos : null,
        acceptDiscrepancy: decision === 'confirm' && rv.difference !== 0,
      });
    };
  });

  root.querySelectorAll('.v3526-cons-acc').forEach((sel) => {
    sel.onchange = () => {
      const card = sel.closest('.v3526-cons-card');
      if (!card) return;
      const snap = appSnapshot();
      const allAccounts = (snap.accounts || []).filter((a) => a.estado !== 'eliminada');
      const acc = allAccounts.find((a) => a.id === sel.value);
      const origBank = card.dataset.bankKey || '';
      const accBank = inferBankKeyFromText(acc?.nombre || '') || acc?.bankKey || origBank;
      const bankUrl = getBankUrl(accBank);
      const shortUrl = String(bankUrl).replace(/^https?:\/\//, '').replace(/\/$/, '');
      const rateObj = getActiveBankRate(accBank);
      const currency = String(card.dataset.currency || 'DOP').toUpperCase();
      const minor = Number(card.dataset.amount || 0);
      const dop = currency !== 'DOP' ? computeDopCentavos(minor, currency, accBank) : minor;
      const rateSummary = fxRateSummary(currency, rateObj.rateSell);
      const formatted = fmtDopEstimate(dop);
      card.dataset.bankKey = accBank;
      card.dataset.bankUrl = bankUrl;
      const bankLbl = card.querySelector('.v3526-cons-bank-label');
      const rateVal = card.querySelector('.v3526-cons-rate-val');
      const urlSpan = card.querySelector('.v3526-cons-bank-url');
      const dopLabel = card.querySelector('.v3526-cons-dop');
      const btnSpan = card.querySelector('.v3526-cons-btn-dop');
      if (bankLbl) bankLbl.textContent = rateObj.label;
      if (rateVal) rateVal.textContent = rateSummary;
      if (urlSpan) urlSpan.textContent = shortUrl;
      if (dopLabel) dopLabel.textContent = formatted;
      if (btnSpan) btnSpan.textContent = dop == null ? '' : formatted;
    };
  });

  root.querySelectorAll('[data-cons-accept], [data-cons-reject]').forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.dataset.consAccept || btn.dataset.consReject;
      const decision = btn.dataset.consReject ? 'reject' : 'accept';
      const card = btn.closest('.v3526-cons-card');
      const accId = card?.querySelector('.v3526-cons-acc')?.value || '';
      const snap = appSnapshot();
      const chosenAcc = (snap.accounts || []).find((a) => a.id === accId);
      const resolvedBankKey = inferBankKeyFromText(chosenAcc?.nombre || '') || chosenAcc?.bankKey || card?.dataset.bankKey || '';
      const catId = card?.querySelector('.v3526-cons-cat')?.value || '';
      const autoDebit = Boolean(card?.querySelector('.v3526-cons-autodebit')?.checked);
      const isFx = (card?.dataset.currency || 'DOP').toUpperCase() !== 'DOP';

      if (blockedFromPhone()) return;
      if (uiState.mode === 'demo') {
        const target = uiState.data.consumptions.find((x) => x.id === id);
        if (target) target.status = decision === 'reject' ? 'rejected' : 'registered';
        let toastMsg = 'Consumo omitido.';
        if (decision !== 'reject') {
          const fxCheck = investigateBankRateForMovement(resolvedBankKey, isFx);
          toastMsg = isFx
            ? `Consumo debitado (${fxCheck.shortUrl} · RD$${fxCheck.rateSell.toFixed(2)}).`
            : 'Consumo debitado y categorizado.';
        }
        uiState.data = normalizeInbox(uiState.data);
        showToast(toastMsg, false, decision === 'reject' ? '' : '✅');
        openModal('consumptions');
        scheduleSync();
        return;
      }
      try {
        const res = await apiCall({
          action: 'pwaResolveConsumption',
          consumption_id: id,
          decision,
          account_id: accId,
          bank_key: resolvedBankKey || null,
          investigate_bank_url: isFx,
          category_id: catId,
          enable_auto_debit_digital: card?.querySelector('.v3526-cons-autodebit') ? autoDebit : null
        });
        await loadInbox();
        const checkedHost = res?.bank_url_checked ? String(res.bank_url_checked).replace(/^https?:\/\//, '').replace(/\/$/, '') : '';
        showToast(
          decision === 'reject'
            ? 'Consumo rechazado.'
            : (checkedHost ? `Debitado vía ${checkedHost} (RD$${Number(res.rate_applied || 0).toFixed(2)}).` : 'Consumo debitado.'),
          false,
          decision === 'reject' ? '' : '✅'
        );
        openModal('consumptions');
        window.DcarelaFinanzasReload?.();
      } catch (err) { showToast(err.message, true); }
    };
  });

  root.querySelectorAll('[data-pay-alert]').forEach((btn) => {
    btn.onclick = () => {
      const al = uiState.data.paymentAlerts.find((x) => x.id === btn.dataset.payAlert);
      if (!al) return;
      const cents = computeDopCentavos(al.amountCentavos, al.currency);
      openNativePrefilled({
        type: 'gasto',
        cents: cents || 0,
        note: `Pago ${al.title}`,
        date: al.dueDate
      });
      if (cents == null) showToast('No hay tasa guardada: escribe el monto pagado en pesos.', true, '⚠️');
    };
  });

  const fiscalForm = root.querySelector('#v3526FiscalForm');
  if (fiscalForm && payload?.item) {
    fiscalForm.onsubmit = async (ev) => {
      ev.preventDefault();
      if (blockedFromPhone()) return;
      const fd = new FormData(fiscalForm);
      const amountCentavos = Math.round(Number(fd.get('f-amount') || 0) * 100);
      const isFact = payload.kind === 'facturador';
      const isEcf = isFact || (payload.kind === '607' && isDgiiEcf(payload.item));
      const isSale = payload.kind === '607';
      const patch = isFact
        ? { forma_pago: fd.get('f-pay'), nota_fiscal: fd.get('f-note') }
        : isEcf
          ? { forma_pago: fd.get('f-pay'), nota_fiscal: fd.get('f-note') }
        : payload.kind === '607'
          ? { cliente: fd.get('f-party'), ncf: fd.get('f-ncf'), rnc_cliente: fd.get('f-rnc'), fecha: fd.get('f-date'), total_centavos: amountCentavos, forma_pago: fd.get('f-pay'), nota_fiscal: fd.get('f-note') }
          : { supplier: fd.get('f-party'), ncf: fd.get('f-ncf'), rnc: fd.get('f-rnc'), invoice_date: fd.get('f-date'), fecha_confirmada: true, nota_fiscal: fd.get('f-note') };

      if (uiState.mode === 'demo') {
        const it = payload.item;
        if (!isEcf) it.fecha = String(fd.get('f-date') || it.fecha);
        it.nota_fiscal = String(fd.get('f-note') || '');
        if (isFact) {
          it.forma_pago = String(fd.get('f-pay') || it.forma_pago);
          it.verificado_hermes = true;
          it.requiere_verificacion_hermes = false;
          closeModal();
          showToast('e-CF validado.', false, '✅');
          renderFiscalHost();
          return;
        }
        if (!isEcf) it.ncf = String(fd.get('f-ncf') || it.ncf);
        if (payload.kind === '607' && !isEcf) it.montoCentavos = amountCentavos || it.montoCentavos;
        if (isSale) it.forma_pago = String(fd.get('f-pay') || it.forma_pago);
        it.estado = 'validado';
        if (payload.kind === '606') {
          it.proveedor = String(fd.get('f-party') || it.proveedor);
          uiState.data.fiscal.revisar = uiState.data.fiscal.revisar.filter((x) => x.id !== it.id);
          if (!uiState.data.fiscal.compras.some((x) => x.id === it.id)) uiState.data.fiscal.compras.unshift(it);
        } else {
          it.cliente = String(fd.get('f-party') || it.cliente);
        }
        uiState.data = normalizeInbox(uiState.data);
        closeModal();
        showToast('Comprobante fiscal validado.', false, '✅');
        renderFiscalHost();
        scheduleSync();
        return;
      }
      try {
        await apiCall({ action: 'pwaValidateFiscal', kind: payload.kind, id: payload.item.id, decision: 'validate', expected_revision: Number(payload.item.correction_revision || 0), patch });
        if (isFact) {
          await loadFacturadorForBooks(uiState.facturadorBusiness || appSnapshot().business || '');
          closeModal();
          showToast('e-CF validado.', false, '✅');
          return;
        }
        await loadInbox();
        invalidateFiscalRender();
        renderFiscalHost();
        closeModal();
        showToast('Comprobante fiscal guardado.', false, '✅');
      } catch (err) {
        if (!await refreshFiscalAfterRevisionConflict(err, payload.kind)) showToast(err.message, true);
      }
    };
    root.querySelector('#v3526FiscalVoidBtn').onclick = async () => {
      if (blockedFromPhone()) return;
      if (uiState.mode === 'demo') {
        if (payload.kind === 'facturador') {
          payload.item.estado = 'anulado_irreal';
          payload.item.requiere_verificacion_hermes = false;
          closeModal();
          showToast('Dato irreal descartado.');
          renderFiscalHost();
          return;
        }
        uiState.data.fiscal.revisar = uiState.data.fiscal.revisar.filter((x) => x.id !== payload.item.id);
        uiState.data = normalizeInbox(uiState.data);
        closeModal();
        showToast('Comprobante descartado.');
        renderFiscalHost();
        return;
      }
      try {
        await apiCall({ action: 'pwaValidateFiscal', kind: payload.kind, id: payload.item.id, decision: 'anular', expected_revision: Number(payload.item.correction_revision || 0) });
        if (payload.kind === 'facturador') {
          await loadFacturadorForBooks(uiState.facturadorBusiness || appSnapshot().business || '');
          closeModal();
          showToast('Dato irreal descartado.');
          return;
        }
        await loadInbox();
        invalidateFiscalRender();
        renderFiscalHost();
        closeModal();
        showToast('Comprobante anulado.');
      } catch (err) {
        if (!await refreshFiscalAfterRevisionConflict(err, payload.kind)) showToast(err.message, true);
      }
    };
  }

  const mailAddForm = root.querySelector('#v3526MailAddForm');
  if (mailAddForm) {
    mailAddForm.onsubmit = async (ev) => {
      ev.preventDefault();
      if (blockedFromPhone()) return;
      const fd = new FormData(mailAddForm);
      const email = String(fd.get('m-email') || '').trim().toLowerCase();
      const label = String(fd.get('m-label') || 'Cuenta adicional').trim();
      const includeCash = Boolean(fd.get('m-cash'));
      const includeTrans = Boolean(fd.get('m-trans'));
      if (uiState.mode === 'demo') {
        uiState.data.mail.accounts.push({
          email,
          label,
          solo_servicios: false,
          include_transfers: includeTrans,
          include_cash_codes: includeCash,
          lastHeartbeatAt: new Date().toISOString(),
          status: 'activo'
        });
        uiState.data = normalizeInbox(uiState.data);
        renderMailHost();
        openMailScriptModal(email);
        return;
      }
      try {
        await apiCall({ action: 'pwaSaveMailAccount', email, label, solo_servicios: false, include_transfers: includeTrans, include_cash_codes: includeCash });
        await loadInbox();
        openMailScriptModal(email);
      } catch (err) { showToast(err.message, true); }
    };
  }

  const copyBtn = root.querySelector('#v3526CopyGsBtn');
  if (copyBtn) {
    copyBtn.onclick = async () => {
      const text = root.querySelector('#v3526GsCode')?.value || '';
      try { await navigator.clipboard.writeText(text); showToast('Script copiado al portapapeles.', false, '📋'); }
      catch { showToast('Seleccione y copia el código manualmente.', true); }
    };
  }

  const mailRegForm = root.querySelector('#v3526MailRegForm');
  if (mailRegForm && payload) {
    const modeSel = mailRegForm.querySelector('#v3526MrMode');
    const destWrap = mailRegForm.querySelector('#v3526MrDestWrap');
    const catWrap = mailRegForm.querySelector('#v3526MrCatWrap');
    const syncMrFields = () => {
      const mVal = String(modeSel?.value || '');
      if (destWrap) destWrap.style.display = mVal === 'transfer_cash' ? '' : 'none';
      if (catWrap) catWrap.style.display = (mVal === 'transfer_cash' || mVal === 'mark_registered') ? 'none' : '';
    };
    if (modeSel) {
      modeSel.addEventListener('change', syncMrFields);
      syncMrFields();
    }
    mailRegForm.onsubmit = async (ev) => {
      ev.preventDefault();
      if (blockedFromPhone()) return;
      const fd = new FormData(mailRegForm);
      const mode = String(fd.get('mr-mode') || 'mark_registered');
      const accountId = String(fd.get('mr-acc') || '');
      const destId = String(fd.get('mr-dest') || '');
      const catId = String(fd.get('mr-cat') || '');
      const snapAccounts = (appSnapshot().accounts || []).filter((a) => a.estado !== 'eliminada');
      const chosenAcc = snapAccounts.find((a) => a.id === accountId);
      const destAcc = snapAccounts.find((a) => a.id === destId);

      if (mode !== 'mark_registered' && (!chosenAcc || isCashFinAccount(chosenAcc))) {
        showToast('Este movimiento bancario debe vincularse a un banco real, nunca a efectivo.', true);
        return;
      }
      if (mode === 'transfer_cash' && (!destAcc || !isCashFinAccount(destAcc) || destId === accountId)) {
        showToast('Elija una cuenta de Caja / Efectivo destino válida.', true);
        return;
      }

      const isFx = String(payload.currency || 'DOP').toUpperCase() !== 'DOP';
      const resolvedBankKey = inferBankKeyFromText(chosenAcc?.nombre || payload.bank || '') || chosenAcc?.bankKey || '';

      if (uiState.mode === 'demo') {
        payload.registered = true;
        const fxCheck = investigateBankRateForMovement(resolvedBankKey, isFx && mode !== 'transfer_cash' && mode !== 'mark_registered');
        uiState.data = normalizeInbox(uiState.data);
        closeModal();
        showToast(
          mode === 'transfer_cash'
            ? `Código Cash transferido (${chosenAcc.nombre} → ${destAcc.nombre}).`
            : isFx
              ? `Movimiento registrado (${fxCheck.shortUrl} · RD$${fxCheck.rateSell.toFixed(2)}).`
              : 'Movimiento de correo registrado.',
          false,
          '✅'
        );
        renderMailHost();
        scheduleSync();
        return;
      }
      try {
        await apiCall({
          action: 'pwaRegisterMailMovement',
          id: payload.id,
          mode,
          account_id: accountId || null,
          dest_account_id: mode === 'transfer_cash' ? destId : null,
          category_id: (mode === 'transfer_cash' || mode === 'mark_registered') ? null : (catId || null),
          bank_key: resolvedBankKey || null,
          investigate_bank_url: isFx
        });
        await loadInbox();
        closeModal();
        showToast(mode === 'transfer_cash' ? 'Código Cash transferido de banco a Caja.' : 'Movimiento de correo registrado.', false, '✅');
        window.DcarelaFinanzasReload?.();
      } catch (err) { showToast(err.message, true); }
    };
  }
}

async function openMailScriptModal(email) {
  if (blockedFromPhone()) return;
  if (uiState.mode === 'demo') {
    openModal('mail-script', {
      email,
      script: `// Google Apps Script — ${email}\nvar CFG = {\n  URL: 'https://crmfacturasgmail-o2uqjp6fra-uc.a.run.app',\n  TOKEN: 'DEMO-TOKEN-ACTIVO',\n  CUENTA: '${email}',\n  PERMITIR_TODO: true\n};\n// Incluye transferencias, LBTR, ACH, Toke y Códigos Cash.\nfunction instala() { /* Configura trigger cada 15 min */ }`
    });
    return;
  }
  try {
    const res = await apiCall({ action: 'pwaGetMailSetupScript', email, solo_servicios: false });
    openModal('mail-script', { email, script: res.script || '' });
  } catch (err) { showToast(err.message, true); }
}

async function handleRemoveMailAccount(email) {
  if (blockedFromPhone()) return;
  if (uiState.mode === 'demo') {
    uiState.data.mail.accounts = uiState.data.mail.accounts.filter((a) => a.email !== email);
    uiState.data = normalizeInbox(uiState.data);
    renderMailHost();
    showToast('Correo desconectado (demo).');
    return;
  }
  try {
    await apiCall({ action: 'pwaRemoveMailAccount', email });
    await loadInbox();
    showToast('Correo desconectado.');
  } catch (err) { showToast(err.message, true); }
}

async function handleToggleAutoDebit(linkId) {
  if (blockedFromPhone()) return;
  const link = uiState.data?.cardLinks?.[linkId];
  const nextVal = !(link?.auto_debit_digital);
  if (uiState.mode === 'demo') {
    if (link) link.auto_debit_digital = nextVal;
    renderSettingsHost();
    showToast(nextVal ? 'Auto-débito digital activado.' : 'Auto-débito digital pausado.', false, nextVal ? '⚡' : '');
    return;
  }
  try {
    await apiCall({ action: 'pwaToggleAutoDebitRule', id: linkId, link_id: linkId, enabled: nextVal, auto_debit_digital: nextVal });
    await loadInbox();
    showToast(nextVal ? 'Auto-débito digital activado.' : 'Auto-débito pausado.', false, nextVal ? '⚡' : '');
  } catch (err) { showToast(err.message, true); }
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

async function handleEnablePush() {
  if (blockedFromPhone()) return;
  if (uiState.mode === 'demo') {
    uiState.pushSubscribed = true;
    renderSettingsHost();
    showToast('Demostración: alertas activadas.', false, '🔔');
    return;
  }
  if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    showToast('Este navegador no permite alertas. Use Safari en iPhone instalado en Pantalla de Inicio.', true);
    return;
  }
  uiState.pushBusy = true;
  renderSettingsHost();
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('Permiso de notificaciones denegado.');
    const reg = await navigator.serviceWorker.ready;
    const cfg = uiState.pushConfig || await apiCall({ action: 'pwaPushConfig' });
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(cfg.publicKey)
    });
    const subJson = sub.toJSON ? sub.toJSON() : sub;
    await apiCall({
      action: 'pwaPushSubscribe',
      subscription: subJson,
      device_label: /iphone/i.test(navigator.userAgent) ? 'iPhone de Erick' : 'PWA Finanzas',
      platform: /iphone|ipad/i.test(navigator.userAgent) ? 'ios_pwa' : 'web_pwa'
    });
    uiState.pushSubscribed = true;
    showToast('¡Alertas activadas en este iPhone!', false, '🔔');
  } catch (err) {
    showToast(err.message || 'No se pudieron activar las alertas.', true);
  } finally {
    uiState.pushBusy = false;
    renderSettingsHost();
  }
}

async function handleTestPush() {
  if (blockedFromPhone()) return;
  if (uiState.mode === 'demo') {
    showToast('Alerta de demostración recibida.', false, '🧪');
    return;
  }
  try {
    const r = await apiCall({ action: 'pwaPushTest' });
    showToast(r?.sent > 0 ? `Alerta enviada a ${plural(r.sent, 'dispositivo', 'dispositivos')}.` : 'Todavía no hay teléfonos con alertas activas.', false, '🧪');
  } catch (err) { showToast(err.message, true); }
}

function handleDeepLink(rawUrl) {
  try {
    const u = new URL(rawUrl, location.href);
    const tab = u.searchParams.get('tab');
    const inbox = u.searchParams.get('inbox');
    if (tab && ['caja_crm', 'mail', 'books', 'settings', 'cards', 'budgets', 'search'].includes(tab)) {
      openNativeRoute(tab);
    } else if (tab === 'debts') {
      window.DcarelaFinanzasActions?.openTab?.('debts');
    } else if (inbox) {
      openModal(inbox === 'all' ? 'alerts-hub' : inbox);
    }
  } catch {}
}

function syncDom() {
  uiState.renderQueued = false;
  applyGlassConfig(null, false);
  updateLiveRibbonDOM();
  enhanceHeaderAndQuickActions();
  renderInboxStrip();
  simplifyHistoryFilters();
  renderCajaCrmHost();
  renderFiscalHost();
  renderMailHost();
  renderDebtsSubsHost();
  renderSettingsHost();
  renderConnectionHost();
  for (const hostId of ['v3526CajaCrmHost', 'v3526FiscalHost', 'v3526MailHost', 'v3526DebtsSubsHost', 'v3526SettingsTopHost', 'v3526ConnectionHost']) {
    const h = document.getElementById(hostId);
    if (h && h.children.length && !h.dataset.dcHostAnimated) {
      h.dataset.dcHostAnimated = '1';
      window.DcarelaMotionRefresh?.(h);
    }
  }
}

function scheduleSync() {
  if (uiState.renderQueued) return;
  uiState.renderQueued = true;
  requestAnimationFrame(syncDom);
}

async function ensureCategoryLinker() {
  if (window.DcarelaCategoryLinker) return;
  await new Promise((resolve) => {
    const sc = document.createElement('script');
    sc.src = './v35-26-category-emojis.js?v=36.18';
    sc.onload = resolve;
    sc.onerror = resolve;
    document.head.appendChild(sc);
  });
}

async function init() {
  applyPalette(getPalette(), getCustomAccent());
  await ensureCategoryLinker();

  if (!uiState.mountedHooks) {
    uiState.mountedHooks = true;
    const syncBgPaused = () => {
      try { document.documentElement.classList.toggle('dc-bg-paused', Boolean(document.hidden)); } catch {}
    };
    syncBgPaused();
    document.addEventListener('visibilitychange', syncBgPaused);
    let lastBiz = appSnapshot().business || '';
    let lastRenderedAt = 0;
    let checkingLiveCuts=false;
    window.addEventListener('dcarela:finanzas-connection', async (ev) => {
      syncCutModalAccess();
      if (!ev.detail?.ready || checkingLiveCuts || uiState.mode!=='live') return;
      const auth=window.DcarelaFirebase?.getCurrentUser?.()?.uid;
      if (!auth) return;
      checkingLiveCuts=true;
      try {
        await loadInbox(false,{force:true});
        const payload=uiState.activeModal?.payload;
        if (currentCutFiles(payload)) await loadCutFiles(payload);
        syncCutModalAccess();
      } finally { checkingLiveCuts=false; }
    });
    window.addEventListener('dcarela:finanzas-rendered', (ev) => {
      const d = ev?.detail || {};
      lastRenderedAt = Date.now();
      if (!appSnapshot().state?.loading) syncCutModalAccess();
      if (d.modalOnly || d.themeOnly || d.filterOnly || d.statsTypeOnly || d.searchResultsOnly) return;
      const snapBiz = appSnapshot().business || '';
      const bizChanged = Boolean(snapBiz && snapBiz !== lastBiz);
      if (bizChanged) lastBiz = snapBiz;
      if (uiState.mode === 'live' && (!uiState.data || bizChanged) && !uiState.loading && window.DcarelaFirebase?.getCurrentUser?.()) {
        loadInbox(false);
      }
      if (d.dayOnly || d.subViewOnly) {
        renderInboxStrip();
        return;
      }
      scheduleSync();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && uiState.activeModal) closeModal();
    });
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', (ev) => {
        if (ev.data?.type === 'DCARELA_PUSH_OPEN' && ev.data.url) handleDeepLink(ev.data.url);
      });
    }
    const appNode = document.getElementById('app');
    if (appNode && typeof MutationObserver === 'function') {
      let timer = null;
      const obs = new MutationObserver((mutations) => {
        if (Date.now() - lastRenderedAt < 100) return;
        const hasMainOrShell = mutations.some((m) =>
          [...(m.addedNodes || []), ...(m.removedNodes || [])].some((n) => n?.nodeType === 1 && !n.classList?.contains('overlay'))
        );
        if (!hasMainOrShell) return;
        clearTimeout(timer);
        timer = setTimeout(scheduleSync, 40);
      });
      obs.observe(appNode, { childList: true });
    }
  }

  await loadInbox(false);
  scheduleSync();
  handleDeepLink(location.href);
}

window.DcarelaInboxFiscal = {
  init,
  loadInbox,
  openModal,
  applyPalette,
  getEcosystemSummary,
  fmtMoney,
  computeDopCentavos,
  normalizeClientCurrency,
  normalizeInbox,
  getState: () => uiState
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
