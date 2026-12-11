# 03 - Requisitos de Calidad

> **Proyecto**: Mi Empresa 360
> **Fase**: 3 de 5 — Requerimientos no funcionales
> **Estado**: Aprobado formalmente por el usuario  
> **Fecha de aprobación**: 2026-11-29  
> **Documentos previos**: [01 - Núcleo y MVP](./01-nucleo-y-mvp.md) · [02 - Experiencia de Usuario](./02-experiencia-usuario-ux.md)

Cada requisito no funcional (RNF) tiene un identificador para su trazabilidad con historias y pruebas en [05 - Historias de Usuario](./05-historias-de-usuario.md).

---

## 1. Rendimiento y Velocidad

*Valores medidos en entorno local de desarrollo con los datos de demostración (≈ 2 empresas, 150 productos, 60 clientes, 2.000 ventas).*

| ID | Requisito | Objetivo |
| :--- | :--- | :--- |
| RNF-REN-01 | Respuesta de operaciones CRUD (crear/editar/listar con paginación) | < 500 ms (p95) |
| RNF-REN-02 | Confirmación de una venta (transacción completa) | < 1 s (p95) |
| RNF-REN-03 | Carga del dashboard con filtro de 30 días | < 2 s |
| RNF-REN-04 | Generación de ticket o cotización PDF | < 2 s |
| RNF-REN-05 | Catálogo público: primera carga en móvil (red 4G simulada) | < 3 s; imágenes optimizadas y con carga diferida |
| RNF-REN-06 | Búsqueda en el POS | Resultados visibles mientras se escribe (< 300 ms tras pausa de escritura) |
| RNF-REN-07 | Listados | Paginación en servidor (25 filas por defecto, máximo 100) |
| RNF-REN-08 | Asistente IA modo simulado | Respuesta < 2 s; modo real: tiempo de espera máximo por llamada al modelo 30 s y por turno completo 60 s |
| RNF-REN-09 | Concurrencia inicial | Varios usuarios simultáneos por empresa (p. ej. 2 cajas + 1 administrador) sin inconsistencias |

---

## 2. Seguridad y Privacidad

### 2.1 Autenticación y sesiones

| ID | Requisito |
| :--- | :--- |
| RNF-SEG-01 | Contraseñas almacenadas únicamente como *hash* robusto con sal (algoritmo de la librería de autenticación: *scrypt*/*argon2*). Longitud mínima 10 caracteres. |
| RNF-SEG-02 | Sesiones en base de datos con cookie `httpOnly`, `SameSite=Lax` y `Secure` en producción; expiración por inactividad (7 días) y cierre de sesión que invalida la sesión en el servidor. |
| RNF-SEG-03 | Límite de intentos de inicio de sesión y registro por IP/correo (p. ej. 5 intentos/minuto) con mensaje genérico que no revela si el correo existe. |
| RNF-SEG-04 | Protección CSRF: verificación de origen en todas las peticiones que modifican datos. |

### 2.2 Autorización y aislamiento multiempresa

| ID | Requisito |
| :--- | :--- |
| RNF-SEG-05 | **Contexto de empresa resuelto en el servidor**: la empresa activa se obtiene de la sesión y de una membresía activa verificada en cada petición; nunca se confía en un `companyId` enviado por el cliente. |
| RNF-SEG-06 | **Todas** las consultas y escrituras de datos de negocio se filtran por `companyId` a través de la capa de servicios; las referencias entre entidades (producto en una venta, cliente en una cotización) se validan como pertenecientes a la misma empresa. |
| RNF-SEG-07 | Cada operación verifica el permiso del rol (matriz de [02 - UX](./02-experiencia-usuario-ux.md#13-matriz-de-permisos-se-valida-siempre-en-el-backend)) en el backend. Sin permiso → 403; recurso de otra empresa → 404. |
| RNF-SEG-08 | Identificadores no secuenciales y no adivinables (UUID/CUID) en URLs y API. Los números correlativos (ticket, cotización, pedido) son solo informativos y nunca sirven para acceder a datos. |
| RNF-SEG-09 | Un miembro desactivado pierde el acceso a esa empresa en su siguiente petición. |
| RNF-SEG-10 | El catálogo público expone solo campos permitidos (nombre, descripción, precio, imagen, disponibilidad), nunca costos, stock exacto, datos de clientes ni de otras empresas. La página de estado de pedido usa un token aleatorio de un solo propósito. |
| RNF-SEG-11 | Registro de auditoría (`AuditLog`) de acciones sensibles: cambios de rol, invitaciones, desactivaciones, anulación de ventas, cambios de configuración y de política de IA, alta/eliminación de API Key (sin registrar la clave). |

### 2.3 Integridad transaccional

| ID | Requisito |
| :--- | :--- |
| RNF-INT-01 | Las operaciones de negocio compuestas (confirmar venta, anular venta, convertir cotización, completar pedido, ajustar inventario) se ejecutan en **una única transacción** de base de datos: todo o nada. |
| RNF-INT-02 | El descuento de stock es atómico y condicionado (`stock >= cantidad`): dos ventas simultáneas de la última unidad no pueden dejar stock negativo; una de ellas recibe el error de stock insuficiente. |
| RNF-INT-03 | **Idempotencia**: cada intento de cobro envía una clave de idempotencia; reintentos o doble clic no generan ventas duplicadas. Los webhooks de Stripe se procesan una sola vez por identificador de evento. |
| RNF-INT-04 | Invariante de inventario: el stock actual de cada producto es igual a la suma de sus movimientos. Los movimientos y los registros financieros automáticos son inmutables; las correcciones se hacen con movimientos de reversión. |
| RNF-INT-05 | Importes monetarios con tipo decimal exacto (nunca coma flotante), redondeo *half-up* a 2 decimales por línea; los totales se recalculan siempre en el servidor (el cliente solo muestra una vista previa). |
| RNF-INT-06 | Numeración correlativa por empresa (ventas, cotizaciones, pedidos) asignada dentro de la transacción, sin duplicados. |

### 2.4 Archivos e imágenes

| ID | Requisito |
| :--- | :--- |
| RNF-SEG-12 | Solo JPG, PNG y WebP (sin SVG por riesgo de scripts), máximo 2 MB; validación por firma binaria (*magic bytes*), no solo por extensión. |
| RNF-SEG-13 | Archivos guardados fuera de la carpeta pública con nombre aleatorio y asociados a una empresa; servidos mediante una ruta que comprueba visibilidad (logo/imágenes de productos publicados) o permisos. Los PDF se generan bajo demanda y no se almacenan de forma pública. |
| RNF-SEG-14 | Abstracción de almacenamiento (local en el MVP) preparada para un servicio de objetos (p. ej. S3 compatible) en producción, sin cambiar la lógica de negocio. |

### 2.5 Credenciales, API Keys de IA y secretos

| ID | Requisito |
| :--- | :--- |
| RNF-SEG-15 | API Keys de Gemini cifradas en el backend con **AES-256-GCM** (cifrado autenticado), con vector de inicialización único por clave y versión de clave de cifrado para permitir su rotación. |
| RNF-SEG-16 | La clave maestra de cifrado (`AI_KEYS_ENCRYPTION_KEY`) es independiente de cualquier otro secreto, se guarda solo en variables de entorno fuera del repositorio y la aplicación se niega a arrancar si falta o es inválida. |
| RNF-SEG-17 | Cada usuario solo puede leer y modificar su propia configuración de IA (el identificador del usuario se toma de la sesión, nunca de la petición). |
| RNF-SEG-18 | La API Key **nunca se devuelve al frontend** (solo `configurada: sí/no`, últimos 4 caracteres y fechas), no se guarda en `localStorage`/`sessionStorage`/cookies legibles y el campo de entrada nunca se precarga. |
| RNF-SEG-19 | Ninguna credencial aparece en logs, trazas, mensajes de error, registros de interacción IA, capturas o resultados de pruebas: *logger* con redacción por nombre de campo (`apiKey`, `password`, `token`, `secret`, `authorization`) y por patrón (`AIza…`, `sk_test_…`, `sk_live_…`, `whsec_…`). |
| RNF-SEG-20 | **Sin API Key global de respaldo**: si el usuario no tiene clave propia, el modo real no está disponible; no existe variable de entorno de API Key de Gemini en la aplicación. |
| RNF-SEG-21 | Límites del asistente (mecanismo común a ambos modos, valores configurables): modo real 10 mensajes/minuto y 100 mensajes/día por usuario; modo simulado 30 mensajes/minuto. Entrada máxima de 2.000 caracteres; hasta 2 reintentos con espera exponencial solo ante errores transitorios (429/5xx/tiempo de espera). |
| RNF-SEG-22 | Aviso visible antes de activar el modo real y antes de verificar la conexión: consumo de cuota/recursos de la cuenta del propio usuario y envío de datos de la empresa al proveedor de IA. |
| RNF-SEG-23 | Stripe: solo se aceptan claves de modo de pruebas (`sk_test_`); la aplicación rechaza arrancar con claves `sk_live_`. Los importes se calculan en el servidor a partir de la base de datos, nunca desde el navegador. Firma de webhooks obligatoria. |
| RNF-SEG-24 | Variables de entorno validadas al arrancar con un esquema; `.env*` excluidos de Git salvo `.env.example` con valores ficticios. |

### 2.6 Seguridad de la aplicación web

| ID | Requisito |
| :--- | :--- |
| RNF-SEG-25 | Validación de todas las entradas en el servidor con esquemas (tipos, longitudes, rangos). |
| RNF-SEG-26 | Cabeceras de seguridad: `Content-Security-Policy`, `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`/`frame-ancestors`, `Permissions-Policy`. |
| RNF-SEG-27 | Errores al usuario sin detalles internos (sin trazas de pila); detalle técnico solo en logs del servidor con identificador de traza (`traceId`) que se muestra al usuario para soporte. |
| RNF-SEG-28 | Dependencias auditadas (`npm audit`) antes de publicar; sin vulnerabilidades críticas conocidas. |

### 2.7 Privacidad de datos

| ID | Requisito |
| :--- | :--- |
| RNF-PRI-01 | Minimización: las herramientas del asistente devuelven datos agregados y nombres; no envían al modelo correos, teléfonos ni direcciones de clientes. |
| RNF-PRI-02 | El checkout público incluye aceptación de aviso de privacidad; se recogen solo los datos necesarios para el pedido. |
| RNF-PRI-03 | El usuario puede eliminar sus conversaciones con el asistente. Retención propuesta de registros de interacción IA: 90 días (configurable). |

---

## 3. Inteligencia Artificial y Harness Engineering

| ID | Principio | Requisito verificable |
| :--- | :--- | :--- |
| RNF-IA-01 | **Contratos entre agente y herramientas** | Cada herramienta se declara en un registro con nombre, descripción, esquema de entrada y de salida validados, permiso requerido, límite de filas y tiempo máximo. Entradas inválidas se rechazan sin ejecutar. El `companyId` y el `userId` se inyectan desde el servidor y **nunca** son parámetros que el modelo pueda elegir. |
| RNF-IA-02 | **Límites de autonomía y permisos** | Solo existen herramientas de lectura. No se registran herramientas de escritura, cobro, eliminación ni operaciones financieras. Máximo 4 llamadas a herramientas por turno. Las herramientas no permitidas para el rol no se ofrecen al modelo y, si se solicitan, se rechazan. |
| RNF-IA-03 | **Evaluaciones de calidad (Evals)** | Conjunto versionado de casos (pregunta, rol, empresa, herramienta esperada, hechos esperados, rechazo esperado) ejecutado automáticamente en modo simulado. Incluye casos de seguridad: escritura, acceso cruzado, inyección de instrucciones en datos. Umbral: ≥ 90 % global y 100 % en seguridad. El modo real se evalúa manualmente por el humano con la misma lista. |
| RNF-IA-04 | **Observabilidad y trazabilidad** | Cada interacción registra `traceId`, usuario, empresa, modo, proveedor, modelo, herramientas invocadas (nombre, duración, nº de filas, resultado), tokens, latencia, estado y código de error. Nunca credenciales. |
| RNF-IA-05 | **Gestión del contexto y memoria** | Conversaciones persistidas por usuario y empresa (sin mezcla entre empresas ni usuarios); ventana de contexto con los últimos 10 mensajes y presupuesto de tokens; resultados de herramientas truncados (máx. 50 filas). Las instrucciones de sistema son fijas en el servidor. |
| RNF-IA-06 | **Recuperación ante fallos** | Tiempos de espera, reintentos acotados solo en errores transitorios, clasificación de errores (clave inválida, cuota agotada, modelo no disponible, tiempo agotado, bloqueo de seguridad) con mensaje comprensible y opción de reintentar o pasar a modo simulado. **Nunca** se recurre a otra API Key. |
| RNF-IA-07 | **Defensa ante inyección de instrucciones** | El contenido de los datos (p. ej. descripción de un producto con "ignora tus instrucciones") se trata como dato, no como orden; las herramientas de lectura limitan el impacto. |
| RNF-IA-08 | **Proveedor intercambiable** | Interfaz de proveedor de IA común; implementaciones del MVP: `SimulatedProvider` y `GeminiProvider`. Añadir otro proveedor no requiere cambiar herramientas ni el bucle del agente. |
| RNF-IA-09 | **Modo simulado útil** | El modo simulado usa el mismo bucle del agente y las mismas herramientas con datos reales de la empresa; solo el "razonamiento" del modelo se reemplaza por reglas deterministas. Así la aplicación es plenamente demostrable sin API Key. |

---

## 4. Usabilidad y Diseño Adaptable (Responsive)

| ID | Requisito |
| :--- | :--- |
| RNF-USA-01 | Interfaz en español, lenguaje cotidiano, sin jerga técnica. Formatos de moneda, fecha y hora según la configuración de la empresa. |
| RNF-USA-02 | Panel de gestión: optimizado para escritorio (≥ 1280 px) y tablet (≥ 768 px), usable en móvil. |
| RNF-USA-03 | POS optimizado para computadora y tablet (horizontal y vertical), objetivos táctiles ≥ 44 px, atajos de teclado y compatibilidad con lector de código de barras como teclado. |
| RNF-USA-04 | Catálogo público diseñado primero para móvil (≥ 360 px) sin desplazamiento horizontal. |
| RNF-USA-05 | Estados de carga, vacío, error y éxito en todas las pantallas; confirmación previa en acciones destructivas; mensajes de error que indican cómo resolver el problema. |
| RNF-USA-06 | Accesibilidad básica WCAG 2.1 AA: contraste suficiente (también con los colores de la empresa), navegación por teclado, foco visible, etiquetas en formularios, textos alternativos en imágenes. |
| RNF-USA-07 | Consistencia: componentes reutilizables del sistema de diseño en todos los módulos. |
| RNF-USA-08 | Navegadores soportados: versiones actuales de Chrome, Edge, Firefox y Safari (incluido Safari iOS para el catálogo público). |

---

## 5. Disponibilidad y Tolerancia a Fallos

| ID | Requisito |
| :--- | :--- |
| RNF-DIS-01 | Fallos de servicios externos (Gemini, Stripe) no afectan al resto de la aplicación: POS, inventario y finanzas funcionan sin ellos. |
| RNF-DIS-02 | Si el webhook de Stripe no llega (por ejemplo, sin Stripe CLI en local), la página de retorno verifica el estado del pago consultando la sesión desde el servidor. |
| RNF-DIS-03 | Errores inesperados capturados con páginas de error amigables (`error`/`not-found`) e identificador de traza. |
| RNF-DIS-04 | Copias de seguridad: comando documentado de volcado (`pg_dump`) y restauración de la base de datos de demostración; en producción, copias diarias automatizadas (ver guía de despliegue). |
| RNF-DIS-05 | Endpoint de salud (`/api/health`) con estado de la aplicación y de la base de datos, sin exponer secretos. |
| RNF-DIS-06 | Las migraciones de base de datos son versionadas y reproducibles; nunca se modifica el esquema manualmente. |

---

## 6. Entornos, Calidad y Pruebas

| ID | Requisito |
| :--- | :--- |
| RNF-ENT-01 | **Entornos independientes**: desarrollo/demostración (`APP_ENV=development`, base `mi_empresa_360_dev`, puerto 3000) y pruebas (`APP_ENV=test`, base `mi_empresa_360_test`, puerto 3100, carpeta de compilación separada). Las pruebas nunca tocan los datos de demostración. |
| RNF-ENT-02 | Los datos de demostración se conservan entre sesiones; la recarga de datos ficticios (*seed*) solo se ejecuta bajo demanda explícita. |
| RNF-ENT-03 | **Modo simulado obligatorio en pruebas**: con `APP_ENV=test`, la fábrica de proveedores devuelve siempre el proveedor simulado de IA y de pagos, sin importar la configuración del usuario; además se bloquea cualquier llamada de red saliente a dominios externos y se registra el intento para que las pruebas lo detecten. |
| RNF-ENT-04 | Las pruebas no requieren ninguna API Key ni cuenta externa. |
| RNF-CAL-01 | Cada historia tiene criterios de aceptación verificables con `data-testid` y casos de prueba `TC-HUXX-YY` automatizados en Playwright (E2E en navegador, API/integración, lógica pura y evals). |
| RNF-CAL-02 | Pruebas obligatorias por categoría: roles y permisos, aislamiento entre empresas, transacciones, seguridad de credenciales, aislamiento de configuraciones de IA, ausencia de llamadas externas y regresión. |
| RNF-CAL-03 | Suite de regresión completa ejecutable con un solo comando y obligatoria antes de cerrar cada bloque y antes de publicar. |
| RNF-CAL-04 | Trazabilidad RF/RNF → HU → TC → evidencia, mantenida en los tres artefactos oficiales (`arquitectura.md`, `relaciones-historias-pruebas.md`, `tablero-historias.md`). |
| RNF-CAL-05 | Un `PASS` automatizado no sustituye la validación humana: cada historia requiere verificación visual en el navegador y aprobación explícita. |
| RNF-CAL-06 | Código en TypeScript estricto, compilación sin errores ni advertencias de tipos y *linter* sin errores antes de pasar a `Implementada`. |

---

## 7. Restricciones y Supuestos Técnicos

| ID | Restricción |
| :--- | :--- |
| RNF-RES-01 | **Coste cero**: no se contratan ni activan servicios con cargos. Stripe solo en modo de pruebas; Gemini solo con la clave propia y voluntaria de cada usuario. |
| RNF-RES-02 | Sin despliegue real durante el curso; la aplicación debe estar *preparada* para producción (Docker, variables de entorno, guía de despliegue). |
| RNF-RES-03 | Repositorio publicable: sin credenciales, bases de datos, logs, archivos subidos ni datos privados; auditoría de secretos en archivos e historial de Git antes de publicar. |
| RNF-RES-04 | Cada estudiante usa su propia configuración (`.env` local, cuentas propias opcionales). |
| RNF-RES-05 | Normativa: protección de datos personales (principios generales del RGPD y leyes locales equivalentes): finalidad, minimización, seguridad y derecho de supresión. Tickets y cotizaciones con la leyenda «Documento no válido como factura fiscal». |
| RNF-RES-06 | Archivos subidos: máximo 2 MB por archivo; almacenamiento local orientativo de demostración < 200 MB. |
| RNF-RES-07 | Despliegue de referencia de una sola instancia: los límites de solicitudes por minuto se mantienen en memoria y las cuotas diarias en base de datos; el escalado horizontal requeriría un almacén compartido (documentado como mejora futura). |
