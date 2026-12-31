const COLS = ['numero', 'tamano', 'estilo', 'ubicacion', 'envasado', 'modificado'];

// Devuelve la hoja; si no existe la crea, y si está vacía le pone los títulos
function hoja(ss = SpreadsheetApp.getActive(), nombre = 'Barriles', titulos = COLS) {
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
  hb.getRange('C1').setValue('estilo');
  return { hb, hs };
}

// Opcional: la página también crea las hojas sola
function instalar() {
  preparar();
}

// Permite probar la URL desde el navegador
function doGet() {
  return doPost({ postData: { contents: '{}' } });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    // También acepta cambios enviados por equipos que todavía no se actualizaron
    const req = JSON.parse(e.postData.contents.replace(/"sabor":/g, '"estilo":'));
    const { hb, hs } = preparar();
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
