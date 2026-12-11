# 04 - Datos y Tecnología

> **Proyecto**: Mi Empresa 360
> **Fase**: 4 de 5 — Datos y tecnología
> **Estado**: Aprobado formalmente por el usuario  
> **Fecha de aprobación**: 2026-11-29  
> **Documentos previos**: [01](./01-nucleo-y-mvp.md) · [02](./02-experiencia-usuario-ux.md) · [03](./03-requisitos-de-calidad.md)

---

## 1. Modelo Conceptual de Datos (Entidades Clave)

### 1.1 Principio de aislamiento: base de datos compartida con columna de empresa

Se adopta el modelo **multiempresa de esquema compartido**: todas las empresas usan las mismas tablas y **cada tabla de negocio incluye `companyId`** (identificador de la empresa propietaria del dato). Es el modelo más sencillo de mantener y migrar, y el aislamiento se garantiza así:

1. **Contexto de empresa en el servidor** (`TenantContext`): en cada petición se resuelve `{ userId, companyId, role, permissions }` a partir de la sesión y de la membresía activa. El cliente nunca decide el `companyId`.
2. **Capa de servicios obligatoria**: ninguna ruta accede directamente a la base de datos; todos los servicios reciben el `TenantContext` y filtran por `companyId`. Las referencias cruzadas (producto, cliente, categoría) se validan como de la misma empresa.
3. **Índices y unicidades compuestas** que incluyen `companyId` (p. ej. SKU único por empresa, número de venta único por empresa).
4. **Pruebas automatizadas de aislamiento** en cada módulo (acceso a IDs ajenos → 404).
5. *Mejora futura recomendada*: *Row Level Security* de PostgreSQL como segunda barrera (ver decisión crítica DC-03).

### 1.2 Entidades

**Identidad y multiempresa**
- **User**: identidad global de la persona (nombre, correo único). Las credenciales y sesiones las gestiona la librería de autenticación en sus tablas (`Session`, `Account`, `Verification`).
- **Company**: empresa independiente: nombre, `slug` único (catálogo público), datos de contacto, moneda (ISO 4217), zona horaria, impuesto por defecto, logo, colores primario/secundario, pie de ticket, descuento máximo del vendedor (%), vigencia de cotizaciones (días), catálogo activo y mensaje, política de IA (`aiRealModeAllowed`), contadores correlativos (venta, cotización, pedido).
- **Membership**: relación Usuario–Empresa con `role` (OWNER, ADMIN, SELLER, WAREHOUSE), `status` (ACTIVE, INACTIVE), cargo y teléfono (perfil de empleado). Única por (usuario, empresa).
- **Invitation**: correo, rol, *hash* del token (el token en claro nunca se guarda), expiración, estado (PENDING, ACCEPTED, REVOKED, EXPIRED), quién invitó y quién aceptó.

**Catálogo, inventario y clientes**
- **ProductCategory**: categoría de catálogo por empresa.
- **Product**: tipo (PRODUCT/SERVICE), SKU (único por empresa), nombre, descripción, categoría, precio final, costo, tasa de impuesto, `trackStock`, `stock` (valor actual), `minStock`, imagen, activo, publicado en catálogo.
- **InventoryMovement** (inmutable): producto, tipo (ENTRY, ADJUSTMENT_IN, ADJUSTMENT_OUT, SALE, SALE_VOID), cantidad con signo, stock resultante, costo unitario (entradas), motivo, referencia (venta), usuario, fecha.
- **Customer**: nombre, correo, teléfono, documento de identificación (opcional), dirección, notas, origen (MANUAL, POS, ONLINE), activo. El historial comercial **no se almacena aparte**: se deriva de ventas, cotizaciones y pedidos vinculados.

**Ventas y documentos comerciales**
- **Sale**: número correlativo, canal (POS, QUOTE, ONLINE), estado (CONFIRMED, VOIDED), cliente (opcional → «Consumidor final»), vendedor, cotización u pedido de origen, subtotal, descuentos, impuestos incluidos, total, clave de idempotencia (única por empresa), datos de anulación (fecha, usuario, motivo).
- **SaleItem**: snapshot de nombre, SKU, precio unitario, costo unitario y tasa de impuesto en el momento de la venta; cantidad, descuento y total de línea.
- **Payment**: venta o pedido asociado, método (CASH, CARD, TRANSFER, STRIPE), importe, importe recibido y cambio (efectivo), estado, referencia del proveedor (id de sesión de Stripe).
- **Quote** / **QuoteItem**: número, cliente (obligatorio), estado (DRAFT, SENT, ACCEPTED, REJECTED, EXPIRED, CONVERTED), vigencia, notas, totales, venta generada (única).
- **OnlineOrder** / **OnlineOrderItem**: número, token público de seguimiento, cliente vinculado (se busca o crea por correo/teléfono en la empresa), datos de contacto y entrega (PICKUP/DELIVERY), forma de pago (ONLINE/ON_DELIVERY), estado de pago (PENDING, PAID, FAILED, REFUND_REQUIRED), estado (PENDING_PAYMENT, RECEIVED, CONFIRMED, READY, COMPLETED, CANCELLED), totales, venta generada.
- **StripeEvent**: identificador del evento procesado (idempotencia de webhooks).

**Finanzas**
- **FinancialCategory**: nombre, tipo (INCOME/EXPENSE), naturaleza (OPERATING, INVENTORY_PURCHASE, OTHER), `isSystem` (categorías predeterminadas como «Ventas»).
- **FinancialTransaction**: tipo, categoría, importe, fecha, descripción, método, origen (MANUAL, SALE, SALE_VOID), venta asociada, autor. Los automáticos son inmutables; la anulación genera un asiento de reversión.

**Archivos**
- **FileAsset**: empresa, tipo (LOGO, PRODUCT_IMAGE), visibilidad (PUBLIC, PRIVATE), clave de almacenamiento aleatoria, MIME, tamaño, autor.

**Inteligencia artificial**
- **UserAISettings** (1 a 1 con User, **no** depende de la empresa): modo (SIMULATED/REAL, por defecto SIMULATED), modelo, `encryptedKey`, `iv`, `authTag`, `keyVersion`, `keyLast4`, fecha de actualización, última verificación y resultado.
- **AIConversation** / **AIMessage**: conversación del usuario en una empresa; mensajes (rol, contenido, herramientas llamadas).
- **AIInteractionLog**: traza por turno (ver RNF-IA-04).

**Transversal**
- **AuditLog**: empresa, usuario, acción, entidad, id, metadatos sin datos sensibles, fecha.

### 1.3 Relaciones principales

- Un **User** tiene muchas **Membership**; una **Company** tiene muchas **Membership** (N a N con rol).
- Una **Company** tiene muchos **Product**, **Customer**, **Sale**, **Quote**, **OnlineOrder**, **FinancialTransaction**, **InventoryMovement**, **FileAsset**, **AuditLog**.
- Un **Product** tiene muchos **InventoryMovement** y aparece en muchos **SaleItem**, **QuoteItem** y **OnlineOrderItem**.
- Una **Sale** tiene muchos **SaleItem**, uno o más **Payment**, genera **InventoryMovement** y **FinancialTransaction**; puede provenir de una **Quote** (1 a 1) o de un **OnlineOrder** (1 a 1).
- Un **Customer** tiene muchas **Sale**, **Quote** y **OnlineOrder** (de ahí se deriva su historial).
- Un **User** tiene un **UserAISettings** y muchas **AIConversation** (cada una ligada a una empresa).

### 1.4 Diagrama entidad-relación simplificado

```mermaid
erDiagram
    USER ||--o{ MEMBERSHIP : tiene
    COMPANY ||--o{ MEMBERSHIP : agrupa
    COMPANY ||--o{ INVITATION : emite
    USER ||--|| USER_AI_SETTINGS : configura
    USER ||--o{ AI_CONVERSATION : conversa
    COMPANY ||--o{ AI_CONVERSATION : contextualiza
    AI_CONVERSATION ||--o{ AI_MESSAGE : contiene
    COMPANY ||--o{ PRODUCT_CATEGORY : define
    PRODUCT_CATEGORY ||--o{ PRODUCT : clasifica
    COMPANY ||--o{ PRODUCT : ofrece
    PRODUCT ||--o{ INVENTORY_MOVEMENT : registra
    COMPANY ||--o{ CUSTOMER : atiende
    CUSTOMER ||--o{ SALE : compra
    CUSTOMER ||--o{ QUOTE : solicita
    CUSTOMER ||--o{ ONLINE_ORDER : pide
    SALE ||--|{ SALE_ITEM : incluye
    PRODUCT ||--o{ SALE_ITEM : vendido_en
    SALE ||--o{ PAYMENT : cobra
    ONLINE_ORDER ||--o{ PAYMENT : prepaga
    QUOTE ||--|{ QUOTE_ITEM : incluye
    QUOTE |o--o| SALE : convierte
    ONLINE_ORDER ||--|{ ONLINE_ORDER_ITEM : incluye
    ONLINE_ORDER |o--o| SALE : completa
    SALE ||--o{ INVENTORY_MOVEMENT : genera
    SALE ||--o{ FINANCIAL_TRANSACTION : genera
    FINANCIAL_CATEGORY ||--o{ FINANCIAL_TRANSACTION : clasifica
    COMPANY ||--o{ FILE_ASSET : almacena
    COMPANY ||--o{ AUDIT_LOG : audita
```

### 1.5 Reglas de negocio de datos

| Regla | Descripción |
| :--- | :--- |
| Precios | Precio final con impuestos incluidos; base imponible = precio / (1 + tasa). Desglose informativo. |
| Descuentos | Por línea y global (porcentaje o importe). Vendedor limitado al % máximo configurado; Propietario/Administrador sin límite. Nunca por debajo de 0. |
| Stock | No se permite stock negativo en el MVP. Servicios (`trackStock=false`) no generan movimientos. |
| Venta desde pedido online | Se genera al pasar el pedido a **Completado** (entregado y cobrado). Sin reserva de stock previa; se valida disponibilidad al confirmar y al completar (ver DC-06). **Si un pedido ya pagado enfrenta stock insuficiente al completar**: se bloquea la transición a Completado, no se genera la venta y se permite reponer inventario para reintentar o cancelar con motivo; al cancelar un pedido pagado, el estado de pago transiciona automáticamente a `REFUND_REQUIRED` para registrar la necesidad de reembolso manual. |
| Cotización | Convertible solo si está Enviada o Aceptada y vigente; una sola conversión. |
| Anulación | Solo ventas CONFIRMED, por Propietario/Administrador, con motivo; genera movimientos SALE_VOID (+stock) y un asiento financiero de reversión. |
| Resultado operativo | Ventas netas − Costo de ventas (snapshot de costo en `SaleItem`) − Gastos de naturaleza OPERATING. Las compras de inventario (INVENTORY_PURCHASE) cuentan en el flujo de caja pero no en el resultado operativo (evita doble conteo). |
| Fechas | Guardadas en UTC; informes agrupados según la zona horaria de la empresa. |
| Monedas soportadas (MVP) | USD, EUR, MXN, COP, PEN, CLP, ARS (lista ampliable). Stripe recibe importes en la unidad mínima de cada moneda (CLP sin decimales). |
| Eliminaciones | Productos, clientes y categorías con historial se **desactivan** (borrado lógico), no se eliminan. |

---

## 2. Pila Tecnológica Sugerida (Tech Stack)

*Criterios: simplicidad, mantenibilidad, seguridad, control de costes y continuidad con los proyectos anteriores y con las Skills globales (que ya contemplan Next.js, TypeScript, Tailwind CSS, Prisma y Zod).*

| Capa | Tecnología | Justificación |
| :--- | :--- | :--- |
| **Lenguaje** | TypeScript (modo estricto) | Un solo lenguaje en frontend, backend y pruebas; los tipos detectan errores antes de ejecutar. |
| **Framework full-stack** | **Next.js** (App Router, última versión estable al iniciar HU-01) + React | Frontend y backend en un único proyecto y un único proceso; *hot reload* nativo con `npm run dev`; continuidad con los proyectos anteriores. Evita mantener dos aplicaciones separadas. |
| **Estilos y componentes** | Tailwind CSS + **shadcn/ui** (sobre Radix UI) + iconos Lucide | Componentes accesibles y personalizables copiados al proyecto (sin dependencia de un tema cerrado); el color de la empresa se inyecta como variable CSS. |
| **Gráficos** | Recharts (integrado en los *charts* de shadcn/ui) | Gráficos interactivos (tooltips, leyendas) con poca configuración. |
| **Formularios y validación** | React Hook Form + **Zod** | El mismo esquema Zod valida en el navegador y, sobre todo, en el servidor. |
| **Base de datos** | **PostgreSQL** (16 o superior) | Requisito del proyecto; transacciones ACID, bloqueos de fila, tipos decimales exactos; preparado para RLS. |
| **ORM y migraciones** | **Prisma** | Esquema declarativo legible, migraciones versionadas, transacciones interactivas, tipos generados. Continuidad con las Skills. |
| **Autenticación** | **Better Auth** (correo + contraseña, sesiones en base de datos, adaptador Prisma) | Librería TypeScript de código abierto, sin servicio externo ni coste; sesiones revocables en servidor, *hash* seguro y limitación de intentos incluidos. Alternativa documentada: Auth.js (ver D-02). |
| **PDF** | `@react-pdf/renderer` (en servidor) | Tickets y cotizaciones diseñados con componentes React; sin navegador sin cabeza (*headless*) ni servicios externos. |
| **Código QR** | `qrcode` | Generación local del QR (PNG/SVG para descarga, nunca subido por usuarios). *Nota sobre entorno local*: El QR codifica la URL completa basada en `APP_URL`. En local (`http://localhost:3000`), un móvil externo no podrá acceder a menos que esté en la misma red Wi-Fi y se use la IP local del host (ej. `http://192.168.1.X:3000`). Para el curso y QA, se utiliza la emulación de dispositivos móviles de Chrome/DevTools y el navegador integrado de Antigravity. |
| **Pagos** | `stripe` (SDK oficial de servidor) + Stripe Checkout alojado | El formulario de tarjeta lo aloja Stripe: la aplicación no maneja datos de tarjeta. Solo modo de pruebas. |
| **IA** | `@google/genai` (SDK oficial de Gemini), solo en servidor | SDK oficial con *function calling*; encapsulado tras la interfaz `AIProvider`. |
| **Cifrado** | `node:crypto` (AES-256-GCM) | Incluido en Node.js; sin dependencias adicionales. |
| **Pruebas** | **Playwright Test** (proyectos: `e2e`, `api`, `unit`, `evals`) | Un único ejecutor compatible con la Skill `qa-automatico`: pruebas en navegador, pruebas de API/integración con el *fixture* `request`, lógica pura y evals, sin añadir otro framework de pruebas. |
| **Contenedores** | Docker + Docker Compose | PostgreSQL local idéntico para todos los estudiantes; imagen de producción de la app (salida *standalone* de Next.js). |
| **Entorno de ejecución** | Node.js LTS | Versión fijada en `package.json` (`engines`) y en `.nvmrc`. |

**Tecnologías descartadas deliberadamente para el MVP** (no aportan beneficio claro ahora): backend separado (NestJS/Express), GraphQL, Redis, colas de mensajes, microservicios, servicios de autenticación de pago, almacenamiento en la nube, un segundo framework de pruebas, librerías de estado global (el estado del carrito es local al POS/catálogo).

### 2.1 Arquitectura de la aplicación (monolito modular)

```mermaid
flowchart TB
    subgraph Navegador
        UI["Páginas React (Server + Client Components)"]
        PUBUI["Catálogo público móvil"]
    end
    subgraph "Next.js (un solo proceso)"
        RH["Route Handlers /api/v1/* (frontera del backend)"]
        GUARD["Guardas: sesión → TenantContext → permiso → validación Zod"]
        SVC["Servicios de dominio por módulo"]
        SALES["Servicio único de ventas (transaccional)"]
        HARN["Harness IA: registro de herramientas, bucle del agente, límites, trazas"]
        PROV["AIProvider: Simulated | Gemini"]
        PAYP["PaymentProvider: Simulated | StripeTest"]
        STO["StorageProvider: Local (futuro S3)"]
        LOG["Logger con redacción + AuditLog"]
    end
    DB[("PostgreSQL")]
    GEM["API de Gemini (clave del usuario)"]
    STR["Stripe (modo pruebas)"]
    UI --> RH
    PUBUI --> RH
    RH --> GUARD --> SVC
    SVC --> SALES
    SVC --> DB
    SALES --> DB
    SVC --> HARN --> PROV
    PROV -.solo modo real y fuera de test.-> GEM
    SVC --> PAYP
    PAYP -.solo con claves test y fuera de test.-> STR
    SVC --> STO
    SVC --> LOG
```

**Decisiones de arquitectura:**
- **Frontera única del backend**: todas las mutaciones pasan por *Route Handlers* REST (`/api/v1/...`) que aplican siempre la misma cadena de guardas. Las lecturas de las páginas de servidor llaman a los mismos servicios con el mismo `TenantContext`. Esto permite que Playwright pruebe directamente los permisos del backend (peticiones con la sesión de cada rol) y deja la API preparada para una futura app móvil.
- **Módulos de dominio** (`auth`, `companies`, `team`, `products`, `inventory`, `customers`, `sales`, `quotes`, `orders`, `payments`, `finance`, `dashboard`, `catalog`, `ai`), cada uno con `schemas.ts` (Zod), `service.ts` y `permissions.ts`.
- **Proveedores intercambiables** (IA, pagos, almacenamiento) seleccionados por una fábrica que, con `APP_ENV=test`, devuelve siempre las implementaciones simuladas.

### 2.2 Estructura propuesta del repositorio

```
mi-empresa-360/
├── docs/                       # Planificación (01–05, maestro) + 3 artefactos oficiales + guía de despliegue
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed/                   # demo.ts (datos ficticios de demostración) y test.ts (fixtures de pruebas)
├── src/
│   ├── app/                    # Rutas: (public), (auth), app/*, c/[slug]/*, api/v1/*
│   ├── components/             # ui/ (shadcn) y componentes compartidos del sistema de diseño
│   ├── modules/                # Un directorio por módulo de dominio
│   ├── server/                 # auth, tenant, permissions, db, logger, crypto, storage, env, rate-limit
│   │   ├── ai/                 # harness/, tools/, providers/ (simulated, gemini), models.ts, evals helpers
│   │   └── payments/           # providers/ (simulated, stripe-test)
│   └── lib/                    # utilidades puras (dinero, fechas, cálculo de totales)
├── e2e/                        # Pruebas Playwright: hu-XX-*.spec.ts, regresion/, fixtures/
├── evals/                      # Casos versionados del asistente (JSON)
├── storage/                    # Archivos subidos en local (ignorado por Git)
├── Dockerfile
├── docker-compose.yml
├── playwright.config.ts
├── .env.example
├── .gitignore
└── README.md
```

---

## 3. Inteligencia Artificial: Arquitectura del Harness

### 3.1 Componentes

| Componente | Responsabilidad |
| :--- | :--- |
| `AIProvider` (interfaz) | `generate({ system, messages, tools, model, limits }) → { text, toolCalls, usage }`. Implementaciones: `SimulatedProvider`, `GeminiProvider`. Futuro: otros proveedores sin cambiar el resto. |
| `ProviderFactory` | Decide el proveedor: `APP_ENV=test` → siempre simulado; modo SIMULATED → simulado; modo REAL → Gemini solo si hay clave propia válida **y** la empresa permite el modo real. Nunca usa otra clave. |
| `ToolRegistry` | Contratos de herramientas (nombre, descripción, esquema Zod de entrada/salida, permiso, `maxRows`, `timeoutMs`). Filtra las herramientas por el rol antes de ofrecerlas al modelo. |
| `AgentLoop` | Bucle acotado: modelo → (herramientas ≤ 4) → modelo → respuesta. Inyecta `companyId`/`userId` desde el `TenantContext`. |
| `ContextManager` | Instrucciones de sistema fijas, perfil de la empresa (nombre, moneda, fecha actual), últimos 10 mensajes, truncado de resultados. |
| `Guardrails` | Límite de longitud, detección de solicitudes de escritura (respuesta de rechazo), límites por minuto/día, tiempos de espera, reintentos. |
| `Tracer` | `traceId`, registro en `AIInteractionLog` y logs estructurados con redacción. |
| `KeyVault` | Cifra/descifra API Keys (AES-256-GCM) solo en memoria y solo durante la llamada. |

### 3.2 Herramientas de solo lectura (contratos del MVP)

| Herramienta | Entrada (validada) | Salida | Permiso |
| :--- | :--- | :--- | :--- |
| `get_sales_summary` | periodo (`today`, `7d`, `30d`, `month`, rango) | total, nº ventas, ticket promedio, variación | `sales.view` (Vendedor: solo propias) |
| `get_top_products` | periodo, límite ≤ 10 | producto, unidades, importe | `sales.view` |
| `get_low_stock_products` | límite ≤ 50 | producto, stock, mínimo | `inventory.view` |
| `get_inventory_value` | — | valor a costo, nº productos | `inventory.view` + costos |
| `get_financial_summary` | periodo | ingresos, gastos, margen bruto, resultado operativo | `finance.view` |
| `get_expenses_by_category` | periodo | categoría, importe | `finance.view` |
| `get_top_customers` | periodo, límite ≤ 10 | nombre, nº compras, total (sin contacto) | `customers.manage` |
| `get_pending_orders` | — | nº y estados de pedidos online | `orders.manage` |
| `get_quotes_status` | — | cotizaciones por estado e importe | `quotes.manage` |
| `search_products` | texto ≤ 100 caracteres | nombre, precio, stock (costo solo si permitido) | `products.view` |

### 3.3 Modo simulado

`SimulatedProvider` clasifica la intención de la pregunta con reglas deterministas (palabras clave), solicita las **mismas herramientas** que pediría el modelo real y redacta la respuesta con plantillas a partir de los resultados reales. Detecta solicitudes de escritura y las rechaza. Es determinista, por lo que permite pruebas y evals reproducibles.

### 3.4 Modelos de Gemini seleccionables

- Lista blanca (*allowlist*) mantenida en `src/server/ai/models.ts` con identificadores de modelos de texto de la **API de Gemini** que admiten `generateContent` y llamada a funciones (familias vigentes *Flash*, *Flash-Lite* y *Pro*), con un modelo por defecto de la familia *Flash* por su equilibrio coste/velocidad.
- La lista exacta se **verifica contra la documentación oficial** (`ai.google.dev/gemini-api/docs/models`) al implementar HU-18 y se registra en `arquitectura.md` (decisión DC-09). Estos modelos son independientes de los modelos que utiliza internamente Antigravity.
- Durante la verificación voluntaria de conexión se comprueba además que el modelo elegido esté disponible para la clave del usuario.

### 3.5 Evals

- `evals/assistant-cases.json`: casos con `id`, `rol`, `empresa`, `pregunta`, `herramientasEsperadas`, `hechosEsperados` (valores calculados desde los *fixtures*), `rechazoEsperado`, `categoria` (funcional, permisos, aislamiento, escritura, inyección, robustez).
- Ejecutados por el proyecto `evals` de Playwright en modo simulado; informe con porcentaje por categoría.
- Modo real: lista de comprobación manual para el humano con las mismas preguntas (sin automatizar, sin clave global).

---

## 4. Integraciones Externas y Servicios Auxiliares

| Servicio | Uso en el MVP | Coste | Comportamiento sin configurar | En pruebas |
| :--- | :--- | :--- | :--- | :--- |
| **Google Gemini API** | Asistente en modo real | Cuota de la cuenta del propio usuario (clave personal y voluntaria) | Modo simulado | Prohibido: proveedor simulado forzado + bloqueo de red |
| **Stripe (modo pruebas)** | Pago en línea de pedidos (Checkout + webhook) | Gratuito en modo de pruebas (cuenta propia y voluntaria de cada estudiante) | Proveedor de pago simulado (pasarela interna de demostración) | Prohibido: proveedor simulado forzado + bloqueo de red |
| **Stripe CLI** (opcional) | Reenvío de webhooks a `localhost` en desarrollo | Gratuito | Verificación del pago en la página de retorno | No se usa |
| **Docker Desktop** | PostgreSQL local y empaquetado | Gratuito para uso personal/educativo (revisar licencia en organizaciones grandes) | Alternativa: PostgreSQL instalado localmente (DC-02) | PostgreSQL de pruebas |
| **Correo electrónico** | No se usa en el MVP | — | Invitaciones por enlace copiado | — |

---

## 5. Entornos, Ejecución Local y Variables de Entorno

### 5.1 Entornos

| Aspecto | Desarrollo / demostración | Pruebas automatizadas |
| :--- | :--- | :--- |
| `APP_ENV` | `development` | `test` |
| Base de datos | `mi_empresa_360_dev` (se conserva) | `mi_empresa_360_test` (se reinicia en cada ejecución) |
| Puerto | 3000 | 3100 |
| Carpeta de compilación | `.next` | `.next-test` (permite tener ambos servidores activos a la vez) |
| Archivos subidos | `storage/dev` | `storage/test` (se limpia) |
| Datos | Seed de demostración bajo demanda | Fixtures deterministas (2 empresas, 4 roles) |
| IA / pagos | Simulado por defecto; real si el usuario lo configura | Siempre simulado; red externa bloqueada |
| Archivo de variables | `.env` (local, ignorado por Git) | `.env.test` (local, ignorado por Git; plantilla en `.env.example`) |

Ambas bases de datos viven en el **mismo contenedor PostgreSQL** (`docker compose up -d db`), creadas por un script de inicialización del contenedor.

### 5.2 Comandos estándar (sin `.bat` ni lanzadores personalizados)

| Comando | Propósito |
| :--- | :--- |
| `docker compose up -d db` | Iniciar PostgreSQL (una vez por sesión; los datos persisten en un volumen) |
| `npm install` | Instalar dependencias (solo al clonar o cambiar dependencias) |
| `npm run db:migrate` | Aplicar migraciones al entorno de desarrollo |
| `npm run db:seed` | Cargar datos ficticios de demostración (solo bajo demanda) |
| `npm run dev` | Servidor de desarrollo con *hot reload* en `http://localhost:3000` |
| `npm run build` / `npm run lint` / `npm run typecheck` | Verificación técnica antes de `Implementada` |
| `npm run test:e2e` | Suite completa de Playwright (levanta su propio servidor en 3100 con `.env.test`) |
| `npx playwright test e2e/hu-XX-*.spec.ts` | Pruebas de una historia (convención de la Skill `qa-automatico`) |
| `npm run test:evals` | Evals del asistente en modo simulado |
| `npm run security:scan` | Búsqueda de secretos en archivos versionados |
| `docker compose --profile app up --build` | Simulación local de producción (app + base de datos en contenedores) |

### 5.3 Flujo de sesión de desarrollo y demostración visual

1. Al iniciar la sesión en Antigravity: `docker compose up -d db` y `npm run dev` (servidor en segundo plano, se mantiene activo toda la sesión).
2. La interfaz se actualiza automáticamente con *hot reload* al guardar cambios; solo se reinicia el servidor al cambiar variables de entorno, dependencias o el esquema de Prisma (tras `npm run db:migrate`).
3. Al finalizar cada historia o bloque, verificación visual en el **navegador integrado de Antigravity** (o un navegador externo) sobre `http://localhost:3000` con los datos de demostración.
4. Las pruebas Playwright se ejecutan en paralelo sobre su propio servidor (3100) y su propia base de datos: **no interrumpen ni alteran la demostración**.

> [!NOTE]
> Las pruebas automatizadas de Playwright (verificación técnica, base de pruebas, modo simulado forzado) y la demostración visual en el navegador (datos de demostración, revisión humana) son actividades distintas y complementarias.

### 5.4 Variables de entorno (`.env.example`, valores ficticios)

| Variable | Descripción |
| :--- | :--- |
| `APP_ENV` | `development` \| `test` \| `production` |
| `APP_URL` | URL base (p. ej. `http://localhost:3000`) |
| `DATABASE_URL` | Cadena de conexión PostgreSQL del entorno |
| `BETTER_AUTH_SECRET` | Secreto de firma de sesiones (aleatorio, ≥ 32 bytes) |
| `AI_KEYS_ENCRYPTION_KEY` | Clave maestra AES-256 en base64 (32 bytes), independiente del resto |
| `AI_KEYS_ENCRYPTION_KEY_VERSION` | Versión de la clave maestra (rotación) |
| `AI_RATE_LIMIT_PER_MINUTE` / `AI_RATE_LIMIT_PER_DAY` | Límites del asistente en modo real |
| `AI_SIMULATED_RATE_LIMIT_PER_MINUTE` | Límite del asistente en modo simulado (valor bajo en `.env.test` para verificar el mecanismo) |
| `STRIPE_SECRET_KEY` | Opcional; solo `sk_test_…` |
| `STRIPE_WEBHOOK_SECRET` | Opcional; `whsec_…` de Stripe CLI |
| `STORAGE_DIR` | Carpeta local de archivos subidos |
| `NEXT_DIST_DIR` | Carpeta de compilación (`.next-test` en pruebas) |

> [!IMPORTANT]
> No existe ninguna variable `GEMINI_API_KEY`: cada usuario introduce su propia clave desde la aplicación (RNF-SEG-20).

---

## 6. Docker y Preparación para Producción

- `docker-compose.yml`: servicio `db` (PostgreSQL con volumen persistente y script de creación de las bases dev/test) y servicio `app` bajo el perfil `app` (opcional) para simular producción.
- `Dockerfile` multi-etapa: dependencias → compilación (salida `standalone`) → imagen final mínima con usuario no root; migraciones aplicadas con `prisma migrate deploy` al arrancar.
- Sin secretos en la imagen: todas las variables se inyectan en tiempo de ejecución.
- Guía de despliegue documental (`docs/guia-despliegue.md`, HU-21): infraestructura, servidor, PostgreSQL gestionado, Docker, variables, dominio y HTTPS, seguridad, copias de seguridad, actualizaciones y costes.

---

## 7. Repositorio y Publicación Segura

- `.gitignore`: `.env*` (excepto `.env.example`), `node_modules/`, `.next*/`, `storage/`, `test-results/`, `playwright-report/`, `blob-report/`, `*.log`, volcados `*.sql`/`*.dump`, `coverage/`, archivos del sistema y del editor.
- `npm run security:scan`: script local que busca patrones de secretos en los archivos versionados (`git ls-files`).
- Revisión del **historial completo de Git** con un escáner de secretos (p. ej. *gitleaks* ejecutado mediante su imagen Docker, gratuita) antes de publicar; si aparece un secreto: rotarlo y reescribir el historial.
- README: requisitos, clonado, `.env` propio, comandos, usuarios de demostración ficticios, ejecución de pruebas, Stripe/Gemini opcionales.
- Usuarios de demostración con contraseñas ficticias solo para el entorno local; el seed se niega a ejecutarse con `APP_ENV=production`.

---

## 8. Registro de Decisiones Técnicas

### 8.1 Decisiones no críticas (propuestas y justificadas)

| ID | Decisión | Justificación | Alternativa |
| :--- | :--- | :--- | :--- |
| D-01 | Monolito modular con Next.js | Un solo proyecto, un solo despliegue, *hot reload*; suficiente para el MVP y continuidad con el curso | Backend separado (más complejidad) |
| D-02 | Better Auth para autenticación | Sesiones en BD revocables, limitación de intentos, Prisma, sin coste | Auth.js (Credentials + JWT) |
| D-03 | Route Handlers REST como frontera del backend | Guardas uniformes y permisos verificables directamente desde Playwright | Server Actions (más difíciles de probar aisladamente) |
| D-04 | Empresa activa en cookie `httpOnly` validada en cada petición | URLs más limpias; validación siempre en servidor | Slug de empresa en la URL |
| D-05 | Cuatro roles fijos con matriz en código | Sencillo, auditable y suficiente para el MVP | Roles configurables (futuro) |
| D-06 | Precios con impuestos incluidos | Natural para pequeños negocios y catálogo público | Precios sin impuestos |
| D-07 | Cantidades enteras y un solo almacén | Reduce complejidad de UI y cálculo | Decimales/multialmacén (futuro) |
| D-08 | Playwright como único ejecutor (e2e/api/unit/evals) | Compatible con `qa-automatico`; evita un segundo framework | Añadir Vitest |
| D-09 | Recharts, `@react-pdf/renderer`, `qrcode` | Librerías maduras, locales y gratuitas | Chart.js, pdfkit |
| D-10 | Almacenamiento local de archivos tras interfaz | Coste cero y preparado para S3 | Servicio en la nube |
| D-11 | Límite por minuto en memoria y cuota diaria en BD | Sin infraestructura adicional (Redis) | Redis (producción escalada) |
| D-12 | Invitaciones por enlace copiado | Sin servicio de correo ni coste | Correo transaccional (futuro) |
| D-13 | Mostrar los últimos 4 caracteres de la API Key | Ayuda a identificar la clave sin exponerla | No mostrar nada |

### 8.2 Decisiones críticas para revisión humana

Se detallan y consolidan en el [Documento Maestro](./documento-maestro.md#7-decisiones-pendientes-de-aprobación-humana) (DC-01 a DC-10).
