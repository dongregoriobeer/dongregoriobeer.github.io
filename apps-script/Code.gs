const COLS = ['numero', 'tamano', 'sabor', 'ubicacion', 'envasado', 'modificado'];

// Ejecutar una sola vez desde el editor
function instalar() {
  const ss = SpreadsheetApp.getActive();
  const b = ss.getSheetByName('Barriles') || ss.insertSheet('Barriles');
  const s = ss.getSheetByName('Sabores') || ss.insertSheet('Sabores');
  b.getRange('A:F').setNumberFormat('@');
  s.getRange('A:A').setNumberFormat('@');
  if (b.getLastRow() > 0) return;
  const chicos = { 3: '30L', 6: '30L', 7: '20L', 8: '', 9: '', 10: '', 11: '20L', 12: '20L' };
  const filas = [COLS];
  for (let n = 1; n <= 34; n++) filas.push([String(n), n in chicos ? chicos[n] : '50L', '', '', '', '']);
  b.getRange(1, 1, filas.length, COLS.length).setValues(filas);
  s.getRange('A1').setValue('nombre');
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const req = JSON.parse(e.postData.contents);
    const ss = SpreadsheetApp.getActive();
    const hb = ss.getSheetByName('Barriles'), hs = ss.getSheetByName('Sabores');
    const barriles = {};
    hb.getDataRange().getDisplayValues().slice(1).filter(f => f[0]).forEach(f => {
      barriles[f[0]] = Object.fromEntries(COLS.map((c, i) => [c, f[i]]));
    });
    const sabores = hs.getDataRange().getDisplayValues().slice(1).map(f => f[0]).filter(String);

    const choques = {};
    (req.ops || []).forEach(op => {
      if (op.sabor !== undefined) {
        const nombre = limpiar(op.sabor);
        if (nombre && !sabores.some(x => x.toLowerCase() === nombre.toLowerCase())) sabores.push(nombre);
        return;
      }
      const n = String(Number(op.numero));
      if (!(Number(n) > 0)) return;
      const b = barriles[n] = barriles[n] || { numero: n, tamano: '', sabor: '', ubicacion: '', envasado: '', modificado: '' };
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
      if (sabores.length) hs.getRange(2, 1, sabores.length, 1).setValues(sabores.map(x => [x]));
    }
    return json({ barriles, sabores, choques: Object.values(choques) });
  } finally {
    lock.releaseLock();
  }
}
const limpiar = v => String(v).trim().replace(/^[=+]+/, '').slice(0, 80);
const json = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
