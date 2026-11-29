# DSS Gestión Académica — FCA UV Región Xalapa (HTML / CSS / JavaScript)

Proyecto web modular desarrollado **100% en HTML5, CSS3 y JavaScript (ES6+)** sin necesidad de instalar .NET ni servidores complejos.

## Estructura del proyecto
- `index.html` — Estructura principal de la aplicación.
- `css/styles.css` — Estilos institucionales UV y animaciones.
- `js/data.js` — Estado inicial, inventario con códigos UV y persistencia automática en `localStorage`.
- `js/mascots.js` — Avatares vectoriales de **Liz** (Femenino) y **Lucio** (Masculino).
- `js/charts.js` — Gráficas con Chart.js y Cubo OLAP 3D isométrico interactivo.
- `js/app.js` — Lógica completa de los 4 roles, CRUDs, tickets, notificaciones y simulador.
- `database/schema_referencia.sql` — Script SQL opcional por si deseas conectar MySQL o SQL Server más adelante.

## Cómo ejecutarlo en VS Code (sin errores)
1. Descomprime el archivo `.zip` y abre la carpeta `DSS_FCA_UV_Web` en **Visual Studio Code**.
2. **Opción más rápida:** Haz doble clic directo en `index.html` para abrirlo en tu navegador.
3. **Opción recomendada en VS Code:** Instala la extensión **Live Server**, haz clic derecho sobre `index.html` y elige **Open with Live Server**.
