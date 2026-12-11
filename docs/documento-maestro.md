# Documento Maestro de Especificación y Planificación

> **Proyecto**: Mi Empresa 360  
> **Fecha de Finalización del Análisis**: 2026-11-29  
> **Estado**: Aprobado Formalmente por el Usuario — Autorizado para Inicio de Desarrollo  
> **Fecha de Aprobación**: 2026-11-29  
> **Metodología**: Skill Global `analista-de-proyectos` (5 Fases en Proceso Único Consolidado)

---

## 1. Resumen Ejecutivo

**Mi Empresa 360** es una plataforma web integral (*all-in-one*) de gestión comercial y operativa diseñada específicamente para emprendedores, trabajadores autónomos y pequeñas empresas. Su propósito es erradicar la dispersión de herramientas (cuadernos, hojas de cálculo, chats y apps inconexas) unificando en una sola aplicación reactiva:

1. **Gestión comercial completa**: Punto de venta (POS) optimizado para mostrador y tablets, catálogo de productos y servicios con control de existencias, cotizaciones en PDF y gestión de clientes con historial comercial consolidado.
2. **Finanzas y control operativo**: Registro de ingresos automáticos y gastos operativos manuales, flujo de caja y estado de resultados simplificado en tiempo real, reflejados en un dashboard interactivo con KPIs clave.
3. **Canal digital público**: Catálogo online accesible mediante enlace web y código QR descargable, con carrito móvil, recepción de pedidos y pago electrónico mediante **Stripe en modo de pruebas**.
4. **Inteligencia Artificial con Harness Engineering**: Asistente empresarial basado en Google Gemini que opera mediante un bucle de herramientas (*tool use*) de **estricta solo lectura**, con un **modo simulado predeterminado** (100% funcional sin claves) y un **panel de configuración personal** donde cada usuario puede registrar voluntariamente su propia API Key cifrada (AES-256-GCM) para el modo real.
5. **Arquitectura Multiempresa y Multiusuario Segura**: Aislamiento lógico riguroso entre empresas, validación de permisos en el backend mediante 4 roles funcionales, e integridad transaccional (ACID) donde una venta confirmada actualiza de forma atómica inventario, finanzas, historial del cliente e indicadores.

Este quinto proyecto corona el curso de Google Antigravity integrando los aprendizajes de *Mi Finanzas IA*, *DocuSmart*, *Mi Negocio Digital* y *Mi Asistente Autónomo*, respaldado por un arnés de pruebas automatizadas con **Playwright**, trazabilidad rigurosa y sin incurrir en costes externos ni requerir despliegues reales en la nube durante el curso.

---

## 2. Índice de Documentación Detallada

La especificación técnica y funcional completa se distribuye en los siguientes cinco documentos modulares en la carpeta `docs/`, que constituyen la fuente inmutable de verdad para la fase de desarrollo:

- [**01 - Núcleo de la Aplicación y Definición del MVP**](./01-nucleo-y-mvp.md): Delimitación del problema, propuesta de valor, matriz de requisitos funcionales (RF-01 a RF-17), alcance estricto del MVP, exclusiones justificadas y métricas de éxito.
- [**02 - Experiencia de Usuario (UX)**](./02-experiencia-usuario-ux.md): Modelo de roles y matriz de permisos por módulo, mapa de navegación completo, flujos de interacción paso a paso, especificación de pantallas clave, diseño responsive (POS para tablet y catálogo móvil primero) y catálogo de componentes UI.
- [**03 - Requisitos de Calidad**](./03-requisitos-de-calidad.md): Especificaciones no funcionales verificables (rendimiento, seguridad, transaccionalidad, almacenamiento de archivos, cifrado de claves de IA, principios de Harness Engineering, entornos aislados y directrices de auditoría).
- [**04 - Datos y Tecnología**](./04-datos-y-tecnologia.md): Modelo conceptual de datos con diagrama entidad-relación, reglas de integridad, justificación del stack tecnológico (Next.js, TypeScript, PostgreSQL, Prisma, Tailwind CSS, Better Auth), diseño del arnés de IA, estrategia de doble entorno (`dev` vs `test`), contenedores Docker y registro de decisiones técnicas.
- [**05 - Historias de Usuario con Criterios de Aceptación**](./05-historias-de-usuario.md): Catálogo de 21 historias de usuario (HU-01 a HU-21) con criterios BDD (*Dado / Cuando / Entonces*), selectores `data-testid` normalizados, definición de casos de prueba (`TC-HUXX-YY`), matriz de trazabilidad y agrupación en 13 bloques de desarrollo pedagógico.

---

## 3. Matriz Síntesis del Proyecto

| Dimensión | Especificación Aprobada en el Análisis | Documento de Referencia |
| :--- | :--- | :--- |
| **Enfoque de Negocio** | Plataforma de gestión empresarial multiempresa para PyMEs y profesionales | [01 - Núcleo](./01-nucleo-y-mvp.md) |
| **Alcance Funcional** | 17 Requisitos Funcionales (RF-01 a RF-17): POS, Stock, Cotizaciones, Finanzas, Dashboard, Catálogo QR, Pedidos, Stripe Test, Asistente IA | [01 - Núcleo](./01-nucleo-y-mvp.md) |
| **Roles de Usuario** | 4 roles fijos: Propietario (*Owner*), Administrador (*Admin*), Vendedor (*Seller*), Almacén (*Warehouse*) | [02 - UX](./02-experiencia-usuario-ux.md) |
| **Interfaces Críticas** | Dashboard interactivo, POS táctil para computadoras/tablets y Catálogo Web móvil primero | [02 - UX](./02-experiencia-usuario-ux.md) |
| **Seguridad de Acceso** | Sesiones en BD (Better Auth), cookies `httpOnly`, validación en backend de membresía y permisos | [03 - Calidad](./03-requisitos-de-calidad.md) |
| **Seguridad de IA** | Cifrado AES-256-GCM para API Keys de Gemini; clave maestra fuera de Git; sin fallback global; modo simulado por defecto | [03 - Calidad](./03-requisitos-de-calidad.md) |
| **Harness Engineering** | Contratos estrictos de herramientas de solo lectura, límites de invocación (máx. 4), observabilidad (`traceId`) y evals automatizados | [03 - Calidad](./03-requisitos-de-calidad.md) |
| **Stack Full-Stack** | Next.js (App Router) + TypeScript + Tailwind CSS / shadcn/ui + Prisma ORM + PostgreSQL 16 | [04 - Tecnología](./04-datos-y-tecnologia.md) |
| **Servicios Auxiliares** | `@react-pdf/renderer` (Tickets/Cotizaciones), `qrcode` (Generador QR local), `@google/genai` (SDK oficial) | [04 - Tecnología](./04-datos-y-tecnologia.md) |
| **Estrategia QA** | Playwright Test (suites `e2e`, `api`, `unit`, `evals`) contra BD de test aislada (`mi_empresa_360_test`); cero llamadas externas | [04 - Tecnología](./04-datos-y-tecnologia.md) |
| **Despliegue y Entrega** | Entorno local con Docker Compose para PostgreSQL; repositorio público GitHub sin secretos; guía de despliegue documental | [04 - Tecnología](./04-datos-y-tecnologia.md) |
| **Volumen de Trabajo** | 21 Historias de Usuario (HU-01 a HU-21) organizadas en 13 bloques funcionales | [05 - Historias](./05-historias-de-usuario.md) |

---

## 4. Hoja de Ruta de Implementación (Roadmap en 13 Bloques)

La implementación se estructura en **13 bloques funcionales correlativos**, diseñados pedagógicamente para cubrir entre 10 y 15 lecciones del curso, permitiendo demostraciones visuales progresivas e incrementos de valor verificables:

```mermaid
flowchart TD
    B0[Bloque 0: Fundaciones y Entornos\nHU-01] --> B1[Bloque 1: Acceso y Multiempresa\nHU-02, HU-03]
    B1 --> B2[Bloque 2: Configuración y Equipo\nHU-04, HU-05]
    B2 --> B3[Bloque 3: Catálogo e Inventario\nHU-06, HU-07]
    B3 --> B4[Bloque 4: Clientes y Carrito POS\nHU-08, HU-09]
    B4 --> B5[Bloque 5: Venta Transaccional y Ticket\nHU-10]
    B5 --> B6[Bloque 6: Ventas y Cotizaciones\nHU-11, HU-12]
    B5 --> B7[Bloque 7: Finanzas y Dashboard\nHU-13, HU-14]
    B2 --> B8[Bloque 8: Catálogo Público y QR\nHU-15]
    B8 --> B9[Bloque 9: Pedidos Online y Pagos Test\nHU-16, HU-17]
    B7 --> B10[Bloque 10: Configuración Personal de IA\nHU-18]
    B10 --> B11[Bloque 11: Asistente IA y Gemini Real\nHU-19, HU-20]
    B6 --> B12[Bloque 12: Auditoría, Regresión y Cierre\nHU-21]
    B9 --> B12
    B11 --> B12
```

### Detalle de Bloques e Incrementos Demostrables

1. **Bloque 0: Fundaciones y Entorno Aislado** (`HU-01`)
   - *Foco*: Repositorio limpio, Docker con PostgreSQL, validación estricta de variables de entorno, endpoint `/api/health`, arnés de Playwright configurado contra `APP_ENV=test` con bloqueo de red saliente.
   - *Demostración visual*: Landing base, verificación de salud y ausencia de secretos en Git.
2. **Bloque 1: Autenticación y Multiempresa** (`HU-02`, `HU-03`)
   - *Foco*: Registro, login con limitación de intentos, sesiones en BD, onboarding de empresa, selector de empresa activa y aislamiento de rutas por `companyId`.
   - *Demostración visual*: Creación de cuenta, creación de dos empresas distintas y alternancia instantánea entre ellas.
3. **Bloque 2: Identidad Corporativa y Equipo** (`HU-04`, `HU-05`)
   - *Foco*: Carga de logotipo, selección de colores corporativos con validación de contraste en vivo, emisión de invitaciones por enlace y asignación de 4 roles con menú filtrado.
   - *Demostración visual*: Marca aplicada en tiempo real a la interfaz y navegación restringida al iniciar sesión como Vendedor.
4. **Bloque 3: Catálogo e Inventario** (`HU-06`, `HU-07`)
   - *Foco*: CRUD de productos y servicios con categorías, subida de imágenes locales, registro inmutable de movimientos de stock (kárdex), ajustes con motivo y alertas de stock mínimo.
   - *Demostración visual*: Catálogo visual con imágenes y movimientos de inventario reflejados en el kárdex.
5. **Bloque 4: Clientes y Carrito del Mostrador** (`HU-08`, `HU-09`)
   - *Foco*: Directorio de clientes con ficha comercial consolidada, interfaz de POS táctil para computadoras y tablets, búsqueda instantánea, control de descuentos por rol y cálculo exacto de subtotales e impuestos.
   - *Demostración visual*: Operación del carrito y aplicación de descuentos en vista de tablet (horizontal y vertical).
6. **Bloque 5: Venta Transaccional y Ticket PDF** (`HU-10`)
   - *Foco*: Modal de cobro multimétodo, transacción atómica ACID (descuento de stock + ingreso financiero + vinculación a cliente + numeración correlativa + snapshot de precios), prevención de doble clic por clave de idempotencia y generación en servidor del ticket en PDF (80 mm).
   - *Demostración visual*: Venta confirmada, descarga y visualización del ticket PDF y comprobación inmediata del stock descontado y el cliente actualizado.
7. **Bloque 6: Historial de Ventas y Cotizaciones** (`HU-11`, `HU-12`)
   - *Foco*: Historial filtrable de ventas, anulación transaccional con reversión de inventario y finanzas, creación de cotizaciones con vigencia, exportación a PDF formal y conversión atómica en venta final.
   - *Demostración visual*: Anulación de venta con restitución de existencias y conversión en venta de una cotización aprobada.
8. **Bloque 7: Finanzas Operativas y Dashboard** (`HU-13`, `HU-14`)
   - *Foco*: Asientos financieros automáticos y manuales, categorización de ingresos/gastos, cálculo de flujo de caja y resultado operativo, visualización en Dashboard con tarjetas KPI interactivas y gráficos Recharts con filtros temporales.
   - *Demostración visual*: Navegación interactiva por el Dashboard con filtros de fecha y desglose de rentabilidad operativa.
9. **Bloque 8: Catálogo Digital Público y QR** (`HU-15`)
   - *Foco*: Configuración de catálogo público `/c/{slug}`, generación local y descarga de código QR en PNG, vista pública optimizada para dispositivos móviles (360px), filtrado por categorías y carrito público local.
   - *Demostración visual*: Navegación del catálogo en emulador móvil y escaneo funcional del código QR.
10. **Bloque 9: Pedidos Online y Pagos en Modo de Pruebas** (`HU-16`, `HU-17`)
    - *Foco*: Formulario de pedido con opción de entrega/recogida, enlace de seguimiento para clientes, panel de gestión de pedidos en trastienda, integración con Stripe Checkout en modo de pruebas mediante webhook idempotente y pasarela simulada interna para pruebas y contingencias.
    - *Demostración visual*: Pedido realizado desde el móvil, pago completado en Stripe Test y pedido recibido en el panel convertido en venta.
11. **Bloque 10: Configuración Personal de Inteligencia Artificial** (`HU-18`)
    - *Foco*: Panel personal de IA (`/app/cuenta/ia`), almacenamiento cifrado de API Keys mediante AES-256-GCM con vector de inicialización único, catálogo restringido de modelos Gemini, alternancia Simulado/Real, verificación voluntaria de conexión y aislamiento absoluto entre usuarios.
    - *Demostración visual*: Registro de API Key personal (mostrando solo últimos 4 caracteres) y verificación de conexión con aviso de costes.
12. **Bloque 11: Asistente Empresarial y Gemini Real** (`HU-19`, `HU-20`)
    - *Foco*: Asistente conversacional con interfaz de chat, contratos de herramientas de solo lectura (ventas, finanzas, stock, clientes), prevención de acciones de escritura e inyecciones de instrucciones, observabilidad (`traceId`), evals automatizados en modo simulado y ejecución en modo real con Gemini ante clave configurada, con límites de tasa y manejo de fallos.
    - *Demostración visual*: Consultas empresariales complejas resueltas en modo simulado y en modo real mediante la clave personal del usuario.
13. **Bloque 12: Auditoría, Regresión Total y Publicación** (`HU-21`)
    - *Foco*: Ejecución del 100% de la suite de regresión en Playwright (verificando 0 llamadas salientes), pruebas de aislamiento multiempresa en todos los endpoints, escaneo de secretos en el árbol y en el historial de Git, construcción de imagen Docker de producción (`standalone`), redacción del README educativo y entrega de la Guía de Despliegue Documental (`docs/guia-despliegue.md`).
    - *Demostración visual*: Demostración integral de la plataforma de punta a punta y verificación de limpieza de credenciales en Git.

---

## 5. Reglas de Integración Transaccional (Fuente Única de Verdad)

Uno de los pilares arquitectónicos más críticos de Mi Empresa 360 es la **eliminación de estados inconsistentes** entre los módulos. Toda venta generada en el sistema (provenga del mostrador POS, de una cotización aceptada o de un pedido online despachado) se procesa a través del **Servicio Único de Ventas Transaccional**:

```mermaid
sequenceDiagram
    autonumber
    actor Vendedor as Vendedor / Cliente
    participant API as Route Handler (/api/v1/sales)
    participant Guard as Guardas (Auth + Tenant + Permiso + Zod)
    participant Tx as Transacción ACID (Prisma + PostgreSQL)
    participant DB as Tablas (Sales, Stock, Finance, Customer)

    Vendedor->>API: Confirmar venta (carrito + idempotencyKey)
    API->>Guard: Validar sesión, contexto de empresa y permisos
    Guard-->>API: TenantContext verificado
    API->>Tx: Iniciar $transaction interactiva
    Tx->>DB: Verificar stock actual de cada producto (bloqueo condicionado)
    alt Stock insuficiente en algún producto
        Tx-->>API: Rollback automático + Error descriptivo
        API-->>Vendedor: 409 Conflict (Stock insuficiente con detalle de unidades)
    else Stock suficiente
        Tx->>DB: Crear Sale (numeración correlativa por empresa)
        Tx->>DB: Crear SaleItems (snapshot histórico de precios, costos e impuestos)
        Tx->>DB: Descontar stock y registrar InventoryMovement (tipo SALE, inmutable)
        Tx->>DB: Registrar Payment y FinancialTransaction (tipo INCOME, categoría Ventas)
        Tx->>DB: Vincular venta a Customer (historial comercial derivado)
        Tx-->>API: Commit de la transacción
        API-->>Vendedor: 201 Created (Venta confirmada + datos de ticket)
    end
```

### Garantías de la Transacción
- **Atomicidad Total**: No es posible que se descuente el inventario sin registrarse el ingreso en finanzas, o que se cree una venta sin sus líneas de kárdex correspondientes.
- **Invariante de Inventario**: El stock actual siempre equivale exactamente a la suma acumulada de los movimientos del kárdex.
- **Idempotencia**: Si el cliente reenvía la petición por problemas de red o doble clic con la misma clave de idempotencia, el backend retorna la venta previamente registrada sin duplicar cobros ni movimientos.
- **Inmutabilidad y Reversión**: Los registros contables y movimientos de existencias no se editan ni se eliminan; si una venta es anulada por el Administrador, se ejecutan movimientos transaccionales de contraasiento (`SALE_VOID`) restituyendo el inventario y revirtiendo el ingreso en finanzas.

---

## 6. Modelo de Seguridad y Gestión de Credenciales

Para garantizar una publicación segura en GitHub y un entorno de aprendizaje libre de riesgos, la arquitectura implementa una estrategia de seguridad por capas:

```mermaid
flowchart TD
    subgraph Repositorio Público GitHub
        GIT[Código Fuente TypeScript]
        DOCKER[Dockerfile + docker-compose.yml]
        ENVEX[.env.example sin secretos reales]
        DOCS[Documentación Técnica en docs/]
    end

    subgraph Entorno Local del Estudiante
        ENVLOCAL[.env local fuera de Git]
        DBLOCAL[(PostgreSQL en Contenedor Local)]
        MASTERKEY[AI_KEYS_ENCRYPTION_KEY en variable de entorno]
    end

    subgraph Navegador del Usuario
        COOKIE[Cookie de Sesión httpOnly y SameSite]
        UIKEY[Input tipo password para API Key propia]
    end

    subgraph Backend Seguro Next.js
        VAULT[KeyVault: Cifrado AES-256-GCM]
        REDACT[Logger con Redacción Automática de Patrones]
        SIMULATED[Proveedor Simulado de IA y Pagos]
    end

    UIKEY -- POST HTTPS sin persistir en frontend --> VAULT
    MASTERKEY --> VAULT
    VAULT -- Clave cifrada + IV + authTag --> DBLOCAL
    VAULT -. Clave descifrada transitoria en memoria solo para turno activo .-> GEMINI[Google Gemini API]
    SIMULATED -. 100% de operaciones en QA y modo por defecto .-> DBLOCAL
    REDACT -. Purga credenciales antes de escribir .-> LOGS[(Archivos de Log y Trazas)]
```

### Puntos Innegociables de Seguridad
1. **Cero Secretos en el Código**: Prohibición terminante de variables cableadas (*hardcoded*). Todas las claves sensibles provienen del entorno.
2. **Cifrado Robusto de Claves de IA**: Las claves de Gemini introducidas voluntariamente por los usuarios se cifran en backend mediante **AES-256-GCM** antes de tocar el disco. La clave maestra de cifrado es obligatoria y si no existe, el servidor no arranca.
3. **Frontend Ciego**: La interfaz gráfica jamás recibe la clave de API descifrada. La pantalla de configuración solo visualiza el estado (`Configurada: Sí/No`), los últimos 4 caracteres y la fecha de registro.
4. **Ausencia de Fallback Global**: No existe una clave global de Gemini en la aplicación. Si el usuario no ingresa la suya, la aplicación opera perfectamente en **modo simulado**.
5. **Entorno de Pruebas Hermético**: Cuando `APP_ENV=test`, el sistema fuerza por arquitectura el uso de proveedores simulados de IA y pagos, bloquea cualquier intento de petición saliente a internet y hace fallar la prueba si detecta tráfico externo.

---

## 7. Decisiones Críticas para Revisión Humana

Durante el proceso de análisis se identificaron **10 decisiones críticas** que requieren la validación formal del equipo docente y humano antes de iniciar el desarrollo:

### [DC-01] Entorno de Base de Datos Local: PostgreSQL 16 Portable vs. Docker Compose
- **Decisión Aprobada (Opción D)**: Utilizar **PostgreSQL 16 portable en espacio de usuario** (carpeta `.postgres/` excluida de Git), inicializado sin privilegios de administrador y arrancado de forma automatizada mediante los comandos estándar del proyecto (`npm run db:start` o ciclo de `npm run dev`), administrando las bases `mi_empresa_360_dev` y `mi_empresa_360_test`.
- **Alternativa Contenerizada**: Se conserva el archivo `docker-compose.yml` para estudiantes que cuenten con Docker y para su uso en la simulación de producción.

### [DC-02] Gestión de Autenticación: Better Auth vs. Auth.js (NextAuth)
- **Propuesta**: Implementar **Better Auth** con almacenamiento de sesiones en PostgreSQL mediante el adaptador de Prisma.
- **Justificación**: Solución TypeScript nativa, moderna, ligera, con soporte integrado de limitación de tasa (*rate-limiting*), control de sesiones en base de datos fácilmente revocables y sin ataduras a proveedores cloud comerciales.
- **Alternativa**: Utilizar Auth.js con estrategia JWT, la cual dificulta la revocación inmediata de sesiones ante cambios de rol o desactivación de miembros.

### [DC-03] Estrategia de Aislamiento Multiempresa en el MVP: Capa de Servicio vs. Row Level Security (RLS)
- **Propuesta**: Aislamiento estricto garantizado en la **capa de servicios de aplicación**, donde cada consulta y mutación inyecta obligatoriamente el `companyId` verificado del `TenantContext`, validado por una batería integral de pruebas de penetración cruzada en Playwright (`TC-HU03-05`, `TC-HU21-02`).
- **Justificación**: Mantiene el código Prisma idiomático, limpio y comprensible para fines pedagógicos del curso, evitando complejidad en la gestión de políticas RLS y conexiones transaccionales compartidas en Prisma.
- **Evolución Futura**: RLS de PostgreSQL se documenta como mejora recomendada para producción en [docs/04-datos-y-tecnologia.md](./04-datos-y-tecnologia.md).

### [DC-04] Modelo de Roles Fijos (4 Roles) vs. Permisos Granulares Editables
- **Propuesta**: Adoptar **cuatro roles fijos y no editables** en el MVP: *Propietario*, *Administrador*, *Vendedor* y *Almacén*.
- **Justificación**: Cubre con precisión la realidad operativa de las PyMEs sin sobrecargar la interfaz ni la base de datos con tablas de asignación dinámica de permisos y matrices personalizadas de usuario en la primera versión.

### [DC-05] Política de Precios: Precio Final con Impuestos Incluidos
- **Propuesta**: Los precios de venta del catálogo se definen y muestran como **precio final al consumidor (impuestos incluidos)**, calculando la base imponible y el impuesto de forma informativa en tickets y cotizaciones mediante la tasa configurada en la empresa.
- **Justificación**: Es el modelo estándar y transparente para el comercio minorista, venta de mostrador (POS) y catálogo público online para clientes finales en la mayoría de países hispanohablantes.

### [DC-06] Manejo de Stock en Pedidos Online: Descuento al Completar Venta vs. Reserva Temporal
- **Propuesta**: El pedido online no bloquea stock al crearse; la disponibilidad se valida al momento de enviarse y el inventario se descuenta definitivamente cuando el vendedor marca el pedido como **Completado** (entregado y cobrado) en el panel de control.
- **Justificación**: Evita implementar tareas en segundo plano (*cron jobs*) para liberar carritos abandonados o pedidos no pagados que agotarían artificialmente el stock de pequeños negocios durante el MVP.

### [DC-07] Pasarela de Pagos Stripe: Modo de Pruebas con Cuenta Única del Estudiante
- **Propuesta**: Integrar Stripe Checkout alojado exclusivamente en **modo de pruebas** (`sk_test_`), utilizando las credenciales de prueba que cada estudiante configure en su propio `.env`. Se rechaza taxativamente el inicio de la app con claves de producción (`sk_live_`).
- **Justificación**: Permite enseñar el flujo real de webhooks y pagos electrónicos sin coste alguno, sin riesgo de cobros involuntarios y sin la complejidad de Stripe Connect (cuentas de cobro conectadas por empresa), la cual queda para versiones futuras.

### [DC-08] Almacenamiento de API Keys de IA: Cifrado Simétrico en Backend (AES-256-GCM)
- **Propuesta**: Cifrar las claves de Gemini en la base de datos con AES-256-GCM utilizando una clave maestra (`AI_KEYS_ENCRYPTION_KEY`) inyectada en el servidor. El backend descifra la clave transitoriamente en memoria únicamente al invocar la API del proveedor.
- **Justificación**: Protege la confidencialidad de la clave del usuario ante volcados accidentales de la base de datos de desarrollo y cumple con las mejores prácticas de seguridad de credenciales.

### [DC-09] Catálogo de Modelos de Gemini Admitidos
- **Propuesta**: Restringir la selección de modelos en la interfaz a una lista blanca (*allowlist*) de modelos oficiales de la **API de Gemini** con soporte para `generateContent` y llamadas a funciones (*function calling*), encabezada por la familia *Flash* (como `gemini-2.5-flash` o `gemini-3.8-flash` según disponibilidad oficial estable al implementar HU-18) por su equilibrio costo/velocidad.
- **Justificación**: Evita que los usuarios seleccionen modelos incompatibles o experimentales y previene confusiones con los modelos internos utilizados por Antigravity.

### [DC-10] Estructura Pedagógica de 13 Bloques de Historias
- **Propuesta**: Organizar el proyecto en **13 bloques funcionales correlativos** para cubrir de forma natural el objetivo orientativo de 10 a 15 lecciones del curso.
- **Justificación**: Cada bloque culmina con un hito visual demostrable en el navegador y una suite de pruebas automatizada, permitiendo al estudiante comprobar el avance funcional de la plataforma paso a paso.

---

## 8. Principales Riesgos Técnicos y Medidas de Mitigación

| Riesgo Técnico Identificado | Impacto | Probabilidad | Estrategia de Mitigación Implementada en el Diseño |
| :--- | :---: | :---: | :--- |
| **Fuga de datos entre empresas (Tenant Leak)** | Crítico | Baja | Contexto de empresa resuelto únicamente en el servidor a partir de la sesión; filtrado obligatorio por `companyId` en la capa de servicios; pruebas automatizadas Playwright de acceso cruzado entre Empresa A y Empresa B (`TC-HU03-05`, `TC-HU21-02`). |
| **Inconsistencias de stock en ventas concurrentes** | Alto | Media | Descuento atómico de existencias dentro de transacciones ACID en PostgreSQL con comprobación de saldo en base de datos (`stock >= cantidad`); control de idempotencia para prevenir dobles compras. |
| **Exposición accidental de credenciales en GitHub** | Crítico | Media | Configuración estricta de `.gitignore`, validación de variables en arranque, escaneo automático con script `npm run security:scan`, purga de logs con redacción de patrones sensibles y auditoría obligatoria del historial de Git con escáner de secretos previo a publicación. |
| **Costes imprevistos para los estudiantes (APIs externas)** | Alto | Baja | Modo simulado activado por defecto tanto para IA como para Pagos; prohibición de claves de producción de Stripe (`sk_live_`); bloqueo estricto de tráfico saliente en entorno de test; advertencia explícita al usuario antes de verificar o activar el modo real de Gemini. |
| **Complejidad y lentitud en la suite de pruebas** | Medio | Media | Separación de bases de datos (`dev` vs `test`) en el mismo contenedor; base de pruebas reiniciada rápidamente con fixtures deterministas pequeños; pruebas de backend a nivel API mediante peticiones HTTP para permisos y aislamiento, reservando las pruebas UI de navegador para flujos interactivos clave. |
| **Alucinaciones o acciones destructivas del asistente IA** | Alto | Baja | Contratos de herramientas de **estricta solo lectura**; ausencia total de herramientas de modificación o cobro en el registro; inyección del `companyId` desde el servidor; pruebas automatizadas de evals con 100% de éxito en rechazo de mutaciones e inyecciones. |

---

## 9. Lista de Verificación Previa al Inicio de Codificación

Antes de que la Skill `desarrollador-de-historias` comience la implementación de la primera historia de usuario (`HU-01`), se debe verificar el cumplimiento del siguiente protocolo:

- [x] **Cinco Fases de Planificación Concluidas**: Documentos `01`, `02`, `03`, `04` y `05` generados y coherentes entre sí en la carpeta `docs/`.
- [x] **Documento Maestro Generado**: Síntesis ejecutiva y hoja de ruta consolidada en `docs/documento-maestro.md`.
- [x] **Aprobación Humana Explícita**: El usuario humano ha revisado la planificación integral, aprobado las 10 decisiones críticas y autorizado formalmente el paso a desarrollo el 2026-11-29, incorporando tres precisiones:
  1. Elevación de **HU-11 a Must have** (las 21 historias son ahora de prioridad máxima para el MVP).
  2. Protocolo explícito ante **pedidos online pagados con rotura de stock al completar** (bloqueo transaccional, aviso de reposición o cancelación con transición a `REFUND_REQUIRED`).
  3. Documentación de las **limitaciones de red local para códigos QR** basados en `localhost` frente a dispositivos móviles externos.
- [ ] **Generación de los Tres Artefactos Oficiales de Desarrollo**: Tras la aprobación humana, se inicializarán en `docs/`:
  - `docs/arquitectura.md`: Decisiones técnicas, stack confirmado y diseño de datos.
  - `docs/relaciones-historias-pruebas.md`: Traslado de las 21 HUs con sus criterios BDD, selectores `data-testid` y casos `TC-HUXX-YY`.
  - `docs/tablero-historias.md`: Tablero de control centralizado con las 21 historias en estado `Pendiente`.
- [ ] **Cero Código Prematuro**: No se ha instalado ninguna dependencia (`node_modules`), no se han modificado archivos de código de aplicación y no se han contratado servicios externos.

---

> **Planificación Aprobada Formalmente**.  
> Transición autorizada a la Skill global `desarrollador-de-historias` para inicializar los artefactos oficiales de seguimiento y preparar la ejecución de HU-01.
