# 02 - Experiencia de Usuario (UX)

> **Proyecto**: Mi Empresa 360
> **Fase**: 2 de 5 — Experiencia de usuario y navegación
> **Estado**: Aprobado formalmente por el usuario  
> **Fecha de aprobación**: 2026-11-29  
> **Documento previo**: [01 - Núcleo y MVP](./01-nucleo-y-mvp.md)

---

## 1. Roles de Usuario y Permisos

### 1.1 Tipos de usuario

| Tipo | Descripción | Acceso |
| :--- | :--- | :--- |
| **Visitante anónimo** | Cliente final del negocio | Solo catálogo público, carrito, pedido y página de estado de su pedido |
| **Usuario autenticado sin empresa** | Persona registrada que aún no crea ni se une a una empresa | Asistente de creación de empresa, aceptación de invitaciones, su perfil y su configuración de IA |
| **Miembro de empresa** | Usuario con una membresía activa y un rol en una empresa | Según el rol, siempre dentro de la empresa activa |

### 1.2 Roles de empresa (modelo fijo y sencillo para el MVP)

Cada usuario tiene **un rol por empresa** (puede ser Propietario en su negocio y Vendedor en otro).

| Rol | Descripción | Permisos principales |
| :--- | :--- | :--- |
| **Propietario** | Creador de la empresa. Control total. Solo puede haber uno en el MVP. | Todo, incluida la gestión de administradores y la política de IA de la empresa |
| **Administrador** | Gestiona la operación diaria completa | Todo excepto modificar o desactivar al Propietario y cambiar la política de IA |
| **Vendedor** | Atiende clientes y vende | POS, sus propias ventas, clientes, cotizaciones, pedidos online, consulta de catálogo y stock (sin costos) |
| **Almacén** | Controla existencias | Inventario (entradas y ajustes), consulta de productos con costos, consulta de pedidos para prepararlos |

### 1.3 Matriz de permisos (se valida siempre en el backend)

Leyenda: ✅ permitido · 👁️ solo lectura · 🔸 restringido (ver nota) · ❌ sin acceso (oculto en el menú y bloqueado en el servidor)

| Permiso (código) | Propietario | Administrador | Vendedor | Almacén |
| :--- | :---: | :---: | :---: | :---: |
| `dashboard.view` | ✅ completo | ✅ completo | 🔸 ventas propias | 🔸 inventario |
| `company.settings` | ✅ | ✅ | ❌ | ❌ |
| `company.ai_policy` | ✅ | ❌ | ❌ | ❌ |
| `team.manage` | ✅ | 🔸 (no sobre el Propietario) | ❌ | ❌ |
| `products.manage` (crear/editar/precios) | ✅ | ✅ | ❌ | ❌ |
| `products.view` | ✅ | ✅ | 👁️ sin costos | 👁️ con costos |
| `inventory.manage` (entradas/ajustes) | ✅ | ✅ | ❌ | ✅ |
| `inventory.view` | ✅ | ✅ | 👁️ stock | ✅ |
| `customers.manage` | ✅ | ✅ | ✅ | ❌ |
| `sales.create` (POS) | ✅ | ✅ | ✅ | ❌ |
| `sales.view` | ✅ todas | ✅ todas | 🔸 solo propias | ❌ |
| `sales.void` (anular) | ✅ | ✅ | ❌ | ❌ |
| `sales.discount_override` (superar límite) | ✅ | ✅ | ❌ | ❌ |
| `quotes.manage` | ✅ | ✅ | ✅ | ❌ |
| `orders.manage` | ✅ | ✅ | ✅ | 👁️ |
| `finance.view` / `finance.manage` | ✅ | ✅ | ❌ | ❌ |
| `catalog.configure` (catálogo público y QR) | ✅ | ✅ | ❌ | ❌ |
| `assistant.use` | ✅ | ✅ | ✅ (herramientas según permisos) | ✅ (herramientas según permisos) |
| `audit.view` | ✅ | ✅ | ❌ | ❌ |
| Configuración personal de IA | ✅ propia | ✅ propia | ✅ propia | ✅ propia |

> [!IMPORTANT]
> Ocultar una opción del menú es solo una ayuda visual. La seguridad real está en el servidor: cada operación comprueba sesión, membresía activa en la empresa activa y permiso del rol. Los recursos de otra empresa responden como **«no encontrado» (404)** para no revelar su existencia.

---

## 2. Mapa de Navegación (Estructura de Pantallas)

```
Público
├── /                         Landing de presentación
├── /registro                 Registro
├── /ingresar                 Inicio de sesión
├── /invitacion/{token}       Aceptar invitación a una empresa
└── /c/{slug}                 Catálogo público de la empresa (móvil primero)
    ├── /c/{slug}/carrito     Carrito
    ├── /c/{slug}/checkout    Datos del pedido y forma de pago
    └── /c/{slug}/pedido/{token}  Confirmación y estado del pedido

Privado (/app) — requiere sesión
├── /app/onboarding           Crear primera empresa
├── /app/empresas             Seleccionar / cambiar empresa activa
├── /app/dashboard            Dashboard empresarial
├── Ventas
│   ├── /app/pos              Punto de venta
│   ├── /app/ventas           Historial de ventas  → /app/ventas/{id}
│   ├── /app/cotizaciones     Cotizaciones → /nueva, /{id}
│   └── /app/pedidos          Pedidos online → /{id}
├── Catálogo
│   ├── /app/productos        Productos y servicios → /nuevo, /{id}
│   └── /app/inventario       Existencias → /movimientos
├── /app/clientes             Clientes → /{id} (ficha e historial)
├── Finanzas
│   ├── /app/finanzas         Ingresos y gastos
│   └── /app/finanzas/resultados  Resultado operativo
├── /app/asistente            Asistente empresarial IA
├── Administración
│   ├── /app/configuracion/empresa   Datos e identidad visual
│   ├── /app/configuracion/catalogo  Catálogo público, enlace y QR
│   ├── /app/configuracion/equipo    Miembros e invitaciones
│   └── /app/configuracion/auditoria Registro de auditoría
└── Mi cuenta (menú de usuario)
    ├── /app/cuenta/perfil    Perfil y contraseña
    └── /app/cuenta/ia        Configuración personal de IA
```

### 2.1 Navegación lateral (sidebar)

Barra lateral colapsable, agrupada por módulos, con iconos y etiquetas. Solo muestra las entradas permitidas por el rol.

| Grupo | Entradas |
| :--- | :--- |
| **Inicio** | Dashboard |
| **Ventas** | Punto de venta · Ventas · Cotizaciones · Pedidos online (con contador de pendientes) |
| **Catálogo** | Productos y servicios · Inventario (con indicador de stock bajo) |
| **Clientes** | Clientes |
| **Finanzas** | Ingresos y gastos · Resultados |
| **Inteligencia** | Asistente IA |
| **Administración** | Empresa · Catálogo público · Equipo · Auditoría |

**Barra superior**: selector de empresa activa (logo + nombre), migas de pan, insignia del modo de IA (Simulado/Real), menú de usuario (Perfil, Configuración de IA, Cerrar sesión).

En tablets y móviles la barra lateral se convierte en un menú deslizable (*drawer*). En el POS la barra lateral se colapsa automáticamente para maximizar el área de venta.

---

## 3. Flujos de Interacción Principales

### Flujo 1: Registro y creación de la empresa
1. El usuario entra a `/` y pulsa **«Crear cuenta»**.
2. Completa nombre, correo, contraseña y confirmación; pulsa **«Registrarme»**.
3. El sistema valida (formato, longitud mínima, correo no repetido) y abre sesión.
4. Al no tener empresas, se redirige a `/app/onboarding`: nombre del negocio, tipo de actividad, moneda, zona horaria y slug sugerido para el catálogo.
5. Pulsa **«Crear empresa»**: el sistema crea la empresa, lo asigna como Propietario, crea categorías financieras predeterminadas y la marca como empresa activa.
6. Llega al dashboard con un estado vacío guiado: «Configura tu identidad», «Agrega tu primer producto», «Invita a tu equipo».

### Flujo 2: Invitar a un empleado
1. Propietario/Administrador abre **Equipo** → **«Invitar miembro»**.
2. Indica correo y rol; el sistema genera un enlace de un solo uso válido 7 días y lo muestra con botón **«Copiar enlace»** (no se envían correos en el MVP).
3. El empleado abre el enlace: si no tiene cuenta, se registra con el mismo correo; si ya la tiene, inicia sesión.
4. Pulsa **«Unirme a {Empresa}»**; el sistema crea la membresía con el rol indicado y marca la invitación como usada.
5. El empleado ve el menú limitado a su rol.

### Flujo 3: Venta en el punto de venta (flujo principal)
1. El vendedor abre **Punto de venta**.
2. Busca por nombre/SKU o filtra por categoría; toca los productos para añadirlos al carrito.
3. Ajusta cantidades (+/−), aplica descuento por línea o global (si supera su límite, el sistema lo bloquea con un mensaje).
4. Selecciona cliente (opcional; por defecto «Consumidor final») o lo crea rápidamente.
5. Pulsa **«Cobrar»**: modal con total, método (Efectivo / Tarjeta / Transferencia), importe recibido y cambio calculado.
6. Pulsa **«Confirmar venta»**: botón con estado de carga, protegido contra doble envío.
7. Pantalla de éxito: número de venta, **«Descargar ticket PDF»**, **«Imprimir»** y **«Nueva venta»**. El stock, las finanzas, el historial del cliente y el dashboard ya están actualizados.
8. Si falta stock: mensaje claro indicando el producto y las unidades disponibles; el carrito se conserva.

### Flujo 4: Cotización y conversión en venta
1. Abre **Cotizaciones** → **«Nueva cotización»**, elige cliente (obligatorio), añade productos/servicios, descuentos, notas y vigencia (por defecto según configuración).
2. Guarda como **Borrador**; descarga el **PDF** con la identidad visual de la empresa y la marca como **Enviada**.
3. Cuando el cliente acepta, pulsa **«Convertir en venta»**, elige método de pago y confirma.
4. Se genera la venta mediante el servicio único de ventas; la cotización queda **Convertida** con enlace a la venta. No puede convertirse de nuevo.

### Flujo 5: Pedido desde el catálogo público
1. El cliente escanea el QR o abre el enlace `/c/{slug}` en su móvil.
2. Navega por categorías, busca y añade productos al carrito (botón flotante con contador).
3. En **checkout** introduce nombre, teléfono, correo, entrega (recoger en tienda / envío con dirección), notas y acepta el aviso de privacidad.
4. Elige **«Pagar en línea»** (Stripe test) o **«Pagar al recibir»**.
5. Si paga en línea: redirección a Stripe Checkout (o a la pasarela simulada) → regreso a la página del pedido con estado **Pagado** cuando el pago se confirma.
6. Ve la confirmación con número de pedido y un enlace privado para consultar el estado.

### Flujo 6: Gestión del pedido online en el panel
1. El vendedor ve el contador de **Pedidos online** pendientes y abre el listado.
2. Abre el pedido: datos del cliente, productos, forma y estado de pago (ej. *Pagado* vía Stripe test o *Pendiente* si es contra entrega).
3. Cambia el estado: **Recibido → Confirmado → Preparado → Completado** (o **Cancelado**).
4. Al marcarlo **Completado** (entregado y cobrado), el sistema genera la venta (canal *Online*) con sus efectos en inventario, finanzas y cliente.
5. **Escenario de stock insuficiente en pedido pagado**: Si al intentar marcarlo como **Completado** se detecta que no hay existencias suficientes de algún producto (por ejemplo, debido a ventas en mostrador previas):
   - El sistema **bloquea la transición a Completado**, mantiene el pedido en estado previo y muestra una alerta clara indicando el producto y las unidades faltantes.
   - La venta no se crea y el cobro previo no se duplica.
   - El vendedor dispone de dos vías de resolución:
     a) **Reponer inventario**: registrar una entrada o ajuste de stock en el módulo de Inventario y pulsar de nuevo «Completar pedido».
     b) **Cancelar con reembolso**: cancelar el pedido indicando motivo «Sin existencias». Al tratarse de un pedido ya pagado, el estado de pago transiciona automáticamente a **Requiere reembolso** y se despliega un aviso destacado para que el administrador gestione la devolución del pago (en Stripe test o efectivo).

### Flujo 7: Configuración personal de IA
1. El usuario abre **Mi cuenta → Configuración de IA**. Ve una tarjeta de estado: *Modo: Simulado · API Key: No configurada · Modelo: —*.
2. Lee el aviso de consumo y privacidad, pega su API Key en un campo de tipo contraseña y elige un modelo de la lista; pulsa **«Guardar»**.
3. El sistema cifra la clave en el servidor y muestra *API Key: Configurada (termina en ••••1a2b)*. La clave nunca vuelve a mostrarse.
4. (Opcional) Pulsa **«Verificar conexión»** → diálogo de confirmación indicando que se realizará una llamada real con su cuenta → resultado: correcto / clave inválida / sin cuota / modelo no disponible.
5. Activa **Modo real** (interruptor deshabilitado mientras no haya API Key o la empresa no lo permita, con explicación).
6. Puede **«Sustituir clave»** o **«Eliminar clave»** (confirmación); al eliminarla vuelve automáticamente al modo simulado.

### Flujo 8: Consulta al asistente empresarial
1. El usuario abre **Asistente IA**; ve la insignia del modo y sugerencias («¿Cuánto vendí este mes?», «¿Qué productos están por agotarse?», «Dame 3 recomendaciones para mejorar el margen»).
2. Escribe una pregunta y la envía.
3. El asistente muestra un indicador de "pensando" y, al responder, chips con las consultas realizadas («Consultó: resumen de ventas · últimos 30 días»).
4. Si pide algo fuera de sus permisos (p. ej. un Vendedor pregunta por gastos) o una acción de escritura («elimina este producto»), el asistente lo rechaza con una explicación clara.
5. Ante fallo del modelo real (tiempo de espera, cuota), se muestra un mensaje comprensible con la opción de reintentar o cambiar a modo simulado.

---

## 4. Pantallas Clave y Componentes

### Pantalla: Dashboard empresarial
- **Objetivo**: ofrecer una visión rápida y accionable del negocio.
- **Elementos visibles**:
  - Filtro de periodo: Hoy · 7 días · 30 días · Este mes · Personalizado.
  - Tarjetas KPI: Ventas del periodo, Nº de ventas, Ticket promedio, Resultado operativo, Productos con stock bajo, Pedidos online pendientes, Cotizaciones abiertas (cada una con variación frente al periodo anterior).
  - Gráficos interactivos: Ventas por día (líneas), Ingresos vs. gastos por mes (barras), Top 5 productos (barras horizontales), Ventas por método de pago y por canal (anillo). Con tooltips, leyendas conmutables y clic para ir al listado filtrado.
  - Lista corta: Últimas ventas y alertas de stock.
- **Variantes por rol**: Vendedor ve solo sus ventas; Almacén ve indicadores de inventario.
- **Estados especiales**: *skeletons* de carga, estado vacío con acciones guiadas, error de carga con botón «Reintentar».

### Pantalla: Punto de venta (computadora y tablet)
- **Objetivo**: vender rápido, con mínimo número de toques.
- **Distribución**:
  - Escritorio/tablet horizontal: dos columnas — catálogo (izquierda, 60 %) y carrito (derecha, 40 %).
  - Tablet vertical: catálogo a pantalla completa y carrito en panel inferior expandible.
- **Elementos visibles**: buscador con foco automático (lector de código de barras compatible como teclado), chips de categoría, cuadrícula de tarjetas (imagen, nombre, precio, stock), carrito con líneas, controles +/−, descuento por línea y global, selector de cliente, desglose (subtotal, descuentos, impuestos incluidos, total) y botón **«Cobrar»** grande.
- **Modal de cobro**: método, importe recibido (con botones de importe rápido), cambio, **«Confirmar venta»**.
- **Estados especiales**: producto agotado (tarjeta deshabilitada), descuento fuera de límite, stock insuficiente al confirmar, envío en curso (botón bloqueado), venta confirmada (pantalla de éxito).
- **Accesibilidad táctil**: objetivos táctiles ≥ 44 × 44 px; atajos de teclado (F2 buscar, F9 cobrar).

### Pantalla: Productos y servicios
- **Objetivo**: mantener el catálogo único que alimenta POS, cotizaciones, inventario y catálogo público.
- **Elementos visibles**: tabla con búsqueda, filtros (tipo, categoría, activo, publicado), imagen miniatura, SKU, precio, stock y acciones; formulario con tipo (Producto/Servicio), nombre, SKU, categoría, descripción, precio final, costo, impuesto, control de stock, stock mínimo, imagen y casilla «Publicar en catálogo».
- **Estados especiales**: SKU duplicado, imagen no válida (tipo/tamaño), lista vacía con CTA.

### Pantalla: Inventario
- **Objetivo**: conocer y corregir existencias con trazabilidad.
- **Elementos visibles**: tabla de existencias con indicador de stock bajo; acciones **«Registrar entrada»** y **«Ajustar»** (motivo obligatorio); vista **Movimientos** (kárdex) filtrable por producto, tipo y fecha, con usuario, referencia (venta, anulación, ajuste) y stock resultante.
- **Estados especiales**: ajuste que dejaría stock negativo (bloqueado), sin movimientos.

### Pantalla: Clientes y ficha del cliente
- **Elementos visibles**: listado con búsqueda; ficha con datos de contacto, métricas (total comprado, nº de compras, ticket promedio, última compra) y pestañas Ventas · Cotizaciones · Pedidos online.
- **Estados especiales**: cliente sin historial, correo duplicado en la empresa.

### Pantalla: Ventas e historial
- **Elementos visibles**: tabla con número, fecha, cliente, vendedor, canal, método, total y estado; detalle con líneas, ticket PDF y botón **«Anular venta»** (solo Propietario/Administrador, motivo obligatorio y confirmación).
- **Estados especiales**: venta anulada (insignia y motivo), sin permisos.

### Pantalla: Cotizaciones
- **Elementos visibles**: listado con estado (Borrador, Enviada, Aceptada, Rechazada, Vencida, Convertida); editor con líneas, totales, vigencia y notas; acciones Descargar PDF, Marcar enviada/aceptada/rechazada, Convertir en venta.
- **Estados especiales**: cotización vencida (no convertible hasta renovar vigencia), ya convertida (solo lectura).

### Pantalla: Pedidos online
- **Elementos visibles**: tablero/listado por estado con contador; detalle con cliente, entrega, líneas, estado de pago (Pendiente, Pagado, Fallido, Requiere reembolso) y botones de transición de estado.
- **Estados especiales**: pedido pagado cancelado (aviso de reembolso manual en Stripe test), stock insuficiente al completar.

### Pantalla: Finanzas
- **Elementos visibles**: listado de movimientos (ingresos/gastos) con filtros de periodo, tipo y categoría; origen (Manual / Venta / Anulación); formulario de alta manual; vista **Resultados**: Ventas netas − Costo de ventas = Margen bruto − Gastos operativos = **Resultado operativo**, y vista de **Flujo de caja** (todos los ingresos − todos los gastos).
- **Estados especiales**: los movimientos automáticos no son editables (se explica que se corrigen anulando la venta).

### Pantalla: Configuración de empresa
- **Elementos visibles**: datos generales; identidad visual (logo, color primario y secundario con vista previa en vivo del botón, la barra lateral y el catálogo público; aviso si el contraste es insuficiente); parámetros (moneda, zona horaria, impuesto por defecto, descuento máximo del vendedor, vigencia de cotizaciones, pie de ticket); política de IA (solo Propietario): «Permitir el modo real de IA en esta empresa».

### Pantalla: Catálogo público — configuración, enlace y QR
- **Elementos visibles**: interruptor «Catálogo activo», slug editable con validación, mensaje de bienvenida, horario/contacto, enlace con botón **«Copiar»**, vista previa del QR y **«Descargar QR (PNG)»**, botón «Ver catálogo».
- **Consideración de entorno local para el código QR**:
  > [!NOTE]
  > El código QR codifica la URL pública completa configurada en `APP_URL` (por defecto `http://localhost:3000/c/{slug}`). En un entorno de desarrollo puramente local, un smartphone físico externo no podrá resolver `localhost`. Para demostraciones físicas desde un móvil en la misma red Wi-Fi, se documenta configurar temporalmente `APP_URL` con la IP local del equipo (ej. `http://192.168.1.50:3000`). En el curso, las demostraciones y pruebas del catálogo móvil se realizan prioritariamente mediante las herramientas de emulación de dispositivos móviles del navegador o el navegador integrado de Antigravity.

### Pantalla: Catálogo público (móvil primero)
- **Elementos visibles**: cabecera con logo y colores de la empresa, buscador, chips de categoría, tarjetas de producto en 2 columnas (imagen, nombre, precio, «Agregar»), indicador «Agotado», botón flotante del carrito, pie con contacto.
- **Estados especiales**: catálogo desactivado o slug inexistente (página amable 404), carrito vacío, producto agotado entre la selección y el pedido.

### Pantalla: Configuración personal de IA
- **Elementos visibles**: tarjeta de estado (modo, API Key configurada sí/no con últimos 4 caracteres, modelo, última verificación y resultado); aviso de consumo de recursos y privacidad; campo de API Key tipo contraseña **nunca precargado**; selector de modelo; interruptor de modo (deshabilitado con explicación si falta clave o la empresa no lo permite); botones Guardar, Verificar conexión, Sustituir y Eliminar clave.
- **Estados especiales**: entorno de pruebas («Modo simulado forzado por el entorno de pruebas»), verificación en curso, verificación fallida con causa comprensible.

### Pantalla: Asistente empresarial
- **Elementos visibles**: lista de conversaciones (propias, de la empresa activa), área de chat, sugerencias iniciales, insignia del modo, chips de herramientas consultadas, aviso «El asistente solo consulta información; no realiza cambios», botón «Nueva conversación» y «Eliminar conversación».
- **Estados especiales**: respondiendo, límite de solicitudes alcanzado, error del proveedor con opción de reintento, solicitud rechazada por permisos o por ser una acción de escritura.

---

## 5. Sistema de Diseño y Componentes Reutilizables

- **Estilo visual**: moderno y profesional; fondo claro neutro, tarjetas con bordes suaves y sombras sutiles, tipografía *Inter*, iconografía lineal consistente.
- **Personalización por empresa**: el color primario de la empresa se aplica como variable de tema (botones, enlaces, elementos activos del menú, catálogo público). El sistema calcula automáticamente el color de texto con contraste suficiente (WCAG AA).
- **Biblioteca de componentes** (reutilizables en todos los módulos): `PageHeader`, `DataTable` (búsqueda, filtros, paginación, estado vacío), `KpiCard`, `ChartCard`, `FormField` con validación en línea, `MoneyInput`, `StatusBadge`, `ConfirmDialog`, `EmptyState`, `LoadingSkeleton`, `Toast`, `ForbiddenState` (403), `NotFoundState` (404), `ProductCard`, `CartPanel`, `ModeBadge` (IA).
- **Estados obligatorios en cada pantalla**: carga (*skeleton* o *spinner*), vacío con acción sugerida, error con mensaje accionable y opción de reintento, confirmación de éxito (toast), confirmación previa en acciones destructivas o irreversibles.
- **Mensajes**: lenguaje cotidiano y orientado a la solución (p. ej. «No hay stock suficiente de *Café molido 500 g*: disponibles 2 unidades»).
- **Selectores de prueba**: todos los elementos interactivos y de verificación incorporan `data-testid` en formato *kebab-case* `modulo-elemento[-accion]` (p. ej. `pos-search-input`, `pos-cart-total`, `pos-confirm-sale-btn`). Ver [05 - Historias de Usuario](./05-historias-de-usuario.md).

---

## 6. Demostraciones Visuales Progresivas

La interfaz se construye para que cada bloque de historias deje algo visible y demostrable en el navegador:

| Al finalizar el bloque | Lo que se puede demostrar visualmente |
| :--- | :--- |
| Fundaciones | Landing y estructura base con sidebar, página de estado del sistema |
| Acceso y multiempresa | Registro, login, creación de empresa, cambio de empresa activa |
| Empresa y equipo | Logo y colores aplicados en vivo; invitación y menú distinto según rol |
| Catálogo, inventario y clientes | Catálogo con imágenes, entradas de stock, kárdex, fichas de clientes |
| Punto de venta | Venta completa con ticket PDF y stock descontado al instante |
| Ventas y cotizaciones | Historial, anulación con reversión, cotización PDF convertida en venta |
| Finanzas y dashboard | Gastos, resultado operativo y dashboard interactivo con datos de demostración |
| Canal online | Catálogo en vista móvil, QR, pedido, pago Stripe test y conversión en venta |
| Inteligencia artificial | Panel de IA, asistente respondiendo en modo simulado y (con clave propia) en modo real |
| Cierre | Suite de regresión completa, imagen Docker y repositorio auditado |
