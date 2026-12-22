/* Movimiento y DOM del sistema «Bloom Negro» (reorganizacion/DISENO-ESTETICO.md §2.5, §3, §4).
   Módulo ES sin dependencias. Solo anima transform y opacity (más un desenfoque breve en los primeros bloques).
   Todo respeta prefers-reduced-motion. Contrato de clases y atributos: reorganizacion/MOVIMIENTO-DOM.md. */

const hayDom = typeof document !== 'undefined' && typeof window !== 'undefined';
const consultaReducir = hayDom && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
export const reducir = () => Boolean(consultaReducir && consultaReducir.matches);

/* ------------------------------------------------------------------ Resortes reales (CSS linear()) */
// Integra un resorte amortiguado y devuelve la curva linear(...) más el sobrepaso máximo (0.02 = 2 %).
export function curvaResorte(rigidez, amortiguacion, masa = 1) {
  const puntos = [];
  const dt = 1 / 60;
  let x = 0, v = 0, i = 0, quieto = 0, maximo = 0;
  while (i < 240) {
    const f = -rigidez * (x - 1) - amortiguacion * v;
    v += (f / masa) * dt; x += v * dt; i++;
    if (x > maximo) maximo = x;
    if (i % 2 === 0) puntos.push(Number(x.toFixed(4)));
    if (Math.abs(x - 1) < .0008 && Math.abs(v) < .004) { if (++quieto > 4) break; } else quieto = 0;
  }
  puntos.push(1);
  return { css: `linear(0,${puntos.join(',')})`, sobrepaso: Math.max(0, maximo - 1) };
}
// Parámetros elegidos para cumplir los sobrepasos de la especificación §4.1 (--spring ≈2 %, --spring-soft ≈9 %).
const RESORTES = { '--spring': [210, 22, 1], '--spring-soft': [170, 16, 1], '--spring-sheet': [220, 20, 1] };
const RESPALDO = {
  '--spring': 'cubic-bezier(.22,1.28,.36,1)',
  '--spring-soft': 'cubic-bezier(.2,1.12,.3,1)',
  '--spring-sheet': 'cubic-bezier(.2,1.04,.3,1)',
};
const resortesActivos = {};
export function iniciarResortes() {
  if (!hayDom) return;
  const raiz = document.documentElement;
  const soporta = typeof CSS !== 'undefined' && CSS.supports && CSS.supports('transition-timing-function', 'linear(0,1)');
  for (const [nombre, [k, c, m]] of Object.entries(RESORTES)) {
    if (soporta) { const { css } = curvaResorte(k, c, m); resortesActivos[nombre] = css; raiz.style.setProperty(nombre, css); }
    else resortesActivos[nombre] = RESPALDO[nombre];
  }
}
const resorte = nombre => resortesActivos[nombre] || RESPALDO[nombre];
const EASE_OUT = 'cubic-bezier(.16,1,.3,1)';
const EASE_IN = 'cubic-bezier(.5,0,.75,0)';

/* ------------------------------------------------------------------ Funciones puras (sin DOM; probadas en movimiento.test.mjs) */
// Duraciones del catálogo (ms). Banda 160-420 ms; el resorte de la hoja asienta visualmente antes de su cola.
export const DUR = Object.freeze({ rapida: 160, base: 280, entrada: 420, hoja: 460, hojaSalida: 280, toast: 420, toastSalida: 200 });
export const ORDEN_TABS = Object.freeze(['home', 'finance', 'debts', 'facturador', 'more']);
// -1 = la pantalla nueva está a la izquierda de la actual (regreso), 1 = a la derecha, 0 = misma o desconocida.
export function direccionPantalla(de, a, orden = ORDEN_TABS) {
  const i = orden.indexOf(de), j = orden.indexOf(a);
  if (i < 0 || j < 0 || i === j) return 0;
  return j > i ? 1 : -1;
}
// Retardo de la entrada escalonada (§4.4): base + 55 ms por bloque, con tope en el bloque 8. Idéntico al calc() de sistema.css.
export function retardoEscalonado(i, { base = 40, paso = 55, tope = 8 } = {}) {
  const n = Number.isFinite(i) ? Math.max(0, Math.min(tope, Math.floor(i))) : 0;
  return Math.round(base + n * paso);
}
// Filas de lista: arrancan después de su tarjeta y avanzan más rápido que los bloques.
export function retardoFila(i, { base = 150, paso = 34, tope = 9 } = {}) { return retardoEscalonado(i, { base, paso, tope }); }
// Autoajuste del numeral héroe (§4.3): tamaño siguiente para que `ancho` quepa en `disp`. Devuelve el mismo `fs` si ya cabe.
export function tamanoNumeral(fs, ancho, disp, { min = 52, intento = 0 } = {}) {
  if (!(disp > 0) || !(ancho > 0) || ancho <= disp + .5) return fs;
  return Math.max(min, Math.floor(fs * disp / ancho) - (intento ? 1 : 0));
}
// Ajuste completo sobre una función de medida: mide(fs) → ancho. Máx. 3 pasadas, mismo resultado que ajustarUno().
export function ajusteNumeral(mide, disp, { max = 88, min = 52 } = {}) {
  let fs = max;
  for (let i = 0; i < 3; i++) {
    const sig = tamanoNumeral(fs, mide(fs), disp, { min, intento: i });
    if (sig === fs) break;
    fs = sig;
    if (fs === min) break;
  }
  return fs;
}
// Clasifica un aviso para el toast: 'error' (validación o fallo), 'ok' (guardado) o '' (informativo).
const RE_ERROR = /^(introduzca|seleccione|escriba|elija|indica|indique|el [^.]* no puede|no se pudo|no se guard[oó]|no hay (otra|ning)|su cuenta no|tu cuenta no|solo se|desde aquí|ese compromiso|este compromiso ya|la descarga requiere|anulaci[oó]n pausada|revise)/i;
const RE_OK = /(guardad[oa]|elimin(ado|ada)|verificado|descargado|confirmad[oa]|registrad[oa]|aplicad[oa]|desactivada|operaci[oó]n confirmada)/i;
export function tonoAviso(msg) {
  const t = String(msg ?? '').trim();
  if (!t || /^vista previa/i.test(t)) return '';
  if (RE_ERROR.test(t)) return 'error';
  if (RE_OK.test(t)) return 'ok';
  return '';
}
// Qué campo señalar según el texto del error de validación.
export function claveCampoError(msg) {
  const t = String(msg ?? '').toLowerCase();
  if (/monto|importe|l[ií]mite|saldo/.test(t)) return 'monto';
  if (/cuenta/.test(t)) return 'cuenta';
  if (/fecha|inicio|d[ií]as de corte/.test(t)) return 'fecha';
  if (/nombre|motivo|evidencia|concepto/.test(t)) return 'texto';
  return '';
}

/* ------------------------------------------------------------------ Dinero: separar centavos */
// «−RD$ 1,284,615.40» → { signo:'−', moneda:'RD$', entero:'1,284,615', centavos:'.40' }. null si no es dinero con formato.
export function partirDinero(texto) {
  const m = /^([+\u2212-]?\s*)([^\d\s+\u2212-]+\s?)?([\d,]+)(\.\d{2})?$/.exec(String(texto ?? '').trim());
  if (!m) return null;
  return { signo: (m[1] || '').trim(), moneda: (m[2] || '').trim(), entero: m[3], centavos: m[4] || '' };
}
const cortarCentavos = t => { const m = /^(.*\d)(\.\d{2})$/.exec(String(t ?? '')); return m ? [m[1], m[2]] : [String(t ?? ''), '']; };
const nodoTexto = el => { const t = document.createTextNode(''); el.appendChild(t); return t; };

// Contador estándar: [texto][span.cents]. animateCountUps escribe con el.dcSplit(texto) y no destruye el span.
function prepararContador(el) {
  if (el.dataset.countSplit === 'numeral') return prepararNumeral(el);
  if (el.dcSplit && el._tn && el._tn.parentNode === el && el._cn && el._cn.parentNode === el) return;
  const actual = el.textContent;
  el.textContent = '';
  const tn = document.createTextNode('');
  const cn = document.createElement('span');
  cn.className = 'cents';
  const ct = nodoTexto(cn);
  el.append(tn, cn);
  el._tn = tn; el._cn = cn;
  el.style.whiteSpace = 'nowrap';
  el.dcSplit = t => { const [a, b] = cortarCentavos(t); if (tn.nodeValue !== a) tn.nodeValue = a; if (ct.nodeValue !== b) ct.nodeValue = b; };
  el.dcSplit(actual);
}

// Numeral héroe: .numeral > .cur + .big[.sz sizer oculto + .v valor animado] + .cents. El sizer fija el ancho FINAL.
function prepararNumeral(big) {
  const numeral = big.closest('.numeral');
  const centsEl = numeral && numeral.querySelector(':scope > .cents');
  if (!numeral || !centsEl) return;
  if (big.dcSplit && big._v && big._v.parentNode === big && big._sz && big._sz.parentNode === big) return;
  const actual = big.textContent;
  const fin = partirDinero(big.dataset.countFinal || actual);
  const sz = document.createElement('span'); sz.className = 'sz'; sz.setAttribute('aria-hidden', 'true');
  sz.style.cssText = 'grid-area:1/1;visibility:hidden';
  sz.textContent = fin ? `${fin.signo}${fin.entero}` : (big.dataset.countFinal || actual);
  const v = document.createElement('span'); v.className = 'v'; v.setAttribute('aria-hidden', 'true');
  v.style.cssText = 'grid-area:1/1;justify-self:start';
  const vt = nodoTexto(v);
  big.style.display = 'inline-grid';
  big.textContent = '';
  big.append(sz, v);
  let ct = centsEl.firstChild && centsEl.firstChild.nodeType === 3 ? centsEl.firstChild : null;
  if (!ct) { centsEl.textContent = ''; ct = nodoTexto(centsEl); }
  big._sz = sz; big._v = v;
  big.dcSplit = t => {
    const p = partirDinero(t);
    const a = p ? `${p.signo}${p.entero}` : String(t ?? '');
    const b = p ? p.centavos : '';
    if (vt.nodeValue !== a) vt.nodeValue = a;
    if (ct.nodeValue !== b) ct.nodeValue = b;
  };
  big.dcSplit(actual);
}

const RE_DINERO = /^(\s*[+\u2212-]?\s*(?:RD\$|US\$|[A-Z]{3}\s?)?\s*[\d,]+)(\.\d{2})\s*$/;
const EXCLUIR_DINERO = 'script,style,textarea,select,option,input,.cents,.numeral,.dc-count,.input-amount,.sr-only,[data-sin-centavos]';
// Importe dentro de una frase («Contado RD$10,070.00 · Suma»): también lleva los centavos atenuados.
const RE_DINERO_FRASE = /(?:RD\$|US\$)[\d,]+\.\d{2}(?!\d)/g;
// Importes estáticos (sin conteo): atenúa los centavos con <span class="cents">. Idempotente.
export function centavosEstaticos(raiz) {
  if (!hayDom || !raiz) return 0;
  const pendientes = [];
  const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      const v = n.nodeValue;
      if (!v || v.length < 4 || v.length > 160) return NodeFilter.FILTER_REJECT;
      const completo = v.length <= 40 && /\.\d\d\s*$/.test(v) && RE_DINERO.test(v);
      if (!completo && !(v.includes('$') && new RegExp(RE_DINERO_FRASE.source).test(v))) return NodeFilter.FILTER_REJECT;
      const p = n.parentElement;
      // El fantasma de la pantalla saliente (.page-exit) es un clon ya procesado: no se reescribe.
      if (!p || p.closest(EXCLUIR_DINERO) || p.closest('.page-exit')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  for (let n = w.nextNode(); n; n = w.nextNode()) pendientes.push(n);
  const envolver = (entero, cent, frase = false) => {
    const span = document.createElement('span');
    span.className = 'cents';
    span.textContent = cent;
    // Envoltorio sin cortes de línea: «RD$5,540» y «.00» nunca quedan en renglones distintos.
    const caja = document.createElement('span');
    caja.className = frase ? 'money money--frase' : 'money';
    caja.style.whiteSpace = 'nowrap';
    caja.append(document.createTextNode(entero), span);
    return caja;
  };
  for (const n of pendientes) {
    const m = RE_DINERO.exec(n.nodeValue);
    if (m) {
      const caja = envolver('', m[2]);
      const cents = caja.lastChild;
      caja.textContent = '';
      n.before(caja);
      n.nodeValue = m[1];
      caja.append(n, cents);
      continue;
    }
    // En contenedores flex/grid cada trozo de texto sería un elemento aparte (con separación): se deja tal cual.
    const disp = n.parentElement ? getComputedStyle(n.parentElement).display : '';
    if (/flex|grid/.test(disp)) continue;
    const texto = n.nodeValue;
    const frag = document.createDocumentFragment();
    let ultimo = 0;
    for (const f of texto.matchAll(RE_DINERO_FRASE)) {
      if (f.index > ultimo) frag.append(texto.slice(ultimo, f.index));
      frag.append(envolver(f[0].slice(0, -3), f[0].slice(-3), true));
      ultimo = f.index + f[0].length;
    }
    if (ultimo < texto.length) frag.append(texto.slice(ultimo));
    n.replaceWith(frag);
  }
  return pendientes.length;
}
export function procesarDinero(raiz = document.body) {
  if (!hayDom || !raiz) return;
  // El clon de la pantalla saliente no tiene las propiedades JS (dcSplit, _v, _sz): reconstruirlo duplicaría la cifra.
  raiz.querySelectorAll('.dc-count[data-count-kind="money"]').forEach(el => { if (!el.closest('.page-exit')) prepararContador(el); });
  centavosEstaticos(raiz);
}

/* ------------------------------------------------------------------ Autoajuste del numeral héroe */
const observados = new WeakSet();
let ro = null;
let fitPend = false;
function ajustarUno(n) {
  const padre = n.parentElement;
  if (!padre) return;
  const max = Number(n.dataset.fsMax) || 88;
  const min = Number(n.dataset.fsMin) || 52;
  const cs = getComputedStyle(padre);
  const disp = padre.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
  if (disp <= 0) return;
  const ancho = () => {
    let a = Infinity, b = -Infinity;
    for (const c of n.children) {
      if (getComputedStyle(c).position === 'absolute') continue;
      const r = c.getBoundingClientRect();
      if (r.left < a) a = r.left;
      if (r.right > b) b = r.right;
    }
    return b > a ? b - a : 0;
  };
  let fs = max;
  n.style.setProperty('--hero-fs', `${fs}px`);
  for (let i = 0; i < 3; i++) {
    const siguiente = tamanoNumeral(fs, ancho(), disp, { min, intento: i });
    if (siguiente === fs) break;
    fs = siguiente;
    n.style.setProperty('--hero-fs', `${fs}px`);
    if (fs === min) break;
  }
  n.dataset.fs = String(fs);
}
export function ajustarNumerales(raiz = document) {
  if (!hayDom) return;
  const lista = raiz.querySelectorAll ? [...raiz.querySelectorAll('.numeral[data-fs-max]')].filter(n => !n.closest('.page-exit')) : [];
  if (raiz.matches && raiz.matches('.numeral[data-fs-max]')) lista.push(raiz);
  for (const n of lista) {
    ajustarUno(n);
    if (!observados.has(n) && typeof ResizeObserver !== 'undefined' && n.parentElement) {
      observados.add(n);
      ro ||= new ResizeObserver(entradas => {
        if (fitPend) return;
        fitPend = true;
        requestAnimationFrame(() => { fitPend = false; for (const e of entradas) { const num = e.target.querySelector(':scope > .numeral[data-fs-max]'); if (num && num.isConnected) ajustarUno(num); } });
      });
      ro.observe(n.parentElement);
    }
  }
}

/* ------------------------------------------------------------------ Entrada escalonada (§4.4) */
let riseCss = null;   // ¿sistema.css define «rise»? Se comprueba una sola vez.
export function entrada(raiz, { soloDia = false, retardoBase = 40 } = {}) {
  if (!hayDom || !raiz || reducir() || typeof raiz.querySelectorAll !== 'function') return 0;
  const main = raiz.matches && raiz.matches('main.page') ? raiz : (raiz.querySelector && raiz.querySelector(':scope > main.page, main.page')) || raiz;
  let bloques;
  if (soloDia) bloques = [...main.querySelectorAll('.triple-summary, .finance-day-movements, .finance-cal-movements, .calendar-card ~ .card')];
  else bloques = [...main.children];
  bloques = bloques.filter(el => el.nodeType === 1 && !el.hidden && !['SCRIPT', 'STYLE'].includes(el.tagName) && el.dataset.movEntro !== '1' && !el.matches('.v3526-eco-tabs,.v3526-seg-tabs,.segment-wrap'));  // las barras de pestañas no se re-animan: solo su contenido
  // Primero se escribe todo y después se lee una sola vez: leer el estilo calculado dentro del bucle obligaba a recalcular estilos
  // de toda la pantalla recién dibujada tras cada bloque (≈ 8 recalculos por navegación).
  const marcados = [];
  for (const el of bloques) {
    if (marcados.length >= 8) break;
    if (typeof el.animate !== 'function') continue;
    el.dataset.movEntro = '1';
    // Contrato con sistema.css (§4.4): [data-rise] + --i activan la animación CSS «rise». Si la hoja no la define, se anima con WAAPI.
    el.style.setProperty('--i', String(marcados.length));
    el.dataset.rise = '';
    marcados.push(el);
  }
  if (marcados.length && riseCss === null) { const c = getComputedStyle(marcados[0]).animationName; riseCss = !!c && c !== 'none'; }
  if (riseCss === false) {
    marcados.forEach((el, i) => el.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }],
      { duration: DUR.entrada, delay: retardoEscalonado(i, { base: retardoBase }), easing: EASE_OUT, fill: 'backwards' }));
  }
  const n = marcados.length;
  return n;
}
// Campos de la hoja en cascada: 160 ms + 45 ms por campo, solo opacity/transform.
function cascadaHoja(sh) {
  if (reducir()) return;
  const hijos = [...sh.children].filter(c => !c.matches('.sheet-grab,.sheet-header,.sheet-foot')).slice(0, 8);
  hijos.forEach((el, i) => {
    if (typeof el.animate !== 'function') return;
    el.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }],
      { duration: DUR.entrada, delay: 120 + i * 40, easing: EASE_OUT, fill: 'backwards' });
  });
}

/* ------------------------------------------------------------------ Nav: lozenge que se desliza */
export function sincronizarNav() {
  if (!hayDom) return;
  const nav = document.querySelector('.bottom-nav');
  if (!nav) return;
  if (!nav.querySelector(':scope > .nav-glow')) {
    const g = document.createElement('span');
    g.className = 'nav-glow';
    g.setAttribute('aria-hidden', 'true');
    nav.prepend(g);
  }
  const items = [...nav.querySelectorAll(':scope > .tab-button')];
  const idx = items.findIndex(b => b.classList.contains('is-active') || b.getAttribute('aria-current') === 'page');
  if (idx >= 0 && nav.style.getPropertyValue('--idx') !== String(idx)) nav.style.setProperty('--idx', String(idx));
}

/* ------------------------------------------------------------------ Segmented con thumb deslizante */
const SEG_SEL = '.segmented,.mini-switch,.sheet-tabs,.v3526-seg-tabs,.v3526-eco-tabs';
const SEG_ACTIVO = 'button.active,button.is-active,button[aria-pressed="true"],button[aria-selected="true"],[role="tab"][aria-selected="true"]';
const memoriaThumb = new Map();
export function sincronizarSegmentados(raiz = document) {
  if (!hayDom) return;
  const vista = document.documentElement.dataset.activeView || '';
  const reciente = performance.now() - ultimaInteraccion < 900 && !reducir();
  const contados = new Map();
  for (const seg of raiz.querySelectorAll(SEG_SEL)) {
    if (seg.closest('.page-exit')) continue;
    const base = `${vista}|${seg.className.split(' ')[0]}|${seg.getAttribute('aria-label') || ''}`;
    const idx = contados.get(base) || 0; contados.set(base, idx + 1);
    const clave = `${base}|${idx}`;
    let th = seg.querySelector(':scope > .seg-thumb');
    const nuevo = !th;
    if (nuevo) { th = document.createElement('span'); th.className = 'seg-thumb'; th.setAttribute('aria-hidden', 'true'); th.style.transition = 'none'; seg.prepend(th); seg.classList.add('has-thumb'); }
    const on = seg.querySelector(SEG_ACTIVO);
    if (!on || !on.offsetWidth) { th.style.setProperty('--w', '0px'); if (nuevo) th.style.transition = ''; continue; }
    const w = on.offsetWidth, x = on.offsetLeft - (parseFloat(getComputedStyle(seg).paddingLeft) || 0);
    const previo = memoriaThumb.get(clave);
    let desdeMemoria = false;
    if (nuevo && reciente && previo && (previo.x !== x || previo.w !== w)) {
      // El segmento se volvió a dibujar: el pulgar nace donde estaba el anterior y se desliza al nuevo lugar.
      th.style.setProperty('--w', `${previo.w}px`); th.style.setProperty('--x', `${previo.x}px`);
      void th.offsetWidth; th.style.transition = ''; desdeMemoria = true;
    }
    th.style.setProperty('--w', `${w}px`);
    th.style.setProperty('--x', `${x}px`);
    if (nuevo && !desdeMemoria) requestAnimationFrame(() => { th.style.transition = ''; });   // nace en su sitio, sin deslizarse desde cero
    memoriaThumb.set(clave, { x, w });
  }
}

/* ------------------------------------------------------------------ Tiras con scroll horizontal: desvanecido por el lado con más opciones */
const FADE_SEL = '.v3526-eco-tabs,.search-chips,.sheet-tabs';
function marcarFade(el) {
  const max = el.scrollWidth - el.clientWidth;
  let v = '';
  if (max > 2) v = el.scrollLeft > 2 ? (el.scrollLeft < max - 2 ? 'lr' : 'l') : 'r';
  if (v) { if (el.dataset.fade !== v) el.dataset.fade = v; } else if (el.hasAttribute('data-fade')) el.removeAttribute('data-fade');
}
export function sincronizarFades(raiz = document) {
  if (!hayDom) return;
  for (const el of raiz.querySelectorAll(FADE_SEL)) marcarFade(el);
}

/* ------------------------------------------------------------------ Luz que sigue al puntero/dedo (§2.5) */
function iniciarLuz() {
  const SEL = '.card, .metric-grid, .v3526-cut-action-card';
  const hover = window.matchMedia && window.matchMedia('(hover:hover)').matches;
  let activa = null, px = 0, py = 0, pendiente = false, desplazando = false, tDesp = 0, tApaga = 0;
  const pinta = () => {
    pendiente = false;
    if (!activa || desplazando || !activa.isConnected) return;
    const r = activa.getBoundingClientRect();
    activa.style.setProperty('--mx', `${Math.round(px - r.left)}px`);
    activa.style.setProperty('--my', `${Math.round(py - r.top)}px`);
  };
  const programa = () => { if (!pendiente) { pendiente = true; requestAnimationFrame(pinta); } };
  const apaga = el => { if (!el) return; el.classList.remove('is-lit'); if (activa === el) activa = null; };
  const enciende = (el, e) => {
    clearTimeout(tApaga);
    if (activa && activa !== el) apaga(activa);
    activa = el; px = e.clientX; py = e.clientY;
    el.classList.add('is-lit');
    programa();
  };
  document.addEventListener('pointerdown', e => {
    if (desplazando || (e.pointerType === 'mouse' && !hover)) return;
    const c = e.target.closest && e.target.closest(SEL);
    if (c) enciende(c, e);
  }, { passive: true });
  document.addEventListener('pointermove', e => {
    if (desplazando) return;
    if (e.pointerType === 'mouse') {
      if (!hover) return;
      const c = e.target.closest && e.target.closest(SEL);
      if (c !== activa) { if (activa) apaga(activa); if (c) enciende(c, e); }
      else if (c) { px = e.clientX; py = e.clientY; programa(); }
    } else if (activa) { px = e.clientX; py = e.clientY; programa(); }
  }, { passive: true });
  const suelta = e => { if (e.pointerType !== 'mouse' && activa) { const a = activa; clearTimeout(tApaga); tApaga = setTimeout(() => apaga(a), 260); } };
  document.addEventListener('pointerup', suelta, { passive: true });
  document.addEventListener('pointercancel', e => { if (activa) apaga(activa); void e; }, { passive: true });
  document.documentElement.addEventListener('mouseleave', () => apaga(activa), { passive: true });
  window.addEventListener('scroll', () => {
    desplazando = true; if (activa) apaga(activa);
    clearTimeout(tDesp); tDesp = setTimeout(() => { desplazando = false; }, 140);
  }, { passive: true, capture: true });
}

/* ------------------------------------------------------------------ Trazo global de las superficies, plan B (iOS ignora background-attachment:fixed)
   El CSS pinta el trazo con una capa border-box anclada a la pantalla (fixed). Donde fixed no existe (iPhone/iPad) se activa
   html[data-trazo="js"] y este listener escribe background-position (posición de la superficie en pantalla, negativa) solo mientras hay scroll o
   cambio de tamaño, con requestAnimationFrame y sin leer layout en el scroll: las posiciones absolutas se miden una vez por render. */
const SUPERFICIES = '.card,.metric-grid,.v3526-card,.v3526-cut-action-card,.v3526-cons-card,.v3526-cut-sum-banner,.books-card,.triple-summary,.calendar-card,.period-card,.range-banner,.custom-range-panel,.donut-panel,.flow-panel,.category-panel,.signals-panel,.account-chart-panel,.search-form-card,.login-screen,.v3526-login-card,.finance-filter,.cut-files-picker,.empty,.round-button,.route-back,.year-step-btn,.daily-calendar';
export function necesitaTrazoJs() {
  if (!hayDom) return false;
  const ua = navigator.userAgent || '';
  const ios = /iP(hone|ad|od)/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return ios || /[?&]trazo=js\b/.test(location.search);
}
function iniciarTrazo() {
  if (!necesitaTrazoJs()) return;
  const raiz = document.documentElement;
  raiz.dataset.trazo = 'js';
  let medidas = [], programado = false, midiendo = false, tMide = 0;
  const mide = () => {
    midiendo = false;
    const sy = window.scrollY || 0, sx = window.scrollX || 0;
    medidas = [];
    for (const el of document.querySelectorAll(SUPERFICIES)) {
      if (el.closest('.sheet,.overlay,.v3526-modal-sheet,.page-exit')) continue;     // las hojas llevan su propio fondo
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      medidas.push({ el, x: r.left + sx, y: r.top + sy, h: r.height, bx: null, by: null });
    }
    pinta();
  };
  const pinta = () => {
    programado = false;
    const sy = window.scrollY || 0, sx = window.scrollX || 0, vh = window.innerHeight;
    for (const m of medidas) {
      const top = m.y - sy;
      if (top > vh * 2 || top + m.h < -vh) continue;                       // lejos de la pantalla: no se toca
      const bx = Math.round(-(m.x - sx)), by = Math.round(-top);
      if (bx !== m.bx || by !== m.by) { m.el.style.backgroundPosition = `0 0, 0 0, ${bx}px ${by}px`; m.bx = bx; m.by = by; }
    }
  };
  const programaPinta = () => { if (!programado) { programado = true; requestAnimationFrame(pinta); } };
  const programaMide = (ms = 60) => { clearTimeout(tMide); tMide = setTimeout(() => { if (!midiendo) { midiendo = true; requestAnimationFrame(mide); } }, ms); };
  window.addEventListener('scroll', programaPinta, { passive: true });
  window.addEventListener('resize', () => programaMide(80), { passive: true });
  window.addEventListener('dcarela:finanzas-rendered', () => { programaMide(40); programaMide(900); });
  window.addEventListener('load', () => programaMide(120));
  // las entradas escalonadas (rise) mueven las tarjetas 18 px: se vuelve a medir cuando termina cada animación para no congelar un desfase
  document.addEventListener('animationend', e => { if (e.target.closest && e.target.closest('.page')) programaMide(30); }, true);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => programaMide(0));
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => programaMide(80)).observe(document.body);
  if (typeof MutationObserver !== 'undefined') new MutationObserver(() => programaMide(160)).observe(document.body, { childList: true, subtree: true });
  programaMide(0);
}

/* ------------------------------------------------------------------ Sin emojis decorativos (los datos del servidor a veces los traen) */
const RE_EMOJI = /[\u{1F000}-\u{1FAFF}\u2600-\u26FF\u2705\u2728\u274C\u274E\u2753-\u2755\u2757\u2764\u2B50\u2B55\uFE0F\u200D]/gu;
const RE_EMOJI_PRUEBA = /[\u{1F000}-\u{1FAFF}\u2600-\u26FF\u2705\u2728\u274C\u274E\u2753-\u2755\u2757\u2764\u2B50\u2B55]/u;
export function limpiarEmojis(raiz = document.body) {
  if (!hayDom || !raiz) return;
  const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT, {
    acceptNode: n => (RE_EMOJI_PRUEBA.test(n.nodeValue) && n.parentElement && !n.parentElement.closest('input,textarea,select,script,style,[data-sin-limpiar]')) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT,
  });
  const nodos = [];
  while (w.nextNode()) nodos.push(w.currentNode);
  for (const n of nodos) {
    const limpio = n.nodeValue.replace(RE_EMOJI, '').replace(/^\s{2,}/, ' ');
    if (limpio !== n.nodeValue) n.nodeValue = limpio;
  }
}

/* ------------------------------------------------------------------ FAB que se aparta al leer (no tapa importes al desplazar) */
function iniciarFab() {
  let ultimo = window.scrollY || 0, programado = false;
  const evalua = () => {
    programado = false;
    const fab = document.querySelector('.fab');
    const y = window.scrollY || 0, d = y - ultimo;
    if (!fab) { ultimo = y; return; }
    const alFinal = y + window.innerHeight >= document.documentElement.scrollHeight - 160;
    if (d > 8 && y > 140 && !alFinal) { fab.style.animation = 'none'; fab.classList.add('is-away'); }
    else if (d < -8 || y <= 140 || alFinal) fab.classList.remove('is-away');
    if (Math.abs(d) > 8 || y <= 140) ultimo = y;
  };
  window.addEventListener('scroll', () => { if (!programado) { programado = true; requestAnimationFrame(evalua); } }, { passive: true });
  window.addEventListener('dcarela:finanzas-rendered', () => { ultimo = window.scrollY || 0; });
}

/* ------------------------------------------------------------------ Hoja modal: resorte, arrastre, foco, pie fijo (§3.13, §4.8) */
let modalActivo = null; // { overlay, origen, inertados }
const FOCO = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function abrirHoja(ov, sh, { cascada = true } = {}) {
  if (!hayDom || !ov || !sh || typeof sh.animate !== 'function') return;
  if (reducir()) {
    ov.style.animation = 'none';
    sh.style.animation = 'none';
    ov.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
    sh.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
    return;
  }
  // El resorte lo maneja este módulo: se apagan las animaciones CSS de respaldo de .overlay y .sheet.
  ov.style.animation = 'none';
  sh.style.animation = 'none';
  ov.animate([{ opacity: 0 }, { opacity: 1 }], { duration: DUR.entrada, easing: 'ease-out' });
  sh.style.willChange = 'transform';
  const a = sh.animate([{ transform: 'translateY(104%)' }, { transform: 'translateY(0)' }], { duration: DUR.hoja, easing: resorte('--spring-sheet') });
  const libera = () => { sh.style.willChange = ''; };
  a.finished.then(libera, libera);
  if (cascada) cascadaHoja(sh);
}
// Devuelve una promesa que se resuelve al terminar la salida (320 ms). Desde la posición del arrastre si la hubo.
export function cerrarHoja(ov, sh) {
  if (!hayDom || !ov || !sh || typeof sh.animate !== 'function') return Promise.resolve(false);
  const y0 = sh._dragY || 0;
  sh._dragY = 0;
  if (reducir()) {
    const a = ov.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' });
    sh.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' });
    return a.finished.then(() => true, () => false);
  }
  ov.animate([{ opacity: 1 }, { opacity: 0 }], { duration: DUR.hojaSalida, easing: EASE_IN, fill: 'forwards' });
  sh.style.transform = '';
  sh.style.willChange = 'transform';
  const a = sh.animate([{ transform: `translateY(${y0}px)` }, { transform: 'translateY(104%)' }], { duration: DUR.hojaSalida, easing: EASE_IN, fill: 'forwards' });
  return a.finished.then(() => true, () => false);
}

function prepararHoja(sh) {
  if (sh.dataset.movHoja === '1') return;
  sh.dataset.movHoja = '1';
  // Pie fijo (sticky): Cancelar + la acción principal cuando esta es el último bloque de la hoja.
  const ultimo = sh.lastElementChild;
  if (ultimo && ultimo.matches('button.primary-btn') && !sh.querySelector(':scope > .sheet-foot')) {
    const pie = document.createElement('div');
    pie.className = 'sheet-foot';
    const cancelar = document.createElement('button');
    cancelar.type = 'button';
    cancelar.className = 'secondary-btn sheet-cancel';
    cancelar.dataset.do = 'close';
    cancelar.textContent = 'Cancelar';
    ultimo.style.margin = '';
    ultimo.before(pie);
    pie.append(cancelar, ultimo);
  }
  const h2 = sh.querySelector('.sheet-header h2');
  if (h2) { h2.id ||= `sheet-titulo-${Math.random().toString(36).slice(2, 8)}`; sh.setAttribute('aria-labelledby', h2.id); }
}

function arrastreHoja(ov, sh) {
  if (sh._arrastre) return;
  sh._arrastre = true;
  const zona = [...sh.querySelectorAll(':scope > .sheet-grab, :scope > .sheet-header')];
  let y0 = 0, t0 = 0, dy = 0, id = null, activo = false;
  for (const z of zona) z.style.touchAction = 'none';
  const baja = e => {
    if (e.button > 0 || (e.target.closest && e.target.closest('button,a,input,select,textarea'))) return;
    id = e.pointerId; y0 = e.clientY; t0 = performance.now(); dy = 0; activo = true;
    try { e.currentTarget.setPointerCapture(id); } catch { /* sin captura */ }
    sh.style.transition = 'none';
  };
  const mueve = e => {
    if (!activo || e.pointerId !== id) return;
    dy = Math.max(0, e.clientY - y0);
    sh.style.transform = `translateY(${dy}px)`;
    const ovAlfa = Math.max(.25, 1 - dy / 600);
    ov.style.setProperty('--scrim-a', String(ovAlfa));
  };
  const sube = e => {
    if (!activo || e.pointerId !== id) return;
    activo = false;
    const vel = dy / Math.max(1, performance.now() - t0);
    sh.style.transition = '';
    if (dy > 120 || vel > .6) {
      sh._dragY = dy;
      sh.style.transform = '';
      const x = sh.querySelector('[data-do="close"], #v3526CloseModalBtn');
      if (x) x.click();
    } else {
      sh.style.transform = '';
      if (dy > 0 && !reducir() && sh.animate) sh.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }], { duration: DUR.hoja, easing: resorte('--spring-sheet') });
    }
    dy = 0;
  };
  for (const z of zona) {
    z.addEventListener('pointerdown', baja);
    z.addEventListener('pointermove', mueve);
    z.addEventListener('pointerup', sube);
    z.addEventListener('pointercancel', sube);
  }
}

// Foco atrapado, fondo inert, retorno del foco al origen. Se llama al montar cualquier overlay con hoja.
export function activarModal(ov, { inertar = [] } = {}) {
  if (!hayDom || !ov) return;
  if (modalActivo && modalActivo.overlay === ov) return;
  // Re-render en sitio del mismo overlay (outerHTML): se conserva el origen del foco y el inert.
  if (modalActivo && !modalActivo.overlay.isConnected) { modalActivo.overlay = ov; return; }
  if (modalActivo) liberarModal();
  const origen = document.activeElement && document.activeElement !== document.body && !ov.contains(document.activeElement) ? document.activeElement : null;
  const inertados = [];
  for (const el of inertar) if (el && !el.inert) { el.inert = true; inertados.push(el); }
  modalActivo = { overlay: ov, origen, inertados };
}
export function liberarModal() {
  if (!modalActivo) return;
  const { origen, inertados } = modalActivo;
  modalActivo = null;
  for (const el of inertados) el.inert = false;
  if (origen && origen.isConnected && typeof origen.focus === 'function') { try { origen.focus({ preventScroll: true }); } catch { /* sin foco */ } }
}
function atrapaTab(e) {
  if (e.key !== 'Tab' || !modalActivo) return;
  const ov = modalActivo.overlay;
  if (!ov.isConnected) return;
  const f = [...ov.querySelectorAll(FOCO)].filter(el => el.offsetParent !== null || el === document.activeElement);
  if (!f.length) return;
  const a = f[0], z = f[f.length - 1];
  if (!ov.contains(document.activeElement)) { e.preventDefault(); a.focus(); }
  else if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
  else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
}

// Prepara la hoja de #app (.overlay > .sheet): cuerpo con scroll, pie fijo, arrastre, foco e inert.
export function montarHoja(ov) {
  if (!hayDom || !ov) return;
  const sh = ov.querySelector('.sheet');
  if (!sh) return;
  prepararHoja(sh);
  arrastreHoja(ov, sh);
  activarModal(ov, { inertar: [document.querySelector('#app > .shell')] });
}

/* ------------------------------------------------------------------ Toast con resorte */
export function toastEntrada(panel) {
  if (!hayDom || !panel || typeof panel.animate !== 'function') return;
  panel.style.animation = 'none';
  if (reducir()) { panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 }); return; }
  panel.animate([{ opacity: 0, transform: 'translateY(18px) scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: DUR.toast, easing: resorte('--spring') });
  // tono «ok»: el check del toast aparece con un pequeño resorte (CSS .toast[data-tone="ok"]::before)
  const marca = panel.querySelector(':scope > .toast-mark');
  if (marca && typeof marca.animate === 'function') marca.animate([{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'scale(1)' }], { duration: DUR.entrada, delay: 120, easing: resorte('--spring-soft'), fill: 'backwards' });
}
export function toastSalida(panel) {
  if (!hayDom || !panel || typeof panel.animate !== 'function') return Promise.resolve(false);
  const a = panel.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: reducir() ? 'none' : 'translateY(10px) scale(.97)' }], { duration: reducir() ? 120 : DUR.toastSalida, easing: EASE_IN, fill: 'forwards' });
  return a.finished.then(() => true, () => false);
}

/* ------------------------------------------------------------------ Entrada de filas de lista (todas las pantallas) */
const SEL_FILAS = '.movement-row,.account-row,.setting-row,.recur-row,.pay-row,.facturador-sale,.category-bar-row,.signal-row,.period-card,.v3526-list-row,.budget-card,.card-row,.bank-row,.mail-row,.inv-row,.inv-trab';
// Cascada de las primeras filas visibles de cada lista (≤ 10): opacity + 8 px de translateY, 360 ms, 34 ms entre filas. Idempotente.
export function entradaFilas(raiz, { max = 10 } = {}) {
  if (!hayDom || !raiz || reducir() || typeof raiz.querySelectorAll !== 'function') return 0;
  const vh = window.innerHeight || 800;
  let n = 0;
  for (const el of raiz.querySelectorAll(SEL_FILAS)) {
    if (n >= max) break;
    if (el.hasAttribute('data-rise-row') || el.dataset.dcChoreo === '1' || (el.closest && el.closest('.dc-anim-row,[data-rise-row]'))) continue;
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > vh) continue;
    el.style.setProperty('--r', String(n));
    el.setAttribute('data-rise-row', '');
    n++;
  }
  return n;
}

/* ------------------------------------------------------------------ Navegación entre pantallas: dirección y salida */
let scrollPrevio = 0;
let navT = -1e9;
export const navReciente = (ms = 350) => hayDom && performance.now() - navT < ms;
// Marca el armazón con la dirección de la navegación (CSS: .shell[data-nav] > .page entra desde ese lado).
export function marcarNavegacion(shell, cambioPantalla, dir) {
  if (!hayDom || !shell) return;
  if (cambioPantalla) { navT = performance.now(); shell.dataset.nav = dir < 0 ? 'back' : 'fwd'; shell.dataset.navDir = dir < 0 ? '-1' : '1'; }
  else { delete shell.dataset.nav; delete shell.dataset.navDir; }
}
// Instantánea de la pantalla saliente: se anima a invisible 180 ms (opacity + translateX) mientras entra la nueva. No hay latencia: la
// navegación no espera. El clon es inerte (sin ids, sin acciones, sin conteos pendientes) y se retira al terminar.
export function salidaPantalla(viejo, dir) {
  if (!hayDom || reducir() || !viejo || !viejo.isConnected || typeof viejo.animate !== 'function') return null;
  document.querySelectorAll('.page-exit').forEach(n => n.remove());
  // La pantalla vieja ya puede llevar su animación de entrada (pg-in, que arranca a ±24 px): se mide sin ella, o el fantasma nace desplazado.
  // Es seguro: app.js reemplaza esta pantalla justo después.
  viejo.style.animation = 'none';
  const r = viejo.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  const desfase = scrollPrevio - (window.scrollY || 0);        // el scroll ya pudo reiniciarse a 0 antes del render
  const clon = viejo.cloneNode(true);
  clon.removeAttribute('id'); clon.removeAttribute('data-v3526-page');
  for (const n of clon.querySelectorAll('[id]')) n.removeAttribute('id');
  for (const n of clon.querySelectorAll('[data-count-target],[data-rise],[data-rise-row],[data-do],[data-mov-entro]')) {
    n.removeAttribute('data-count-target'); n.removeAttribute('data-rise'); n.removeAttribute('data-rise-row'); n.removeAttribute('data-do');
  }
  clon.style.cssText = 'margin:0;animation:none';
  const g = document.createElement('div');
  g.className = 'page-exit';
  g.setAttribute('aria-hidden', 'true');
  g.inert = true;
  g.style.cssText = `position:fixed;z-index:5;pointer-events:none;top:${Math.round(r.top - Math.max(0, desfase))}px;left:${Math.round(r.left)}px;width:${Math.round(r.width)}px;will-change:transform,opacity`;
  g.append(clon);
  (document.getElementById('app') || document.body).append(g);
  const sentido = dir < 0 ? 1 : -1;
  const a = g.animate([{ opacity: 1, transform: 'translate3d(0,0,0)' }, { opacity: 0, transform: `translate3d(${sentido * 22}px,0,0)` }], { duration: 180, easing: EASE_IN, fill: 'forwards' });
  const quita = () => g.remove();
  a.finished.then(quita, quita);
  return g;
}

/* ------------------------------------------------------------------ Estados que se re-dibujan: el cambio se anima desde el estado anterior */
// La app reemplaza el HTML al alternar un chip, un segmento o un interruptor: el elemento nuevo nace ya en su estado final y la transición CSS
// no corre. Aquí se recuerda el estado de la vista anterior y, al re-renderizar, se pinta primero el estado viejo (sin transición), se fuerza un
// único reflow por lote y se devuelve el nuevo: la transición de CSS (resorte) hace el resto. Solo se guarda mientras haya interacción reciente.
const ESTADO_SEL = '.chip,.segment,.mini-switch button,.sheet-tabs button,.v3526-seg-tabs button,.v3526-eco-tabs button,.finance-filter-menu button,.switch';
const MARCAS = ['active', 'is-active', 'selected', 'on'];
const ARIAS = ['aria-pressed', 'aria-checked', 'aria-selected'];
const memoriaEstado = new Map();
let ultimaInteraccion = 0;
export function claveEstado(el, vista, repetidos) {
  const d = el.dataset || {};
  const base = [vista, d.do || '', d.view || d.type || d.year || d.tab || d.kind || '', el.getAttribute('aria-label') || (el.textContent || '').trim().slice(0, 24)].join('|');
  const n = repetidos.get(base) || 0;
  repetidos.set(base, n + 1);
  return `${base}|${n}`;
}
const marcaEl = el => MARCAS.find(c => el.classList.contains(c)) || '';
const activoEl = el => Boolean(marcaEl(el)) || ARIAS.some(a => el.getAttribute(a) === 'true');
export function restaurarTransiciones(raiz = document) {
  if (!hayDom || !raiz || !raiz.querySelectorAll) return 0;
  const vista = document.documentElement.dataset.activeView || '';
  const repetidos = new Map();
  const ahora = new Map();
  const cambios = [];
  const reciente = performance.now() - ultimaInteraccion < 900 && !reducir();
  for (const el of raiz.querySelectorAll(ESTADO_SEL)) {
    if (el.closest('.page-exit')) continue;
    const k = claveEstado(el, vista, repetidos);
    const act = activoEl(el);
    const previo = memoriaEstado.get(k);
    ahora.set(k, { act, cls: marcaEl(el) || (previo && previo.cls) || '' });
    if (reciente && previo !== undefined && previo.act !== act) cambios.push({ el, previo: previo.act, cls: previo.cls });
  }
  memoriaEstado.clear();
  for (const [k, v] of ahora) memoriaEstado.set(k, v);
  if (!cambios.length) return 0;
  const nuevos = cambios.map(({ el }) => ({ c: el.className, a: ARIAS.map(n => el.getAttribute(n)) }));
  cambios.forEach(({ el, previo, cls }) => {
    el.style.transition = 'none';
    for (const c of MARCAS) el.classList.remove(c);
    if (previo) el.classList.add(cls || (el.classList.contains('switch') ? 'on' : 'active'));
    ARIAS.forEach(n => { if (el.hasAttribute(n)) el.setAttribute(n, previo ? 'true' : 'false'); });
  });
  void document.documentElement.offsetWidth;                    // un solo reflow para todo el lote
  cambios.forEach(({ el }, i) => {
    el.className = nuevos[i].c;
    ARIAS.forEach((n, j) => { if (nuevos[i].a[j] !== null) el.setAttribute(n, nuevos[i].a[j]); });
    el.style.transition = '';
  });
  return cambios.length;
}

/* ------------------------------------------------------------------ Validación: sacudida suave y campo señalado */
export function sacudir(el) {
  if (!hayDom || !el || typeof el.animate !== 'function' || reducir()) return null;
  const k = [0, -7, 6, -4, 2, 0].map(x => ({ transform: `translate3d(${x}px,0,0)` }));
  return el.animate(k, { duration: 380, easing: EASE_OUT });
}
function campoPorClave(clave, raiz) {
  const mapa = {
    monto: '.input-amount,input[name="amount"],input[name*="monto"],input[name="limit"],input[name="limite"],.field-control[inputmode="decimal"]',
    cuenta: 'select[name*="account"],select[name*="cuenta"],select[name="from"],select[name="to"]',
    fecha: 'input[type="date"],input[name*="fecha"],input[name*="day"]',
    texto: 'input[type="text"]:not([readonly]),textarea,.field-area',
  };
  const lista = mapa[clave];
  if (!lista) return null;
  const cand = [...raiz.querySelectorAll(lista)];
  return cand.find(e => e.matches('select') ? !e.value : !String(e.value ?? e.textContent ?? '').trim().replace(/^0([.,]00)?$/, '')) || cand[0] || null;
}
// Señala el campo del error (aria-invalid hasta que el usuario lo edite), lo sacude y lleva el foco; sin campo: sacude el botón principal.
export function senalarError(msg, raiz = document.querySelector('.overlay .sheet,#v3526ModalRoot .v3526-modal-sheet')) {
  if (!hayDom || !raiz) return null;
  const clave = claveCampoError(msg);
  const campo = clave ? campoPorClave(clave, raiz) : null;
  const objetivo = campo || raiz.querySelector('.sheet-foot .primary-btn,.primary-btn');
  if (!objetivo) return null;
  if (campo && !campo.matches('.input-amount')) {
    campo.setAttribute('aria-invalid', 'true');
    const limpia = () => { campo.removeAttribute('aria-invalid'); campo.removeEventListener('input', limpia); campo.removeEventListener('change', limpia); };
    campo.addEventListener('input', limpia); campo.addEventListener('change', limpia);
  }
  sacudir(campo && campo.closest('.field-control,.input-amount,.money') ? campo.closest('.money,.input-amount') || campo : objetivo);
  return objetivo;
}
// Realce breve de la fila recién guardada (opacity de un pseudo-elemento, ver .is-nuevo en sistema.css).
export function destacarNuevo(id, raiz = document) {
  if (!hayDom || reducir() || !id || !raiz.querySelectorAll) return null;
  const el = [...raiz.querySelectorAll('[data-id]')].find(e => e.dataset.id === String(id));
  if (!el) return null;
  el.classList.remove('is-nuevo'); void el.offsetWidth; el.classList.add('is-nuevo');
  setTimeout(() => el.classList.remove('is-nuevo'), 1600);
  return el;
}

// Pequeño rebote de una cifra que cambia (teclado numérico, pasos): escala 1.045 → 1 en 220 ms. Solo transform.
export function bump(el) {
  if (!hayDom || !el || typeof el.animate !== 'function' || reducir()) return null;
  return el.animate([{ transform: 'scale(1.045)' }, { transform: 'none' }], { duration: 220, easing: resorte('--spring') });
}

/* ------------------------------------------------------------------ Tema claro/oscuro sin parpadeo (View Transitions: fundido de instantáneas, compositor) */
export function cambiarTema(aplicar) {
  const gira = () => {
    if (!hayDom || reducir()) return;
    document.querySelectorAll('[data-do="theme"] svg').forEach(i => { if (i.animate) i.animate([{ transform: 'rotate(-70deg) scale(.5)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: DUR.entrada, easing: resorte('--spring-soft') }); });
  };
  if (!hayDom || reducir() || typeof document.startViewTransition !== 'function') { aplicar(); gira(); return Promise.resolve(false); }
  try {
    document.documentElement.dataset.cambiaTema = '1';
    const t = document.startViewTransition(() => { aplicar(); gira(); });
    const fin = () => { delete document.documentElement.dataset.cambiaTema; return true; };
    return t.finished.then(fin, fin);
  } catch { delete document.documentElement.dataset.cambiaTema; aplicar(); gira(); return Promise.resolve(false); }
}

/* ------------------------------------------------------------------ FAB: salida con resorte (en vez de desaparecer de golpe) */
export function salidaFab(el) {
  if (!hayDom || !el) return Promise.resolve(false);
  if (reducir() || typeof el.animate !== 'function') { el.remove(); return Promise.resolve(true); }
  el.classList.add('is-leaving');
  el.style.pointerEvents = 'none';
  el.style.animation = 'none';
  const a = el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(18px) scale(.8)' }], { duration: DUR.base - 60, easing: EASE_IN, fill: 'forwards' });
  const quita = () => { el.remove(); return true; };
  return a.finished.then(quita, quita);
}

/* ------------------------------------------------------------------ Orquestación */
let iniciado = false;
let observador = null;
let tDinero = 0;
function procesar() {
  sincronizarNav();
  procesarDinero(document.body);
  limpiarEmojis(document.body);
  ajustarNumerales(document);
  restaurarTransiciones(document);
  sincronizarFades(document);        // lecturas de ancho antes de que el pulgar de los segmentados ensucie el layout
  sincronizarSegmentados(document);
  const ov = document.querySelector('#app > .overlay');
  if (ov) montarHoja(ov);
  else if (modalActivo && modalActivo.overlay.id !== 'v3526ModalRoot') liberarModal();
}
export function iniciarMovimiento() {
  if (!hayDom || iniciado) return;
  iniciado = true;
  iniciarResortes();
  window.addEventListener('scroll', () => { scrollPrevio = window.scrollY || 0; }, { passive: true });
  const marcaInteraccion = () => { ultimaInteraccion = performance.now(); };
  document.addEventListener('pointerdown', marcaInteraccion, { capture: true, passive: true });
  document.addEventListener('keydown', marcaInteraccion, { capture: true, passive: true });
  iniciarLuz();
  iniciarFab();
  iniciarTrazo();
  // iOS: sin un listener táctil el estado :active (press) no se activa.
  document.addEventListener('touchstart', () => {}, { passive: true });
  document.addEventListener('keydown', atrapaTab);
  window.addEventListener('dcarela:finanzas-rendered', procesar);
  window.addEventListener('resize', () => { ajustarNumerales(document); sincronizarSegmentados(document); sincronizarFades(document); });
  document.addEventListener('scroll', e => { const t = e.target; if (t && t.matches && t.matches(FADE_SEL)) marcarFade(t); }, { capture: true, passive: true });
  if (document.fonts) {
    if (document.fonts.ready) document.fonts.ready.then(() => { ajustarNumerales(document); sincronizarSegmentados(document); });
    if (document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => ajustarNumerales(document));
  }
  // Importes que llegan fuera de un render (módulos de Caja/CRM): los centavos se atenúan igual.
  if (typeof MutationObserver !== 'undefined') {
    observador = new MutationObserver(() => {
      if (tDinero) return;
      tDinero = setTimeout(() => { tDinero = 0; procesarDinero(document.body); limpiarEmojis(document.body); sincronizarSegmentados(document); sincronizarFades(document); }, 120);
    });
    observador.observe(document.body, { childList: true, subtree: true });
  }
  procesar();
}

if (hayDom) {
  window.DcarelaMovimiento = {
    iniciarMovimiento, iniciarResortes, curvaResorte, partirDinero, procesarDinero, centavosEstaticos, ajustarNumerales,
    entrada, entradaFilas, sincronizarNav, sincronizarSegmentados, sincronizarFades, abrirHoja, cerrarHoja, montarHoja, activarModal, liberarModal,
    toastEntrada, toastSalida, reducir, limpiarEmojis, marcarNavegacion, navReciente, salidaPantalla, restaurarTransiciones, sacudir, senalarError,
    destacarNuevo, cambiarTema, salidaFab, bump, tonoAviso, claveCampoError, direccionPantalla, retardoEscalonado, retardoFila, tamanoNumeral, DUR,
  };
}
