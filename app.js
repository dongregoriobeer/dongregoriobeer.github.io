const $ = id => document.getElementById(id);
const leer = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; } };
const guardar = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const dia = iso => { if (!iso) return ''; const d = new Date(iso); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

const inicial = () => ({ barriles: {}, estilos: [] });
// Convierte lo guardado cuando los estilos se llamaban de otra forma
for (const k of ['dg_datos', 'dg_cola']) {
  const t = localStorage.getItem(k);
  if (t) localStorage.setItem(k, t.replace(/"sabores":/g, '"estilos":').replace(/"sabor":/g, '"estilo":').replace(/"campo":"sabor"/g, '"campo":"estilo"'));
}
let datos = leer('dg_datos', inicial());
let cola = leer('dg_cola', []);
// Se guarda como .../exec?user=Nombre. Sin ese dato se vuelve a la pantalla de la planilla
let [API_URL, consulta] = (localStorage.getItem('dg_url') || '').split('?');
let avisos = leer('dg_avisos', []), vistos = leer('dg_vistos', []);
let USER = new URLSearchParams(consulta).get('user') || '';
let marcados = null, editando = false, ocupado = false, error = '';

function aplicar(op) {
  if (op.estilo !== undefined) {
    if (!datos.estilos.some(s => s.toLowerCase() === op.estilo.toLowerCase())) datos.estilos.push(op.estilo);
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
  numero: String(numero), cambios, id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), ts: new Date().toISOString(),
  antes: Object.fromEntries(Object.keys(cambios).map(k => [k, visto[k] || '']))
});
const pedir = async (url, ops, user = USER) => {
  const r = await (await fetch(`${url}?user=${encodeURIComponent(user)}`, { method: 'POST', body: JSON.stringify({ ops }) })).json();
  if (!r.barriles || !r.estilos || !r.avisos) throw new Error();
  return r;
};

async function sincronizar() {
  if (ocupado || !API_URL || !USER) return estado();
  ocupado = true; estado();
  const enviados = cola.length, url = API_URL;
  try {
    const r = await pedir(url, cola.slice(0, enviados));
    if (url === API_URL) {
      const previo = JSON.stringify(datos);
      cola = cola.slice(enviados);
      datos = { barriles: r.barriles, estilos: r.estilos };
      cola.forEach(aplicar);
      avisos = r.avisos;
      guardar('dg_datos', datos); guardar('dg_cola', cola); guardar('dg_avisos', avisos);
      pintarAvisos();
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
const NOMBRES = { estilo: 'Estilo', ubicacion: 'Ubicación', envasado: 'Envasado', tamano: 'Tamaño' };
function pintarAvisos() {
  const yo = x => x.toLowerCase() === USER.toLowerCase();
  const q = v => `“${esc(v || 'vacío')}”`;
  $('choques').innerHTML = avisos.filter(a => !vistos.includes(a.id)).map(a => {
    const texto = a.tipo === 'choque'
      ? `${esc(a.quien)} y ${esc(a.autor)} cambiaron este dato a la vez. Quedó ${q(a.actual)} (${esc(a.autor)}); ${esc(a.quien)} había puesto ${q(a.otro)}.`
      : `${esc(a.autor)} reemplazó ${q(a.otro)} (de ${esc(a.quien)}) por ${q(a.actual)}.`;
    const usar = a.tipo === 'choque' && yo(a.quien) && datos.barriles[a.barril]?.[a.campo] !== a.otro;
    return `<div class="choque"><b>Barril ${esc(a.barril)}, ${NOMBRES[a.campo]}</b><br>${texto}<br><button data-id="${esc(a.id)}">Entendido</button>${usar ? `<button data-id="${esc(a.id)}" data-mio="1">Usar el mío</button>` : ''}</div>`;
  }).join('');
}
function avisar(t) { $('aviso').textContent = t; clearTimeout(avisar.t); avisar.t = setTimeout(() => $('aviso').textContent = '', 3000); }

function opciones(sel, primera) {
  const v = sel.value;
  sel.innerHTML = `<option value="">${primera}</option>` + [...datos.estilos].sort().map(s => `<option>${esc(s)}</option>`).join('');
  sel.value = v;
}
function pintar() {
  const listo = API_URL && USER;
  $('conectar').hidden = !!listo; $('cambiarUrl').hidden = !listo;
  if (!listo) {
    if (!$('url').value) $('url').value = API_URL;
    if (!$('usuario').value) $('usuario').value = localStorage.getItem('dg_user') || ''; $('lista').hidden = $('detalle').hidden = true; return estado(); }
  const id = location.hash.match(/^#barril\/(\d+)/)?.[1];
  $('lista').hidden = !!id; $('detalle').hidden = !id;
  id ? pintarDetalle(id) : pintarLista();
  estado();
}
function pintarLista() {
  editando = false;
  opciones($('fEstilo'), 'Todos'); opciones($('mEstilo'), 'Elegir estilo');
  const estilo = $('fEstilo').value, campo = $('fCampo').value, desde = $('fDesde').value, hasta = $('fHasta').value;
  const lista = Object.values(datos.barriles).filter(b => {
    const f = campo === 'modificado' ? dia(b.modificado) : b.envasado;
    return (!estilo || b.estilo === estilo) && (!desde || (f && f >= desde)) && (!hasta || (f && f <= hasta));
  }).sort((a, b) => a.numero - b.numero);
  $('resumen').textContent = lista.length ? `${lista.length} barriles` : Object.keys(datos.barriles).length ? 'Ningún barril coincide. Probá quitar filtros.' : 'Todavía no hay barriles. Tocá “Nuevo barril”.';
  $('grilla').innerHTML = lista.map(b => `<button class="barril ${b.estilo ? 'lleno' : ''} ${marcados?.has(b.numero) ? 'marcado' : ''}" data-n="${esc(b.numero)}"><strong>${esc(b.numero)}</strong><span>${esc(b.estilo || 'Sin estilo')}</span><span>${esc(b.tamano)}</span></button>`).join('');
  $('masivo').hidden = !marcados;
  $('cuantos').textContent = `${marcados?.size || 0} seleccionados`;
  $('seleccionar').textContent = marcados ? 'Cancelar selección' : 'Seleccionar varios';
}
function pintarDetalle(n) {
  const b = datos.barriles[n], f = $('ficha');
  editando = false;
  $('titulo').textContent = `Barril ${n}`;
  f.hidden = !b;
  $('crear').hidden = !!b;
  $('crear').onclick = () => encolar(cambio(n, { tamano: '50L' }));
  $('mod').textContent = !b ? 'Este barril todavía no existe.'
    : b.modificado ? `Modificado el ${new Date(b.modificado).toLocaleString('es-AR')}${b.por ? ` por ${b.por}` : ''}` : 'Sin modificaciones';
  if (!b) return;
  opciones(f.elements.estilo, 'Sin estilo');
  for (const k of ['estilo', 'ubicacion', 'envasado', 'tamano']) f.elements[k].value = b[k] || '';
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
$('nuevoEstilo').onclick = () => {
  const s = prompt('Nombre del estilo nuevo')?.trim().replace(/^[=+]+/, '').slice(0, 80);
  if (s) { encolar({ estilo: s }); avisar(`Estilo “${s}” creado`); }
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
  const ops = [...marcados].map(n => cambio(n, { estilo: $('mEstilo').value, ...extra }));
  marcados = null; encolar(...ops); avisar(`Estilo asignado a ${ops.length} barriles`);
};
$('filtros').onchange = pintar;
$('limpiar').onclick = () => { $('fEstilo').value = $('fDesde').value = $('fHasta').value = ''; pintar(); };
$('ficha').oninput = () => editando = true;
$('ficha').onsubmit = e => {
  e.preventDefault();
  const f = e.target, b = f.visto, c = {};
  for (const k of ['estilo', 'ubicacion', 'envasado', 'tamano']) if (f.elements[k].value.trim() !== (b[k] || '')) c[k] = f.elements[k].value.trim();
  if (Object.keys(c).length) { encolar(cambio(f.dataset.n, c, b)); avisar('Cambios guardados'); }
  else { editando = false; pintar(); }
};
$('vaciar').onclick = () => {
  if (confirm('¿Quitar el estilo y la fecha de envasado?')) encolar(cambio($('ficha').dataset.n, { estilo: '', envasado: '' }));
};
$('conectar').onsubmit = async e => {
  e.preventDefault();
  const [url, query] = $('url').value.trim().split('?');
  const user = ($('usuario').value.trim() || new URLSearchParams(query).get('user') || '').replace(/[|=+]/g, '').slice(0, 30);
  if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(url)) return avisar('La dirección tiene que terminar en /exec');
  if (!user) return avisar('Escribí tu nombre');
  avisar('Conectando…');
  try { await pedir(url, [], user); } catch { return avisar('No responde. Revisá la dirección y los permisos.'); }
  API_URL = url; USER = user;
  localStorage.setItem('dg_url', `${url}?user=${encodeURIComponent(user)}`); localStorage.setItem('dg_user', user); avisar('Conectado');
  pintar(); sincronizar();
};
$('cambiarUrl').onclick = () => {
  if (!confirm('¿Ir a la pantalla de la planilla?')) return;
  // Quita solo el nombre: la dirección queda en el campo
  localStorage.setItem('dg_url', API_URL); USER = ''; error = ''; $('url').value = API_URL; pintar();
};
$('choques').onclick = e => {
  const { id, mio } = e.target.dataset;
  const a = avisos.find(x => x.id === id);
  if (!a) return;
  vistos = [...vistos, id].slice(-200);
  guardar('dg_vistos', vistos); pintarAvisos();
  if (mio) encolar({ ...cambio(a.barril, { [a.campo]: a.otro }), resuelve: true });
};

// Descarta datos de la versión vieja que todavía no se habían subido
cola = cola.filter(op => !op.soloSiVacio);

window.onhashchange = () => { pintar(); sincronizar(); };
window.ononline = window.onfocus = sincronizar;
setInterval(() => { if (!document.hidden) sincronizar(); }, 15000);
pintarAvisos(); pintar(); sincronizar();