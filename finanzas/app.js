import '../nube-sdk/compat.mjs';
import {loadFinance,loadFullFinanceHistory,loadFiscalBookDownload,loadFacturadorSales,commitAction,getTerminalReceipt,loadLiveConnectivity,isLive,canRegister,canRegisterOnServer,canSaveRecurring,isOfficialFinance,canReviewPosCuts,canCancelMovement,refreshCancelAvailability,getFinanceAvailability,readFinanceHealth,financeHealthKey,sessionBusinesses,canQueue,readQueue,readSales,dismissQueued,queueAction,canUsePendientes,pendientesServidor,autoServidor} from './data-source.js?v=36.19';
import * as cuotas from './cuotas.js?v=36.19';
import * as auto from './auto.js?v=36.19';
import * as yaPague from './ya-pague.js?v=36.19';
import * as quitarAviso from './quitar-aviso.js?v=36.19';
import {resumenCola,textoCinta,tarjetaCola,sinRepetirBanco,enEspera} from './cola-nube.js?v=36.19';
import {newVentasView,ventasHtml,leeBusqueda,mesesDe,mesesEnVista} from './ventas-caja.js?v=36.19';
import {facturadorCustomerName,filterFacturadorSales,summarizeFacturadorSales} from './facturador-sales.mjs?v=36.19';
import {unrecordedExpenseBlock,unrecordedExpenseFieldsHtml} from './reconcile-guard.js?v=36.19';
import {situacion as situacionTarjeta,htmlBloque as htmlTarjetas,htmlCuadre,saldoDesdeBanco,revisaDiferencia,aFavorConfirmado,motivoAFavor} from './tarjetas.js?v=36.19';
import {fixture as demoFixture} from './demo-data.js?v=36.19';
import {monta as montaBancos,cuerpo as cuerpoBanco,aCentavos} from './bancos.js?v=36.19';
import { leeCentavos } from './montos.js?v=36.19';
import {monta as montaInventario,pintaInicio as pintaInventarioInicio,reiniciaInicio as reiniciaInventarioInicio} from './inventario.js?v=36.19';
import {comprimeEnNavegador,subeFoto as subeFotoInventario} from './inventario-foto.js?v=36.19';
import {escanerDisponible,creaEscaner} from './inventario-escaner.js?v=36.19';
import * as recurUi from './recurrentes-ui.js?v=36.19';
import * as recurNube from './recurrentes-nube.js?v=36.19';
import {monta as montaConciliar,rechazoSeguro} from './conciliar.js?v=36.19';
import * as conDatos from './conciliar-datos.js?v=36.19';
import {presets as motionPresets,reducedMotion as motionReduced,springProgress as appleSpringProgress,stop as motionStop,stopInside as motionStopInside,motion as appleMotion,reveal as motionReveal,pop as motionPop,glassExpand as motionGlassExpand,revealText as motionRevealText,enterScreen as motionEnterScreen,count as motionCount} from './apple-motion.mjs?v=36.19';
import {iniciarMovimiento,partirDinero,entrada as movEntrada,abrirHoja as movAbrirHoja,cerrarHoja as movCerrarHoja,montarHoja as movMontarHoja,toastEntrada as movToastEntrada,toastSalida as movToastSalida,entradaFilas as movFilas,liberarModal as movLiberar,sincronizarSegmentados as movSegmentos,marcarNavegacion as movNav,navReciente as movNavReciente,salidaPantalla as movSalida,senalarError as movError,tonoAviso as movTono,destacarNuevo as movNuevo,cambiarTema as movTema,salidaFab as movSalidaFab,sacudir as movSacudir,bump as movBump} from './movimiento.js?v=36.19';
const APP_VERSION='36.19';
const OFFICIAL_PWA=new URL('https://panel.dcarelacompufoto.com/finanzas/');
const emulatorWritesAllowed=()=>isLive && ['localhost','127.0.0.1'].includes(location.hostname)
 && String(window.__DCARELA_FIREBASE_CONFIG?.projectId||'').startsWith('demo-')
 && window.__DCARELA_FINANCE_STAGING_WRITE__===true;
const core=window.DcarelaFinanceCore, money=window.DcarelaMoneyManagerCore, simple=window.DcarelaSimpleFinanceCore;
if(!core || !money || !simple) throw new Error('No se pudieron cargar los módulos financieros incluidos en el paquete.');
const $=id=>document.getElementById(id);
const plural=(n,uno,varios)=>`${n} ${Number(n)===1?uno:varios}`;
const esc=x=>String(x??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const ico=(id,cls='')=>`<svg class="ico ${cls}" aria-hidden="true"><use href="#ic-${id}"></use></svg>`;
let today=core.businessDay(new Date());
let initialMonth=today.slice(0,7);
const monthEndOf=m=>new Date(Date.UTC(Number(m.slice(0,4)),Number(m.slice(5,7)),0)).toISOString().slice(0,10);
let initialMonthEnd=monthEndOf(initialMonth);
const defaultCommitmentForm=(catId='')=>({kind:'recurrente',nombre:'',acreedor:'',palabrasClave:'',monto:'',categoriaId:catId,frecuencia:'mensual',diaMes1:'',diaMes2:'',proximaFecha:today,emitidaEn:today,numeroFactura:'',metodoPago:'transferencia',montoVariable:false,nota:''});
const params=new URLSearchParams(location.search);
const initialTab=params.get('vista')==='facturador'?'facturador':'home';
const branchAppKind=document.querySelector('meta[name="dcarela-branch-app"]')?.content==='plaza'||/\/plaza(?:\.html)?$/i.test(location.pathname)?'plaza':'central';
const DEMO_BRANCH_NAMES={'sucursal-a':'Central · Demo','sucursal-b':'Plaza Artesanal · Demo'};
const LIVE_BRANCH_NAMES={dcarela:'Central','plaza-artesanal':'Plaza Artesanal'};
const branches=isLive?{}:{...DEMO_BRANCH_NAMES};
const defaultBranchId=isLive?(branchAppKind==='plaza'?'plaza-artesanal':'dcarela'):(branchAppKind==='plaza'?'sucursal-b':'sucursal-a');
const isPlazaBranch=(id=state.business)=>id==='plaza-artesanal'||id==='sucursal-b'||(id===''&&branchAppKind==='plaza');
const branchDisplayName=(id=state.business)=>branches[id]||LIVE_BRANCH_NAMES[id]||DEMO_BRANCH_NAMES[id]||(isPlazaBranch(id)?'Plaza Artesanal':'Central');
// Las tres primeras van a la vista; las demás, en «Más vistas». El gesto de deslizar recorre todas.
const FINANCE_VIEWS=[['diario','Día'],['mes','Mes'],['ano','Año'],['calendario','Calendario'],['semana','Semana'],['estadisticas','Estadísticas']];
const VISTAS_A_LA_VISTA=FINANCE_VIEWS.slice(0,3),MAS_VISTAS=[...FINANCE_VIEWS.slice(3),['personalizado','Periodo personalizado']];
const nombreVista=v=>[...VISTAS_A_LA_VISTA,...MAS_VISTAS].find(([id])=>id===v)?.[1]||'Día';
const state={business:defaultBranchId,loading:true,error:'',authRequired:params.get('login')==='1'&&!isLive,loginBusy:false,loginError:'',loginEmail:'',data:null,liveConn:null,tab:initialTab,route:'',financeView:'diario',
 month:today.slice(0,7),day:today,year:today.slice(0,4),customFrom:`${initialMonth}-01`,customTo:today,theme:localStorage.getItem('dcarela-mm-theme')==='light'?'light':'dark',
 currency:'DOP',fiscalProvisional:false,ledgerReadAt:null,copyAt:null,financeChecking:false,statsType:'gasto',modal:null,accountId:null,movementId:null,accountDraft:null,historyLoaded:!isLive,historyLoading:false,
 search:{query:'',type:'',category:'',from:`${initialMonth}-01`,to:initialMonthEnd,accountIds:[]},searched:false,
 entryType:'gasto',entryDigits:'',entryAccount:'',entryDest:'',entryCategory:'',entryNote:'',entryMedio:'',entryDate:today,entryCurrency:'DOP',entryRate:'',entryLink:null,entryLinkDismissed:false,
 commitmentForm:defaultCommitmentForm(),debtDeleteReason:'',
 reconcileDigits:'',reconcileReason:'',editingNote:'',pendingRequestId:null,entryDuda:null,enDuda:null,busy:false,financeFilterOpen:false,
 receiptMovementId:null,receiptStatus:null,receiptBusy:false};
const nMonth=(m,delta)=>{const [y,n]=m.split('-').map(Number);const d=new Date(Date.UTC(y,n-1+delta,1));return d.toISOString().slice(0,7)};
const nDay=(day,delta)=>{const [y,m,d]=day.split('-').map(Number);return new Date(Date.UTC(y,m-1,d+delta)).toISOString().slice(0,10)};
const longMonth=m=>new Intl.DateTimeFormat('es-DO',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(`${m}-15T12:00:00Z`));
const niceDay=date=>new Intl.DateTimeFormat('es-DO',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(`${date}T12:00:00Z`));
const niceDayShort=d=>{const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(d||''));return m?`${Number(m[3])} ${['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'][Number(m[2])-1]} ${m[1]}`:String(d||'')};
const weekDay=date=>['domingo','lunes','martes','miércoles','jueves','viernes','sábado'][new Date(`${date}T12:00:00Z`).getUTCDay()];
function moneyText(cents,currency='DOP',compact=false){
 if(!Number.isSafeInteger(cents)) return 'No verificado';
 const symbol=currency==='USD'?'US$':currency==='DOP'?'RD$':`${esc(currency)} `;
 const neg=cents<0?'−':'';let abs=Math.abs(cents);
 if(compact && abs>=100000000){const t=Math.floor((abs+5000000)/10000000);return `${neg}${symbol}${String(Math.floor(t/10))}${t%10?'.'+t%10:''}M`;}
 if(compact && abs>=100000){const t=Math.floor((abs+5000)/10000);return `${neg}${symbol}${Math.floor(t/10)}${t%10?'.'+t%10:''}K`;}
 const major=Math.floor(abs/100).toLocaleString('en-US');const minor=String(abs%100).padStart(2,'0');
 return `${neg}${symbol}${major}.${minor}`;
}
function animMoney(cents,currency='DOP',opts={}){
 const compact=Boolean(opts?.compact);
 const prefix=String(opts?.prefix||'');
 if(!Number.isSafeInteger(cents))return moneyText(cents,currency,compact);
 const finalStr=prefix+moneyText(cents,currency,compact);
 const zeroStr=prefix+moneyText(0,currency,compact);
 return `<span class="dc-count" data-count-kind="money" data-count-target="${cents}" data-count-curr="${esc(currency)}" data-count-compact="${compact?'1':'0'}" data-count-prefix="${esc(prefix)}" data-count-final="${esc(finalStr)}">${esc(reducedMotion()?finalStr:zeroStr)}</span>`;
}
function animInt(target,suffix=''){
 const n=Math.round(Number(target)||0);
 if(!Number.isFinite(n))return `${esc(String(target??0))}${esc(suffix)}`;
 const finalStr=`${n}${suffix}`;
 const zeroStr=`0${suffix}`;
 return `<span class="dc-count" data-count-kind="int" data-count-target="${n}" data-count-suffix="${esc(suffix)}" data-count-final="${esc(finalStr)}">${esc(reducedMotion()?finalStr:zeroStr)}</span>`;
}
// Numeral héroe (Resumen y Compromisos): .numeral > .cur + .big (sizer .sz + valor .v) + .cents. movimiento.js lo anima y lo ajusta al ancho.
function animNumeral(cents,currency='DOP',{max=88,min=52,cls=''}={}){
 const finalStr=moneyText(cents,currency);
 if(!Number.isSafeInteger(cents))return `<div class="${esc(cls)} numeral" data-fs-max="${max}" data-fs-min="${min}"><span class="big">${esc(finalStr)}</span></div>`;
 const fin=partirDinero(finalStr)||{signo:'',moneda:'',entero:finalStr,centavos:''};
 const ini=reducedMotion()?fin:(partirDinero(moneyText(0,currency))||fin);
 const oculto='position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap';
 return `<div class="${esc(cls)} numeral" data-fs-max="${max}" data-fs-min="${min}"><span class="cur" aria-hidden="true">${esc(fin.moneda)}</span><span class="big dc-count" aria-hidden="true" data-count-kind="money" data-count-split="numeral" data-count-target="${cents}" data-count-curr="${esc(currency)}" data-count-compact="0" data-count-prefix="" data-count-final="${esc(finalStr)}" style="display:inline-grid"><span class="sz" aria-hidden="true" style="grid-area:1/1;visibility:hidden">${esc(fin.signo+fin.entero)}</span><span class="v" aria-hidden="true" style="grid-area:1/1;justify-self:start">${esc(ini.signo+ini.entero)}</span></span><span class="cents" aria-hidden="true">${esc(ini.centavos)}</span><span class="sr-only" style="${oculto}">${esc(finalStr)}</span></div>`;
}
const accounts=()=>state.data?.accounts||[];
const rows=()=>state.data?.movements||[];
const cats=()=>{const list=state.data?.categories||[];if(!state.data||list.some(c=>c.tipo==='gasto'&&/\bcomida\b/i.test(c.nombre||'')))return list;return [{id:'recon-cat-comida',business_id:state.business,nombre:'Comida',tipo:'gasto',color:'#e07a5f'},...list]};
// SERVICIOS solo acepta categorías que existen: el formulario no ofrece la «Comida» que cats() añade.
const entryCats=()=>canRegisterOnServer()?cats().filter(c=>(state.data?.categories||[]).some(real=>real.id===c.id)):cats();
const canWriteBranch=()=>!isLive || (!state.copyAt && !state.financeChecking && canRegister() && state.data?.authorizedBusinesses?.some(b=>b.id===state.business&&['owner','admin'].includes(b.role)));
// Registro en SERVICIOS antes del corte: solo gasto, ingreso y transferencia, solo Central y solo dueño o admin.
// Sin conexión completa vale igual si la entrada ofrece la cola: el registro queda pendiente de confirmar.
const conCola=()=>Boolean(state.copyAt)&&canQueue();
const canWriteOnServer=()=>isLive&&(!state.copyAt||conCola())&&!state.financeChecking&&state.business==='dcarela'&&canRegisterOnServer()&&state.data?.authorizedBusinesses?.some(b=>b.id===state.business&&['owner','admin'].includes(b.role));
const canWriteMovement=()=>canWriteBranch()||canWriteOnServer();
// Descargar un libro solo lee: pide sesión en vivo, sin copia, Central y dueño o admin; no exige escritura.
const canDownloadBooks=()=>isLive&&!state.copyAt&&!state.financeChecking&&state.business==='dcarela'&&state.data?.authorizedBusinesses?.some(b=>b.id===state.business&&['owner','admin'].includes(b.role));
// Bancos: solo dueño/administrador de Central con sesión real. Confirmar «Registrar» exige además el camino del servidor (canWriteOnServer).
// Inventario: solo dueño/administrador de Central con sesión real (el servidor lo vuelve a comprobar). En demostración se ve con datos inventados.
const canUseInventario=()=>!state.copyAt&&(!isLive||(state.business==='dcarela'&&Boolean(state.data?.authorizedBusinesses?.some(b=>b.id==='dcarela'&&['owner','admin'].includes(b.role)))));
const canUseBancos=()=>isLive&&(!state.copyAt||conCola())&&!state.financeChecking&&state.business==='dcarela'&&state.data?.authorizedBusinesses?.some(b=>b.id==='dcarela'&&['owner','admin'].includes(b.role));
// Pagar una cuota y mover un vencimiento (`pwaFinancePendientes`): solo si la entrada lo anuncia, en Central, dueño o admin y sin copia.
const canUsePend=()=>canUsePendientes()&&!state.copyAt&&!state.financeChecking&&state.business==='dcarela'&&Boolean(state.data?.authorizedBusinesses?.some(b=>b.id==='dcarela'&&['owner','admin'].includes(b.role)));
const account=id=>accounts().find(a=>a.id===id);
// Cuentas y movimientos: la edición solo se abre en demostración o emulador; compromisos, con escritura directa.
const lockedEditNote=()=>isLive&&!emulatorWritesAllowed()?'<p class="soft-note">Las opciones apagadas todavía no están disponibles desde el teléfono.</p>':'';
const lockedDebtNote=()=>canUsePend()&&!canWriteBranch()?'<p class="soft-note">Para dejar algo pendiente o cerrar recibos, use Más → «Conciliar con una lista».</p>':conCola()?'<p class="soft-note">Sin conexión completa los compromisos solo se consultan. Si pagó una cuota, registre el gasto ahora; al volver la conexión abra el compromiso y elija «Ya está en el libro».</p>':isLive&&!canWriteBranch()?'<p class="soft-note">Desde el teléfono los compromisos solo se consultan: crearlos, pagarlos o eliminarlos todavía no está disponible.</p>':'';
const cat=id=>cats().find(c=>c.id===id);
// 35.23 (dueño 13/11/2026: «reanima totalmente el pwa. mejora procesos, funciones e iconos»): un ícono por categoría, deducido del
// nombre (sin acentos), para reconocer cada movimiento de un vistazo. Lo que no encaja usa la flecha de ingreso o de gasto.
const CAT_ICONS=[[/sesion|foto|retrato|camara/,'camera'],[/impres|cuadro|laborat|copia|revelad/,'printer'],[/material|insumo|papel|sublima|consumible|mercanc|inventar/,'box'],
 [/personal|nomina|sueldo|emplead|salario|mensajer/,'users'],[/publicid|anuncio|marketing|redes|promoc/,'megaphone'],[/alquiler|local|renta/,'home'],
 [/servicio|luz|agua|internet|claro|altice|edeeste|telefon|electric/,'bolt'],[/venta|cobro|abono/,'tag'],[/compra|equipo|herramient/,'cart'],
 [/comida|almuerzo|desayuno|cena|aliment/,'food'],[/transporte|pasaje|gasolina|combustib|viaje|taxi/,'car'],[/impuesto|itbis|dgii|factura|fiscal/,'receipt'],
 [/suscrip|adobe|antigravity|claude|chatgpt|openai|skool/,'card'],[/regalo|donac/,'gift'],[/tarjeta|banco|comision/,'card'],[/prestamo|deuda|cuota|financ/,'clock']];
const sinAcento=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
function catIcon(m){if(m.tipo==='transferencia')return 'arrows';const n=sinAcento(cat(m.categoria_id)?.nombre||'')+' '+sinAcento(m.descripcion||'');const f=CAT_ICONS.find(([re])=>re.test(n));return f?f[1]:m.tipo==='ingreso'?'income':'expense'}
const catIconFor=(item,tipo='gasto')=>catIcon({tipo,categoria_id:item?.id||item?.categoria_id||'',descripcion:item?.nombre||item?.descripcion||''});
const catBadge=(item,tipo='gasto',size='sm')=>`<span class="cat-bubble ${size} ${esc(tipo)}" aria-hidden="true">${ico(catIconFor(item,tipo),size==='sm'?'sm':'')}</span>`;
// La última cuenta usada para cada tipo: registrar el gasto de siempre es elegir solo el monto.
const lastAccount=type=>{try{const id=localStorage.getItem('dcarela-mm-cuenta-'+type);return accounts().some(a=>a.id===id&&a.estado!=='eliminada')?id:''}catch{return ''}};
const rememberAccount=(type,id)=>{try{localStorage.setItem('dcarela-mm-cuenta-'+type,id)}catch{}};
const curr=row=>row.moneda||account(row.cuenta_id)?.moneda||'DOP';
const categoryMap=()=>Object.fromEntries(cats().map(c=>[c.id,c.nombre]));
const accountCurrencies=()=>Object.fromEntries(accounts().map(a=>[a.id,a.moneda]));
const matchingMonth=row=>String(row.fecha||'').startsWith(`${state.month}-`);
const active=()=>money.activeMovements(rows());
const getMonthRows=(currency=state.currency)=>rows().filter(r=>matchingMonth(r)&&curr(r)===currency);
const getRangeRows=(from,to,currency=state.currency)=>rows().filter(r=>{const d=String(r.fecha||'');return (!from||d>=from)&&(!to||d<=to)&&curr(r)===currency;});
const rangeTotals=(from,to,currency=state.currency)=>core.summarizeMovements(getRangeRows(from,to,currency),from||'1900-01-01',to||'2999-12-31');
const monthTotals=(currency=state.currency)=>core.summarizeMovements(getMonthRows(currency),`${state.month}-01`,`${state.month}-31`);
const accountBalance=a=>core.effectiveAccountBalance(a,rows());
const activeByAccount=a=>rows().filter(r=>r.cuenta_id===a.id||r.cuenta_destino_id===a.id).sort((x,y)=>`${y.fecha} ${y.hora||''}`.localeCompare(`${x.fecha} ${x.hora||''}`));
function salePayload(event){if(event?.payload && typeof event.payload==='object')return event.payload;try{return JSON.parse(event?.payload||'{}')}catch{return {}}}
function saleForMovement(m){
 if(m.origen!=='pos_venta' && !m.venta_id && !m.sync_event_id && !m.metadata?.sale_identifiers?.length)return null;
 const folio=String(m.venta_folio||'').toLowerCase();
 const keys=[m.venta_id,m.ventaId,m.sync_event_id,...(m.metadata?.sale_identifiers||[])].map(x=>String(x||'').trim().toLowerCase()).filter(x=>x&&x!==folio);
 return (state.data?.sales||[]).find(e=>{const p=salePayload(e);return [e.id,e.event_id,e.entity_id,p.ventaId,p.venta_id,p.saleId,p.sale_id].some(x=>keys.includes(String(x||'').trim().toLowerCase()))})||null;
}
function movementTitle(m){const sale=saleForMovement(m);if(!sale)return m.origen==='pos_venta'||m.venta_id?`Venta de Caja${m.venta_folio?' #'+m.venta_folio:''}`:m.descripcion||m.categoria||'Movimiento';const p=salePayload(sale);return `Venta ${p.folio?'#'+p.folio:''}${p.clienteNombre||p.cliente_nombre?' · '+(p.clienteNombre||p.cliente_nombre):''}`.trim()}
const currencyOption=(value)=>`<option value="${value}" ${state.currency===value?'selected':''}>${value==='DOP'?'DOP · RD$':'USD · US$'}</option>`;
let toastSerial=0;
// Marcador de carga: barras que respiran (una sola animación de opacity en .skeleton). Decorativo: el texto de estado sigue en pantalla.
const skeletonHtml=()=>'<div class="skeleton" aria-hidden="true"><i class="t"></i><i></i><i class="m"></i><i class="s"></i></div>';
function note(msg,toneOverride){
 const el=$('toast-region');if(!el)return;
 const seq=++toastSerial;clearTimeout(note._timer);
 const oldPanel=el.querySelector('[data-motion-panel]');if(oldPanel)motionStop(oldPanel);
 const tono=toneOverride||movTono(msg);
 el.innerHTML=`<div class="toast-host"><div role="status" class="toast toast-panel" data-motion-panel${tono?` data-tone="${tono}"`:''}>${tono?'<span class="toast-mark" aria-hidden="true"></span>':''}<span>${esc(msg)}</span></div></div>`;
 const panel=el.querySelector('[data-motion-panel]');
 if(panel)movToastEntrada(panel);
 if(tono==='error')movError(msg);
 note._timer=setTimeout(async()=>{
  if(seq!==toastSerial)return;
  if(panel&&panel.isConnected)await movToastSalida(panel);
  if(seq===toastSerial)el.replaceChildren();
 },3200);
}
function customOptions(items,selected){return items.map(x=>`<option value="${esc(x.id)}" ${x.id===selected?'selected':''}>${esc(x.nombre)}</option>`).join('')}
const cashAccountOptions=(selected,skip='',allowCredit=false)=>accounts().filter(a=>a.id!==skip&&(allowCredit||a.tipo!=='tarjeta_credito')&&(!isLive||a.moneda==='DOP')).map(a=>`<option value="${esc(a.id)}" ${selected===a.id?'selected':''}>${esc(a.nombre)} · ${a.moneda}</option>`).join('');
function setTheme(theme){
 const next=theme==='dark'?'dark':'light';
 state.theme=next;
 document.documentElement.dataset.theme=next;
 localStorage.setItem('dcarela-mm-theme',next);
 document.querySelector('meta[name="theme-color"]')?.setAttribute('content',next==='dark'?'#050505':'#f2ede1');
 document.querySelectorAll('[data-do="theme"]').forEach(btn=>{
  const label=`Cambiar a tema ${next==='dark'?'claro':'oscuro'}`;
  btn.setAttribute('aria-label',label);
  btn.setAttribute('title',label);
  btn.innerHTML=ico(next==='dark'?'sun':'moon');
 });
 const sel=document.querySelector('select[name="theme"]');
 if(sel&&sel.value!==next)sel.value=next;
 const loupeShell=document.querySelector('.daily-loupe-shell');
 if(loupeShell){
  const posIdx=Number.isFinite(loupeShell._loupePosIdx)?loupeShell._loupePosIdx:Number(loupeShell.dataset.centerIndex||DAY_LOUPE_RADIUS);
  applyLoupeFrame(loupeShell,posIdx);
 }
 window.dispatchEvent(new CustomEvent('dcarela:finanzas-rendered',{detail:{tab:state.tab,route:state.route,theme:state.theme,modal:state.modal,business:state.business,financeView:state.financeView,themeOnly:true}}));
}
let loadSerial=0,lastLoadedAt=0,ultimoIntento=0;
let financeLoadInFlight=false, financeHealthInFlight=false, appliedFinanceHealth='';
function isEditingField(){
 const el=document.activeElement;
 return Boolean(el&&el.closest?.('#app')&&el.matches?.('input,textarea,select,[contenteditable]'));
}
async function ensureFullHistory(opts={}){
 if(!isLive||!state.data||state.historyLoaded||state.historyLoading)return false;
 const reqBusiness=state.business,reqSerial=loadSerial;
 state.historyLoading=true;state.historyError=false;
 let updated=false;
 try{
  const full=await loadFullFinanceHistory(reqBusiness,{accounts:state.data.accounts,preferences:state.data.preferences});
  if(reqSerial!==loadSerial||state.business!==reqBusiness||!state.data)return false;
  state.data={...state.data,movements:full.movements,sales:full.sales,fullHistoryLoaded:true};
  state.historyLoaded=true;
  updated=true;
 }catch{state.historyError=true /* Mantiene los movimientos ya leídos si falla la carga histórica en segundo plano */ }
 finally{
  if(reqSerial===loadSerial){
   state.historyLoading=false;
   const rangeNote=document.querySelector('.range-banner small');
   if(rangeNote)rangeNote.textContent=state.historyLoaded?'Base histórica completa':'Carga parcial';
   const viewingHistory=state.route==='search'||(state.tab==='finance'&&(['ano','personalizado'].includes(state.financeView)||state.month<initialMonth));
   const canSoftRender=opts.silentRender!==false&&(opts.forceRender||(updated&&viewingHistory&&!state.modal&&!isEditingField()));
   if(canSoftRender)render({quiet:true,mainOnly:true});
   else if(state.route==='search')pintaResultados();
  }
 }
 return updated;
}
async function load(opts={}){
 const serial=++loadSerial;
 financeLoadInFlight=true;
 if(opts.reset){state.data=null;state.modal=null;state.currency='DOP';facturadorView=newFacturadorView();}
 const hadData=Boolean(state.data);
 const silent=opts.silent!==false&&hadData;
 const demoLoginPreview=!isLive&&params.get('login')==='1';
 let shouldRender=true;
 let sourceReady=false;
 if(!silent){
  state.loading=true;state.error='';state.authRequired=demoLoginPreview;state.data=null;state.historyLoaded=!isLive;state.historyLoading=false;render();
 }else{
  state.error='';state.authRequired=demoLoginPreview;
 }
 try{
  if(params.get('fail')==='1')throw new Error('Error de lectura simulado: no se pudo obtener el libro financiero.');
  const health=opts.health===undefined?await readFinanceHealth():opts.health;
  if(serial!==loadSerial)return;
  const {fiscalOnly,ledgerReadAt,serverOffline,copyAt,sessionError,cutFiles,queue,ventas}=await getFinanceAvailability(health);
  if(serial!==loadSerial)return;
  if(!health&&window.DCARELA_NUBE_URL&&state.data){
   state.financeChecking=true;
   return;
  }
  if(serverOffline){
   state.financeChecking=true;
   state.error=queue?'Los datos no están disponibles en este momento. Intente en unos minutos.':'La computadora principal (SERVICIOS) está desconectada temporalmente y no hay una copia disponible. Reintenta en unos segundos.';
   return;
  }
  if(sessionError){
   state.financeChecking=true;
   if(!silent)state.data=null;
   state.error=sessionError;
   return;
  }
  const acceptSource=()=>{
   state.copyAt=copyAt||null;
   state.queue=queue===true;if(!state.queue)state.cola=null;
   state.ventas=ventas===true;
   state.fiscalProvisional=fiscalOnly;
   state.ledgerReadAt=ledgerReadAt;
   state.cutFiles=cutFiles===true;
   state.financeChecking=Boolean(window.DCARELA_NUBE_URL && navigator.onLine===false);
   appliedFinanceHealth=financeHealthKey(health);
   sourceReady=true;
  };
  if(fiscalOnly){
   const {user,allowed}=await sessionBusinesses();
   if(serial!==loadSerial)return;
   if(!allowed.some(b=>b.id===defaultBranchId))throw new Error('Tu sesión no tiene acceso a esta sucursal.');
   seenAuthUid=user.uid;
   for(const branch of allowed)branches[branch.id]=branch.name;
   state.business=defaultBranchId;state.tab='facturador';state.route='';state.data=null;
   state.error='El libro financiero de esta sucursal sigue en conciliación.';
   acceptSource();
   return;
  }
  const data=await loadFinance(defaultBranchId);
  if(serial!==loadSerial)return;
  if(queue){await leeCola();if(serial!==loadSerial)return}
  if(isLive){const activeUid=window.DcarelaFirebase?.getCurrentUser?.()?.uid;if(activeUid)seenAuthUid=activeUid;}
  state.business=data.businessId;
  for(const key of Object.keys(branches))delete branches[key];
  for(const b of data.authorizedBusinesses)branches[b.id]=(!isLive&&DEMO_BRANCH_NAMES[b.id])?DEMO_BRANCH_NAMES[b.id]:b.name;
  for(const a of data.accounts){const balance=core.effectiveAccountBalance(a,data.movements);if(!Number.isSafeInteger(balance))throw new Error('Saldo fuera de rango o sin verificación para una cuenta.')}
  state.data=data;
  acceptSource();
  if(!hadData||opts.reset)state.currency='DOP';
  state.historyLoaded=!isLive||Boolean(data.fullHistoryLoaded);
  // Una lectura que quedó atrás no deja la marca puesta; en la búsqueda se vuelve a pedir el historial.
  if(!state.historyLoaded){state.historyLoading=false;if(state.route==='search')setTimeout(ensureFullHistory,0)}
  if(!hadData||!state.search.accountIds.length)state.search.accountIds=data.accounts.map(a=>a.id);
  if(!hadData||!data.accounts.some(a=>a.id===state.entryAccount)){
   state.entryAccount=data.accounts.find(a=>a.moneda==='DOP'&&a.tipo!=='tarjeta_credito')?.id||data.accounts[0]?.id||'';
   state.entryDest=data.accounts.find(a=>a.moneda==='DOP'&&a.id!==state.entryAccount)?.id||'';
  }
  if(!hadData||!data.categories.some(c=>c.id===state.entryCategory)){
   state.entryCategory=data.categories.find(c=>c.tipo===state.entryType)?.id||'';
  }
  lastLoadedAt=Date.now();
  setTimeout(leeAuto,0);
  if(isLive)setTimeout(recurEnvia,0);
  // Anulación: apagada por defecto; solo consulta terminales si el interruptor está encendido.
  if(isLive)refreshCancelAvailability(data.businessId).catch(()=>{});
  if(isLive&&!ledgerReadAt){
   loadLiveConnectivity(data.businessId).then(conn=>{if(serial===loadSerial){state.liveConn=conn;const rightEl=document.getElementById('v3526LiveRibbonRight');if(rightEl)rightEl.textContent=liveRibbonText();}}).catch(()=>{});
  }
 }catch(e){
  if(serial===loadSerial){
   if(silent&&state.data&&e?.code!=='AUTH_REQUIRED'){
    if(!opts.automatico)note(e?.message||'No se pudo actualizar el libro; mostrando datos recientes.');
    shouldRender=false;
   }else{
    state.error=e?.message||'No fue posible comprobar los datos.';
    state.authRequired=e?.code==='AUTH_REQUIRED';
   }
  }
 }finally{
  if(serial===loadSerial){
   financeLoadInFlight=false;
   state.loading=false;
   if(shouldRender&&!((opts.reconnect||opts.automatico)&&isEditingField())&&!(opts.automatico&&tareaAMedias()))render(silent?{quiet:true,mainOnly:Boolean(state.modal)}:{});
   if(opts.reconnect)announceFinanceConnection(sourceReady);
  }
 }
}
// Lo pendiente nunca tapa el libro: si no se puede leer, queda lo último que se vio y la cinta lo dice.
async function leeCola(){try{state.cola=await readQueue();state.colaError=false}catch(e){state.colaError=e?.code!=='finance_copy_unavailable'}}
const colaVista=()=>resumenCola(state.queue?state.cola:null,state.business,id=>rows().some(m=>m.id===id));
const colaHtml=()=>state.queue?tarjetaCola(colaVista(),{esc,dinero:c=>moneyText(c),cuenta:id=>account(id)?.nombre||'Cuenta'}):'';
async function anotaEnCola(body){const res=await queueAction(body,state.copyAt);await leeCola();announceFinanceConnection(true);return res}
async function bancosPedir(body){
 if(!conCola()){const r=await window.DcarelaFirebase.assistantRequest(body);return body.operacion==='lista'&&state.queue?sinRepetirBanco(r,state.cola):r}
 if(body.operacion==='lista')return sinRepetirBanco(await window.DcarelaFirebase.assistantRequest(body),state.cola);
 if(!['confirma','ignora','reabre','enlaza_venta'].includes(body.operacion))throw new Error('Este cambio necesita conexión completa. No se guardó nada.');
 return anotaEnCola(body);
}
function announceFinanceConnection(ready){
 syncRibbon();
 window.dispatchEvent(new CustomEvent('dcarela:finanzas-connection',{detail:{ready}}));
}
async function checkFinanceConnection(){
 if(!isLive||!window.DCARELA_NUBE_URL||document.hidden||financeHealthInFlight||financeLoadInFlight||
   !window.DcarelaFirebase?.getCurrentUser?.()?.uid)return;
 financeHealthInFlight=true;
 const serial=loadSerial;
 try{
  const health=await readFinanceHealth();
  const key=financeHealthKey(health);
  if(serial!==loadSerial||financeLoadInFlight)return;
  if(!key){
   if(state.data&&!state.financeChecking){state.financeChecking=true;announceFinanceConnection(false);}
   return;
  }
  if(key!==appliedFinanceHealth||state.financeChecking){
   state.financeChecking=true;
   announceFinanceConnection(false);
   await load({health,reconnect:true});
  }else if(health.primaryConnected){
   recurEnvia();
   // Al volver la conexión, lo pendiente se confirma en segundos: se vuelve a mirar hasta que no quede.
   if(state.queue&&(state.colaError||state.cola?.some(enEspera))){
    const antes=JSON.stringify(state.cola);await leeCola();
    if(serial===loadSerial&&JSON.stringify(state.cola)!==antes)await load({silent:true});
   }
   const inbox=window.DcarelaInboxFiscal?.getState?.();
   if(inbox?.data?.inboxFromCopy||inbox?.activeModal?.payload?.fromCopy)announceFinanceConnection(true);
  }
 }finally{financeHealthInFlight=false}
}
function liveRibbonText(){
 if(state.queue)return textoCinta({copyAt:state.copyAt,pendientes:colaVista().pendientes,rechazados:colaVista().rechazados.length,error:state.colaError});
 if(state.copyAt)return 'Copia sin conexión · solo lectura';
 const eco=window.DcarelaInboxFiscal?.getEcosystemSummary?.();
 const onlineDevices=eco?.onlineDevices??(state.liveConn?.devices||[]).filter(d=>d?.status==='activa'&&d?.last_seen_at&&(Date.now()-Date.parse(d.last_seen_at))<600000).length;
 const hasShift=Boolean(eco?.hasOpenShift||state.liveConn?.openShifts?.length);
 const bridgeOn=Boolean(eco?.bridgeOnline);
 if(onlineDevices>0&&bridgeOn)return `Base + Caja (${onlineDevices} PC) + CRM`;
 if(onlineDevices>0)return `Base + Caja POS (${onlineDevices} PC)`;
 if(hasShift)return `Base + Turno abierto + CRM`;
 if(bridgeOn)return `Base + CRM en línea`;
 return canRegister()?'Base · Caja y CRM listos':'Solo lectura en este origen';
}
function renderFinanceRibbon(){
 if(!isLive)return `<div class="demo-ribbon"><span><span class="dot"></span><strong>PROTOTIPO</strong> · ${esc(branchDisplayName())}</span><span>Sin conexión real</span></div>`;
 if(emulatorWritesAllowed())return '<div class="demo-ribbon"><span>Emulador Firebase aislado</span><span>Datos ficticios</span></div>';
 const when=value=>new Intl.DateTimeFormat('es-DO',{dateStyle:'short',timeStyle:'short',timeZone:'America/Santo_Domingo'}).format(new Date(value));
 if(state.financeChecking)return `<div class="demo-ribbon" role="status"><span>Comprobando conexión · solo lectura</span><span>${esc(branchDisplayName())}</span></div>`;
 // 36.17: con todo en orden no hay cinta. Con cola, solo si hay copia, algo por confirmar, un rechazo o no se pudo comprobar.
 if(state.queue){const c=colaVista();if(!state.copyAt&&!state.colaError&&!c.pendientes&&!c.rechazados.length)return '';return `<div class="demo-ribbon" role="status"><span>${esc(branchDisplayName())}</span><span id="v3526LiveRibbonRight">${esc(liveRibbonText())}</span></div>`}
 if(state.copyAt)return `<div class="demo-ribbon" role="status"><span><span class="dot"></span><strong>SERVICIOS SIN CONEXIÓN</strong> · solo lectura · ${esc(branchDisplayName())}</span><span>Copia del ${esc(when(state.copyAt))}</span></div>`;
 if(state.ledgerReadAt||canRegister())return '';
 return `<div class="demo-ribbon" role="status"><span>${window.DCARELA_NUBE_URL?'Libro en Servicios':'Libro financiero'} · ${esc(branchDisplayName())}</span><span id="v3526LiveRibbonRight">${esc(liveRibbonText())}</span></div>`;
}
// La cinta aparece y se quita sin volver a montar el encabezado.
function syncRibbon(){
 const cur=document.querySelector('#app .demo-ribbon'),html=renderFinanceRibbon();
 if(cur){if(html)cur.outerHTML=html;else cur.remove()}
 else if(html)document.querySelector('#app .topbar')?.insertAdjacentHTML('afterend',html);
}
function renderHeader(){return `<header class="topbar"><div class="brand-block"><img class="brand-logo" src="./icons/dcarela-logo.png" width="38" height="38" alt="Logo D’ Carela ${esc(branchDisplayName())}"><div><div class="brand-title">D’ Carela</div><div class="brand-sub">${isPlazaBranch()?'PLAZA ARTESANAL':'CENTRAL'} · FINANZAS</div></div></div><div class="top-actions">
 <button class="round-button${appRefreshing?' is-spinning':''}${appUpdateWaiting?' has-update':''}" data-do="refresh" aria-label="Buscar actualización de la app y actualizar datos" title="Actualizar la app, Caja y CRM (v${APP_VERSION})">${ico('refresh')}</button>${entryBtnHtml()}
 </div></header>${renderFinanceRibbon()}`}
function renderBottom(){const nav=[['home','house','Resumen'],['finance','bars','Finanzas'],['debts','clock','Pagos'],['facturador','receipt','Facturador'],['more','tools','Más']];const selected=state.route?'more':state.tab;
 if(state.authRequired||(isLive&&state.loading&&!state.data))return '';
 const selIdx=Math.max(0,nav.findIndex(([id])=>id===selected));
 return `<nav class="bottom-nav has-facturador" aria-label="Navegación principal" style="--idx:${selIdx}"><span class="nav-glow" aria-hidden="true"></span>${nav.map(([id,icon,label])=>`<button class="tab-button ${id===selected?'is-active':''}" data-do="tab" data-tab="${id}" ${id===selected?'aria-current="page"':''}><span class="tab-icon">${ico(icon)}</span><span class="tab-label">${label}</span></button>`).join('')}</nav>${fabHtml()}`}
function summaryCard(){const balances=core.accountTotalsByCurrency(accounts(),rows());const dop=balances.find(x=>x.currency==='DOP');const usd=balances.find(x=>x.currency==='USD');const t=monthTotals('DOP'),quedo=t.ingresos_centavos-t.gastos_centavos,viejo=gastosDeHistorial('DOP').reduce((s,m)=>s+m.monto_centavos,0);
 return `<div class="hero"><span class="bloom" aria-hidden="true"></span><div class="hero-label">Saldo de cuentas incluidas · DOP</div>${animNumeral(dop?.centavos??0,'DOP',{max:88,min:52,cls:'hero-main balance-text animated-amount'})}${usd?`<div class="hero-usd">Saldo separado en USD: ${animMoney(usd.centavos,'USD')}</div>`:''}
 <p class="mes-linea"><span>Entró <strong class="income-text">${animMoney(t.ingresos_centavos,'DOP')}</strong> ·</span> <span>Salió <strong class="expense-text">${animMoney(t.gastos_centavos,'DOP')}</strong> ·</span> <span>Quedó <strong class="${quedo>=0?'income-text':'expense-text'}">${animMoney(quedo,'DOP')}</strong></span></p>${viejo?`<p class="mes-nota">Incluye ${moneyText(viejo,'DOP')} de historial: no movió el saldo.</p>`:''}</div>`}
// Íconos institucionales entregados en el ZIP original; sin redibujar sus marcas.
const BANK_ASSETS=Object.freeze({popular:'popular',banreservas:'banreservas',bhd:'bhd',qik:'qik'});
function bankKey(a){
 const claimed=String(a.logo||a.banco||a.bank||a.codigo_banco||'').trim().toLowerCase();
 if(Object.hasOwn(BANK_ASSETS,claimed))return claimed;
 const name=String(a.nombre||'').toLocaleLowerCase('es');
 if(/banreservas|banco de reservas/.test(name))return 'banreservas';
 if(/popular/.test(name))return 'popular';
 if(/\bbhd\b/.test(name))return 'bhd';
 if(/\bqik\b/.test(name))return 'qik';
 return null;
}
const inicialesDe=n=>{const w=String(n||'').trim().split(/\s+/).filter(Boolean);return ((w[0]?.[0]||'')+(w.length>1?w[1][0]:(w[0]?.[1]||''))).toUpperCase()};
// Cuentas genéricas: dos iniciales, sin logos de bancos (DISENO-ESTETICO §3.7 y §6.12).
function accountBadge(a,large=false){
 const cls=`account-icon glass-icon ${large?'large':''}`;
 return `<span class="${cls}" data-kind="${esc(a?.tipo||'efectivo')}" aria-hidden="true"><span class="initials">${esc(inicialesDe(a?.nombre))}</span></span>`;
}
const porCuadrar=a=>a?.tipo==='tarjeta_credito'&&situacionTarjeta(accountBalance(a),0,aFavorConfirmado(a,rows())).sinCuadrar;
function accountRows(list=accounts()){return list.map(a=>porCuadrar(a)?`<button class="account-row" data-do="account" data-id="${esc(a.id)}">${accountBadge(a)}<span class="row-copy"><b>${esc(a.nombre)}</b><small>Tarjeta de crédito · ${a.moneda}</small></span><span class="row-amount warning-text">Falta cuadrar<span class="tiny">esta tarjeta</span></span></button>`:`<button class="account-row" data-do="account" data-id="${esc(a.id)}">${accountBadge(a)}<span class="row-copy"><b>${esc(a.nombre)}</b><small>${a.tipo==='tarjeta_credito'?'Tarjeta de crédito':a.tipo==='banco'?'Cuenta bancaria':'Efectivo'} · ${a.moneda}${a.incluir_en_total===false?' · Excluida del total':''}</small></span><span class="row-amount ${accountBalance(a)<0?'expense-text':'balance-text'}"><span title="${moneyText(accountBalance(a),a.moneda)}">${animMoney(accountBalance(a),a.moneda,{compact:Math.abs(accountBalance(a))>=100000000})}</span><span class="tiny">${a.tipo==='tarjeta_credito'?'Deuda / saldo':'Ver historial'}</span></span></button>`).join('')}
function movementsUI(list,limit=null){const show=limit?list.slice(0,limit):list;if(!show.length)return '<div class="empty">Sin movimientos para este filtro.</div>';
 return show.map(m=>{const pfx=m.tipo==='gasto'?'−':m.tipo==='ingreso'?'+':'';return `<button class="movement-row ${m.estado==='anulado'?'is-void':''}" data-do="movement" data-id="${esc(m.id)}"><span class="cat-bubble ${esc(m.tipo)}" aria-hidden="true">${ico(m.tipo==='ingreso'?'inflow':m.tipo==='gasto'?'outflow':'arrows','sm')}</span><span class="row-copy"><b>${esc(movementTitle(m))}</b><small>${esc(cat(m.categoria_id)?.nombre||(m.tipo==='transferencia'?'Transferencia':'Sin categoría'))} · ${esc(account(m.cuenta_id)?.nombre||'Cuenta')}${m.historial===true?' · Historial, no mueve el saldo':''}${m.estado==='anulado'?' · Anulado':''}</small></span><span class="row-amount ${m.tipo} ${m.tipo==='ingreso'?'income-text':m.tipo==='gasto'?'expense-text':'warning-text'}"><span title="${moneyText(m.monto_centavos,curr(m))}">${animMoney(m.monto_centavos,curr(m),{compact:m.monto_centavos>=100000000,prefix:pfx})}</span><span class="tiny">${esc(m.fecha?.slice(8,10)||'')}</span></span></button>`;}).join('')}
function groupedByDate(list){if(!list.length)return '<div class="card"><div class="empty">No hay movimientos en este periodo.</div></div>';const bucket=new Map();for(const m of list){const key=String(m.fecha||'');if(!bucket.has(key))bucket.set(key,[]);bucket.get(key).push(m)}
 return [...bucket.entries()].sort(([a],[b])=>b.localeCompare(a)).map(([day,items])=>{const valid=/^\d{4}-\d{2}-\d{2}$/.test(day);const isoDay=valid?new Date(`${day}T12:00:00Z`).getUTCDay():0;const dayNum=valid?day.slice(8):'—';const dayWk=valid?['dom','lun','mar','mié','jue','vie','sáb'][isoDay]:'—';const dayFull=valid?weekDay(day):'Sin fecha';const dayNice=valid?niceDay(day):'Fecha no verificada';const curList=[...new Set(items.map(curr))];const byCurrency=curList.map(c=>{const sub=valid?core.summarizeMovements(items.filter(m=>curr(m)===c),day,day):{ingresos_centavos:0,gastos_centavos:0};return moneyText(sub.ingresos_centavos-sub.gastos_centavos,c)}).join(' · ');const byCurrencyHtml=curList.map(c=>{const sub=valid?core.summarizeMovements(items.filter(m=>curr(m)===c),day,day):{ingresos_centavos:0,gastos_centavos:0};return animMoney(sub.ingresos_centavos-sub.gastos_centavos,c)}).join(' · ');const curSub=valid?core.summarizeMovements(items.filter(m=>curr(m)===state.currency),day,day):{ingresos_centavos:0,gastos_centavos:0};return `<div class="date-section"><div class="date-head"><div class="date-box"><b>${dayNum}</b><small>${dayWk}</small></div><div class="date-heading"><b>${esc(dayFull)}</b><small>${esc(dayNice)}</small></div><span class="date-net ${items.length&&curSub.ingresos_centavos>=curSub.gastos_centavos?'income-text':'expense-text'}" title="${esc(byCurrency)}">${byCurrencyHtml}</span></div><div class="card">${movementsUI(items)}</div></div>`}).join('')}
function flowChart(currency=state.currency){const groups=simple.group(getMonthRows(currency),state.month,'day',accountCurrencies()).reverse();
 if(!groups.length)return '<div class="empty">Sin movimientos para graficar este mes.</div>';
 const entries=groups.map(g=>({day:g.key,income:g.currencies[currency]?.income||0,expense:g.currencies[currency]?.expenses||0}));
 const max=Math.max(1,...entries.flatMap(e=>[e.income,e.expense]));const left=3,right=357,top=12,bottom=106;
 const x=i=>left+i*(right-left)/Math.max(1,entries.length-1);
 const y=v=>bottom-Math.sqrt(Math.max(0,v)/max)*(bottom-top);
 const path=kind=>entries.map((e,i)=>`${i?'L':'M'}${x(i).toFixed(1)} ${y(e[kind]).toFixed(1)}`).join(' ');
 const marks=[0,Math.floor((entries.length-1)/2),entries.length-1].filter((v,i,a)=>a.indexOf(v)===i);
 return `<section class="flow-panel" aria-label="Tendencia diaria de ${esc(longMonth(state.month))}"><div class="flow-head"><h2>Movimiento del mes</h2><small>${esc(currency)} · ${entries.length} días con actividad</small></div><div class="wipe"><div class="wipe-a"><div class="wipe-b"><svg class="flow-svg" viewBox="0 0 360 138" role="img" aria-label="Ingresos y gastos confirmados por día"><path class="flow-grid" d="M3 12H357 M3 59H357 M3 106H357"/><path class="flow-income" pathLength="1" d="${path('income')}"/><path class="flow-expense" pathLength="1" d="${path('expense')}"/>${marks.map(i=>`<text x="${x(i).toFixed(1)}" y="128" text-anchor="${i===0?'start':i===entries.length-1?'end':'middle'}">${entries[i].day.slice(8)}</text>`).join('')}</svg></div></div></div><div class="flow-legend"><span>— Ingresos</span><span>┄ Gastos</span></div></section>`}
function categoryChart(currency=state.currency){const b=simple.breakdown(rows(),state.month,'gasto',currency,categoryMap(),accountCurrencies());
 return `<section class="category-panel"><div class="section-head"><h2>Gastos por categoría</h2><small>${esc(currency)}</small></div>${b.items.length?b.items.slice(0,5).map(item=>`<div class="category-bar-row"><div class="category-bar-head"><span class="category-bar-label">${catBadge(item,'gasto')}<span>${esc(item.nombre)}</span><small class="cat-pct">${animInt(item.porcentaje,'%')}</small></span><strong>${animMoney(item.centavos,currency)}</strong></div><div class="category-track"><span style="width:${Math.max(1,item.porcentaje)}%"></span></div></div>`).join(''):'<div class="empty">Sin gastos en este periodo.</div>'}</section>`}
function dashboardSignals(){const t=monthTotals('DOP'),income=t.ingresos_centavos,expense=t.gastos_centavos;
 const budgets=state.data?.budgets||[];const healthy=budgets.filter(b=>{const spent=core.summarizeMovements(rows().filter(m=>m.categoria_id===b.categoria_id),`${state.month}-01`,`${state.month}-31`).gastos_centavos;return b.monto_centavos>0&&spent*100/b.monto_centavos<Number(b.alerta_porcentaje||85)}).length;
 const signals=[['Margen disponible',income?animInt(Math.round((income-expense)*100/income),'%'):'—',income?Math.max(0,Math.min(100,Math.round((income-expense)*100/income))):0],['Cobertura de gastos',expense?animInt(Math.round(income*100/expense),'%'):'—',expense?Math.max(0,Math.min(100,Math.round(income*100/expense))):0],['Presupuestos sanos',budgets.length?`${healthy} de ${budgets.length}`:'Sin presupuestos',budgets.length?healthy*100/budgets.length:0]];
 return `<section class="signals-panel"><div class="section-head"><h2>Indicadores</h2><small>${esc(longMonth(state.month))}</small></div>${signals.map(([label,value,pct])=>`<div class="signal-row"><div><span>${label}</span><strong>${value}</strong></div><div class="category-track"><span style="width:${pct}%"></span></div></div>`).join('')}</section>`}
// 36.17 · Los tres registros y «Subir factura», a la vista en el Resumen. Sin permiso de registrar solo queda la factura.
function quickActions(){const b=(type,ic,label,cls)=>`<button class="quick-action ${cls}" type="button" data-do="quick" data-type="${type}"><span class="quick-icon">${ico(ic)}</span><span>${label}</span></button>`;
 const registros=canWriteMovement()?b('gasto','outflow','Gasto','expense')+b('ingreso','inflow','Ingreso','income')+b('transferencia','arrows','Transferir','transfer'):'';
 return `<nav class="quick-actions" aria-label="Acciones rápidas">${registros}<button class="quick-action bills" type="button" data-do="subir-factura"><span class="quick-icon">${ico('camera')}</span><span>Subir factura</span></button></nav>`}
// 36.04 · Manda la foto o el PDF de una factura a la carpeta del mes; la hoja la pone v35-26-inbox-fiscal.js.
const botonSubirFactura=()=>`<button class="secondary-btn full" type="button" data-do="subir-factura">${ico('camera','sm')} Subir factura</button>`;
// 36.14 · La tarjeta de crédito, con su deuda y «Pagar tarjeta», a la vista en el Resumen.
const tarjetasVista=()=>money.creditCardSchedule({accounts:accounts(),cards:state.data?.cards||[],movements:active(),asOf:today}).map(x=>({id:x.accountId,nombre:x.account.nombre,moneda:x.currency,saldo:accountBalance(x.account),aFavor:aFavorConfirmado(x.account,rows()),limite:Number(x.card.limite_credito_centavos||0),vence:x.due}));
const puedePagarTarjeta=t=>canWriteMovement()&&(!isLive||t.moneda==='DOP');
const tarjetasHtml=(lista=tarjetasVista(),compacta=false)=>lista.map(t=>htmlTarjetas([t],{esc,dinero:(c,m)=>moneyText(c,m),dia:niceDayShort,pagar:puedePagarTarjeta(t),cuadrar:canWriteMovement(),compacta})).join('');
// 35.23 · Lo que hay que pagar ya (vencido y de este mes), con «Pagar» al lado: los compromisos dejan de estar escondidos en «Más».
function avisoCajaSinLeer(){return state.data?.obligacionesCajaSinLeer?'<div class="notice warning" role="status">No se pudieron leer las obligaciones de la Caja: el total por pagar puede estar incompleto.</div>':''}
function upcomingPayments(){
 // 36.17: lo que vence en 7 días desde hoy entra aunque sea de otro mes u otro año.
 const end=`${state.month}-31`,pronto=new Date(Date.parse(`${today}T12:00:00Z`)+7*864e5).toISOString().slice(0,10);
 const debidos=debtCatalog().allRows.filter(x=>{const a=debtDueInfo(x).amount;return x.source!=='tarjeta'&&x.due&&(x.due<=end||x.due<=pronto)&&(a==null||a>0)});
 const list=debidos.filter(x=>!sinAviso(x)).sort((a,b)=>String(a.due).localeCompare(String(b.due))).slice(0,3);
 const ocultos=debidos.filter(x=>qaOcultos().tiene(qaHuella(x))).length;
 if(!list.length&&!ocultos)return avisoCajaSinLeer();
 const can=canWriteBranch();
 return `${avisoCajaSinLeer()}<div class="section-head"><h2>Por pagar</h2><button class="text-link" type="button" data-do="route" data-route="debts">${ocultos?`${ocultos} ${ocultos===1?'aviso oculto':'avisos ocultos'} · `:''}Ver todos</button></div>${list.length?`<div class="card">${list.map(x=>{const late=Boolean(x.due&&x.due<today),disp=debtDueInfo(x),nota=[disp.kind==='sin_cuota'?'Sin cuota definida':'',disp.atrasada?avisoAtraso(x.due):'',debeEnTotal(disp)].filter(Boolean).join(' · ');
  return `<div class="pay-row ${late?'late':''}">${dateBlock(x.due,late)}<button class="pay-copy" type="button" data-do="debt" data-id="${esc(x.id)}"><b>${esc(x.name)}</b><small>${late?'Vencido · ':''}${x.due?esc(new Intl.DateTimeFormat('es-DO',{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(`${x.due}T12:00:00Z`))):'Configurar fecha de pago'}${nota?' · '+esc(nota):''}</small></button><span class="pay-amount">${disp.amount==null?'—':animMoney(disp.amount,'DOP')}</span>${can||(x.source==='tarjeta'&&canWriteMovement())?`<button class="pay-btn" type="button" data-do="debt-pay" data-id="${esc(x.id)}">Pagar</button>`:''}${botonQuitar(x)}</div>`}).join('')}</div>`:''}`}
// Los gastos de antes de un cuadre suman en su mes sin haber movido el saldo: se dice cuánto es, para que las cifras se expliquen.
const gastosDeHistorial=currency=>getMonthRows(currency).filter(m=>m.historial===true&&m.tipo==='gasto'&&m.afecta_resultado!==false&&core.isActiveMovement(m));
function historialNote(currency=state.currency){const l=gastosDeHistorial(currency);
 return l.length?`<p class="soft-note">Los gastos incluyen ${moneyText(l.reduce((s,m)=>s+m.monto_centavos,0),currency)} de historial (${l.length} de antes de un cuadre): cuentan en el mes, pero no movieron el saldo.</p>`:''}
// 36.17: en el Resumen, la tarjeta solo si se debe o falta cuadrarla.
const tarjetaPendiente=t=>{const s=situacionTarjeta(t.saldo,t.limite,t.aFavor);return s.sinCuadrar||s.deuda<0};
function renderHome(){const acct=accounts().filter(a=>a.estado!=='eliminada');
 return `<main class="page" id="main" data-v3526-page="home"><section class="screen-intro" style="display:flex;justify-content:space-between;align-items:center;gap:10px"><div><h1 class="page-title">Resumen</h1><div class="subline">${esc(branches[state.business]||state.business)} · ${esc(longMonth(state.month))}</div></div>${botonBuscar()}</section>
 ${summaryCard()}${quickActions()}${tarjetasHtml(tarjetasVista().filter(tarjetaPendiente),true)}${ypTarjeta()}${colaHtml()}<div id="autoAviso"></div>
 ${inventarioHomeHtml()}
 ${upcomingPayments()}
 <div class="section-head"><h2>Cuentas</h2><small>${acct.length}</small></div><div class="card">${accountRows(acct)}</div>
 <div class="section-head"><h2>Últimos movimientos</h2><button class="text-link" type="button" data-do="tab" data-tab="finance">Ver todo</button></div><div class="card">${movementsUI(active().slice(0,3))}</div></main>`}
function periodPicker(){
 if(state.financeView==='ano')return `<div class="month-swipe year-picker" role="group" aria-label="Año ${esc(state.year)}"><button class="year-step-btn" type="button" data-do="prev-year" aria-label="Año anterior">${ico('back','sm')}</button><span>Año ${esc(state.year)}</span><button class="year-step-btn" type="button" data-do="next-year" aria-label="Año siguiente">${ico('chevron','sm')}</button></div>`;
 if(state.financeView==='personalizado')return `<div class="month-swipe range-banner" role="group" aria-label="Periodo personalizado ${esc(state.customFrom)} a ${esc(state.customTo)}"><span>${esc(niceDay(state.customFrom))} — ${esc(niceDay(state.customTo))}</span><small>${state.historyLoading?'Cargando base antigua…':'Base histórica completa'}</small></div>`;
 return `<div class="month-swipe" data-swipe="month" role="group" tabindex="0" aria-label="${esc(longMonth(state.month))}. Deslice horizontalmente para cambiar mes"><button class="year-step-btn" type="button" data-do="prev-month" aria-label="Mes anterior">${ico('back','sm')}</button><span>${esc(longMonth(state.month))}</span><button class="year-step-btn" type="button" data-do="next-month" aria-label="Mes siguiente">${ico('chevron','sm')}</button></div>`;
}
function financeFilterMenuHtml(){
 return `<div class="finance-filter-menu" role="group" aria-label="Más vistas">${MAS_VISTAS.map(([id,label])=>`<button data-do="view" data-view="${id}" class="${id===state.financeView?'selected':''}" ${id===state.financeView?'aria-current="true"':''}>${label}</button>`).join('')}<label class="filter-currency">Moneda<select name="currency" aria-label="Moneda de la vista">${currencyOption('DOP')}${currencyOption('USD')}</select></label></div>`;
}
function financeNavigation(){const otra=MAS_VISTAS.some(([id])=>id===state.financeView);
 return `<div class="finance-filter" data-swipe="view" role="group" tabindex="0" aria-label="${nombreVista(state.financeView)}. Deslice horizontalmente para cambiar vista"><div class="vista-seg">${VISTAS_A_LA_VISTA.map(([id,label])=>`<button type="button" data-do="view" data-view="${id}" class="${id===state.financeView?'selected':''}" aria-pressed="${id===state.financeView}">${label}</button>`).join('')}</div><button type="button" class="vista-mas ${otra?'selected':''}" data-do="filter-toggle" aria-expanded="${state.financeFilterOpen}"><span>${otra?nombreVista(state.financeView):'Más vistas'}</span>${ico('filter','sm')}</button></div>${state.financeFilterOpen?financeFilterMenuHtml():''}`}
const DAY_LOUPE_RADIUS=15,DAY_SLOT_WIDTH=52;
function computeLoupeSlotMetrics(distanceSlots){
 const d=Math.abs(Number(distanceSlots)||0);
 const focus=d>=0.92?0:0.5*(1+Math.cos(Math.PI*Math.min(1,d/0.92)));
 const lensRatio=d<=0.18?1:d>=0.64?0:1-(d-0.18)/0.46;
 const scale=Number((0.84+0.13*Math.max(0,1-d*0.25)+0.17*focus).toFixed(4));
 const numScale=Number((0.92+0.26*focus).toFixed(4));
 const dayScale=Number((0.94+0.08*focus).toFixed(4));
 return {focus,lensRatio,scale,numScale,dayScale,inLens:lensRatio>=0.48};
}
function loupeTrackDays(centerDay){
 return Array.from({length:DAY_LOUPE_RADIUS*2+1},(_,i)=>nDay(centerDay,i-DAY_LOUPE_RADIUS));
}
function renderLoupeButtonsHtml(centerDay,selectedDay=centerDay){
 const days=loupeTrackDays(centerDay);
 const centerIdx=DAY_LOUPE_RADIUS;
 const isDark=state.theme==='dark';
 return days.map((day,idx)=>{
  const m=computeLoupeSlotMetrics(idx-centerIdx);
  const r=Math.round((isDark?176:56)+((isDark?11:255)-(isDark?176:56))*m.lensRatio);
  const g=Math.round((isDark?184:50)+((isDark?13:255)-(isDark?184:50))*m.lensRatio);
  const b=Math.round((isDark?196:40)+((isDark?16:255)-(isDark?196:40))*m.lensRatio);
  return `<button type="button" tabindex="${day===selectedDay?0:-1}" class="daily-day ${day===selectedDay?'active':''} ${m.inLens?'in-lens':''}" data-do="select-day" data-day="${day}" data-idx="${idx}" ${day===selectedDay?'aria-current="date"':''} style="--loupe-scale:${m.scale};--loupe-num:${m.numScale};--loupe-day:${m.dayScale};color:rgb(${r},${g},${b})"><small>${esc(weekDay(day).slice(0,3))}</small><strong>${Number(day.slice(8))}</strong></button>`;
 }).join('');
}
function totalsInnerHtml(){
 let t,scope,label;
 if(state.financeView==='diario'){t=core.summarizeMovements(getMonthRows(),state.day,state.day);scope='del día';label=`del ${niceDay(state.day)}`;}
 else if(state.financeView==='ano'){t=rangeTotals(`${state.year}-01-01`,`${state.year}-12-31`);scope='del año';label=`del año ${state.year}`;}
 else if(state.financeView==='personalizado'){const f=state.customFrom<=state.customTo?state.customFrom:state.customTo;const to=state.customFrom<=state.customTo?state.customTo:state.customFrom;t=rangeTotals(f,to);scope='del periodo';label=`de ${f} a ${to}`;}
 else{t=monthTotals();scope='del mes';label=`de ${longMonth(state.month)}`;}
 return {label,html:`<div><small>Ingresos ${scope}</small><strong class="income-text" title="${moneyText(t.ingresos_centavos,state.currency)}">${animMoney(t.ingresos_centavos,state.currency,{compact:t.ingresos_centavos>=100000000,prefix:'+'})}</strong></div><div><small>Gastos ${scope}</small><strong class="expense-text" title="${moneyText(t.gastos_centavos,state.currency)}">${animMoney(t.gastos_centavos,state.currency,{compact:t.gastos_centavos>=100000000,prefix:'−'})}</strong></div><div><small>Resultado ${scope}</small><strong class="${t.ingresos_centavos>=t.gastos_centavos?'income-text':'expense-text'}">${animMoney(t.ingresos_centavos-t.gastos_centavos,state.currency,{compact:Math.abs(t.ingresos_centavos-t.gastos_centavos)>=100000000})}</strong></div>`};
}
function totalsUI(){
 const {label,html}=totalsInnerHtml();
 return `<div class="triple-summary" role="group" aria-label="Totales ${esc(label)}">${html}</div>`;
}
function renderDay(){
 const selected=active().filter(r=>r.fecha===state.day&&curr(r)===state.currency);
 const centerIdx=DAY_LOUPE_RADIUS;
 const initTx=-((centerIdx+0.5)*DAY_SLOT_WIDTH);
 return `<section class="daily-picker" aria-label="Seleccionar día"><div class="daily-picker-head"><div><small>DÍA SELECCIONADO</small><strong>${esc(niceDay(state.day))}</strong></div><label class="daily-calendar" aria-label="Elegir fecha en calendario">${ico('calendar','sm')}<input name="finance-day" type="date" value="${state.day}" aria-label="Elegir fecha"></label></div><div class="daily-loupe-shell" data-swipe="day-loupe" data-center-index="${centerIdx}" data-slot-width="${DAY_SLOT_WIDTH}" role="listbox" aria-label="Deslice horizontalmente para pasar por los días"><div class="daily-loupe-lens" aria-hidden="true"></div><div class="daily-loupe-track" style="transform:translate3d(${initTx}px,-50%,0)">${renderLoupeButtonsHtml(state.day,state.day)}</div></div><p class="daily-hint">Deslice para pasar por cada día</p></section><div id="v3526DayCutSlot"></div><div class="section-head finance-day-head"><h2>Movimientos del día</h2><small>${selected.length}</small></div><div class="card finance-day-movements">${movementsUI(selected)}</div>`;
}
function renderCalendar(){const cm=money.calendar(getMonthRows(),state.month);const byDate=Object.fromEntries(cm.cells.filter(c=>!c.outside).map(c=>[c.date,c]));
 // El motor del calendario trabaja con una sola moneda aquí (filtrada antes).
 const cells=cm.cells.map(c=>c.outside?'<span class="day-cell outside" aria-hidden="true"></span>':`<button class="day-cell ${state.day===c.date?'active':''} ${c.date===today?'today':''}" data-do="day" data-day="${c.date}" aria-label="${c.day} de ${longMonth(state.month)}"><span class="day-number">${c.day}</span>${c.income?`<span class="tiny-num income">${moneyText(c.income,state.currency,true)}</span>`:'<span class="tiny-num">&nbsp;</span>'}${c.expenses?`<span class="tiny-num expense">${moneyText(c.expenses,state.currency,true)}</span>`:'<span class="tiny-num">&nbsp;</span>'}</button>`).join('');
 const selected=active().filter(m=>m.fecha===state.day&&curr(m)===state.currency);return `<div class="card calendar-card"><div class="weekdays">${['L','M','X','J','V','S','D'].map(d=>`<span>${d}</span>`).join('')}</div><div class="calendar-grid">${cells}</div></div><div class="section-head finance-cal-head"><h2>${niceDay(state.day)}</h2><small>${selected.length} movimientos</small></div><div class="card finance-cal-movements">${movementsUI(selected)}</div>`}
function periodGroups(which){const list=simple.group(getMonthRows(),state.month,which,accountCurrencies());if(!list.length)return '<div class="card"><div class="empty">Sin movimientos en este mes.</div></div>';
 return `<div class="period-stack">${list.map(g=>{const sums=g.currencies[state.currency]||{income:0,expenses:0,result:0};const top=sums.income+sums.expenses;const incomePercent=top>0?Math.round(sums.income*100/top):0;return `<section class="period-card"><div class="period-line"><span>${which==='week'?`Semana del ${esc(niceDay(g.key))}`:esc(longMonth(state.month))}</span></div><div class="horizontal-bar"><span class="gain" style="width:${incomePercent}%"></span><span class="spend" style="width:${100-incomePercent}%"></span></div><div class="period-values"><span class="income-text">${animMoney(sums.income,state.currency,{prefix:'+'})}</span><span class="expense-text">${animMoney(sums.expenses,state.currency,{prefix:'−'})}</span></div><div class="soft-note" style="margin-bottom:0">Resultado ${animMoney(sums.result,state.currency)}</div>${masOpciones('per-'+esc(g.key),`<div class="period-detail">${groupedByDate(g.items.filter(m=>curr(m)===state.currency))}</div>`,`Movimientos · ${g.items.length}`,sinResolver(g.items))}</section>`}).join('')}</div>`}
function renderFinSummary(){const t=monthTotals();
 return `${flowChart()}<div class="section-head"><h2>Detalle del periodo</h2></div><div class="card"><div class="info-line"><span>Ingresos</span><strong class="income-text">${animMoney(t.ingresos_centavos,state.currency,{compact:t.ingresos_centavos>=100000000})}</strong></div><div class="info-line"><span>Gastos</span><strong class="expense-text">${animMoney(t.gastos_centavos,state.currency,{compact:t.gastos_centavos>=100000000})}</strong></div><div class="info-line"><span>Resultado</span><strong>${animMoney(t.ingresos_centavos-t.gastos_centavos,state.currency,{compact:Math.abs(t.ingresos_centavos-t.gastos_centavos)>=100000000})}</strong></div></div>${historialNote()}${categoryChart()}${masOpciones('fin-movs',`${groupedByDate(active().filter(r=>matchingMonth(r)&&curr(r)===state.currency))}<p class="soft-note">Los resultados no incluyen transferencias entre cuentas.</p>`,`Movimientos del mes · ${t.movements.length}`,sinResolver(t.movements))}`}
function getStat(){return simple.breakdown(rows(),state.month,state.statsType,state.currency,categoryMap(),accountCurrencies())}
// Barras por categoría, de mayor a menor (el dueño no quiere gráficos de pastel, 22/12/2026).
function renderStatsBodyHtml(){const b=getStat(),gasto=state.statsType==='gasto',tono=gasto?'expense-text':'income-text';
 return `<section class="category-panel" style="margin-top:12px"><div class="section-head"><h2>Total ${gasto?'gastos':'ingresos'}</h2><strong class="${tono}">${animMoney(b.total,state.currency)}</strong></div>${b.items.map(x=>`<div class="category-bar-row"><div class="category-bar-head"><span class="category-bar-label">${catBadge(x,state.statsType)}<span>${esc(x.nombre)}<small class="cat-pct cat-pct-abajo">${animInt(x.porcentaje,'%')} · ${x.movimientos} mov.</small></span></span><strong class="${tono}">${animMoney(x.centavos,state.currency)}</strong></div><div class="category-track"><span style="width:${x.centavos>0?Math.max(1,x.porcentaje):0}%"></span></div></div>`).join('')||'<div class="empty">No hay categorías para el filtro.</div>'}<div class="soft-note">${longMonth(state.month)}</div></section>`}
function renderStats(){return `<div class="mini-switch" role="group" aria-label="Estadística de ingresos o gastos"><button data-do="stats-type" data-type="gasto" class="${state.statsType==='gasto'?'active':''}">Gastos</button><button data-do="stats-type" data-type="ingreso" class="${state.statsType==='ingreso'?'active':''}">Ingresos</button></div><div id="stats-dynamic-body">${renderStatsBodyHtml()}</div>`}
function availableYears(){
 const years=new Set([today.slice(0,4),String(Number(today.slice(0,4))-1),state.year]);
 for(const r of rows()){const y=String(r.fecha||'').slice(0,4);if(/^\d{4}$/.test(y))years.add(y);}
 return [...years].sort((a,b)=>b.localeCompare(a));
}
function renderYearDynamicHtml(){
 const yearRows=active().filter(r=>String(r.fecha||'').startsWith(`${state.year}-`)&&curr(r)===state.currency);
 const monthNames=['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
 const byMonth=Array.from({length:12},(_,idx)=>{
  const mKey=`${state.year}-${String(idx+1).padStart(2,'0')}`;
  const mRows=yearRows.filter(r=>String(r.fecha||'').startsWith(`${mKey}-`));
  const s=core.summarizeMovements(mRows,`${mKey}-01`,`${mKey}-31`);
  return {idx,mKey,label:monthNames[idx],income:s.ingresos_centavos,expense:s.gastos_centavos,count:mRows.length};
 }).filter(m=>m.count>0||m.mKey===state.month);
 const peak=Math.max(1,...byMonth.flatMap(m=>[m.income,m.expense]));
 const yearLimit=state.yearDetailLimit||20;
 return `<div class="section-head"><h2>Resumen mensual · ${esc(state.year)}</h2><small>${yearRows.length} movimientos</small></div>
 <div class="period-stack">${byMonth.length?byMonth.map(m=>{const top=m.income+m.expense;const pct=top>0?Math.round(m.income*100/top):0;return `<button type="button" class="period-card year-month-row" data-do="jump-month" data-month="${esc(m.mKey)}"><div class="period-line"><span>${esc(m.label)} ${esc(state.year)}</span><small>${m.count} mov.</small></div><div class="horizontal-bar"><span class="gain" style="width:${pct}%"></span><span class="spend" style="width:${top>0?100-pct:0}%"></span></div><div class="period-values"><span class="income-text">${animMoney(m.income,state.currency,{compact:m.income>=peak&&m.income>=1000000,prefix:'+'})}</span><span class="expense-text">${animMoney(m.expense,state.currency,{compact:m.expense>=1000000,prefix:'−'})}</span></div></button>`;}).join(''):'<div class="empty">Sin movimientos registrados en este año.</div>'}</div>
 ${masOpciones('ano-movs',`${groupedByDate(yearRows.slice(0,Math.min(yearLimit,120)))}${yearRows.length>yearLimit&&yearLimit<120?`<button type="button" class="secondary-btn full" data-do="year-more">Ver más movimientos</button>`:''}`,`Movimientos de ${esc(state.year)} · ${yearRows.length}`,sinResolver(yearRows))}`;
}
function renderYear(){
 const years=availableYears();
 return `<div class="search-chips year-chips" role="group" aria-label="Años disponibles">${years.map(y=>`<button type="button" class="chip ${y===state.year?'is-active':''}" data-do="select-year" data-year="${esc(y)}">${esc(y)}</button>`).join('')}${isLive&&!state.historyLoaded?`<button type="button" class="chip" data-do="load-full-history">${state.historyLoading?'Cargando base antigua…':'Cargar todo el historial'}</button>`:''}</div>
 <div id="year-dynamic-body">${renderYearDynamicHtml()}</div>`;
}
function renderCustomRangeResultsHtml(){
 const from=state.customFrom<=state.customTo?state.customFrom:state.customTo;
 const to=state.customFrom<=state.customTo?state.customTo:state.customFrom;
 const rangeRows=active().filter(r=>{const d=String(r.fecha||'');return d>=from&&d<=to&&curr(r)===state.currency;});
 return `<div class="section-head"><h2>Del ${esc(niceDayShort(from))} al ${esc(niceDayShort(to))}</h2><small>${rangeRows.length} movimientos</small></div>${groupedByDate(rangeRows)}`;
}
function renderCustomRange(){
 return `<section class="custom-range-panel" aria-label="Filtro personalizado por periodo">
  <div class="search-chips" role="group" aria-label="Rangos rápidos">
   <button type="button" class="chip" data-do="custom-preset" data-preset="7d">7 días</button>
   <button type="button" class="chip" data-do="custom-preset" data-preset="month">Este mes</button>
   <button type="button" class="chip" data-do="custom-preset" data-preset="90d">90 días</button>
   <button type="button" class="chip" data-do="custom-preset" data-preset="prev-year">${Number(today.slice(0,4))-1}</button>
   <button type="button" class="chip" data-do="custom-preset" data-preset="all">Todo</button>
  </div>
  ${masOpciones('fechas',`<div class="filter-grid filter-grid-dates">
   <div><label class="field-label" for="fin-custom-from">Desde</label><input class="field-control" id="fin-custom-from" type="date" name="finance-custom-from" value="${esc(state.customFrom)}"></div>
   <div><label class="field-label" for="fin-custom-to">Hasta</label><input class="field-control" id="fin-custom-to" type="date" name="finance-custom-to" value="${esc(state.customTo)}"></div>
  </div>`,'Elegir fechas')}
 </section>
 <div id="custom-range-results">${renderCustomRangeResultsHtml()}</div>`;
}
function financeContentHtml(){switch(state.financeView){case 'calendario':return renderCalendar();case 'semana':return `${flowChart()}<div class="section-head"><h2>Semanas del mes</h2></div>${periodGroups('week')}`;case 'mes':return `${flowChart()}${historialNote()}${categoryChart()}<div class="section-head"><h2>Día por día</h2></div>${groupedByDate(active().filter(r=>matchingMonth(r)&&curr(r)===state.currency))}`;case 'ano':return renderYear();case 'personalizado':return renderCustomRange();case 'resumen':return renderFinSummary();case 'estadisticas':return renderStats();default:return renderDay()}}
function renderFinance(){const content=financeContentHtml();
 return `<main id="main" class="page"><section class="screen-intro finance-intro" style="display:flex;justify-content:space-between;align-items:center;gap:10px"><h1 class="page-title">Finanzas</h1><span class="screen-kicker" style="margin-left:auto">${state.currency}</span>${botonBuscar()}</section>${periodPicker()}${financeNavigation()}${totalsUI()}${colaHtml()}<section class="finance-view-body" data-swipe="view" aria-label="${nombreVista(state.financeView)}. Deslice para cambiar de vista">${content}</section></main>`}
const botonBuscar=()=>`<button class="chip" type="button" data-do="open-search" aria-label="Buscar movimientos" style="min-height:44px;flex:none">${ico('search','sm')} Buscar</button>`;
// Se abre con todo el historial; desde una cuenta o tarjeta, ya filtrada.
function abreBusqueda(cuentaId){
 if(state.route!=='search')state.searchVuelve={tab:state.tab,route:state.route};
 state.search={query:'',type:'',category:'',from:'2018-01-01',to:initialMonthEnd,accountIds:cuentaId?[cuentaId]:accounts().map(a=>a.id)};
 state.searched=true;state.modal=null;state.tab='more';state.route='search';ensureFullHistory();render();window.scrollTo(0,0);
}
// La cantidad va junto al campo: con el teclado abierto la lista queda fuera de la vista.
const cuantosDe=html=>/<h2>Resultados<\/h2><small>([^<]*)<\/small>/.exec(html)?.[1]||'';
function pintaCuenta(slot){const el=document.getElementById('search-count');if(el)el.textContent=cuantosDe(slot.innerHTML)}
function pintaCuentaElegida(){
 const sel=document.getElementById('search-account');if(!sel)return;
 const ids=state.search.accountIds,varias=ids.length!==1&&ids.length!==accounts().length;
 if(varias&&!sel.querySelector('option[value="varias"]'))sel.add(new Option('Varias','varias'));
 sel.value=varias?'varias':ids.length===1?ids[0]:'';
}
// Solo la lista: el campo que se está escribiendo no se toca y el teclado no se cierra.
function pintaResultados(){
 const slot=document.getElementById('search-results-slot');if(!slot)return;
 state.searched=true;slot.innerHTML=searchResults();
 pintaCuenta(slot);
 window.dispatchEvent(new CustomEvent('dcarela:finanzas-rendered',{detail:{tab:state.tab,route:state.route,theme:state.theme,modal:state.modal,business:state.business,financeView:state.financeView,searchResultsOnly:true}}));
}
function searchResults(){if(!state.searched)return `<div class="card"><div class="empty">Seleccione los filtros y pulse Buscar movimientos.</div></div>`;
 const texto=state.search.query.trim(),q=sinAcento(texto);const found=rows().filter(m=>{
  const d=m.fecha||'';if(d<state.search.from||d>state.search.to)return false;
  if(state.search.type&&m.tipo!==state.search.type)return false;
  if(state.search.category&&m.categoria_id!==state.search.category)return false;
  if(state.search.accountIds.length===0||(!state.search.accountIds.includes(m.cuenta_id)&&!state.search.accountIds.includes(m.cuenta_destino_id)))return false;
  return money.matchesAmount(texto,m.monto_centavos)||[m.descripcion,m.nota,m.payee,cat(m.categoria_id)?.nombre,account(m.cuenta_id)?.nombre,account(m.cuenta_destino_id)?.nombre].some(v=>sinAcento(v).includes(q));
 }).sort((a,b)=>String(b.fecha||'').localeCompare(String(a.fecha||'')));
 const aviso=state.historyLoading?'<p class="soft-note" role="status">Cargando movimientos anteriores…</p>':state.historyError?'<p class="soft-note" role="status">No se pudieron cargar los movimientos anteriores: el resultado puede estar incompleto.</p>':'';
 return `${aviso}<div class="section-head"><h2>Resultados</h2><small>${found.length} ${found.length===1?'movimiento':'movimientos'}</small></div>${found.length>100?'<p class="soft-note">Se muestran los 100 más recientes. Escriba más para encontrar el que busca.</p>':''}${found.length?groupedByDate(found.slice(0,100)):'<div class="card"><div class="empty">No se encontraron movimientos con esos filtros.</div></div>'}`}
function searchChips(){
 const prevMonth=nMonth(initialMonth,-1),prevEnd=monthEndOf(prevMonth),d30=nDay(today,-29);
 const chips=[
  ['this-month','Este mes',state.search.from===`${initialMonth}-01`&&state.search.to===initialMonthEnd],
  ['last-month','Mes pasado',state.search.from===`${prevMonth}-01`&&state.search.to===prevEnd],
  ['30d','Últimos 30 días',state.search.from===d30&&state.search.to===today],
  ['all-time','Todo el historial',state.search.from<='2020-01-01'],
  ['gasto','Solo gastos',state.search.type==='gasto'],
  ['ingreso','Solo ingresos',state.search.type==='ingreso'],
  ['transferencia','Transferencias',state.search.type==='transferencia'],
  ['reset','Limpiar',false]
 ];
 // Los cuatro primeros (fechas) van a la vista; los de tipo y «Limpiar», plegados.
 return [chips.slice(0,4),chips.slice(4)].map(grupo=>`<div class="search-chips" role="group" aria-label="Filtros rápidos">${grupo.map(([id,label,active])=>`<button type="button" class="chip ${active?'is-active':''}" data-do="search-chip" data-chip="${id}" aria-pressed="${active?'true':'false'}">${label}</button>`).join('')}</div>`);
}
function renderSearch(fromTools=false){
 const q=state.search,prev=nMonth(initialMonth,-1),deChip=(q.from===`${initialMonth}-01`&&q.to===initialMonthEnd)||(q.from===`${prev}-01`&&q.to===monthEndOf(prev))||(q.from===nDay(today,-29)&&q.to===today)||q.from<='2020-01-01';
 const varias=q.accountIds.length>1&&q.accountIds.length<accounts().length;
 const conFiltro=Boolean(q.category)||varias;
 const [chipsFecha,chipsTipo]=searchChips(),lista=searchResults();
 return `<main id="main" class="page" data-v3526-page="buscar">${fromTools?routeHead('Buscar','Filtre el historial de su sucursal'):`<section class="screen-intro"><h1 class="page-title">Buscar</h1></section>`}${chipsFecha}<form id="search-form" class="card search-form-card"><label class="field-label" for="query" style="margin-top:0">Texto o monto</label><div class="search-input-wrapper">${ico('search')}<input class="field-control" id="query" name="search-query" value="${esc(state.search.query)}" placeholder="Ej. papel o 1500" autocomplete="off"></div><p class="soft-note" id="search-count" role="status">${cuantosDe(lista)}</p>
  <label class="field-label" for="search-account" style="margin-top:14px">Cuenta o tarjeta</label><select class="field-select" id="search-account" name="search-account"><option value="">Todas</option>${varias?'<option value="varias" selected>Varias</option>':''}${accounts().map(a=>`<option value="${esc(a.id)}" ${q.accountIds.length===1&&q.accountIds[0]===a.id?'selected':''}>${esc(a.nombre)}</option>`).join('')}</select>
  <label class="field-label" for="search-type" style="margin-top:14px">Tipo</label><select class="field-select" id="search-type" name="search-type"><option value="">Todos</option><option value="ingreso" ${state.search.type==='ingreso'?'selected':''}>Ingreso</option><option value="gasto" ${state.search.type==='gasto'?'selected':''}>Gasto</option><option value="transferencia" ${state.search.type==='transferencia'?'selected':''}>Transferencia</option></select>
  <div class="filter-grid filter-grid-dates" style="margin-top:14px"><div><label class="field-label" for="date-from">Desde</label><input class="field-control" type="date" name="from" id="date-from" value="${state.search.from}"></div><div><label class="field-label" for="date-to">Hasta</label><input class="field-control" type="date" name="to" id="date-to" value="${state.search.to}"></div></div>
 ${masOpciones('buscar',`${chipsTipo}<div class="search-advanced-fields" id="search-advanced-fields">
  <div class="search-accounts"><label class="field-label">Cuentas</label><button type="button" class="filter-trigger" data-do="accounts-filter"><span>${state.search.accountIds.length===accounts().length?'Todas las cuentas':`${state.search.accountIds.length} cuentas seleccionadas`}</span>${ico('chevron','sm')}</button></div>
  <label class="field-label" for="search-cat">Categoría</label><select class="field-select" id="search-cat" name="search-category"><option value="">Todas</option>${cats().map(c=>`<option value="${esc(c.id)}" ${state.search.category===c.id?'selected':''}>${esc(c.nombre)}</option>`).join('')}</select>
 </div>`,'Más opciones',conFiltro)}<button type="submit" class="primary-btn full" style="margin-top:16px">${ico('search','sm')} Buscar movimientos</button></form><p class="search-summary">Los anulados también aparecen.</p><div id="search-results-slot">${lista}</div></main>`}
// 36.17: lo principal arriba sin grupos; el resto, plegado en «Otras opciones». «Preguntas y reglas» sube si algo espera respuesta.
const moreGroups=()=>{const estado=autoDe().estado,hay=auto.cuantas(autoDe())>0,preguntas=['responder','check','Preguntas y reglas','Lo que espera su respuesta y lo que se hace solo'];return [
 ['',[...(canUseBancos()?[['bancos','bank','Bancos','Cuentas vinculadas, avisos y conciliación']]:[]),['conciliar','edit','Conciliar con una lista','Diga qué pagó y qué falta; usted revisa y aplica'],['recurrentes','repeat','Pagos recurrentes',auto.textoRecurrentes(estado)],...(estado&&hay?[preguntas]:[]),
  ...(canUseInventario()?[['Inventario',[['inventario','box','Inventario','Qué queda, entradas y fotos de facturas']]]]:[]).flatMap(([,items])=>items),['settings','settings','Ajustes','Apariencia, avisos, tasas y sesión']]],
 ['Otras opciones',[...(estado&&!hay?[preguntas]:[]),...(auto.interruptor(estado,'iosAtajos')!=='no'?[['iphone','bolt','Atajo del iPhone','Compras y SMS del banco sin escribirlos']]:[]),['budgets','target','Presupuestos','Límites y avance por categoría'],['cards','card','Tarjetas','Corte, pago y límite'],['search','search','Buscar movimientos','Por fecha, monto o categoría'],['books','book','Libros fiscales','Compras 606 y ventas 607'],['mail','mail','Correos y Códigos Cash','Cuentas de correo y transferencias'],['caja_crm','users','Caja y CRM en vivo','Turnos, chats y clientes']]]
]};
const plegado=id=>` data-plegado="${id}"${state.abiertos?.[id]?' open':''}`;
// 36.17: lo de menos uso de cada pantalla, a un toque. `abrir`: lo plegado que trae algo sale abierto. Es su firma:
// si el usuario lo cerró, solo vuelve a abrirse cuando la firma cambia (un error nuevo, otro registro).
const masOpciones=(id,html,titulo='Más opciones',abrir='')=>`<details class="plegado"${abrir?` data-plegado="${id}" data-firma="${esc(abrir)}"${state.abiertos?.[id]===false&&state.cerradas?.[id]===String(abrir)?'':' open'}`:plegado(id)}><summary><span>${titulo}</span>${ico('chevron','sm chev')}</summary>${html}</details>`;
// Lo pendiente o rechazado no se esconde: la lista que lo trae sale abierta.
const sinResolver=lista=>lista.filter(x=>/pendiente|rechaz/i.test(String(x.estado||''))).map(x=>`${x.id||x.requestId||''}:${x.estado}`).join('|');
// fin plegado
function masGrupo([titulo,items]){const lista=`<div class="card settings-list">${items.map(([route,ic,title,caption])=>`<button class="setting-row" data-do="route" data-route="${route}"><span class="setting-icon" aria-hidden="true">${ico(ic,'sm')}</span><span class="row-copy"><b>${title}</b><small>${caption}</small></span>${ico('chevron','sm chev')}</button>`).join('')}</div>`;
 return titulo?`<details class="plegado"${plegado('otras')}><summary><span>${titulo}</span>${ico('chevron','sm chev')}</summary>${lista}</details>`:lista}
// Lo que se sabe después de pintar (preguntas pendientes) se actualiza en su sitio, sin repintar la pantalla.
// Se compara con lo que pintó renderMore, sin contar lo abierto, para no rehacer lo recién animado.
let masPintado='';
const masHtml=()=>moreGroups().map(masGrupo).join('');
const sinAbrir=h=>h.replace('data-plegado="otras" open','data-plegado="otras"');
function pintaMas(){const z=document.querySelector('[data-mas]');if(!z)return;const html=masHtml();if(sinAbrir(html)===masPintado)return;masPintado=sinAbrir(html);z.innerHTML=html;applyApplePress(z)}
const moreItemsVisibles=()=>moreGroups().flatMap(([,items])=>items);
function renderBancos(){return `<main class="page" id="main" data-bancos-page>${routeHead('Bancos','Avisos del banco como propuestas: nada se registra sin su confirmación',`<button class="text-link" type="button" data-do="route" data-route="conciliar">Con una lista</button>`)}<div id="bancosHost"></div></main>`}
function bancosContexto(){return {puedeRegistrar:canWriteOnServer(),cuentasFinanzas:accounts().map(a=>({id:a.id,nombre:a.nombre,moneda:a.moneda||'DOP'})),categorias:entryCats().map(c=>({id:c.id,nombre:c.nombre,tipo:c.tipo})),hoy:new Date().toLocaleDateString('en-CA',{timeZone:'America/Santo_Domingo'})}}
// El panel de Bancos es un solo nodo vivo: los repintados lo vuelven a colocar en vez de crear otro, así conserva
// la pestaña, el formulario abierto y lo escrito. Se descarta al salir de Bancos o si cambia el usuario.
function renderInventario(){return `<main class="page" id="main" data-inventario-page>${routeHead('Inventario','Qué queda y registro desde el teléfono; la Caja registra, usted confirma')}<div id="inventarioHost" class="inv-host"></div></main>`}
// Servidor ficticio del modo demostración: uno por carga de la página, así la tarjeta del Resumen y la pantalla ven lo mismo.
let inventarioDemo=null;
const inventarioDemoSrv=async()=>inventarioDemo||(inventarioDemo=(await import('./inventario-demo.js?v=36.19')).creaServidorDemo());
const inventarioUid=()=>isLive?(window.DcarelaFirebase?.getCurrentUser?.()?.uid||''):'demo';
const inventarioPedir=body=>isLive?window.DcarelaFirebase.assistantRequest(body):inventarioDemoSrv().then(x=>x.pedir(body));
function inventarioDeps(){
 const almacen=(()=>{try{return window.localStorage}catch{return null}})();
 return {pedir:inventarioPedir,uid:inventarioUid,almacen,enLinea:()=>navigator.onLine!==false,comprime:comprimeEnNavegador,
  escaner:{disponible:()=>escanerDisponible(window),crea:o=>creaEscaner(o)},
  urlDe:b=>URL.createObjectURL(b),revoca:u=>{try{URL.revokeObjectURL(u)}catch{}},
  subeFoto:isLive?async({requestId,sha,blob,nombre})=>{const u=window.DcarelaFirebase?.getCurrentUser?.();if(!u)throw Object.assign(new Error('La sesión venció. Entre otra vez.'),{status:401});return subeFotoInventario({base:window.DCARELA_NUBE_URL,token:()=>u.getIdToken(),requestId,sha,blob,nombre})}
   :async a=>(await inventarioDemoSrv()).subeFoto(a),
  movimiento:{abrirHoja:movAbrirHoja,cerrarHoja:movCerrarHoja,montarHoja:movMontarHoja,liberarModal:movLiberar,entradaFilas:movFilas,sincronizarSegmentados:movSegmentos}};
}
// Como Bancos: un solo nodo vivo, que los repintados vuelven a colocar; se suelta al salir de la pantalla o si cambia el usuario.
let inventarioVivo=null,inventarioUidVivo='',inventarioCtrl=null;
window.addEventListener('dcarela:finanzas-rendered',()=>{
 if(state.route!=='inventario'&&inventarioVivo){inventarioCtrl?.limpia?.();inventarioVivo=null;inventarioCtrl=null}
 if(state.route==='inventario'&&canUseInventario()){
  const host=document.getElementById('inventarioHost');if(!host)return;
  const uid=inventarioUid();
  if(inventarioVivo&&inventarioUidVivo===uid){if(inventarioVivo!==host)host.replaceWith(inventarioVivo);return}
  inventarioCtrl?.limpia?.();inventarioVivo=host;inventarioUidVivo=uid;
  inventarioCtrl=montaInventario(host,inventarioDeps());
  return;
 }
 if(state.tab==='home'&&!state.route&&canUseInventario()){const h=document.querySelector('[data-inv-home]');if(h)pintaInventarioInicio(h,{pedir:inventarioPedir})}
});
const inventarioHomeHtml=()=>canUseInventario()?'<div data-inv-home></div>':'';
let bancosVivo=null,bancosUid='',bancosCtrl=null;
window.addEventListener('dcarela:finanzas-rendered',()=>{
 if(state.route!=='bancos')bancosVivo=null;
 if(state.route!=='bancos'||!canUseBancos())return;
 const host=document.getElementById('bancosHost');if(!host)return;
 const uid=window.DcarelaFirebase?.getCurrentUser?.()?.uid||'';
 if(bancosVivo&&bancosUid===uid){if(bancosVivo!==host)host.replaceWith(bancosVivo);return}
 bancosVivo=host;bancosUid=uid;
 bancosCtrl=montaBancos(host,{pedir:bancosPedir,contexto:bancosContexto});
});
function renderMore(){masPintado=sinAbrir(masHtml());return `<main id="main" class="page" data-v3526-page="tools"><section class="screen-intro"><h1 class="page-title">Más</h1></section><div data-mas>${moreGroups().map(masGrupo).join('')}</div>${isLive?'<button class="text-link finance-signout" data-do="sign-out">Cerrar sesión</button>':`<button class="text-link finance-signout" data-do="demo-login">Ver pantalla de ingreso · ${esc(branchDisplayName())}</button>`}</main>`}
// ---------------- lo automático del servidor (auto.js) ----------------
const autoVacio=()=>({estado:null,preguntas:[],descuadres:[],faltan:[],reglas:[],bancos:{},llaves:[],nueva:'',forma:null,montos:{},conReglas:false,atPoco:0,firma:'',tarjeta:null,error:'',ocupado:false,at:0,negocio:''});
let autoEstado=null;
function autoDe(){return autoEstado||(autoEstado=autoVacio())}
const autoVisible=()=>state.business===(isLive?'dcarela':defaultBranchId);
async function leeLlaves(){const a=autoDe();if(!isLive)return;try{a.llaves=(await autoServidor(auto.cuerpo('llaves'))).llaves||[]}catch{a.error=a.error||'No se pudo leer la lista de llaves.'}if(state.modal==='iphone')render({modalOnly:true})}
async function leeAuto(forzar,poco){
 if(autoDe().negocio&&autoDe().negocio!==state.business)autoEstado=autoVacio();
 const a=autoDe();
 // La lectura pequeña (cada minuto) lleva su propia hora: no puede tapar la completa que sigue a una carga.
 if(!state.data||!autoVisible()||!forzar&&Date.now()-(poco?Math.max(a.at,a.atPoco):a.at)<55000)return;
 if(poco)a.atPoco=Date.now();else a.at=Date.now();a.negocio=state.business;
 if(!isLive){if(!a.estado)Object.assign(a,auto.demo(accounts(),today));pintaAuto();repintaPorEstado();return}
 const pide=(operacion,campos)=>autoServidor(auto.cuerpo(operacion,campos));
 // Sin `estado` (servidor o entrada anteriores) no se ofrece ni se promete nada.
 // Si el servidor o la entrada todavía no lo conocen, se vuelve a preguntar en diez minutos y no en cada lectura.
 try{a.estado=await pide('estado')}catch{const habia=a.estado;a.estado=null;a.at=a.atPoco=Date.now()+9*60000;if(habia)pintaAuto();return}
 const lee=async(op,clave)=>{try{a[clave]=(await pide(op))[clave]||[]}catch{a[clave]=[]}};
 // Las reglas cambian solo al guardar o quitar una: se leen una vez. Las llaves, al abrir su hoja.
 await Promise.all([lee('preguntas','preguntas'),lee('descuadre','descuadres'),...(a.conReglas||poco?[]:[lee('reglas','reglas').then(()=>{a.conReglas=true})]),
  (async()=>{if(poco||!canUseBancos())return;try{const r=await window.DcarelaFirebase.assistantRequest(cuerpoBanco.lista());
   a.bancos=Object.fromEntries((r.cuentas||[]).map(c=>[c.id,c.cuenta_finanzas_id]));a.faltan=auto.avisosSinDato(r);a.lista=r}catch{a.faltan=[];a.lista=null}})()]);
 pintaAuto(true);repintaPorEstado();
 // Si ahora no se puede leer (hoja abierta, algo escrito), se guarda la firma de antes: el próximo minuto vuelve a ver el cambio.
 const firma=auto.firma(a),cambio=Boolean(a.firma)&&firma!==a.firma;
 if(!poco||!cambio||puedeLeer())a.firma=firma;
 if(poco&&cambio)refrescaDatos(true);
}
// La cuota de la tarjeta y el botón «Eliminar» dependen de lo que acaba de llegar: si cambió, se vuelve a pintar lo que está a la vista.
function repintaPorEstado(){
 const a=autoDe(),vista=JSON.stringify([a.estado?.tarjetas,a.estado?.interruptores?.anulaAsientos,a.estado?.interruptores?.estadoTarjetaAuto]);
 if(vista===a.vista)return;
 a.vista=vista;
 if(['movement','debt'].includes(state.modal))render({modalOnly:true});
 else if(!state.modal&&!isEditingField()&&(state.route==='debts'||!state.route&&['home','debts'].includes(state.tab)))render({quiet:true,mainOnly:true});
}
const autoCtx=()=>({cuentas:accounts(),categorias:entryCats().filter(c=>c.tipo==='ingreso'),bancos:autoDe().bancos,esc,dinero:v=>moneyText(v,'DOP'),dia:niceDayShort});
// `solo`: repintado que nadie pidió; no interrumpe a quien está escribiendo.
function pintaAuto(solo){
 const a=autoDe(),home=document.getElementById('autoHost');
 pintaMas();
 const aviso=document.getElementById('autoAviso'),n=auto.cuantas(a);
 if(aviso){const banco=canUseBancos()?auto.porConfirmar(a.lista,a.preguntas):0,fila=(attrs,texto)=>`<button class="setting-row card" type="button" ${attrs} style="margin-top:12px"><span class="row-copy"><b>${texto}</b></span>${ico('chevron','sm chev')}</button>`;
  aviso.innerHTML=(n?fila('data-do="au-lista"',`Tiene ${n} ${n===1?'cosa':'cosas'} por responder`):'')+(banco?fila('data-do="route" data-route="bancos"',`Banco: ${banco} por confirmar`):'')}
 if(home&&!(solo===true&&home.contains(document.activeElement)&&/^(INPUT|SELECT)$/.test(document.activeElement.tagName)))home.innerHTML=htmlPorResponder();
 for(const z of document.querySelectorAll('[data-estado-tarjeta]'))z.innerHTML=auto.htmlEstadoTarjeta(a.estado?.tarjetas?.find(t=>t.cuenta_id===z.dataset.estadoTarjeta),autoCtx());
 for(const z of document.querySelectorAll('[data-au-boton-estado]'))z.innerHTML=auto.interruptor(a.estado,'estadoTarjetaAuto')!=='no'?'<button class="secondary-btn full" type="button" data-do="au-estado" style="margin-top:12px">Poner estado de cuenta</button>':'';
 if(auto.textoRecurrentes(a.estado)===auto.PROMESA)document.querySelector('[data-au-nota]')?.remove();
 const rec=document.querySelector('[data-au-recurrentes]');
 if(rec){const r=a.estado?.recurrentes,n=k=>r?.[k]?.length||0;
  const solos=auto.canceladosSolos(state.data?.costObligations||[],core.businessDay(new Date(Date.now()-45*86400000)));
  rec.innerHTML=(auto.textoRecurrentes(a.estado)===auto.PROMESA?`<p class="soft-note">${auto.PROMESA}; si algo no cuadra, quedan en revisión.</p>`:'')+(r?(r.ensayo?'<div class="notice warning" role="status">En prueba: todavía no se guarda nada.</div>':'')+(n('retenidas')?`<div class="notice warning" role="status">${n('retenidas')===1?'1 pago no se marcó solo':`${n('retenidas')} pagos no se marcaron solos`}. ${esc(r.retenidas.map(x=>x.motivo).join(' '))}</div>`:'')+(r.error?`<div class="notice warning" role="alert">La última revisión falló. ${esc(r.error)}</div>`:'')+masOpciones('rec-pasada',`<p class="soft-note">${r.ensayo?'Se crearían. ':''}Recibos creados: ${n('creadas')} · pagados: ${n('pagadas')} · cancelados: ${n('canceladas')}.</p>`,'Última revisión'):'')
   +(solos.length?`<div class="section-head"><h2>Cancelados solos</h2><small>${solos.length}</small></div><div class="card">${solos.map(o=>`<div class="info-line"><span>${esc(o.concepto||o.nombre||'Recibo')}<br><small>${esc(o.motivo_anulacion||'')}</small></span></div>`).join('')}</div>`:'')}
}
window.addEventListener('dcarela:finanzas-rendered',()=>pintaAuto());

// El aviso de error va dentro de la hoja: el toast queda detrás de ella.
function htmlPorResponder(){const a=autoDe();return(a.error&&!a.forma?.error?`<div class="notice warning" data-au-error>${esc(a.error)}</div>`:'')+(auto.htmlResumen(a,autoCtx())||'<div class="empty">No hay nada por responder.</div>')}
function modalPorResponder(){return modalFrame('Por responder',`<div id="autoHost">${htmlPorResponder()}</div>`)}
function modalEstadoTarjeta(){const a=autoDe(),f=a.tarjeta||{};return modalFrame('Estado de cuenta',auto.htmlFormEstado(f,{tarjetas:accounts().filter(c=>c.tipo==='tarjeta_credito'),esc,error:a.error,ocupado:a.ocupado}))}
function modalIphone(){const a=autoDe();return modalFrame('Atajo del iPhone',auto.htmlIphone({llaves:a.llaves,nueva:a.nueva,url:`${window.DCARELA_NUBE_URL||'https://servidor'}/functions/iosAtajo`,ensayo:auto.interruptor(a.estado,'iosAtajos')==='ensayo',error:a.error,ocupado:a.ocupado,esc,dia:niceDayShort}))}
async function autoEnvia(operacion,campos,hecho,alLlegar,alFallar){
 const a=autoDe();
 if(a.ocupado)return null;
 if(!isLive){note('Vista previa: ningún dato fue guardado.');return null}
 a.ocupado=true;a.error='';
 try{const r=await autoServidor(auto.cuerpo(operacion,campos));a.ocupado=false;alLlegar?.(r);note(r.ensayo?'Solo fue una prueba: todavía no se guarda esto.':hecho);
  if(operacion==='regla_baja'||campos.recordar)a.conReglas=false;if(operacion.startsWith('llave_'))await leeLlaves();else await leeAuto(true);return r}
 catch(e){a.ocupado=false;a.error=e?.message||'No se pudo guardar.';alFallar?.(e);
  if(operacion==='llave_crea'){a.error+=' Revise la lista de llaves antes de crear otra.';await leeLlaves()}
  if(operacion==='responde_origen'&&a.forma){a.forma.error=a.error;if(/asiento igual/i.test(a.error))a.forma.duplicado=true;pintaAuto()}
  else if(state.modal==='por-responder'){pintaAuto();document.querySelector('[data-au-error]')?.scrollIntoView({block:'nearest'})}
  // La hoja de eliminar la pinta `accionAnular`: la respuesta puede llegar con la de otro movimiento abierta.
  else if(operacion==='anula'){}
  else if(state.modal)render({modalOnly:true});
  else note(a.error);
  return null}
}
const autoCampo=name=>document.querySelector(`[name="${name}"]`);
function autoGuardaForma(){const f=autoDe().forma;if(!f)return;
 for(const k of ['cuentaOrigenId','categoriaId']){const el=autoCampo('au-'+k);if(el)f[k]=el.value}
 for(const k of ['recordar','confirmaQueNoEsVenta','confirmaQueEsOtro']){const el=autoCampo('au-'+k);if(el)f[k]=el.checked}}
async function accionAuto(action,btn){
 const a=autoDe(),id=btn.dataset.id;
 if(action==='au-lista'){a.error='';openModal('por-responder');return}
 if(action==='au-ir'){state.modal=null;state.route=btn.dataset.route;state.tab='more';render();window.scrollTo(0,0);return}
 if(action==='au-cuadra'){state.accountId=id;openModal('reconcile');return}
 if(action.startsWith('au-origen-')&&action!=='au-origen-guarda'){a.forma={id,respuesta:action.slice(10)};pintaAuto();return}
 if(action==='au-origen-guarda'){autoGuardaForma();const f=a.forma,externo=f.respuesta==='externo';
  const r=await autoEnvia('responde_origen',{id:f.id,respuesta:f.respuesta,cuentaOrigenId:externo?null:f.cuentaOrigenId||null,categoriaId:externo?f.categoriaId||null:null,confirmaQueNoEsVenta:f.confirmaQueNoEsVenta===true,confirmaQueEsOtro:f.confirmaQueEsOtro===true,recordar:f.respuesta==='otra_cuenta'&&f.recordar===true},'Guardado.');
  if(r){if(f.recordar&&r.regla_guardada===false)note('Guardado. La regla no: el aviso no dice de quién viene.');a.forma=null;if(!r.ensayo)await load({silent:true});pintaAuto()}return}
 if(action==='au-regla-baja'){await autoEnvia('regla_baja',{id},'Regla quitada.');return}
 if(action==='au-monto-guarda'){const c=aCentavos(document.querySelector(`[data-au-monto="${CSS.escape(id)}"]`)?.value);if(!(c>0)){a.error='Escriba el monto en pesos.';pintaAuto();document.querySelector('[data-au-error]')?.scrollIntoView({block:'nearest'});return}
  await autoEnvia('completa_monto',{id,montoCentavos:c},'Monto guardado: confírmelo en Bancos.');return}
 if(action==='au-estado'){a.error='';a.tarjeta={cuentaId:id||accounts().find(c=>c.tipo==='tarjeta_credito')?.id||''};openModal('estado-tarjeta');return}
 if(action==='au-estado-guarda'){const f={};for(const k of ['cuentaId','fechaCorte','fechaLimite','balance','minimo','disponible'])f[k]=autoCampo('au-e-'+k)?.value||'';a.tarjeta=f;
  let datos;try{datos=auto.datosEstado(f,v=>{const c=aCentavos(v);if(c===null)throw new Error('Revise las cifras.');return c})}catch(e){a.error=e.message;render({modalOnly:true});return}
  const r=await autoEnvia('tarjeta_estado',datos,'Estado de cuenta guardado.');if(r){closeModal();if(!r.ensayo)await load({silent:true})}return}
 if(action==='au-llave-crea'){await autoEnvia('llave_crea',{nombre:(autoCampo('au-llave-nombre')?.value||'').trim()||'Mi iPhone'},'Llave creada.',r=>{a.nueva=r.llave||'';render({modalOnly:true})});return}
 if(action==='au-llave-lista'){a.nueva='';render({modalOnly:true});return}
 if(action==='au-llave-revoca'){await autoEnvia('llave_revoca',{id},'Llave revocada.')}
}

function routeHead(title,_desc,actionHtml=''){const intro=`<section class="screen-intro"><button class="round-button" data-do="back-more" aria-label="Regresar a Más">${ico('back')}</button><h1 class="page-title">${title}</h1></section>`;return actionHtml?`<div class="route-head-row">${intro}${actionHtml}</div>`:intro}
const sinLineaApagada=lista=>(lista||[]).filter(x=>!auto.esLineaApagada(x));
function obligationRows(){return money.obligationSummary({accounts:accounts(),cards:state.data.cards||[],asOf:today,commitments:sinLineaApagada(state.data.commitments),costObligations:sinLineaApagada(state.data.costObligations),costRecurrents:sinLineaApagada(state.data.costRecurrents),month:state.month,movements:active(),costPayments:state.data.costPayments||[],commitmentPayments:state.data.commitmentPayments||[],excludeCoveredByMovements:true,estadosTarjeta:estadosTarjeta()})}
// 36.18 · Lo que toca pagar (cuota, mínimo de la tarjeta) va grande; todo lo que se debe, aparte y pequeño.
// `debtDisplayInfo` se queda como estaba: de ella salen la huella de «Quitar aviso» y los datos de Conciliar.
const estadosTarjeta=()=>autoDe().negocio===state.business?autoDe().estado?.tarjetas||[]:[];
const debtDueInfo=item=>money.obligationDueAmount(item,estadosTarjeta(),today);
const debeEnTotal=d=>d.total>0&&d.total!==d.amount?`Debe en total ${moneyText(d.total,'DOP')}`:'';
const sinCifra=d=>d.kind==='sin_cuota'?'Sin cuota definida':'Saldo no verificado';
const botonEstado=(cuentaId,clase='pay-btn')=>auto.interruptor(autoDe().estado,'estadoTarjetaAuto')!=='no'?`<button class="${clase}" type="button" data-do="au-estado" data-id="${esc(cuentaId)}">Poner estado de cuenta</button>`:'';
const propuestaTarjeta=id=>{const d=debtDueInfo({source:'tarjeta',outstanding:Math.max(0,-accountBalance(account(id))),raw:{cuenta_tarjeta_id:id}});return d.amount>0?d.amount:''};
// En la hoja de pago: lo que toca (lo de la fila) o todo lo que se debe, a un toque.
const opcionesPagoTarjeta=id=>{
 const toca=propuestaTarjeta(id),todo=Math.max(0,-accountBalance(account(id))),moneda=account(id)?.moneda||'DOP';
 const boton=(monto,texto)=>`<button class="chip" type="button" data-do="card-monto" data-monto="${monto}" style="min-height:44px">${texto} ${moneyText(monto,moneda)}</button>`;
 return `<div class="search-chips" role="group" aria-label="Cuánto pagar" style="flex-wrap:wrap;overflow:visible;-webkit-mask-image:none;mask-image:none">${toca?boton(toca,'Lo que toca'):''}${todo?boton(todo,'Pagar todo'):''}</div>`;
};
const avisoAtraso=vence=>`Venció el ${niceDayShort(vence)}: puede deber más de una cuota`;
function debtDisplayInfo(item){
 const info=typeof money.obligationDisplayAmount==='function'?money.obligationDisplayAmount(item):(item&&Number.isSafeInteger(item.outstanding)?{amount:item.outstanding,verified:true,kind:'balance'}:{amount:null,verified:false,kind:'unverified'});
 if(info.kind==='installment')return {...info,text:animMoney(info.amount,'DOP'),plain:moneyText(info.amount,'DOP'),tiny:'Cuota · Ver detalle'};
 if(info.verified)return {...info,text:animMoney(info.amount,'DOP'),plain:moneyText(info.amount,'DOP'),tiny:'Ver detalle'};
 return {...info,text:'Saldo no verificado',plain:'Saldo no verificado',tiny:'Ver detalle'};
}
function debtCatalog(){
 const summary=obligationRows(),monthEnd=`${state.month}-31`;
 const seenIds=new Set(summary.rows.map(x=>x.id));
 const seenRecurring=new Set(summary.rows.map(x=>x.recurringId).filter(Boolean));
 const seenKeys=new Set((state.data?.costObligations||[]).flatMap(o=>[o.venceEn||o.vence_en,o.venceOriginal].filter(Boolean).map(d=>`${o.recurrenteId||o.recurrente_id||''}:${core.businessDay(d)}`)).filter(k=>!k.startsWith(':')));
 const futurePlans=sinLineaApagada(state.data?.costRecurrents).filter(p=>p&&p.activo!==false&&p.activo!==0).map(p=>{
  const id=`plan:${p.id||p.recurrenteId||p.nombre}`;
  const recurringId=p.id||p.recurrenteId||null;
  const due=core.businessDay(p.proximaFecha||p.proxima_fecha||'');
  const amt=Number(p.montoEstimadoCentavos??p.monto_estimado_centavos);
  return {id,recurringId,source:'planificado',name:p.nombre||p.descripcion||'Pago recurrente',type:String(p.categoria||p.frecuencia||'recurrente').toLowerCase(),due,periodAmount:Number.isSafeInteger(amt)?amt:null,outstanding:Number.isSafeInteger(amt)?amt:null,active:true,state:`previsto · ${p.frecuencia||'mensual'}`,raw:p};
 }).filter(item=>!seenIds.has(item.id)&&(!item.recurringId||(!seenRecurring.has(item.recurringId)&&!seenKeys.has(`${item.recurringId}:${item.due}`)))&&(!item.due||item.due>monthEnd));
 return {summary,allRows:[...summary.rows,...futurePlans],futurePlans};
}
function paymentRowsFor(item){
 if(typeof money.linkedPaymentsForCommitment==='function'){
  return money.linkedPaymentsForCommitment(item,{
   commitmentPayments:state.data?.commitmentPayments||[],
   costPayments:state.data?.costPayments||[],
   movements:active(),
   costObligations:state.data?.costObligations||[]
  });
 }
 const raw=item.raw||{};const id=String(item.source==='factura'?(raw.id||raw.obligacionId):raw.id||'');const list=item.source==='factura'?state.data.costPayments||[]:state.data.commitmentPayments||[];return list.filter(p=>String(item.source==='factura'?(p.obligacionId||p.obligacion_id):(p.compromiso_id||p.compromisoId))===id).sort((a,b)=>String(b.fecha||b.pagadoEn||b.created_at||'').localeCompare(String(a.fecha||a.pagadoEn||a.created_at||'')));
}
const DEBT_TYPE_TXT={prestamo:'Préstamo',tarjeta_credito:'Tarjeta de crédito',factura:'Factura',recurrente:'Recurrente',suscripcion:'Suscripción',servicio:'Servicio',alquiler:'Alquiler',impuesto:'Impuesto',cuota:'Cuota'};
const debtTypeText=t=>DEBT_TYPE_TXT[String(t||'').toLowerCase()]||(t?String(t).replace(/_/g,' ').replace(/^./,c=>c.toUpperCase()):'Obligación');
const MESES_CORTOS=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
// Bloque de fecha de filas de pagos/compromisos: día (serif cursiva) + mes (mono). Decorativo: la fecha completa va en el texto de la fila.
const dateBlock=(iso,late=false)=>{const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso||''));return m?`<span class="date-block${late?' is-late':''}" aria-hidden="true"><span class="d">${Number(m[3])}</span><span class="m">${MESES_CORTOS[Number(m[2])-1]}</span></span>`:''};
const debtStateText=t=>String(t||'').replace(/_/g,' ').replace(/^./,c=>c.toUpperCase());
const debtDueText=d=>{try{const dt=new Date(`${d}T12:00:00Z`);const diff=Math.round((dt-new Date(`${today}T12:00:00Z`))/86400000);const f=new Intl.DateTimeFormat('es-DO',{day:'numeric',month:'short',timeZone:'UTC'}).format(dt);return diff<0?`vencido el ${f}`:diff===0?'vence hoy':diff===1?'vence mañana':`vence el ${f}`}catch{return d}};
function renderDebts(){
 const {summary,allRows}=debtCatalog();
 const overdue=allRows.filter(x=>x.due&&x.due<today);
 const current=allRows.filter(x=>x.due>=today&&x.due.startsWith(state.month));
 // Lo que vence en 7 días desde hoy no se pliega, aunque caiga en otro mes u otro año. Los totales del mes no cambian.
 const en7=new Date(Date.parse(`${today}T12:00:00Z`)+7*864e5).toISOString().slice(0,10);
 const pronto=allRows.filter(x=>x.due>=today&&x.due<=en7&&!current.includes(x)).sort((a,b)=>a.due.localeCompare(b.due));
 const upcoming=allRows.filter(x=>!overdue.includes(x)&&!current.includes(x)&&!pronto.includes(x)).sort((a,b)=>String(a.due||'9999').localeCompare(String(b.due||'9999')));
 const row=item=>{const raw=item.raw||{},d=debtDueInfo(item),tarjeta=item.source==='tarjeta';
  const disp={amount:d.amount,text:tarjeta?animMoney(d.amount==null?-item.outstanding:d.amount?-d.amount:0,'DOP'):d.amount==null?sinCifra(d):animMoney(d.amount,'DOP'),tiny:d.kind==='cuota'?'Cuota':d.kind==='cubierto'?'Ya cubierto':'Ver detalle'};
  const nota=[d.kind==='sin_estado'?'Ponga el estado de cuenta para saber cuánto toca':'',d.atrasada?avisoAtraso(item.due):'',debeEnTotal(d)].filter(Boolean).join(' · ');return `<button class="movement-row${item.due?' has-date':''}" data-do="debt" data-id="${esc(item.id)}">${dateBlock(item.due,Boolean(item.due&&item.due<today))}${catBadge({id:raw.categoriaId||raw.categoria_id||'',nombre:`${item.name} ${item.type||''} ${raw.acreedor||''}`},'gasto')}<span class="row-copy"><b>${esc(item.name)}</b><small>${esc(debtTypeText(item.type))} · ${esc(item.due?debtDueText(item.due):'Sin fecha verificada')}${item.state&&!/^activo$/i.test(item.state)?' · '+esc(debtStateText(item.state)):''}${nota?' · '+esc(nota):''}</small></span><span class="row-amount ${disp.amount==null?'warning-text':tarjeta?'expense-text':''}">${disp.text}<span class="tiny">${esc(disp.tiny)}</span></span></button>`};
 const can=canWriteBranch();
 // Un solo botón principal por fila; «Quitar aviso» va junto a él como enlace.
 // Sin «Ya lo pagué», lo que en el Resumen tiene «Pagar» trae aquí el mismo botón (misma hoja).
 const botonPagar=item=>{const a=debtDueInfo(item).amount;return can&&item.source!=='tarjeta'&&item.due&&item.due<=`${state.month}-31`&&(a==null||a>0)?`<button class="pay-btn" type="button" data-do="debt-pay" data-id="${esc(item.id)}">Pagar</button>`:''};
 const filaCon=item=>{const urge=overdue.includes(item)||current.includes(item)||pronto.includes(item),acciones=(urge?botonQuitar(item):botonQuitar(item,false))+(item.source==='tarjeta'&&canWriteMovement()?`<button class="pay-btn" type="button" data-do="card-pay" data-id="${esc(item.raw?.cuenta_tarjeta_id||'')}">Pagar tarjeta</button>`:(urge&&botonYaPague(item))||botonPagar(item))+(item.source==='tarjeta'&&debtDueInfo(item).kind==='sin_estado'?botonEstado(item.raw?.cuenta_tarjeta_id||''):'');
  return row(item)+(acciones?`<div class="deuda-acciones">${acciones}</div>`:'')+(urge?`<div data-cobro="${esc(item.id)}"></div>`:'')};
 const seccion=(titulo,lista)=>lista.length?`<div class="section-head"><h2>${titulo}</h2><small>${lista.length}</small></div><div class="card">${lista.map(filaCon).join('')}</div>`:'';
 const sinFila=tarjetasVista().filter(t=>!allRows.some(x=>x.source==='tarjeta'&&x.raw?.cuenta_tarjeta_id===t.id));
 const sinDato=allRows.filter(x=>(x.source==='tarjeta'||overdue.includes(x)||current.includes(x))&&debtDueInfo(x).amount==null).length;
 const atrasos=[...overdue,...current].filter(x=>debtDueInfo(x).atrasada);
 const rowAmt=item=>{const a=debtDueInfo(item).amount;return Number.isSafeInteger(a)&&a>0?a:0};
 const sumVencido=overdue.reduce((t,x)=>t+rowAmt(x),0),sumResta=current.reduce((t,x)=>t+rowAmt(x),0),sumTotal=sumVencido+sumResta;
 const debtsHero=`<section class="debts-hero" aria-label="Por pagar este mes"><span class="bloom" aria-hidden="true"></span><div class="eyebrow">POR PAGAR ESTE MES</div>${animNumeral(sumTotal,'DOP',{max:64,min:44,cls:'md'})}${sumTotal>0?`<div class="stack-bar" role="img" aria-label="Vencido ${esc(moneyText(sumVencido))}, resta ${esc(moneyText(sumResta))}">${sumVencido?`<i class="a" style="flex:${sumVencido} 1 0"></i>`:''}${sumResta?`<i class="b" style="flex:${sumResta} 1 0"></i>`:''}</div><div class="legend"><span><i class="a" aria-hidden="true"></i>Vencido ${moneyText(sumVencido)}</span><span><i class="b" aria-hidden="true"></i>Resta ${moneyText(sumResta)}</span></div>`:'<p class="soft-note">No hay pagos pendientes con importe verificado este mes.</p>'}${sinDato?`<p class="soft-note">${sinDato} sin cuota o sin estado de cuenta: no ${sinDato===1?'está':'están'} en este total.</p>`:''}${atrasos.map(x=>`<p class="soft-note">${esc(x.name)}: ${avisoAtraso(x.due)}.</p>`).join('')}</section>`;
 return `<main class="page" id="main" data-v3526-page="debts">${state.route==='debts'?routeHead('Pagos','',`<button class="route-add-btn" type="button" data-do="debt-new" ${!can?'disabled':''}>${ico('plus','sm')} Nuevo</button>`):`<div class="route-head-row"><section class="screen-intro"><h1 class="page-title">Pagos</h1></section><button class="route-add-btn" type="button" data-do="debt-new" ${!can?'disabled':''}>${ico('plus','sm')} Nuevo</button></div>`}
 ${avisoCajaSinLeer()}${debtsHero}${lockedDebtNote()||''}<button class="setting-row recur-link card" type="button" data-do="route" data-route="recurrentes"><span class="row-copy"><b>Pagos recurrentes</b><small>${auto.textoRecurrentes(autoDe().estado)}</small></span>${ico('chevron','sm chev')}</button>
 ${sinFila.length?`<div class="section-head"><h2>Tarjetas de crédito</h2><small>${sinFila.length}</small></div>${tarjetasHtml(sinFila)}`:''}
 ${seccion('Vencidos',overdue)}${seccion('Este mes',current)}${seccion('Vence pronto',pronto)}${!overdue.length&&!current.length&&!state.data?.obligacionesCajaSinLeer?'<p class="soft-note">No tiene nada vencido.</p>':''}
 ${upcoming.length?`<details class="plegado"${plegado('proximos')}><summary><span>Próximos o sin fecha · ${upcoming.length}</span>${ico('chevron','sm chev')}</summary><div class="card">${upcoming.map(filaCon).join('')}</div></details>`:''}
 ${summary.review.length?`<div class="section-head"><h2>Pagos por verificar</h2><small>${summary.review.length}</small></div><p class="soft-note">Tienen un pago sin comprobar: no se suman ni se dan por saldadas.</p><div class="card">${summary.review.map(row).join('')}</div>`:''}
 <div id="v3526DebtsSubsHost"></div></main>`;
}
function renderBudgets(){
 const list=state.data?.budgets||[];
 const items=list.map(b=>{
  const spent=core.summarizeMovements(rows().filter(m=>m.categoria_id===b.categoria_id),`${state.month}-01`,`${state.month}-31`).gastos_centavos;
  const target=Number(b.monto_centavos||0);
  const pct=target?Math.floor(spent*100/target):0;
  const alertPct=Number(b.alerta_porcentaje||85);
  const name=cat(b.categoria_id)?.nombre||'Categoría';
  return {b,spent,target,pct,alertPct,name,diff:target-spent};
 });
 const totalTarget=items.reduce((s,x)=>s+x.target,0),totalSpent=items.reduce((s,x)=>s+x.spent,0),healthy=items.filter(x=>x.pct<x.alertPct).length;
 return `<main class="page" id="main">${routeHead('Presupuestos','Seguimiento mensual por categoría')}
 ${items.length?`<div class="card" style="margin-bottom:14px"><div class="info-line"><span>Presupuestado (${esc(longMonth(state.month))})</span><strong>${animMoney(totalTarget,'DOP')}</strong></div><div class="info-line"><span>Gastado acumulado</span><strong class="${totalSpent>totalTarget?'expense-text':''}">${animMoney(totalSpent,'DOP')}</strong></div><div class="info-line"><span>Salud</span><strong>${healthy} de ${items.length} en orden</strong></div></div>`:''}
 <div class="card">${items.map(x=>{const over=x.pct>=100,warn=!over&&x.pct>=x.alertPct;const statusLabel=over?'Excedido':warn?'Cerca del límite':'En orden';const statusCls=over||warn?'warn':'ok';
  return `<div class="budget-item"><div class="budget-head">${catBadge({id:x.b.categoria_id,nombre:x.name},'gasto')}<div class="budget-head-copy"><b>${esc(x.name)}</b></div><div class="budget-badges"><span class="pill ${statusCls}">${statusLabel}</span></div></div>
  <div class="progress-track"><span class="${over?'over':warn?'warn':''}" style="width:${Math.min(x.pct,100)}%"></span></div>
  <p class="soft-note" style="margin:0">${x.diff>=0?`Disponible: ${animMoney(x.diff,'DOP')}`:`Excedido por: ${animMoney(-x.diff,'DOP')}`}</p>
  ${masOpciones('pre-'+esc(x.b.categoria_id),`<div class="budget-footer"><span>Gastado: ${animMoney(x.spent,'DOP')} (${animInt(x.pct,'%')})</span><span>Objetivo: ${animMoney(x.target,'DOP')}</span></div><div class="budget-actions"><small class="soft-note" style="margin:0">${esc(x.b.periodo==='mensual'?'Mensual':x.b.periodo||'Mensual')} · avisa al ${x.alertPct}%</small><button type="button" class="chip" data-do="budget-search" data-id="${esc(x.b.categoria_id)}">Ver gastos</button></div>`)}</div>`}).join('')||'<div class="empty">No hay presupuestos configurados.</div>'}</div></main>`;
}
function renderCards(){
 const list=money.creditCardSchedule({accounts:accounts(),cards:state.data?.cards||[],movements:active(),asOf:today}).map(x=>({...x.card,cuenta_id:x.accountId,nombre:x.account.nombre}));
 const cards=list.map(c=>{
  const a=account(c.cuenta_id);
  const limit=Number(c.limite_credito_centavos||0);
  const s=situacionTarjeta(a?accountBalance(a):0,limit,aFavorConfirmado(a,rows()));
  const debt=s.deuda??0,avail=s.disponible??0,pct=s.usado??0;
  const currency=a?.moneda||'DOP';
  const badgeAcct={...(a||{}),tipo:'tarjeta_credito',nombre:c.nombre||a?.nombre||'Tarjeta',banco:c.banco||a?.banco};
  return {c,a,debt,limit,avail,pct,currency,badgeAcct,sinCuadrar:s.sinCuadrar,aFavor:s.aFavor};
 });
 const dopCards=cards.filter(x=>x.currency==='DOP');
 const sinCuadrar=dopCards.filter(x=>x.sinCuadrar).length,totalDebt=dopCards.reduce((s,x)=>s+(x.aFavor?0:x.debt),0),totalLimit=dopCards.reduce((s,x)=>s+x.limit,0);
 const can=canWriteBranch(),canPay=canWriteMovement();
 const primera=cards.find(x=>canPay&&x.a&&!x.sinCuadrar&&(!isLive||x.currency==='DOP'));
 const principal=cards.find(x=>x.sinCuadrar)||primera;
 return `<main class="page" id="main">${routeHead('Tarjetas','Fechas de corte, límites y pagos')}${isLive&&!canPay?'<p class="soft-note">Las opciones apagadas todavía no están disponibles desde el teléfono.</p>':''}
 ${dopCards.length>1?`<div class="card" style="margin-bottom:14px"><div class="info-line"><span>Deuda total en tarjetas (DOP)</span><strong class="${sinCuadrar?'warning-text':totalDebt<0?'expense-text':''}">${sinCuadrar?'Falta cuadrar':animMoney(totalDebt,'DOP')}</strong></div></div>`:''}
 <div class="card">${cards.map(x=>`<div class="budget-item"><div class="budget-head">${accountBadge(x.badgeAcct,true)}<div class="budget-head-copy"><b>${esc(x.c.nombre||x.a?.nombre||'Tarjeta')}</b><small>Pago día ${esc(x.c.dia_pago||'—')}${x.sinCuadrar?'':x.limit>0?` · ${animInt(x.pct,'%')} usado`:' · sin límite configurado'}</small></div>${x.pct>=90?'<span class="pill warn">Casi al límite</span>':''}</div>
  ${x.sinCuadrar?`<div class="notice warning" role="status">Falta cuadrar esta tarjeta: el libro no dice cuánto se debe.</div><button class="${x===principal?'primary-btn':'secondary-btn'} full" type="button" data-do="reconcile" data-id="${esc(x.a?.id||'')}">Cuadrar tarjeta</button>`:`<div class="account-large" style="margin-top:14px"><small>${x.aFavor?'Saldo a favor':'Deuda actual'}</small><strong class="${x.debt<0?'expense-text':''}" style="font-size:1.55rem">${animMoney(x.debt,x.currency)}</strong></div>`}
  ${x.limit>0&&!x.sinCuadrar?`<div class="progress-track"><span class="${x.pct>=70?'warn':''}" style="width:${x.pct}%"></span></div>`:''}
  <div data-estado-tarjeta="${esc(x.a?.id||'')}"></div>
  <button class="${x===principal&&!x.sinCuadrar?'primary-btn':'secondary-btn'} full" type="button" data-do="card-pay" data-id="${esc(x.a?.id||'')}" style="margin-top:12px" ${canPay&&x.a&&(!isLive||x.currency==='DOP')?'':'disabled'}>Pagar tarjeta</button>
  ${masOpciones('tar-'+esc(x.a?.id||''),`<div class="card-meta-pills"><span class="pill">Límite ${animMoney(x.limit,x.currency)}</span>${x.limit>0&&!x.sinCuadrar?`<span class="pill">Disponible ${animMoney(x.avail,x.currency)}</span>`:''}<span class="pill">Corte día ${esc(x.c.dia_corte||'—')}</span></div><button class="secondary-btn full" type="button" data-do="account" data-id="${esc(x.a?.id||'')}" ${x.a?'':'disabled'}>Abrir cuenta</button>${can?`<button class="secondary-btn full" type="button" data-do="card-config" data-id="${esc(x.a?.id||'')}" style="margin-top:10px">Configurar fechas y límite</button>`:''}`)}</div>`).join('')||'<div class="empty">No hay tarjetas configuradas.</div>'}</div>${can&&dopCards.length?'<div data-au-boton-estado></div>':''}${dopCards.length>1?masOpciones('tar-total',`<div class="card"><div class="info-line"><span>Límite combinado</span><strong>${animMoney(totalLimit,'DOP')}</strong></div></div>`):''}</main>`;
}
const newFacturadorView=(key='')=>({key,rows:[],loadedAt:0,loading:false,error:'',refreshError:'',month:'',search:'',page:0});
let facturadorView=newFacturadorView();
function facturadorKey(){return `${isLive?window.DcarelaFirebase?.getCurrentUser?.()?.uid||'':'demo'}:${state.business}`;}
function ensureFacturadorScope(){const key=facturadorKey();if(facturadorView.key!==key)facturadorView=newFacturadorView(key);}
function demoFacturadorRows(){return [
 {id:'demo-e1',encf:'E320000000001',fecha:today,cliente:'Cliente ficticio · Demo',subtotal_centavos:100000,itbis_centavos:18000,total_centavos:118000,estado:'Emitido'},
 {id:'demo-e2',encf:'E320000000002',fecha:today,cliente:'Cliente ficticio · Demo',subtotal_centavos:50000,itbis_centavos:9000,total_centavos:59000,estado:'Emitido'},
 {id:'demo-nc',encf:'E340000000001',fecha:today,cliente:'Cliente ficticio · Demo',subtotal_centavos:10000,itbis_centavos:1800,total_centavos:11800,estado:'Emitido'},
 {id:'demo-void',encf:'E320000000003',fecha:today,cliente:'Dato ficticio anulado',subtotal_centavos:10000,itbis_centavos:1800,total_centavos:11800,estado:'Anulado'},
 ].map(row=>({...row,business_id:state.business,forma_pago:'Efectivo',origen:'demo',items_json:'[]'}));}
// Resumen · «Facturado (comprobantes)»: suma del mes (state.month, hora RD) leída del mismo libro del Facturador, sin segunda lectura.
// Es un concepto distinto del saldo y de los ingresos/gastos de movimientos: no se mezcla con ellos.
function paintFacturadorViews(){
 if(state.tab==='facturador'&&!state.route)render({quiet:true,mainOnly:true});
}
async function refreshFacturador(){
 ensureFacturadorScope();if(facturadorView.loading)return;
 const view=facturadorView,business=state.business;
 const current=()=>facturadorView===view&&facturadorKey()===view.key;
 view.loading=true;view.error='';view.refreshError='';paintFacturadorViews();
 try{
  const result=isLive?await loadFacturadorSales(business):{sales:demoFacturadorRows()};
  if(!current())return;
  summarizeFacturadorSales(result.sales,{businessId:business});
  view.rows=result.sales;view.loadedAt=Date.now();view.page=0;
 }catch(error){
  // Con cifras ya verificadas, un fallo de relectura no las borra: se conservan y se avisa; el error a pantalla completa es solo para «sin datos previos».
  const message=error?.message||'No se pudieron consultar las ventas del Facturador.';
  if(current()){if(view.loadedAt)view.refreshError=message;else view.error=message;}
 }
 finally{
  view.loading=false;
  if(current())paintFacturadorViews();
  else queueMicrotask(resumeFacturadorRead);
 }
}
// Si la sucursal o la sesión cambió durante una lectura, la vista nueva no tiene quien la lance: se retoma aquí si su pantalla sigue abierta.
function resumeFacturadorRead(){
 ensureFacturadorScope();const v=facturadorView;
 if(v.loadedAt||v.loading||v.error||state.route)return;
 if(state.tab==='facturador')void refreshFacturador();
}
// Tickets y cortes de la Caja, dentro de Facturado. Se piden solo al abrirlos y mes a mes.
let ventasView=newVentasView();
function ventasScope(){const key=facturadorKey();if(ventasView.key!==key)ventasView={...newVentasView(key),tipo:ventasView.tipo};return ventasView;}
const pintaVentas=view=>{if(ventasView===view&&view.tipo&&state.tab==='facturador'&&!state.route)render({quiet:true,mainOnly:true});};
async function cargaVentas(deNuevo=false){
 const view=ventasScope(),serial=++view.serial,vigente=()=>ventasView===view&&view.serial===serial&&facturadorKey()===view.key;
 const sucursal=state.business;view.error='';view.loading=true;
 try{
  if(deNuevo||!view.indice){
   const r=await readSales(sucursal);if(!vigente())return;
   const antes=new Map((view.indice||[]).map(m=>[m.m,JSON.stringify(m)]));
   for(const m of r.meses)if(antes.get(m.m)!==JSON.stringify(m)||m===r.meses.at(-1))view.meses.delete(m.m);
   Object.assign(view,{indice:r.meses,comprobadoEn:r.comprobadoEn,respaldo:r.respaldo});
   if(!mesesDe(view).includes(view.mes)){view.mes=mesesDe(view).at(-1)||'';view.todo=false;}
   pintaVentas(view);
  }
  const faltan=mesesEnVista(view).filter(m=>!view.meses.has(m));
  for(let i=0;i<faltan.length;i+=4){
   const lote=await Promise.all(faltan.slice(i,i+4).map(async m=>[m,(await readSales(sucursal,m)).filas]));
   if(!vigente())return;
   for(const [m,filas] of lote)view.meses.set(m,filas);
  }
 }catch(error){if(vigente())view.error=error?.message||'No se pudieron consultar las ventas.';}
 finally{if(vigente()){view.loading=false;pintaVentas(view);}}
}
const nombreMesVentas=v=>v.length===7?`${['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'][Number(v.slice(5))-1]} ${v.slice(0,4)}`:niceDayShort(v);
function ventasTabs(){
 if(!state.ventas)return '';
 const actual=ventasScope().tipo;
 return `<div class="sheet-tabs" role="group" aria-label="Qué consultar">${[['','Comprobantes'],['tickets','Tickets'],['cortes','Cortes']].map(([id,t])=>`<button type="button" data-do="ventas-tipo" data-tipo="${id}" class="${id===actual?'active':''}" aria-pressed="${id===actual}">${t}</button>`).join('')}</div>`;
}
function renderVentas(){
 const view=ventasScope();
 if(!view.indice&&!view.loading&&!view.error)queueMicrotask(()=>{if(ventasView===view&&!view.indice&&!view.loading&&!view.error)void cargaVentas();});
 return `<main class="page" id="main" data-v3526-page="facturador"><div class="route-head-row facturador-heading"><section class="screen-intro"><h1 class="page-title">Ventas de la Caja</h1><div class="subline">${esc(branchDisplayName())}</div></section><button class="round-button" data-do="ventas-refresh" aria-label="Actualizar ventas de la Caja" ${view.loading?'disabled':''}>${ico('refresh')}</button></div>
  ${ventasTabs()}
  ${ventasHtml(view,{esc,dinero:c=>moneyText(c),bloqueFecha:dateBlock,nombreMes:nombreMesVentas})}</main>`;
}
function buscaVentas(texto){
 const view=ventasScope(),b=leeBusqueda(texto);
 view.search=texto;view.page=0;view.todo=false;view.error='';
 if(b?.dia&&mesesDe(view).includes(b.dia.slice(0,7)))view.mes=b.dia.slice(0,7);
 render({quiet:true,mainOnly:true});if(mesesEnVista(view).some(m=>!view.meses.has(m)))void cargaVentas();
}
function renderFacturador(){
 if(state.ventas&&ventasScope().tipo)return renderVentas();
 ensureFacturadorScope();const f=facturadorView;
 if(!f.loadedAt&&!f.loading&&!f.error)queueMicrotask(()=>{if(facturadorView===f&&facturadorKey()===f.key&&state.tab==='facturador'&&!state.route)void refreshFacturador();});
 const header=`<div class="route-head-row facturador-heading"><section class="screen-intro"><h1 class="page-title">Facturador electrónico</h1><div class="subline">${esc(branchDisplayName())}</div></section><button class="round-button" data-do="facturador-refresh" aria-label="Actualizar ventas del Facturador" ${f.loading?'disabled':''}>${ico('refresh')}</button></div>${ventasTabs()}`;
 if(f.error)return `<main class="page" id="main" data-v3526-page="facturador">${header}<div class="card error-screen" role="alert"><h2>Lectura pendiente</h2><p>${esc(f.error)}</p><button class="primary-btn" data-do="facturador-refresh">Reintentar consulta</button></div></main>`;
 if(!f.loadedAt||f.loading)return `<main class="page" id="main" data-v3526-page="facturador">${header}<div class="card" role="status" aria-busy="true"><div class="empty">Consultando los comprobantes de esta sucursal…</div>${skeletonHtml()}</div></main>`;
 let summary;try{summary=summarizeFacturadorSales(f.rows,{month:f.month,businessId:state.business});}catch(error){return `<main class="page" id="main">${header}<div class="notice warning" role="alert">${esc(error.message)}</div></main>`;}
 const matching=filterFacturadorSales(summary.rows,f.search);
 const maxPage=Math.max(0,Math.ceil(matching.length/30)-1);
 f.page=Math.min(f.page,maxPage);
 const page=matching.slice(f.page*30,f.page*30+30);
 const metrics=summary.groups.map(g=>`<section class="card facturador-totals" aria-label="Sumatorias ${esc(g.currency)}">
   <div class="facturador-net"><p>Neto de comprobantes <span>${esc(g.currency)}</span></p><strong>${animMoney(g.total,g.currency)}</strong></div>
   <p class="soft-note">${g.salesCount} ${g.salesCount===1?'venta':'ventas'}${g.creditCount?` · ${g.creditCount} ${g.creditCount===1?'nota de crédito':'notas de crédito'}`:''}</p>${g.pendingVerificationCount?`<p class="facturador-review-note">Por confirmar · ${g.pendingVerificationCount} ${g.pendingVerificationCount===1?'comprobante':'comprobantes'} · ${moneyText(g.pendingVerificationTotal,g.currency)}</p>`:''}
   ${g.excludedCount?`<p class="soft-note">${Number(g.excludedCount)===1?'1 comprobante anulado, rechazado o descartado, fuera':`${g.excludedCount} comprobantes anulados, rechazados o descartados, fuera`} de las sumas.</p>`:''}</section>`).join('');
 const desglose=summary.groups.map(g=>`<dl class="card facturador-totals-grid">
     <div><dt>Ventas emitidas (${g.salesCount})</dt><dd>${moneyText(g.gross,g.currency)}</dd></div>
     <div><dt>Notas de crédito (${g.creditCount})</dt><dd>${g.credits?'−':''}${moneyText(g.credits,g.currency)}</dd></div>
     <div><dt>Subtotal neto</dt><dd>${moneyText(g.subtotal,g.currency)}</dd></div>
     <div><dt>ITBIS neto</dt><dd>${moneyText(g.itbis,g.currency)}</dd></div>
   </dl>`).join('');
 const detail=row=>{
  let items=[];try{const value=JSON.parse(row.items_json||'[]');if(Array.isArray(value))items=value.filter(i=>i&&typeof i==='object'&&!Array.isArray(i)).slice(0,60);}catch{}
  const estados=[[/^emitido$/i.test(row.estado||'')?'':row.estado||'Estado sin informar',''],[row.credit?'Nota de crédito':'',''],[row.documentalVerified?'XML cotejado':'','facturador-pill-checked'],[row.excluded?'Fuera del total':row.verificationLabel,row.pendingVerification?'facturador-pill-pending':'']];
  const statusMarkup=estados.filter(([label])=>label).map(([label,style])=>`<span class="facturador-pill ${style}">${esc(label)}</span>`).join('');
  const cliente=facturadorCustomerName(row);
  return `<details class="facturador-sale"><summary>${dateBlock(row.fecha)}<span class="facturador-sale-id"><b>${esc(cliente)}</b><small>${esc(row.fecha?niceDayShort(row.fecha):'Sin fecha')}</small></span><strong class="facturador-sale-amount ${row.excluded?'muted':row.credit?'expense-text':''}">${row.credit&&!row.excluded?'−':''}${moneyText(row.total_centavos,row.moneda)}</strong><span class="facturador-sale-chevron" aria-hidden="true"></span><span class="facturador-sale-status">${statusMarkup}</span></summary><div class="facturador-sale-body"><div class="info-line"><span>Cliente</span><strong>${esc(cliente)}</strong></div><div class="info-line"><span>e-CF</span><strong>${esc(row.encf||'Sin número')}</strong></div><div class="info-line"><span>RNC</span><strong>${esc(row.rnc||'No indicado')}</strong></div><div class="info-line"><span>Subtotal</span><strong>${moneyText(row.subtotal_centavos,row.moneda)}</strong></div><div class="info-line"><span>ITBIS</span><strong>${moneyText(row.itbis_centavos,row.moneda)}</strong></div><div class="info-line"><span>Forma de pago</span><strong>${esc(row.forma_pago||'No indicada')}</strong></div><div class="info-line"><span>Estado del origen</span><strong>${esc(row.estado||'No indicado')}</strong></div>${row.encf_modificado?`<div class="info-line"><span>e-CF relacionado</span><strong>${esc(row.encf_modificado)}</strong></div>`:''}${items.length?`<ul class="facturador-items">${items.map(i=>`<li>${esc(i.nombre||'Artículo')} × ${esc(i.cantidad??1)}${Number.isSafeInteger(i.monto_centavos)?` · ${moneyText(i.monto_centavos,row.moneda)}`:''}</li>`).join('')}</ul>`:''}</div></details>`;
 };
 const readAt=new Intl.DateTimeFormat('es-DO',{dateStyle:'short',timeStyle:'short',timeZone:'America/Santo_Domingo'}).format(new Date(f.loadedAt));
 const displayedCount=f.search?`${matching.length} de ${summary.selectedRecords}`:`${summary.selectedRecords}`;
 const emptyList=f.search?'No hay comprobantes que coincidan con la búsqueda en este periodo.':'Hermes todavía no ha registrado ventas para este periodo.';
 const avisos=`${summary.duplicates?`${Number(summary.duplicates)===1?'1 captura repetida de e-CF se cuenta':`${summary.duplicates} capturas repetidas de e-CF se cuentan`} una sola vez. `:''}${summary.withoutDate?'Hay comprobantes sin fecha, visibles en Todas las ventas.':''}`;
 const buscador=`<form id="facturador-search" class="card facturador-search" role="search" aria-label="Búsqueda de comprobantes">
   <label class="field-label" for="facturador-query">Buscar comprobantes</label>
   <div class="facturador-search-fields">
    <input class="field-control" id="facturador-query" name="facturador-query" maxlength="120" inputmode="search" autocomplete="off"
     placeholder="e-CF, cliente o pago" value="${esc(f.search)}">
    <button class="secondary-btn" type="submit">Buscar</button>
   </div>
   ${f.search?'<button type="button" class="facturador-search-clear" data-do="facturador-search-clear">Quitar búsqueda</button>':''}
  </form>`;
 const libros=(state.fiscalProvisional||state.ledgerReadAt)?'':'<button class="secondary-btn full" data-do="route" data-route="books">Libros fiscales y revisión con Hermes</button>';
 return `<main class="page" id="main" data-v3526-page="facturador">
  ${header}
  ${metrics||'<div class="card"><div class="empty">No hay comprobantes para este periodo.</div></div>'}
  ${avisos?`<p class="soft-note">${avisos}</p>`:''}
  <div class="card facturador-filter">
   <label class="field-label" for="facturador-month">Periodo</label>
   <div class="facturador-periodo">
    <div class="facturador-month-wrap ${f.month?'':'is-empty'}">
     <input class="field-control" id="facturador-month" type="month" name="facturador-month" value="${esc(f.month)}" aria-label="Mes de ventas del Facturador">
     ${f.month?'':'<span class="facturador-month-hint" aria-hidden="true">Elegir mes</span>'}
    </div>
    <button class="secondary-btn ${f.month?'':'is-selected'}" data-do="facturador-all" aria-pressed="${f.month?'false':'true'}">Todas</button>
   </div>
   <p class="soft-note">${isLive?'Leído':'Demo'} ${esc(readAt)}</p>
   ${f.refreshError?'<p class="soft-note" role="alert">No se pudo actualizar. Se muestran las cifras de la última lectura. <button class="text-link" type="button" data-do="facturador-refresh">Reintentar</button></p>':''}
  </div>
  <div class="section-head"><h2 id="facturador-results-heading" tabindex="-1">Registros de ventas</h2><small>${displayedCount}</small></div>
  <div class="card facturador-sales-list">${page.map(detail).join('')||`<div class="empty">${emptyList}</div>`}</div>
  ${maxPage?`<div class="btn-pair facturador-pagination"><button class="secondary-btn" data-do="facturador-page" data-step="-1" ${f.page===0?'disabled':''}>Anterior</button><button class="secondary-btn" data-do="facturador-page" data-step="1" ${f.page===maxPage?'disabled':''}>Siguiente</button></div><p class="soft-note">Página ${f.page+1} de ${maxPage+1}</p>`:''}
  ${masOpciones('facturador',desglose+buscador+libros,'Más opciones',Boolean(f.search))}
 </main>`;
}
// Libros fiscales 606/607 en el Excel de Drive. Hermes registra una vez al día con el interruptor encendido.
function renderBooks(){
 const pref=state.data?.preferences||{},cfg=pref.libros_fiscales||{},st=pref.libros_fiscales_estado||{};
 const cuando=v=>{const t=Date.parse(v||'');return Number.isFinite(t)?new Intl.DateTimeFormat('es-DO',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Santo_Domingo'}).format(new Date(t)):'Nunca'};
 const pendiente=Date.parse(cfg.solicitud_at||'')>Date.parse(st.ultima_corrida_at||'')||(cfg.solicitud_at&&!st.ultima_corrida_at);
 const canDownload=canDownloadBooks();
 return `<main class="page" id="main">${routeHead('Libros fiscales','')}
 <div class="card books-card"><div class="books-head">${ico('book','lg')}<div><b>Registro automático</b><small>${cfg.auto?'Encendido: se anota una vez al día':'Apagado: solo cuando usted lo pida'}</small></div>
 <button class="switch ${cfg.auto?'on':''}" type="button" role="switch" aria-checked="${cfg.auto?'true':'false'}" aria-label="Registro automático de libros" data-do="books-toggle" ${state.busy||!canWriteBranch()?'disabled':''}><span></span></button></div>
 <button class="primary-btn full" type="button" data-do="books-now" ${state.busy||!canWriteBranch()?'disabled':''}>${ico('refresh','sm')} Anotar ahora</button>
 ${isLive&&!canWriteBranch()?'<p class="soft-note">El registro automático y «Anotar ahora» todavía no están disponibles desde el teléfono.</p>':''}
 ${pendiente?'<div class="notice">Pedido enviado. La PC lo anota en los próximos 15 minutos.</div>':''}
 ${Number(st.revisar||0)?`<div class="notice warning">${Number(st.revisar)} por revisar: no entran al libro.</div>`:''}
 ${st.ultimo_error_at?`<div class="notice warning">${esc(st.mensaje||'La última pasada no pudo escribir el libro.')}</div>`:''}</div>
 ${botonSubirFactura()}<div id="v3526FiscalHost"></div>
 ${masOpciones('libros',`<div class="section-head"><h2>Última corrida</h2></div><div class="card">
 <div class="info-line"><span>Cuándo</span><strong>${esc(cuando(st.ultima_corrida_at))}</strong></div>
 <div class="info-line"><span>Compras anotadas</span><strong>${Number(st.compras||0)}</strong></div>
 <div class="info-line"><span>Ventas anotadas</span><strong>${Number(st.ventas||0)}</strong></div>
 <div class="info-line"><span>Por revisar</span><strong>${Number(st.revisar||0)}</strong></div>
 ${!st.ultimo_error_at&&st.mensaje?`<p class="soft-note">${esc(st.mensaje)}</p>`:''}</div>
 <div class="section-head"><h2>Descargar archivos</h2></div><div class="card">
 <button class="secondary-btn full" type="button" data-do="books-download" data-book="active" ${canDownload?'':'disabled'}>${ico('arrow-down','sm')} Libro actualizado 606/607</button>
 <button class="secondary-btn full" type="button" data-do="books-download" data-book="template" style="margin-top:10px" ${canDownload?'':'disabled'}>${ico('arrow-down','sm')} Plantilla 606/607</button>
 <p class="soft-note">${isLive&&state.business==='dcarela'?'Archivos privados de Central. Se comprueba el SHA-256 antes de descargar.':isLive?'Los archivos de Central no están disponibles desde Plaza.':'Inicia sesión en Central para descargar archivos reales.'}</p></div>
 <p class="soft-note">Compras: las facturas con RNC y NCF que usted manda por WhatsApp. Ventas: los XML de e-CF que guarde en la carpeta «e-CF emitidos (XML)» de Drive y, si la deja abierta en el navegador de Hermes, la lista de comprobantes del Facturador Gratuito. Las que tienen RNC, NCF o fecha ilegible quedan «por revisar» y no entran al libro.</p>
 <p class="soft-note">También por WhatsApp: «libros», «activa libros», «apaga libros».</p>`)}</main>`}
async function saveFiscalBookSnapshot(result,book){
 const files={active:"Libros fiscales D'Carela 2026.xlsx",template:'PLANTILLA Libro Ventas 607 y Compras 606.xlsx'};
 const name=files[book],mime='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
 if(!name||result?.file_name!==name||result?.content_type!==mime)throw new Error('El archivo fiscal recibido no coincide con el solicitado.');
 const size=Number(result.size_bytes),encoded=String(result.data_base64||'');
 if(!Number.isSafeInteger(size)||size<4||size>8*1024*1024||encoded.length>Math.ceil(8*1024*1024/3)*4+4)throw new Error('Tamaño del libro fiscal no válido.');
 let binary;try{binary=atob(encoded)}catch{throw new Error('El libro fiscal llegó incompleto.');}
 if(binary.length!==size)throw new Error('El tamaño del libro fiscal descargado no coincide.');
 const bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
 const expectedHash=String(result.sha256||'').toUpperCase();
 if(!/^[A-F0-9]{64}$/.test(expectedHash)||!globalThis.crypto?.subtle)throw new Error('No se pudo verificar la integridad del libro fiscal.');
 const digest=await crypto.subtle.digest('SHA-256',bytes);
 const actualHash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('').toUpperCase();
 if(actualHash!==expectedHash)throw new Error('El SHA-256 del libro fiscal no coincide.');
 const url=URL.createObjectURL(new Blob([bytes],{type:mime}));
 const link=document.createElement('a');link.href=url;link.download=name;document.body.append(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),60000);
}
function renderCajaCrm(){return `<main class="page" id="main" data-v3526-page="caja_crm">${routeHead('Caja y CRM en vivo','Caja, chats y atención al cliente')}<div id="v3526CajaCrmHost"></div></main>`}
function renderMail(){return `<main class="page" id="main" data-v3526-page="mail">${routeHead('Correos y Códigos Cash','Cuentas Gmail, transferencias y retiros cash')}<div id="v3526MailHost"></div></main>`}
function renderSettings(){const userEmail=isLive?(window.DcarelaFirebase?.getCurrentUser?.()?.email||''):'demo@dcarelacompufoto.com';return `<main class="page" id="main" data-v3526-page="settings">${routeHead('Ajustes','Conexión en vivo, alertas y tema')}<div id="v3526SettingsTopHost"></div><div class="card" style="padding:15px"><label class="field-label" for="theme-choice" style="margin-top:0">Apariencia</label><select class="field-select" id="theme-choice" name="theme"><option value="light" ${state.theme==='light'?'selected':''}>Claro</option><option value="dark" ${state.theme==='dark'?'selected':''}>Oscuro</option></select><label class="field-label" for="pref-currency">Moneda de las vistas</label><select class="field-select" id="pref-currency" name="currency">${currencyOption('DOP')}${currencyOption('USD')}</select></div>${masOpciones('ajustes',`<div class="card" style="padding:15px"><div class="info-line"><span>Sucursal</span><strong>${esc(branchDisplayName())}</strong></div><div class="info-line"><span>Versión de la app</span><strong>v${APP_VERSION}</strong></div></div><div id="v3526ConnectionHost"><div class="section-head"><h2>Caja y CRM</h2></div><div class="card small-card"><h3>${isLive?'Base de D’ Carela · En línea':'Demostración sin escritura'}</h3><p>${isLive?`Cuenta activa: ${esc(userEmail||'autorizada')}. Turnos y chats: Más → Otras opciones → «Caja y CRM en vivo».`:'Previsualización interactiva sin alterar la base real.'}</p></div></div>`)}</main>`}
function renderMain(){if(state.loading)return `<main class="page"><div class="card error-screen" role="status" aria-busy="true"><h2>Consultando el libro financiero...</h2><p>No se mostrarán cifras hasta completar la lectura.</p>${skeletonHtml()}</div></main>`;
 if(state.authRequired){const isPlaza=branchAppKind==='plaza';const branchTitle=isPlaza?'Plaza Artesanal':'Central';return `<main class="page"><section class="login-screen v3526-login-card"><div class="v3526-branch-pill ${isPlaza?'is-plaza':''}">${isPlaza?'🏬':'🏢'} Sucursal ${esc(branchTitle)} · ${isLive?'Acceso privado':'Vista Previa'}</div><div style="display:flex;align-items:center;gap:12px;margin:10px 0 8px"><img class="brand-logo" src="./icons/dcarela-logo.png" width="46" height="46" alt="Logo ${esc(branchTitle)}"><div><div class="eyebrow" style="margin:0">ACCESO EXCLUSIVO</div><h1 class="page-title" style="margin:2px 0 0">D’ Carela · ${esc(branchTitle)}</h1></div></div><p class="subline">${isLive?'Inicie sesión con su cuenta autorizada del CRM. Los libros de esta sucursal se consultan solo tras validar tu acceso.':'Previsualización de pantalla de acceso independiente para la PWA de '+esc(branchTitle)+'.'}</p><form id="login-form" class="login-form"><label class="field-label" for="finance-email">Correo</label><input class="field-control" id="finance-email" name="login-email" type="email" inputmode="email" autocomplete="username" value="${esc(state.loginEmail)}" placeholder="admin@dcarelacompufoto.com" ${isLive?'required':''}><label class="field-label" for="finance-password">Contraseña</label><input class="field-control" id="finance-password" name="login-password" type="password" autocomplete="current-password" placeholder="••••••••" ${isLive?'required':''}>${state.loginError?`<p class="login-error" role="alert">${esc(state.loginError)}</p>`:''}<button class="primary-btn full" type="submit" ${state.loginBusy?'disabled':''}>${state.loginBusy?'Comprobando acceso…':`Entrar a ${esc(branchTitle)}`}</button></form></section></main>`;}
 if(state.tab==='facturador'&&!state.route)return renderFacturador();
 if(state.error)return `<main class="page"><div class="card error-screen" role="alert"><div class="error-symbol">${ico('info','lg')}</div><h2>Datos no verificados</h2><p>${esc(state.error)}</p><button class="primary-btn" data-do="retry">${ico('refresh','sm')} Reintentar consulta</button></div></main>`;
 if(state.route==='recurrentes')return renderRecurrentes();if(state.route==='conciliar')return renderConciliar();if(state.route==='bancos'&&canUseBancos())return renderBancos();if(state.route==='inventario'&&canUseInventario())return renderInventario();if(state.route==='caja_crm')return renderCajaCrm();if(state.route==='debts')return renderDebts();if(state.route==='search')return renderSearch(true);if(state.route==='mail')return renderMail();if(state.route==='books')return renderBooks();if(state.route==='budgets')return renderBudgets();if(state.route==='cards')return renderCards();if(state.route==='settings')return renderSettings();
 return state.tab==='finance'?renderFinance():state.tab==='debts'?renderDebts():state.tab==='more'?renderMore():renderHome()}
function modalFrame(title,inner){return `<div class="overlay" data-do="backdrop"><section class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="sheet-grab"></div><div class="sheet-header"><h2>${esc(title)}</h2><button class="round-button" data-do="close" aria-label="Cerrar ventana">${ico('x')}</button></div>${inner}</section></div>`}
function accountActivitySeries(a){
 const unique=core.deduplicateMovements(rows()).filter(m=>core.isActiveMovement(m)&&m.fecha);
 const monthRows=unique.filter(m=>matchingMonth(m));
 const pool=monthRows.some(m=>m.cuenta_id===a.id||m.cuenta_destino_id===a.id)?monthRows:unique;
 const byDay=new Map();
 let totalIn=0,totalOut=0;
 const addDay=(day,inAmt,outAmt)=>{const cur=byDay.get(day)||{day,in:0,out:0};cur.in+=inAmt;cur.out+=outAmt;byDay.set(day,cur)};
 for(const m of pool){
  const amt=Math.abs(Number(m.monto_centavos)||0),fee=core.transferCommissionCents(m,unique);
  const src=m.cuenta_origen_id||m.cuentaOrigenId||(['gasto','transferencia','ajuste_negativo'].includes(m.tipo)?m.cuenta_id:null);
  const dst=m.cuenta_destino_id||m.cuentaDestinoId||(['ingreso','ajuste_positivo'].includes(m.tipo)?m.cuenta_id:null);
  let inAmt=0,outAmt=0;
  if(String(dst||'')===String(a.id))inAmt+=amt;
  if(String(src||'')===String(a.id))outAmt+=amt+fee;
  if(!inAmt&&!outAmt)continue;
  totalIn+=inAmt;totalOut+=outAmt;
  addDay(m.fecha,inAmt,outAmt);
 }
 const entries=[...byDay.values()].sort((x,y)=>x.day.localeCompare(y.day)).slice(-14);
 return {entries,totalIn,totalOut,inCurrentMonth:pool===monthRows};
}
function accountMiniChart(a){
 const {entries,totalIn,totalOut,inCurrentMonth}=accountActivitySeries(a);
 const periodLabel=inCurrentMonth?longMonth(state.month):'Historial reciente';
 const max=Math.max(1,...entries.flatMap(e=>[e.in,e.out]));
 const w=360,h=88,padL=2,padR=2,top=8,baseY=68,usableW=w-padL-padR;
 const step=entries.length?usableW/entries.length:usableW;
 const barW=Math.max(3,Math.min(10,step*.32));
 const barH=v=>v>0?Math.max(3,Math.round((v/max)*(baseY-top))):0;
 const marks=[0,Math.floor((entries.length-1)/2),entries.length-1].filter((v,i,arr)=>entries.length&&arr.indexOf(v)===i);
 return `<section class="account-chart-panel" aria-label="Mini gráfica de ${esc(a.nombre)}"><div class="account-chart-head"><h3>Movimiento de la cuenta</h3><small>${esc(periodLabel)} · ${plural(entries.length,'día','días')}</small></div><div class="account-chart-metrics"><div class="account-chart-stat"><small>Entradas</small><strong class="income-text">${animMoney(totalIn,a.moneda,{prefix:'+'})}</strong></div><div class="account-chart-stat"><small>Salidas</small><strong class="expense-text">${animMoney(totalOut,a.moneda,{prefix:'−'})}</strong></div></div>${entries.length>=2?`<svg class="mini-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Entradas y salidas por día"><line class="mini-axis" x1="${padL}" y1="${baseY}" x2="${w-padR}" y2="${baseY}"/>${entries.map((e,i)=>{const cx=padL+i*step+step/2;const hIn=barH(e.in),hOut=barH(e.out);return `${hIn?`<rect class="mini-bar-in" x="${(cx-barW-.5).toFixed(1)}" y="${baseY-hIn}" width="${barW.toFixed(1)}" height="${hIn}" rx="2"/>`:''}${hOut?`<rect class="mini-bar-out" x="${(cx+.5).toFixed(1)}" y="${baseY-hOut}" width="${barW.toFixed(1)}" height="${hOut}" rx="2"/>`:''}`}).join('')}${marks.map(i=>{const cx=padL+i*step+step/2;return `<text x="${cx.toFixed(1)}" y="81" text-anchor="${i===0?'start':i===entries.length-1?'end':'middle'}">${esc(entries[i].day.slice(8))}/${esc(entries[i].day.slice(5,7))}</text>`}).join('')}</svg>`:'<p class="soft-note" style="margin:2px 0 0">Aún no hay suficientes días con actividad para graficar la tendencia.</p>'}</section>`;
}
function modalAccount(){const a=account(state.accountId);if(!a)return modalFrame('Cuenta','<div class="empty">Cuenta no disponible.</div>');const history=activeByAccount(a);
 return modalFrame('Detalle de cuenta',`<div class="account-sheet-head">${accountBadge(a,true)}<div><div class="pill">${a.tipo==='banco'?'Banco':a.tipo==='tarjeta_credito'?'Tarjeta':'Efectivo'}</div><div class="account-large"><small>${esc(a.nombre)} · ${a.tipo==='tarjeta_credito'?'Deuda actual':'Saldo actual'}</small><strong class="${porCuadrar(a)?'warning-text':a.tipo==='tarjeta_credito'&&accountBalance(a)<0?'expense-text':''}">${porCuadrar(a)?'Falta cuadrar esta tarjeta':animMoney(accountBalance(a),a.moneda)}</strong></div></div></div>${porCuadrar(a)?`<div class="notice warning">El libro muestra ${moneyText(accountBalance(a),a.moneda)} a favor y no consta un saldo a favor. Cuádrela con lo que enseña el banco.</div>`:''}<div class="btn-pair"><button class="secondary-btn" data-do="reconcile">${ico('check','sm')} ${a.tipo==='tarjeta_credito'?'Cuadrar':'Conciliar'}</button><button class="${a.tipo==='tarjeta_credito'&&accountBalance(a)<0?'secondary-btn':'primary-btn'}" data-do="account-transfer">${ico('arrows','sm')} Transferir</button></div>${a.tipo==='tarjeta_credito'&&accountBalance(a)<0?`<button class="primary-btn full" type="button" data-do="card-pay" data-id="${esc(a.id)}" style="margin-top:10px" ${canWriteMovement()?'':'disabled'}>Pagar tarjeta</button>`:''}<button class="secondary-btn full" type="button" data-do="search-account" data-id="${esc(a.id)}" style="margin-top:10px">Buscar en esta cuenta</button>${masOpciones('cuenta',`<button class="secondary-btn full" data-do="account-edit">${ico('edit','sm')} Editar cuenta</button>${lockedEditNote()}${accountMiniChart(a)}`)}<h3>Historial de esta cuenta</h3><div>${movementsUI(history,9)}</div>`)}
function modalAccountsFilter(){return modalFrame('Elegir cuentas',`<p class="soft-note">Puedes seleccionar varias cuentas para la búsqueda. No se combinan monedas.</p><div>${accounts().map(a=>`<label class="option-line option-account"><input type="checkbox" name="account-toggle" value="${esc(a.id)}" ${state.search.accountIds.includes(a.id)?'checked':''}>${accountBadge(a)}<span>${esc(a.nombre)} <small style="color:var(--muted)">${a.moneda}</small></span></label>`).join('')}</div><button class="primary-btn full" data-do="close" style="margin-top:15px">Aplicar selección</button>`)}
function saleDetailHtml(m){
 const event=saleForMovement(m);
 if(!event)return m.origen==='pos_venta'||m.venta_id?'<div class="notice warning">El movimiento ya llegó, pero el detalle de la venta no llegó en esta lectura. Actualiza el libro para comprobarlo.</div>':'';
 const p=salePayload(event), lines=Array.isArray(p.lineas)?p.lineas:Array.isArray(p.items)?p.items:[], payments=Array.isArray(p.pagos)?p.pagos:[];
 const val=(label,value)=>value==null||value===''?'':`<div class="info-line"><span>${label}</span><strong>${esc(value)}</strong></div>`;
 const cents=(label,value)=>value!=null&&value!==''&&Number.isSafeInteger(Number(value))?val(label,moneyText(Number(value),curr(m))):'';
 const saleMoney=value=>value!=null&&value!==''&&Number.isSafeInteger(Number(value))?moneyText(Number(value),curr(m)):'Importe no disponible';
 return `<h3>Venta de Caja</h3><div class="card">${val('Folio',p.folio||p.numero||p.ticket)}${val('Cliente',p.clienteNombre||p.cliente_nombre)}${val('Caja',p.cajaNombre||p.caja_nombre)}${val('Atendió',p.usuarioNombre||p.cajeroNombre)}${cents('Total de la venta',p.totalCobradoCentavos??p.total_centavos??p.totalCentavos)}${cents('Descuento',p.descuentoCentavos??p.descuento_centavos)}${cents('ITBIS',p.itbisCentavos??p.itbis_centavos)}</div>
 <h3>Productos y servicios</h3><div class="card">${lines.length?lines.map(l=>`<div class="info-line"><span>${esc(l.nombre||l.descripcion||l.productoNombre||'Línea de venta')}${l.cantidad!=null?' · '+esc(l.cantidad):''}</span><strong>${saleMoney(l.importeFinalCentavos??l.totalCentavos)}</strong></div>`).join(''):'<div class="empty">Caja no entregó el desglose de productos de esta venta.</div>'}</div>
 ${payments.length?`<h3>Pagos de la venta</h3><div class="card">${payments.map(pay=>`<div class="info-line"><span>${esc(pay.metodo||pay.metodoPago||pay.method||'Método no indicado')}</span><strong>${saleMoney(pay.montoCentavos??pay.monto_centavos??pay.amountCents)}</strong></div>`).join('')}</div>`:''}${p.nota?`<p class="soft-note">${esc(p.nota)}</p>`:''}`;
}
function terminalReceiptUI(m){
 const historicalCashRepair=/^owner-repair-20261105-cash-(entrada|comida|regalos|desayuno|viajante|intermediarios)$/.test(String(m.id||''));
 if(!isLive||(!historicalCashRepair&&(m.origen!=='panel'||!m.sync_event_id)))return '';
 const receipt=state.receiptMovementId===m.id?state.receiptStatus:null;
 const message=receipt?.status==='applied'
  ?`Caja ${esc(receipt.deviceId)} confirmó ${receipt.historicalRepair?'la reparación histórica':'la recepción'}${receipt.appliedAt?` · ${esc(receipt.appliedAt)}`:''}. Esto no coteja el saldo físico.`
  :receipt?.status==='not_observed'?'La Caja todavía no lo confirma. El movimiento está en el CRM.'
  :receipt?.status==='inconclusive'?'La consulta alcanzó su límite; no se puede concluir si Caja lo recibió.'
  :receipt?.status==='unavailable'?'Faltan datos del movimiento para saber si llegó a la Caja.'
  :receipt?.status==='error'?`No se pudo verificar Caja: ${esc(receipt.message)}`
  :'Registrado en CRM. Recepción de Caja sin comprobar.';
 return `<div class="notice" role="status">${message}</div><button class="secondary-btn full" data-do="check-terminal-receipt" ${state.receiptBusy?'disabled':''}>${state.receiptBusy?'Consultando Caja…':'Comprobar recepción en Caja'}</button>`;
}
function modalMovement(){const m=rows().find(x=>x.id===state.movementId);if(!m)return modalFrame('Movimiento','<div class="empty">No disponible</div>');const pfx=m.tipo==='gasto'?'−':m.tipo==='ingreso'?'+':'';return modalFrame('Detalle del movimiento',`<div class="pill">${esc(m.tipo.toUpperCase())} · ${esc(m.estado)}</div><div class="account-large"><small>${esc(movementTitle(m))}</small><strong class="${m.tipo==='gasto'?'expense-text':m.tipo==='ingreso'?'income-text':'warning-text'}">${animMoney(m.monto_centavos,curr(m),{prefix:pfx})}</strong></div><div class="card"><div class="info-line"><span>Fecha</span><strong>${niceDay(m.fecha)}</strong></div><div class="info-line"><span>Categoría</span><strong>${esc(cat(m.categoria_id)?.nombre||'Sin categoría')}</strong></div><div class="info-line"><span>Cuenta</span><strong>${esc(account(m.cuenta_id)?.nombre||'No verificada')}</strong></div>${m.tipo==='transferencia'?`<div class="info-line"><span>Destino</span><strong>${esc(account(m.cuenta_destino_id)?.nombre||'No verificado')}</strong></div>`:''}${m.origen==='conciliacion_propietario'&&m.nota?`<div class="info-line"><span>Motivo</span><strong>${esc(m.nota)}</strong></div>`:''}${m.historial===true?`<div class="info-line"><span>En los gastos del mes</span><strong>${m.afecta_resultado===false?'No cuenta':'Sí cuenta'}</strong></div>`:''}</div>${m.historial===true?`<div class="notice">Historial: es de antes del cuadre${m.cuadre_at?` del ${esc(niceDay(core.businessDay(m.cuadre_at)))}`:''}. No movió el saldo de la cuenta ni baja a la Caja.</div>`:''}${terminalReceiptUI(m)}${saleDetailHtml(m)}${['gasto','ingreso'].includes(m.tipo)&&m.estado!=='anulado'&&canWriteBranch()?`<button class="primary-btn full" data-do="movement-repeat" style="margin-top:14px">${ico('repeat','sm')} Repetir este ${m.tipo}</button>`:''}${eliminarHtml(m)}`)}
// ---------------- eliminar un movimiento (`pwaFinanzasAuto` anula) ----------------
const MOTIVOS_ANULA=['Duplicado','Monto equivocado','No era mío','Otro'];
// Sin respuesta no se reenvía; una lectura correcta posterior que lo enseñe vivo permite reintentar (el servidor no anula dos veces).
function anulaEnDuda(id){
 const desde=state.anulaDudosa?.[id];if(desde===undefined)return false;
 return !(lastLoadedAt>desde&&!state.copyAt&&!state.financeChecking&&rows().some(x=>x.id===id&&x.estado!=='anulado'));
}
function eliminarHtml(m){
 if(m.estado==='anulado')return '';
 if(state.anulaDudosa?.[m.id]!==undefined&&anulaEnDuda(m.id))return '<div class="notice warning" role="status">No se supo si se eliminó. Toque actualizar y revise este movimiento antes de hacer nada.</div>';
 const a=autoDe(),r=auto.anulable(a.negocio===state.business?a.estado:null,m);
 if(r.ok&&canWriteMovement()&&!state.copyAt&&!state.financeChecking)return '<button class="danger-btn full" type="button" data-do="an-abrir" style="margin-top:10px">Eliminar</button>';
 const porque=r.ok?'Para eliminar se necesita conexión completa y permiso de dueño o administrador.':r.razon;
 // La anulación de antes solo se ofrece donde ya funciona.
 return `<p class="soft-note">${esc(porque)}</p>${canCancelMovement(state.business)?masOpciones('movimiento','<button class="danger-btn full" data-do="void-confirm">Anular</button><p class="soft-note">Anular conserva el movimiento y su historial.</p>'):''}`;
}
function modalAnular(){
 const q=state.anula;if(!q)return modalFrame('Eliminar movimiento','<div class="empty">Sin movimiento.</div>');
 const m=q.m,resumen=`<div class="account-large"><small>${esc(movementTitle(m))} · ${esc(niceDay(m.fecha))}</small><strong>${moneyText(m.monto_centavos,curr(m))}</strong></div>`;
 const cerrar='<button class="secondary-btn full" type="button" data-do="close" style="margin-top:12px">Cerrar</button>';
 const hoja=html=>modalFrame('Eliminar movimiento',resumen+html);
 const dudo=state.anulaDudosa?.[m.id]!==undefined;
 if(dudo&&anulaEnDuda(m.id))return hoja(`<div class="notice warning" role="alert">No se supo si se eliminó. No lo mande otra vez: toque actualizar y revise el movimiento.</div>${cerrar}`);
 if(q.fin==='ensayo')return hoja(`<div class="notice warning" role="status">Fue una prueba: no se guardó nada y el movimiento sigue igual.</div>${cerrar}`);
 if(q.fin==='si'){const otra=canWriteMovement()&&['gasto','ingreso','transferencia'].includes(m.tipo);
  return hoja(`<div class="notice" role="status">Eliminado. Se quitó de las cuentas y quedó guardado como anulado.${q.avisos?' El aviso del banco volvió a Bancos para confirmarlo.':''}</div>${otra?'<button class="primary-btn full" type="button" data-do="movement-repeat" data-from="anulado" style="margin-top:12px">Registrar de nuevo corregido</button>':''}${cerrar}`)}
 const chips=MOTIVOS_ANULA.map(x=>`<button type="button" class="chip ${q.motivo===x?'is-active':''}" data-do="an-motivo" data-motivo="${x}" aria-pressed="${q.motivo===x}" style="min-height:44px">${x}</button>`).join('');
 return hoja(`${dudo?'<div class="notice warning" role="status">No se supo si se eliminó, pero la lectura nueva muestra que sigue. Puede intentarlo otra vez.</div>':''}<p class="soft-note">Se quita de las cuentas y el saldo vuelve. Queda guardado como anulado.</p><p class="field-label">¿Por qué lo elimina?</p><div class="search-chips" role="group" aria-label="Motivo" style="flex-wrap:wrap;overflow:visible;-webkit-mask-image:none;mask-image:none">${chips}</div>${q.motivo==='Otro'?`<label class="field-label" for="an-otro">Escriba el motivo</label><input class="field-control" id="an-otro" name="an-otro" maxlength="200" autocomplete="off" value="${esc(q.otro)}">`:''}${q.error?`<div class="notice warning" role="alert">${esc(q.error)}</div>`:''}<button class="danger-btn full" type="button" data-do="an-guardar"${autoDe().ocupado?' disabled':''} style="margin-top:14px">Eliminar</button>${cerrar}`);
}
async function accionAnular(action,btn){
 if(action==='an-abrir'){const m=rows().find(x=>x.id===state.movementId);if(!m)return;state.anula={m:{...m},motivo:'',otro:'',error:'',fin:''};openModal('anular');return}
 const q=state.anula;if(!q)return;
 const id=q.m.id,m={...q.m},nombre=`«${movementTitle(m)}» de ${moneyText(m.monto_centavos,curr(m))}`;
 // La respuesta es de ESTE envío: solo toca la hoja si sigue abierta y es la suya.
 const suya=()=>state.modal==='anular'&&state.anula?.m.id===id;
 const pon=cambios=>{if(!suya())return;state.anula={...state.anula,...cambios};render({modalOnly:true})};
 if(action==='an-motivo'){pon({motivo:btn.dataset.motivo,error:''});return}
 if(action!=='an-guardar'||q.fin||(state.anulaDudosa?.[id]!==undefined&&anulaEnDuda(id))||autoDe().ocupado)return;
 const motivo=String(q.motivo==='Otro'?q.otro:q.motivo).trim().slice(0,200);
 if(!motivo){pon({error:'Elija o escriba el motivo.'});return}
 let fallo='',dudoso=false;
 const r=await autoEnvia('anula',{asientoId:id,motivo},'Movimiento eliminado.',null,e=>{
  // Solo un rechazo claro del servidor asegura que no se guardó.
  const rechazo=e?.status>=400&&e.status<500&&![408,425,429].includes(e.status);
  dudoso=!rechazo;fallo=rechazo?e.message:'';
  if(dudoso)state.anulaDudosa={...state.anulaDudosa,[id]:lastLoadedAt};
  if(suya())state.anula={...state.anula,error:fallo};
 });
 if(r)pon({fin:r.ensayo?'ensayo':'si',confirmado:r.ensayo?null:m,avisos:r.avisos_reabiertos?.length||0,error:''});
 else pon({});
 if(!suya()){
  if(r)note(r.ensayo?`Fue una prueba: ${nombre} no se eliminó.`:`${nombre} quedó eliminado.`);
  else if(fallo)note(`No se eliminó ${nombre}: ${fallo}`);
  else if(dudoso)note(`No se supo si se eliminó ${nombre}. Revíselo antes de repetirlo.`);
  // Otra hoja pudo abrirse esperando este envío: se sueltan sus botones sin repintarla.
  globalThis.document?.querySelectorAll('[data-do="an-guardar"],[data-do="au-origen-guarda"],[data-do="au-estado-guarda"],[data-do="au-llave-crea"]').forEach(b=>b.removeAttribute('disabled'));
 }
 if((r&&!r.ensayo)||dudoso){
  await load({silent:true});
  if(dudoso&&rows().some(x=>x.id===id&&x.estado==='anulado')){
   const {[id]:_,...otras}=state.anulaDudosa;state.anulaDudosa=otras;
   if(suya())pon({fin:'si',confirmado:m,error:''});else note(`${nombre} quedó eliminado.`);
  }else pon({});
 }
}
// fin eliminar
function modalVoid(){return modalFrame('Confirmar anulación',`<div class="notice warning">Esta acción preservará el movimiento original con estado «anulado». No crea otro gasto ni otra transferencia.</div><label class="field-label" for="void-reason">Motivo de anulación</label><textarea class="field-area" id="void-reason" name="void-reason" placeholder="Motivo obligatorio" rows="3"></textarea><div class="btn-pair" style="margin-top:14px"><button class="secondary-btn" data-do="movement" data-id="${esc(state.movementId)}">Volver</button><button class="danger-btn" data-do="void-save">Confirmar anulación</button></div>`)}
function modalAccountEdit(){const a=account(state.accountId);if(!a)return '';
 return modalFrame('Editar cuenta',`<label class="field-label" for="account-name">Nombre</label><input class="field-control" id="account-name" value="${esc(a.nombre)}"><label class="field-label">Moneda</label><input class="field-control" value="${esc(a.moneda)}" disabled><div class="notice">Editar cuentas todavía no está disponible: puede revisar el cambio, pero no se guarda.</div><button class="secondary-btn full" data-do="account-edit-preview">Revisar cambios (sin guardar)</button>`)}
const limiteDe=id=>Number((state.data?.cards||[]).find(c=>(c.cuenta_id||c.id)===id)?.limite_credito_centavos||0);
// La cifra del banco, ya convertida al saldo del libro (negativo = deuda).
const saldoCuadre=id=>saldoDesdeBanco(document.querySelector('[name="cuadre-modo"]')?.value,numericCents(document.querySelector('[name="reconcile-amount"]')?.value||''),limiteDe(id),document.querySelector('[name="cuadre-afavor"]')?.checked===true);
function previaCuadre(){const out=document.getElementById('cuadre-previa'),a=account(state.accountId);if(!out||!a)return;
 try{const objetivo=saldoCuadre(a.id),actual=accountBalance(a);out.textContent=document.querySelector('[name="cuadre-modo"]')?.value==='saldo_a_favor'?`Quedará un saldo a favor de ${moneyText(objetivo,a.moneda)}.`:`La deuda quedará en ${moneyText(objetivo,a.moneda)}.${actual<=0&&objetivo<actual?` Sube ${moneyText(actual-objetivo,a.moneda)}.`:''}`}catch(e){out.textContent=e.message}}
function modalReconcile(){const a=account(state.accountId);if(!a)return '';
 if(a.tipo==='tarjeta_credito')return modalFrame('Cuadrar tarjeta',htmlCuadre({nombre:a.nombre,moneda:a.moneda,saldo:accountBalance(a),limite:limiteDe(a.id),aFavor:aFavorConfirmado(a,rows())},{esc,dinero:(c,m)=>moneyText(c,m)}));
 return modalFrame('Conciliar cuenta',`<div class="account-large"><small>${esc(a.nombre)} · Saldo en el libro</small><strong>${moneyText(accountBalance(a),a.moneda)}</strong></div><div class="notice warning">Conciliar solo contra saldo contado o estado bancario comprobado. No sirve para corregir lo que aún no ha llegado.</div><label class="field-label" for="reconcile-amount">Saldo físico / bancario verificado (${a.moneda})</label><input class="field-control" id="reconcile-amount" name="reconcile-amount" placeholder="Ej. 12500.00 o -550.00" inputmode="decimal" autocomplete="off"><label class="field-label" for="reconcile-reason">Evidencia y motivo</label><textarea class="field-area" id="reconcile-reason" name="reconcile-reason" placeholder="Conteo físico / estado bancario y fecha" rows="3"></textarea>${unrecordedExpenseFieldsHtml()}<button class="primary-btn full" data-do="reconcile-save" style="margin-top:15px">Verificar conciliación</button>`)}
function modalDebt(){
 const {summary,allRows}=debtCatalog();
 const item=[...allRows,...summary.review].find(x=>x.id===state.accountId);
 if(!item)return modalFrame('Compromiso','<div class="empty">Este compromiso ya no está activo en el periodo. Actualiza el libro.</div>');
 const payments=paymentRowsFor(item),raw=item.raw||{};
 const toca=debtDueInfo(item),total=debeEnTotal(toca);
 if(item.source==='tarjeta')return modalFrame('Compromiso de tarjeta',`<div class="account-large"><small>${esc(item.name)} · ${toca.amount==null?'Deuda actual':'Toca pagar'}</small><strong class="expense-text">${animMoney(toca.amount==null?-item.outstanding:toca.amount?-toca.amount:0,'DOP')}</strong></div>${total?`<p class="soft-note">${total}</p>`:''}<div class="notice">${toca.kind==='sin_estado'?'Ponga el estado de cuenta para saber cuánto toca.':toca.kind==='cubierto'?'El estado de cuenta ya está cubierto.':'Según su estado de cuenta: el pago mínimo que falta (o el balance al corte si no hay mínimo).'} ${item.due?`${item.fechaDeEstado?'Fecha límite de su estado de cuenta':'Fecha según el día de pago configurado'}: ${esc(niceDayShort(item.due))}.`:'Configure el día de pago para mostrar su vencimiento.'}</div>${toca.kind==='sin_estado'?botonEstado(raw.cuenta_tarjeta_id,'secondary-btn full'):''}<h3>Pagos vinculados</h3><div class="card">${payments.map(p=>`<div class="info-line"><span>${esc(p.fecha)} · ${esc(p.descripcion)}</span><strong>${moneyText(p.monto_centavos,'DOP')}</strong></div>`).join('')||'<div class="empty">No hay pagos vinculados en el historial cargado.</div>'}</div>${canWriteMovement()?`<button class="primary-btn full" data-do="card-pay" data-id="${esc(raw.cuenta_tarjeta_id)}">Pagar tarjeta</button>`:''}${canWriteBranch()?`<button class="secondary-btn full" data-do="card-config" data-id="${esc(raw.cuenta_tarjeta_id)}" style="margin-top:10px">Configurar fechas y límite</button>`:''}`);
 const kwInfo=typeof money.extractCommitmentKeywords==='function'?money.extractCommitmentKeywords(item):null;
 const kwList=kwInfo?[...new Set([...(kwInfo.explicit||[]),...(kwInfo.phrases||[]),...(kwInfo.tokens||[])])].slice(0,8):[];
 const line=(label,value)=>value==null||value===''?'':`<div class="info-line"><span>${label}</span><strong>${esc(value)}</strong></div>`;
 const amount=(label,value)=>value!=null&&value!==''&&Number.isSafeInteger(Number(value))?`<div class="info-line"><span>${label}</span><strong>${animMoney(Number(value),'DOP')}</strong></div>`:'';
 const disp=toca;
 return modalFrame('Detalle del pago',`<div class="account-large"><small>${esc(item.name)}${disp.kind==='installment'||disp.kind==='cuota'?' · Cuota':''}</small><strong>${disp.amount==null?sinCifra(disp):animMoney(disp.amount,'DOP')}</strong></div>${total?`<p class="soft-note">${total}</p>`:''}${disp.atrasada?`<div class="notice warning">${avisoAtraso(item.due)}.</div>`:''}<div class="card">${line('Vencimiento',item.due?niceDayShort(item.due):'No verificado')}${line('Estado',item.state)}</div>${botonesCuota(item)}${canWriteBranch()?(disp.amount==null||disp.amount>0?`<button class="primary-btn full" type="button" data-do="debt-pay" data-id="${esc(item.id)}" style="margin-top:14px">${ico('card','sm')} Pagar este compromiso</button>`:''):lockedDebtNote()}${masOpciones('pago',`<div class="card">${line('Origen',item.source==='factura'?'Obligación de Caja':item.source==='planificado'?'Plan recurrente':'Compromiso financiero')}${line('Acreedor',raw.acreedor)}${line('Frecuencia',raw.frecuencia)}${amount('Cuota',item.periodAmount)}${amount('Capital pendiente',item.capital)}${raw.cuotas_totales?line('Cuotas',`${raw.cuotas_pagadas||0} de ${raw.cuotas_totales}`):''}${line('Referencia',raw.referencia||raw.numeroFactura)}${kwList.length?line('Palabras clave',kwList.join(', ')):''}${line('Nota',raw.nota)}</div><h3>Pagos vinculados</h3><div class="card">${payments.length?payments.map(p=>`<div class="budget-item"><div class="title-row"><b>${esc(p.descripcion||p.fecha||p.pagadoEn||p.created_at||'Fecha no verificada')}</b><strong>${animMoney(Number(p.monto_centavos??p.montoCentavos),'DOP')}</strong></div><div class="soft-note">${esc(p.fecha||p.pagadoEn||p.created_at||'Fecha no verificada')} · ${esc(p.estado||'Registrado')}${p.linkedBy==='keyword'&&p.matchedTerms?.length?' ('+esc(p.matchedTerms.slice(0,3).join(', '))+')':''}${p.referencia?' · '+esc(p.referencia):''}${p.metodoPago||p.metodo_pago?' · '+esc(p.metodoPago||p.metodo_pago):''}</div></div>`).join(''):'<div class="empty">No hay pagos vinculados en el libro.</div>'}</div><p class="soft-note">El saldo pendiente proviene del registro original. El historial no genera un nuevo débito y las coincidencias por palabras clave conservan intacto el nombre original de cada movimiento.</p>${canWriteBranch()?`<button class="danger-btn full" type="button" data-do="debt-delete-confirm" data-id="${esc(item.id)}" style="margin-top:10px" ${state.busy?'disabled':''}>Eliminar compromiso</button>`:''}`,'Más opciones',sinResolver(payments)&&`${item.id}:${sinResolver(payments)}`)}`);
}
function modalDebtDelete(){
 const {summary,allRows}=debtCatalog();
 const item=[...allRows,...summary.review].find(x=>x.id===state.accountId);
 if(!item)return modalFrame('Eliminar compromiso','<div class="empty">Este compromiso ya no está activo en el periodo. Actualiza el libro.</div>');
 const disp=debtDisplayInfo(item);
 return modalFrame('Eliminar compromiso',`<div class="account-large"><small>${esc(item.name)}</small><strong>${esc(disp.plain)}</strong></div><div class="notice warning">Se retirará este compromiso de la lista de pendientes${item.duplicateRefs?.length?` junto con ${item.duplicateRefs.length} registro${item.duplicateRefs.length===1?'':'s'} duplicado${item.duplicateRefs.length===1?'':'s'}`:''}. Los pagos y movimientos históricos ya registrados se conservarán intactos.</div><label class="field-label" for="debt-delete-reason">Motivo (opcional)</label><textarea class="field-area" id="debt-delete-reason" name="debt-delete-reason" rows="2" maxlength="400" placeholder="Ej. Registro duplicado, cancelado, no aplica">${esc(state.debtDeleteReason||'')}</textarea><div class="btn-pair" style="margin-top:14px"><button class="secondary-btn" type="button" data-do="debt" data-id="${esc(item.id)}">Volver</button><button class="danger-btn" type="button" data-do="debt-delete-save" data-id="${esc(item.id)}" ${state.busy||!canWriteBranch()?'disabled':''}>Confirmar eliminación</button></div>`);
}
function prepareCardPayment(accountId,commitmentId=null,propuesta){
 if(!canWriteMovement()){note('Tu cuenta no puede registrar pagos en esta sucursal.');return}
 const target=account(accountId);if(!target||target.tipo!=='tarjeta_credito')return;
 const origins=accounts().filter(a=>a.id!==target.id&&a.tipo!=='tarjeta_credito'&&a.moneda===target.moneda&&a.estado!=='eliminada');
 const card=(state.data.cards||[]).find(c=>(c.cuenta_id||c.id)===target.id);
 const origin=origins.find(a=>a.id===card?.cuenta_pago_id)||origins.find(a=>a.id===lastAccount('transferencia'))||origins[0];
 if(!origin){note('No hay otra cuenta en la misma moneda para pagar esta tarjeta.');return}
 const linked=(state.data.commitments||[]).find(c=>(c.cuenta_tarjeta_id||c.tarjeta_cuenta_id)===target.id&&c.activo!==false);
 state.entryType='transferencia';state.entryDigits=String(Math.max(0,-accountBalance(target))||'');state.entryAccount=origin.id;
 state.entryDest=target.id;state.entryNote=`Pago ${target.nombre}`.slice(0,180);state.entryDate=core.businessDay(new Date());
 // SERVICIOS rechaza un pago con compromiso: allí va como transferencia a la tarjeta, sin marcarlo.
 state.entryLink={cardAccountId:target.id,compromisoId:canRegisterOnServer()?null:commitmentId||linked?.id||null};state.pendingRequestId=null;if(propuesta!==undefined)state.entryDigits=String(propuesta);
 openModal('entry');
}
function modalCardConfig(){
 const a=account(state.accountId);if(!a||a.tipo!=='tarjeta_credito')return '';
 const c=(state.data.cards||[]).find(c=>(c.cuenta_id||c.id)===a.id)||{};
 return modalFrame('Configurar tarjeta',`<p>${esc(a.nombre)}</p><label class="field-label" for="card-cut-day">Día de corte (1–31)</label><input class="field-control" id="card-cut-day" type="number" min="1" max="31" value="${esc(c.dia_corte||'')}"><label class="field-label" for="card-pay-day">Día de pago (1–31)</label><input class="field-control" id="card-pay-day" type="number" min="1" max="31" value="${esc(c.dia_pago||'')}"><label class="field-label" for="card-limit">Límite de crédito (${esc(a.moneda)})</label><input class="field-control" id="card-limit" inputmode="decimal" value="${esc(Number(c.limite_credito_centavos||0)/100)}"><p class="soft-note">Use las fechas de su banco. El compromiso muestra el saldo actual; al pagar, la deuda baja con la misma transferencia.</p><button class="primary-btn full" data-do="card-config-save" ${state.busy||!canWriteBranch()?'disabled':''}>Guardar tarjeta</button>`);
}
async function saveCardConfig(){
 if(!canWriteBranch())return;
 const a=account(state.accountId);if(!a||a.tipo!=='tarjeta_credito')return;
 const diaCorte=Number($('card-cut-day')?.value),diaPago=Number($('card-pay-day')?.value);
 if(![diaCorte,diaPago].every(d=>Number.isInteger(d)&&d>=1&&d<=31)){note('Escriba los días de corte y pago entre 1 y 31.');return}
 let limit;try{limit=numericCents($('card-limit')?.value||'0')}catch(e){note(e.message);return}
 if(limit<0){note('El límite no puede ser negativo.');return}
 state.pendingRequestId ||= requestId();
 await commit('fin.card.upsert',a.id,{requestId:state.pendingRequestId,cuentaId:a.id,diaCorte,diaPago,limiteCreditoCentavos:limit});
}
function expenseCategoryOptions(selected){
 const list=cats().filter(c=>c.tipo==='gasto');
 if(!list.length)return '<option value="recon-cat-otros">Costos generales</option>';
 return list.map(c=>`<option value="${esc(c.id)}" ${selected===c.id?'selected':''}>${esc(c.nombre)}</option>`).join('');
}
function modalCommitment(){
 if(isLive&&!canRegister())return modalFrame('Nuevo compromiso',`<div class="notice warning">${isOfficialFinance()?'Los compromisos todavía no están disponibles desde el teléfono.':'El registro no está disponible desde este origen. Use la PWA oficial con una cuenta autorizada.'}</div>`);
 const f=state.commitmentForm,isRec=f.kind==='recurrente',can=canWriteBranch();
 const freqs=[['mensual','Mensual'],['quincenal','Quincenal'],['semanal','Semanal'],['bimestral','Bimestral'],['trimestral','Trimestral'],['semestral','Semestral'],['anual','Anual']];
 const methods=[['transferencia','Transferencia'],['efectivo','Efectivo'],['tarjeta','Tarjeta'],['cheque','Cheque']];
 const conExtra=Boolean((isRec&&f.frecuencia==='quincenal')||f.acreedor||f.palabrasClave||(isRec?f.nota||f.diaMes1||f.diaMes2||f.montoVariable||f.metodoPago!=='transferencia':f.nota||f.numeroFactura||f.emitidaEn!==today));
 return modalFrame('Nuevo compromiso',`
 <div class="sheet-tabs two" role="group" aria-label="Tipo de compromiso">
  <button type="button" class="${isRec?'active':''}" data-do="debt-kind" data-kind="recurrente">Pago recurrente</button>
  <button type="button" class="${!isRec?'active':''}" data-do="debt-kind" data-kind="obligacion">Factura / deuda</button>
 </div>
 <label class="field-label" for="debt-nombre" style="margin-top:0">${isRec?'Nombre del pago fijo':'Concepto o motivo'}</label>
 <input class="field-control" id="debt-nombre" name="debt-nombre" value="${esc(f.nombre)}" placeholder="${isRec?'Ej. Internet Claro, Alquiler...':'Ej. Cuota equipo, Factura proveedor...'}" maxlength="180">
 <div><label class="field-label" for="debt-monto">${isRec?'Monto estimado (RD$)':'Monto (RD$)'}</label><input class="field-control" id="debt-monto" name="debt-monto" value="${esc(f.monto)}" placeholder="0.00" inputmode="decimal" autocomplete="off"></div>
 <div class="filter-grid filter-grid-dates">
  <div><label class="field-label" for="debt-categoria">Categoría</label><select class="field-select" id="debt-categoria" name="debt-categoria">${expenseCategoryOptions(f.categoriaId)}</select></div>
  <div><label class="field-label" for="debt-proxima">${isRec?'Próximo vencimiento':'Fecha límite de pago'}</label><input class="field-control" id="debt-proxima" type="date" name="debt-proxima" value="${esc(f.proximaFecha)}"></div>
 </div>
 ${isRec?`<div class="filter-grid">
  <div><label class="field-label" for="debt-frecuencia">Frecuencia</label><select class="field-select" id="debt-frecuencia" name="debt-frecuencia">${freqs.map(([v,l])=>`<option value="${v}" ${f.frecuencia===v?'selected':''}>${l}</option>`).join('')}</select></div>
 </div>
 `:''}
 ${masOpciones('compromiso',`<div><label class="field-label" for="debt-acreedor">Acreedor / proveedor</label><input class="field-control" id="debt-acreedor" name="debt-acreedor" value="${esc(f.acreedor)}" placeholder="Opcional" maxlength="160"></div>
 ${isRec?`<div><label class="field-label" for="debt-metodo">Método habitual</label><select class="field-select" id="debt-metodo" name="debt-metodo">${methods.map(([v,l])=>`<option value="${v}" ${f.metodoPago===v?'selected':''}>${l}</option>`).join('')}</select></div>
 ${['quincenal','mensual'].includes(f.frecuencia)?`<div class="filter-grid"><div><label class="field-label" for="debt-dia1">Día del mes 1</label><input class="field-control" id="debt-dia1" name="debt-dia1" type="number" min="1" max="31" value="${esc(f.diaMes1)}" placeholder="Ej. 15"></div>${f.frecuencia==='quincenal'?`<div><label class="field-label" for="debt-dia2">Día del mes 2</label><input class="field-control" id="debt-dia2" name="debt-dia2" type="number" min="1" max="31" value="${esc(f.diaMes2)}" placeholder="Ej. 30"></div>`:'<div></div>'}</div>`:''}
 <label class="check-line"><input type="checkbox" name="debt-variable" ${f.montoVariable?'checked':''}><span>El monto puede variar en cada recibo</span></label>`:`<div class="filter-grid filter-grid-dates">
  <div><label class="field-label" for="debt-emitida">Fecha de factura</label><input class="field-control" id="debt-emitida" type="date" name="debt-emitida" value="${esc(f.emitidaEn)}"></div>
  <div><label class="field-label" for="debt-factura">Núm. factura / ref.</label><input class="field-control" id="debt-factura" name="debt-factura" value="${esc(f.numeroFactura)}" placeholder="Opcional" maxlength="100"></div>
 </div>`}
 <label class="field-label" for="debt-keywords">Palabras clave relacionadas (opcional)</label>
 <input class="field-control" id="debt-keywords" name="debt-keywords" value="${esc(f.palabrasClave||'')}" placeholder="Ej. ramon martinez, fotoquimsa, skool, factura local" maxlength="240"> <label class="field-label" for="debt-nota">Nota</label>
 <textarea class="field-area" id="debt-nota" name="debt-nota" rows="2" maxlength="600" placeholder="Detalle adicional opcional">${esc(f.nota)}</textarea>
`,'Más opciones',conExtra&&`extra:${f.id||''}`)}
 <div class="notice">${!can?'Su cuenta puede consultar, pero no crear compromisos en esta sucursal.':isLive?'Se guarda en el libro del CRM y llega a la Caja del estudio.':'Previsualización: el formulario valida el envío sin guardar cambios reales.'}</div>
 <button class="primary-btn full" type="button" data-do="debt-save" style="margin-top:10px" ${state.busy||!can?'disabled':''}>${isLive?'Guardar compromiso':'Revisar simulación'}</button>`);
}
function linkPayloadForItem(item){
 if(!item)return null;
 const raw=item.raw||{};
 return {
  name:item.name,
  source:item.source,
  obligacionId:item.source==='factura'?String(raw.id||raw.obligacionId||''):'',
  compromisoId:item.source==='compromiso'?String(raw.id||item.id||''):'',
  recurrenteId:String(raw.recurrente_id||raw.recurrenteId||(item.source==='planificado'?raw.id||raw.recurrenteId||'':''))
 };
}
function resolveAutoCommitmentLink(){
 // El registro en SERVICIOS no marca compromisos: no se asocia nada en silencio.
 if(canRegisterOnServer()||!state.data||state.entryType!=='gasto'||state.entryLink||state.entryLinkDismissed||typeof money.matchFixedCommitmentForMovement!=='function')return null;
 const desc=String(state.entryNote||'').trim();
 if(desc.length<3)return null;
 const {allRows}=debtCatalog();
 const match=money.matchFixedCommitmentForMovement({descripcion:desc,monto_centavos:Number(state.entryDigits||0)},allRows);
 if(!match?.item)return null;
 return {...linkPayloadForItem(match.item),autoMatched:true,matchedTerms:match.matchedTerms||[]};
}
function entryCommitmentHintHtml(){
 const autoLink=resolveAutoCommitmentLink();
 if(!autoLink)return '';
 return `<div class="notice" style="display:flex;align-items:center;justify-content:space-between;gap:8px"><span>Asociado a <b>${esc(autoLink.name)}</b> sin cambiar el nombre del movimiento.</span><button type="button" class="secondary-btn" data-do="entry-unlink" style="min-height:28px;padding:4px 10px;font-size:.72rem;white-space:nowrap">No asociar</button></div>`;
}
// El impuesto se ve antes de guardar; el servidor lo anota en su propio renglón.
const cargoHtml=(tipo,medio,origen,destino,montoCentavos,fecha,texto)=>auto.htmlCargo(auto.cargoPrevisto({estado:autoDe().estado,tipo,medio,origen,destino,montoCentavos,fecha:String(fecha||''),texto}),v=>moneyText(v,'DOP'));
const pideMedio=()=>state.entryType==='gasto'&&(!isLive||!canRegister()&&canRegisterOnServer())&&auto.interruptor(autoDe().estado,'impuestoTransferencias')!=='no';
function entryCargoHtml(){
 const cents=Number(state.entryDigits||0),a=account(state.entryAccount);
 return cargoHtml(state.entryType,pideMedio()?state.entryMedio:'',a,account(state.entryDest),cents,state.entryDate,`${state.entryNote||''} ${cat(state.entryCategory)?.nombre||''}`);
}
function updateEntryCommitmentHint(){
 const cargo=document.getElementById('entry-cargo');if(cargo)cargo.innerHTML=entryCargoHtml();
 const host=document.getElementById('entry-commitment-hint');
 if(host)host.innerHTML=entryCommitmentHintHtml();
}
function updateEntryAmountDOM(){
 const el=document.querySelector('.sheet .input-amount');
 if(!el)return false;
 const type=state.entryType,a=account(state.entryAccount),amt=state.entryDigits?Number(state.entryDigits):0,currency=entryAmountCurrency(a);
 const fx=document.getElementById('entry-fx-preview');if(fx)fx.innerHTML=entryFxPreviewHtml();
 el.className=`input-amount ${type==='gasto'?'expense-text':type==='ingreso'?'income-text':'warning-text'}`;
 el.textContent=`${type==='gasto'?'−':type==='ingreso'?'+':''}${moneyText(amt,currency)}`;
 return true;
}
// 23/11/2026: gasto o ingreso en otra moneda pagado desde una cuenta en pesos. El teclado escribe el importe
// original; la tasa lo convierte a pesos y ambos quedan guardados con el movimiento.
function entryForeign(){return state.entryType!=='transferencia'&&!canRegisterOnServer()&&state.entryCurrency&&state.entryCurrency!=='DOP'}
function entryAmountCurrency(a){return entryForeign()?state.entryCurrency:(a?.moneda||'DOP')}
function entryConversion(){
 if(!entryForeign())return null;
 return core.convertToDopCents({moneda:state.entryCurrency,importeCentavos:Number(state.entryDigits||0),tasa:state.entryRate});
}
function entryFxPreviewHtml(){
 if(!entryForeign())return'';
 if(!state.entryDigits||!String(state.entryRate||'').trim())return'Escriba el importe y la tasa para ver el total en pesos.';
 try{const c=entryConversion();return `Se registra <b>${moneyText(c.dopCentavos,'DOP')}</b> · ${esc(core.originalAmountLabel(c))}`}
 catch(e){return esc(e.message)}
}
function entryFxFieldsHtml(){
 return `${entryForeign()?`<label class="field-label" for="entry-rate">Tasa de cambio (RD$ por US$1)</label><input class="field-control" id="entry-rate" name="entry-rate" inputmode="decimal" autocomplete="off" value="${esc(state.entryRate)}" placeholder="61.07" maxlength="14"><div class="soft-note" id="entry-fx-preview" role="status">${entryFxPreviewHtml()}</div>`:''}`;
}
function updateEntryCategoryBadge(){
 const badge=document.getElementById('entry-category-badge');
 if(!badge)return;
 const curCat=cat(state.entryCategory)||entryCats().find(c=>c.tipo===state.entryType);
 const L=window.DcarelaCategoryLinker;
 if(!curCat||!L?.emojiForCategory||!L?.appleEmojiHtml){badge.innerHTML='';return;}
 badge.innerHTML=L.appleEmojiHtml(L.emojiForCategory(curCat.nombre),14);
}
function modalEntry(){const onServer=canRegisterOnServer();if(isLive&&!canRegister()&&!onServer)return modalFrame('Registrar movimiento',isOfficialFinance()?'<div class="notice warning">El registro todavía no está disponible desde el teléfono.</div>':`<div class="notice warning">El registro no está disponible desde este origen. Use la PWA oficial con una cuenta autorizada.</div><button class="primary-btn full" type="button" data-do="open-official-pwa" style="margin:16px 0">Abrir la PWA oficial de Finanzas</button>`);const type=state.entryType;const isTransfer=type==='transferencia';const isCardPayment=isTransfer&&account(state.entryDest)?.tipo==='tarjeta_credito';const a=account(state.entryAccount);const amt=state.entryDigits?Number(state.entryDigits):0;const currency=entryAmountCurrency(a);const backSvg='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="pointer-events:none"><path d="M21 5H9l-6 7 6 7h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2Z"/><path d="m16 9-6 6"/><path d="m10 9 6 6"/></svg>';const selCatObj=cat(state.entryCategory)||entryCats().find(c=>c.tipo===type);const catBadgeHtml=selCatObj&&window.DcarelaCategoryLinker?.appleEmojiHtml?window.DcarelaCategoryLinker.appleEmojiHtml(window.DcarelaCategoryLinker.emojiForCategory(selCatObj.nombre),14):'';
 return modalFrame(isCardPayment?'Pagar tarjeta':state.entryLink&&type==='gasto'?'Pagar compromiso':'Registrar movimiento',`${isCardPayment?'<div class="notice"><b>Categoría: Pago de tarjeta.</b> El pago baja la cuenta de origen y la deuda de la tarjeta, sin registrar nuevamente las compras como gasto.</div>'+opcionesPagoTarjeta(state.entryDest):''}${state.entryLink&&type==='gasto'?`<div class="notice">Pago vinculado a <b>${esc(state.entryLink.name)}</b>. Revisa el monto y la cuenta antes de guardar.</div>`:''}<div class="sheet-tabs" role="group" aria-label="Tipo de movimiento"><button class="${type==='gasto'?'active':''}" data-do="entry-type" data-type="gasto">Gasto</button><button class="${type==='ingreso'?'active':''}" data-do="entry-type" data-type="ingreso">Ingreso</button><button class="${isTransfer?'active':''}" data-do="entry-type" data-type="transferencia">Transferencia</button></div><div class="monto-fila"><div class="input-amount ${type==='gasto'?'expense-text':type==='ingreso'?'income-text':'warning-text'}" aria-label="Importe actual" role="status">${type==='gasto'?'−':type==='ingreso'?'+':''}${moneyText(amt,currency)}</div>${isTransfer||onServer?'':`<select class="moneda-mini" id="entry-currency" name="entry-currency" aria-label="Moneda del importe"><option value="DOP" ${state.entryCurrency==='DOP'?'selected':''}>${a?.moneda==='USD'?'US$':'RD$'}</option><option value="USD" ${state.entryCurrency==='USD'?'selected':''}>${a?.moneda==='USD'?'US$ + tasa':'US$'}</option></select>`}</div><div class="keypad" role="group" aria-label="Teclado para introducir el importe">${['1','2','3','4','5','6','7','8','9','00','0','⌫'].map(v=>`<button data-do="digit" data-digit="${v}" aria-label="${v==='⌫'?'Borrar último dígito':`Agregar ${v}`}">${v==='⌫'?backSvg:v}</button>`).join('')}</div>${isTransfer||onServer?'':entryFxFieldsHtml()}<label class="field-label" for="entry-account">${isTransfer?'Cuenta de origen':'Cuenta'}</label><select class="field-select" id="entry-account" name="entry-account">${cashAccountOptions(state.entryAccount,'',type==='gasto')}</select>${isTransfer?`<label class="field-label" for="entry-dest">Cuenta de destino</label><select class="field-select" id="entry-dest" name="entry-dest">${cashAccountOptions(state.entryDest,state.entryAccount,true)}</select>`:`<label class="field-label" for="entry-category" style="display:flex;align-items:center;gap:6px"><span>Categoría</span><span id="entry-category-badge">${catBadgeHtml}</span></label><select class="field-select" id="entry-category" name="entry-category">${entryCats().filter(c=>c.tipo===type).map(c=>`<option value="${esc(c.id)}" ${state.entryCategory===c.id?'selected':''}>${esc(c.nombre)}</option>`).join('')}</select>`}${masOpciones('registro',`<label class="field-label" for="entry-date">Fecha</label><input class="field-control" id="entry-date" type="date" name="entry-date" value="${esc(state.entryDate)}"><label class="field-label" for="entry-note">Concepto</label><input class="field-control" id="entry-note" name="entry-note" value="${esc(state.entryNote)}" placeholder="Descripción" maxlength="180">${pideMedio()?`<label class="field-label" for="entry-medio">Forma de pago</label><select class="field-select" id="entry-medio" name="entry-medio"><option value="">Sin indicar</option>${auto.MEDIOS.map(([v,t])=>`<option value="${v}"${state.entryMedio===v?' selected':''}>${t}</option>`).join('')}</select>`:''}${isCardPayment||state.entryLink?'':tarjetasVista().filter(t=>t.saldo<0&&puedePagarTarjeta(t)).map(t=>`<button class="secondary-btn full" type="button" data-do="card-pay" data-id="${esc(t.id)}" style="margin-top:8px">${ico('card','sm')} Pagar tarjeta · ${esc(t.nombre)}</button>`).join('')}`,'Más opciones',Boolean(state.entryNote||state.entryMedio||(state.entryDate&&state.entryDate!==today)))}<div id="entry-cargo">${entryCargoHtml()}</div><div id="entry-commitment-hint">${entryCommitmentHintHtml()}</div><div class="notice">${!canWriteMovement()?'Su cuenta puede consultar, pero no registrar movimientos en esta sucursal.':onServer?`${conCola()?'Se guarda en pesos y queda pendiente de confirmar; el saldo cambia cuando se confirme.':state.queue?'Se guarda en pesos y la Caja de Central lo recibe cuando se conecte.':'Se guarda en SERVICIOS, en pesos, y la Caja de Central lo recibe cuando se conecte.'} ${isCardPayment?'Baja la deuda de la tarjeta; todavía no marca el compromiso como pagado.':'Todavía no marca compromisos ni deudas como pagados.'}`:isLive?'Se guarda en el libro y llega a la Caja y el CRM.':'Previsualización: el registro no cambia saldos ni historial.'}</div>${htmlEntryDuda()}<button class="primary-btn full" data-do="entry-save" ${state.busy||!canWriteMovement()?'disabled':''}>${isLive?'Guardar movimiento':'Revisar simulación'}</button>`)}
function renderModal(){if(!state.modal)return '';switch(state.modal){case 'account':return modalAccount();case 'accounts-filter':return modalAccountsFilter();case 'movement':return modalMovement();case 'void':return modalVoid();case 'anular':return modalAnular();case 'account-edit':return modalAccountEdit();case 'card-config':return modalCardConfig();case 'reconcile':return modalReconcile();case 'debt':return modalDebt();case 'cuota':case 'vence':case 'cuota-hecha':return modalCuota();case 'ya-pague':return modalYaPague();case 'quitar-aviso':return modalQuitar();case 'estado-tarjeta':return modalEstadoTarjeta();case 'por-responder':return modalPorResponder();case 'iphone':return modalIphone();case 'debt-delete':return modalDebtDelete();case 'commitment':return modalCommitment();case 'entry':return modalEntry();case 'recur-form':return modalRecurForm();case 'recur-detail':return modalRecurDetail();case 'recur-delete':return modalRecurDelete();default:return ''}}
let previousModal=null, previousViewKey='', previousRootKey='', popupSerial=0, navigationDirection=0, countRafId=0, swRegistration=null, appUpdateReloading=false, appRefreshing=false, appUpdateWaiting=false, appUpdateNotified=false, filterMenuSerial=0;
const reducedMotion=()=>motionReduced();
const INTERACTIVE_PRESS_SEL='button:not(.daily-day), .quick-action, .tab-button, .chip, .movement-row, .account-row, .pay-copy, .pay-btn, .setting-row, .filter-open, .filter-trigger, .finance-filter-menu button, .year-step-btn, .mini-switch button, .sheet-tabs button, .keypad button, .text-link, .card[data-do], .day-cell:not(.outside), .route-add-btn, .month-swipe, .v3526-cut-action-btn, .v3526-pill, .v3526-swatch';
function applyApplePress(scope=document){
 if(!scope?.querySelectorAll)return;
 if(scope.matches?.(INTERACTIVE_PRESS_SEL))scope.classList.add('apple-press');
 for(const el of scope.querySelectorAll(INTERACTIVE_PRESS_SEL))el.classList.add('apple-press');
}
function wrapMotionWords(el){
 if(!el||el.dataset?.motionWords==='1'||reducedMotion())return false;
 if(el.querySelector('[data-motion-unit]')){if(el.dataset)el.dataset.motionWords='1';return true;}
 const nodes=[...el.childNodes];
 if(!nodes.length||!nodes.every(n=>n.nodeType===3))return false;
 const text=el.textContent||'';
 const tokens=text.split(/(\s+)/).filter(Boolean);
 const wordCount=tokens.reduce((n,t)=>n+(/^\s+$/.test(t)?0:1),0);
 if(wordCount===0||wordCount>10)return false;
 const frag=document.createDocumentFragment();
 for(const tok of tokens){
  if(/^\s+$/.test(tok))frag.appendChild(document.createTextNode(tok));
  else{
   const sp=document.createElement('span');
   sp.setAttribute('data-motion-unit','word');
   sp.textContent=tok;
   frag.appendChild(sp);
  }
 }
 el.replaceChildren(frag);
 if(el.dataset)el.dataset.motionWords='1';
 return true;
}
function stopScopeAnimations(scope=document){
 if(!scope)return;
 motionStop(scope);
 motionStopInside(scope);
 if(animateCountUps._runners){
  for(const runner of [...animateCountUps._runners]){
   if(scope===document||runner.root===document||runner.root===scope||!runner.root?.isConnected||scope.contains?.(runner.root)){
    runner.cancel(true);
   }
  }
 }
 if(typeof scope.querySelectorAll==='function'){
  for(const shell of scope.querySelectorAll('.daily-loupe-shell')){
   stopLoupeMotion(shell);
   if(shell._loupeAC){shell._loupeAC.abort();shell._loupeAC=null;}
  }
 }
}
function stagePageExit(){
 document.querySelector('.page-exit')?.remove();
 return null;
}
function replayTick(el){
 if(!el)return;
 el.classList.remove('dc-date-tick');
 void el.offsetWidth;
 el.classList.add('dc-date-tick');
 motionStop(el);
 if(wrapMotionWords(el))motionRevealText(el,{stagger:28,preset:'snappy',duration:360});
 else motionReveal(el,{preset:'snappy',duration:340});
}
function staggerList(nodes,cls='dc-anim-row',max=12,start=0){
 let st=start,animated=0,iconsAnimated=0;
 const animOk=!reducedMotion();
 const isCard=cls==='dc-anim-card',isPill=cls==='dc-anim-pill';
 for(const el of nodes||[]){
  if(!el)continue;
  if(el.dataset)el.dataset.dcChoreo='1';
  el.classList.add(cls);
  const slot=Math.min(st++,max);
  el.style?.setProperty?.('--dc-stagger',String(slot));
  if(animOk&&animated<12&&typeof el.animate==='function'){
   animated++;
   const delay=Math.min(slot*(isPill?24:30),240);
   motionReveal(el,{preset:isPill||isCard?'snappy':'smooth',duration:isPill?320:380,delay});
   if(iconsAnimated<8){
    const iconEl=el.querySelector?.('.cat-bubble,.account-icon,.setting-icon,.quick-icon,.v3526-cut-ico');
    if(iconEl){iconsAnimated++;motionPop(iconEl,{duration:380,damping:.68,delay:delay+30});}
   }
  }
 }
 return st;
}
function choreographElements(scope=document,{dayOnly=false}={}){
 // Entrada escalonada de los primeros bloques: transform/opacity vía movimiento.js (sin ocultar nada hasta animarlo).
 const root=scope?.querySelector?.('main.page')||scope;
 if(!root||typeof root.querySelectorAll!=='function')return;
 applyApplePress(root);
 if(reducedMotion())return;
 movEntrada(root,{soloDia:dayOnly});
 movFilas(root);
 if(dayOnly)return;
 let calIdx=0;
 for(const cell of root.querySelectorAll('.day-cell:not(.outside)')){
  if(calIdx>=31||cell.dataset?.dcChoreo==='1')continue;
  if(cell.dataset)cell.dataset.dcChoreo='1';
  appleMotion(cell,{sx:.94,sy:.94,opacity:0},{sx:1,sy:1,opacity:1},{preset:'snappy',duration:220,delay:Math.min(calIdx++*5,140)});
 }
 let barIdx=0;
 for(const rect of root.querySelectorAll('.mini-svg rect')){
  if(barIdx>=16||rect.dataset?.dcChoreo==='1')continue;
  if(rect.dataset)rect.dataset.dcChoreo='1';
  appleMotion(rect,{sy:.15,opacity:.5},{sy:1,opacity:1},{preset:'smooth',duration:360,delay:Math.min(barIdx++*16+70,220)});
 }
}
function animateCountUps(scope=document){
 if(countRafId && scope===document){cancelAnimationFrame(countRafId);countRafId=0;}
 const root=scope||document;
 if(!root?.querySelectorAll)return;
 const runners=animateCountUps._runners||(animateCountUps._runners=new Set());
 for(const r of [...runners]){
  if(scope===document||r.root===root||r.root?.isConnected===false||(typeof root.contains==='function'&&root.contains(r.root))){
   r.cancel(false);
  }else if(r.root===document||(typeof r.root?.contains==='function'&&r.root.contains(root))){
   r.detachChild?.(root);
  }
 }
 const nodes=[...root.querySelectorAll('.dc-count[data-count-target]')];
 if(!nodes.length)return;
 if(reducedMotion()||typeof requestAnimationFrame!=='function'){
  for(const el of nodes){const t=el.dataset.countFinal||el.textContent;el.dcSplit?el.dcSplit(t):(el.textContent=t);el.removeAttribute('data-count-target');}
  return;
 }
 const cancels=animateCountUps._cancels||(animateCountUps._cancels=new WeakMap());
 const isPrimary=el=>Boolean(typeof el.closest==='function'&&el.closest('.hero,.debts-hero,.metric,.triple-summary,.v3526-kpi,.v3526-cut-sum-banner'));
 // Ritmo por rol (§4.3): héroe 1.5 s con 120 ms de retraso, Compromisos 1.25 s, métricas 1.1 s desde 380 ms (+70 ms cada una).
 let metricIdx=0;
 const rolDe=el=>{
  if(typeof el.closest!=='function')return null;
  if(el.closest('.numeral')&&el.closest('.hero'))return {delay:120,dur:1500};
  if(el.closest('.numeral')&&el.closest('.debts-hero'))return {delay:120,dur:1250};
  if(el.closest('.metric'))return {delay:380+70*(metricIdx++),dur:1100};
  return null;
 };
 const sorted=nodes.length>16?[...nodes.filter(isPrimary),...nodes.filter(n=>!isPrimary(n))]:nodes;
 const animatedNodes=sorted.slice(0,16);
 for(const el of sorted.slice(16)){
  const tf=el.dataset.countFinal||el.textContent;
  el.dcSplit?el.dcSplit(tf):(el.textContent=tf);
  el.classList?.add('is-counted');
  el.removeAttribute('data-count-target');
 }
 let settledPops=0;
 const items=animatedNodes.map((el,idx)=>{
  cancels.get(el)?.();
  const target=Number(el.dataset.countTarget);
  const kind=el.dataset.countKind||'money';
  const currCode=el.dataset.countCurr||'DOP';
  const compact=el.dataset.countCompact==='1';
  const prefix=el.dataset.countPrefix||'';
  const suffix=el.dataset.countSuffix||'';
  const finalText=el.dataset.countFinal||el.textContent;
  const rol=rolDe(el);
  const delay=rol?rol.delay:Math.min(260,idx*32);
  const dur=target===0?140:rol?rol.dur:Math.min(620,480+Math.min(10,idx)*12);
  const zeroTxt=kind==='int'?`0${suffix}`:`${prefix}${moneyText(0,currCode,compact)}`;
  el.dcSplit?el.dcSplit(zeroTxt):(el.textContent=zeroTxt);
  const item={el,target,kind,currCode,compact,prefix,suffix,finalText,delay,dur,primary:isPrimary(el),done:false,stopped:false};
  cancels.set(el,()=>{item.stopped=true;});
  return item;
 });
 const t0=(typeof performance!=='undefined'&&performance.now)?performance.now():Date.now();
 let localRafId=0,runnerStopped=false;
 const runner={
  root,
  detachChild(childRoot){
   for(const it of items){
    if(childRoot&&typeof childRoot.contains==='function'&&childRoot.contains(it.el)){
     it.stopped=true;
     it.done=true;
    }
   }
  },
  cancel(settle=false){
   runnerStopped=true;
   if(localRafId){cancelAnimationFrame(localRafId);localRafId=0;}
   for(const it of items){
    it.stopped=true;
    if(settle&&!it.done&&it.el&&it.el.isConnected!==false){
     it.el.dcSplit?it.el.dcSplit(it.finalText):(it.el.textContent=it.finalText);
     it.el.classList?.add('is-counted');
     it.el.removeAttribute?.('data-count-target');
     it.done=true;
    }
   }
   runners.delete(runner);
  }
 };
 runners.add(runner);
 const step=now=>{
  if(runnerStopped){runners.delete(runner);return;}
  const elapsed=Math.max(0,now-t0);
  let pending=false;
  for(const it of items){
   if(it.done||it.stopped)continue;
   if(it.el.isConnected===false){it.done=true;continue;}
   if(elapsed<it.delay){pending=true;continue;}
   const rawT=Math.min(1,(elapsed-it.delay)/it.dur);
   // easeOutExpo (1 - 2^(-10t)): llega rápido y se asienta sin rebotes (§4.3)
   const ease=1-Math.pow(2,-10*rawT);
   if(rawT<1){
    const cur=Math.round(it.target*ease);
    const txt=it.kind==='int'?`${cur}${it.suffix}`:`${it.prefix}${moneyText(cur,it.currCode,it.compact)}`;
    it.el.dcSplit?it.el.dcSplit(txt):(it.el.textContent=txt);
    pending=true;
   }else{
    it.el.dcSplit?it.el.dcSplit(it.finalText):(it.el.textContent=it.finalText);
    it.el.classList.add('is-counted');
    it.el.removeAttribute('data-count-target');
    if(it.primary&&settledPops<6&&typeof appleMotion==='function'&&typeof it.el.animate==='function'){
     settledPops++;
     appleMotion(it.el,{sx:.97,sy:.97,y:2},{sx:1,sy:1,y:0},{preset:'snappy',duration:220});
    }
    it.done=true;
   }
  }
  if(pending){
   const id=requestAnimationFrame(step);
   localRafId=id;
   if(scope===document)countRafId=id;
  }else{
   localRafId=0;
   runners.delete(runner);
   if(scope===document)countRafId=0;
  }
 };
 const id=requestAnimationFrame(step);
 localRafId=id;
 if(scope===document)countRafId=id;
}
function finishCountUpsImmediately(scope=document){
 const root=scope||document;
 if(!root?.querySelectorAll)return;
 for(const el of root.querySelectorAll('.dc-count[data-count-target]')){
  const tf=el.dataset.countFinal||el.textContent;
  el.dcSplit?el.dcSplit(tf):(el.textContent=tf);
  el.classList.add('is-counted');
  el.removeAttribute('data-count-target');
 }
}
function clearAppUpdateWaiting(){
 appUpdateWaiting=false;
 appUpdateNotified=false;
 document.querySelectorAll('[data-do="refresh"]').forEach(b=>b.classList.remove('has-update'));
}
function markAppUpdateWaiting(){
 appUpdateWaiting=true;
 document.querySelectorAll('[data-do="refresh"]').forEach(b=>b.classList.add('has-update'));
 if(!appUpdateNotified){appUpdateNotified=true;note('Hay una actualización lista · toca ↻ arriba para aplicarla.');}
}
async function inspectWaitingWorker(waiting){
 if(!waiting)return;
 if(location.protocol!=='file:'&&typeof fetch==='function'){
  try{
   const res=await fetch(`./sw.js?chk=${Date.now()}`,{cache:'no-store'});
   if(res?.ok){
    const remote=parseSwVersion(await res.text());
    if(remote && remote===APP_VERSION){
     try{waiting.postMessage({type:'SKIP_WAITING'});}catch{}
     clearAppUpdateWaiting();
     return;
    }
   }
  }catch{}
 }
 markAppUpdateWaiting();
}
function watchAppUpdate(reg){
 if(!reg)return;
 if(reg.waiting)inspectWaitingWorker(reg.waiting);
 reg.addEventListener?.('updatefound',()=>{
  const w=reg.installing;if(!w)return;
  w.addEventListener('statechange',()=>{if(w.state==='installed'&&navigator.serviceWorker.controller)inspectWaitingWorker(reg.waiting||w);});
 });
}
function parseSwVersion(text){
 const m=String(text||'').match(/dcarela-finanzas-v(\d+)-(\d+)/i);
 return m?`${m[1]}.${m[2]}`:'';
}
function triggerSingleUpdateReload(){
 if(!appUpdateReloading)return;
 appUpdateReloading=false;
 location.reload();
}
async function checkAndApplyAppUpdate(){
 if(appRefreshing)return;
 appRefreshing=true;
 const setSpin=on=>document.querySelectorAll('[data-do="refresh"]').forEach(b=>b.classList.toggle('is-spinning',on));
 setSpin(true);
 try{
  let remoteVersion='';
  let waitingWorker=null;
  if('serviceWorker' in navigator && location.protocol!=='file:' && !emulatorWritesAllowed()){
   try{
    const reg=swRegistration || await navigator.serviceWorker.getRegistration();
    if(reg){
     swRegistration=reg;
     await reg.update().catch(()=>{});
     if(reg.installing){
      await new Promise(resolve=>{
       const w=reg.installing;
       const done=()=>resolve();
       const timer=setTimeout(done,1400);
       w.addEventListener('statechange',()=>{if(w.state==='installed'||w.state==='redundant'){clearTimeout(timer);done();}},{once:true});
      });
     }
     waitingWorker=reg.waiting||null;
    }
   }catch{}
  }
  if(location.protocol!=='file:' && typeof fetch==='function'){
   try{
    const res=await fetch(`./sw.js?chk=${Date.now()}`,{cache:'no-store'});
    if(res?.ok){remoteVersion=parseSwVersion(await res.text());}
   }catch{}
  }
  const hasNewVersion=Boolean((remoteVersion && remoteVersion!==APP_VERSION)||(waitingWorker && !remoteVersion));
  if(waitingWorker && remoteVersion===APP_VERSION){try{waitingWorker.postMessage({type:'SKIP_WAITING'});}catch{}}
  if(hasNewVersion){
   appUpdateReloading=true;
   if(waitingWorker){try{waitingWorker.postMessage({type:'SKIP_WAITING'});}catch{}}
   // Las cachés viejas no se borran aquí: lo hace el service worker nuevo al activarse, cuando su copia ya está completa.
   try{await fetch(location.pathname,{cache:'reload'});}catch{}
   note(`Actualizando Finanzas a v${remoteVersion||'reciente'}...`);
   await new Promise(r=>setTimeout(r,waitingWorker?450:260));
   triggerSingleUpdateReload();
   return;
  }
  clearAppUpdateWaiting();
  if(!state.loading){
   await load({silent:Boolean(state.data)});
   await window.DcarelaInboxFiscal?.loadInbox?.(true);
  }
  if(state.route==='bancos'&&canUseBancos())await bancosCtrl?.actualiza?.();
  if(state.route==='inventario'&&canUseInventario())await inventarioCtrl?.actualiza?.();
  note(`App al día (v${APP_VERSION}) · Datos actualizados.`);
 }finally{
  if(!appUpdateReloading){
   appRefreshing=false;
   setSpin(false);
  }
 }
}
function applyLiveWriteGuards(scope=document){if(!isLive||emulatorWritesAllowed())return;for(const button of scope.querySelectorAll('[data-do="account-transfer"],[data-do="reconcile"],[data-do="void-confirm"],[data-do="entry-save"],[data-do="reconcile-save"],[data-do="void-save"],[data-do="debt-delete-confirm"],[data-do="debt-delete-save"],[data-do="account-edit"]')){if(conCola()&&['reconcile','reconcile-save'].includes(button.dataset.do)){button.disabled=true;button.title='Para conciliar hace falta conexión completa.';continue;}if(['entry-save','account-transfer','reconcile','reconcile-save'].includes(button.dataset.do)&&canWriteOnServer())continue;if(canWriteBranch()&&['account-transfer','reconcile','void-confirm','entry-save','reconcile-save','void-save','debt-delete-confirm','debt-delete-save'].includes(button.dataset.do))continue;button.disabled=true;button.title='Todavía no disponible desde el teléfono.';}}
function applyLoupeFrame(shell,posIdx){
 if(!shell?.isConnected)return;
 const track=shell.querySelector('.daily-loupe-track');
 if(!track)return;
 const slotW=Number(shell.dataset.slotWidth||DAY_SLOT_WIDTH)||DAY_SLOT_WIDTH;
 const tx=-((posIdx+0.5)*slotW);
 track.style.transform=`translate3d(${tx.toFixed(2)}px,-50%,0)`;
 shell._loupePosIdx=posIdx;
 const isDark=state.theme==='dark';
 const buttons=track.querySelectorAll('.daily-day');
 const nearestIdx=Math.max(0,Math.min(buttons.length-1,Math.round(posIdx)));
 buttons.forEach((btn,idx)=>{
  const m=computeLoupeSlotMetrics(idx-posIdx);
  btn.style.setProperty('--loupe-scale',String(m.scale));
  btn.style.setProperty('--loupe-num',String(m.numScale));
  btn.style.setProperty('--loupe-day',String(m.dayScale));
  const r=Math.round((isDark?176:56)+((isDark?11:255)-(isDark?176:56))*m.lensRatio);
  const g=Math.round((isDark?184:50)+((isDark?13:255)-(isDark?184:50))*m.lensRatio);
  const b=Math.round((isDark?196:40)+((isDark?16:255)-(isDark?196:40))*m.lensRatio);
  btn.style.color=`rgb(${r},${g},${b})`;
  btn.classList.toggle('in-lens',m.inLens);
  btn.classList.toggle('active',idx===nearestIdx);
  btn.tabIndex=idx===nearestIdx?0:-1;                      // tabulación en flecha: una sola parada (el día activo)
  if(idx===nearestIdx)btn.setAttribute('aria-current','date');
  else btn.removeAttribute('aria-current');
 });
 const headDate=shell.closest('.daily-picker')?.querySelector('.daily-picker-head strong');
 const previewDay=buttons[nearestIdx]?.dataset.day;
 if(headDate && previewDay){
  const formatted=niceDay(previewDay);
  if(headDate.textContent!==formatted)headDate.textContent=formatted;
 }
}
function stopLoupeMotion(shell){
 if(shell?._loupeRaf){cancelAnimationFrame(shell._loupeRaf);shell._loupeRaf=0;}
}
function glideLoupeTo(shell,fromIdx,toIdx,onDone){
 if(!shell?.isConnected){onDone?.();return;}
 stopLoupeMotion(shell);
 const dist=Math.abs(toIdx-fromIdx);
 if(dist<0.01||reducedMotion()){
  applyLoupeFrame(shell,toIdx);
  onDone?.();
  return;
 }
 const dur=Math.min(340,160+dist*42);
 const t0=(typeof performance!=='undefined'&&performance.now)?performance.now():Date.now();
 const step=now=>{
  if(!shell.isConnected){shell._loupeRaf=0;return;}
  const p=Math.min(1,Math.max(0,(now-t0)/dur));
  const ease=1-Math.pow(1-p,3.2);
  applyLoupeFrame(shell,fromIdx+(toIdx-fromIdx)*ease);
  if(p<1){
   shell._loupeRaf=requestAnimationFrame(step);
  }else{
   shell._loupeRaf=0;
   onDone?.();
  }
 };
 shell._loupeRaf=requestAnimationFrame(step);
}
function commitDaySelectionInPlace(nextDay,{recenterLoupe=true}={}){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(nextDay||'')))return false;
 const prevMonth=state.month;
 state.day=nextDay;
 state.month=nextDay.slice(0,7);
 if(state.tab==='finance' && state.financeView==='diario'){
  const shell=document.querySelector('.daily-loupe-shell');
  const dayHead=document.querySelector('.daily-picker-head strong');
  const dayMovs=document.querySelector('.finance-day-movements');
  const dayCount=document.querySelector('.finance-day-head small');
  const triple=document.querySelector('.triple-summary');
  if(shell && dayHead && dayMovs && triple){
   const loadState=state.loading?'loading':state.authRequired?'auth':state.error?'err':'ready';
   const rootKey=`${state.tab}/${state.route}/${state.financeView}`;
   previousRootKey=rootKey;
   previousViewKey=`${rootKey}/${state.month}/d:${state.day}/${loadState}`;
   if(prevMonth!==state.month){
    const mSpan=document.querySelector('.period-picker .month-swipe span, main.page > .month-swipe:not(.year-picker):not(.range-banner) span');
    if(mSpan)mSpan.textContent=longMonth(state.month);
   }
   const dateInput=document.querySelector('.daily-calendar input[name="finance-day"]');
   if(dateInput)dateInput.value=state.day;
   dayHead.textContent=niceDay(state.day);
   replayTick(dayHead);
   if(recenterLoupe){
    const track=shell.querySelector('.daily-loupe-track');
    if(track){
     const hadFocus=shell.contains(document.activeElement);
     track.innerHTML=renderLoupeButtonsHtml(state.day,state.day);
     applyLoupeFrame(shell,DAY_LOUPE_RADIUS);
     if(hadFocus)shell.querySelector('.daily-day.active')?.focus({preventScroll:true});
    }
   }
   const {label,html}=totalsInnerHtml();
   triple.setAttribute('aria-label',`Totales ${label}`);
   triple.innerHTML=html;
   staggerList(triple.children,'dc-anim-card',12,0);
   applyApplePress(triple);
   animateCountUps(triple);
   const selected=active().filter(r=>r.fecha===state.day&&curr(r)===state.currency);
   if(dayCount)dayCount.textContent=String(selected.length);
   dayMovs.innerHTML=movementsUI(selected);
   staggerList(dayMovs.querySelectorAll('.movement-row,.empty'),'dc-anim-row',12,2);
   applyApplePress(dayMovs);
   animateCountUps(dayMovs);
   if(state.month<initialMonth && !state.historyLoaded){
    ensureFullHistory({silentRender:false}).then(()=>{if(state.tab==='finance'&&state.financeView==='diario')commitDaySelectionInPlace(state.day,{recenterLoupe:false});}).catch(()=>{});
   }
   window.dispatchEvent(new CustomEvent('dcarela:finanzas-rendered',{detail:{tab:state.tab,route:state.route,theme:state.theme,modal:state.modal,business:state.business,financeView:state.financeView,dayOnly:true}}));
   return true;
  }
 }
 if(state.month<initialMonth && !state.historyLoaded)ensureFullHistory();
 render();
 return true;
}
function initDayLoupes(scope=document){
 const shells=scope?.querySelectorAll?.('.daily-loupe-shell')||[];
 for(const shell of shells){
  const centerIdx=Number(shell.dataset.centerIndex||DAY_LOUPE_RADIUS);
  applyLoupeFrame(shell,centerIdx);
  if(shell.dataset.loupeInit==='1')continue;
  shell.dataset.loupeInit='1';
  let drag=null;
  const start=(id,x,y)=>{
   stopLoupeMotion(shell);
   const slotW=Number(shell.dataset.slotWidth||DAY_SLOT_WIDTH)||DAY_SLOT_WIDTH;
   const maxIdx=Math.max(0,shell.querySelectorAll('.daily-day').length-1);
   const baseIdx=Number.isFinite(shell._loupePosIdx)?shell._loupePosIdx:centerIdx;
   drag={id,x,y,baseIdx,posIdx:baseIdx,slotW,maxIdx,locked:false,canceled:false,samples:[{x,t:Date.now()}]};
  };
  const move=(id,x,y,ev)=>{
   if(!drag||drag.id!==id||drag.canceled)return;
   const dx=x-drag.x,dy=y-drag.y;
   if(!drag.locked){
    if(Math.abs(dx)<5&&Math.abs(dy)<5)return;
    if(Math.abs(dy)>Math.abs(dx)*1.08){drag.canceled=true;return;}
    drag.locked=true;
    shell.classList.add('is-dragging');
   }
   if(ev?.cancelable)ev.preventDefault();
   const nextIdx=Math.max(0,Math.min(drag.maxIdx,drag.baseIdx-(dx/drag.slotW)));
   drag.posIdx=nextIdx;
   const now=Date.now();
   drag.samples.push({x,t:now});
   while(drag.samples.length>6||(drag.samples.length>2&&now-drag.samples[0].t>100))drag.samples.shift();
   applyLoupeFrame(shell,nextIdx);
  };
  const end=(id)=>{
   if(!drag||drag.id!==id)return false;
   const d=drag;drag=null;
   shell.classList.remove('is-dragging');
   if(d.canceled||!d.locked)return false;
   swipeSuppressClickUntil=Date.now()+320;
   const first=d.samples[0],last=d.samples[d.samples.length-1];
   const dt=Math.max(16,(last?.t||0)-(first?.t||0));
   const vxSlots=((last?.x||0)-(first?.x||0))/(d.slotW*(dt/1000));
   const targetIdx=Math.max(0,Math.min(d.maxIdx,Math.round(d.posIdx-vxSlots*0.14)));
   const buttons=shell.querySelectorAll('.daily-day');
   const targetDay=buttons[targetIdx]?.dataset.day||state.day;
   glideLoupeTo(shell,d.posIdx,targetIdx,()=>commitDaySelectionInPlace(targetDay,{recenterLoupe:true}));
   return true;
  };
  const onPM=e=>{if(!shell.isConnected){window.removeEventListener('pointermove',onPM);window.removeEventListener('pointerup',onPU);window.removeEventListener('pointercancel',onPC);drag=null;return;}if(!drag||e.pointerType==='touch'||e.pointerId!==drag.id)return;move(e.pointerId,e.clientX,e.clientY,e);};
  const onPU=e=>{if(!shell.isConnected){window.removeEventListener('pointermove',onPM);window.removeEventListener('pointerup',onPU);window.removeEventListener('pointercancel',onPC);drag=null;return;}if(!drag||e.pointerType==='touch'||e.pointerId!==drag.id)return;end(e.pointerId);};
  const onPC=()=>{if(!shell.isConnected){window.removeEventListener('pointermove',onPM);window.removeEventListener('pointerup',onPU);window.removeEventListener('pointercancel',onPC);drag=null;return;}if(!drag)return;drag=null;shell.classList.remove('is-dragging');applyLoupeFrame(shell,Number.isFinite(shell._loupePosIdx)?shell._loupePosIdx:centerIdx);};
  shell.addEventListener('touchstart',e=>{if(e.touches.length===1){const t=e.touches[0];start(t.identifier,t.clientX,t.clientY);}},{passive:true});
  shell.addEventListener('touchmove',e=>{if(e.touches.length===1){const t=e.touches[0];move(t.identifier,t.clientX,t.clientY,e);}},{passive:false});
  shell.addEventListener('touchend',e=>{if(e.changedTouches.length===1){const t=e.changedTouches[0];if(end(t.identifier)&&e.cancelable)e.preventDefault();}},{passive:false});
  shell.addEventListener('touchcancel',()=>{drag=null;shell.classList.remove('is-dragging');applyLoupeFrame(shell,Number.isFinite(shell._loupePosIdx)?shell._loupePosIdx:centerIdx);},{passive:true});
  shell.addEventListener('pointerdown',e=>{if(e.pointerType==='touch'||e.button!==0)return;start(e.pointerId,e.clientX,e.clientY);});
  if(shell._loupeAC)shell._loupeAC.abort();
  const loupeAC=typeof AbortController==='function'?new AbortController():null;
  shell._loupeAC=loupeAC;
  const loupeOpts=loupeAC?{signal:loupeAC.signal}:undefined;
  window.addEventListener('pointermove',onPM,loupeOpts);
  window.addEventListener('pointerup',onPU,loupeOpts);
  window.addEventListener('pointercancel',onPC,loupeOpts);
 }
}
let bootChromeDone=false;
function currentViewKeys(){
 const loadState=state.loading?'loading':state.authRequired?'auth':state.error?'err':'ready';
 const subKey=state.financeView==='diario'?`d:${state.day}`:state.financeView==='calendario'?`c:${state.day}`:state.financeView==='estadisticas'?`s:${state.statsType}`:state.financeView==='ano'?state.year:state.financeView==='personalizado'?`${state.customFrom}:${state.customTo}`:'';
 const rootKey=`${state.tab}/${state.route}/${state.financeView}`;
 const viewKey=`${rootKey}/${state.month}/${subKey}/${loadState}`;
 return {loadState,subKey,rootKey,viewKey};
}
function syncViewKeys(){
 const k=currentViewKeys();
 previousRootKey=k.rootKey;
 previousViewKey=k.viewKey;
 return k;
}
/* Registrar un movimiento: botón secundario de la cabecera en Resumen y Finanzas (el FAB, primario, es solo de Compromisos y nunca tapa importes). */
function entryBtnWanted(){return !state.route&&(state.tab==='finance'||state.tab==='home'&&!canWriteMovement())&&(!state.ledgerReadAt||canWriteOnServer())}
function entryBtnHtml(){return entryBtnWanted()?`<button class="round-button" data-do="entry" aria-label="Registrar un movimiento" title="Registrar un movimiento">${ico('plus')}</button>`:''}
function syncEntryBtn(shellEl){
 const acts=shellEl.querySelector('.topbar .top-actions');
 if(!acts)return;
 const cur=acts.querySelector(':scope > [data-do="entry"]');
 if(entryBtnWanted()){if(!cur)acts.insertAdjacentHTML('beforeend',entryBtnHtml());}
 else if(cur)cur.remove();
}
function fabSpec(){
 if(state.route)return null;
 if(state.tab==='debts'&&canWriteBranch())return {act:'debt-new',label:'Nuevo compromiso'};
 return null;
}
function fabHtml(){const f=fabSpec();return f?`<button class="fab" data-do="${f.act}" aria-label="${f.label}" title="${f.label}">${ico('plus')}</button>`:''}
function syncFab(shellEl){
 const f=fabSpec();
 const cur=shellEl.querySelector('.fab:not(.is-leaving)')||shellEl.querySelector('.fab');
 if(!f){if(cur&&!cur.classList.contains('is-leaving'))movSalidaFab(cur);return;}
 if(cur&&cur.classList.contains('is-leaving'))cur.remove();
 if(cur&&!cur.classList.contains('is-leaving')){
  if(cur.dataset.do!==f.act)cur.dataset.do=f.act;
  cur.setAttribute('aria-label',f.label);cur.setAttribute('title',f.label);
  return;
 }
 const nav=shellEl.querySelector('.bottom-nav');
 if(nav)nav.insertAdjacentHTML('afterend',fabHtml());
}
function syncHeaderAndNavChrome(){
 const shellEl=$('app')?.querySelector('.shell');
 if(!shellEl)return;
 const sub=shellEl.querySelector('.topbar .brand-sub');
 if(sub)sub.textContent=`${isPlazaBranch()?'PLAZA ARTESANAL':'CENTRAL'} · FINANZAS`;
 const logo=shellEl.querySelector('.topbar .brand-logo');
 if(logo)logo.alt=`Logo D’ Carela ${branchDisplayName()}`;
 const themeBtn=shellEl.querySelector('.topbar [data-do="theme"]');
 if(themeBtn){
  const wantDark=state.theme==='dark';
  const label=`Cambiar a tema ${wantDark?'claro':'oscuro'}`;
  if(themeBtn.getAttribute('aria-label')!==label){
   themeBtn.setAttribute('aria-label',label);
   themeBtn.setAttribute('title',label);
   themeBtn.innerHTML=ico(wantDark?'sun':'moon');
  }
 }
 const refBtn=shellEl.querySelector('.topbar [data-do="refresh"]');
 if(refBtn){
  refBtn.classList.toggle('is-spinning',Boolean(appRefreshing));
  refBtn.classList.toggle('has-update',Boolean(appUpdateWaiting));
  refBtn.setAttribute('title',`Actualizar la app, Caja y CRM (v${APP_VERSION})`);
 }
 syncRibbon();
 syncFab(shellEl);
 syncEntryBtn(shellEl);
 const selected=state.route?'more':state.tab;
 for(const btn of shellEl.querySelectorAll('.bottom-nav .tab-button')){
  const isAct=btn.dataset.tab===selected;
  btn.classList.toggle('is-active',isAct);
  if(isAct){btn.setAttribute('aria-current','page');btn.closest('.bottom-nav')?.style.setProperty('--idx',String([...btn.parentElement.querySelectorAll('.tab-button')].indexOf(btn)));}
  else btn.removeAttribute('aria-current');
 }
}
function syncOverlayInPlace(modalIsNew){
 previousModal=state.modal;
 document.body.classList.toggle('modal-open',Boolean(state.modal));
 const appEl=$('app');
 if(!appEl)return;
 const existingOverlay=appEl.querySelector('.overlay');
 if(!state.modal){if(existingOverlay){stopScopeAnimations(existingOverlay);existingOverlay.remove();}return;}
 const modalHtml=renderModal();
 if(existingOverlay){stopScopeAnimations(existingOverlay);existingOverlay.outerHTML=modalHtml;}
 else if(modalHtml)appEl.insertAdjacentHTML('beforeend',modalHtml);
 const newOverlay=appEl.querySelector('.overlay');
 if(newOverlay){
  if(!modalIsNew)newOverlay.classList.add('no-enter');
  applyLiveWriteGuards(newOverlay);
  applyApplePress(newOverlay);
  movMontarHoja(newOverlay);
  if(modalIsNew){
   const sheet=newOverlay.querySelector('.sheet');
   if(sheet)movAbrirHoja(newOverlay,sheet);
   animateCountUps(newOverlay);
  }
 }
}
function updateFilterMenuInPlace(){
 const filterRow=document.querySelector('main.page > .finance-filter');
 const toggleBtn=filterRow?.querySelector('[data-do="filter-toggle"]');
 if(!filterRow||!toggleBtn){render({quiet:true,mainOnly:Boolean(state.modal)});return false;}
 toggleBtn.setAttribute('aria-expanded',state.financeFilterOpen?'true':'false');
 const existingMenu=document.querySelector('main.page > .finance-filter-menu');
 if(state.financeFilterOpen){
  if(existingMenu){
   filterMenuSerial++;
   motionStop(existingMenu);
   existingMenu.style.pointerEvents='';
   for(const btn of existingMenu.querySelectorAll('[data-do="view"]')){
    const sel=btn.dataset.view===state.financeView;
    btn.classList.toggle('selected',sel);
    if(sel)btn.setAttribute('aria-current','true');
    else btn.removeAttribute('aria-current');
   }
   const curSel=existingMenu.querySelector('select[name="currency"]');
   if(curSel&&curSel.value!==state.currency)curSel.value=state.currency;
   applyApplePress(existingMenu);
  }else{
   const seq=++filterMenuSerial;
   filterRow.insertAdjacentHTML('afterend',financeFilterMenuHtml());
   const menu=document.querySelector('main.page > .finance-filter-menu');
   if(menu){
    applyApplePress(menu);
    if(!reducedMotion()&&seq===filterMenuSerial){
     // Un solo sistema para el menú: apple-motion (resorte) para el panel y la cascada de opciones; sin animación CSS paralela.
     motionGlassExpand(menu,{duration:400,damping:.78});
     menu.querySelectorAll('button').forEach((b,i)=>motionReveal(b,{preset:'snappy',duration:300,delay:60+i*26}));
    }
   }
  }
 }else if(existingMenu){
  const seq=++filterMenuSerial;
  stopScopeAnimations(existingMenu);
  if(!reducedMotion()&&typeof existingMenu.animate==='function'){
   existingMenu.style.pointerEvents='none';
   appleMotion(existingMenu,{sx:1,sy:1,y:0,opacity:1},{sx:.97,sy:.97,y:-8,opacity:0},{preset:'smooth',duration:180}).then(()=>{
    if(seq===filterMenuSerial&&!state.financeFilterOpen&&existingMenu.isConnected)existingMenu.remove();
   });
  }else{
   existingMenu.remove();
  }
 }
 window.dispatchEvent(new CustomEvent('dcarela:finanzas-rendered',{detail:{tab:state.tab,route:state.route,theme:state.theme,modal:state.modal,business:state.business,financeView:state.financeView,filterOnly:true}}));
 return true;
}
function updateStatsTypeInPlace(){
 const body=document.getElementById('stats-dynamic-body');
 const root=body?.closest('.finance-view-body');
 if(!body||!root||state.tab!=='finance'||state.financeView!=='estadisticas'||state.route){render();return false;}
 const dir=state.statsType==='ingreso'?1:-1;
 syncViewKeys();
 for(const btn of root.querySelectorAll('.mini-switch button[data-do="stats-type"]')){
  btn.classList.toggle('active',btn.dataset.type===state.statsType);
 }
 stopScopeAnimations(body);
 body.innerHTML=renderStatsBodyHtml();
 if(!reducedMotion())motionEnterScreen(body,{direction:dir});
 choreographElements(body);
 animateCountUps(body);
 window.dispatchEvent(new CustomEvent('dcarela:finanzas-rendered',{detail:{tab:state.tab,route:state.route,theme:state.theme,modal:state.modal,business:state.business,financeView:state.financeView,statsTypeOnly:true}}));
 return true;
}
function updateCalendarDayInPlace(nextDay){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(nextDay||'')))return false;
 const calGrid=document.querySelector('.finance-view-body .calendar-grid');
 const calHead=document.querySelector('.finance-cal-head');
 const calMovs=document.querySelector('.finance-cal-movements');
 if(state.tab!=='finance'||state.financeView!=='calendario'||state.route||!nextDay.startsWith(state.month)||!calGrid||!calHead||!calMovs)return false;
 state.day=nextDay;
 state.month=nextDay.slice(0,7);
 syncViewKeys();
 for(const cell of calGrid.querySelectorAll('.day-cell[data-day]')){
  const isAct=cell.dataset.day===state.day;
  const wasAct=cell.classList.contains('active');
  cell.classList.toggle('active',isAct);
  if(isAct&&!wasAct&&!reducedMotion())motionPop(cell,{duration:360,damping:.72});
 }
 const selected=active().filter(m=>m.fecha===state.day&&curr(m)===state.currency);
 const h2=calHead.querySelector('h2');
 const small=calHead.querySelector('small');
 if(h2){h2.textContent=niceDay(state.day);delete h2.dataset.motionWords;replayTick(h2);}
 if(small)small.textContent=`${selected.length} movimientos`;
 stopScopeAnimations(calMovs);
 calMovs.innerHTML=movementsUI(selected);
 applyApplePress(calMovs);
 staggerList(calMovs.querySelectorAll('.movement-row,.empty'),'dc-anim-row',12,0);
 animateCountUps(calMovs);
 window.dispatchEvent(new CustomEvent('dcarela:finanzas-rendered',{detail:{tab:state.tab,route:state.route,theme:state.theme,modal:state.modal,business:state.business,financeView:state.financeView,dayOnly:true}}));
 return true;
}
function updateFinancePeriodInPlace({subBodyOnly=false,animateSub=false,yearDynamicOnly=false,customResultsOnly=false,refreshTotals=true,quietCounts=false}={}){
 const main=document.querySelector('main.page');
 const viewBody=main?.querySelector('.finance-view-body');
 if(state.tab!=='finance'||state.route||!main||!viewBody){
  render({quiet:quietCounts,mainOnly:Boolean(state.modal)});
  return false;
 }
 const enterDir=navigationDirection||1;
 navigationDirection=0;
 syncViewKeys();
 const kicker=main.querySelector('.finance-intro .screen-kicker');
 if(kicker)kicker.textContent=state.currency;
 const filterRow=main.querySelector(':scope > .finance-filter');
 if(filterRow){
  filterRow.setAttribute('aria-label',`${nombreVista(state.financeView)}. Deslice horizontalmente para cambiar vista`);
  for(const b of filterRow.querySelectorAll('[data-do="view"]')){const sel=b.dataset.view===state.financeView;b.classList.toggle('selected',sel);b.setAttribute('aria-pressed',String(sel));}
  const otra=MAS_VISTAS.some(([id])=>id===state.financeView),mas=filterRow.querySelector('.vista-mas');
  if(mas){mas.classList.toggle('selected',otra);const t=mas.querySelector('span');if(t)t.textContent=otra?nombreVista(state.financeView):'Más vistas';}
  const fBtn=filterRow.querySelector('[data-do="filter-toggle"]');
  if(fBtn)fBtn.setAttribute('aria-expanded',state.financeFilterOpen?'true':'false');
 }
 if(!state.financeFilterOpen)main.querySelector(':scope > .finance-filter-menu')?.remove();
 else updateFilterMenuInPlace();
 const monthBanner=main.querySelector(':scope > .month-swipe');
 if(monthBanner){
  const sameYearPicker=yearDynamicOnly&&monthBanner.classList.contains('year-picker');
  const sameRangeBanner=customResultsOnly&&monthBanner.classList.contains('range-banner');
  if(sameYearPicker){
   const ys=monthBanner.querySelector('span');
   if(ys)ys.textContent=`Año ${state.year}`;
   monthBanner.setAttribute('aria-label',`Año ${state.year}`);
  }else if(sameRangeBanner){
   const rs=monthBanner.querySelector('span');
   const rm=monthBanner.querySelector('small');
   if(rs)rs.textContent=`${niceDay(state.customFrom)} — ${niceDay(state.customTo)}`;
   if(rm)rm.textContent=state.historyLoading?'Cargando base antigua…':'Base histórica completa';
   monthBanner.setAttribute('aria-label',`Periodo personalizado ${state.customFrom} a ${state.customTo}`);
  }else{
   monthBanner.outerHTML=periodPicker();
   const freshBanner=main.querySelector(':scope > .month-swipe');
   if(freshBanner&&!quietCounts&&!reducedMotion())motionEnterScreen(freshBanner,{direction:enterDir});
  }
 }
 if(refreshTotals){
  const triple=main.querySelector(':scope > .triple-summary');
  if(triple){
   stopScopeAnimations(triple);
   const {label,html}=totalsInnerHtml();
   triple.setAttribute('aria-label',`Totales ${label}`);
   triple.innerHTML=html;
   if(quietCounts)finishCountUpsImmediately(triple);
   else{staggerList(triple.children,'dc-anim-card',12,0);animateCountUps(triple);}
  }
 }
 const yearDynamic=yearDynamicOnly?document.getElementById('year-dynamic-body'):null;
 const customRes=customResultsOnly?document.getElementById('custom-range-results'):null;
 if(yearDynamic){
  for(const chip of viewBody.querySelectorAll('.year-chips [data-do="select-year"]')){
   chip.classList.toggle('is-active',chip.dataset.year===state.year);
  }
  stopScopeAnimations(yearDynamic);
  yearDynamic.innerHTML=renderYearDynamicHtml();
  if(!quietCounts){
   if(!reducedMotion())motionEnterScreen(yearDynamic,{direction:enterDir});
   choreographElements(yearDynamic);
  }
  applyLiveWriteGuards(yearDynamic);
  if(quietCounts)finishCountUpsImmediately(yearDynamic);
  else animateCountUps(yearDynamic);
 }else if(customRes){
  const fIn=document.getElementById('fin-custom-from');
  const tIn=document.getElementById('fin-custom-to');
  if(fIn&&fIn.value!==state.customFrom)fIn.value=state.customFrom;
  if(tIn&&tIn.value!==state.customTo)tIn.value=state.customTo;
  stopScopeAnimations(customRes);
  customRes.innerHTML=renderCustomRangeResultsHtml();
  if(!quietCounts)choreographElements(customRes);
  applyLiveWriteGuards(customRes);
  if(quietCounts)finishCountUpsImmediately(customRes);
  else animateCountUps(customRes);
 }else{
  const lbl=nombreVista(state.financeView);
  viewBody.setAttribute('aria-label',`${lbl}. Deslice para cambiar de vista`);
  stopScopeAnimations(viewBody);
  viewBody.innerHTML=financeContentHtml();
  if(animateSub&&!quietCounts&&!reducedMotion()){
   viewBody.classList.add('dc-sub-enter');
   motionEnterScreen(viewBody,{direction:enterDir});
  }else{
   viewBody.classList.remove('dc-sub-enter');
  }
  applyLiveWriteGuards(viewBody);
  if(!quietCounts)choreographElements(viewBody);
  initDayLoupes(viewBody);
  if(quietCounts)finishCountUpsImmediately(viewBody);
  else animateCountUps(viewBody);
 }
 applyApplePress(main);
 window.dispatchEvent(new CustomEvent('dcarela:finanzas-rendered',{detail:{tab:state.tab,route:state.route,theme:state.theme,modal:state.modal,business:state.business,financeView:state.financeView,subViewOnly:Boolean(subBodyOnly),quiet:Boolean(quietCounts)}}));
 return true;
}
function updateSearchResultsInPlace(){
 const slot=document.getElementById('search-results-slot');
 const chipsEl=document.querySelectorAll('main.page .search-chips');
 if(!slot){render();return false;}
 searchChips().forEach((html,i)=>{if(chipsEl[i])chipsEl[i].outerHTML=html});
 applyApplePress(document.querySelector('main.page .search-chips'));
 const qIn=document.getElementById('query');
 const fIn=document.getElementById('date-from');
 const tIn=document.getElementById('date-to');
 const tpSel=document.getElementById('search-type');
 const cSel=document.getElementById('search-cat');
 const accSpan=document.querySelector('[data-do="accounts-filter"] span');
 if(qIn&&qIn.value!==state.search.query)qIn.value=state.search.query;
 if(fIn&&fIn.value!==state.search.from)fIn.value=state.search.from;
 if(tIn&&tIn.value!==state.search.to)tIn.value=state.search.to;
 if(tpSel&&tpSel.value!==state.search.type)tpSel.value=state.search.type;
 pintaCuentaElegida();
 if(cSel&&cSel.value!==state.search.category)cSel.value=state.search.category;
 if(accSpan)accSpan.textContent=state.search.accountIds.length===accounts().length?'Todas las cuentas':`${state.search.accountIds.length} cuentas seleccionadas`;
 stopScopeAnimations(slot);
 slot.innerHTML=searchResults();
 pintaCuenta(slot);
 choreographElements(slot);
 animateCountUps(slot);
 applyLiveWriteGuards(slot);
 window.dispatchEvent(new CustomEvent('dcarela:finanzas-rendered',{detail:{tab:state.tab,route:state.route,theme:state.theme,modal:state.modal,business:state.business,financeView:state.financeView,searchResultsOnly:true}}));
 return true;
}
function render(opts={}){const modalIsNew=!!state.modal&&state.modal!==previousModal;const {subKey,rootKey,viewKey}=currentViewKeys();const viewIsNew=viewKey!==previousViewKey;const prevScreenBase=String(previousRootKey||'').split('/').slice(0,2).join('/');const nextScreenBase=`${state.tab}/${state.route}`;const screenChanged=Boolean(prevScreenBase&&prevScreenBase!==nextScreenBase);const isDayPeriodView=state.tab==='finance'&&!state.route&&(state.financeView==='diario'||state.financeView==='calendario');const dayChangedOnly=Boolean(viewIsNew && isDayPeriodView && String(previousViewKey||'').endsWith('/ready') && viewKey.endsWith('/ready') && rootKey===previousRootKey);const shellEl=$('app')?.querySelector('.shell');if(opts?.modalOnly&&shellEl){syncOverlayInPlace(modalIsNew);window.dispatchEvent(new CustomEvent('dcarela:finanzas-rendered',{detail:{tab:state.tab,route:state.route,theme:state.theme,modal:state.modal,business:state.business,financeView:state.financeView,modalOnly:true}}));return;}const enterDir=navigationDirection||1;stagePageExit();navigationDirection=0;previousViewKey=viewKey;previousRootKey=rootKey;document.documentElement.dataset.theme=state.theme;document.documentElement.dataset.activeView=state.route?`route:${state.route}`:state.tab;document.querySelector('meta[name="theme-color"]')?.setAttribute('content',state.theme==='dark'?'#050505':'#f2ede1');const shouldShowBottom=!(state.authRequired||(isLive&&state.loading&&!state.data));const needFullMount=!shellEl||(Boolean(shellEl.querySelector('.bottom-nav'))!==shouldShowBottom)||(state.loading&&!state.data)||state.authRequired||Boolean(state.error);if(!needFullMount){syncHeaderAndNavChrome();shellEl.classList.toggle('dc-quiet-update',Boolean(opts?.quiet));shellEl.classList.toggle('view-enter',Boolean(viewIsNew&&!opts?.quiet));if(!opts?.quiet)movNav(shellEl,Boolean(screenChanged&&viewIsNew),enterDir);shellEl.classList.toggle('dc-day-shift',Boolean(dayChangedOnly&&!opts?.quiet));shellEl.classList.remove('dc-boot-enter');const oldMain=shellEl.querySelector('main.page');const oldHadSkeleton=Boolean(oldMain?.querySelector('.skeleton'));if(oldMain&&screenChanged&&viewIsNew&&!opts?.quiet)movSalida(oldMain,enterDir);if(oldMain)stopScopeAnimations(oldMain);const mainHtml=renderMain();if(oldMain)oldMain.outerHTML=mainHtml;else shellEl.insertAdjacentHTML('beforeend',mainHtml);if(!opts?.mainOnly)syncOverlayInPlace(modalIsNew);else previousModal=state.modal;const newMain=shellEl.querySelector('main.page');const revealSkel=oldHadSkeleton&&!newMain?.querySelector('.skeleton');if(revealSkel){shellEl.classList.add('view-enter');if(!movNavReciente())movNav(shellEl,false,1);}applyLiveWriteGuards(newMain);applyApplePress(shellEl);if(viewIsNew&&!opts?.quiet){choreographElements(newMain,{dayOnly:dayChangedOnly});}else if(revealSkel){choreographElements(newMain);}initDayLoupes(newMain);if(opts?.quiet&&revealSkel){animateCountUps(newMain);}else if(opts?.quiet){finishCountUpsImmediately(newMain);}else if(dayChangedOnly){animateCountUps(newMain?.querySelector('.triple-summary'));animateCountUps(newMain?.querySelector('.finance-day-movements')||newMain?.querySelector('.finance-cal-movements'));}else if(viewIsNew){animateCountUps(newMain);}else{finishCountUpsImmediately(newMain);if(modalIsNew&&!opts?.mainOnly)animateCountUps($('app')?.querySelector('.overlay'));}}else{previousModal=state.modal;document.body.classList.toggle('modal-open',Boolean(state.modal));const oldMainFull=$('app').querySelector('.shell main.page');if(oldMainFull&&screenChanged&&viewIsNew&&!opts?.quiet)movSalida(oldMainFull,enterDir);stopScopeAnimations($('app'));$('app').innerHTML=`<div class="shell ${viewIsNew?'view-enter':''} ${dayChangedOnly?'dc-day-shift':''}">${renderHeader()}${renderMain()}${renderBottom()}</div>${renderModal()}`;const mountedShell=$('app').querySelector('.shell');if(!opts?.quiet)movNav(mountedShell,Boolean(screenChanged&&viewIsNew),enterDir);if(!bootChromeDone&&!state.loading&&!opts?.quiet&&mountedShell){mountedShell.classList.add('dc-boot-enter');bootChromeDone=true;}else if(!state.loading){bootChromeDone=true;}if(opts?.quiet&&mountedShell){mountedShell.classList.remove('view-enter','dc-boot-enter');mountedShell.classList.add('dc-quiet-update');}applyLiveWriteGuards(document);applyApplePress(document);if(viewIsNew&&!opts?.quiet){const mountMain=document.querySelector('#app .shell main.page');choreographElements(mountMain||document.querySelector('#app .shell'),{dayOnly:dayChangedOnly});}initDayLoupes(document);const mountOverlay=document.querySelector('.overlay');if(state.modal&&!modalIsNew)mountOverlay?.classList.add('no-enter');else if(state.modal&&modalIsNew){const sh=mountOverlay?.querySelector('.sheet');if(mountOverlay)movMontarHoja(mountOverlay);if(mountOverlay&&sh)movAbrirHoja(mountOverlay,sh);}if(opts?.quiet){finishCountUpsImmediately(document);}else if(dayChangedOnly){animateCountUps(document.querySelector('.triple-summary'));animateCountUps(document.querySelector('.finance-day-movements')||document.querySelector('.calendar-card ~ .card')||document.querySelector('.overlay'));}else{animateCountUps(viewIsNew?document:(document.querySelector('.overlay')||document));}}requestAnimationFrame(()=>{const scroller=document.querySelector('.segment-wrap');const active=scroller?.querySelector('.segment.active');if(scroller&&active)scroller.scrollTo({left:Math.max(0,active.offsetLeft-(scroller.clientWidth-active.clientWidth)/2),behavior:reducedMotion()?'instant':'smooth'})});window.dispatchEvent(new CustomEvent('dcarela:finanzas-rendered',{detail:{tab:state.tab,route:state.route,theme:state.theme,modal:state.modal,business:state.business,financeView:state.financeView,quiet:Boolean(opts?.quiet),mainOnly:Boolean(opts?.mainOnly),dayOnly:Boolean(dayChangedOnly)}}))}
function openModal(type){if(type==='reconcile'&&state.modal!=='reconcile')state.pendingRequestId=null;if(type==='entry'&&state.modal!=='entry'){state.entryLinkDismissed=false;state.entryMedio='';delete state.cerradas?.registro}if(type==='commitment'&&state.modal!=='commitment')delete state.cerradas?.compromiso;popupSerial++;state.modal=type;render({modalOnly:true});requestAnimationFrame(()=>document.querySelector('.sheet [data-do="close"]')?.focus({preventScroll:true}))}
function closeModal(){
 const which=state.modal,serial=popupSerial;
 // La llave recién creada del iPhone no se queda en memoria al cerrar la hoja.
 if(which==='iphone')autoDe().nueva='';
 const overlay=document.querySelector('.overlay'),sheet=document.querySelector('.sheet');
 if(sheet && !sheet.dataset.closing && !reducedMotion() && typeof sheet.animate==='function'){
  sheet.dataset.closing='1';
  if(overlay){overlay.classList.add('closing');overlay.style.pointerEvents='none';}
  document.body.classList.remove('modal-open');
  motionStop(sheet);
  const finish=()=>{if(state.modal===which && popupSerial===serial){state.modal=null;state.busy=false;render({modalOnly:true})}};
  movCerrarHoja(overlay,sheet).then(finish,finish);
  return;
 }
 if(sheet?.dataset.closing)return;
 state.modal=null;state.busy=false;render({modalOnly:true});
}
function openTab(t){if(state.tab===t&&!state.route&&!state.modal){window.scrollTo({top:0,behavior:reducedMotion()?'instant':'smooth'});return;}swipeStart=null;swipeSuppressClickUntil=0;const tabs=['home','finance','debts','facturador','more'];navigationDirection=Math.sign(tabs.indexOf(t)-tabs.indexOf(state.tab));state.tab=t;state.route='';state.modal=null;window.scrollTo({top:0,behavior:'instant'});render()}
// «12500,50» es coma decimal; la coma solo se quita cuando separa miles (12,500). Lo demás se rechaza.
const numericCents=v=>{const c=leeCentavos(v);if(c===null)throw new Error('Introduzca un importe válido con hasta dos decimales.');return c};
function requestId(){return globalThis.crypto?.randomUUID?.()||`ui-${Date.now()}-${Math.random().toString(16).slice(2)}`}
// ---------------- dudas al registrar: el banco ya descontó algo parecido (contrato 1.3, solo si el servidor lo anuncia)
const admiteDudas=()=>!canRegister()&&canRegisterOnServer()&&!conCola()&&autoDe().negocio===state.business&&autoDe().estado?.registro_admite_dudas===true;
// La hoja se cerró (o se está cerrando) mientras se enviaba y el formulario sigue siendo ese: hay que volver a enseñarla.
const seFue=(accion,rid)=>(accion==='fin.movement.create'||accion==='fin.transfer.create')&&state.pendingRequestId===rid&&(state.modal!=='entry'||Boolean(typeof document!=='undefined'&&document.querySelector('.sheet')?.dataset.closing));
function vuelveALaHoja(){const {entryMedio,entryLinkDismissed}=state;state.modal=null;render({modalOnly:true});openModal('entry');Object.assign(state,{entryMedio,entryLinkDismissed})}
// Lo que hay que contestar no puede quedar fuera de la vista ni detrás del pie de la hoja.
function aLaVista(selector){setTimeout(()=>{const z=typeof document!=='undefined'&&document.querySelector(selector);if(!z)return;const t=z.querySelector('[tabindex]');(z.id==='entry-duda'&&t?t:z).scrollIntoView({block:'center'});t?.focus({preventScroll:true})},80)}
// Registro a mano sin respuesta (red caída o plazo vencido): se anota antes de enviar para no usar otro identificador a ciegas. Sobrevive a recargar, como los vuelos de «Ya lo pagué».
const esRegistro=a=>a==='fin.movement.create'||a==='fin.transfer.create';
function enviosManuales(){try{const uid=window.DcarelaFirebase?.getCurrentUser?.()?.uid;return isLive&&uid?yaPague.manuales(window.localStorage,uid,state.business):null}catch{return null}}
async function guardaEntrada(action,data,otros=[]){
 const envios=enviosManuales(),previo=envios&&!envios.de(data.requestId)&&envios.parecido(action,data,otros);
 if(!previo){await commit(action,data.requestId,data);return}
 state.entryDuda={rid:data.requestId,action,data,previo,otros,duda:null,error:''};render({modalOnly:true});aLaVista('#entry-duda');
}
async function respondePrevio(accion){
 const d=state.entryDuda;if(!d?.previo||state.busy)return;
 const cambio=d.rid!==state.pendingRequestId;state.entryDuda=null;
 if(cambio){note('Cambió un dato: toque Guardar otra vez.');render({modalOnly:true});return}
 if(accion==='duda-previo-mismo'){const {action,data}=d.previo;state.pendingRequestId=data.requestId;render({modalOnly:true});await commit(action,data.requestId,data);return}
 render({modalOnly:true});await guardaEntrada(d.action,d.data,[...d.otros,d.previo.data.requestId]);
}
// La hoja abierta mientras se enviaba se pintó con Guardar apagado: se encienden los que ahora saldrían encendidos, sin repintarla.
function reactivaHoja(){
 const hoja=typeof document!=='undefined'&&state.modal&&document.querySelector('.sheet');if(!hoja)return;
 const apagados=[...(hoja.querySelectorAll?.('button:disabled')||[])];if(!apagados.length)return;
 const molde=document.createElement('template');molde.innerHTML=renderModal();applyLiveWriteGuards(molde.content);
 const sanos=[...molde.content.querySelectorAll('button[data-do]:not([disabled])')];
 for(const b of apagados)if(sanos.some(n=>n.dataset.do===b.dataset.do&&n.dataset.id===b.dataset.id))b.disabled=false;
}
// Un rechazo definitivo es el que asegura que no quedó guardado. Como en «Ya lo pagué», solo olvida el envío si era el primero con ese identificador o habla de ese mismo contenido.
const esRechazo=e=>Boolean(e?.definitivo)||e?.status>=400&&e.status<500&&![408,425,429].includes(e.status);
const rechazoOlvida=(e,primero)=>esRechazo(e)&&(primero||[400,409].includes(e.status)&&!['posible_duplicado','id_en_uso'].includes(e.code)&&!/identificador/i.test(e.message));
// El plazo venció pero el envío sigue vivo: si al final contesta, se olvida el recuerdo y se avisa. Solo se cierra su propio formulario, si sigue igual.
function respuestaTardia(envio,{envios,rid,primero,monto}){
 envio.then(async res=>{
  // Con el reintento del mismo identificador en curso, decide él.
  if(res.duda||!envios.de(rid)||state.busy&&state.pendingRequestId===rid)return;
  envios.quita(rid);
  // La pregunta «¿Es el mismo?» sobre este envío ya no aplica.
  if(state.entryDuda?.previo?.data.requestId===rid){state.entryDuda=null;if(typeof document!=='undefined')document.getElementById('entry-duda')?.remove()}
  if(state.pendingRequestId===rid){state.pendingRequestId=null;state.entryDuda=null;if(state.modal==='entry')closeModal()}
  note(res.enlazado?'El registro que no había contestado era el mismo cargo del banco. No se descontó otra vez.':`Sí se guardó el registro que no había contestado${monto?` (${moneyText(monto,'DOP')})`:''}. No lo registre otra vez.${res.queued?' Queda pendiente de confirmar.':''}`);
  if(res.queued){await leeCola();render({quiet:true,mainOnly:Boolean(state.modal)})}else await load({silent:Boolean(state.data)});
 },e=>{const v=envios.de(rid);if(v&&rechazoOlvida(e,primero&&v.n===1)){envios.quita(rid);note(`El registro que no había contestado no se guardó: ${e.message}`,'error')}});
}
function htmlEntryDuda(){
 const d=state.entryDuda;if(!d||d.rid!==state.pendingRequestId)return '';
 if(d.previo){const p=d.previo.data;return `<div id="entry-duda" role="alert" style="margin-top:12px"><div class="notice warning" tabindex="-1">Hay un envío igual que no contestó (${moneyText(p.montoCentavos??p.importeOriginalCentavos,p.monedaOriginal||'DOP')} del ${esc(p.fecha||'')}${p.descripcion?`: «${esc(p.descripcion)}»`:''}) y todavía puede llegar. ¿Es el mismo? Con «Es el mismo» se envía otra vez tal como estaba y no se duplica.</div><button class="secondary-btn full" type="button" data-do="duda-previo-mismo" style="margin-top:10px">Es el mismo</button><button class="secondary-btn full" type="button" data-do="duda-previo-otro" style="margin-top:6px">Es otro</button></div>`}
 if(!d.duda)return `<div id="entry-duda" role="alert" style="margin-top:12px"><div class="notice warning" tabindex="-1">${esc(d.error)}</div></div>`;
 const marco=dentro=>`<div id="entry-duda" role="alert" style="margin-top:12px"><div class="notice warning" tabindex="-1">${esc(d.error||d.duda.mensaje||'El banco ya descontó algo parecido. ¿Es el mismo?')}</div>${dentro}</div>`;
 // Con una respuesta sin confirmar solo cabe repetirla.
 if(d.fija)return marco('<button class="secondary-btn full" type="button" data-do="duda-repite" style="margin-top:10px">Reintentar la misma respuesta</button>');
 return marco(`${d.duda.candidatos.map(c=>`<div class="info-line" style="margin-top:10px"><span style="min-width:0;overflow-wrap:anywhere">${esc(c.descripcion||'Cargo del banco')}<small> · ${esc(c.fecha||'')}</small></span><strong>${moneyText(c.monto_centavos,'DOP')}</strong></div><button class="secondary-btn full" type="button" data-do="duda-mismo" data-id="${esc(c.id)}" style="margin-top:6px">Es este mismo</button>`).join('')}<button class="secondary-btn full" type="button" data-do="duda-distintos" style="margin-top:12px">Son distintos: guardar el mío</button>`);
}
async function respondeDuda(accion,id){
 const d=state.entryDuda;if(!d?.duda||state.busy)return;
 if(d.rid!==state.pendingRequestId){state.entryDuda=null;note('Cambió un dato: toque Guardar otra vez.');render({modalOnly:true});return}
 const mismo=accion==='duda-mismo';
 await commit(d.action,d.rid,{...d.data,duda:d.fija||{respuesta:mismo?'es_el_mismo':'son_distintos',candidatos:mismo?[id]:d.duda.candidatos.map(c=>c.id)}});
}
async function commit(action,entity,payload){if(state.busy)return;const ficha={};state.busy=ficha;let repinta=false,anotado=false,envio;const registro=esRegistro(action),envios=registro?enviosManuales():null;
// Al confirmarse solo se cierra la hoja que originó el envío: en otra puede haber algo a medio escribir.
const hojaDe=state.modal,serie=popupSerial,cierra=()=>{if(state.modal===hojaDe&&popupSerial===serie){closeModal();return}state.busy=false;reactivaHoja()},suelta=()=>{if(state.pendingRequestId===payload.requestId)state.pendingRequestId=null};
// Un identificador sin respuesta vuelve a salir tal como salió, con la respuesta a la duda si ya se dio; solo contestar la duda le añade algo.
if(registro&&!payload.duda){const previo=envios?.de(entity),d=state.entryDuda;if(previo)payload=previo.data;else if(d?.rid===entity&&d.fija)payload={...d.data,duda:d.fija}}
try{if(state.entryDuda?.duda&&state.entryDuda.rid===entity&&conCola())throw Object.assign(new Error('Para contestar esa pregunta hace falta conexión con Servicios. No se envió: la pregunta sigue aquí.'),{code:'pide_conexion'});if(envios)anotado=envios.pone(action,payload);envio=commitAction(action,state.business,entity,payload);const res=await(registro?ypALimite(envio):envio);envios?.quita(entity);if(res.duda){const {duda,...data}=payload;state.entryDuda={rid:entity,action,data,duda:res.duda,error:''};repinta=true}else if(res.enlazado){suelta();if(state.entryDuda?.rid===entity)state.entryDuda=null;cierra();await load({silent:Boolean(state.data)});note('Listo: es el mismo cargo del banco. No se descontó otra vez.')}else if(res.preview){note('Vista previa: ningún dato fue guardado.');cierra()}else if(res.queued){suelta();cierra();await leeCola();render({quiet:true,mainOnly:Boolean(state.modal)});note('Anotado. Queda pendiente de confirmar; no lo registre otra vez.')}else if(res.savedOnServer){suelta();cierra();await load({silent:Boolean(state.data)});const cargo=(res.cargos||[]).reduce((s,c)=>s+(Number(c.montoCentavos)||0),0);note(cargo?`Guardado. Aparte, en su propio renglón: ${moneyText(cargo,'DOP')} de impuesto o comisión.`:state.data?.movements?.some(m=>m.id===res.id)?'Guardado y visible en el libro. La Caja de Central lo recibe cuando se conecte.':state.queue?'Guardado. Si todavía no lo ve, revise el mes de su fecha o actualice; no lo registre otra vez.':'Guardado en SERVICIOS. Si todavía no lo ves, revisa el mes de su fecha o actualiza; no lo registres otra vez.')}else{note(res.message||(isLive&&!emulatorWritesAllowed()?'Guardado. La Caja también lo tiene.':'Operación confirmada.'));suelta();cierra();await load({silent:Boolean(state.data)})}if(res?.id)setTimeout(()=>movNuevo(res.id),320)}catch(e){const d=state.entryDuda;const no=esRechazo(e),antes=state.enDuda===entity;
 const aviso=e?.message==='No hubo respuesta a tiempo.'?`${e.message} No se sabe si se guardó: toque Guardar otra vez; no se duplica.`:e?.message;
 if(envios&&(e?.code==='pide_conexion'?anotado:rechazoOlvida(e,anotado&&envios.de(entity)?.n===1)))envios.quita(entity);
 if(envios&&envio&&e?.message==='No hubo respuesta a tiempo.')respuestaTardia(envio,{envios,rid:entity,primero:anotado,monto:payload.montoCentavos});
 if(!no&&e?.code!=='pide_conexion')state.enDuda=entity;if(e?.code==='pide_conexion'&&d){d.error=e.message;repinta=true}else if(d&&d.rid===entity){const texto=/identificador/i.test(e?.message)?'Ese registro ya se había enviado con otros datos.':e?.message||'No se pudo completar.';d.fija=no?null:payload.duda||d.fija;d.error=!no?'No se sabe si se guardó. Reintente: no se duplica.':`${texto} ${antes?'Revise el libro antes de anotarlo otra vez.':'No se guardó nada ni cambió ningún saldo.'}`;repinta=true}else if(seFue(action,entity)){state.entryDuda={rid:entity,error:aviso||'No se pudo completar la operación.',duda:null};repinta=true}else note(aviso||'No se pudo completar la operación.','error');}finally{if(state.busy===ficha)state.busy=false;if(repinta){
 // Solo se pinta si no hay otra hoja abierta: reemplazarla perdería lo escrito en ella.
 if(state.pendingRequestId===entity&&(!state.modal||state.modal==='entry')){if(seFue(action,entity))vuelveALaHoja();render({modalOnly:true});aLaVista('#entry-duda')}
 else note(!state.entryDuda?.error?'El registro anterior no se guardó: hace falta una respuesta suya. Anótelo de nuevo.':state.enDuda===entity?'El registro anterior quedó sin confirmar: revise el libro antes de anotarlo otra vez.':`El registro anterior: ${state.entryDuda.error}`)}if(!state.busy)reactivaHoja()}}
async function commitCommitmentDeletion(ref,reason,rid){
 const noteReason=reason||'Eliminado desde Finanzas';
 if(ref.source==='compromiso'){
  const id=String(ref.nativeId||ref.raw?.id||ref.id||'');
  if(!id)throw new Error('Identificador de compromiso no disponible.');
  return commitAction('fin.commitment.deactivate',state.business,id,{requestId:rid,compromisoId:id,estado:'eliminado',motivo:noteReason});
 }
 if(ref.source==='factura'){
  const id=String(ref.legacyId||ref.raw?.id||ref.raw?.obligacionId||String(ref.id||'').replace(/^legacy:/,''));
  if(!id)throw new Error('Identificador de obligación no disponible.');
  return commitAction('cost.obligation.cancel',state.business,id,{requestId:rid,obligacionId:id,motivo:noteReason});
 }
 const id=String(ref.recurringId||ref.raw?.id||ref.raw?.recurrenteId||String(ref.id||'').replace(/^plan:/,''));
 if(!id)throw new Error('Identificador del plan recurrente no disponible.');
 const raw=ref.raw||(state.data?.costRecurrents||[]).find(r=>String(r.id||r.recurrenteId||'')===id)||{};
 return commitAction('cost.recurring.upsert',state.business,id,{
  requestId:rid,recurrenteId:id,nombre:raw.nombre||raw.descripcion||ref.name,descripcion:raw.descripcion||raw.nombre||ref.name,
  categoriaId:raw.categoriaId||raw.categoria_id||'recon-cat-otros',categoria:raw.categoria||'Costos',
  acreedor:raw.acreedor||null,montoEstimadoCentavos:Number(raw.montoEstimadoCentavos??raw.monto_estimado_centavos??0),
  montoVariable:Boolean(raw.montoVariable??raw.monto_variable),frecuencia:raw.frecuencia||'mensual',
  intervaloDias:raw.intervaloDias??raw.intervalo_dias??null,diaMes1:raw.diaMes1??raw.dia_mes_1??null,
  diaMes2:raw.diaMes2??raw.dia_mes_2??null,proximaFecha:raw.proximaFecha||raw.proxima_fecha||today,
  metodoPago:raw.metodoPago||raw.metodo_pago||'transferencia',activo:false,motivo_desactivacion:noteReason,nota:raw.nota||null
 });
}

// ---- Pagos recurrentes (Gestión): la lista se comparte por el servidor (recurrentes-nube.js) y los períodos se calculan en este teléfono
// con recurrentes-core.js; ver reorganizacion/RECURRENTES-SERVIDOR.md
const recurCore=()=>window.DcarelaRecurrentes;
const recurCola=()=>recurNube.creaCola({almacen:window.localStorage,uid:()=>window.DcarelaFirebase?.getCurrentUser?.()?.uid||'',sucursal:state.business});
const recurPlanes=()=>state.data?.costRecurrents||[];
function recurStore(){
 const store=recurUi.almacen(window.localStorage,`dcarela-recurrentes-v1:${isLive?'live':'demo'}:${state.business}`);
 if(isLive)recurNube.sincroniza(store,recurPlanes(),recurCola());
 return store;
}
// Hace el cambio y lo deja en la cola del servidor. En la demostración solo cambia este teléfono.
function recurCambia(rid,fn,{deshace=false}={}){
 const store=recurStore();
 if(!isLive){const res=fn(store);return !res||res.error?{error:res?.error||'No se pudo guardar en este teléfono.'}:{res,enviar:false,rid}}
 const core2=recurCore();
 return recurNube.cambia({store,cola:recurCola(),planes:recurPlanes(),deshace,nuevoId:requestId,hoy:today,proximo:d=>core2.proximoVencimiento(core2.normalizaRecurrente(d).recurrente,today)?.fecha},rid,fn);
}
// Un envío a la vez. Si el servidor no los recibe todavía o no hay señal, no se intenta: siguen en espera.
let recurEnvio=Promise.resolve();
function recurEnvia(){
 recurEnvio=recurEnvio.then(async()=>{
  const negocio=state.business,cola=isLive&&state.data?recurCola():null;
  if(!cola?.pendientes().length||!canManageRecur()||!canSaveRecurring()||navigator.onLine===false||state.copyAt||state.financeChecking)return;
  const uid=window.DcarelaFirebase?.getCurrentUser?.()?.uid;
  recurStore();   // se pone al día con los planes: lo que otro teléfono ya dio de alta no se crea otra vez
  const r=await recurNube.envia(cola,async(id,datos)=>{
   if(state.business!==negocio||window.DcarelaFirebase?.getCurrentUser?.()?.uid!==uid)throw new Error('No se pudo confirmar si se guardó.');
   const res=await commitAction('cost.recurring.upsert',negocio,id,datos);
   // Lo confirmado se ve enseguida, sin esperar la próxima lectura del libro.
   if(state.data&&state.business===negocio){const {operacionId,vistoEn,...plan}=datos,previo=recurPlanes().find(p=>String(p.id||p.recurrenteId)===id);state.data={...state.data,costRecurrents:[...recurPlanes().filter(p=>p!==previo),{...previo,...plan,id,...(res.updated_at?{updated_at:res.updated_at}:{})}]}}
   return res;
  },{esRechazo:rechazoSeguro});
  if((r.enviados.length||r.rechazados.length)&&state.route==='recurrentes'&&!state.modal)render();
  if(r.rechazados.length)load({silent:true});   // pudo cambiar en otro teléfono: al descartar se ve lo que tiene el servidor
 }).catch(()=>{});
 return recurEnvio;
}
const RECUR_ESPERA='En espera: todavía no se ha enviado. Se enviará solo.';
const RECUR_GUARDADA='Queda guardada en este teléfono. Todavía no se ha enviado.';
async function recurAvisa(r,listo){
 if(isLive&&!r.enviar){note(listo);return}
 if(isLive){note(canSaveRecurring()?RECUR_ESPERA:RECUR_GUARDADA);await recurEnvia();const q=recurNube.estadoDe(recurCola(),r.rid);if(q.estado==='espera')return;if(q.estado==='descartado'){note('No se pudo confirmar si se guardó. Revise la lista.','error');return}if(q.estado==='rechazado'){note(`No se guardó: ${q.error}`,'error');return}}
 note(listo);
}
const canManageRecur=()=>!isLive||Boolean(state.data?.authorizedBusinesses?.some(b=>b.id===state.business&&['owner','admin'].includes(b.role)));
const recurFmt=(c,m)=>moneyText(c,m||'DOP');
function recurCompute(){
 const core2=recurCore();const store=recurStore();const data=store.leer();
 if(!core2)return {data,resumen:new Map(),proximo:new Map(),ultimo:new Map(),nuevos:[]};
 const asientos=recurUi.asientosDesdeMovimientos(active(),id=>account(id)?.moneda);
 const defs=data.items.map(d=>core2.normalizaRecurrente(d).recurrente||null).filter(Boolean);
 // 36.19: si el gasto que marcó un período se eliminó, ese período vuelve a deberse. Solo con la fila anulada a la vista: que falte no dice nada.
 // Al restaurarlo se retira esa huella (no las decisiones del dueño), salvo que otro pago ya cubra el período.
 const anulados=new Set(rows().filter(m=>m.estado==='anulado').map(m=>String(m.id))),vivos=new Set(active().map(m=>String(m.id)));
 const quitados=core2.vigentes(data.registros).filter(x=>anulados.has(x.asientoId)).map(x=>x.estado==='requiere_revision'?core2.resuelveRevision(x,'descartar',{ahora:today}):core2.deshacer(x,{ahora:today,motivo:'movimiento_eliminado'})).filter(x=>x.registro);
 if(quitados.length){data.registros=[...data.registros,...quitados.map(x=>({...x.registro,motivo:'movimiento_eliminado'}))];data.auditoria=[...data.auditoria,...quitados.map(x=>x.auditoria)];store.guardar(data);}
 const cubierto=h=>core2.vigentes(data.registros).some(x=>x.recurrenteId===h.recurrenteId&&x.periodo===h.periodo&&x.asientoId!==h.asientoId&&String(x.estado).startsWith('pagado'));
 // De una en una: con dos gastos restaurados del mismo período, el segundo ya lo encuentra cubierto.
 const vuelven=data.registros.filter(x=>x.motivo==='movimiento_eliminado'&&vivos.has(x.asientoId)).filter(x=>{if(cubierto(x))return false;data.registros=data.registros.filter(y=>y!==x);return true;});
 if(vuelven.length){data.auditoria=[...data.auditoria,...vuelven.map(x=>({version:x.version,en:today,tipo:'restaurar',recurrenteId:x.recurrenteId,periodo:x.periodo,asientoId:x.asientoId,accion:'restaurar',motivo:'movimiento_restaurado'}))];store.guardar(data);}
 const r=core2.concilia({recurrentes:defs,asientos,registros:data.registros,hoy:today,ahora:today});
 if(r.nuevos.length){data.registros=[...data.registros,...r.nuevos];data.auditoria=[...data.auditoria,...r.auditoria];store.guardar(data);}
 const vig=core2.vigentes(data.registros);
 const resumen=new Map(),proximo=new Map(),ultimo=new Map();
 for(const d of defs){
  const est=r.estados.filter(e=>e.recurrenteId===d.id);
  const rel=est.find(e=>e.estado==='requiere_revision')||est.find(e=>e.estado==='esperando_asiento'||e.estado==='vencido_sin_asiento')||est.filter(e=>e.fecha<=today).slice(-1)[0]||est[0]||{estado:d.pausado?'pausado':'programado'};
  resumen.set(d.id,{...rel,registro:rel.registro||vig.find(x=>x.recurrenteId===d.id&&x.estado==='requiere_revision')});
  const px=core2.proximoVencimiento(d,today);if(px)proximo.set(d.id,px);
  const ul=core2.ultimoEmparejamiento(data.registros,d.id);if(ul)ultimo.set(d.id,ul);
 }
 return {data,defs,resumen,proximo,ultimo,vig};
}
function recurAvisos(items){
 if(!isLive)return {};
 const cola=recurCola(),ids=new Set(cola.pendientes().map(e=>e.cuerpo.recurrenteId));
 return {enVivo:true,comparte:canSaveRecurring(),cola:cola.lista(),enEspera:new Set(items.filter(x=>x.nubeId&&ids.has(x.nubeId)).map(x=>x.id)),soloAqui:new Set(recurNube.soloAqui(items,recurPlanes(),cola))};
}
function renderRecurrentes(){
 const c=recurCompute();
 return `<main class="page" id="main" data-v3526-page="recurrentes">${routeHead('Pagos recurrentes','Alquiler, servicios y suscripciones')}<div class="recur-body"><div data-au-recurrentes></div>${recurUi.htmlPantalla({items:c.data.items,resumen:c.resumen,proximo:c.proximo,ultimo:c.ultimo,fmt:recurFmt,puedeEscribir:canManageRecur(),hoy:today,...recurAvisos(c.data.items)})}</div></main>`;
}
function modalRecurForm(){const f=state.recurForm||recurUi.formularioVacio(today);const cuentas=accounts().filter(a=>a.estado!=='eliminada').map(a=>({id:a.id,nombre:a.nombre}));return modalFrame(f.id?'Editar pago recurrente':'Nuevo pago recurrente',recurUi.htmlFormulario(f,{cuentas,errores:state.recurErrors||[]}))}
function modalRecurDetail(){
 const c=recurCompute();const d=c.defs?.find(x=>x.id===state.recurId);
 if(!d)return modalFrame('Pago recurrente','<div class="empty">Este pago ya no existe.</div>');
 const hist=(c.vig||[]).filter(r=>r.recurrenteId===d.id&&(r.estado==='pagado_automatico'||r.estado==='pagado_manual')).sort((a,b)=>String(b.fechaEsperada).localeCompare(String(a.fechaEsperada))).slice(0,6);
 return modalFrame(d.nombre,recurUi.htmlDetalle(d,{actual:c.resumen.get(d.id),proximo:c.proximo.get(d.id),historial:hist,cuentaNombre:d.cuentaId?account(d.cuentaId)?.nombre:''},{fmt:recurFmt,puedeEscribir:canManageRecur()}));
}
function modalRecurDelete(){const d=recurStore().leer().items.find(x=>x.id===state.recurId);return modalFrame('Eliminar pago recurrente',`<div class="notice warning">Se quita «${esc(d?.nombre||'este pago')}» de la lista. Los movimientos del libro no se tocan.</div><div class="btn-pair"><button class="secondary-btn" type="button" data-do="recur-open" data-id="${esc(state.recurId||'')}">Volver</button><button class="danger-btn" type="button" data-do="recur-delete-save">Eliminar</button></div>`)}
function recurSnapshotForm(){const f={...(state.recurForm||recurUi.formularioVacio(today))};document.querySelectorAll('.sheet [data-f]').forEach(el=>{f[el.dataset.f]=el.value});state.recurForm=f;return f}
function handleRecur(action,btn){
 const core2=recurCore();const store=recurStore();
 if(!canManageRecur()&&!['recur-open'].includes(action)){note('Su cuenta puede consultar, no cambiar pagos recurrentes.');return}
 if(action==='recur-new'){state.recurForm=recurUi.formularioVacio(today);state.recurErrors=[];openModal('recur-form');return}
 if(action==='recur-open'){state.recurId=btn.dataset.id;openModal('recur-detail');return}
 if(action==='recur-edit'){const d=store.leer().items.find(x=>x.id===btn.dataset.id);if(!d)return;state.recurForm=recurUi.formularioDesdeDef(d,today);state.recurFormDia=today;state.recurFormAntes=JSON.stringify(state.recurForm);state.recurErrors=[];openModal('recur-form');return}
 if(action==='recur-modo'){const f=recurSnapshotForm();f.modoMonto=btn.dataset.modo;state.recurForm=f;render({modalOnly:true});return}
 if(action==='recur-save'){
  const f=recurSnapshotForm();const base=store.leer().items.find(x=>x.id===f.id)||{};
  // El libro se relee con el formulario abierto: lo escrito sobre un pago que ya cambió no se guarda encima, ni uno quitado renace.
  if(f.id&&(!base.id||JSON.stringify(recurUi.formularioDesdeDef(base,state.recurFormDia||today))!==state.recurFormAntes)){state.recurErrors=['Este pago cambió o se quitó en otro teléfono. No se guardó: cierre y ábralo otra vez.'];render({modalOnly:true});return}
  const res=recurCambia(requestId(),s=>recurUi.guardaDefinicion(s,recurUi.defDesdeCampos(f,{...base,id:f.id}),core2.normalizaRecurrente));
  if(res.error){state.recurErrors=Array.isArray(res.error)?res.error:[res.error];render({modalOnly:true});return}
  state.recurForm=null;state.recurErrors=[];closeModal();render();recurAvisa(res,f.id?'Cambios guardados.':'Pago recurrente creado.');return}
 if(action==='recur-pause'){
  const id=btn.dataset.id,pausado=store.leer().items.find(x=>x.id===id)?.pausado!==true,res=recurCambia(requestId(),s=>recurUi.pausaDefinicion(s,id,pausado));
  if(res.error){note(res.error,'error');return}
  render();openModal('recur-detail');recurAvisa(res,pausado?'Pago recurrente en pausa.':'Pago recurrente reanudado.');return}
 if(action==='recur-retry'){recurCola().reabre(btn.dataset.id);render();recurAvisa({enviar:true,rid:btn.dataset.id},'Cambios guardados.').then(()=>render());return}
 if(action==='recur-drop'){recurCola().quita(btn.dataset.id);render();note('Cambio descartado.');return}
 if(action==='recur-delete'){state.recurId=btn.dataset.id;openModal('recur-delete');return}
 if(action==='recur-delete-save'){
  const res=recurCambia(requestId(),s=>recurUi.quitaDefinicion(s,state.recurId));
  if(res.error){note(res.error,'error');return}
  closeModal();render();recurAvisa(res,isLive&&!res.enviar?'Eliminado: solo estaba en este teléfono.':'Pago recurrente eliminado.');return}
 if(action==='recur-undo'||action==='recur-approve'||action==='recur-discard'){
  const data=store.leer();const reg=data.registros.find(r=>r.id===btn.dataset.id);if(!reg)return;
  const out=action==='recur-undo'?core2.deshacer(reg,{ahora:today}):core2.resuelveRevision(reg,action==='recur-approve'?'aprobar':'descartar',{ahora:today});
  if(out.error){note(out.error);return}
  data.registros=[...data.registros,out.registro];data.auditoria=[...data.auditoria,out.auditoria];store.guardar(data);render();openModal('recur-detail');
  note(action==='recur-undo'?'Pago automático deshecho.':action==='recur-approve'?'Marcado como pagado.':'Movimiento descartado.');return}
}
// ---- «Conciliar con una lista»: el dueño escribe o dicta qué pagó, qué falta y cuánto tiene; la pantalla propone y él aplica.
// Usa commitAction (la misma de Registrar, Compromisos y Cuadrar), la confirmación de Bancos, Pagos recurrentes y `pwaFinancePendientes`.
function renderConciliar(){return `<main class="page" id="main" data-v3526-page="conciliar">${routeHead('Conciliar con una lista','Diga qué pagó, qué falta y cuánto tiene')}<div id="conciliarHost"></div></main>`}
const conciliarUid=()=>isLive?(window.DcarelaFirebase?.getCurrentUser?.()?.uid||''):'demo';
function conciliarContexto(){
 const {summary,allRows}=debtCatalog(),gastos=entryCats().filter(c=>c.tipo==='gasto'),recurrentes=recurStore().leer().items;
 // El plan que ya sale en «Pagos recurrentes» no se ofrece otra vez como compromiso recurrente.
 const compromisos=[...allRows,...(summary.review||[])].map(x=>{const k=conDatos.compromisoDe(x,debtDisplayInfo(x).amount,linkPayloadForItem(x));return x.recurringId&&recurrentes.some(r=>r.nubeId===String(x.recurringId))?{...k,recurrente:false}:k});
 const movs=active().map(conDatos.movimientoDe).filter(m=>m.fecha),hoy=core.businessDay(new Date());
 return {hoy,demo:!isLive,
  puede:{rama:canWriteBranch(),servidor:canWriteOnServer()&&!state.copyAt,bancos:canUseBancos()&&!state.copyAt,recurrentes:canManageRecur(),anular:isLive&&canCancelMovement(state.business)},
  cuentas:conDatos.cuentasDe(accounts().filter(a=>a.estado!=='eliminada'),rows(),core.effectiveAccountBalance),
  compromisos,ocultos:canUsePend()?conDatos.recibosOcultos({costObligations:sinLineaApagada(state.data?.costObligations),commitments:sinLineaApagada(state.data?.commitments)},compromisos):[],
  movimientos:movs,desde:state.historyLoaded?'':movs.reduce((m,x)=>x.fecha<m?x.fecha:m,hoy),
  anulados:rows().filter(m=>!core.isActiveMovement(m)).map(m=>String(m.id)),
  recurrentes:recurrentes.map(conDatos.recurrenteDe),
  categorias:gastos.map(c=>({id:c.id,nombre:c.nombre})),categoriaOtros:gastos.find(c=>/otro/i.test(c.nombre||''))?.id||gastos[0]?.id||'',
  categoriaDe:t=>window.DcarelaCategoryLinker?.resolveClientExpenseCategory?.({categoria_id:'',descripcion:t},gastos)?.categoria_id||'',
  coincide:(item,t)=>typeof money.matchesCommitmentKeywords==='function'?money.matchesCommitmentKeywords(item,t):null};
}
// Trae el libro de nuevo o falla: `load` avisa del error pero no lo lanza, y aquí no se puede guardar sobre datos viejos.
async function conciliarRecarga(){
 for(let i=0;i<2;i++){const antes=state.data;await load({silent:true});if(state.data&&state.data!==antes&&!state.error&&!state.copyAt&&!state.financeChecking)return}
 throw new Error('No se pudo leer el libro.');
}
function conciliarCuadre(paso){
 const a=account(paso.cuentaId);if(!a)throw conDatos.rechazo('Esa cuenta ya no está disponible.');
 const saldo=accountBalance(a),seen=a.reconciled_at;
 if(isLive&&saldo!==paso.esperado)throw conDatos.rechazo('El saldo de la cuenta cambió desde que usted lo vio. Revíselo y aplique otra vez.');
 return {via:'libro',accion:'fin.account.reconcile',entidad:a.id,datos:{cuentaId:a.id,saldoAntesCentavos:saldo,cuadreVisto:seen?new Date(seen.toDate?seen.toDate():seen).toISOString():'',saldoVisto:a.saldo_actual_centavos??null,saldoObjetivoCentavos:paso.objetivo,motivo:paso.motivo.slice(0,240),gastoNoDocumentado:false,requestId:paso.rid}};
}
// Cambia, envía y dice la verdad: guardado, en espera o rechazado (y entonces este teléfono vuelve a como estaba).
async function conciliarRecurrente(rid,fn,opciones){
 const r=recurCambia(rid,fn,opciones);
 if(r.error)throw conDatos.rechazo(String(r.error));
 if(!isLive)return r.res;
 await recurEnvia();
 const cola=recurCola(),q=recurNube.estadoDe(cola,rid);
 if(q.estado==='rechazado'){if(r.enviar&&r.res.deshacer)conDatos.deshaceRecurrente(r.res.deshacer,{store:recurStore()});cola.quita(rid);throw conDatos.rechazo(q.error)}
 if(r.enviar&&q.estado==='descartado')throw new Error('No se pudo confirmar si se guardó.');
 return q.estado==='espera'?{...r.res,enEspera:true}:r.res;
}
async function conciliarEnvia(paso){
 if(paso.via==='recurrente'){if(!canManageRecur())throw conDatos.rechazo('Su cuenta puede consultar, no cambiar pagos recurrentes.');return conciliarRecurrente(paso.rid,s=>conDatos.aplicaRecurrente(paso,{store:s,normaliza:recurCore().normalizaRecurrente}))}
 if(paso.via==='banco'){const r=await window.DcarelaFirebase.assistantRequest(cuerpoBanco.confirma(paso.datos));if(!r||r.ok===false)throw new Error('No se pudo confirmar si se guardó.');return {ok:true,...(r.ledgerId?{id:String(r.ledgerId)}:{})}}
 if(paso.via==='pendientes'){if(!canUsePend())throw conDatos.rechazo('Esto ya no está disponible desde el teléfono.');return conDatos.enviaPendientes(paso,pendientesServidor)}
 if(paso.via==='compromiso_quitar'){
  const {summary,allRows}=debtCatalog(),item=[...allRows,...summary.review].find(x=>String(x.id)===paso.id);
  if(!item)return {ok:true}; // ya no está activo: no hay nada que repetir
  const r=await commitCommitmentDeletion(item,paso.motivo,paso.rid);return r?.preview?{ensayo:true}:{ok:true};
 }
 const r=await commitAction(paso.accion,state.business,paso.entidad,paso.datos);
 if(r?.preview)return {ensayo:true};
 const id=String(r?.id||paso.entidad);
 if(paso.accion==='fin.movement.create')rememberAccount('gasto',paso.datos.cuentaId);
 return {ok:true,id,deshacer:['fin.movement.create','fin.transfer.create'].includes(paso.accion)?{tipo:'movimiento',id}:paso.accion==='cost.obligation.upsert'?{tipo:'pendiente',id}:null};
}
async function conciliarDeshace(info,rid){
 if(info.tipo==='recurrente')return conciliarRecurrente(rid,s=>conDatos.deshaceRecurrente(info,{store:s}),{deshace:true});
 if(info.tipo==='cierre')return conDatos.sueltaCierre(info.id,pendientesServidor);
 if(info.tipo==='pendiente'){await commitCommitmentDeletion({source:'factura',legacyId:info.id},'Deshecho desde «Conciliar con una lista»',rid);return {ok:true}}
 await commitAction('fin.movement.cancel',state.business,info.id,{motivo:'Deshecho desde «Conciliar con una lista»',requestId:rid});return {ok:true};
}
// Como Bancos e Inventario: un solo nodo vivo que los repintados vuelven a colocar; se suelta al salir o si cambia el usuario o la sucursal.
let conciliarVivo=null,conciliarDe='',conciliarCtrl=null;
window.addEventListener('dcarela:finanzas-rendered',()=>{
 const host=state.route==='conciliar'?document.getElementById('conciliarHost'):null;
 if(state.route!=='conciliar'&&conciliarVivo&&!conciliarCtrl?.estado.ocupado){conciliarCtrl?.limpia?.();conciliarVivo=null;conciliarCtrl=null}
 if(!host)return;
 const de=`${state.business}:${conciliarUid()}`;
 if(conciliarVivo&&conciliarDe===de){if(conciliarVivo!==host)host.replaceWith(conciliarVivo);if(!conciliarCtrl.estado.ocupado)conciliarCtrl.pinta();return}
 conciliarCtrl?.limpia?.();conciliarVivo=host;conciliarDe=de;
 const almacen=(()=>{try{return window.localStorage}catch{return null}})();
 conciliarCtrl=montaConciliar(host,{contexto:conciliarContexto,recarga:conciliarRecarga,envia:conciliarEnvia,deshace:conciliarDeshace,estadoEnvio:rid=>recurNube.estadoDe(recurCola(),rid).estado,preparaCuadre:conciliarCuadre,
  leeBanco:canUseBancos()?async()=>conDatos.bancoDe(await window.DcarelaFirebase.assistantRequest(cuerpoBanco.lista())):null,
  leePendientes:async()=>canUsePend()?conDatos.pendientesDe(await pendientesServidor('estado')):{estado:'no'},
  almacen,clave:`dcarela-conciliar-v1:${isLive?'live':'demo'}:${de}`,nuevoId:requestId,enLinea:()=>navigator.onLine!==false,ultimaCuenta:()=>lastAccount('gasto')});
});
// Los cierres activos y las cuotas por preguntar solo los sabe el servidor. La hoja abre sin esperarlos.
async function leeUsados(q){
 let pend;
 try{pend=conDatos.pendientesDe(await pendientesServidor('estado'))}catch{pend={estado:'error'}}
 if(state.cuota!==q)return;
 state.cuota.pend=pend;
 // Solo se repinta si está a la vista la lista de gastos: así no se pisa lo que se está escribiendo.
 if(state.modal==='cuota'&&q.form?.modo==='existente')render({modalOnly:true});
}
// ---------------- «Quitar aviso» (quitar-aviso.js) ----------------
const qaOcultos=()=>quitarAviso.ocultos(()=>window.localStorage,isLive?'live':'demo',state.business,window.DcarelaFirebase?.getCurrentUser?.()?.uid||'');
const qaHuella=x=>quitarAviso.huella(x.id,x.due,debtDisplayInfo(x).amount);
// Solo las tarjetas se quedan sin botón. Lo que no tiene forma de cierre (saldo de un suplidor, compromiso sin cuota) se trata como deuda.
const qaTipo=x=>x.source==='tarjeta'||x.raw?.cuenta_tarjeta_id||x.raw?.tarjeta_cuenta_id?'':yaPague.tipoDeCierre(x,state.data?.commitments||[])?.tipo||'deuda';
// Fuera de «Próximos pagos»: ocultado aquí, o con la fecha nueva del plan esperando llegar al servidor.
function sinAviso(x){return qaOcultos().tiene(qaHuella(x))||(isLive&&x.source==='planificado'&&quitarAviso.yaEnCamino(recurCola().lista(),yaPague.idPlanDe(x),String(x.due)))}
// `enLista`: en el Resumen todas; en Pagos, las vencidas y del mes, más cualquiera que esté oculta.
function botonQuitar(x,enLista=true){
 if(!qaTipo(x))return '';
 const oculto=qaOcultos().tiene(qaHuella(x));
 return enLista||oculto?`<div class="quitar-fila">${quitarAviso.boton(x.id,x.name,oculto,esc)}</div>`:'';
}
function abreQuitar(id){
 if(state.ypEnviando){note('Espere: se está guardando el pago anterior.');return}
 if(ypGuardado()?.lee()[id]){note('Quedó un pago a medias de este compromiso: continúelo o descártelo en el Resumen.');return}
 const item=cuotaItem(id),tipo=item&&qaTipo(item);if(!tipo){note('Ese compromiso ya no está activo. Actualiza el libro.');return}
 const q={id,negocio:state.business,nombre:item.name,vence:String(item.due||''),huella:qaHuella(item),esPlan:tipo==='plan',modo:'local',fecha:'',minima:'',error:''};
 const plan=q.esPlan&&ypPuede().plan?recurPlanes().find(p=>String(p.id||p.recurrenteId)===yaPague.idPlanDe(item)):null;
 if(plan){
  const actual=String(plan.proximaFecha||plan.proxima_fecha||q.vence).slice(0,10),desde=actual>today?actual:today;
  // El plan tal como se ve al abrir: si otro lo cambia antes de guardar, el servidor rechaza en vez de pisarlo.
  Object.assign(q,{modo:'plan',plan,actual,saltados:quitarAviso.vencidosSaltados(plan,actual,today,yaPague.siguienteFecha),planId:String(plan.id||plan.recurrenteId),minima:new Date(Date.parse(desde+'T12:00:00Z')+864e5).toISOString().slice(0,10),fecha:quitarAviso.proximaDespues(plan,actual,today,yaPague.siguienteFecha)});
 }
 state.qa=q;openModal('quitar-aviso');
}
function modalQuitar(){const q=state.qa;return q?modalFrame('Quitar aviso',quitarAviso.hoja(q,{esc,dia:niceDayShort})):''}
function cambiaQuitar(valor){const q=state.qa;if(!q)return;q.fecha=valor;const d=document.getElementById('qa-dia');if(d)d.textContent=valor?niceDayShort(valor):'…'}
// Solo la definición del plan, por la cola de «Pagos recurrentes»: sin gasto, movimiento ni pago.
function qaEncola(q){
 if(!ypPuede().plan)throw new Error('Ahora no se puede cambiar la fecha del plan. No se guardó nada.');
 if(!q.fecha||q.fecha<q.minima||q.fecha<=today)throw new Error('La próxima fecha tiene que ser después de hoy y de la actual.');
 const cola=recurCola();
 if(cola.lista().some(e=>e.cuerpo.recurrenteId===q.planId))throw new Error('Ese pago tiene un cambio sin terminar: revíselo en «Pagos recurrentes». No se guardó.');
 const ahora=recurPlanes().find(p=>String(p.id||p.recurrenteId)===q.planId);
 if(!ahora||String(ahora.proximaFecha||ahora.proxima_fecha||q.vence).slice(0,10)!==q.actual)throw new Error('Ese pago recurrente cambió desde que lo abrió. Cierre y ábralo otra vez.');
 const rid=requestId(),datos=recurNube.avanzaPlan(q.plan,q.fecha,{rid,vence:q.actual,normaliza:recurCore().normalizaRecurrente});
 if(!cola.agrega({requestId:rid,cuerpo:{recurrenteId:q.planId,datos},nombre:q.nombre,op:'guardar',nuevo:false,reemplaza:[]}))throw new Error('No hay espacio en este teléfono para guardar el cambio. No se cambió nada.');
 return rid;
}
async function accionQuitar(action,btn){
 if(action==='qa-open'){abreQuitar(btn.dataset.id);return}
 if(action==='qa-show'){const item=cuotaItem(btn.dataset.id);if(item&&qaOcultos().muestra(qaHuella(item))){render();note('El aviso vuelve a mostrarse.')}else note('No se pudo volver a mostrar.','error');return}
 // Se suelta antes de cualquier espera: un segundo toque no encuentra nada que enviar.
 const q=state.qa;if(!q||q.negocio!==state.business)return;
 let rid='';
 try{
  if(q.modo!=='plan'){if(!qaOcultos().oculta(q.huella))throw new Error('Este teléfono no dejó guardarlo: el aviso sigue.')}
  else if(isLive)rid=qaEncola(q);
 }catch(e){q.error=e?.message||'No se pudo quitar.';render({modalOnly:true});return}
 state.qa=null;closeModal();render();
 if(q.modo!=='plan'){note('Aviso quitado de este teléfono.');return}
 if(!isLive){note('Vista previa: ningún dato fue guardado.');return}
 await recurAvisa({enviar:true,rid},`Aviso quitado. El próximo queda para el ${niceDayShort(q.fecha)}.`);
 render();
}
// ---------------- «Ya lo pagué» (ya-pague.js) ----------------
const ypPuede=()=>({medio:!isLive||(state.yp?.c.tipo==='plan'?auto.interruptor(autoDe().estado,'impuestoTransferencias')!=='no':state.yp?.pend?.medioEnPago===true&&Boolean(autoDe().estado)),pendientes:!isLive||canUsePend(),plan:!isLive||(canSaveRecurring()&&canManageRecur()&&!state.copyAt&&!state.financeChecking)});
function botonYaPague(item){
 const t=yaPague.tipoDeCierre(item,state.data?.commitments||[]),puede=ypPuede();
 if(!t||!(t.tipo==='plan'?puede.plan:puede.pendientes))return '';
 return `<div style="text-align:right"><button class="pay-btn" type="button" data-do="yp-open" data-id="${esc(item.id)}">Ya lo pagué</button></div>`;
}
// Lo detectado por correo o tarjeta llega aparte (v35-26-inbox-fiscal.js): se pone bajo su fila cuando está, sin repintar la lista.
function cobroDeFila(item){
 const t=yaPague.tipoDeCierre(item,state.data?.commitments||[]),puede=ypPuede();
 if(!t||t.tipo==='panel'||!(t.tipo==='plan'?puede.plan:puede.pendientes))return null;
 const palabras=item.raw?.palabras_clave||item.raw?.palabrasClave;
 const cobros=yaPague.cobrosDe({nombre:item.name,palabras:Array.isArray(palabras)?palabras:[],vence:String(item.due||'')},window.DcarelaInboxFiscal?.getState?.()?.data?.subscriptions||[]);
 return yaPague.propuestaDe(cobros,niceDayShort);
}
function pintaCobros(){
 const zonas=document.querySelectorAll('[data-cobro]');if(!zonas.length)return;
 const {allRows}=debtCatalog();
 for(const zona of zonas){const item=allRows.find(x=>x.id===zona.dataset.cobro),p=item&&cobroDeFila(item);
  zona.innerHTML=p?`<div class="notice" role="status">${esc(p.aviso)}<button class="secondary-btn full" type="button" data-do="yp-open" data-cobrado="1" data-id="${esc(item.id)}" style="margin-top:8px">Cerrar como pagado</button></div>`:''}
}
// `todas`: también las tarjetas, para saber si un cargo del banco ya estaba en el cuadre de la suya.
const ypCuentas=todas=>todas?accounts():state.yp?.c.tipo==='plan'?accounts().filter(a=>(a.moneda||'DOP')==='DOP'&&(a.estado||'activa')==='activa'):cuotas.cuentasPara(accounts());
const ypElegido=()=>state.yp.lista.find(x=>x.ref===state.yp.f.como);
// Lo que de verdad salió: el del cargo elegido (en pesos) o el que se escribe.
function ypReal(){const e=ypElegido();if(e&&e.moneda==='DOP')return e.monto;try{return numericCents(state.yp.f.monto)}catch{return 0}}
function ypCandidatos(banco=[]){
 const {c,pend}=state.yp;
 return yaPague.candidatos({nombre:c.nombre,palabras:c.palabras,vence:c.vence,monto:c.monto},{banco,movimientos:cuotas.pagosSueltos(rows(),today,{commitmentPayments:state.data?.commitmentPayments||[],costPayments:state.data?.costPayments||[],usados:pend?.pagosUsados,porPreguntar:pend?.porPreguntar})});
}
// Un envío a la vez, y lo que quedó a medias (o sin respuesta) se retoma con los mismos envíos aunque se cierre la hoja.
// Lo que quedó a medias en memoria es de un usuario y un negocio: al cambiar cualquiera de los dos, se vacía.
const ypAMedias=new Map();
let ypDuenio='';
const ypMemoria=()=>{const duenio=`${ypUsuario()}:${state.business}`;if(duenio!==ypDuenio){ypAMedias.clear();ypDuenio=duenio}return ypAMedias};
const ypCategorias=()=>(state.data?.categories||[]).filter(c=>c.tipo==='gasto'&&c.activa!==false&&(c.estado||'activa')==='activa');
function abreYaPague(id,propuesta={}){
 if(state.ypEnviando){note('Espere: se está guardando el pago anterior.');return}
 const pendiente=ypMemoria().get(id);
 if(pendiente&&!pendiente.retomado){state.yp=pendiente;openModal('ya-pague');return}
 if(pendiente||ypGuardado()?.lee()[id]){note('Quedó un pago a medias de este compromiso: continúelo o descártelo en el Resumen.');return}
 const item=cuotaItem(id);if(!item){note('Ese compromiso ya no está activo. Actualiza el libro.');return}
 const visto=yaPague.tipoDeCierre({...item,raw:{...item.raw}},state.data?.commitments||[]);if(!visto){note('Ese compromiso no se cierra desde aquí.');return}
 const monto=visto.tipo==='cuota'?cuotas.cuotaDe(visto.item):visto.tipo==='recibo'?visto.recibo.saldo:debtDisplayInfo(item).amount;
 const nombre=item.name,vence=String(visto.tipo==='cuota'?cuotas.venceDe(visto.item):item.due||''),palabras=visto.item?.raw?.palabras_clave||visto.item?.raw?.palabrasClave;
 const c={...visto,nombre,vence,monto,palabras:Array.isArray(palabras)?palabras:[]};
 // La fecha del plan al empezar: si después es otra, alguien más lo pasó.
 if(c.tipo==='plan'){const plan=recurPlanes().find(p=>String(p.id||p.recurrenteId)===yaPague.idPlanDe(c.item));c.antes=String(plan?.proximaFecha||plan?.proxima_fecha||'').slice(0,10)}
 const fecha=propuesta.fecha||today;
 state.yp={id,ids:[],categorias:ypCategorias(),c,lista:[],pend:null,mirando:false,hechos:0,envios:null,firma:'',error:'',duplicado:false,aviso:propuesta.aviso||'',
  f:{como:'',enCuadre:'',medio:'',monto:propuesta.monto??(Number.isSafeInteger(monto)&&monto>0?(monto/100).toFixed(2):''),cuentaId:'',categoriaId:item.raw?.categoriaId||item.raw?.categoria_id||'',fecha,cuentaComoGasto:true,acepta:false,confirmaDuplicado:false,
   proxima:c.tipo==='plan'?yaPague.siguienteFecha(item.raw||{},vence):''}};
 const cuentas=ypCuentas();state.yp.f.cuentaId=cuentas.some(a=>a.id===lastAccount('gasto'))?lastAccount('gasto'):cuentas[0]?.id||'';
 state.yp.lista=ypCandidatos();state.yp.f.como=ypPropuesta(state.yp.lista);
 openModal('ya-pague');
 void ypMira(state.yp);
}
// Solo se deja marcado lo inequívoco: un único candidato con el mismo comercio y monto parecido.
const ypPropuesta=l=>{const seguros=l.filter(x=>x.comercio&&x.parecido);return seguros.length===1?seguros[0].ref:''};
// Cargos por confirmar de Bancos y cierres ya hechos: solo el servidor los sabe. La hoja abre sin esperarlos.
async function ypMira(q){
 if(!isLive)return;
 q.mirando=canUseBancos();let banco=[];
 try{if(canUsePend())q.pend=conDatos.pendientesDe(await pendientesServidor('estado'))}catch{q.pend=null}
 try{if(canUseBancos())banco=conDatos.bancoDe(await window.DcarelaFirebase.assistantRequest(cuerpoBanco.lista())).pendientes}catch{q.aviso='No se pudo mirar Bancos: si el cargo está allí por confirmar, confírmelo antes de cerrar.'}
 if(state.yp!==q)return;
 q.mirando=false;q.lista=ypCandidatos(banco);q.f.como||=ypPropuesta(q.lista);
 // No se repinta mientras se escribe.
 if(state.modal==='ya-pague'&&!isEditingField())render({modalOnly:true});
}
function modalYaPague(){
 const q=state.yp;if(!q||q.retomado)return '';
 return modalFrame('Ya lo pagué',yaPague.html(q.c,q.f,{cuentas:ypCuentas(),todas:ypCuentas(true),categorias:q.categorias,incierto:q.incierto,lista:q.lista,mirando:q.mirando,aviso:q.aviso,esc,dinero:c=>moneyText(c,'DOP'),dia:niceDayShort,real:ypReal(),hechos:q.hechos,ocupado:state.busy,error:q.error,duplicado:q.duplicado,medios:ypPuede().medio?auto.MEDIOS:null,cargo:ypCargo()})+yaPague.htmlPregunta(q,q.id,{esc,dinero:c=>moneyText(c,'DOP'),dia:niceDayShort}));
}
const ypCargo=()=>{const q=state.yp;return cargoHtml('gasto',q.f.medio,account(q.f.cuentaId),null,ypReal(),q.f.fecha,q.c.nombre)};
function cambiaYaPague(name,target,pinta){
 const q=state.yp;if(!q||q.hechos||q.incierto)return;
 const k=name.slice(3);q.f[k]=target.type==='checkbox'?target.checked:target.value;q.pregunta=null;
 if(k==='como'){q.error='';q.f.acepta=false;q.f.enCuadre='';
  // Con «ya está incluido» la fecha no puede pasar del cuadre de la cuenta.
  if(q.f.como==='incluido'){const conCuadre=ypCuentas().filter(a=>cuotas.cuadreDe(a));if(!conCuadre.some(a=>a.id===q.f.cuentaId))q.f.cuentaId=conCuadre[0]?.id||''}}
 if(q.f.como==='incluido'&&(k==='como'||k==='cuentaId')){const cuadre=yaPague.diaRD(cuotas.cuadreDe(account(q.f.cuentaId)));if(cuadre&&q.f.fecha>cuadre)q.f.fecha=q.c.vence&&q.c.vence<cuadre?q.c.vence:cuadre}
 if(k==='monto'){q.f.acepta=false;const zona=document.getElementById('yp-diferencia');if(zona)zona.innerHTML=yaPague.htmlDiferencia(q.c,q.f,{real:ypReal(),dinero:c=>moneyText(c,'DOP')});const cargo=document.getElementById('yp-cargo');if(cargo)cargo.innerHTML=ypCargo()}
 if(pinta&&['como','cuentaId','medio','fecha'].includes(k))render({modalOnly:true});
}
// `definitivo`: seguro que no quedó nada guardado. Sin eso, sin respuesta o con un 5xx, no se sabe.
const ypNada=m=>Object.assign(new Error(m),{definitivo:true});
const ypDudoso=e=>!e?.definitivo&&(!e?.status||e.status>=500)&&!(e?.status===503&&['ocupado','migration_in_progress'].includes(e.code));
// Plazo solo para los envíos de «Ya lo pagué». Vencido cuenta como respuesta perdida (sin `status`): puede haber guardado.
const YP_LIMITE_MS=30000;
function ypALimite(envio){let reloj;return Promise.race([envio,new Promise((_,falla)=>{reloj=setTimeout(()=>falla(new Error('No hubo respuesta a tiempo.')),YP_LIMITE_MS)})]).finally(()=>clearTimeout(reloj))}
async function ypEnvia(paso){
 if(paso.via==='pendientes'){const r=await ypALimite(pendientesServidor(paso.operacion,paso.campos,state.business));if(!r.guardado)throw ypNada('Solo fue una prueba: todavía no se guarda desde el teléfono. No se guardó nada.');return}
 if(paso.via==='banco'){
  try{const r=await ypALimite(window.DcarelaFirebase.assistantRequest(cuerpoBanco.confirma(paso.datos)));if(r?.ensayo)throw ypNada('Solo se ensayó: no se guardó nada.');if(!r||r.ok===false)throw new Error('No se pudo confirmar si se guardó.')}
  // Si la respuesta se perdió, se relee antes de dar error.
  catch(err){const l=await ypALimite(window.DcarelaFirebase.assistantRequest(cuerpoBanco.lista())).catch(()=>null);
   if(!l?.confirmados?.some(m=>m.id===paso.datos.id&&(paso.datos.modo!=='registrar'||m.ledger_id)))throw err}
  return}
 if(paso.via==='movimiento'){const r=await ypALimite(commitAction('fin.movement.create',state.business,paso.datos.requestId,paso.datos));if(r?.preview)throw ypNada('No se guardó.');rememberAccount('gasto',paso.datos.cuentaId);return}
 await ypALimite(commitAction('cost.recurring.upsert',state.business,paso.planId,paso.datos));
}
// Todo se comprueba y se prepara ANTES del primer envío: que no quede un gasto guardado con el plan sin poder pasar.
function ypPrepara(q,planes){
 for(const paso of q.envios.slice(q.hechos)){
  if(paso.via==='banco'&&!canUseBancos())throw new Error('Bancos no está disponible desde este teléfono. No se guardó.');
  if(paso.via==='pendientes'&&!canUsePend())throw new Error('Esto todavía no está disponible desde el teléfono. No se guardó.');
  if(paso.via!=='plan'||paso.datos)continue;
  const plan=planes.find(p=>String(p.id||p.recurrenteId)===paso.planId);if(!plan)throw new Error('Ese pago recurrente ya no está. Actualice el libro.');
  paso.datos=recurNube.avanzaPlan(plan,paso.proximaFecha,{rid:paso.operacionId,vence:q.c.vence,normaliza:recurCore().normalizaRecurrente});
  // Solo si el servidor lo anuncia: deja ese asiento como usado, para que no pague además otra cuota.
  const periodo=paso.movimientoId&&!canRegister()&&autoDe().estado?.recurrente_acepta_pago===true?yaPague.periodoDe(paso.datos.definicion,q.c.vence,recurCore()):'';
  if(periodo)paso.datos={...paso.datos,pago:{movimientoId:paso.movimientoId,periodo}};
 }
}
const ypUsuario=()=>window.DcarelaFirebase?.getCurrentUser?.()?.uid||'';
const ypGuardado=()=>{try{return isLive&&ypUsuario()?yaPague.medias(window.localStorage,ypUsuario(),state.business):null}catch{return null}};
const ypOlvida=uid=>{ypAMedias.clear();ypDuenio='';try{yaPague.olvidaMedias(window.localStorage,uid)}catch{}};
// Lo que quedó a medias y se guardó en el teléfono. Nunca se reenvía solo: se continúa o se descarta con un toque.
function ypTarjeta(){
 return Object.values(ypGuardado()?.lee()||{}).map(r=>{
  const hechos=r.envios.slice(0,r.hechos).map(ypNombre),faltan=r.envios.slice(r.hechos).map(ypNombre);
  return `<div class="card" style="position:relative;z-index:1;margin-top:10px;padding:12px"><div class="notice warning" role="status"><b>Quedó un pago a medias: «${esc(r.nombre)}»</b><br>${hechos.length?`Ya quedó guardado: ${hechos.join(', ')}. `:''}Falta confirmar: ${faltan.join(', ')}.<br><small>Descartar no deshace lo que ya se haya guardado: revíselo en el libro.</small></div>${r.pregunta?yaPague.htmlPregunta(r,r.id,{esc,dinero:c=>moneyText(c,'DOP'),dia:niceDayShort}):''}<div class="btn-pair" style="margin-top:8px"><button class="secondary-btn" type="button" data-do="yp-continua" data-id="${esc(r.id)}">Continuar</button><button class="secondary-btn" type="button" data-do="yp-descarta" data-id="${esc(r.id)}">Descartar</button></div></div>`}).join('');
}
async function ypRetoma(action,id){
 if(state.ypEnviando)return;
 const guardado=ypGuardado(),abierta=state.yp?.id===id&&state.modal==='ya-pague'?state.yp:null,r=guardado?.lee()[id];
 if(!r&&!abierta)return;
 if(action==='yp-descarta'){
  const enElAire=yaPague.vuelos(window.localStorage,ypUsuario(),state.business).de(id,r.vence).length;
  guardado.quita(id);ypMemoria().delete(id);note(`Descartado. ${enElAire?'El envío que no contestó todavía puede llegar: revise el libro antes de anotarlo de otra forma. ':''}Esto no deshace lo que ya se haya guardado: revíselo en el libro.`);render();return}
 const q=abierta||ypMemoria().get(id)||yaPague.retoma(r);
 if(action!=='yp-continua')yaPague.responde(q,action==='yp-es-ese');
 state.yp=q;await accionYaPague('yp-save');render();
}
// El libro y los planes tal como están ahora en el servidor. Sin poder leerlos no se envía nada.
async function ypLibro(q,negocio){
 const sinLibro=()=>ypNada(`No se pudo leer el libro: no se envió nada${q.incierto?' esta vez (el envío anterior puede haber entrado)':''}. Reintente con conexión.`);
 if(state.copyAt||state.financeChecking)throw sinLibro();
 const fechas=q.envios.slice(q.hechos).map(p=>yaPague.gastoDe(p)?.fecha).filter(Boolean).sort();
 // Los gastos anteriores al cuadre no dejan evento: la colección manda sobre el diario. Sin `complete`, que la entrada de la nube no admite
 // (pide `limit`); así el servidor corta en 1000 y, si llegan tantas, puede faltar alguna: no se envía nada.
 // `fresh`: una lectura nueva, sin unirse a una que ya iba en camino y que puede no traer el último gasto.
 try{const [d,filas]=await Promise.all([loadFinance(negocio,fechas.length?{historyFrom:new Date(Date.parse(fechas[0]+'T00:00:00Z')-3*864e5).toISOString()}:{}),window.DcarelaFirebase.getCollection('fin_movements',[['business_id','==',negocio]],{fresh:true})]);
  if(filas.length<1000)return {movimientos:[...new Map([...d.movements,...filas].map(m=>[m.id,m])).values()],planes:d.costRecurrents}}
 catch{throw sinLibro()}
 // Reintentar no sirve: el libro ya no cabe en lo que se puede revisar desde aquí.
 throw ypNada(`El libro pasa del límite que se puede revisar desde el teléfono: no se envió nada${q.incierto?' esta vez (el envío anterior puede haber entrado)':''}. Revise el libro y regístrelo en Más → «Conciliar con una lista».`);
}
// Compara lo que falta con el libro y los planes: da por pasado el plan, cierra si cambió por otro lado o pregunta por un gasto igual.
async function ypRevisa(q,negocio){
 const libro=await ypLibro(q,negocio),esta=g=>libro.movimientos.some(m=>m.id===g.id);
 const siguiente=()=>q.envios[q.hechos]&&yaPague.gastoDe(q.envios[q.hechos]);
 // Lo propio que ya figura en el libro no se pregunta: se repite con su identificador y el servidor no lo duplica.
 if(q.envios.some(p=>{const g=yaPague.gastoDe(p);return g&&libro.movimientos.some(m=>m.id===g.id&&yaPague.cerrado(m))}))return {libro,cerrar:`El gasto de «${q.c.nombre}» que se guardó figura anulado: no se envió nada más. Revise el libro.`};
 const i=q.envios.findIndex(p=>p.via==='plan'),paso=q.envios[i];
 if(paso&&q.hechos<=i){
  const plan=libro.planes.find(p=>String(p.id||p.recurrenteId)===paso.planId),actual=String(plan?.proximaFecha||plan?.proxima_fecha||'').slice(0,10);
  if(plan&&actual===paso.proximaFecha&&q.hechos===i)q.hechos=q.envios.length;   // el plan sí había pasado y solo faltó la respuesta
  else if(plan&&actual!==paso.antes)return {libro,cerrar:`El pago recurrente «${q.c.nombre}» ya cambió (quizá desde otro teléfono): no se tocó. ${q.hechos||siguiente()&&esta(siguiente())?'El gasto que ya se guardó se queda en el libro.':'El gasto no se guardó: revise el libro antes de anotarlo.'}`};
 }
 const g=siguiente(),igual=g&&!esta(g)&&!q.f.confirmaDuplicado&&yaPague.gastoIgual(libro.movimientos,g,q.rechazados);
 q.pregunta=igual?{id:igual.id,nombre:String(igual.descripcion||'Gasto').slice(0,80),fecha:String(igual.fecha).slice(0,10),monto:g.montoCentavos}:null;
 return {libro};
}
const ypNombre=p=>p.via==='plan'?'pasar el plan al próximo pago':p.via==='banco'?(p.datos.modo==='registrar'?'el gasto del cargo del banco':'marcar el aviso en Bancos'):p.operacion?.startsWith('cierra')?'cerrar el pendiente':'el gasto';
async function accionYaPague(action,btn){
 if(/^yp-(continua|descarta|es-ese|es-otro)$/.test(action)){await ypRetoma(action,btn.dataset.id);return}
 if(action==='yp-open'){const item=btn.dataset.cobrado?cuotaItem(btn.dataset.id):null;abreYaPague(btn.dataset.id,item?cobroDeFila(item)||{}:{});return}
 const q=state.yp;if(!q||state.busy||state.ypEnviando)return;
 // Los mismos envíos se repiten con sus identificadores mientras no cambie lo elegido.
 const firma=JSON.stringify(q.f);
 let enviando=false,mismaSesion=()=>true,vuelo=null,anotado=null,enVuelo=null;
 try{
  if(!q.hechos&&!q.incierto&&!q.retomado&&q.firma!==firma){
   // Un identificador que ya salió no se vuelve a usar con otro contenido.
   if(isLive&&yaPague.vuelos(window.localStorage,ypUsuario(),state.business).de(q.id,q.c.vence).some(v=>q.ids.includes(yaPague.gastoDe(v.paso).id)))q.ids=[];
   let n=0;q.envios=yaPague.pasos(q.c,q.f,{cuentas:ypCuentas(),todas:ypCuentas(true),categorias:q.categorias,lista:q.lista,puede:ypPuede(),centavos:numericCents,nuevoId:()=>q.ids[n++]||=requestId(),idDeCargo:id=>'banco-'+String(id).replace(/^bm-/,'')});q.firma=firma;const plan=q.envios.find(p=>p.via==='plan');if(plan)plan.antes=q.c.antes}
  if(!isLive){note('Vista previa: ningún dato fue guardado.');closeModal();return}
  const uid=ypUsuario(),negocio=state.business,guardado=ypGuardado();mismaSesion=()=>ypUsuario()===uid&&state.business===negocio;
  vuelo=yaPague.vuelos(window.localStorage,uid,negocio);
  const termina=async texto=>{ypMemoria().delete(q.id);guardado?.quita(q.id);if(state.modal==='ya-pague'&&state.yp===q)closeModal();if(state.yp===q)state.yp=null;note(texto);await load({silent:Boolean(state.data)})};
  const yaCambio=()=>{if(!mismaSesion())throw ypNada('Cambió la sesión: no se envió nada más.')};
  // Desde aquí, y antes de la primera espera, no entra un segundo toque.
  state.ypEnviando=true;state.busy=true;q.error='';render({modalOnly:true});
  const turno=await yaPague.conTurno(window.navigator,window.localStorage,uid,negocio,async renueva=>{
   const r=guardado?.lee()[q.id];
   if(r&&r.ids[0]!==q.ids[0])throw ypNada('Este pago se empezó en otra pestaña: continúelo o descártelo en el Resumen.');
   if(!r&&q.guardado){await termina(`«${q.c.nombre}» ya se terminó o se descartó en otra pestaña: revise el libro.`);return}
   if(r&&r.hechos>q.hechos)q.hechos=r.hechos;
   const previos=vuelo.de(q.id,q.c.vence),hallado=yaPague.previo(q,previos),sueltos=hallado.otros;
   if(hallado.igual&&q.mismo===hallado.igual.id)yaPague.repite(q,hallado.paso);
   let visto=await ypRevisa(q,negocio);yaCambio();
   const llegados=previos.map(v=>yaPague.gastoDe(v.paso)).filter(g=>visto.libro.movimientos.some(m=>m.id===g.id));
   const llego=g=>llegados.some(x=>x.id===g.id);
   // Un envío anterior que no coincide con este ya está en el libro: un cierre lo dejó todo hecho; un gasto suelto se pregunta.
   const anterior=sueltos.map(v=>v.paso).find(p=>llego(yaPague.gastoDe(p)));
   const igual=hallado.igual&&q.mismo!==hallado.igual.id?hallado.igual:null;
   if(igual&&!visto.cerrar){
    if(llego(igual)&&hallado.paso.operacion?.startsWith('cierra')){vuelo.quita(igual.id);await termina(`El primer envío sí llegó: «${q.c.nombre}» ya quedó cerrado. No se envió nada más.`);return}
    q.pregunta={id:igual.id,enVuelo:true,llego:llego(igual),nombre:q.c.nombre,fecha:igual.fecha,monto:igual.montoCentavos};
   }
   if(anterior&&!visto.cerrar){
    const g=yaPague.gastoDe(anterior);
    if(anterior.operacion?.startsWith('cierra')){vuelo.quita(g.id);await termina(`El primer envío sí llegó: «${q.c.nombre}» ya quedó cerrado. No se envió nada más.`);return}
    const m=visto.libro.movimientos.find(x=>x.id===g.id);
    q.pregunta={id:g.id,nombre:String(m.descripcion||'Gasto').slice(0,80),fecha:String(m.fecha).slice(0,10),monto:m.monto_centavos??m.montoCentavos};
   }
   // Lo que aún no llega se avisa una vez.
   const otro=sueltos.map(v=>yaPague.gastoDe(v.paso)).find(g=>!llego(g)&&!q.avisado?.includes(g.id));
   if(otro&&!visto.cerrar){
    q.avisado=[...(q.avisado||[]),otro.id];
    throw ypNada(`El primer envío todavía puede llegar, por ${moneyText(otro.montoCentavos,'DOP')}. Revise el libro y toque Guardar otra vez solo si este es otro pago.`);
   }
   if(visto.cerrar){await termina(visto.cerrar);return}
   if(q.hechos<q.envios.length){
    if(!q.pregunta)ypPrepara(q,visto.libro.planes);
    guardado?.guarda(q);q.guardado=Boolean(guardado?.lee()[q.id]);
    if(q.pregunta){ypMemoria().set(q.id,q);if(!(state.modal==='ya-pague'&&state.yp===q))note('Falta una respuesta suya: está en el Resumen.');return}
    enviando=true;
    for(let primero=true;q.hechos<q.envios.length;primero=false){
     yaCambio();
     // Antes de pasar el plan se vuelve a mirar: entre tanto pudo cambiar desde otro teléfono.
     if(!primero&&q.envios[q.hechos].via==='plan'){visto=await ypRevisa(q,negocio);yaCambio();if(visto.cerrar){await termina(visto.cerrar);return}if(q.hechos>=q.envios.length)break}
     renueva();const paso=q.envios[q.hechos],gasto=yaPague.gastoDe(paso);enVuelo=gasto?.id||null;anotado=gasto&&vuelo.pone(q,paso)?gasto.id:null;try{await ypEnvia(paso)}catch(e){
      // El identificador ya entró con otro contenido (el envío anterior llegó antes): si el libro lo muestra, este paso está hecho.
      const mismo=m=>m.id===gasto.id&&!yaPague.cerrado(m)&&(m.cuenta_id||m.cuentaId)===gasto.cuentaId&&(m.monto_centavos??m.montoCentavos)===gasto.montoCentavos;
      if(!(gasto&&(e?.code==='id_en_uso'||/identificador/i.test(e?.message))))throw e;
      // Sin poder releer no se sabe si entró: es un envío dudoso, no uno que «no salió».
      const libro=await ypLibro(q,negocio).catch(()=>{throw new Error('Ese pago ya se había enviado y no se pudo leer el libro para comprobarlo. Reintente con conexión: no se duplica.')});
      if(!libro.movimientos.some(mismo))throw e;
     }
     if(gasto)vuelo.quita(gasto.id);anotado=enVuelo=null;q.hechos++;q.incierto=false;if(mismaSesion())guardado?.guarda(q);
    }
   }
   llegados.forEach(g=>vuelo.quita(g.id));
   await termina(`Guardado: «${q.c.nombre}» quedó como pagado.`);
  });
  state.ypEnviando=false;state.busy=false;
  if(!turno)throw ypNada('Otra pestaña está guardando un pago: espere un momento y reintente.');
  if(state.modal==='ya-pague'){render({modalOnly:true});if(q.pregunta)aLaVista('.sheet [data-pregunta]')}
 }catch(err){
  state.ypEnviando=false;state.busy=false;q.error=err?.message||'No se pudo guardar.';
  // La sesión ya es otra: no se escribe ni se borra nada bajo ella. Lo guardado antes de enviar basta para continuar después.
  if(!mismaSesion()){if(state.yp===q){if(state.modal==='ya-pague')closeModal();state.yp=null}note(q.error);return}
  const hechos=q.envios?.slice(0,q.hechos)||[],faltan=q.envios?.slice(q.hechos)||[];
  if(q.hechos)q.error=`Ya quedó guardado: ${hechos.map(ypNombre).join(', ')}. Falta: ${faltan.map(ypNombre).join(', ')}. ${q.error}`;
  if(err?.code==='posible_duplicado')q.duplicado=true;
  // Si el recibo o el pago cambiaron, repetir el mismo envío no sirve: se mira de nuevo.
  if(['recibo_cambio','pago_ya_usado','pago_cambio','cuadre_cambio'].includes(err?.code)){if(enVuelo)vuelo.quita(enVuelo);ypMemoria().delete(q.id);ypGuardado()?.quita(q.id);closeModal();state.yp=null;note(q.error);await load({silent:Boolean(state.data)});return}
  if(enviando){
   // Sin respuesta no se sabe si guardó: solo cabe repetir el mismo envío, hasta que el servidor conteste por él (un 4xx claro lo da por
   // no guardado). Un «ocupado» de después no aclara nada.
   q.incierto=ypDudoso(err)||Boolean(q.incierto)&&!(err?.status>=400&&err.status<500&&![408,425,429].includes(err.status));
   // Un 400 o 409 del mismo envío es un no definitivo, salvo que hable de otro gasto o del identificador.
   const rechazado=[400,409].includes(err?.status)&&!['posible_duplicado','id_en_uso'].includes(err.code)&&!/identificador/i.test(err.message);
   if(enVuelo&&!q.incierto&&(anotado||rechazado))vuelo.quita(enVuelo);
   if(q.incierto&&!q.hechos)q.error=`Puede que sí se haya guardado: reintente, no se duplica. ${q.error}`;
   if(!q.incierto&&faltan[0]?.via==='plan')delete faltan[0].datos;
   if(q.hechos||q.incierto){ypMemoria().set(q.id,q);ypGuardado()?.guarda(q);await load({silent:Boolean(state.data)})}else{ypMemoria().delete(q.id);ypGuardado()?.quita(q.id);q.guardado=false}
  }
  // Con la hoja cerrada el aviso no se vería.
  if(q.retomado&&state.yp===q)state.yp=null;
  if(state.modal==='ya-pague')render({modalOnly:true});else note(q.error);
 }
}

// ---------------- pagar una cuota y cambiar el vencimiento ----------------
function botonesCuota(item){
 if(!canUsePend())return '';
 const comp=cuotas.compromisoDe(item,state.data?.commitments||[]),id=esc(item.id),fila=(accion,texto)=>`<button class="secondary-btn full" type="button" data-do="${accion}" data-id="${id}" style="margin-top:10px">${texto}</button>`;
 return (cuotas.admiteCuota(comp)?fila('cuota-open','Pagar esta cuota'):'')+(cuotas.admiteVence(item)?fila('vence-open','Cambiar fecha de vencimiento'):'')
  +(comp?.raw?.cuota_cierre_id?fila('cuota-undo','Deshacer el último pago de cuota'):'')
  +(cuotas.cuotaEnPanel(comp)?'<p class="soft-note">Este préstamo tiene intereses o cargos pendientes: hay que separar el capital. Pague esta cuota en el panel.</p>':'')
  +(item.duplicateRefs?.length?'<p class="soft-note">Esta fila junta un registro duplicado: después de pagar o mover la fecha, revise que no quede el otro.</p>':'');
}
const cuotaItem=id=>{const {summary,allRows}=debtCatalog();return [...allRows,...summary.review].find(x=>x.id===id)||null};
const compromisoCuota=id=>cuotas.compromisoDe(cuotaItem(id),state.data?.commitments||[]);
// El gasto ya enviado sigue en la lista aunque el libro lo muestre usado: si no hubo respuesta, se repite el mismo envío.
const conEnviado=l=>{const m=state.cuota?.enviado;return m&&!l.some(x=>x.id===m.id)?[m,...l]:l};
const cuotaCtx=()=>({cuentas:cuotas.cuentasPara(accounts()),movimientos:conEnviado(cuotas.pagosSueltos(rows(),today,{commitmentPayments:state.data?.commitmentPayments||[],costPayments:state.data?.costPayments||[],usados:state.cuota?.pend?.pagosUsados,porPreguntar:state.cuota?.pend?.porPreguntar})),sinComprobar:state.cuota?.pend?.estado==='error',categorias:(state.data?.categories||[]).filter(c=>c.tipo==='gasto'),
 esc,dinero:c=>moneyText(c,'DOP'),dia:niceDayShort,centavos:numericCents,ocupado:state.busy,error:state.cuota?.error||''});
function modalCuota(){
 const q=state.cuota;if(!q)return '';
 if(state.modal==='cuota-hecha')return modalFrame('Cuota pagada',`<div class="notice">${esc(q.texto)}</div><button class="secondary-btn full" type="button" data-do="cuota-undo" data-cierre="${esc(q.cierreId)}" style="margin-top:14px" ${state.busy?'disabled':''}>Deshacer</button>`);
 const item=q.item;
 if(!item)return '';
 return state.modal==='cuota'?modalFrame('Pagar esta cuota',cuotas.htmlCuota(item,q.form,cuotaCtx())):modalFrame('Cambiar fecha',cuotas.htmlVence(item,q.fecha,cuotaCtx()));
}
// El mismo cuerpo repite su identificador: un reintento sin respuesta no se guarda dos veces.
async function mandaPendiente(operacion,campos){
 const q=state.cuota,firma=operacion+JSON.stringify(campos);
 if(q.firma!==firma){q.firma=firma;q.requestId=requestId();}
 return pendientesServidor(operacion,{requestId:q.requestId,...campos},state.business);
}
async function accionCuota(action,btn){
 if(!canUsePend()){note('Esto todavía no está disponible desde el teléfono.');return}
 if(action==='cuota-open'||action==='vence-open'){
  const visto=action==='cuota-open'?compromisoCuota(btn.dataset.id):cuotaItem(btn.dataset.id);if(!visto){note('Ese compromiso ya no está activo. Actualiza el libro.');return}
  // Copia de lo que se vio al abrir: un refresco con la hoja abierta no puede cambiar la versión que se envía ni pasar a la cuota siguiente.
  const item={...visto,raw:{...visto.raw}};
  if(action==='cuota-open'&&cuotas.cuotaEnPanel(item)){note('Este préstamo tiene intereses o cargos pendientes: pague la cuota en el panel.');return}
  state.cuota={item,error:'',form:cuotas.formCuota(item,{cuentas:cuotas.cuentasPara(accounts()),hoy:today}),fecha:cuotas.venceDe(item)};
  openModal(action==='cuota-open'?'cuota':'vence');
  if(action==='cuota-open')leeUsados(state.cuota);
  return;
 }
 if(state.busy)return;
 state.cuota||={error:''};
 const q=state.cuota;
 let operacion,campos;
 try{
  if(action==='cuota-undo'){
   const cierreId=btn.dataset.cierre||compromisoCuota(btn.dataset.id)?.raw?.cuota_cierre_id;
   if(!cierreId)throw new Error('No hay un pago de cuota que deshacer.');
   operacion='revierte_cierre';campos={cierreId,motivo:'Deshecho desde el teléfono'};
  }else{
   const item=q.item;if(!item)throw new Error('Cierre la hoja y vuelva a abrir el compromiso.');
   operacion=action==='cuota-save'?'cierra_cuota':'cambia_vencimiento';
   const ctx=cuotaCtx();
   campos=action==='cuota-save'?cuotas.cuerpoCuota(item,q.form,ctx):cuotas.cuerpoVence(item,q.fecha);
   if(action==='cuota-save'&&q.form.modo==='existente')q.enviado=ctx.movimientos.find(m=>m.id===q.form.movimientoId);
  }
  state.busy=true;q.error='';render({modalOnly:true});
  const r=await mandaPendiente(operacion,campos);
  state.busy=false;
  if(!r.guardado){q.error='Solo fue una prueba: todavía no se guarda desde el teléfono. No se guardó nada.';render({modalOnly:true});return}
  q.firma='';
  const aviso=(r.avisos||[]).map(a=>a.texto).join(' ');
  if(operacion==='cierra_cuota'){
   const c=r.resultado.recibos?.[0]||{};q.cierreId=r.resultado.cierre_id;
   q.texto=`Guardado: cuota de «${c.concepto||''}» pagada. ${c.ultima?'Era la última.':'La próxima vence el '+niceDayShort(c.proximo_vencimiento)+'.'} ${aviso}`.trim();
   await load({silent:Boolean(state.data)});openModal('cuota-hecha');return;
  }
  note(operacion==='revierte_cierre'?('Pago de cuota deshecho. '+aviso).trim():'Fecha guardada.');
  closeModal();await load({silent:Boolean(state.data)});
 }catch(err){
  state.busy=false;q.error=err?.message||'No se pudo guardar.';
  if(state.modal==='debt'||state.modal==='cuota-hecha')note(q.error);
  render({modalOnly:true});
 }
}
function cambiaCuota(name,target){
 if(!state.cuota)return;
 if(name==='vence-fecha'){state.cuota.fecha=target.value;return}
 if(!state.cuota.form)return;
 state.cuota.form[name.slice(6)]=target.type==='checkbox'?target.checked:target.value;
 if(name==='cuota-modo'){state.cuota.error='';render({modalOnly:true})}
}
async function handleClick(e){if(Date.now()<swipeSuppressClickUntil)return;const btn=e.target.closest('[data-do]');if(!btn)return;const action=btn.dataset.do;if(action.startsWith('recur-')){handleRecur(action,btn);return}if(/^yp-/.test(action)){await accionYaPague(action,btn);return}if(/^qa-/.test(action)){await accionQuitar(action,btn);return}if(/^au-/.test(action)){await accionAuto(action,btn);return}if(/^an-/.test(action)){await accionAnular(action,btn);return}if(/^(cuota|vence)-/.test(action)){await accionCuota(action,btn);return}
 if(action==='backdrop'){if(e.target===btn)closeModal();return}
 if(action==='close'){closeModal();return}
 if(action==='retry'){params.delete('fail');history.replaceState(null,'',`${location.pathname}?${params.toString()}`);await load({reset:true});return}
 if(action==='cola-leido'){btn.disabled=true;try{await dismissQueued(btn.dataset.id);await leeCola();render({quiet:true})}catch(e){btn.disabled=false;note(e.message)}return}
 if(action==='refresh'){await checkAndApplyAppUpdate();return}
 if(action==='pos-cuts'){
  if(state.financeChecking)return;
  const inbox=window.DcarelaInboxFiscal;
  if(!inbox){note('Cargando los cortes. Inténtelo de nuevo en un momento.');return}
  inbox.openModal('cuts');return;
 }
 if(action==='subir-factura'){
  const inbox=window.DcarelaInboxFiscal;
  if(!inbox){note('Cargando. Inténtelo de nuevo en un momento.');return}
  inbox.openModal('subir-factura');return;
 }
 if(action==='sign-out'){
  if(!isLive)return;
  const previousUid=seenAuthUid;seenAuthUid=null;
  try{await window.DcarelaFirebase.signOut();reiniciaInventarioInicio();ypOlvida(previousUid);state.loginEmail='';state.loginError='';state.business=defaultBranchId;state.tab=initialTab;state.route='';state.modal=null;params.delete('b');history.replaceState(null,'',`${location.pathname}?${params.toString()}`);await load({reset:true});}
  catch{seenAuthUid=previousUid;note('No se pudo cerrar la sesión. Inténtalo de nuevo.');}
  return;
 }
 if(action==='theme'){const nextTheme=state.theme==='light'?'dark':'light';movTema(()=>setTheme(nextTheme));return}
 if(action==='open-settings'){state.route='settings';state.tab='more';render();return}
 if(action==='tab'){openTab(btn.dataset.tab);return}
 if(action==='facturador-refresh'){void refreshFacturador();return}
 if(action==='ventas-tipo'){Object.assign(ventasScope(),{tipo:btn.dataset.tipo||'',search:'',todo:false,page:0});render({quiet:true,mainOnly:true});return}
 if(action==='ventas-refresh'){void cargaVentas(true);render({quiet:true,mainOnly:true});return}
 if(action==='ventas-search-clear'){buscaVentas('');$('ventas-query')?.focus();return}
 if(action==='ventas-page'){ventasView.page=Math.max(0,ventasView.page+Number(btn.dataset.step||0));render({quiet:true,mainOnly:true});return}
 if(action==='ventas-todo'){Object.assign(ventasScope(),{todo:true,page:0});render({quiet:true,mainOnly:true});void cargaVentas();return}
 if(action==='facturador-all'){facturadorView.month='';facturadorView.page=0;render({quiet:true,mainOnly:true});return}
 if(action==='facturador-search-clear'){
  facturadorView.search='';
  facturadorView.page=0;
  render({quiet:true,mainOnly:true});
  $('facturador-query')?.focus();
  return;
 }
 if(action==='facturador-page'){facturadorView.page=Math.max(0,facturadorView.page+Number(btn.dataset.step||0));render({quiet:true,mainOnly:true});return}
 if(action==='route'){if(btn.dataset.route==='search'){abreBusqueda();return}if(btn.dataset.route==='responder'){openModal('por-responder');return}if(btn.dataset.route==='iphone'){autoDe().error='';autoDe().nueva='';openModal('iphone');leeAuto();leeLlaves();return}state.route=btn.dataset.route;state.tab='more';if(state.route==='search')ensureFullHistory();render();window.scrollTo(0,0);return}
 if(action==='open-search'){abreBusqueda();return}
 if(action==='search-account'){abreBusqueda(btn.dataset.id);return}
 if(action==='back-more'){navigationDirection=-1;const vuelve=state.route==='search'?state.searchVuelve:null;state.route=vuelve?.route||'';state.tab=vuelve?.tab||'more';render();return}
 if(action==='filter-toggle'){state.financeFilterOpen=!state.financeFilterOpen;updateFilterMenuInPlace();return}
 if(action==='view-step'){const index=FINANCE_VIEWS.findIndex(([id])=>id===state.financeView);navigationDirection=Number(btn.dataset.step);state.financeView=FINANCE_VIEWS[(index+navigationDirection+FINANCE_VIEWS.length)%FINANCE_VIEWS.length][0];state.financeFilterOpen=false;if(['ano','personalizado'].includes(state.financeView))ensureFullHistory();updateFinancePeriodInPlace({subBodyOnly:true,animateSub:true});return}
 if(action==='view'){navigationDirection=Math.sign(FINANCE_VIEWS.findIndex(([id])=>id===btn.dataset.view)-FINANCE_VIEWS.findIndex(([id])=>id===state.financeView));state.financeView=btn.dataset.view;state.financeFilterOpen=false;if(['ano','personalizado'].includes(state.financeView))ensureFullHistory();updateFinancePeriodInPlace({subBodyOnly:true,animateSub:true});return}
 if(action==='select-day'){const targetDay=btn.dataset.day;if(state.tab==='finance'&&state.financeView==='diario'){const shell=btn.closest('.daily-loupe-shell')||document.querySelector('.daily-loupe-shell');const clickedIdx=Number(btn.dataset.idx);const fromIdx=Number.isFinite(shell?._loupePosIdx)?shell._loupePosIdx:Number(shell?.dataset.centerIndex||DAY_LOUPE_RADIUS);if(shell&&Number.isFinite(clickedIdx)){navigationDirection=Math.sign(targetDay.localeCompare(state.day));glideLoupeTo(shell,fromIdx,clickedIdx,()=>commitDaySelectionInPlace(targetDay,{recenterLoupe:true}));return;}}navigationDirection=Math.sign(targetDay.localeCompare(state.day));commitDaySelectionInPlace(targetDay,{recenterLoupe:true});return}
 if(action==='prev-month'||action==='next-month'){navigationDirection=action==='prev-month'?-1:1;state.month=nMonth(state.month,navigationDirection);state.day=state.month+'-01';if(state.month<initialMonth)ensureFullHistory();updateFinancePeriodInPlace({subBodyOnly:true,animateSub:false});return}
 if(action==='prev-year'||action==='next-year'){navigationDirection=action==='prev-year'?-1:1;state.year=String(Math.max(2015,Math.min(Number(today.slice(0,4))+1,Number(state.year)+navigationDirection)));ensureFullHistory();updateFinancePeriodInPlace({yearDynamicOnly:true,subBodyOnly:true});return}
 if(action==='year-more'){state.yearDetailLimit=(state.yearDetailLimit||20)+40;updateFinancePeriodInPlace({yearDynamicOnly:true,quietCounts:true});return}
 if(action==='select-year'){state.yearDetailLimit=20;state.year=String(btn.dataset.year||today.slice(0,4));ensureFullHistory();updateFinancePeriodInPlace({yearDynamicOnly:true,subBodyOnly:true});return}
 if(action==='jump-month'){state.month=String(btn.dataset.month||state.month);state.day=`${state.month}-01`;state.financeView='mes';if(state.month<initialMonth)ensureFullHistory();updateFinancePeriodInPlace({subBodyOnly:true,animateSub:true});return}
 if(action==='load-full-history'){const ok=await ensureFullHistory({silentRender:false});if(state.tab==='finance'&&state.financeView==='ano')updateFinancePeriodInPlace({yearDynamicOnly:true,quietCounts:true});else if(ok)render({quiet:true,mainOnly:true});return}
 if(action==='custom-preset'){
  const p=btn.dataset.preset;
  if(p==='7d'){state.customFrom=nDay(today,-6);state.customTo=today;}
  else if(p==='month'){state.customFrom=`${initialMonth}-01`;state.customTo=initialMonthEnd;}
  else if(p==='90d'){state.customFrom=nDay(today,-89);state.customTo=today;}
  else if(p==='prev-year'){const py=String(Number(today.slice(0,4))-1);state.customFrom=`${py}-01-01`;state.customTo=`${py}-12-31`;}
  else if(p==='all'){const earliest=rows().map(r=>String(r.fecha||'')).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)).sort()[0]||`${Number(today.slice(0,4))-2}-01-01`;state.customFrom=earliest;state.customTo=today;}
  ensureFullHistory();updateFinancePeriodInPlace({customResultsOnly:true,subBodyOnly:true});return;
 }
 if(action==='day'){const nextDay=String(btn.dataset.day||'');if(state.tab==='finance'&&state.financeView==='calendario'&&!state.route&&nextDay.startsWith(state.month)&&updateCalendarDayInPlace(nextDay))return;state.day=nextDay;state.month=nextDay.slice(0,7)||state.month;state.financeView='calendario';state.tab='finance';state.route='';render();return}
 if(action==='stats-type'){state.statsType=btn.dataset.type;updateStatsTypeInPlace();return}
 if(action==='account'){state.accountId=btn.dataset.id;openModal('account');return}
 if(action==='movement'){state.movementId=btn.dataset.id;state.receiptMovementId=null;state.receiptStatus=null;openModal('movement');return}
 if(action==='check-terminal-receipt'){
  const movement=rows().find(row=>row.id===state.movementId);
  if(!movement||state.receiptBusy)return;
  state.receiptBusy=true;render({modalOnly:true});
  try{const receipt=await getTerminalReceipt(state.business,movement);
    if(state.movementId===movement.id){state.receiptMovementId=movement.id;state.receiptStatus=receipt;}}
  catch(error){if(state.movementId===movement.id){state.receiptMovementId=movement.id;
    state.receiptStatus={status:'error',message:error?.message||'Lectura no disponible.'};}}
  finally{state.receiptBusy=false;render({modalOnly:true})}
  return;
 }
 if(action==='accounts-filter'){openModal('accounts-filter');return}
 if(action==='search-chip'){
  const chip=btn.dataset.chip;
  if(chip==='reset'){state.search={query:'',type:'',category:'',from:`${initialMonth}-01`,to:initialMonthEnd,accountIds:accounts().map(a=>a.id)};state.searched=false;updateSearchResultsInPlace();return}
  if(chip==='this-month'){state.search.from=`${initialMonth}-01`;state.search.to=initialMonthEnd;}
  else if(chip==='last-month'){const pm=nMonth(initialMonth,-1);state.search.from=`${pm}-01`;state.search.to=monthEndOf(pm);}
  else if(chip==='30d'){state.search.from=nDay(today,-29);state.search.to=today;}
  else if(chip==='all-time'){const earliest=rows().map(r=>String(r.fecha||'')).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)).sort()[0]||'2018-01-01';state.search.from=earliest<'2018-01-01'?earliest:'2018-01-01';state.search.to=today;await ensureFullHistory({silentRender:false});if(state.tab!=='more'||state.route!=='search')return;}
  else if(['gasto','ingreso','transferencia'].includes(chip)){state.search.type=state.search.type===chip?'':chip;}
  if(state.search.from<`${initialMonth}-01`)ensureFullHistory({silentRender:false});
  if(!state.search.accountIds.length)state.search.accountIds=accounts().map(a=>a.id);
  state.searched=true;if(state.tab==='more'&&state.route==='search')updateSearchResultsInPlace();return;
 }
 if(action==='budget-search'){
  state.tab='more';state.route='search';state.modal=null;state.searchVuelve=null;
  state.search={query:'',type:'gasto',category:btn.dataset.id||'',from:`${state.month}-01`,to:monthEndOf(state.month),accountIds:accounts().map(a=>a.id)};
  state.searched=true;render();window.scrollTo({top:0,behavior:'instant'});return;
 }
 if(action==='card-monto'){state.entryDigits=String(btn.dataset.monto||'');state.pendingRequestId=null;render({modalOnly:true});return}
 if(action==='card-pay'){prepareCardPayment(btn.dataset.id,null,propuestaTarjeta(btn.dataset.id));return}
 if(action==='card-config'){state.accountId=btn.dataset.id;state.pendingRequestId=null;openModal('card-config');return}
 if(action==='card-config-save'){await saveCardConfig();return}
 if(action==='entry'||action==='quick'){const type=action==='quick'?btn.dataset.type:'gasto';state.entryType=type;state.entryDigits='';state.entryNote='';state.entryLink=null;state.entryDate=core.businessDay(new Date());state.pendingRequestId=null;
  state.entryAccount=lastAccount(type)||state.entryAccount;state.entryCategory=entryCats().find(c=>c.tipo===type)?.id||'';
  if(type==='transferencia'){const a=account(state.entryAccount);state.entryDest=accounts().find(x=>x.id!==a?.id&&x.moneda===a?.moneda)?.id||''}openModal('entry');return}
 // 35.23 · «Repetir»: el mismo gasto o ingreso de siempre, con fecha de hoy y un monto que se puede cambiar antes de guardar.
 // 36.18: tras eliminar, el mismo movimiento con su fecha para corregirlo (también una transferencia).
 if(action==='movement-repeat'){const corrige=btn.dataset.from==='anulado',m=corrige?state.anula?.confirmado:rows().find(x=>x.id===state.movementId);if(!m||!['gasto','ingreso',...(corrige?['transferencia']:[])].includes(m.tipo)){note('Solo se repiten gastos e ingresos.');return}
  state.entryType=m.tipo;state.entryDigits=String(m.monto_centavos||'');state.entryNote=String(m.descripcion||'').slice(0,180);state.entryLink=null;state.entryAccount=m.cuenta_id;
  state.entryCategory=m.categoria_id||entryCats().find(c=>c.tipo===m.tipo)?.id||'';state.entryDate=corrige?m.fecha:core.businessDay(new Date());if(m.tipo==='transferencia')state.entryDest=m.cuenta_destino_id;state.pendingRequestId=null;openModal('entry');return}
 // 13/11/2026 (dueño: «arreglar los compromisos y pagos recurrentes para usar más seguido en la PWA»): pagar desde la ficha.
 // Abre el gasto con el saldo y el concepto; el pago viaja con el id del compromiso y el servidor (posObligaciones →
 // finance-payment-projection) lo enlaza y baja el saldo. Aquí no se descuenta nada a mano.
 if(action==='debt-pay'){const {summary,allRows}=debtCatalog();const item=[...allRows,...summary.review].find(x=>x.id===btn.dataset.id);if(!item){note('Ese compromiso ya no está activo. Actualiza el libro.');return}const raw=item.raw||{};if(item.source==='tarjeta'){prepareCardPayment(raw.cuenta_tarjeta_id,raw.compromiso_id,propuestaTarjeta(raw.cuenta_tarjeta_id));return}const toca=debtDueInfo(item).amount;const cents=Number.isSafeInteger(toca)&&toca>0?toca:0;
 state.entryType='gasto';state.entryDigits=cents>0?String(cents):'';state.entryNote=`Pago ${item.name}`.slice(0,180);state.entryDate=core.businessDay(new Date());state.pendingRequestId=null;
 state.entryLink=linkPayloadForItem(item);state.entryLinkDismissed=false;
 state.entryCategory=cats().find(c=>c.tipo==='gasto'&&/pago|servicio|compromis|gasto fijo|fijo/i.test(c.nombre||''))?.id||cats().find(c=>c.tipo==='gasto')?.id||'';openModal('entry');return}
 if(action==='debt-delete-confirm'){if(!canWriteBranch()){note('Su cuenta no tiene permiso para eliminar compromisos en esta sucursal.');return}state.accountId=btn.dataset.id||state.accountId;state.debtDeleteReason='';state.pendingRequestId=null;openModal('debt-delete');return}
 if(action==='debt-delete-save'){
  if(!canWriteBranch()){note('Su cuenta no tiene permiso para eliminar compromisos en esta sucursal.');return}
  const {summary,allRows}=debtCatalog();
  const targetId=btn.dataset.id||state.accountId;
  const item=[...allRows,...summary.review].find(x=>x.id===targetId);
  if(!item){note('Este compromiso ya no está activo.');closeModal();return}
  const reason=String(document.querySelector('[name="debt-delete-reason"]')?.value??state.debtDeleteReason??'').trim();
  if(state.busy)return;
  state.busy=true;
  try{
   const baseRid=state.pendingRequestId||requestId();
   state.pendingRequestId=baseRid;
   const targets=[item,...(item.duplicateRefs||[])];
   let lastRes=null;
   for(let idx=0;idx<targets.length;idx++){
    const ref=targets[idx];
    const rid=idx===0?baseRid:`${baseRid}-dup-${idx}`;
    lastRes=await commitCommitmentDeletion(ref,reason,rid);
   }
   if(lastRes?.preview){note('Vista previa: ningún dato fue guardado.');closeModal();}
   else{note(targets.length>1?`Compromiso y ${targets.length-1} duplicado${targets.length===2?'':'s'} eliminados sin borrar pagos.`:(lastRes?.message||'Compromiso eliminado sin borrar pagos.'));state.pendingRequestId=null;state.debtDeleteReason='';closeModal();await load({silent:Boolean(state.data)});}
  }catch(err){note(err?.message||'No se pudo eliminar el compromiso.');}
  finally{state.busy=false;}
  return;
 }
 if(action==='debt-new'){const firstCat=cats().find(c=>c.tipo==='gasto')?.id||'recon-cat-otros';state.commitmentForm=defaultCommitmentForm(firstCat);state.pendingRequestId=null;openModal('commitment');return}
 if(action==='debt-kind'){state.commitmentForm.kind=btn.dataset.kind==='obligacion'?'obligacion':'recurrente';state.pendingRequestId=null;render({modalOnly:true});return}
 if(action==='debt-save'){
  const f=state.commitmentForm;
  const val=n=>document.querySelector(`[name="${n}"]`)?.value;
  const nombre=String(val('debt-nombre')??f.nombre??'').trim();
  const acreedor=String(val('debt-acreedor')??f.acreedor??'').trim();
  const rawKeywords=String(val('debt-keywords')??f.palabrasClave??'').trim();
  const palabrasClave=typeof money.parseExplicitKeywords==='function'?money.parseExplicitKeywords(rawKeywords):[];
  const categoriaId=String(val('debt-categoria')??f.categoriaId??'recon-cat-otros').trim()||'recon-cat-otros';
  const categoriaNombre=cat(categoriaId)?.nombre||'Costos';
  const proximaFecha=String(val('debt-proxima')??f.proximaFecha??today).trim();
  const nota=String(val('debt-nota')??f.nota??'').trim();
  if(!nombre){note('Escriba el nombre del pago o compromiso.');return}
  if(!/^\d{4}-\d{2}-\d{2}$/.test(proximaFecha)){note('Elija una fecha válida.');return}
  let cents=0;
  const rawMonto=String(val('debt-monto')??f.monto??'').trim();
  const isVariable=Boolean(document.querySelector('[name="debt-variable"]')?.checked ?? f.montoVariable);
  if(rawMonto||f.kind==='obligacion'||!isVariable){
   try{cents=numericCents(rawMonto)}catch(err){note(err.message);return}
   if(cents<=0&&(!isVariable||f.kind==='obligacion')){note('Introduzca un monto mayor que cero.');return}
  }
  state.pendingRequestId ||= requestId();
  const id=state.pendingRequestId;
  if(f.kind==='recurrente'){
   const frecuencia=String(val('debt-frecuencia')??f.frecuencia??'mensual');
   const metodoPago=String(val('debt-metodo')??f.metodoPago??'transferencia');
   const d1=Number(val('debt-dia1')??f.diaMes1),d2=Number(val('debt-dia2')??f.diaMes2);
   await commit('cost.recurring.upsert',id,{
    requestId:id,recurrenteId:id,categoriaId,categoria:categoriaNombre,nombre,descripcion:nombre,
    acreedor:acreedor||null,montoEstimadoCentavos:cents,montoVariable:isVariable,
    frecuencia,intervaloDias:null,diaMes1:Number.isInteger(d1)&&d1>=1&&d1<=31?d1:null,
    diaMes2:Number.isInteger(d2)&&d2>=1&&d2<=31?d2:null,proximaFecha,metodoPago,activo:true,nota:nota||null,
    ...(palabrasClave.length?{palabras_clave:palabrasClave}:{})
   });
  }else{
   const emitidaEn=String(val('debt-emitida')??f.emitidaEn??today).trim()||today;
   const numeroFactura=String(val('debt-factura')??f.numeroFactura??'').trim();
   if(!/^\d{4}-\d{2}-\d{2}$/.test(emitidaEn)){note('Elija una fecha de factura válida.');return}
   await commit('cost.obligation.upsert',id,{
    requestId:id,obligacionId:id,recurrenteId:null,categoriaId,categoria:categoriaNombre,
    acreedor:acreedor||null,concepto:nombre,numeroFactura:numeroFactura||null,
    montoCentavos:cents,saldoCentavos:cents,emitidaEn,venceEn:proximaFecha,estado:'pendiente',
    nota:nota||null,periodoClave:null,
    ...(palabrasClave.length?{palabras_clave:palabrasClave}:{})
   });
  }
  return;
 }
 if(action==='demo-login'){if(isLive)return;state.authRequired=true;state.loginError='';state.modal=null;render();return}
 if(action==='open-official-pwa'){location.assign(new URL(branchAppKind==='plaza'?'plaza.html':'./',OFFICIAL_PWA).href);return}
 if(/^duda-previo-(mismo|otro)$/.test(action)){await respondePrevio(action);return}
 if(/^duda-(mismo|distintos|repite)$/.test(action)){await respondeDuda(action,btn.dataset.id);return}
 if(action==='entry-type'){state.entryType=btn.dataset.type;if(state.entryLink?.cardAccountId)state.entryLink=null;state.entryCategory=entryCats().find(c=>c.tipo===state.entryType)?.id||'';state.entryLinkDismissed=false;state.pendingRequestId=null;render({modalOnly:true});return}
 if(action==='entry-unlink'){state.entryLinkDismissed=true;updateEntryCommitmentHint();return}
 if(action==='digit'){let d=btn.dataset.digit;if(d==='⌫')state.entryDigits=state.entryDigits.slice(0,-1);else if(state.entryDigits.length+d.length<=12)state.entryDigits=(state.entryDigits+d).replace(/^0+(?=\d)/,'');state.pendingRequestId=null;if(!updateEntryAmountDOM())render({modalOnly:true});else{updateEntryCommitmentHint();movBump(document.querySelector('.sheet .input-amount'))}return}
 if(action==='account-transfer'){state.entryType='transferencia';state.entryDigits='';state.entryAccount=state.accountId;state.entryNote='';state.pendingRequestId=null;const a=account(state.entryAccount);state.entryDest=accounts().find(x=>x.id!==a?.id&&x.moneda===a?.moneda)?.id||'';openModal('entry');return}
 if(action==='account-edit'){openModal('account-edit');return}
 if(action==='account-edit-preview'){note('No se guardó: editar cuentas todavía no está disponible.');return}
 if(action==='reconcile'){if(btn.dataset.id){state.accountId=btn.dataset.id;state.pendingRequestId=null}openModal('reconcile');return}
 if(action==='reconcile-save'){const text=document.querySelector('[name="reconcile-amount"]')?.value||'';const reason=document.querySelector('[name="reconcile-reason"]')?.value?.trim();const tarjeta=account(state.accountId)?.tipo==='tarjeta_credito',unrecorded=!tarjeta&&Boolean(document.querySelector('[name="reconcile-unrecorded-expense"]')?.checked);const timing=document.querySelector('[name="reconcile-expense-timing"]:checked')?.value||'';
 let cents,motivo=reason,modoTarjeta;
 try{if(tarjeta){cents=saldoCuadre(state.accountId);revisaDiferencia({saldoActual:accountBalance(account(state.accountId)),objetivo:cents,respuesta:document.querySelector('[name="cuadre-diferencia"]:checked')?.value||''});
  motivo=reason||`Cuadre de tarjeta: ${document.querySelector('[name="cuadre-modo"]')?.value} ${text.trim()} según el banco`;
  // El saldo a favor confirmado va marcado en la nota; `modoTarjeta` solo si el servidor lo anuncia (la v583 lo rechaza).
  if(document.querySelector('[name="cuadre-modo"]')?.value==='saldo_a_favor'&&cents>0){motivo=motivoAFavor(reason);if(auto.interruptor(autoDe().estado,'cuadreTarjetaModos')==='si')modoTarjeta='saldo_a_favor'}}else cents=numericCents(text)}catch(e){note(e.message);return}
 if(!motivo){note('Escriba la evidencia del saldo verificado.');return}const expenseBlock=tarjeta?'':unrecordedExpenseBlock({unrecorded,timing});if(expenseBlock){note(expenseBlock);return}if(account(state.accountId)?.moneda!=='DOP'){note('Desde aquí solo se concilian cuentas en pesos (DOP).');return}
 const current=account(state.accountId),seen=current.reconciled_at;state.pendingRequestId ||= requestId();await commit('fin.account.reconcile',state.accountId,{cuentaId:state.accountId,saldoAntesCentavos:accountBalance(current),cuadreVisto:seen?new Date(seen.toDate?seen.toDate():seen).toISOString():'',saldoVisto:current.saldo_actual_centavos??null,saldoObjetivoCentavos:cents,...(modoTarjeta?{modoTarjeta}:{}),motivo,gastoNoDocumentado:unrecorded,requestId:state.pendingRequestId});return}
 if(action==='void-confirm'){if(!canCancelMovement(state.business)){const check=await refreshCancelAvailability(state.business);if(!check.ok||!canCancelMovement(state.business)){note(check.reason||'Anulación pausada hasta verificar la actualización de Caja.');return}}state.pendingRequestId=null;openModal('void');return}
 if(action==='void-save'){if(!canCancelMovement(state.business)){note('Anulación pausada hasta verificar la actualización de Caja.');return}const reason=document.querySelector('[name="void-reason"]')?.value?.trim();if(!reason){note('Indica el motivo de anulación.');return}state.pendingRequestId ||= requestId();await commit('fin.movement.cancel',state.movementId,{motivo:reason,requestId:state.pendingRequestId});return}
 if(action==='debt'){state.accountId=btn.dataset.id;openModal('debt');return}
 if(action==='books-toggle'||action==='books-now'){const cfg=state.data?.preferences?.libros_fiscales||{};state.pendingRequestId=requestId();
  await commit('fin.books.request',state.business,{requestId:state.pendingRequestId,...(action==='books-toggle'?{auto:!cfg.auto}:{})});return}
 if(action==='books-download'){
  const book=btn.dataset.book;if(!['active','template'].includes(book)||!canDownloadBooks()){note('La descarga requiere una sesión autorizada de Central.');return}
  if(btn.disabled)return;btn.disabled=true;const original=btn.innerHTML;btn.textContent='Preparando descarga…';
  try{const result=await loadFiscalBookDownload(state.business,book);await saveFiscalBookSnapshot(result,book);note('Archivo fiscal verificado y descargado.');}
  catch(error){note(error?.message||'No se pudo descargar el libro fiscal.');}
  finally{btn.disabled=false;btn.innerHTML=original}return}
 if(action==='entry-save'){const cents=Number(state.entryDigits||0),a=account(state.entryAccount);if(!Number.isSafeInteger(cents)||cents<=0){note('Introduzca un monto mayor que cero.');return}if(!a){note('Seleccione una cuenta válida.');return}
 const dest=account(state.entryDest);if(state.entryType==='transferencia'&&(!dest||dest.id===a.id||dest.moneda!==a.moneda)){note('Elija cuentas diferentes y de la misma moneda.');return}
 if(isLive&&a.moneda!=='DOP'){note('Desde aquí solo se registra en cuentas en pesos (DOP).');return}
 rememberAccount(state.entryType,a.id);
 let chosenCatId=state.entryCategory;
 if(state.entryType==='gasto'&&window.DcarelaCategoryLinker?.resolveClientExpenseCategory){
  const curCat=cat(chosenCatId);
  const curName=String(curCat?.nombre||'').toLowerCase();
  if(!chosenCatId||/otros/.test(curName)){
   const auto=window.DcarelaCategoryLinker.resolveClientExpenseCategory({categoria_id:'',descripcion:state.entryNote||''},entryCats().filter(c=>c.tipo==='gasto'));
   if(auto?.categoria_id)chosenCatId=auto.categoria_id;
  }
 }
 let conversion=null;
 if(entryForeign()){try{conversion=entryConversion()}catch(err){note(err.message);return}}
 state.pendingRequestId ||= requestId();
 const effectiveLink=state.entryType==='gasto'?(state.entryLink||resolveAutoCommitmentLink()):null;
 const data=state.entryType==='transferencia'?{
 cuentaOrigenId:a.id,cuentaDestinoId:dest.id,montoCentavos:cents,comisionCentavos:0,descripcion:state.entryNote||'Transferencia interna',fecha:state.entryDate,requestId:state.pendingRequestId,...(admiteDudas()?{admiteDudas:true}:{}),...(dest.tipo==='tarjeta_credito'&&state.entryLink?.compromisoId?{compromisoId:state.entryLink.compromisoId}:{})
 }:{cuentaId:a.id,tipo:state.entryType,...(conversion?{monedaOriginal:conversion.monedaOriginal,importeOriginalCentavos:conversion.importeOriginalCentavos,tipoCambio:conversion.tipoCambio}:{montoCentavos:cents}),categoriaId:chosenCatId,descripcion:state.entryNote||state.entryType,fecha:state.entryDate,requestId:state.pendingRequestId,...(admiteDudas()?{admiteDudas:true}:{}),
 ...(pideMedio()&&state.entryMedio&&!conversion?{medio:state.entryMedio}:{}),
 ...(effectiveLink?{obligacionId:effectiveLink.obligacionId||null,compromisoId:effectiveLink.compromisoId||null,recurrenteId:effectiveLink.recurrenteId||null}:{})};
 await guardaEntrada(state.entryType==='transferencia'?'fin.transfer.create':'fin.movement.create',data);return}
}
function handleChange(e){const target=e.target,name=target.name;if(/^entry-/.test(name||''))document.getElementById('entry-duda')?.remove();if(name==='cuadre-modo'||name==='cuadre-afavor'||name==='reconcile-amount'){previaCuadre();return}if(/^(cuota|vence)-/.test(name||'')){cambiaCuota(name,target);return}if(/^yp-/.test(name||'')){cambiaYaPague(name,target,true);return}if(name==='qa-fecha'){cambiaQuitar(target.value);return}if(/^au-(?!e-|llave)/.test(name||'')){autoGuardaForma();return}switch(name){
 case 'ventas-mes':Object.assign(ventasScope(),{mes:target.value,todo:false,page:0,error:''});render({quiet:true,mainOnly:true});void cargaVentas();break;
 case 'facturador-month':facturadorView.month=target.value;facturadorView.page=0;render({quiet:true,mainOnly:true});break;
 case 'currency':state.currency=target.value;if(state.tab==='finance'&&!state.route){updateFinancePeriodInPlace({subBodyOnly:true,animateSub:false});}else if(state.route!=='settings'){render({quiet:true,mainOnly:true});}break;
 case 'finance-day':if(/^\d{4}-\d{2}-\d{2}$/.test(target.value)){commitDaySelectionInPlace(target.value,{recenterLoupe:true});}break;
 case 'finance-custom-from':if(/^\d{4}-\d{2}-\d{2}$/.test(target.value)){state.customFrom=target.value;if(state.customFrom<`${initialMonth}-01`)ensureFullHistory();updateFinancePeriodInPlace({customResultsOnly:true,subBodyOnly:true});}break;
 case 'finance-custom-to':if(/^\d{4}-\d{2}-\d{2}$/.test(target.value)){state.customTo=target.value;updateFinancePeriodInPlace({customResultsOnly:true,subBodyOnly:true});}break;
 case 'theme':{const wantTheme=target.value;movTema(()=>setTheme(wantTheme));break}
 case 'search-type':state.search={...state.search,type:target.value};pintaResultados();break;
 case 'search-category':state.search={...state.search,category:target.value};pintaResultados();break;
 case 'search-account':if(target.value!=='varias')state.search={...state.search,accountIds:target.value?[target.value]:accounts().map(a=>a.id)};pintaResultados();break;
 case 'from':state.search={...state.search,from:target.value};if(target.value<`${initialMonth}-01`)ensureFullHistory();pintaResultados();break;
 case 'to':state.search={...state.search,to:target.value};pintaResultados();break;
 case 'account-toggle':state.search.accountIds=target.checked?[...new Set([...state.search.accountIds,target.value])]:state.search.accountIds.filter(x=>x!==target.value);{const accSpan=document.querySelector('[data-do="accounts-filter"] span');if(accSpan)accSpan.textContent=state.search.accountIds.length===accounts().length?'Todas las cuentas':`${state.search.accountIds.length} cuentas seleccionadas`;}pintaCuentaElegida();pintaResultados();break;
 case 'entry-account':state.entryAccount=target.value;if(state.entryDest===target.value)state.entryDest=accounts().find(x=>x.id!==target.value&&x.moneda===account(target.value)?.moneda)?.id||'';state.pendingRequestId=null;render({modalOnly:true});break;
 case 'entry-dest':state.entryDest=target.value;if(state.entryLink?.cardAccountId!==target.value)state.entryLink=null;state.pendingRequestId=null;render({modalOnly:true});break;
 case 'entry-category':state.entryCategory=target.value;state.pendingRequestId=null;updateEntryCategoryBadge();break;
 case 'entry-note':state.entryNote=target.value;state.pendingRequestId=null;updateEntryCommitmentHint();break;
 case 'entry-date':state.entryDate=target.value;state.pendingRequestId=null;updateEntryCommitmentHint();break;
 case 'entry-medio':state.entryMedio=target.value;state.pendingRequestId=null;updateEntryCommitmentHint();break;
 case 'entry-currency':state.entryCurrency=target.value==='USD'?'USD':'DOP';state.pendingRequestId=null;render({modalOnly:true});break;
 case 'entry-rate':state.entryRate=String(target.value||'').trim();state.pendingRequestId=null;{const fx=document.getElementById('entry-fx-preview');if(fx)fx.innerHTML=entryFxPreviewHtml()}break;
 case 'debt-nombre':state.commitmentForm.nombre=target.value;state.pendingRequestId=null;break;
 case 'debt-acreedor':state.commitmentForm.acreedor=target.value;state.pendingRequestId=null;break;
 case 'debt-keywords':state.commitmentForm.palabrasClave=target.value;state.pendingRequestId=null;break;
 case 'debt-monto':state.commitmentForm.monto=target.value;state.pendingRequestId=null;break;
 case 'debt-categoria':state.commitmentForm.categoriaId=target.value;state.pendingRequestId=null;break;
 case 'debt-proxima':state.commitmentForm.proximaFecha=target.value;state.pendingRequestId=null;break;
 case 'debt-frecuencia':state.commitmentForm.frecuencia=target.value;state.pendingRequestId=null;render({modalOnly:true});break;
 case 'debt-metodo':state.commitmentForm.metodoPago=target.value;state.pendingRequestId=null;break;
 case 'debt-dia1':state.commitmentForm.diaMes1=target.value;state.pendingRequestId=null;break;
 case 'debt-dia2':state.commitmentForm.diaMes2=target.value;state.pendingRequestId=null;break;
 case 'debt-variable':state.commitmentForm.montoVariable=target.checked;state.pendingRequestId=null;break;
 case 'debt-emitida':state.commitmentForm.emitidaEn=target.value;state.pendingRequestId=null;break;
 case 'debt-factura':state.commitmentForm.numeroFactura=target.value;state.pendingRequestId=null;break;
 case 'debt-nota':state.commitmentForm.nota=target.value;state.pendingRequestId=null;break;
 case 'debt-delete-reason':state.debtDeleteReason=target.value;break;
}}
function handleInput(e){const n=e.target.name;if(e.target.dataset?.auMonto){autoDe().montos[e.target.dataset.auMonto]=e.target.value;return}if(n==='qa-fecha'){cambiaQuitar(e.target.value);return}if(/^yp-/.test(n||'')){if(['yp-monto','yp-fecha','yp-proxima'].includes(n))cambiaYaPague(n,e.target,false);return}if(/^(cuota|vence)-/.test(n||'')&&!['checkbox'].includes(e.target.type)&&n!=='cuota-modo'){cambiaCuota(n,e.target);return}if(n==='an-otro'&&state.anula)state.anula={...state.anula,otro:e.target.value,error:''};if(n==='search-query'){state.search={...state.search,query:e.target.value};pintaResultados()}if(n==='debt-delete-reason')state.debtDeleteReason=e.target.value;if(n==='entry-note'){state.entryNote=e.target.value;state.pendingRequestId=null;if(state.entryType==='gasto'&&window.DcarelaCategoryLinker?.resolveClientExpenseCategory){const sel=document.getElementById('entry-category');const auto=window.DcarelaCategoryLinker.resolveClientExpenseCategory({categoria_id:'',descripcion:e.target.value},entryCats().filter(c=>c.tipo==='gasto'));if(auto?.matchedBy==='keyword'&&auto.categoria_id&&sel&&sel.value!==auto.categoria_id){state.entryCategory=auto.categoria_id;sel.value=auto.categoria_id;updateEntryCategoryBadge();}}updateEntryCommitmentHint();}const debtMap={'debt-nombre':'nombre','debt-acreedor':'acreedor','debt-keywords':'palabrasClave','debt-monto':'monto','debt-factura':'numeroFactura','debt-nota':'nota','debt-dia1':'diaMes1','debt-dia2':'diaMes2'};if(Object.hasOwn(debtMap,n)){state.commitmentForm[debtMap[n]]=e.target.value;state.pendingRequestId=null;}}
let signingIn=false,seenAuthUid;
async function handleSubmit(e){
 if(e.target.id==='ventas-search'){
  e.preventDefault();buscaVentas($('ventas-query').value.trim().slice(0,80));$('facturador-results-heading')?.focus();return;
 }
 if(e.target.id==='facturador-search'){
  e.preventDefault();
  facturadorView.search=e.target.elements.namedItem('facturador-query').value.trim().slice(0,120);
  facturadorView.page=0;
  render({quiet:true,mainOnly:true});
  $('facturador-results-heading')?.focus();
  return;
 }
 if(e.target.id==='login-form'){
 e.preventDefault();if(state.loginBusy)return;
 const email=e.target.querySelector('[name="login-email"]').value.trim();
 const password=e.target.querySelector('[name="login-password"]').value;
 if(!isLive){
  state.loginEmail=email;state.loginError='';state.loginBusy=false;state.authRequired=false;
  params.delete('login');history.replaceState(null,'',`${location.pathname}?${params.toString()}`);
  render();note(`Acceso a ${branchDisplayName()} (Vista previa)`);return;
 }
 state.loginEmail=email;state.loginError='';state.loginBusy=true;signingIn=true;render();
 try{const api=window.DcarelaFirebase;if(!api?.signIn)throw new Error('auth/unavailable');await api.signIn(email,password);seenAuthUid=api.getCurrentUser()?.uid;signingIn=false;state.loginBusy=false;await load({reset:true});}
 catch(error){signingIn=false;state.loginBusy=false;state.loginError=error?.code==='offline_login_unavailable'?error.message:String(error?.code||'').startsWith('auth/')?'No se pudo iniciar sesión. Comprueba el correo y la contraseña.':'No se pudo iniciar sesión. Comprueba la conexión e inténtalo de nuevo.';render();}
 return;
 }if(e.target.id!=='search-form')return;e.preventDefault();state.search.query=e.target.querySelector('[name="search-query"]').value;
 if(state.search.from>state.search.to){note('El inicio no puede ser posterior al fin.');return}if(state.search.accountIds.length===0){note('Seleccione al menos una cuenta.');return}if(state.search.from<`${initialMonth}-01`)await ensureFullHistory({silentRender:false});state.searched=true;updateSearchResultsInPlace()}
function stepSwipe(kind,step){navigationDirection=step;if(kind==='month'){state.month=nMonth(state.month,step);state.day=`${state.month}-01`;if(state.tab==='finance'&&!state.route){if(state.month<initialMonth)ensureFullHistory();updateFinancePeriodInPlace({subBodyOnly:true,animateSub:false});return true;}}else if(kind==='view'){const index=Math.max(0,FINANCE_VIEWS.findIndex(([id])=>id===state.financeView));state.financeView=FINANCE_VIEWS[(index+step+FINANCE_VIEWS.length)%FINANCE_VIEWS.length][0];state.financeFilterOpen=false;if(state.tab==='finance'&&!state.route){if(['ano','personalizado'].includes(state.financeView))ensureFullHistory();updateFinancePeriodInPlace({subBodyOnly:true,animateSub:true});return true;}}else if(kind==='day'||kind==='day-loupe'){const nextDay=nDay(state.day,step);const shell=document.querySelector('.daily-loupe-shell');const fromIdx=Number.isFinite(shell?._loupePosIdx)?shell._loupePosIdx:Number(shell?.dataset.centerIndex||DAY_LOUPE_RADIUS);if(shell&&state.tab==='finance'&&state.financeView==='diario'){glideLoupeTo(shell,fromIdx,fromIdx+step,()=>commitDaySelectionInPlace(nextDay,{recenterLoupe:true}));return true;}state.day=nextDay;state.month=state.day.slice(0,7);}else if(kind==='tab'){const tabs=['home','finance','debts','facturador','more'];const next=tabs.indexOf(state.tab)+step;if(next<0||next>=tabs.length){navigationDirection=0;return false}openTab(tabs[next]);return true;}render();return true}
let swipeStart=null,swipeSuppressClickUntil=0;
function beginSwipe(target,id,x,y){
 if(state.modal||state.route||state.loading||state.error||state.authRequired||target.closest('input,select,textarea,a,[contenteditable],.bottom-nav,.daily-loupe-shell,.segment-wrap,.v3526-seg-tabs'))return;
 const zone=target.closest('[data-swipe]'),main=target.closest('main.page');
 if(zone||main)swipeStart={id,kind:zone?.dataset.swipe||(state.tab==='finance'?'view':'tab'),x,y,page:main,active:false,canceled:false};
}
function restoreSwipePage(start){
 const page=start.page;if(!page?.isConnected||!start.active||reducedMotion())return;
 clearTimeout(page._swipeRestoreTimer);
 page.style.transition='transform .28s cubic-bezier(.16,1,.3,1),opacity .28s ease';
 page.style.transform='translate3d(0,0,0)';page.style.opacity='1';
 page._swipeRestoreTimer=setTimeout(()=>{if(page.isConnected){page.style.removeProperty('transition');page.style.removeProperty('transform');page.style.removeProperty('opacity');page.style.removeProperty('will-change')}},300);
}
function trackSwipe(id,x,y,event){
 const start=swipeStart;if(!start||start.id!==id||start.canceled)return;
 const dx=x-start.x,dy=y-start.y;
 if(!start.active){if(Math.abs(dx)<9&&Math.abs(dy)<9)return;if(Math.abs(dy)>Math.abs(dx)*1.15){start.canceled=true;return}start.active=true}
 if(event.cancelable)event.preventDefault();
 if(!start.page?.isConnected||reducedMotion())return;
 clearTimeout(start.page._swipeRestoreTimer);
 const offset=Math.sign(dx)*Math.min(start.kind==='day'?22:36,Math.abs(dx)*(start.kind==='day'?.2:.28));
 start.page.style.transition='none';start.page.style.willChange='transform,opacity';
 start.page.style.transform=`translate3d(${offset}px,0,0)`;
 start.page.style.opacity=String(1-Math.min(.12,Math.abs(offset)/800));
}
function finishSwipe(id,x,y){
 if(!swipeStart||swipeStart.id!==id)return false;
 const start=swipeStart;swipeStart=null;
 const dx=x-start.x,dy=y-start.y;
 if(start.canceled||Math.abs(dx)<45||Math.abs(dx)<Math.abs(dy)*1.3){restoreSwipePage(start);return false}
 swipeSuppressClickUntil=Date.now()+180;
 if(!stepSwipe(start.kind,dx<0?1:-1)){restoreSwipePage(start);return false}
 return true;
}
// Safari en iPhone puede cancelar Pointer Events al iniciar un gesto nativo.
// Touch Events manejan el dedo; Pointer Events quedan para ratón y lápiz.
document.addEventListener('touchstart',e=>{if(e.touches.length!==1)return;const t=e.touches[0];beginSwipe(e.target,t.identifier,t.clientX,t.clientY)},{passive:true});
document.addEventListener('touchmove',e=>{if(e.touches.length!==1)return;const t=e.touches[0];trackSwipe(t.identifier,t.clientX,t.clientY,e)},{passive:false});
document.addEventListener('touchend',e=>{if(e.changedTouches.length!==1)return;const t=e.changedTouches[0];if(finishSwipe(t.identifier,t.clientX,t.clientY)&&e.cancelable)e.preventDefault()},{passive:false});
document.addEventListener('touchcancel',()=>{if(swipeStart)restoreSwipePage(swipeStart);swipeStart=null},{passive:true});
document.addEventListener('pointerdown',e=>{if(e.pointerType==='touch'||e.button!==0)return;beginSwipe(e.target,e.pointerId,e.clientX,e.clientY)});
document.addEventListener('pointermove',e=>{if(e.pointerType==='touch'||!e.buttons)return;trackSwipe(e.pointerId,e.clientX,e.clientY,e)});
document.addEventListener('pointerup',e=>{if(e.pointerType==='touch')return;finishSwipe(e.pointerId,e.clientX,e.clientY)});
document.addEventListener('pointercancel',e=>{if(e.pointerType!=='touch'&&swipeStart){restoreSwipePage(swipeStart);swipeStart=null}});
document.addEventListener('click',handleClick);
// Lo plegado recuerda si quedó abierto al repintarse. «toggle» no burbujea: se escucha en captura.
document.addEventListener('toggle',e=>{const d=e.target;const id=d?.dataset?.plegado;if(!id)return;(state.abiertos||={})[id]=d.open;if(!d.open)(state.cerradas||={})[id]=d.dataset.firma||''},true);
document.addEventListener('change',handleChange);
document.addEventListener('input',handleInput);
document.addEventListener('submit',handleSubmit);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&state.modal)closeModal();const zone=e.target.closest?.('[data-swipe]');if(zone&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){e.preventDefault();stepSwipe(zone.dataset.swipe,(zone.dataset.swipe==='day-loupe'?e.key==='ArrowRight':e.key==='ArrowLeft')?1:-1)}});
// ---- el día cambia con la app abierta (República Dominicana)
// Solo avanza lo que seguía en su valor de fábrica: lo que la persona eligió o escribió se queda.
let diaPorPintar=false;
const tareaAMedias=()=>!!document.querySelector('#v3526NewTaskForm [name="task-title"]')?.value?.trim();
function refrescaDia(ahora=new Date(),porReloj=false){
 // Al volver a la app también se leen los datos (refrescaDatos, más abajo); el reloj no.
 if(!porReloj)globalThis.DcarelaRefrescaDatos?.();
 const hoy=core.businessDay(ahora);
 if(hoy!==today){
  const antes=today,mesAntes=initialMonth,finAntes=initialMonthEnd;
  today=hoy;initialMonth=hoy.slice(0,7);initialMonthEnd=monthEndOf(initialMonth);
  if(state.month===mesAntes&&state.day===antes){state.month=initialMonth;state.day=today}
  if(state.year===antes.slice(0,4))state.year=today.slice(0,4);
  if(state.customFrom===`${mesAntes}-01`&&state.customTo===antes){state.customFrom=`${initialMonth}-01`;state.customTo=today}
  if(!state.searched&&state.search.from===`${mesAntes}-01`&&state.search.to===finAntes)state.search={...state.search,from:`${initialMonth}-01`,to:initialMonthEnd};
  diaPorPintar=true;
 }
 // Con una hoja abierta o un campo en uso no se repinta: se hace en la siguiente vuelta.
 if(!diaPorPintar||state.modal||state.loading||isEditingField()||tareaAMedias())return;
 diaPorPintar=false;
 if(state.month<initialMonth)ensureFullHistory();
 render({quiet:true});
}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refrescaDia()});
window.addEventListener('focus',()=>refrescaDia());
window.addEventListener('pageshow',()=>refrescaDia());
setInterval(()=>refrescaDia(undefined,true),60000);
// ---- fin del día
// La carga completa gasta datos y ocupa al servidor del negocio: solo al volver tras más de un minuto, cuando las consultas pequeñas ven un
// cambio y, si no, cada cinco minutos. Nunca con la pantalla oculta, ni encima de una hoja o de lo que se está escribiendo.
const puedeLeer=()=>isLive&&document.visibilityState==='visible'&&Boolean(state.data)&&!state.modal&&!state.loading&&!state.busy&&!financeLoadInFlight&&!state.financeChecking&&!state.copyAt&&!['bancos','inventario','conciliar'].includes(state.route)&&!isEditingField()&&!tareaAMedias();
const desdeLaUltima=()=>Date.now()-Math.max(lastLoadedAt,ultimoIntento);
function refrescaDatos(porCambio){
 if(!puedeLeer()||porCambio!==true&&desdeLaUltima()<60000)return;
 ultimoIntento=Date.now();void load({silent:true,automatico:true});
}
function refrescaPoco(){
 if(!puedeLeer())return;
 if(desdeLaUltima()>=5*60000)refrescaDatos(true);else void leeAuto(false,true);
}
globalThis.DcarelaRefrescaDatos=refrescaDatos;
window.addEventListener('focus',refrescaDatos);
window.addEventListener('pageshow',refrescaDatos);
setInterval(refrescaPoco,60000);
// La comprobación de conexión no recarga la aplicación ni busca una nueva versión.
if(isLive && window.DCARELA_NUBE_URL){
 setInterval(checkFinanceConnection,25000);
 window.addEventListener('focus',checkFinanceConnection);
 window.addEventListener('online',checkFinanceConnection);
 window.addEventListener('online',()=>{recurEnvia()});
 window.addEventListener('offline',()=>{
  if(state.data){state.financeChecking=true;announceFinanceConnection(false);}
 });
}
if('serviceWorker' in navigator&&location.protocol!=='file:'&&!emulatorWritesAllowed()){
 navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(reg=>{swRegistration=reg;watchAppUpdate(reg);reg.update().catch(()=>{});}).catch(()=>{});
 navigator.serviceWorker.addEventListener('controllerchange',()=>{triggerSingleUpdateReload();});
}
if (!isLive) window.__DCARELA_UI_DEBUG={state,render,openModal,openTab}; // Solo demo.
if (isLive && window.DcarelaFirebase?.onAuthStateChanged) {
 window.DcarelaFirebase.onAuthStateChanged(user => {
  const uid=user?.uid || null;
  if (seenAuthUid === undefined) {seenAuthUid=uid;return;}
  if (uid === seenAuthUid || signingIn) return;
  if (seenAuthUid === null && uid && (state.loading || state.data) && !state.authRequired) {
   seenAuthUid=uid;
   return;
  }
  if (!uid && typeof window.DcarelaFirebase.waitForAuthState === 'function') {
   window.DcarelaFirebase.waitForAuthState(1500).then(confirmed => {
    const confirmedUid=confirmed?.uid || null;
    if (confirmedUid === seenAuthUid) return;
    seenAuthUid=confirmedUid;
    load({reset:true});
   }).catch(()=>{});
   return;
  }
  seenAuthUid=uid;
  load({reset:true});
 });
}
function openRoute(route){navigationDirection=1;state.route=String(route||'');state.tab='more';state.modal=null;render();window.scrollTo(0,0)}
function openPrefilledEntry(opts={}){state.entryType=opts.type==='ingreso'||opts.type==='transferencia'?opts.type:'gasto';state.entryDigits=opts.cents?String(Math.max(0,Math.round(Number(opts.cents)))):'';state.entryNote=String(opts.note||'').slice(0,180);state.entryDate=/^\d{4}-\d{2}-\d{2}$/.test(String(opts.date||''))?opts.date:core.businessDay(new Date());state.entryLink=opts.link||null;state.pendingRequestId=null;const type=state.entryType;state.entryAccount=opts.accountId||lastAccount(type)||state.entryAccount;if(type==='transferencia'){const a=account(state.entryAccount);state.entryDest=opts.destId||accounts().find(x=>x.id!==a?.id&&x.moneda===a?.moneda)?.id||'';}else{state.entryCategory=opts.categoryId||entryCats().find(c=>c.tipo===type)?.id||'';}openModal('entry')}
function applyDemoCut(cut={},opts={}){
 if(isLive||!state.data)return {ok:false};
 const hasManual=opts.manualAmountCentavos!==null&&opts.manualAmountCentavos!==undefined&&Number.isFinite(Number(opts.manualAmountCentavos))&&Number(opts.manualAmountCentavos)>=0;
 const transfer=cut.kind==='cash_cut'?(hasManual?Math.round(Number(opts.manualAmountCentavos)):Math.max(0,Math.round(Number(cut.transferCentavos||0)))):0;
 const accts=accounts();
 const isDopCash=a=>a.tipo==='efectivo'&&String(a.moneda||'DOP').toUpperCase()==='DOP'&&!/caja\s*chica|d[oó]lar|usd/i.test(String(a.nombre||''));
 const cash=accts.find(a=>isDopCash(a)&&a.incluir_en_total!==false)||accts.find(isDopCash)||accts.find(a=>a.tipo==='efectivo'&&a.incluir_en_total!==false)||accts.find(a=>a.tipo==='efectivo');
 const petty=accts.find(a=>a.tipo==='efectivo'&&a.incluir_en_total===false);
 if(transfer>0&&cash){
  if(petty)petty.saldo_actual_centavos=Math.max(0,Number(petty.saldo_actual_centavos||0)-transfer);
  cash.saldo_actual_centavos=Number(cash.saldo_actual_centavos||0)+transfer;
  const movId=`demo-cut-${String(cut.id||Date.now())}`;
  if(!(state.data.movements||[]).some(m=>m.id===movId)){
   state.data.movements=[{id:movId,business_id:state.business,fecha:cut.date||today,tipo:'transferencia',origen:'cash_cut',afecta_resultado:false,estado:'registrado',moneda:'DOP',cuenta_id:petty?.id||cash.id,cuenta_destino_id:cash.id,monto_centavos:transfer,descripcion:`${hasManual?'Traspaso corte (otra cantidad)':'Traspaso corte confirmado'} · ${cut.title||'Caja'}`},...(state.data.movements||[])];
  }
 }
 render({quiet:true});
 return {ok:true,transferCentavos:transfer,manualAmountUsed:hasManual,sinMovimiento:transfer===0,newCashBalance:cash?accountBalance(cash):null};
}
window.DcarelaPintaCobros=pintaCobros;
window.addEventListener('dcarela:finanzas-rendered',pintaCobros);
window.DcarelaFinanzasReload=()=>load({silent:Boolean(state.data)});
window.DcarelaMotionRefresh=(scope,opts)=>{choreographElements(scope,opts);animateCountUps(scope);window.DcarelaMovimiento?.restaurarTransiciones?.(document);window.DcarelaMovimiento?.sincronizarSegmentados?.(document);};
window.DcarelaAppleMotion={presets:motionPresets,reducedMotion:motionReduced,springProgress:appleSpringProgress,stop:motionStop,stopInside:motionStopInside,motion:appleMotion,reveal:motionReveal,pop:motionPop,glassExpand:motionGlassExpand,revealText:motionRevealText,enterScreen:motionEnterScreen,count:motionCount,animateCountUps,wrapMotionWords,applyApplePress,stopScopeAnimations};
window.DcarelaFinanzasActions={openTab,openRoute,openPrefilledEntry,applyDemoCut,setTheme,render,checkAndApplyAppUpdate,APP_VERSION,branchDisplayName,isPlazaBranch,getSnapshot:()=>({state,isLive,canWriteCuts:!isLive||(!state.copyAt&&!state.financeChecking&&canRegister()),canReviewPosCuts:(!state.copyAt||conCola())&&!state.financeChecking&&canReviewPosCuts(),enCola:conCola(),anotaEnCola,cortesEnEspera:new Set((state.cola||[]).filter(x=>enEspera(x)&&x.cuerpo.action==='pwaReviewPosCut').map(x=>x.cuerpo.id)),accounts:accounts(),categories:cats(),business:state.business,branchAppKind,branchDisplayName:branchDisplayName(),moreItems:moreItemsVisibles()})};
iniciarMovimiento();
load();
