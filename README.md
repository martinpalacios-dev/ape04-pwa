# ape04-pwa · AutoGestión Ventas (PWA móvil)

PWA de la Guía Práctica 4 (UTA) y **único cliente que registra ventas**. Con usuario y contraseña obtiene su propio JWT por `POST /oauth/token` (nunca uno copiado de Postman), muestra los vehículos **DISPONIBLES** y los compradores reales y registra la venta con `POST /api/ventas`, enviando `Authorization: Bearer` e `Idempotency-Key`. Es instalable, se adapta a teléfono, tableta y escritorio, y todo pasa por **NGINX**.

Hecha con HTML, CSS y JavaScript puro (módulos ES), con Vite como servidor de desarrollo y empaquetador. No usa frameworks.

## Pruebas de la guía que cubre

| Prueba | Cómo se reproduce |
|---|---|
| P07 Login válido | Iniciar sesión con `usuario_operador` |
| P08 Login inválido o JWT vencido | Contraseña errónea · o con `?evidencia=1`: «Invalidar el token en memoria» y navegar |
| P09 Venta válida | Asistente: vehículo → comprador → «Confirmar venta» (HTTP 201) |
| P10 Reintento con misma clave y cuerpo | Con `?evidencia=1`, tras una venta registrada: «Reenviar la misma operación» (HTTP 200, sin duplicar) · también «Reintentar» tras un corte o un 5xx |
| P11 Misma clave con otro cuerpo | Con `?evidencia=1`: «Reutilizar la clave anterior con otro vehículo» (HTTP 409) |
| P12 Vehículo no disponible | Vender un vehículo que otro canal vendió antes: «Venta rechazada» |
| P13 Rol sin permiso | Iniciar sesión con `usuario_admin` o `usuario_consulta` y `?evidencia=1`: HTTP 403 |

## Requisitos

- Node.js 22.12 o superior y npm (lo exige Vitest 5, usado en las pruebas).
- Backend en ejecución: MySQL, RabbitMQ, API Java A (8092) y B (8093), notificaciones (8095), FastAPI (8000) y **NGINX (8090)**.

## Configuración (sin secretos)

El navegador solo habla con el origen de la PWA (puerto 5174). El **proxy de Vite** reenvía `/oauth` y `/api` a NGINX, así que no hace falta CORS y el secreto del cliente OAuth sigue en NGINX.

Por defecto el destino es `http://127.0.0.1:8090`. Para cambiarlo, copie la plantilla y edítela:

```bash
cp .env.example .env      # APE04_API_URL=http://127.0.0.1:8090
```

## Instalación y ejecución

```bash
npm install
npm run dev         # desarrollo: http://localhost:5174 (sin service worker)
```

Para probar la **PWA instalable** (service worker, manifiesto y botón «Instalar») use la versión compilada:

```bash
npm run build
npm run preview     # http://localhost:5174 con el mismo proxy hacia NGINX
```

- Instalación: el navegador solo permite instalar desde un **origen seguro**. `http://localhost:5174` cuenta como seguro; una IP de la red local en HTTP (`http://192.168.x.x:5174`) **no**.
- Celular real: el servidor escucha en la red (`host: true`). Desde el teléfono, en la misma Wi-Fi, abra `http://IP-DE-LA-PC:5174`. Las peticiones llegan a NGINX a través del proxy de la PC, así que NGINX puede seguir escuchando solo en 127.0.0.1. En ese caso la app funciona, pero no se instala (no es un origen seguro). Para el informe se puede usar el modo móvil de las herramientas del navegador (F12 → dispositivo).
- Modo evidencia (para el informe): `http://localhost:5174/?evidencia=1`. Ver abajo.

Otros comandos:

```bash
npm test            # pruebas unitarias (Vitest): lector de errores e Idempotency-Key
npm run iconos      # vuelve a generar los PNG a partir de public/icons/icon.svg (sharp)
```

## Estructura

```
ape04-pwa/
├── index.html
├── vite.config.js            Puerto 5174, host true y proxy /oauth y /api hacia NGINX
├── public/
│   ├── manifest.webmanifest  Nombre, colores, start_url, íconos 192/512 y maskable
│   ├── sw.js                 Service worker: cachea solo el shell, nunca /api ni /oauth
│   └── icons/                icon.svg y PNG generados
├── scripts/generar-iconos.mjs
├── src/
│   ├── main.js               Estructura, navegación, sesión, avisos y modo evidencia
│   ├── pwa.js                Registro del service worker, aviso de nueva versión e instalación
│   ├── styles.css            Identidad visual común, diseño mobile-first y modo oscuro
│   ├── api/                  http.js (timeout 10 s, UTF-8, errores) y servicios.js
│   ├── lib/                  errores.js, idempotencia.js, formato.js
│   ├── state/                sesion.js (token solo en memoria) y app.js
│   ├── ui/                   dom.js (sin innerHTML con datos) y componentes.js
│   └── views/                login, vender (asistente), mis-ventas y perfil
└── tests/                    Vitest
```

## Flujo de venta e idempotencia

1. **Vehículo**: tarjetas de los vehículos DISPONIBLES, con búsqueda por marca, modelo o placa.
2. **Comprador**: se cargan de 50 en 50 («Cargar más»), con búsqueda por nombre, documento o correo.
3. **Resumen**: vehículo, comprador y precio de catálogo informativo (el servidor fija el precio real), con aviso de acción irreversible. Se puede volver atrás sin perder lo elegido.

La `Idempotency-Key` (UUID) se genera al llegar al resumen para ese par vehículo-comprador y **se reutiliza en cada reintento**. Solo cambia si cambia el vehículo o el comprador, o tras un resultado definitivo.

| Respuesta | Qué muestra la app |
|---|---|
| 201 | «Venta registrada», con número, estado, precio acordado y notificación |
| 200 | «Esta venta ya estaba registrada» (reintento idempotente, sin duplicar) |
| 202 | «Venta aceptada, pendiente de confirmación»; consulta `GET /api/ventas/{id}` cada 3 s hasta 10 veces y muestra el estado real |
| VENTA_RECHAZADA (404, 409 o 422) | «Venta rechazada» con el detalle del servidor; refresca el catálogo y ofrece elegir otro vehículo |
| COMPRADOR_NO_EXISTE | Ofrece elegir otro comprador |
| CLAVE_REUTILIZADA (409) | «Esta operación ya se usó con otros datos» e «Iniciar nueva operación» |
| 401 | Pide iniciar sesión sin perder lo elegido; «Reintentar» usa la misma clave |
| 403 | «Su rol no permite esta acción» |
| 5xx, corte de red o más de 10 s | **Resultado incierto**: no genera clave nueva; «Reintentar» (misma clave y cuerpo) y «Revisar mis ventas» |

## Seguridad

- Token **solo en memoria**: nunca en localStorage, sessionStorage, IndexedDB, cookies, la URL ni la consola. Al recargar la página hay que volver a iniciar sesión.
- La contraseña se borra del campo tras cada intento. El login no envía cabecera `Authorization`: NGINX inyecta el secreto del cliente.
- El service worker **no guarda** respuestas de `/api/*` ni de `/oauth/*`: sin conexión no se muestran datos ficticios y aparece «Sin conexión: no se pueden registrar ventas», con la venta deshabilitada.
- El rol solo habilita o deshabilita controles: el backend es la autoridad (solo OPERADOR puede vender).
- Los datos del servidor se insertan como texto (`textContent`), nunca como HTML.
- Para capturas de la pestaña Red, cubra la cabecera `Authorization` y el `access_token` de la respuesta de login.

## Modo evidencia (`?evidencia=1`)

Solo existe con ese parámetro:
- Panel «Actividad HTTP» con método, ruta, código, milisegundos e Idempotency-Key de cada petición, **sin token ni contraseña**.
- «Reenviar la misma operación (misma clave y cuerpo)» en la pantalla de venta registrada (P10, devuelve 200 con la venta existente).
- «Reutilizar la clave anterior con otro vehículo» (P11, devuelve 409).
- «Invalidar el token en memoria» (P08, la siguiente petición da 401 y se ve el flujo de sesión vencida).
- «Confirmar venta» habilitado también para roles distintos de OPERADOR, para demostrar el 403 del backend (P13).

## Diseño adaptable

- **Teléfono** (< 720 px): barra de navegación inferior al alcance del pulgar, barra fija con «Atrás» y «Continuar», objetivos táctiles de 44 a 48 px y márgenes seguros (`safe-area-inset`).
- **Tableta** (≥ 720 px): navegación en la cabecera y detalle de venta fijo a la derecha.
- **Escritorio** (≥ 1080 px): resumen lateral fijo de la selección en el asistente.
- **Login** (≥ 900 px): panel de marca a la izquierda, como en el cliente Windows Forms.
- Misma identidad visual que el cliente Windows Forms: tema claro, azul marino sólido, tarjetas blancas con borde fino y Segoe UI. Respeta las animaciones reducidas (`prefers-reduced-motion`).
- Verificado sin desplazamiento horizontal en 320, 360, 390, 768, 1280 y 1920 px.

## Heurísticas de Nielsen aplicadas

| Heurística | Dónde se aplica |
|---|---|
| 1. Visibilidad del estado | Indicador «Paso n de 3», esqueletos de carga, contador de disponibles y cargados, reloj de sesión con aviso a los 2 min, sondeo «consulta n de 10», código HTTP y tiempo en cada resultado |
| 2. Correspondencia con el mundo real | Placa con formato de placa, precios en USD, fechas locales, estados con nombres comunes |
| 3. Control y libertad | Volver a cualquier paso anterior sin perder lo elegido, cancelar la reautenticación, «Nueva venta» |
| 4. Consistencia y estándares | Misma paleta, insignias y mensajes que los demás clientes; navegación fija; patrones de móvil estándar |
| 5. Prevención de errores | Solo vehículos DISPONIBLES, «Continuar» inactivo sin selección, resumen con aviso de acción irreversible, sin doble envío, venta deshabilitada sin conexión o sin rol |
| 6. Reconocimiento antes que recuerdo | Resumen lateral de la selección, tarjetas con todos los datos, búsqueda visible, etiquetas siempre visibles |
| 7. Flexibilidad y eficiencia | Búsqueda instantánea, doble toque para elegir y avanzar, accesos directos del manifiesto (Vender, Mis ventas), instalación como aplicación |
| 8. Diseño estético y minimalista | Una tarea por paso, jerarquía clara y mucho espacio en blanco |
| 9. Diagnóstico y recuperación de errores | Resultado incierto explicado con «Reintentar» seguro, venta rechazada con alternativa, detalles técnicos plegables, sesión vencida sin perder datos |
| 10. Ayuda y documentación | Ayuda de estados en Perfil, ayudas bajo cada campo, explicación del resultado incierto |

Principios adicionales: **Fitts** (botones grandes y barra de acciones al alcance del pulgar), **Hick** (tres pasos con pocas opciones cada uno), **Gestalt** (tarjetas y agrupación), **accesibilidad** (`aria-live`, foco al cambiar de paso, «Saltar al contenido», contraste de 4.5:1, estados con símbolo y texto además del color, `autocomplete` e `inputmode`).
