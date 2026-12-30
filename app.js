const $ = id => document.getElementById(id);
const leer = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; } };
const guardar = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const dia = iso => { if (!iso) return ''; const d = new Date(iso); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

function inicial() {
  const barriles = {}, chicos = { 3: '30L', 6: '30L', 7: '20L', 8: '', 9: '', 10: '', 11: '20L', 12: '20L' };
  for (let n = 1; n <= 34; n++) barriles[n] = { numero: String(n), tamano: chicos[n] ?? '50L' };
  return { barriles, sabores: [] };
}
let datos = leer('dg_datos', inicial());
let cola = leer('dg_cola', []);
let API_URL = localStorage.getItem('dg_url') || '';
let choques = leer('dg_choques', []);
let marcados = null, editando = false, ocupado = false, error = '';

function aplicar(op) {
  if (op.sabor !== undefined) {
    if (!datos.sabores.some(s => s.toLowerCase() === op.sabor.toLowerCase())) datos.sabores.push(op.sabor);
    return;
  }
  const b = datos.barriles[op.numero] ??= { numero: String(op.numero) };
  for (const [k, v] of Object.entries(op.cambios)) if (!(op.soloSiVacio && b[k])) b[k] = v;
}
function encolar(...ops) {
  ops.forEach(op => { aplicar(op); cola.push(op); });
  guardar('dg_datos', datos); guardar('dg_cola', cola);
  pintar(); sincronizar();
}
// "antes" es el valor que veía la persona: con eso la planilla detecta choques
const cambio = (numero, cambios, visto = datos.barriles[numero] || {}) => ({
  numero: String(numero), cambios, ts: new Date().toISOString(),
  antes: Object.fromEntries(Object.keys(cambios).map(k => [k, visto[k] || '']))
});
const pedir = async (url, ops) => {
  const r = await (await fetch(url, { method: 'POST', body: JSON.stringify({ ops }) })).json();
  if (!r.barriles) throw new Error();
  return r;
};

async function sincronizar() {
  if (ocupado || !API_URL) return estado();
  ocupado = true; estado();
  const enviados = cola.length, url = API_URL;
  try {
    const r = await pedir(url, cola.slice(0, enviados));
    if (url === API_URL) {
      const previo = JSON.stringify(datos);
      cola = cola.slice(enviados);
      datos = { barriles: r.barriles, sabores: r.sabores };
      cola.forEach(aplicar);
      for (const c of r.choques || []) choques = [...choques.filter(x => x.numero !== c.numero || x.campo !== c.campo), c];
      guardar('dg_datos', datos); guardar('dg_cola', cola); guardar('dg_choques', choques);
      pintarChoques();
      if (!editando && JSON.stringify(datos) !== previo) pintar();
    }
    error = '';
  } catch { error = 'Sin conexión, reintentando'; }
  ocupado = false; estado();
  if (!error && cola.length) sincronizar();
}
function estado() {
  $('estado').textContent = !API_URL ? '' : error || (cola.length ? 'Guardando…' : 'Sincronizado');
}
const NOMBRES = { sabor: 'Sabor', ubicacion: 'Ubicación', envasado: 'Envasado', tamano: 'Tamaño' };
function pintarChoques() {
  $('choques').innerHTML = choques.map((c, i) => `<div class="choque"><b>Barril ${esc(c.numero)}, ${NOMBRES[c.campo]}</b><br>Otra persona lo cambió antes que vos. Ahora dice “${esc(c.actual || 'vacío')}” y vos pusiste “${esc(c.mio || 'vacío')}”.<br><button data-i="${i}">Dejar el actual</button><button data-i="${i}" data-mio="1">Usar el mío</button></div>`).join('');
}
function avisar(t) { $('aviso').textContent = t; clearTimeout(avisar.t); avisar.t = setTimeout(() => $('aviso').textContent = '', 3000); }

function opciones(sel, primera) {
  const v = sel.value;
  sel.innerHTML = `<option value="">${primera}</option>` + [...datos.sabores].sort().map(s => `<option>${esc(s)}</option>`).join('');
  sel.value = v;
}
function pintar() {
  $('conectar').hidden = !!API_URL; $('cambiarUrl').hidden = !API_URL;
  if (!API_URL) { $('lista').hidden = $('detalle').hidden = true; return estado(); }
  const id = location.hash.match(/^#barril\/(\d+)/)?.[1];
  $('lista').hidden = !!id; $('detalle').hidden = !id;
  id ? pintarDetalle(id) : pintarLista();
  estado();
}
function pintarLista() {
  opciones($('fSabor'), 'Todos'); opciones($('mSabor'), 'Elegir sabor');
  const sabor = $('fSabor').value, campo = $('fCampo').value, desde = $('fDesde').value, hasta = $('fHasta').value;
  const lista = Object.values(datos.barriles).filter(b => {
    const f = campo === 'modificado' ? dia(b.modificado) : b.envasado;
    return (!sabor || b.sabor === sabor) && (!desde || (f && f >= desde)) && (!hasta || (f && f <= hasta));
  }).sort((a, b) => a.numero - b.numero);
  $('resumen').textContent = lista.length ? `${lista.length} barriles` : 'Ningún barril coincide. Probá quitar filtros.';
  $('grilla').innerHTML = lista.map(b => `<button class="barril ${b.sabor ? 'lleno' : ''} ${marcados?.has(b.numero) ? 'marcado' : ''}" data-n="${esc(b.numero)}"><strong>${esc(b.numero)}</strong><span>${esc(b.sabor || 'Sin sabor')}</span><span>${esc(b.tamano)}</span></button>`).join('');
  $('masivo').hidden = !marcados;
  $('cuantos').textContent = `${marcados?.size || 0} seleccionados`;
  $('seleccionar').textContent = marcados ? 'Cancelar selección' : 'Seleccionar varios';
}
function pintarDetalle(n) {
  const b = datos.barriles[n], f = $('ficha');
  editando = false;
  $('titulo').textContent = `Barril ${n}`;
  f.hidden = !b;
  $('mod').textContent = !b ? 'Este barril todavía no existe. Creálo con “Nuevo barril” en el inicio.'
    : b.modificado ? `Modificado el ${new Date(b.modificado).toLocaleString('es-AR')}` : 'Sin modificaciones';
  if (!b) return;
  opciones(f.elements.sabor, 'Sin sabor');
  for (const k of ['sabor', 'ubicacion', 'envasado', 'tamano']) f.elements[k].value = b[k] || '';
  f.dataset.n = n;
  f.visto = { ...b };
}

$('ir').onsubmit = e => {
  e.preventDefault();
  const n = Number($('num').value);
  if (!datos.barriles[n]) return avisar(`El barril ${n} no existe`);
  $('num').value = ''; location.hash = `barril/${n}`;
};
$('nuevoBarril').onclick = () => {
  const sugerido = Math.max(0, ...Object.keys(datos.barriles).map(Number)) + 1;
  const n = Number(prompt('Número del barril nuevo', sugerido));
  if (!n) return;
  if (!Number.isInteger(n) || n < 1) return avisar('Usá un número entero mayor que cero');
  if (datos.barriles[n]) return avisar(`El barril ${n} ya existe`);
  const tamano = prompt('Tamaño', '50L');
  if (tamano === null) return;
  encolar(cambio(n, { tamano: tamano.trim() }));
  location.hash = `barril/${n}`;
};
$('nuevoSabor').onclick = () => {
  const s = prompt('Nombre del sabor nuevo')?.trim().replace(/^[=+]+/, '').slice(0, 80);
  if (s) { encolar({ sabor: s }); avisar(`Sabor “${s}” creado`); }
};
$('seleccionar').onclick = () => { marcados = marcados ? null : new Set(); pintar(); };
$('grilla').onclick = e => {
  const n = e.target.closest('[data-n]')?.dataset.n;
  if (!n) return;
  if (!marcados) return location.hash = `barril/${n}`;
  marcados.has(n) ? marcados.delete(n) : marcados.add(n);
  pintar();
};
$('masivo').onsubmit = e => {
  e.preventDefault();
  if (!marcados.size) return avisar('Tocá los barriles que querés cambiar');
  const extra = $('mFecha').value ? { envasado: $('mFecha').value } : {};
  const ops = [...marcados].map(n => cambio(n, { sabor: $('mSabor').value, ...extra }));
  marcados = null; encolar(...ops); avisar(`Sabor asignado a ${ops.length} barriles`);
};
$('filtros').onchange = pintar;
$('limpiar').onclick = () => { $('fSabor').value = $('fDesde').value = $('fHasta').value = ''; pintar(); };
$('ficha').oninput = () => editando = true;
$('ficha').onsubmit = e => {
  e.preventDefault();
  const f = e.target, b = f.visto, c = {};
  for (const k of ['sabor', 'ubicacion', 'envasado', 'tamano']) if (f.elements[k].value.trim() !== (b[k] || '')) c[k] = f.elements[k].value.trim();
  if (Object.keys(c).length) { encolar(cambio(f.dataset.n, c, b)); avisar('Cambios guardados'); }
  else { editando = false; pintar(); }
};
$('vaciar').onclick = () => {
  if (confirm('¿Quitar el sabor y la fecha de envasado?')) encolar(cambio($('ficha').dataset.n, { sabor: '', envasado: '' }));
};
$('conectar').onsubmit = async e => {
  e.preventDefault();
  const url = $('url').value.trim();
  if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(url)) return avisar('La dirección tiene que terminar en /exec');
  avisar('Conectando…');
  try { await pedir(url, []); } catch { return avisar('No responde. Revisá la dirección y los permisos.'); }
  API_URL = url; localStorage.setItem('dg_url', url); avisar('Conectado');
  pintar(); sincronizar();
};
$('cambiarUrl').onclick = () => {
  if (!confirm('¿Desconectar este equipo de la planilla actual?')) return;
  localStorage.removeItem('dg_url'); API_URL = ''; error = ''; pintar();
};
$('choques').onclick = e => {
  const { i, mio } = e.target.dataset;
  if (i === undefined) return;
  const [c] = choques.splice(Number(i), 1);
  guardar('dg_choques', choques); pintarChoques();
  if (mio) encolar(cambio(c.numero, { [c.campo]: c.mio }, { [c.campo]: c.actual }));
};

// Pasa los datos de la versión anterior (guardados en cada equipo) al formato nuevo
if (!localStorage.getItem('dg_migrado')) {
  const ops = [];
  for (let n = 1; n <= 34; n++) for (const [viejo, nuevo] of [['estilo', 'sabor'], ['ubicacion', 'ubicacion']]) {
    const t = localStorage.getItem(n + viejo);
    if (!t) continue;
    const [, valor, d, m, a, h, min] = t.match(/^(.*) \| (\d+)\/(\d+)\/(\d+) (\d+):(\d+)$/) || [null, t];
    const cambios = { [nuevo]: valor };
    if (a) cambios.modificado = new Date(a, m - 1, d, h, min).toISOString();
    if (nuevo === 'sabor') ops.push({ sabor: valor });
    ops.push({ numero: String(n), cambios, soloSiVacio: true });
  }
  localStorage.setItem('dg_migrado', '1');
  if (ops.length) { ops.forEach(op => { aplicar(op); cola.push(op); }); guardar('dg_datos', datos); guardar('dg_cola', cola); }
}
window.onhashchange = () => { pintar(); sincronizar(); };
window.ononline = window.onfocus = sincronizar;
setInterval(() => { if (!document.hidden) sincronizar(); }, 15000);
pintarChoques(); pintar(); sincronizar();
