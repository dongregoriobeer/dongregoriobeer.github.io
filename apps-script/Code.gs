const COLS = ['numero', 'tamano', 'estilo', 'ubicacion', 'envasado', 'modificado'];

// Renombra la hoja y la columna de una planilla creada con la versión anterior
function migrar(ss = SpreadsheetApp.getActive()) {
  const vieja = ss.getSheetByName('Sabores');
  if (!vieja || ss.getSheetByName('Estilos')) return;
  vieja.setName('Estilos');
  ss.getSheetByName('Barriles').getRange('C1').setValue('estilo');
}

// Ejecutar una sola vez desde el editor
function instalar() {
  const ss = SpreadsheetApp.getActive();
  migrar(ss);
  const b = ss.getSheetByName('Barriles') || ss.insertSheet('Barriles');
  const s = ss.getSheetByName('Estilos') || ss.insertSheet('Estilos');
  b.getRange('A:F').setNumberFormat('@');
  s.getRange('A:A').setNumberFormat('@');
  if (b.getLastRow() > 0) return;
  b.getRange(1, 1, 1, COLS.length).setValues([COLS]);
  s.getRange('A1').setValue('nombre');
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    // También acepta cambios enviados por equipos que todavía no se actualizaron
    const req = JSON.parse(e.postData.contents.replace(/"sabor":/g, '"estilo":'));
    const ss = SpreadsheetApp.getActive();
    migrar(ss);
    const hb = ss.getSheetByName('Barriles'), hs = ss.getSheetByName('Estilos');
    const barriles = {};
    hb.getDataRange().getDisplayValues().slice(1).filter(f => f[0]).forEach(f => {
      barriles[f[0]] = Object.fromEntries(COLS.map((c, i) => [c, f[i]]));
    });
    const estilos = hs.getDataRange().getDisplayValues().slice(1).map(f => f[0]).filter(String);

    const choques = {};
    (req.ops || []).forEach(op => {
      if (op.estilo !== undefined) {
        const nombre = limpiar(op.estilo);
        if (nombre && !estilos.some(x => x.toLowerCase() === nombre.toLowerCase())) estilos.push(nombre);
        return;
      }
      const n = String(Number(op.numero));
      if (!(Number(n) > 0)) return;
      const b = barriles[n] = barriles[n] || { numero: n, tamano: '', estilo: '', ubicacion: '', envasado: '', modificado: '' };
      let aplicado = false;
      Object.keys(op.cambios).forEach(k => {
        if (!COLS.includes(k) || k === 'numero' || k === 'modificado') return;
        const nuevo = limpiar(op.cambios[k]);
        if (op.soloSiVacio && b[k]) return;
        // Choque: otra persona cambió este dato desde que se lo vio
        if (op.antes && b[k] !== op.antes[k] && b[k] !== nuevo) {
          choques[n + k] = { numero: n, campo: k, mio: nuevo, actual: b[k] };
          return;
        }
        delete choques[n + k];
        b[k] = nuevo;
        aplicado = true;
      });
      const ts = limpiar(op.ts || op.cambios.modificado || '');
      if (aplicado && ts > b.modificado) b.modificado = ts;
    });

    if ((req.ops || []).length) {
      const filas = Object.values(barriles).sort((a, b) => a.numero - b.numero).map(b => COLS.map(c => b[c]));
      if (hb.getLastRow() > 1) hb.getRange(2, 1, hb.getLastRow() - 1, COLS.length).clearContent();
      if (filas.length) hb.getRange(2, 1, filas.length, COLS.length).setValues(filas);
      if (estilos.length) hs.getRange(2, 1, estilos.length, 1).setValues(estilos.map(x => [x]));
    }
    return json({ barriles, estilos, choques: Object.values(choques) });
  } finally {
    lock.releaseLock();
  }
}
const limpiar = v => String(v).trim().replace(/^[=+]+/, '').slice(0, 80);
const json = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
