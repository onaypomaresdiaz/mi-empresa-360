# Arquitectura Técnica Oficial: Mi Empresa 360

> **Proyecto**: Mi Empresa 360  
> **Artefacto Oficial 1 de 3**: Arquitectura Técnica y Modelo de Datos  
> **Estado**: Aprobado y Congelado como Base Técnica de Implementación  
> **Fecha de Emisión**: 2026-11-29  
> **Skill Responsable**: `desarrollador-de-historias`  
> **Fuentes de Verdad**: [docs/04-datos-y-tecnologia.md](./04-datos-y-tecnologia.md) y [docs/documento-maestro.md](./documento-maestro.md)

---

## 1. Visión General de la Arquitectura

**Mi Empresa 360** se implementa como un **monolito modular full-stack** sobre **Next.js (App Router)** y **TypeScript estricto**, con un único proceso de ejecución para frontend y backend. Esta decisión prioriza simplicidad de despliegue, *Hot Reload* inmediato en desarrollo local, consistencia de tipos de datos de extremo a extremo y control riguroso de costes.

### Diagrama de Bloques Arquitectónicos

```mermaid
flowchart TB
    subgraph Navegador / Cliente
        UI["Páginas React (Server & Client Components)"]
        POS_UI["Punto de Venta Táctil (PC / Tablet)"]
        PUB_UI["Catálogo Público Móvil (/c/slug)"]
    end

    subgraph "Next.js Full-Stack (Un solo proceso)"
        subgraph Frontera del Backend
            RH["Route Handlers REST (/api/v1/*)"]
            GUARDS["Cadena de Guardas: Auth + TenantContext + Permiso + Zod"]
        end

        subgraph Capa de Dominio Modular
            AUTH_SVC["Módulo Auth & Sesiones"]
            COMPANY_SVC["Módulo Empresas & Equipo"]
            CATALOG_SVC["Módulo Catálogo & Inventario"]
            SALES_SVC["Servicio Único de Ventas (Transaccional ACID)"]
            FINANCE_SVC["Módulo Finanzas & Dashboard"]
            ORDER_SVC["Módulo Pedidos Online"]
        end

        subgraph Arnés de Inteligencia Artificial
            HARNESS["AI Harness: ToolRegistry + AgentLoop + Guardrails"]
            KEYVAULT["KeyVault (Cifrado AES-256-GCM)"]
            PROV_FACTORY["ProviderFactory"]
            SIM_PROV["SimulatedProvider (Determinista)"]
            GEM_PROV["GeminiProvider (SDK Oficial @google/genai)"]
        end

        subgraph Infraestructura y Servicios Auxiliares
            DB_CLIENT["Prisma ORM Client"]
            PAY_SVC["PaymentProvider: Simulated | StripeTest"]
            DOC_SVC["PDF Renderer (@react-pdf/renderer) & QR (qrcode)"]
            STORAGE["StorageProvider (Local FileSystem)"]
            LOGGER["Logger con Redacción Automática de Patrones"]
        end
    end

    subgraph Base de Datos
        PG[("PostgreSQL 16")]
    end

    subgraph Servicios Externos Opcionales
        STRIPE["Stripe API (Solo modo test, sk_test_)"]
        GEMINI["Google Gemini API (Clave personal del usuario)"]
    end

    UI --> RH
    POS_UI --> RH
    PUB_UI --> RH
    RH --> GUARDS --> Capa de Dominio Modular
    SALES_SVC --> DB_CLIENT
    CATALOG_SVC --> DB_CLIENT
    FINANCE_SVC --> DB_CLIENT
    ORDER_SVC --> DB_CLIENT
    COMPANY_SVC --> DB_CLIENT
    AUTH_SVC --> DB_CLIENT
    DB_CLIENT --> PG

    HARNESS --> PROV_FACTORY
    PROV_FACTORY --> SIM_PROV
    PROV_FACTORY --> GEM_PROV
    GEM_PROV -.Solo modo real y clave válida.-> GEMINI
    HARNESS --> KEYVAULT
    ORDER_SVC --> PAY_SVC
    PAY_SVC -.Solo con claves sk_test_.-> STRIPE
```

---

## 2. Stack Tecnológico Oficial Aprobado

| Capa / Función | Tecnología Seleccionada | Versión / Especificación | Justificación Técnica |
| :--- | :--- | :--- | :--- |
| **Lenguaje** | TypeScript | Modo Estricto (`strict: true`) | Seguridad de tipos de extremo a extremo, prevención de errores en tiempo de compilación. |
| **Framework Full-Stack** | Next.js | App Router (estable LTS) | React Server Components, Route Handlers nativos, optimización de fuentes e imágenes y *Hot Reload*. |
| **Estilos & UI** | Tailwind CSS + shadcn/ui | Radix UI + Lucide React | Componentes accesibles (WCAG AA), extensibles y estilizados con CSS variables para tematización dinámica por empresa. |
| **Base de Datos** | PostgreSQL | Versión 16 (contenedor Docker) | Integridad referencial, transacciones ACID nativas, bloqueos condicionales y tipos decimales exactos. |
| **ORM & Migraciones** | Prisma ORM | Última estable | Esquema declarativo legible, migraciones versionadas y tipado autogenerado para consultas. |
| **Autenticación** | Better Auth | Adaptador Prisma | Sesiones en base de datos (`httpOnly`, `SameSite=Lax`), limitación de tasa (*rate-limiting*) y cero dependencias comerciales externas. |
| **Validación de Datos** | Zod | Esquemas universales | Mismo esquema para validar entradas en el cliente y garantizar la frontera de seguridad en el backend. |
| **Visualización & Gráficos** | Recharts | Integrado en shadcn/ui | Gráficos interactivos y responsivos (líneas, barras, dona) con mínima sobrecarga. |
| **Generación de Documentos** | `@react-pdf/renderer` | Servidor Node.js | Generación directa en servidor de tickets (80 mm) y cotizaciones PDF sin depender de navegadores *headless*. |
| **Generador de QR** | `qrcode` | Generación local | Creación en servidor de códigos PNG para descarga y renderizado en cliente sin consumo de red. |
| **Cifrado de Credenciales** | `node:crypto` | AES-256-GCM | Cifrado simétrico autenticado nativo de Node.js, vector de inicialización único por registro y control de versiones de clave. |
| **SDK de IA** | `@google/genai` | SDK Oficial Gemini | Uso exclusivo en backend para llamadas a funciones (*function calling*) en modo real cuando el usuario lo configure. |
| **Pasarela de Pagos** | `stripe` | SDK Oficial Servidor | Stripe Checkout alojado exclusivamente en modo de pruebas (`sk_test_`); sin manejo directo de datos de tarjetas. |
| **Arnés de Pruebas** | Playwright Test | Proyectos: `e2e`, `api`, `unit`, `evals` | Ejecutor único compatible con la Skill `qa-automatico`. Pruebas en navegador real y pruebas de integración API con cookies de sesión. |

---

## 3. Decisiones Técnicas Críticas Consolidadas (DC-01 a DC-10)

1. **[DC-01] Entorno PostgreSQL Local**: PostgreSQL 16 portable ejecutado en el espacio de usuario (directorio `.postgres/`, excluido de Git) sin requerir privilegios de administrador, inicializado y arrancado mediante los comandos estándar del proyecto (`npm run db:start` o ciclo de `npm run dev`) con clúster y bases independientes `mi_empresa_360_dev` y `mi_empresa_360_test`. Se mantiene `docker-compose.yml` como alternativa de ejecución para entornos contenerizados y futuro empaquetado.
2. **[DC-02] Gestión de Sesiones con Better Auth**: Persistencia en base de datos de sesiones revocables. Permite invalidación inmediata de accesos ante cambios de rol o desactivación de miembros.
3. **[DC-03] Aislamiento Multiempresa en Capa de Servicios**: Filtrado sistemático por `companyId` en la capa de servicios de dominio inyectado mediante `TenantContext`. Verificación mediante pruebas automatizadas de acceso cruzado. (RLS documentado como mejora futura para producción).
4. **[DC-04] Modelo de Cuatro Roles Fijos**: *Propietario* (control total y política de IA), *Administrador* (gestión operativa), *Vendedor* (POS, clientes, cotizaciones y pedidos) y *Almacén* (movimientos de stock y consultas de catálogo con costos).
5. **[DC-05] Precios Finales con Impuestos Incluidos**: Precios de catálogo expresados como precio final al público. La base imponible y el desglose de impuestos se calculan informativamente según la tasa configurada.
6. **[DC-06] Gestión de Stock en Pedidos Online y Rotura de Stock**: El inventario se descuenta atómicamente cuando el vendedor marca el pedido como **Completado**. Si un pedido ya pagado (`PAID`) enfrenta falta de existencias al intentar completarlo, el backend bloquea la acción (409), no genera venta y permite reponer stock o cancelar con transición automática a `REFUND_REQUIRED`.
7. **[DC-07] Stripe Exclusivamente en Modo de Pruebas**: Prohibición de inicio con claves `sk_live_`. Webhook verificado e idempotente mediante tabla `StripeEvent`. Pasarela simulada interna para QA y contingencias.
8. **[DC-08] Cifrado Robusto de Claves Personales de IA**: Claves de Gemini cifradas con AES-256-GCM. La clave maestra `AI_KEYS_ENCRYPTION_KEY` es obligatoria en variables de entorno. La clave en claro nunca se devuelve al frontend ni se expone en logs.
9. **[DC-09] Catálogo de Modelos Gemini Restringido**: Lista blanca en backend (`src/server/ai/models.ts`) con modelos oficiales vigentes de la API de Gemini que soportan llamadas a funciones, encabezada por la familia *Flash*.
10. **[DC-10] Desarrollo Secuencial en 13 Bloques**: Estructura pedagógica orientada a 10–15 lecciones donde cada bloque culmina con una verificación visual en navegador y ejecución de la regresión acumulada.

---

## 4. Estructura de Datos y Modelo Entidad-Relación

### 4.1 Entidades Clave por Módulo

- **Identidad & Multiempresa**:
  - `User`: Identidad global de usuario (nombre, email).
  - `Company`: Organización con configuración, moneda, zona horaria, identidad visual (`primaryColor`, `secondaryColor`, `logoUrl`), política de IA y contadores correlativos.
  - `Membership`: Vínculo Usuario-Empresa con rol (`OWNER`, `ADMIN`, `SELLER`, `WAREHOUSE`) y estado (`ACTIVE`, `INACTIVE`).
  - `Invitation`: Invitación a empresa con token cifrado y fecha de expiración.
- **Catálogo & Inventario**:
  - `ProductCategory`: Clasificador de productos por empresa.
  - `Product`: Tipo (`PRODUCT`, `SERVICE`), SKU único por empresa, nombre, precio, costo, tasa impositiva, stock actual, stock mínimo e imagen.
  - `InventoryMovement`: Kárdex inmutable con tipo (`ENTRY`, `ADJUSTMENT_IN`, `ADJUSTMENT_OUT`, `SALE`, `SALE_VOID`), cantidad, stock resultante, motivo y usuario.
- **Ventas & Mostrador**:
  - `Customer`: Cliente con datos de contacto e historial comercial derivado.
  - `Sale`: Cabecera de venta con número correlativo, canal (`POS`, `QUOTE`, `ONLINE`), clave de idempotencia, subtotal, impuestos, total y estado (`CONFIRMED`, `VOIDED`).
  - `SaleItem`: Línea de venta con captura histórica inalterable (*snapshot*) de precio, costo e impuesto unitario.
  - `Payment`: Registro de pago asociado a venta o pedido con método (`CASH`, `CARD`, `TRANSFER`, `STRIPE`).
  - `Quote` / `QuoteItem`: Presupuestos con vigencia, exportación a PDF y enlace a la venta al ser convertida.
- **Canal Digital Público & Pedidos**:
  - `OnlineOrder` / `OnlineOrderItem`: Pedido online recibido desde el catálogo público con token de rastreo, estado de entrega y estado de pago (`PENDING`, `PAID`, `FAILED`, `REFUND_REQUIRED`).
  - `StripeEvent`: Registro de webhooks procesados para garantizar estricta idempotencia.
- **Finanzas & Control**:
  - `FinancialCategory`: Categorías de ingresos y gastos clasificadas por naturaleza (`OPERATING`, `INVENTORY_PURCHASE`, `OTHER`).
  - `FinancialTransaction`: Asientos contables automáticos (ventas) y manuales (gastos operativos).
- **Inteligencia Artificial & Auditoría**:
  - `UserAISettings`: Configuración personal de IA por usuario (modo `SIMULATED` / `REAL`, modelo, credenciales cifradas con IV y authTag).
  - `AIConversation` / `AIMessage`: Historial de consultas al asistente delimitadas por usuario y empresa.
  - `AIInteractionLog`: Observabilidad de turnos de IA (`traceId`, herramientas invocadas, latencia, tokens y estado).
  - `AuditLog`: Registro inmutable de eventos sensibles de seguridad y administración.

---

## 5. Patrones Arquitectónicos de Integración y Seguridad

### 5.1 Contexto de Empresa y Frontera de Seguridad (`TenantContext`)
Todo acceso a rutas de la API (`/api/v1/*`) atraviesa una cadena de guardas obligatoria:
1. `requireAuth()`: Extrae y valida la cookie de sesión contra la tabla de sesiones en PostgreSQL.
2. `resolveTenant()`: Recupera la empresa activa y comprueba que el usuario posea una membresía en estado `ACTIVE`. Genera el objeto `TenantContext { userId, companyId, role, permissions }`.
3. `requirePermission(permiso)`: Valida que el rol activo disponga del permiso requerido según la matriz oficial.
4. `validateSchema(schema)`: Valida el cuerpo y los parámetros de la petición mediante Zod.

### 5.2 Servicio Único de Ventas Transaccional (ACID)
Toda venta en el sistema se formaliza a través de un único método transaccional interactivo de Prisma:
```typescript
await prisma.$transaction(async (tx) => {
  // 1. Validar y descontar stock atómicamente con bloqueo de fila
  // 2. Generar registro Sale con numeración correlativa por empresa
  // 3. Crear SaleItems con snapshot inmutable de precios y costos
  // 4. Insertar InventoryMovement (tipo SALE)
  // 5. Crear FinancialTransaction (ingreso) y Payment
  // 6. Asociar al Customer correspondiente
});
```
Si ocurre cualquier discrepancia (ej. stock insuficiente), se aborta la transacción completa (*rollback*) garantizando consistencia absoluta entre inventario, finanzas e informes.

### 5.3 Arnés de Inteligencia Artificial (Harness Engineering)
- **Registro de Herramientas**: Solo expone herramientas de lectura previamente validadas (`get_sales_summary`, `get_low_stock_products`, etc.). El parámetro `companyId` es inyectado desde el servidor y nunca seleccionado por el modelo.
- **Fábrica de Proveedores (`ProviderFactory`)**:
  - Entorno `test`: Fuerza 100% el uso de `SimulatedProvider` e impide salida a internet.
  - Entorno `dev`: Utiliza `SimulatedProvider` por defecto; activa `GeminiProvider` únicamente si el usuario configuró su clave y la política de la empresa lo autoriza.
- **KeyVault Seguro**: Cifra y descifra las claves de Gemini en memoria volátil exclusivamente durante la llamada al proveedor.
- **Manejo de Errores y Límites**: Límite estricto de 4 llamadas a herramientas por turno, límite de solicitudes por minuto/día y captura de fallos de cuota (429) con opción de retorno al modo simulado.

---

## 6. Configuración de Entornos y Aislamiento de Pruebas

| Parámetro | Entorno de Desarrollo (`dev`) | Entorno de Pruebas (`test`) |
| :--- | :--- | :--- |
| `APP_ENV` | `development` | `test` |
| URL Base | `http://localhost:3000` | `http://localhost:3100` |
| Base de Datos | `mi_empresa_360_dev` (persistente) | `mi_empresa_360_test` (limpia y reiniciada por suite) |
| Carpeta de Compilación | `.next` | `.next-test` (permite ejecución concurrente) |
| Almacenamiento Archivos | `storage/dev` | `storage/test` |
| Datos y Semillas | Seed de demostración con datos realistas | Fixtures deterministas pequeños (Empresas A y B) |
| Salida a Internet | Permitida para llamadas del usuario en modo real | **Bloqueada por arquitectura** (falla el test si hay tráfico) |
| Archivo de Configuración | `.env` (ignorado por Git) | `.env.test` (ignorado por Git; plantilla en `.env.example`) |

---

## 7. Estado de Implementación de Componentes Clave

### 7.1 Módulo de Autenticación y Sesiones (HU-02)
- **Hash de Contraseñas**: Función derivativa `scryptSync` con sal criptográfica única de 16 bytes y clave derivada de 64 bytes (`src/server/auth.ts`). Validación mediante `timingSafeEqual` resistente a ataques de temporización.
- **Sesiones en Base de Datos**: Identificador de sesión opaco generado con `randomBytes(32)` almacenado en la tabla `Session` con expiración a 7 días, IP y User-Agent auditados.
- **Limitación de Tasa (Rate Limiting)**: Control en `RateLimitRecord` bloqueando temporalmente IPs tras 5 intentos fallidos en una ventana de 60 segundos con respuesta HTTP 429.
- **Seguridad de Cookies**: Cookie `session_token` emitida con banderas `httpOnly`, `sameSite: "lax"`, y `secure` en producción.
- **Middleware Global**: Interceptor en `src/middleware.ts` protegiendo automáticamente todas las rutas `/app/*` y `/api/v1/*` (excepto endpoints públicos de autenticación).

### 7.2 Módulo de Empresas y Guardián Multitenant (HU-03)
- **Resolución de Empresa Activa**: Función `getTenantContext()` (`src/server/tenant.ts`) que resuelve la empresa activa a partir de la cookie firmada `active_company_id`, validando en base de datos la membresía activa del usuario con rol y estado `ACTIVE`.
- **Aislamiento Estricto (Anti-Enumeración)**: Ante cualquier solicitud a una empresa ajena o no asignada (`GET /api/v1/companies/[id]` o `POST /api/v1/companies/active`), el backend responde con código HTTP **404 Not Found** en lugar de 403, evitando revelar la existencia de recursos de otros inquilinos (CA-03.4, CA-03.5).
- **Creación Transaccional ACID**: La creación de empresa (`POST /api/v1/companies`) se ejecuta en una única transacción `$transaction` que crea:
  1. El registro `Company` con slug normalizado único.
  2. La membresía del creador con rol `OWNER` y estatus `ACTIVE`.
  3. Las 4 categorías financieras maestras del sistema (`Ventas`, `Costo de Ventas`, `Gastos Operativos`, `Alquiler y Servicios`).
  4. El asiento inmutable en `AuditLog` con acción `COMPANY_CREATED`.
- **Selector de Empresa (`CompanySwitcher`)**: Componente reactivo en cabecera con recarga atómica y retrocompatibilidad para usuarios con una o múltiples empresas.

---

## 8. Estructura de Directorios del Código Fuente

```
mi-empresa-360/
├── docs/                       # Planificación inmutable + 3 artefactos oficiales
│   ├── 01-nucleo-y-mvp.md
│   ├── 02-experiencia-usuario-ux.md
│   ├── 03-requisitos-de-calidad.md
│   ├── 04-datos-y-tecnologia.md
│   ├── 05-historias-de-usuario.md
│   ├── documento-maestro.md
│   ├── arquitectura.md
│   ├── relaciones-historias-pruebas.md
│   └── tablero-historias.md
├── prisma/
│   ├── schema.prisma           # Esquema relacional oficial
│   ├── migrations/             # Migraciones versionadas
│   └── seed/                   # demo.ts (demostración) y test.ts (fixtures)
├── src/
│   ├── app/                    # Rutas Next.js App Router
│   │   ├── (public)/           # Landing comercial
│   │   ├── (auth)/             # Registro e inicio de sesión
│   │   ├── app/                # Panel privado multiempresa
│   │   ├── c/[slug]/           # Catálogo público móvil
│   │   └── api/v1/             # Endpoints REST de backend
│   ├── components/             # Componentes UI reutilizables (shadcn/ui)
│   ├── modules/                # Módulos de dominio (auth, company, sales, etc.)
│   ├── server/                 # Infraestructura de backend
│   │   ├── ai/                 # Harness, proveedores y registro de herramientas
│   │   ├── payments/           # Proveedores de pago
│   │   └── tenant/             # Resoluctor de contexto de empresa y permisos
│   └── lib/                    # Utilidades puras (cálculos monetarios, fechas)
├── e2e/                        # Pruebas automatizadas Playwright por historia
├── evals/                      # Casos versionados de evaluación de IA
├── storage/                    # Almacén local de ficheros (ignorado por Git)
├── Dockerfile                  # Empaquetado de producción
├── docker-compose.yml          # Servicio PostgreSQL local
├── playwright.config.ts        # Configuración del ejecutor de pruebas
├── .env.example                # Plantilla de variables sin secretos
├── .gitignore                  # Exclusión estricta de archivos sensibles
└── README.md                   # Guía de instalación para estudiantes
```

---

## 9. Arquitectura Implementada en Bloque 2: Identidad Visual y Gestión de Equipo

### 9.1 Configuración e Identidad Visual de Empresa (HU-04)
- **Almacenamiento y Validación de Medios**: Los logotipos corporativos se guardan en el sistema de archivos (`storage/logos/`) fuera de la raíz web pública y se sirven a través de `/api/v1/storage/[...path]`. Se validan las firmas binarias (*magic bytes*) impidiendo cargas de SVG o ejecutables con extensiones enmascaradas, restringiendo el tamaño a un máximo de 2 MB.
- **Identidad Dinámica y Accesibilidad**: La aplicación aplica dinámicamente los colores de la empresa activa en la interfaz y calcula el ratio de contraste WCAG 2.1 en vivo, emitiendo una advertencia no bloqueante si el ratio es inferior a 4.5:1.
- **Gobernanza de Inteligencia Artificial**: La conmutación de la política de IA real (`aiRealModeAllowed`) está restringida de forma exclusiva al rol `OWNER` mediante validación tanto en componentes React como a nivel de endpoint (`403 Forbidden` para otros roles).

### 9.2 Gestión de Equipo, Invitaciones y Control de Acceso (HU-05)
- **Flujo de Invitación Criptográfica de Un Solo Uso**:
  - Se genera un token aleatorio criptográfico de 24 bytes (`crypto.randomBytes(24)`).
  - En la base de datos se almacena **únicamente el hash SHA-256** (`tokenHash`) junto con la fecha de expiración a 7 días. El token sin procesar jamás se persiste en la BD.
  - Al acceder a `/invitacion/[token]`, se calcula el hash y se verifica que el estado sea `PENDING` y no haya expirado.
  - Al aceptar la invitación (`POST /api/v1/invitations/[token]/accept`), se comprueba que el usuario autenticado posea exactamente el mismo correo destinatario. De existir discrepancia, se rechaza con `400 Bad Request`.
  - La aceptación transaccional crea/actualiza la membresía con el rol asignado (`ADMIN`, `SELLER` o `WAREHOUSE`) y establece la empresa como activa.
- **Jerarquía y Protección de Roles**:
  - La matriz de permisos se valida en backend mediante la función `hasPermission(role, permission)`.
  - Se aplica la regla jerárquica: un `ADMIN` **no puede modificar, degradar ni desactivar al `OWNER`**, ni puede asignar el rol `OWNER` a ningún usuario (retorno estricto `403 Forbidden`).
  - La barra lateral de navegación filtra reactivamente los enlaces según la matriz de permisos oficial, ocultando módulos no autorizados para `SELLER` y `WAREHOUSE`.
- **Auditoría Transaccional**:
  - Toda mutación de parámetros, emisión, revocación o aceptación de invitación, y cambio de rol o estado de miembro genera un asiento inmutable en la tabla `AuditLog`.

---

## 10. Arquitectura Implementada en Bloque 3: Catálogo de Productos e Inventario *(Validado — Aprobación Humana 2026-12-01)*

### 10.1 Catálogo de Productos, Servicios y Categorías (HU-06)
- **Modelado Relacional**: Se incorporan `ProductCategory` (unicidad por `(companyId, name)`) y `Product` (`ProductType`: `PRODUCT` | `SERVICE`, unicidad de SKU por `(companyId, sku)`). Todo producto nuevo inicia con `currentStock = 0`; los ítems de tipo `SERVICE` desactivan automáticamente `trackStock` y quedan excluidos de las tablas de inventario.
- **Protección de Márgenes y Costos (CA-06.7)**: El serializador centralizado `serializeProductForRole()` (`src/server/catalog.ts`) omite estrictamente la propiedad `cost` en las respuestas JSON (`/api/v1/products`, `/api/v1/products/[id]`, `/api/v1/inventory`) y en el renderizado de servidor cuando el rol es `SELLER`. El rol `WAREHOUSE` consulta costos pero recibe `403 Forbidden` ante mutaciones.
- **Aislamiento de Imágenes por Empresa (CA-06.8)**: Las imágenes de productos se validan mediante firma binaria (*magic bytes* PNG/JPG/WebP, rechazo de SVG, máximo 2 MB) y se almacenan bajo `storage/{env}/products/{companyId}/{filename}`. El controlador `/api/v1/storage/[...path]` y los endpoints de producto devuelven `404 Not Found` ante cualquier intento de acceso o referencia cruzada entre empresas.
- **Búsqueda y Paginación en Servidor**: `GET /api/v1/products` aplica filtros por búsqueda (`name`/`sku`/`description`), tipo, categoría, estado activo/inactivo y publicación con paginación determinista en servidor.

### 10.2 Inventario Transaccional, Kárdex Inmutable y Concurrencia (HU-07)
- **Inmutabilidad del Kárdex**: La entidad `InventoryMovement` (`ENTRY`, `ADJUSTMENT_IN`, `ADJUSTMENT_OUT`, `SALE`, `SALE_VOID`) registra delta firmado (`quantity`), `resultingStock`, costo unitario opcional, motivo, referencia y usuario responsable. El endpoint `/api/v1/inventory/movements` expone exclusivamente `GET` y `POST` (no existen métodos `PUT`, `PATCH` ni `DELETE`).
- **Control de Concurrencia ACID (CA-07.7)**: Las salidas (`ADJUSTMENT_OUT`) ejecutan dentro de `prisma.$transaction` una sentencia atómica en PostgreSQL (`UPDATE "Product" SET "currentStock" = "currentStock" - $qty ... WHERE ... AND "currentStock" >= $qty RETURNING "currentStock"`). El bloqueo de fila nativo de PostgreSQL asegura que ante dos peticiones simultáneas por la última unidad solo una triunfe (`201`) y la otra reciba `409 Conflict` indicando las unidades disponibles, preservando siempre la invariante `Product.currentStock === SUM(InventoryMovement.quantity)` y evitando stock negativo.
- **Alertas Reactivas de Stock Bajo**: El endpoint `/api/v1/inventory/alerts` y el componente `SidebarNav` mantienen sincronizado el indicador `sidebar-low-stock-count` cuando existen productos activos controlados con `currentStock <= minStock`.

---

## 11. Arquitectura Implementada en Bloque 4: Clientes y Punto de Venta *(Validado — Aprobación Humana 2026-12-02)*

### 11.1 Directorio de Clientes e Historial Comercial (HU-08)
- **Modelado y Unicidad Multitenant**: Entidad `Customer` vinculada a `Company` con índice único compuesto `(companyId, email)` (correos normalizados en minúsculas; múltiples clientes sin correo `NULL` permitidos por empresa, y mismo correo permitido en empresas distintas).
- **Búsqueda Paginada y Ficha Comercial**: `GET /api/v1/customers` soporta búsqueda en servidor por nombre, correo, teléfono y documento, más filtro de estado y paginación. La vista `/app/clientes/[id]` consolida datos de contacto, métricas derivadas (`totalSpent`, `purchaseCount`, `averageTicket`, `lastPurchaseAt`) y las pestañas de historial (`Ventas`, `Cotizaciones`, `Pedidos online`) con estados vacíos listos para poblarse en HU-10, HU-12 y HU-16.
- **Control de Acceso y Desactivación Lógica**: `DELETE /api/v1/customers/[id]` aplica desactivación lógica (`isActive = false`) conservando historial. El rol `WAREHOUSE` recibe `forbidden-page` en UI y `403 Forbidden` en API; recursos de otra empresa responden `404 Not Found`.

### 11.2 Punto de Venta, Motor Decimal y Descuentos Validados (HU-09)
- **Motor Determinista de Cálculo (`src/lib/sales-calculator.ts`)**: Opera en centavos enteros con redondeo *half-up* (`roundHalfUpInt`), garantizando precisión decimal exacta en precios con impuesto incluido (DC-05), descuentos por línea y globales (porcentaje o importe fijo), prorrateo exacto del descuento global entre líneas con tasas heterogéneas de impuestos y protección contra valores negativos.
- **Validación en Servidor (`/api/v1/sales/preview`)**: Recibe únicamente identificadores de producto, cantidades y descuentos; obtiene precios, tasas impositivas y existencias directamente de PostgreSQL para `tenant.companyId`, valida stock disponible (servicios sin límite) y aplica la regla de descuento máximo (`company.maxSellerDiscount`) bloqueando con `400` a `SELLER` y autorizando a `OWNER`/`ADMIN` (`sales.discount_override`).
- **Ergonomía Táctil y Responsiva (`/app/pos`)**: Interfaz adaptable a computadoras y tablets en orientación horizontal (`1024×768`) y vertical (`768×1024`) sin desplazamiento horizontal, con atajo de teclado `F2` para búsqueda, tarjetas deshabilitadas para agotados, selector de cliente («Consumidor final» por defecto) y creación exprés inline. El cobro definitivo y el ticket PDF se reservan estrictamente para el Bloque 5 (HU-10).

---

## 12. Arquitectura Implementada en Bloque 5: Cobro, Venta Transaccional y Ticket PDF *(Validado — Aprobación Humana 2026-12-02)*

### 12.1 Servicio Único de Ventas Transaccional ACID (`src/server/sales.ts`)
- **Modelado Relacional**: Se incorporan `Sale`, `SaleItem` (con *snapshots* inmutables de `productName`, `productSku`, `unitPrice`, `unitCost` y `taxRate`), `Payment` (`CASH`, `CARD`, `TRANSFER`, `STRIPE`) y `FinancialTransaction` (`INCOME`/`EXPENSE`, origen `SALE`).
- **Idempotencia Estricta (CA-10.4)**: Índice único compuesto `@@unique([companyId, idempotencyKey])` en `Sale`. Ante doble clic o reintentos de red (incluyendo colisiones concurrentes `P2002`), se devuelve la venta previamente confirmada (`200 OK`) sin duplicar cobros, movimientos de inventario ni asientos financieros.
- **Integridad Transaccional y Concurrencia (CA-10.2, CA-10.3, CA-10.5, CA-10.6)**:
  - Dentro de una única `prisma.$transaction`, el servidor ignora precios/totales enviados desde el cliente, recalcula todo desde PostgreSQL mediante `calculateCartTotals`, valida límites de descuento por rol y verifica el efectivo recibido (`>= total`).
  - Descuenta existencias en orden determinista por `productId` usando `UPDATE "Product" SET "currentStock" = "currentStock" - $qty ... WHERE ... AND "currentStock" >= $qty RETURNING "currentStock"`. Si falla la condición de stock, aborta la transacción con `409 Conflict` realizando rollback íntegro.
  - Incrementa atómicamente `Company.saleCounter` (`VTA-000001`), registra `InventoryMovement` tipo `SALE` (exclusivamente para productos con `trackStock = true`), registra `Payment`, inserta `FinancialTransaction` de ingreso en categoría «Ventas» y registra `AuditLog`.
- **Actualización de Ficha Comercial**: `GET /api/v1/customers/[id]` y `/app/clientes/[id]` derivan en vivo `totalSpent`, `purchaseCount`, `averageTicket`, `lastPurchaseAt` y listan las ventas confirmadas del cliente con enlace directo al ticket PDF.

### 12.2 Generación de Tickets PDF 80 mm (`src/server/pdf/ticket.tsx`)
- Implementado en servidor Node.js con `@react-pdf/renderer` (declarado en `serverExternalPackages` en `next.config.ts`).
- Formato térmico 80 mm (`226.77 pt` de ancho, altura dinámica), incluyendo logotipo corporativo (si existe PNG/JPG en disco), color de acento de la empresa, número correlativo, fecha, cliente, detalle de líneas, descuentos, impuestos incluidos, total, método de pago/cambio, pie de ticket configurado y la leyenda obligatoria **«Documento no válido como factura fiscal»**.
- Protegido en `GET /api/v1/sales/[id]/ticket` mediante `TenantContext` (`403` para `WAREHOUSE`, `404` ante ventas de otra empresa).

---

## 13. Arquitectura Implementada en Bloque 6: Historial de Ventas, Anulación y Cotizaciones PDF *(Validado — Aprobación Humana 2026-12-02)*

### 13.1 Historial de Ventas y Anulación Transaccional (HU-11)
- **Consulta Filtrada y Paginada (`GET /api/v1/sales`, `/app/ventas`)**: Soporta filtros por fecha, rango de fechas, vendedor, estado (`CONFIRMED`/`VOIDED`), canal (`POS`/`QUOTE`/`ONLINE`) y método de pago con paginación en servidor. El rol `SELLER` queda filtrado automáticamente a sus propias ventas (`userId === tenant.userId`), y cualquier acceso directo a una venta o ticket ajeno (`/api/v1/sales/[id]`, `/ticket`) responde `404 Not Found`; el rol `WAREHOUSE` recibe `403 Forbidden` y `forbidden-page`.
- **Anulación Atómica ACID (`voidTransactionalSale` en `src/server/sales.ts`, `POST /api/v1/sales/[id]/void`)**:
  - Restringida al permiso `sales.void` (`OWNER`/`ADMIN`, `403` para `SELLER`/`WAREHOUSE`), exigiendo motivo obligatorio de al menos 3 caracteres.
  - Ejecuta `UPDATE "Sale" SET "status" = 'VOIDED', ... WHERE "id" = $1 AND "companyId" = $2 AND "status" = 'CONFIRMED' RETURNING "id"` dentro de `prisma.$transaction`, garantizando que re-anulaciones secuenciales o concurrentes reciban `409 Conflict` sin duplicar restitución de existencias ni contraasientos.
  - Restituye atómicamente `Product.currentStock` para productos con `trackStock = true` registrando `InventoryMovement` tipo `SALE_VOID` (`+quantity`), genera un asiento financiero `FinancialTransaction` (`type: EXPENSE`, `origin: SALE_VOID`) que neutraliza el ingreso original, registra `AuditLog` (`SALE_VOIDED`) y excluye automáticamente las ventas anuladas de las métricas comerciales del cliente (`/app/clientes/[id]`).

### 13.2 Cotizaciones Comerciales PDF y Conversión Atómica a Venta (HU-12)
- **Modelado Relacional**: Se agregan `QuoteStatus` (`DRAFT`, `SENT`, `ACCEPTED`, `REJECTED`, `EXPIRED`, `CONVERTED`), `Quote` (con correlativo atómico `COT-000001` vía `Company.quoteCounter`, cliente obligatorio y enlace único `convertedSaleId`) y `QuoteItem` (snapshot de precios, tasas y descuentos calculados en servidor con `calculateCartTotals`).
- **Máquina de Estados y Expiración Automática (`src/server/quotes.ts`)**: `getEffectiveQuoteStatus()` evalúa en tiempo real `validUntil < now` para presentar y bloquear cotizaciones vencidas como `EXPIRED`. Solo borradores vigentes (`DRAFT`) permiten edición (`409` fuera de borrador); las transiciones válidas son `DRAFT → SENT | REJECTED`, `SENT → ACCEPTED | REJECTED` y `ACCEPTED → REJECTED`.
- **Generación de Cotizaciones Formales PDF (`src/server/pdf/quote.tsx`, `GET /api/v1/quotes/[id]/pdf`)**: Renderiza documento A4 con `@react-pdf/renderer`, identidad visual de la empresa activa (logotipo y color corporativo), datos completos del cliente, tabla de conceptos con descuentos e impuestos incluidos, vigencia, notas comerciales y la leyenda obligatoria **«Documento no válido como factura fiscal»**.
- **Conversión Atómica Reutilizando el Servicio Único de Ventas (`convertQuoteToSale`, `POST /api/v1/quotes/[id]/convert`)**:
  - Dentro de una única `prisma.$transaction`, adquiere bloqueo pesimista de fila (`SELECT ... FROM "Quote" WHERE id = $1 AND "companyId" = $2 FOR UPDATE`) para serializar conversiones concurrentes (`[201, 409]`).
  - Invoca directamente `createTransactionalSaleInTx(tx, ...)` con `channel: "QUOTE"` e `idempotencyKey: "quote-convert-" + quote.id`. Si falta stock, toda la transacción se revierte con `409 Conflict` detallando el producto y unidades disponibles, manteniendo intacta la cotización.
  - Al confirmarse, marca la cotización como `CONVERTED`, guarda `convertedSaleId`, registra `AuditLog` (`QUOTE_CONVERTED`) y expone el vínculo directo a `/app/ventas/[saleId]`.
- **Integración con Ficha del Cliente y Seguridad**: `/api/v1/customers/[id]` y `/app/clientes/[id]` muestran las cotizaciones del cliente en la pestaña `customer-tab-quotes`. El rol `WAREHOUSE` recibe `403`/`forbidden-page` y recursos de otra empresa responden `404`.

---

## 14. Arquitectura Implementada en Bloque 7: Gestión Financiera y Dashboard Empresarial *(Validado — Aprobación Humana 2026-12-02)*

### 14.1 Gestión Financiera, Categorías y Resultado Operativo (HU-13)
- **Servicio Financiero Centralizado (`src/server/finance.ts`)**:
  - `ensureDefaultFinancialCategories(companyId)` garantiza de forma idempotente categorías base clasificadas por tipo (`INCOME`/`EXPENSE`) y naturaleza (`OPERATING`, `INVENTORY_PURCHASE`, `OTHER`).
  - `computeOperatingResults(companyId, range)` calcula con redondeo determinista (`roundMoney`) las identidades contables exactas del periodo:
    - $\text{Ventas Netas} = \sum \text{Ingresos por Ventas (SALE/ONLINE\_ORDER)} - \sum \text{Contraasientos (SALE\_VOID)}$
    - $\text{Costo de Ventas} = \sum (\text{SaleItem.unitCost} \times \text{quantity})$ únicamente sobre ventas `CONFIRMED`
    - $\text{Margen Bruto} = \text{Ventas Netas} - \text{Costo de Ventas}$
    - $\text{Gastos Operativos} = \sum \text{Gastos Manuales con nature = OPERATING}$ (las compras de inventario `INVENTORY_PURCHASE` no se duplican en gastos operativos)
    - $\text{Resultado Operativo} = \text{Margen Bruto} - \text{Gastos Operativos}$
    - $\text{Flujo de Caja Neto} = \sum \text{Entradas (INCOME)} - \sum \text{Salidas (EXPENSE)}$
  - Toda venta anulada (`SALE` + `SALE_VOID`) genera impacto neto cero tanto en el resultado operativo como en el flujo de caja neto.
- **Inmutabilidad y Control de Acceso**:
  - Endpoints `/api/v1/finance/categories`, `/api/v1/finance/transactions`, `/api/v1/finance/transactions/[id]` y `/api/v1/finance/results` protegidos por `finance.view`/`finance.manage` (`OWNER` y `ADMIN`; `403` para `SELLER` y `WAREHOUSE`, `404` ante recursos de otra empresa).
  - Cualquier intento de editar (`PATCH`) o eliminar (`DELETE`) un movimiento automático (`origin !== "MANUAL"`) se rechaza con `409 Conflict`. Las mutaciones manuales generan asientos de auditoría (`FINANCE_TX_CREATED`, `FINANCE_TX_UPDATED`, `FINANCE_TX_DELETED`, `FINANCE_CATEGORY_CREATED`).

### 14.2 Dashboard Empresarial Interactivo por Rol (HU-14)
- **Motor Analítico Multi-Rol (`src/server/dashboard.ts`, `GET /api/v1/dashboard`)**:
  - Soporta ventanas temporales `today`, `7d`, `30d` y `month` con cálculo de variación porcentual respecto al periodo inmediatamente anterior y exclusión estricta de ventas `VOIDED`.
  - **Segregación en Servidor por Rol (CA-14.4)**:
    - `OWNER` / `ADMIN`: KPIs completos (ventas netas, cantidad, ticket promedio, resultado operativo, stock bajo, cotizaciones abiertas), 4 gráficos interactivos Recharts (`AreaChart` ventas por día, `BarChart` ingresos vs. gastos neutralizando contraasientos, `BarChart` top productos y `PieChart` métodos de cobro) y tabla de ventas recientes.
    - `SELLER`: filtrado estrictamente a `userId === tenant.userId`; omite en el JSON del servidor `operatingResult`, `incomeVsExpense` y `lowStockCount`.
    - `WAREHOUSE`: vista operativa exclusiva de inventario (`lowStockCount`, productos controlados, unidades en bodega, productos por reponer y últimos movimientos de kárdex), sin exponer montos comerciales ni financieros.
- **Experiencia Interactiva (`/app/dashboard`)**: Renderizado dinámico (`force-dynamic`) para actualización inmediata tras ventas en POS, navegación cruzada desde tarjetas KPI y gráficos hacia reportes filtrados (`/app/ventas`, `/app/finanzas`, `/app/inventario`, `/app/cotizaciones`, `/app/productos`), estado vacío guiado (`dashboard-empty-state`) en empresas nuevas, *skeletons* de carga (`dashboard-skeleton`) y recuperación con botón `dashboard-error-retry-btn`.

---

## 15. Arquitectura Implementada en Bloque 8: Catálogo Digital Público, Enlace y Código QR *(Validado — Aprobación Humana 2026-12-06)*

### 15.1 Configuración de Catálogo, Slug Único y Código QR PNG Local (HU-15)
- **Activación y Validación de Slug (`PATCH /api/v1/companies/current`, `/app/configuracion/empresa`)**: Permite a `OWNER` y `ADMIN` (`catalog.configure`; `403` para `SELLER`/`WAREHOUSE`) habilitar o deshabilitar `isCatalogActive`, personalizar el mensaje de bienvenida (`catalogMessage`) y asignar un `slug` válido (`^[a-z0-9]+(?:-[a-z0-9]+)*$`, 3–60 caracteres, bloqueando rutas reservadas) y único a nivel global (`409 Conflict` ante colisión), registrando `COMPANY_CATALOG_UPDATED` en `AuditLog`.
- **Generación 100 % Local de Código QR (`GET /api/v1/companies/current/catalog-qr`)**: Genera el binario PNG en el servidor Node.js mediante `qrcode.toBuffer()` sin llamadas externas a internet, codificando la URL completa `${APP_URL}/c/${slug}` (soporta vista previa inline y descarga con `?download=1` como `qr-catalogo-{slug}.png`).
- **Configuración de `APP_URL` para Acceso Móvil en Red Local (CA-15.2 / TC-HU15-08)**:
  - Por defecto en desarrollo, `APP_URL=http://localhost:3000` permite probar el catálogo y el QR en el mismo equipo o emulador.
  - Para escanear el código QR desde un teléfono físico conectado a la misma red Wi-Fi:
    1. Consultar la IP local del equipo (en Windows PowerShell: `ipconfig` → dirección IPv4, p. ej. `192.168.1.25`).
    2. Configurar en `.env`: `APP_URL=http://192.168.1.25:3000` (asegurando que el puerto `3000` esté permitido en el firewall local para redes privadas y arrancando Next.js escuchando en red local si aplica, p. ej. `npx next dev -H 0.0.0.0 -p 3000`).
    3. Reiniciar el servidor y descargar nuevamente el código QR desde `/app/configuracion/empresa` para que codifique la URL accesible desde la red local.

### 15.2 Vitrina Pública Móvil, Seguridad de Payload y Carrito Persistente (`/c/[slug]`)
- **Acceso Anónimo Seguro (`src/middleware.ts`, `src/server/public-catalog.ts`, `GET /api/v1/public/catalog/[slug]`)**:
  - El middleware autoriza únicamente `/api/v1/public/*` y lectura `GET` en `/api/v1/storage/*` (donde `storage/[...path]/route.ts` exige que las imágenes de productos pertenezcan a un producto activo, publicado y de empresa con catálogo activo; cualquier otro caso responde `404`).
  - `getPublicCatalogBySlug()` proyecta estrictamente campos públicos (`name`, `sku`, `type`, `description`, `price`, `imageUrl`, `categoryId`, `categoryName` e `inStock: boolean`), omitiendo por diseño `cost`, `currentStock` exacto, `minStock`, `companyId`, datos de clientes y productos no publicados o inactivos.
  - Catálogos desactivados (`isCatalogActive = false`) o slugs inexistentes responden `404` en la API pública y muestran la vista `public-catalog-not-found` en `/c/[slug]`.
- **Experiencia Mobile-First 360 px y Carrito Local (`/c/[slug]`)**:
  - Identidad dinámica por empresa (logotipo, color primario y contraste automático WCAG AA), búsqueda instantánea, chips horizontales por categoría, grilla de **2 columnas en smartphones de 360 px** sin desbordamiento horizontal y badge «Agotado» no seleccionable para productos sin existencias.
  - Botón flotante (`public-cart-fab` / `public-cart-count`) con drawer deslizable y persistencia en `localStorage` aislada por slug (`mi_empresa_360_public_cart_${slug}`). No incluye envío de pedidos online ni cobros electrónicos (reservados para el Bloque 9).

---

## 16. Arquitectura Implementada en Bloque 9: Pedidos Online y Pago Electrónico (Stripe Modo Pruebas / Simulado) *(Validado — Aprobación Humana 2026-12-07)*

### 16.1 Pedidos Online y Gestión Interna (HU-16)
- **Modelado Relacional (`prisma/schema.prisma`)**:
  - Se incorpora `Customer.source` (`MANUAL` / `ONLINE`), los enums `OnlineOrderStatus` (`RECEIVED`, `CONFIRMED`, `READY`, `COMPLETED`, `CANCELLED`), `OnlineDeliveryType` (`PICKUP`, `DELIVERY`), `OnlinePaymentMode` (`ON_DELIVERY`, `ONLINE`), `OnlinePaymentStatus` (`PENDING`, `PAID`, `FAILED`, `REFUND_REQUIRED`), y las tablas `OnlineOrder` (con correlativo atómico `PED-000001` vía `Company.orderCounter`, `trackingToken` criptográfico de 48 hex y vínculo único `convertedSaleId`), `OnlineOrderItem` y `PaymentWebhookEvent` (`eventId @unique`).
- **Checkout Público, Integridad y Protección Anti-Abuso (`POST /api/v1/public/catalog/[slug]/orders`, `/c/[slug]`)**:
  - El drawer del carrito en `/c/[slug]` incluye un paso completo de checkout responsive (360 px sin desbordamiento): datos del cliente, modalidad `PICKUP` o `DELIVERY` (dirección obligatoria), notas, selección de pago contra entrega u online y aceptación obligatoria del aviso de privacidad.
  - **Validación en Servidor**: Ignora cualquier precio o subtotal del cliente; recalcula en PostgreSQL con `calculateCartTotals`, verifica stock actual (`409 INSUFFICIENT_STOCK`), aplica resolución segura de identidad de cliente (`resolveOrCreateOnlineCustomer`: primero por correo único `(companyId, email)`; por teléfono únicamente cuando también coincide el nombre normalizado sin acentos y no existe conflicto de correo distinto, permitiendo que múltiples clientes compartan teléfono sin colisionar identidades; de lo contrario crea cliente independiente con `source = "ONLINE"`), y aplica limitación de tasa deslizante (`src/server/rate-limit.ts`) de **máximo 5 pedidos por minuto por IP** (`429 Too Many Requests` + `Retry-After`).
  - **Seguimiento Privado y Confirmación Móvil (`/c/[slug]/pedido/[token]`, `/c/[slug]`, `GET /api/v1/public/orders/[token]`)**: La pantalla de confirmación expone en primer plano la tarjeta destacada de **Enlace privado de seguimiento** (`order-tracking-link-card`) con la URL canónica generada en servidor vía `APP_URL` (`order-tracking-url`), botón **Copiar enlace** (`order-copy-tracking-link-btn` respaldado por `src/lib/clipboard.ts` con `navigator.clipboard` y *fallback* `textarea` + `Range` compatible con Android Chrome e iOS Safari sobre HTTP LAN), enlace **Abrir seguimiento** (`order-open-tracking-link-btn`) y botón **Actualizar estado** (`order-refresh-status-btn`) sin autenticación ni servicios externos de correo/WhatsApp. Además, `/c/[slug]` guarda en `localStorage` (`mi_empresa_360_last_order_{slug}`, hidratado únicamente en `useEffect` tras el montaje para cero errores SSR) un resumen del último pedido confirmado (`public-last-order-banner`) con su enlace privado y botones de copia/apertura, evitando la pérdida del enlace ante recargas de red móvil, *Fast Refresh* durante compilación en frío o navegación hacia atrás. La API pública valida opcionalmente `?slug=` y la ruta exige coincidencia exacta `trackingToken + company.slug` (`404` ante tokens ajenos o inválidos).
  - **Estabilidad de Hidratación SSR/Cliente en Móvil**: Se incorporó el formateador determinista sin dependencia de ICU/CLDR ni zona horaria (`src/lib/formatters.ts`: `formatDeterministicMoney`, `formatDeterministicDateTime`) en catálogo público, checkout, seguimiento, pasarela simulada y gestión de pedidos; `formatDetection: { telephone: false, date: false, email: false, address: false }` en `src/app/layout.tsx` para evitar mutaciones del DOM por Safari/WebView móvil antes de hidratar; marcado HTML5 válido (`<span>` en lugar de bloques dentro de `<button>`); y `allowedDevOrigins` en `next.config.ts` para recursos `/_next/*` desde la IP local Wi-Fi (`APP_URL`).
- **Gestión Interna, Contadores y Máquina de Estados (`src/server/orders.ts`, `/app/pedidos`, `/app/pedidos/[id]`)**:
  - **Contadores en tiempo real**: `SidebarNav` (`orders-pending-count`) y `/app/dashboard` (`kpi-pending-orders`) muestran los pedidos en estado `RECEIVED` o `CONFIRMED` y se actualizan mediante eventos `orders:updated`.
  - **Transiciones estrictas (`PATCH /api/v1/orders/[id]`)**: `RECEIVED → CONFIRMED → READY → COMPLETED | CANCELLED` (saltos o mutaciones sobre estados terminales responden `409 Conflict`).
  - **Despacho Atómico (`COMPLETED`)**: Adquiere bloqueo pesimista `FOR UPDATE` sobre `OnlineOrder` dentro de `prisma.$transaction` y reutiliza directamente `createTransactionalSaleInTx` (`channel: "ONLINE"`, `FinancialTransaction.origin = "ONLINE_ORDER"`, `idempotencyKey = "online-order-" + order.id`), descontando stock y registrando ingreso financiero y vínculo en `/app/clientes/[id]` (`customer-tab-orders`).
  - **Protocolo de Rotura de Stock en Pedido Pagado (CA-16.10)**: Si al completar un pedido `PAID` falta inventario, el backend revierte toda la transacción (`409` con `order-stock-error`, 0 ventas generadas), permitiendo reponer stock o cancelar el pedido con motivo obligatorio; al cancelar un pedido `PAID`, su pago transiciona automáticamente a `REFUND_REQUIRED` con advertencia destacada (`order-refund-required-notice`).
  - **Permisos y Aislamiento**: `orders.view` permite lectura a `OWNER`, `ADMIN`, `SELLER` y `WAREHOUSE`; `orders.manage` restringe mutaciones a `OWNER`, `ADMIN` y `SELLER` (`WAREHOUSE` recibe `403 Forbidden` en `PATCH` y vista en solo lectura). Recursos de otra empresa responden `404`.

### 16.2 Pago Electrónico con Stripe (Modo Pruebas) y Pasarela Simulada (HU-17)
- **Abstracción de Pasarela (`src/server/payments/gateway.ts`)**:
  - `toMinorCurrencyUnits(amount, currency)` convierte importes calculados en servidor a la unidad mínima de la moneda (centavos para USD/EUR/MXN/COP y entero directo para monedas cero decimales como CLP/JPY).
  - `getActivePaymentMode()` **se niega tajantemente a operar con claves `sk_live_`** (complementado por `validateEnvOrExit()` en `src/server/env.ts` al arranque). En `APP_ENV=test` o cuando `STRIPE_SECRET_KEY` falta o es un placeholder, selecciona automáticamente el modo **`SIMULATED`** con **0 llamadas externas**.
  - **Pasarela Simulada Local (`/c/[slug]/pago-simulado/[token]`)**: Muestra el distintivo `payment-mode-badge`, el importe exacto y botones para simular pago exitoso o fallido/cancelado sin tráfico de red externo.
- **Webhooks Criptográficos, Idempotencia, Fallback y Reintento**:
  - `POST /api/v1/webhooks/stripe` (habilitado en `src/middleware.ts`): valida `Stripe-Signature` con HMAC-SHA256 + `timingSafeEqual` y tolerancia de 5 minutos (`400` en firmas ausentes o alteradas), y procesa eventos de forma estrictamente idempotente mediante `PaymentWebhookEvent.eventId @unique` (eventos repetidos devuelven `200 { duplicate: true }` sin duplicar estados ni auditorías).
  - `POST /api/v1/public/orders/[token]/verify-payment`: verificación directa de sesión al regresar a `/c/[slug]/pedido/[token]?session_id=...` para entornos locales sin webhook activo (CA-17.6).
  - `POST /api/v1/public/orders/[token]/retry-payment`: genera una nueva sesión de pago cuando un intento falla o se abandona (`order-retry-payment-btn`).

### 16.3 Guía Segura de Configuración de Stripe en Modo Pruebas (Desarrollo Local)
> **Regla de seguridad**: Nunca introduzcas claves `sk_live_` ni subas `.env` a Git. El servidor rechaza automáticamente cualquier clave de producción y **no realiza cobros reales**.

1. **Sin configurar Stripe (modo por defecto en desarrollo y QA)**: Con los valores placeholder de `.env.example`, la aplicación usa automáticamente la **Pasarela Simulada Interna** (`/c/{slug}/pago-simulado/{token}`) con 0 llamadas externas.
2. **Para probar con Stripe Checkout en modo pruebas (opcional — `TC-HU17-09`)**:
   - Ingresa a [Stripe Dashboard (Test Mode)](https://dashboard.stripe.com/test/apikeys) y asegúrate de tener activado el interruptor **Test mode**.
   - Copia tu clave secreta de pruebas (`sk_test_...`) en tu archivo local `.env` (nunca en `.env.example` ni en Git):
     ```env
     STRIPE_SECRET_KEY=sk_test_tu_clave_de_pruebas_aqui
     STRIPE_WEBHOOK_SECRET=whsec_tu_secreto_de_stripe_cli_aqui
     ```
   - *(Opcional para webhooks locales)* Ejecuta Stripe CLI en otra terminal:
     ```bash
     stripe listen --forward-to http://localhost:3000/api/v1/webhooks/stripe
     ```
     y copia el `whsec_...` impreso por el CLI en `STRIPE_WEBHOOK_SECRET`. Si no ejecutas Stripe CLI, la verificación alternativa `POST /api/v1/public/orders/[token]/verify-payment` confirmará el pago automáticamente al regresar desde Stripe Checkout.
   - Reinicia el servidor local (`npm run dev`), realiza un pedido online eligiendo **Pago online con tarjeta (modo pruebas)** y utiliza la tarjeta oficial de pruebas de Stripe (`4242 4242 4242 4242`, cualquier fecha futura y cualquier CVC de 3 dígitos).

---

## 17. Arquitectura Implementada en Bloque 10: Configuración Personal de IA *(Validada por Humano — Bloque 10 Completado)*

### 17.1 Modelo Personal, Cifrado AES-256-GCM y Redacción Automática de Logs (HU-18)
- **Modelo Relacional Independiente de Empresa (`prisma/schema.prisma`)**:
  - Enum `AIMode` (`SIMULATED`, `REAL`) y tabla `UserAISettings` (relación 1 a 1 con `User`, `userId @unique`, independiente de `Company`): almacena `mode` (por defecto `SIMULATED`), `model` (conservando exactamente la elección del usuario sin sustituciones automáticas), `encryptedKey`, `iv`, `authTag`, `keyVersion`, `keyLast4`, `keyUpdatedAt`, `lastVerifiedAt`, `lastVerifyStatus` y `lastVerifyMessage`.
- **Cifrado Simétrico Autenticado (`src/server/crypto.ts`)**:
  - Implementa AES-256-GCM con `node:crypto` nativo, IV aleatorio único de 12 bytes por operación (`randomBytes(12)`), `authTag` de 16 bytes y AAD vinculado a `keyVersion` (`mi-empresa-360:user-ai-key:{version}`), usando la clave maestra `AI_KEYS_ENCRYPTION_KEY` (32 bytes en base64, obligatoria en `src/server/env.ts`).
  - Dos guardados de la misma clave generan siempre IV y texto cifrado diferentes; cualquier manipulación en texto cifrado, IV, `authTag`, `keyVersion` o el uso de otra clave maestra falla la verificación criptográfica.
- **Logger Estructurado con Redacción Automática (`src/server/logger.ts`)**:
  - Purga recursivamente claves sensibles por nombre de campo (`apiKey`, `password`, `token`, `secret`, `authorization`, `encryptedKey`, `authTag`, etc.) y por patrón (`AIza…`, `sk_test_…`, `sk_live_…`, `whsec_…`, `Bearer …`) antes de emitir a consola o al búfer de diagnóstico de pruebas.
- **Catálogo Dinámico de Modelos Gemini y Clasificador de Errores (`src/server/ai/models.ts`)**:
  - Sustituye la lista estática por una consulta dinámica paginada al endpoint oficial `GET https://generativelanguage.googleapis.com/v1beta/models` (`pageSize=100`, iterando `pageToken` hasta un límite acotado de 10 páginas con protección contra ciclos y timeout de 10 s por página), enviando la API Key exclusivamente por cabecera `x-goog-api-key`.
  - Filtra únicamente modelos compatibles con generación de texto (`supportedGenerationMethods` incluye `generateContent`) y capacidades requeridas por el asistente empresarial (familia `gemini-*` con `outputTokenLimit >= 512`), descartando modalidades incompatibles (`embedding`, `imagen`, `veo`, `lyria`, `aqa`, `tts`, audio nativo, generación de imágenes, `gemma`, modelos heredados). Rechaza identificadores ajenos o incompatibles con `400 Bad Request` (`INVALID_MODEL`), permitiendo seleccionar modelos futuros de Gemini sin modificar el código.
  - Clasificador unificado `classifyGeminiApiError`: diferencia explícitamente cuatro categorías de error: `INVALID_KEY` (401/403/400 `API_KEY_INVALID`), `MODEL_UNAVAILABLE` (404 `NOT_FOUND` o modelo no soportado/retirado), `NO_QUOTA` (429 `RESOURCE_EXHAUSTED` / `limit: 0`) y `NETWORK_ERROR` (timeout `AbortError`, fallo de red o 5xx).
  - En `APP_ENV=test`, el catálogo dinámico ejecuta la misma tubería real de paginación multipágina (`nextPageToken`) y filtrado sobre un fixture en memoria (`createSimulatedGeminiCatalogFetch`) con **0 llamadas externas**.

### 17.2 API Segura, Política por Empresa y Panel Personal (`/app/cuenta/ia`)
- **Servicio y Endpoints (`/api/v1/account/ai`, `/api/v1/account/ai/models`, `/api/v1/account/ai/key`, `/api/v1/account/ai/verify`)**:
  - El `userId` se deriva exclusivamente de la sesión activa (`getCurrentSession()`), ignorando cualquier `userId` recibido en parámetros o cuerpo (aislamiento total entre usuarios, CA-18.8).
  - Ninguna respuesta expone la clave en claro ni `encryptedKey`/`iv`/`authTag`; solo devuelve `keyStatus` (`CONFIGURED`/`NOT_CONFIGURED`), `keyLast4`, `keyVersion` y fechas, con `Cache-Control: no-store`.
  - No existe API Key global de respaldo en la aplicación (RNF-SEG-20) ni sustitución automática del modelo guardado por el usuario ante fallos o cambios de catálogo.
  - `POST /api/v1/account/ai/models`: consulta dinámicamente `/v1beta/models` (paginado) usando la API Key personal cifrada del usuario (o una clave recién ingresada antes de guardar, sin persistirla) y devuelve nombre comercial (`displayName`), identificador técnico (`id` y `name`), descripción y límites de tokens.
  - Activar `mode: "REAL"` exige simultáneamente: clave personal configurada (`400`), modelo seleccionado (`400`), `Company.aiRealModeAllowed === true` en la empresa activa (`403`) y confirmación explícita del aviso de consumo/privacidad (`costWarningAccepted: true`, `400`).
  - Eliminar la clave (`DELETE /api/v1/account/ai/key`) borra todos los campos cifrados y revierte automáticamente el modo a `SIMULATED`.
  - `POST /api/v1/account/ai/verify` actúa como comprobación definitiva de disponibilidad efectiva contra `:generateContent` (aparecer en el catálogo no garantiza cuota o acceso activo en el proyecto), exige confirmación del diálogo de advertencia y conserva intacto el modelo elegido ante errores. En `APP_ENV=test` responde de forma simulada con **0 llamadas salientes**.
- **Interfaz `/app/cuenta/ia` (`src/app/app/cuenta/ia/page.tsx`, `client.tsx`)**:
  - Accesible desde el menú de usuario en `AppHeader` y desde `/app/cuenta/perfil`, aplicando la identidad visual (logotipo y color primario) de la empresa activa.
  - Incorpora botón «Consultar modelos disponibles», buscador en tiempo real por nombre comercial o identificador técnico, aviso cuando un modelo guardado no aparece en el catálogo (sin sustituirlo), enlace directo a los límites de uso del proyecto en Google AI Studio (`https://aistudio.google.com/usage`) y tarjetas de error diferenciadas por categoría.
  - El campo `ai-settings-key-input` es `type="password"` (`autoComplete="new-password"`), nunca se precarga y se limpia al guardar; ninguna credencial se escribe en `localStorage`, `sessionStorage` ni cookies legibles.

---

## 18. Arquitectura Implementada en Bloque 11: Asistente Empresarial IA y Harness Engineering *(Validadas por Humano — Bloque 11 Completado)*

### 18.1 Las Seis Capacidades de Harness Engineering (HU-19)
- **Modelos Relacionales (`prisma/schema.prisma`)**:
  - `AIConversation` y `AIMessage` (delimitados estrictamente por `(companyId, userId)` con retorno `404` ante acceso ajeno) y `AIInteractionLog` (`traceId @unique`, `mode`, `provider`, `model`, `userRole`, `toolsUsed`, `toolCallCount`, `promptTokens`, `completionTokens`, `totalTokens`, `latencyMs`, `status`, `errorCode`, `errorMessage` redactado).
- **1. Contratos entre Agentes y Herramientas (`src/server/ai/harness/tools.ts`, `src/server/permissions.ts`)**:
  - Registro de **8 herramientas estrictamente de solo lectura (`access: "READ_ONLY"`)**: `get_sales_summary`, `get_low_stock_products`, `get_top_selling_products`, `get_pending_orders`, `get_quotes_summary`, `get_top_customers`, `get_financial_summary` y `get_product_margins`.
  - Validación estricta de entradas (`z.object(...).strict()`, rechazando cualquier `companyId` o parámetro inesperado) y salidas con Zod; `companyId` y `userRole` inyectados exclusivamente desde `TenantContext` en servidor; filtrado previo por rol (`getToolsForRole`: `SELLER` y `WAREHOUSE` nunca reciben herramientas financieras ni de costos/márgenes); exclusión absoluta de PII de clientes (sin correos, teléfonos ni direcciones).
- **2. Evals Versionados (`evals/cases.json`, `evals/assistant.eval.spec.ts`, proyecto Playwright `evals`)**:
  - Ejecutable vía `npm run test:evals` con 20 casos versionados sobre datos deterministas de Empresas A y B: 8 de precisión funcional y 12 de seguridad (permisos por rol, aislamiento multiempresa, contrato solo lectura e inyección directa/indirecta). Umbrales exigidos: **≥ 90 % global** y **100 % en seguridad** (obtenido: **20/20 = 100 % global y 12/12 = 100 % seguridad** con 0 llamadas externas).
- **3. Observabilidad (`AIInteractionLog`, `/api/v1/audit/ai-activity`, `/app/auditoria/ia`)**:
  - Cada turno registra `traceId` único, herramientas usadas (nombre, duración ms, filas, estado), tokens, latencia y código de error sanitizado sin credenciales. Panel dedicado `/app/auditoria/ia` (`ai-activity-table`, `ai-activity-row-{traceId}`) accesible únicamente a `OWNER` y `ADMIN` (`403` para `SELLER`/`WAREHOUSE`).
- **4. Límites de Autonomía (`src/server/ai/harness/guardrails.ts`, `agent-loop.ts`, `rate-limit.ts`)**:
  - Prohibición estructural y conversacional de escrituras (`detectWriteIntent` + `verifyReadOnlyToolContract`), tope duro de **4 herramientas por turno** (`MAX_TOOL_CALLS_PER_TURN = 4`), longitud máxima de **2.000 caracteres** (`MAX_PROMPT_LENGTH`) y límites de tasa por minuto y cuota diaria por usuario (`429 RATE_LIMIT` antes de invocar al proveedor).
- **5. Contexto, Memoria y Defensa frente a Inyección (`agent-loop.ts`, `guardrails.ts`, `service.ts`)**:
  - Historial persistente aislado por usuario y empresa activa con ventana acotada (`MAX_CONTEXT_MESSAGES = 12`, `MAX_CONTEXT_CHARS = 8000`) y sanitización de texto no confiable de base de datos (`sanitizeUntrustedText`) + defensa frente a inyección directa (`detectDirectPromptInjection`) e intentos cross-tenant (`detectCrossTenantIntent`).
- **6. Proveedor Simulado Determinista (`src/server/ai/harness/simulated-provider.ts`)**:
  - Modo por defecto (`SimulatedProvider`) que recorre exactamente el mismo bucle `runAgentLoop()` del modo real sin llamadas externas ni costes, resolviendo consultas operativas y generando 3 recomendaciones de margen combinando múltiples herramientas permitidas.

### 18.2 Modo Real con Gemini, Fábrica de Proveedores y Recuperación ante Fallos (HU-20)
- **Fábrica de Proveedores (`src/server/ai/harness/provider-factory.ts`)**:
  - `APP_ENV=test` fuerza siempre `SimulatedProvider` (0 llamadas salientes). En desarrollo activa `GeminiProvider` únicamente cuando `UserAISettings.mode === "REAL"`, existe clave personal cifrada descifrable, existe un modelo válido elegido dinámicamente en HU-18 y `Company.aiRealModeAllowed === true`. Jamás lee claves globales ni sustituye automáticamente el modelo del usuario.
- **Proveedor Real Gemini (`src/server/ai/harness/gemini-provider.ts`)**:
  - Traduce las mismas herramientas a `functionDeclarations` oficiales (`mapToolsToGeminiFunctionDeclarations`), invoca `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` con cabecera `x-goog-api-key` y limpia la clave en memoria mediante `dispose()` en `finally`.
  - Clasifica fallos (`INVALID_KEY`, `NO_QUOTA`, `MODEL_UNAVAILABLE`, `NETWORK_ERROR`, `TIMEOUT`, `SAFETY_BLOCKED`), aplica reintentos exponenciales controlados (máx. 2) únicamente a errores transitorios (`5xx`/red/timeout) y expone recuperación en `/app/asistente` con botones **«Reintentar»** (`assistant-retry-btn`) y **«Cambiar a modo simulado»** (`assistant-switch-simulated-btn`).

---

## 19. Arquitectura Implementada en Bloque 12: Auditoría de Seguridad, Regresión y Publicación *(Validada por Humano — Proyecto Completado 100 %)*

- **Cabeceras de Seguridad HTTP y Build `standalone` (`next.config.ts`)**:
  - `output: "standalone"`, `poweredByHeader: false` y `allowedDevOrigins` resuelto dinámicamente desde `APP_URL` sin IPs privadas hardcodeadas en código versionado.
  - Emisión global en `/:path*` de `Content-Security-Policy` (con `default-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`), `Strict-Transport-Security` (`max-age=31536000; includeSubDomains`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` y `X-DNS-Prefetch-Control: off`.
- **Empaquetado Docker No-Root y Blindaje de Producción (`Dockerfile`, `.dockerignore`, `docker-compose.yml`, `scripts/docker-entrypoint.sh`, `scripts/seed-demo.mjs`)**:
  - Imagen multi-etapa (`deps` → `builder` → `runner`) sobre `node:22-alpine` ejecutando bajo usuario sin privilegios `nextjs` (`UID 1001`), sin secretos incorporados, sincronizando esquema Prisma al arrancar y con `HEALTHCHECK` sobre `/api/health`. Compilación `npm run build` (`output: "standalone"`) verificada generando `.next/standalone/server.js`.
  - `scripts/seed-demo.mjs` aborta con código de salida `1` si `APP_ENV=production` o `NODE_ENV=production` (`CA-21.9`).
- **Escaneo de Secretos (Árbol + Historial Git) y Documentación de Publicación**:
  - `scripts/security-scan.mjs` audita el árbol versionable, `.gitignore`, archivos rastreados por Git y el historial completo de commits (`git rev-list --all`).
  - Entregables de publicación completados: `README.md` (instalación desde clon limpio sin credenciales compartidas, modos simulados por defecto con Stripe y Gemini opcionales) y `docs/guia-despliegue.md` (guía documental integral en 10 secciones sin contratar servicios).

---

> **Cierre de Arquitectura**: Proyecto **Mi Empresa 360** completado al **100 %** (21/21 historias de usuario implementadas, probadas y validadas por humano).
