# Conteo de Frutos — Frutea Group

PWA para contar frutos por **planta completa** en ciruela, kiwi, pera Packham's y uva de mesa.
Mismo esquema que QC Cosecha:

| Página | Quién | Cómo entra | Qué puede hacer |
|---|---|---|---|
| `index.html` | Trabajadores | Sin login (sesión anónima automática) + su nombre | Contar, enviar, ver y corregir **solo sus labores**, ver su resumen |
| `admin.html` | cespinoza / rosorio | Correo y contraseña | Crear/editar/ocultar cuarteles, ver todas las labores, detalle, borrar, exportar a Excel |

Archivos: `index.html`, `admin.html`, `comun.js` (configuración compartida: especies, variedades, admins), `estilos.css`, `sw.js`, `manifest.json`, `logo-frutea.png`, `icon-*.png`.

Para agregar un administrador: súmalo en `ADMINS` de `comun.js` **y** en `esAdminFrutos()` de las reglas.

## Colecciones en Firestore (proyecto conteo-de-dardos)

- `cuartelesFrutos`: cuarteles (solo admin escribe; los trabajadores los leen para elegir).
- `conteosFrutos`: una labor por documento, con `muestras[]` (una por planta) y `entradas[]` (cada ingreso parcial con hora). Lleva `creadoPorUid` = teléfono que la envió.
- `borradoresFrutos`: conteo a medio hacer de cada teléfono.

## Reglas

Publicar `firestore.rules` completo en Firestore → Reglas (incluye dardos, QC y multiresiduo sin cambios).

## Ojo

- "Mis labores" depende del teléfono: si el trabajador borra los datos del navegador o cambia de teléfono, ya no ve ni corrige sus labores anteriores (el admin sí las ve).
- La primera vez que se abre en un teléfono necesita señal un momento; después funciona sin señal.
