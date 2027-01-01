const COLS = ['numero', 'tamano', 'estilo', 'ubicacion', 'envasado', 'modificado', 'por', 'autores'];
const AV = ['id', 'fecha', 'tipo', 'barril', 'campo', 'actual', 'autor', 'otro', 'quien', 'para'];

// Devuelve la hoja; si no existe la crea, y si está vacía le pone los títulos
function hoja(ss, nombre, titulos) {
  const h = ss.getSheetByName(nombre) || ss.insertSheet(nombre);
  if (h.getLastRow() === 0) {
    h.getRange(1, 1, h.getMaxRows(), titulos.length).setNumberFormat('@');
    h.getRange(1, 1, 1, titulos.length).setValues([titulos]);
  }
  return h;
}

function preparar() {
  const ss = SpreadsheetApp.getActive();
  if (!ss) throw new Error('Abrí Apps Script desde la planilla: Extensiones → Apps Script');
  const vieja = ss.getSheetByName('Sabores');
  if (vieja && !ss.getSheetByName('Estilos')) vieja.setName('Estilos');
  const hb = hoja(ss, 'Barriles', COLS), hs = hoja(ss, 'Estilos', ['nombre']);
  // Agrega las columnas nuevas a planillas ya creadas
  if (hb.getRange('H1').getValue() !== 'autores') {
    hb.getRange('G:H').setNumberFormat('@');
    hb.getRange(1, 1, 1, COLS.length).setValues([COLS]);
  }
  return { hb, hs, ha: hoja(ss, 'Avisos', AV) };
}

// Opcional: la página también crea las hojas sola
function instalar() {
  preparar();
}

// Permite probar la URL desde el navegador
function doGet() {
  return doPost({ postData: { contents: '{}' }, parameter: {} });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    // También acepta cambios enviados por equipos que todavía no se actualizaron
    const req = JSON.parse(e.postData.contents.replace(/"sabor":/g, '"estilo":'));
    const { hb, hs, ha } = preparar();
    const user = limpiar((e.parameter || {}).user || '') || 'Sin nombre';
    const igual = (a, b) => a.toLowerCase() === b.toLowerCase();
    let avisos = ha.getDataRange().getDisplayValues().slice(1).filter(f => f[0])
      .map(f => Object.fromEntries(AV.map((c, i) => [c, f[i]])));
    const ahora = new Date().toISOString();
    const barriles = {};
    hb.getDataRange().getDisplayValues().slice(1).filter(f => f[0]).forEach(f => {
      barriles[f[0]] = Object.fromEntries(COLS.map((c, i) => [c, f[i]]));
    });
    const estilos = hs.getDataRange().getDisplayValues().slice(1).map(f => f[0]).filter(String);

    (req.ops || []).forEach(op => {
      if (op.estilo !== undefined) {
        const nombre = limpiar(op.estilo);
        if (nombre && !estilos.some(x => igual(x, nombre))) estilos.push(nombre);
        return;
      }
      const n = String(Number(op.numero));
      if (!(Number(n) > 0)) return;
      const b = barriles[n] = barriles[n] || Object.fromEntries(COLS.map(c => [c, c === 'numero' ? n : '']));
      const autores = JSON.parse(b.autores || '{}');
      let aplicado = false;
      Object.keys(op.cambios).forEach(k => {
        if (!['tamano', 'estilo', 'ubicacion', 'envasado'].includes(k)) return;
        const nuevo = limpiar(op.cambios[k]), previo = b[k], autor = autores[k] || b.por || 'Alguien';
        // Avisa a todos los que participaron en este dato
        const avisar = (tipo, actual, de, otro, quien) => {
          const id = (op.id || ahora) + n + k;
          if (avisos.some(a => a.id === id)) return;
          const para = [user, autor];
          avisos.filter(a => a.barril === n && a.campo === k && Date.parse(ahora) - Date.parse(a.fecha) < 864e5)
            .forEach(a => para.push(...a.para.split('|')));
          avisos.push({ id, fecha: ahora, tipo, barril: n, campo: k, actual, autor: de, otro, quien,
            para: para.filter((x, i) => para.findIndex(y => igual(x, y)) === i).join('|') });
        };
        // Choque: el dato cambió desde que esta persona lo vio
        if (op.antes && previo !== op.antes[k] && previo !== nuevo) return avisar('choque', previo, autor, nuevo, user);
        if (previo === nuevo) return;
        if (op.resuelve) avisar('reemplazo', nuevo, user, previo, autor);
        b[k] = nuevo;
        autores[k] = user;
        aplicado = true;
      });
      if (aplicado) {
        b.autores = JSON.stringify(autores);
        const ts = limpiar(op.ts || ahora);
        if (ts > b.modificado) { b.modificado = ts; b.por = user; }
      }
    });

    if ((req.ops || []).length) {
      const filas = Object.values(barriles).sort((a, b) => a.numero - b.numero).map(b => COLS.map(c => b[c]));
      if (hb.getLastRow() > 1) hb.getRange(2, 1, hb.getLastRow() - 1, COLS.length).clearContent();
      if (filas.length) hb.getRange(2, 1, filas.length, COLS.length).setValues(filas);
      if (estilos.length) hs.getRange(2, 1, estilos.length, 1).setValues(estilos.map(x => [x]));
      // Los avisos se guardan 7 días
      avisos = avisos.filter(a => Date.parse(ahora) - Date.parse(a.fecha) < 7 * 864e5);
      if (ha.getLastRow() > 1) ha.getRange(2, 1, ha.getLastRow() - 1, AV.length).clearContent();
      if (avisos.length) ha.getRange(2, 1, avisos.length, AV.length).setValues(avisos.map(a => AV.map(c => a[c])));
    }
    return json({ barriles, estilos, avisos: avisos.filter(a => a.para.split('|').some(x => igual(x, user))) });
  } finally {
    lock.releaseLock();
  }
}
const limpiar = v => String(v).trim().replace(/^[=+]+/, '').slice(0, 80);
const json = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
