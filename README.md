# Barriles DonGregorio

## Activar la sincronización (una sola vez)
1. Creá una planilla nueva en Google Sheets.
2. Extensiones → Apps Script. Borrá lo que hay y pegá `apps-script/Code.gs`.
3. Guardá.
4. Elegí la función `instalar`, tocá Ejecutar y autorizá.
5. Implementar → Nueva implementación → Aplicación web. Ejecutar como: **Yo**. Acceso: **Cualquier usuario**.
6. Subí los archivos a GitHub y borrá `Barriles/`, `index.css` y `config.js` del repositorio.
7. En cada equipo, abrí la página y pegá la URL que termina en `/exec` (una sola vez).

La URL funciona como contraseña: quien la tenga puede modificar los datos. No la subas a GitHub.

Si cambiás `Code.gs`: Implementar → Administrar implementaciones → Editar → Versión nueva.

## QR
No hay que reimprimir etiquetas: `404.html` toma `/Barriles/N.html` y abre el barril N.
