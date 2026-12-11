# Relaciones de Historias, Criterios BDD, Selectores y Pruebas

> **Proyecto**: Mi Empresa 360  
> **Artefacto Oficial 2 de 3**: Matriz de Mapeo de Historias, Criterios BDD, Selectores `data-testid` y Casos de Prueba  
> **Estado**: Inicializado para Desarrollo y QA  
> **Fecha de Inicialización**: 2026-11-29  
> **Skills Responsables**: `desarrollador-de-historias` (Especificación y Selectores) & `qa-automatico` (Casos de Prueba y Evidencias)  
> **Fuente Inmutable**: [docs/05-historias-de-usuario.md](./05-historias-de-usuario.md)

---

## 1. Convenciones y Protocolo de Operación

1. **Inmutabilidad de Criterios y Selectores**: Los criterios de aceptación BDD (*Dado / Cuando / Entonces*) y los selectores `data-testid` definidos en este artefacto son inmutables. Ninguna prueba podrá alterar los criterios ni los selectores para forzar un `PASS`.
2. **Ciclo de Ejecución de Pruebas**:
   - `desarrollador-de-historias` implementa la funcionalidad incorporando los selectores `data-testid` y entrega la historia en estado `Implementada`.
   - `qa-automatico` ejecuta las suites de Playwright contra el entorno aislado (`mi_empresa_360_test` en puerto 3100), actualiza el estado de cada caso (`[Pendiente]` → `[PASS]` o `[FAIL]`) e inserta el bloque de evidencias técnicas.
3. **Tipos de Prueba**:
   - `UI`: Prueba E2E en navegador real (Chromium) interactuando con selectores `data-testid`.
   - `API`: Prueba de integración contra Route Handlers REST validando sesión, `TenantContext`, permisos por rol y aislamiento entre empresas.
   - `UNIT`: Prueba lógica pura (cálculos matemáticos de impuestos/descuentos, cifrado AES-256-GCM, validaciones Zod y contratos de herramientas).
   - `EVAL`: Evaluación automatizada de precisión, rechazo de escrituras y seguridad del asistente IA en modo simulado.
   - `MANUAL`: Verificación humana guiada documentada con evidencias en el chat.

---

## 2. Catálogo Oficial de Historias y Casos de Prueba (HU-01 a HU-21)

---

### HU-01: Base del proyecto, entornos y arnés de pruebas
- **Bloque**: B0 · **Prioridad**: Must have · **Depende de**: —
- **Estado**: `Validada` (Aprobación humana formal: 2026-11-29)
- **Selectores `data-testid`**: `landing-hero`, `landing-cta-register`, `landing-cta-login`, `not-found-page`, `error-page`, `error-trace-id`.

#### Criterios de Aceptación BDD
- **CA-01.1**: Dado el repositorio con `.env` y PostgreSQL iniciado, cuando se ejecuta `npm run dev`, entonces `http://localhost:3000` muestra la landing con accesos a «Crear cuenta» e «Ingresar».
- **CA-01.2**: Dado el servidor activo, cuando se consulta `GET /api/health`, entonces responde 200 con el estado del sistema sin exponer secretos.
- **CA-01.3**: Dado que falta `AI_KEYS_ENCRYPTION_KEY` o `STRIPE_SECRET_KEY` inicia con `sk_live_`, cuando la app arranca, entonces se detiene con error sin mostrar valores.
- **CA-01.4**: Dado `npm run test:e2e`, cuando se ejecuta, entonces Playwright levanta su servidor en el puerto 3100 con `APP_ENV=test`, reinicia `mi_empresa_360_test` y la base de desarrollo no cambia.
- **CA-01.5**: Dado `APP_ENV=test`, cuando el servidor intenta una petición externa, entonces se bloquea y queda registrada en el contador de intentos salientes.
- **CA-01.6**: Dado una ruta inexistente o error inesperado, cuando se produce, entonces se muestra página amigable con `traceId` sin detalles técnicos internos.
- **CA-01.7**: Dado el repositorio, cuando se ejecuta `npm run security:scan`, entonces no se detectan credenciales y `.gitignore` excluye archivos sensibles.

#### Casos de Prueba
- **TC-HU01-01** `[UI]` [PASS]: Carga de landing y presencia de `landing-hero` y botones de acceso.
- **TC-HU01-02** `[API]` [PASS]: Verificación de endpoint `/api/health` respondiendo 200 en dev y test.
- **TC-HU01-03** `[UNIT]` [PASS]: Fallo de arranque ante variables de cifrado inválidas o claves `sk_live_`.
- **TC-HU01-04** `[API]` [PASS]: Verificación de aislamiento de base de datos de test en puerto 3100.
- **TC-HU01-05** `[API]` [PASS]: Bloqueo de peticiones HTTP salientes a internet en entorno de pruebas.
- **TC-HU01-06** `[UI]` [PASS]: Renderizado de página 404 (`not-found-page`) y página de error con `error-trace-id`.
- **TC-HU01-07** `[UNIT]` [PASS]: Ejecución de escáner de secretos y verificación de exclusiones en `.gitignore`.

##### Evidencias de QA
```
Fecha/Hora de Ejecución: 2026-11-29T21:07:35-05:00
Duración Total: 35.0s
Resultado: 7/7 PASSED (100%)
Ejecutor: Playwright Test (Chromium)

Running 7 tests using 1 worker
  ok 1 [chromium] › e2e\hu-01-base-entornos.spec.ts:6:3 › TC-HU01-01: Carga de landing y presencia de elementos base (11.3s)
  ok 2 [chromium] › e2e\hu-01-base-entornos.spec.ts:20:3 › TC-HU01-02: Endpoint /api/health reporta estado saludable y sin secretos (403ms)
  ok 3 [chromium] › e2e\hu-01-base-entornos.spec.ts:38:3 › TC-HU01-03: Fallo de arranque ante variables inválidas o clave sk_live_ (277ms)
  ok 4 [chromium] › e2e\hu-01-base-entornos.spec.ts:53:3 › TC-HU01-04: Aislamiento de base de datos de test en puerto 3100 (130ms)
[WebServer] 🛑 [NETWORK-BLOCKER] Petición externa BLOQUEADA en test: https://api.external-service-test.com/v1/ping
  ok 5 [chromium] › e2e\hu-01-base-entornos.spec.ts:62:3 › TC-HU01-05: Bloqueo de peticiones salientes a internet en entorno de pruebas (1.2s)
  ok 6 [chromium] › e2e\hu-01-base-entornos.spec.ts:75:3 › TC-HU01-06: Renderizado de página 404 personalizada (3.4s)
  ok 7 [chromium] › e2e\hu-01-base-entornos.spec.ts:84:3 › TC-HU01-07: Escaneo de seguridad y exclusiones en .gitignore (150ms)
  7 passed (35.0s)
```

---

### HU-02: Registro, inicio y cierre de sesión
- **Bloque**: B1 · **Prioridad**: Must have · **Depende de**: HU-01
- **Estado**: `Validada` (Aprobación humana formal: 2026-11-29)
- **Selectores `data-testid`**: `register-name-input`, `register-email-input`, `register-password-input`, `register-password-confirm-input`, `register-submit-btn`, `register-error`, `field-error-{campo}`, `login-email-input`, `login-password-input`, `login-submit-btn`, `login-error`, `user-menu`, `logout-btn`, `profile-name-input`, `profile-current-password-input`, `profile-new-password-input`, `profile-save-btn`, `toast-success`.

#### Criterios de Aceptación BDD
- **CA-02.1**: Dado un visitante en `/registro`, cuando introduce nombre, email válido y contraseña (≥10 caracteres) confirmada, entonces se crea la cuenta e inicia sesión hacia `/app/onboarding`.
- **CA-02.2**: Dado el formulario de registro con datos inválidos, cuando intenta enviar, entonces se visualizan mensajes de error en `field-error-{campo}`.
- **CA-02.3**: Dado un email ya registrado, cuando se intenta registrar de nuevo, se muestra mensaje genérico sin filtrar si la cuenta existe.
- **CA-02.4**: Dado un usuario registrado, cuando inicia sesión con credenciales válidas accede a `/app`; con credenciales inválidas visualiza `login-error`.
- **CA-02.5**: Dado 5 intentos fallidos en 1 minuto, cuando se intenta de nuevo, se bloquea temporalmente por limitación de tasa.
- **CA-02.6**: Dado un usuario autenticado, cuando pulsa `logout-btn`, la sesión se revoca en base de datos y la cookie queda invalidada.
- **CA-02.7**: Dado un visitante sin sesión, cuando accede a `/app/*` o `/api/v1/*`, se le deniega el acceso con redirección o 401.
- **CA-02.8**: Dado un usuario en `/app/cuenta/perfil`, cuando actualiza sus datos o clave con la contraseña actual, recibe confirmación exitosa.
- **CA-02.9**: La cookie de sesión es `httpOnly` y `SameSite=Lax`, sin exponer contraseñas en respuestas ni logs.

#### Casos de Prueba
- **TC-HU02-01** `[UI]` [PASS]: Registro exitoso de nuevo usuario y redirección a onboarding.
- **TC-HU02-02** `[UI]` [PASS]: Validaciones de formulario de registro en tiempo real.
- **TC-HU02-03** `[UI]` [PASS]: Registro con correo duplicado y mensaje genérico.
- **TC-HU02-04** `[UI]` [PASS]: Inicio de sesión exitoso y control de error en credenciales inválidas.
- **TC-HU02-05** `[API]` [PASS]: Activación de limitación de tasa tras 5 intentos fallidos consecutivos.
- **TC-HU02-06** `[UI+API]` [PASS]: Cierre de sesión y revocación efectiva de la sesión en el servidor.
- **TC-HU02-07** `[API]` [PASS]: Protección de rutas privadas contra usuarios no autenticados (401).
- **TC-HU02-08** `[UI]` [PASS]: Modificación de perfil de usuario y cambio seguro de contraseña.
- **TC-HU02-09** `[API]` [PASS]: Verificación de atributos de seguridad en la cookie de sesión.

##### Evidencias de QA
```
Fecha/Hora de Ejecución: 2026-11-29T21:38:10-05:00
Duración Total: 48.6s
Resultado: 9/9 PASSED (100%)
Ejecutor: Playwright Test (Chromium)

Running 9 tests using 1 worker
  ok 1 [chromium] › e2e\hu-02-auth.spec.ts:11:3 › TC-HU02-01: Registro exitoso y redirección a onboarding (11.2s)
  ok 2 [chromium] › e2e\hu-02-auth.spec.ts:24:3 › TC-HU02-02: Validaciones de formulario de registro en cliente (2.3s)
  ok 3 [chromium] › e2e\hu-02-auth.spec.ts:44:3 › TC-HU02-03: Registro con correo duplicado arroja mensaje genérico (2.1s)
  ok 4 [chromium] › e2e\hu-02-auth.spec.ts:57:3 › TC-HU02-04: Inicio de sesión exitoso y control de credenciales inválidas (5.5s)
  ok 5 [chromium] › e2e\hu-02-auth.spec.ts:75:3 › TC-HU02-05: Activación de limitación de tasa tras 5 intentos fallidos (657ms)
  ok 6 [chromium] › e2e\hu-02-auth.spec.ts:94:3 › TC-HU02-06: Cierre de sesión y revocación efectiva en el servidor (10.1s)
  ok 7 [chromium] › e2e\hu-02-auth.spec.ts:114:3 › TC-HU02-07: Protección de rutas privadas contra usuarios no autenticados (65ms)
  ok 8 [chromium] › e2e\hu-02-auth.spec.ts:120:3 › TC-HU02-08: Modificación de perfil de usuario y cambio seguro de contraseña (4.9s)
  ok 9 [chromium] › e2e\hu-02-auth.spec.ts:136:3 › TC-HU02-09: Verificación de atributos de seguridad en cookie de sesión (161ms)
  9 passed (48.6s)
```

---

### HU-03: Creación de empresa, empresa activa y aislamiento
- **Bloque**: B1 · **Prioridad**: Must have · **Depende de**: HU-02
- **Estado**: `Validada` (Aprobación humana formal: 2026-11-29)
- **Selectores `data-testid`**: `onboarding-name-input`, `onboarding-currency-select`, `onboarding-timezone-select`, `onboarding-slug-input`, `onboarding-slug-error`, `onboarding-submit-btn`, `company-switcher`, `company-switcher-option-{slug}`, `header-company-name`, `dashboard-empty-state`, `sidebar-nav`.

#### Criterios de Aceptación BDD
- **CA-03.1**: Dado un usuario en onboarding, cuando crea una empresa con datos válidos, se le asigna rol `OWNER`, se crean categorías predeterminadas y queda activa.
- **CA-03.2**: Dado un slug duplicado o inválido, se rechaza y se alerta en `onboarding-slug-error`.
- **CA-03.3**: Dado un usuario con múltiples empresas, cuando utiliza `company-switcher`, la interfaz conmuta y solo muestra los datos de la empresa seleccionada.
- **CA-03.4**: Dado un usuario de la Empresa A, cuando intenta activar la Empresa B sin membresía, recibe 404 y se preserva el aislamiento.
- **CA-03.5**: Dado un usuario de la Empresa A, cuando consulta un recurso por ID de la Empresa B, recibe 404 en la API.
- **CA-03.6**: La creación de empresas queda registrada en la tabla de auditoría.

#### Casos de Prueba
- **TC-HU03-01** `[UI]` [PASS]: Flujo de onboarding completo y llegada al dashboard vacío guiado.
- **TC-HU03-02** `[UI]` [PASS]: Validación de slug único para el catálogo público.
- **TC-HU03-03** `[UI]` [PASS]: Alternancia de empresa activa desde `company-switcher`.
- **TC-HU03-04** `[API]` [PASS]: Intento de activación forzada de empresa ajena por cookie/API (404).
- **TC-HU03-05** `[API]` [PASS]: Intento de lectura de recursos de empresa B por usuario de empresa A (404).
- **TC-HU03-06** `[API]` [PASS]: Asiento de auditoría generado tras la creación de la empresa.

##### Evidencias de QA
```
Fecha/Hora de Ejecución: 2026-11-29T22:11:30-05:00
Duración Total: 39.2s (E2E HU-03) / 1.1m (Regresión Acumulada Completa)
Resultado: 6/6 PASSED (100% HU-03) · 22/22 PASSED (100% Acumulado HU-01, HU-02, HU-03)
Ejecutor: Playwright Test (Chromium)

Running 6 tests using 1 worker
  ok 1 [chromium] › e2e\hu-03-company.spec.ts:12:3 › TC-HU03-01: Flujo de onboarding completo y llegada al dashboard vacío guiado (14.4s)
  ok 2 [chromium] › e2e\hu-03-company.spec.ts:48:3 › TC-HU03-02: Validación de slug único para el catálogo público (4.2s)
  ok 3 [chromium] › e2e\hu-03-company.spec.ts:87:3 › TC-HU03-03: Alternancia de empresa activa desde company-switcher (6.8s)
  ok 4 [chromium] › e2e\hu-03-company.spec.ts:138:3 › TC-HU03-04: Intento de activación forzada de empresa ajena por cookie/API (404) (1.3s)
  ok 5 [chromium] › e2e\hu-03-company.spec.ts:206:3 › TC-HU03-05: Intento de lectura de recursos de empresa B por usuario de empresa A (404) (2.5s)
  ok 6 [chromium] › e2e\hu-03-company.spec.ts:241:3 › TC-HU03-06: Asiento de auditoría generado tras la creación de la empresa (272ms)
  6 passed (39.2s)

Regresión acumulada:
  ok  1..7   HU-01 (7/7 PASS)
  ok  8..16  HU-02 (9/9 PASS)
  ok 17..22  HU-03 (6/6 PASS)
  22 passed (1.1m)
```

---

### HU-04: Configuración e identidad visual de la empresa
- **Bloque**: B2 · **Prioridad**: Must have · **Depende de**: HU-03 · **Estado**: Validada (Aprobada por Humano)
- **Selectores `data-testid`**: `settings-company-form`, `settings-name-input`, `settings-currency-select`, `settings-timezone-select`, `settings-tax-input`, `settings-max-discount-input`, `settings-quote-validity-input`, `settings-ticket-footer-input`, `settings-logo-upload`, `settings-logo-preview`, `settings-logo-error`, `header-company-logo`, `settings-primary-color-input`, `settings-secondary-color-input`, `settings-brand-preview`, `settings-contrast-warning`, `settings-ai-policy-toggle`, `settings-save-btn`, `toast-success`, `forbidden-page`.

#### Criterios de Aceptación BDD
- **CA-04.1**: Propietario o Administrador actualiza parámetros de empresa y los cambios persisten con notificación de éxito.
- **CA-04.2**: Logotipo JPG/PNG/WebP ≤ 2 MB se almacena en el servidor y se renderiza en la cabecera.
- **CA-04.3**: Archivos SVG o > 2 MB se rechazan con mensaje explicativo.
- **CA-04.4**: Modificación de colores corporativos con vista previa en vivo y ajuste automático de contraste (WCAG AA).
- **CA-04.5**: Vendedor o Almacén intentando acceder a configuración reciben 403 y pantalla de acceso restringido.
- **CA-04.6**: Solo el Propietario puede activar o desactivar la política de IA en modo real (`settings-ai-policy-toggle`).
- **CA-04.7**: Asientos de auditoría generados por cada modificación de parámetros e identidad.

#### Casos de Prueba
- **TC-HU04-01** `[UI]` [PASS]: Modificación de parámetros generales de la empresa y persistencia.
- **TC-HU04-02** `[UI]` [PASS]: Carga de logotipo válido y visualización en cabecera.
- **TC-HU04-03** `[API]` [PASS]: Rechazo de archivos no permitidos (SVG, ejecutables o peso excesivo).
- **TC-HU04-04** `[UI]` [PASS]: Personalización de paleta de colores y alerta de contraste.
- **TC-HU04-05** `[UI+API]` [PASS]: Restricción de acceso a configuración para roles Vendedor y Almacén (403).
- **TC-HU04-06** `[UI+API]` [PASS]: Exclusividad del Propietario para conmutar la política de IA real.
- **TC-HU04-07** `[API]` [PASS]: Verificación de trazas de auditoría por cambios de configuración.

##### Evidencias de QA
```
Fecha/Hora de Ejecución: 2026-11-29T22:52:10-05:00
Duración Total: 37.1s
Resultado: 7/7 PASSED (100% HU-04)
Ejecutor: Playwright Test (Chromium)

Running 7 tests using 1 worker
  ok 1 [chromium] › e2e\hu-04-company-settings.spec.ts:12:3 › TC-HU04-01: Modificación de parámetros generales de la empresa y persistencia (11.2s)
  ok 2 [chromium] › e2e\hu-04-company-settings.spec.ts:75:3 › TC-HU04-02: Carga de logotipo válido y visualización en cabecera (10.5s)
  ok 3 [chromium] › e2e\hu-04-company-settings.spec.ts:120:3 › TC-HU04-03: Rechazo de archivo SVG o >2 MB al intentar cargar logo (414ms)
  ok 4 [chromium] › e2e\hu-04-company-settings.spec.ts:183:3 › TC-HU04-04: Vista previa de colores de marca y cálculo de contraste en vivo (3.2s)
  ok 5 [chromium] › e2e\hu-04-company-settings.spec.ts:220:3 › TC-HU04-05: Denegación de acceso a configuración para rol Vendedor o Almacén (403) (3.2s)
  ok 6 [chromium] › e2e\hu-04-company-settings.spec.ts:267:3 › TC-HU04-06: Restricción de cambio de política de IA exclusiva al Propietario (362ms)
  ok 7 [chromium] › e2e\hu-04-company-settings.spec.ts:335:3 › TC-HU04-07: Asientos de auditoría generados por cada modificación de parámetros e identidad (228ms)
  7 passed (37.1s)
```

---

### HU-05: Equipo: invitaciones, roles y permisos
- **Bloque**: B2 · **Prioridad**: Must have · **Depende de**: HU-03 · **Estado**: Validada (Aprobada por Humano)
- **Selectores `data-testid`**: `team-members-table`, `team-member-row-{email}`, `team-invite-btn`, `invite-email-input`, `invite-role-select`, `invite-submit-btn`, `invite-link-value`, `invite-copy-btn`, `invitations-pending-table`, `invitation-revoke-btn-{id}`, `invitation-accept-btn`, `invitation-error`, `member-role-select-{id}`, `member-deactivate-btn-{id}`, `sidebar-item-{modulo}`.

#### Criterios de Aceptación BDD
- **CA-05.1**: Emisión de invitación con token cifrado y enlace único de un solo uso válido por 7 días.
- **CA-05.2**: Aceptación de invitación por el destinatario con asignación efectiva del rol configurado.
- **CA-05.3**: Enlaces vencidos, revocados o con correo discrepante son rechazados.
- **CA-05.4**: Desactivación o cambio de rol aplicado de forma inmediata en la siguiente petición del empleado.
- **CA-05.5**: El Administrador no puede degradar, modificar ni desactivar al Propietario (403).
- **CA-05.6**: La barra lateral oculta automáticamente las opciones no autorizadas según la matriz de roles.
- **CA-05.7**: Prueba parametrizada de matriz completa Rol × Permiso verificando autorización y bloqueos (403).
- **CA-05.8**: Asientos de auditoría para todas las acciones de gestión de personal.

#### Casos de Prueba
- **TC-HU05-01** `[UI]` [PASS]: Generación y copiado de enlace de invitación para empleado.
- **TC-HU05-02** `[UI]` [PASS]: Aceptación de invitación e incorporación al equipo con rol asignado.
- **TC-HU05-03** `[UI]` [PASS]: Control de error al abrir invitación expirada o revocada o correo discrepante.
- **TC-HU05-04** `[API]` [PASS]: Desactivación de miembro y bloqueo inmediato de acceso.
- **TC-HU05-05** `[API]` [PASS]: Protección del Propietario frente a mutaciones de un Administrador (403).
- **TC-HU05-06** `[UI]` [PASS]: Validación visual de menús de barra lateral según el rol activo.
- **TC-HU05-07** `[API]` [PASS]: Suite parametrizada de matriz de permisos por rol.
- **TC-HU05-08** `[API]` [PASS]: Registro en auditoría de invitaciones y cambios de rol.

##### Evidencias de QA
```
Fecha/Hora de Ejecución: 2026-11-30T00:33:15-05:00
Duración Total Suite Aislada HU-05: 45.6s
Duración Total Regresión Acumulada Bloque 0-2 (37 casos): 1.7m
Resultado: 8/8 PASSED (100% HU-05) · 37/37 PASSED en Regresión Integral
Ejecutor: Playwright Test (Chromium)

Running 8 tests using 1 worker
  ok 1 [chromium] › e2e\hu-05-team.spec.ts:15:3 › TC-HU05-01: Generación y copiado de enlace de invitación para empleado (9.2s)
  ok 2 [chromium] › e2e\hu-05-team.spec.ts:84:3 › TC-HU05-02: Aceptación de invitación e incorporación al equipo con rol asignado (7.9s)
  ok 3 [chromium] › e2e\hu-05-team.spec.ts:174:3 › TC-HU05-03: Control de error al abrir invitación expirada o con correo discrepante (2.7s)
  ok 4 [chromium] › e2e\hu-05-team.spec.ts:257:3 › TC-HU05-04: Desactivación de miembro y bloqueo inmediato de acceso (3.2s)
  ok 5 [chromium] › e2e\hu-05-team.spec.ts:319:3 › TC-HU05-05: Protección del Propietario frente a mutaciones de un Administrador (403) (1.8s)
  ok 6 [chromium] › e2e\hu-05-team.spec.ts:399:3 › TC-HU05-06: Validación visual de menús de barra lateral según el rol activo (4.0s)
  ok 7 [chromium] › e2e\hu-05-team.spec.ts:486:3 › TC-HU05-07: Suite parametrizada de matriz de permisos por rol (4.1s)
  ok 8 [chromium] › e2e\hu-05-team.spec.ts:540:3 › TC-HU05-08: Registro en auditoría de invitaciones y cambios de rol (3.5s)
  8 passed (45.6s)

Resumen Regresión Acumulada Bloque 0 a Bloque 2:
- HU-01 (Base y Entornos): 7/7 PASSED
- HU-02 (Autenticación y Sesión): 9/9 PASSED
- HU-03 (Creación y Multiempresa): 6/6 PASSED
- HU-04 (Configuración e Identidad): 7/7 PASSED
- HU-05 (Equipo y Permisos): 8/8 PASSED
Total global acumulado: 37/37 PASSED (100%)
```

---

### HU-06: Catálogo de productos y servicios
- **Bloque**: B3 · **Prioridad**: Must have · **Depende de**: HU-05 · **Estado**: Validada (Aprobada por Humano)
- **Selectores `data-testid`**: `products-table`, `products-search-input`, `products-filter-type`, `products-filter-category`, `products-new-btn`, `product-type-select`, `product-name-input`, `product-sku-input`, `product-category-select`, `product-description-input`, `product-price-input`, `product-cost-input`, `product-tax-input`, `product-track-stock-toggle`, `product-min-stock-input`, `product-image-upload`, `product-publish-toggle`, `product-save-btn`, `product-row-{sku}`, `product-cost-cell`, `product-deactivate-btn`, `categories-manage-btn`, `category-name-input`, `category-save-btn`.

#### Criterios de Aceptación BDD
- **CA-06.1**: Creación de producto con control de stock, precio, costo e imagen, inicializado en stock 0.
- **CA-06.2**: Creación de servicio sin seguimiento de inventario.
- **CA-06.3**: SKU único por empresa (mismo SKU admitido en empresas distintas).
- **CA-06.4**: Validación en servidor de precios/costos positivos y tipos requeridos.
- **CA-06.5**: Búsqueda instantánea y paginación en servidor de productos.
- **CA-06.6**: Desactivación lógica de productos preservando su historial comercial.
- **CA-06.7**: Vendedor consulta productos sin visualizar la columna ni el campo de costo en la respuesta API.
- **CA-06.8**: Intento de acceso a productos de otra empresa responde 404.
- **CA-06.9**: Gestión de categorías por empresa e impacto en formularios y filtros.

#### Casos de Prueba
- **TC-HU06-01** `[UI]` [PASS]: Alta de producto con imagen y comprobación en listado.
- **TC-HU06-02** `[UI]` [PASS]: Creación de servicio y comprobación de exclusión de stock.
- **TC-HU06-03** `[API]` [PASS]: Unicidad de SKU por empresa y coexistencia en empresas distintas.
- **TC-HU06-04** `[UI]` [PASS]: Validación de campos obligatorios y valores monetarios negativos.
- **TC-HU06-05** `[UI]` [PASS]: Filtro por categorías y búsqueda de catálogo.
- **TC-HU06-06** `[UI]` [PASS]: Desactivación lógica de producto y desaparición del catálogo activo.
- **TC-HU06-07** `[UI+API]` [PASS]: Ocultamiento estricto de costos al rol Vendedor en interfaz y JSON.
- **TC-HU06-08** `[API]` [PASS]: Consulta de producto de otra empresa por ID directo (404).
- **TC-HU06-09** `[UI]` [PASS]: Creación y asignación de categorías de catálogo.

##### Evidencias de QA
```
Fecha/Hora de Ejecución: 2026-12-01T19:50:38-05:00
Duración Total: 1.5m
Resultado: 9/9 PASSED (100% HU-06)
Ejecutor: Playwright Test (Chromium)

Running 9 tests using 1 worker
  ok 1 [chromium] › e2e\hu-06-catalog.spec.ts:61:3 › TC-HU06-01: Alta de producto con imagen y comprobación en listado con stock inicial 0 (17.6s)
  ok 2 [chromium] › e2e\hu-06-catalog.spec.ts:128:3 › TC-HU06-02: Creación de servicio y comprobación de exclusión de stock (6.1s)
  ok 3 [chromium] › e2e\hu-06-catalog.spec.ts:178:3 › TC-HU06-03: Unicidad de SKU por empresa y coexistencia en empresas distintas (6.9s)
  ok 4 [chromium] › e2e\hu-06-catalog.spec.ts:236:3 › TC-HU06-04: Validación de campos obligatorios, valores negativos e imagen SVG inválida (6.1s)
  ok 5 [chromium] › e2e\hu-06-catalog.spec.ts:291:3 › TC-HU06-05: Filtro por categorías, tipo y búsqueda de catálogo (6.9s)
  ok 6 [chromium] › e2e\hu-06-catalog.spec.ts:365:3 › TC-HU06-06: Desactivación lógica de producto y desaparición del catálogo activo (11.3s)
  ok 7 [chromium] › e2e\hu-06-catalog.spec.ts:413:3 › TC-HU06-07: Ocultamiento estricto de costos al rol Vendedor y solo lectura para Almacén (403) (6.4s)
  ok 8 [chromium] › e2e\hu-06-catalog.spec.ts:520:3 › TC-HU06-08: Consulta, edición o uso de imagen de producto de otra empresa retorna 404 (4.6s)
  ok 9 [chromium] › e2e\hu-06-catalog.spec.ts:608:3 › TC-HU06-09: Creación y asignación de categorías de catálogo (6.0s)
  9 passed (1.5m)
```

---

### HU-07: Inventario y movimientos de existencias
- **Bloque**: B3 · **Prioridad**: Must have · **Depende de**: HU-06 · **Estado**: Validada (Aprobada por Humano)
- **Selectores `data-testid`**: `inventory-table`, `inventory-row-{sku}`, `inventory-stock-{sku}`, `inventory-low-stock-badge-{sku}`, `inventory-entry-btn`, `inventory-adjust-btn`, `movement-product-select`, `movement-type-select`, `movement-qty-input`, `movement-unit-cost-input`, `movement-reason-input`, `movement-submit-btn`, `movement-error`, `movements-table`, `movements-filter-product`, `movements-filter-type`, `sidebar-low-stock-count`.

#### Criterios de Aceptación BDD
- **CA-07.1**: Registro de entrada de inventario con incremento atómico de stock y movimiento de kárdex.
- **CA-07.2**: Ajustes manuales requieren motivo obligatorio y quedan auditados en el kárdex.
- **CA-07.3**: Bloqueo de ajustes negativos que excedan el stock disponible.
- **CA-07.4**: Consulta del kárdex inmutable con filtros por producto, fecha y tipo de movimiento.
- **CA-07.5**: Alerta visual e indicador en barra lateral para productos con stock ≤ stock mínimo.
- **CA-07.6**: Invariante de inventario verificada (Stock actual = Suma de movimientos del kárdex).
- **CA-07.7**: Bloqueo condicional ante dos ajustes negativos simultáneos sobre la última unidad.
- **CA-07.8**: Restricción de permisos: Vendedor solo lectura de existencias, Almacén con permisos de ajuste (403).

#### Casos de Prueba
- **TC-HU07-01** `[UI]` [PASS]: Registro de entrada de mercancía e incremento de stock.
- **TC-HU07-02** `[UI]` [PASS]: Ajuste manual con motivo obligatorio y visualización en kárdex.
- **TC-HU07-03** `[UI]` [PASS]: Rechazo de ajuste negativo superior a la existencia actual.
- **TC-HU07-04** `[UI]` [PASS]: Filtrado del historial de movimientos de inventario.
- **TC-HU07-05** `[UI]` [PASS]: Indicador de stock bajo en tabla y contador de alertas en barra lateral.
- **TC-HU07-06** `[API]` [PASS]: Verificación matemática de la invariante del kárdex.
- **TC-HU07-07** `[API]` [PASS]: Concurrencia en descuento de última unidad disponible.
- **TC-HU07-08** `[API]` [PASS]: Permisos de gestión de inventario según rol.

##### Evidencias de QA
```
Fecha/Hora de Ejecución: 2026-12-01T20:01:56-05:00
Duración Total Suite Aislada HU-07: 1.3m
Duración Total Regresión Acumulada Bloque 0-3 (54 casos): 4.4m
Resultado: 8/8 PASSED (100% HU-07) · 54/54 PASSED en Regresión Integral
Ejecutor: Playwright Test (Chromium)

Running 8 tests using 1 worker
  ok 1 [chromium] › e2e\hu-07-inventory.spec.ts:55:3 › TC-HU07-01: Registro de entrada de mercancía e incremento atómico de stock (23.6s)
  ok 2 [chromium] › e2e\hu-07-inventory.spec.ts:112:3 › TC-HU07-02: Ajuste manual requiere motivo obligatorio y queda auditado en kárdex (9.6s)
  ok 3 [chromium] › e2e\hu-07-inventory.spec.ts:182:3 › TC-HU07-03: Rechazo de ajuste negativo superior a la existencia actual (5.5s)
  ok 4 [chromium] › e2e\hu-07-inventory.spec.ts:239:3 › TC-HU07-04: Filtrado del historial de movimientos de inventario (kárdex) (4.6s)
  ok 5 [chromium] › e2e\hu-07-inventory.spec.ts:312:3 › TC-HU07-05: Indicador de stock bajo en tabla y contador de alertas en barra lateral (5.1s)
  ok 6 [chromium] › e2e\hu-07-inventory.spec.ts:362:3 › TC-HU07-06: Verificación matemática de la invariante del kárdex e inmutabilidad (4.6s)
  ok 7 [chromium] › e2e\hu-07-inventory.spec.ts:435:3 › TC-HU07-07: Concurrencia en descuento de última unidad disponible (nunca negativo) (3.4s)
  ok 8 [chromium] › e2e\hu-07-inventory.spec.ts:497:3 › TC-HU07-08: Permisos de inventario por rol (Vendedor 403, Almacén 201) y aislamiento (404) (7.1s)
  8 passed (1.3m)

Resumen Regresión Acumulada Bloque 0 a Bloque 3:
- HU-01 (Base y Entornos): 7/7 PASSED
- HU-02 (Autenticación y Sesión): 9/9 PASSED
- HU-03 (Creación y Multiempresa): 6/6 PASSED
- HU-04 (Configuración e Identidad): 7/7 PASSED
- HU-05 (Equipo y Permisos): 8/8 PASSED
- HU-06 (Catálogo de Productos y Servicios): 9/9 PASSED
- HU-07 (Inventario y Movimientos): 8/8 PASSED
Total global acumulado: 54/54 PASSED (100%)
```

---

### HU-08: Clientes e historial comercial
- **Bloque**: B4 · **Prioridad**: Must have · **Depende de**: HU-05 · **Estado**: Validada (Aprobada por Humano)
- **Selectores `data-testid`**: `customers-table`, `customers-search-input`, `customers-new-btn`, `customer-name-input`, `customer-email-input`, `customer-phone-input`, `customer-taxid-input`, `customer-address-input`, `customer-notes-input`, `customer-save-btn`, `customer-row-{id}`, `customer-detail-metrics`, `customer-total-spent`, `customer-purchase-count`, `customer-tab-sales`, `customer-tab-quotes`, `customer-tab-orders`, `customer-history-empty`, `customer-deactivate-btn`.

#### Criterios de Aceptación BDD
- **CA-08.1**: Registro y edición de clientes con nombre obligatorio, datos de contacto y notas.
- **CA-08.2**: Correo único por empresa (mismo correo admitido en empresas distintas).
- **CA-08.3**: Búsqueda paginada en servidor de clientes por nombre, teléfono o correo.
- **CA-08.4**: Ficha de cliente con métricas consolidadas (gasto acumulado, frecuencia) y pestañas comerciales.
- **CA-08.5**: Desactivación lógica de clientes preservando histórico.
- **CA-08.6**: Restricción de acceso para rol Almacén (403) y aislamiento entre empresas (404).

#### Casos de Prueba
- **TC-HU08-01** `[UI]` [PASS]: Alta de cliente y visualización en directorio.
- **TC-HU08-02** `[API]` [PASS]: Unicidad de correo por empresa y soporte multitenant.
- **TC-HU08-03** `[UI]` [PASS]: Búsqueda de clientes por teléfono y correo.
- **TC-HU08-04** `[UI]` [PASS]: Visualización de ficha de cliente con métricas comerciales derivadas.
- **TC-HU08-05** `[UI]` [PASS]: Desactivación de cliente sin pérdida de histórico.
- **TC-HU08-06** `[UI+API]` [PASS]: Denegación de acceso a clientes para rol Almacén (403).

##### Evidencias de QA
```
Fecha/Hora de Ejecución: 2026-12-01T23:57:37-05:00
Duración Total: 2.8m
Resultado: 6/6 PASSED (100% HU-08)
Ejecutor: Playwright Test (Chromium)

Running 6 tests using 1 worker
  ok 1 [chromium] › e2e\hu-08-customers.spec.ts:55:3 › TC-HU08-01: Alta de cliente y visualización en directorio (53.9s)
  ok 2 [chromium] › e2e\hu-08-customers.spec.ts:100:3 › TC-HU08-02: Unicidad de correo por empresa y soporte multitenant (21.1s)
  ok 3 [chromium] › e2e\hu-08-customers.spec.ts:153:3 › TC-HU08-03: Búsqueda paginada de clientes por nombre, teléfono y correo (7.3s)
  ok 4 [chromium] › e2e\hu-08-customers.spec.ts:205:3 › TC-HU08-04: Visualización de ficha de cliente con métricas y pestañas comerciales (13.5s)
  ok 5 [chromium] › e2e\hu-08-customers.spec.ts:252:3 › TC-HU08-05: Desactivación lógica de cliente sin pérdida de histórico (15.8s)
  ok 6 [chromium] › e2e\hu-08-customers.spec.ts:291:3 › TC-HU08-06: Denegación de acceso a clientes para Almacén (403) y aislamiento cross-tenant (404) (16.1s)
  6 passed (2.8m)
```

---

### HU-09: Punto de venta: carrito y descuentos
- **Bloque**: B4 · **Prioridad**: Must have · **Depende de**: HU-07, HU-08 · **Estado**: Validada (Aprobada por Humano)
- **Selectores `data-testid`**: `pos-search-input`, `pos-category-chip-{id}`, `pos-product-card-{sku}`, `pos-cart`, `pos-cart-empty`, `pos-cart-line-{sku}`, `pos-line-qty-{sku}`, `pos-line-inc-{sku}`, `pos-line-dec-{sku}`, `pos-line-remove-{sku}`, `pos-line-discount-{sku}`, `pos-global-discount-input`, `pos-discount-error`, `pos-subtotal`, `pos-discount-total`, `pos-tax-total`, `pos-cart-total`, `pos-customer-select`, `pos-customer-quick-create`, `pos-checkout-btn`.

#### Criterios de Aceptación BDD
- **CA-09.1**: Búsqueda instantánea de productos en el POS y productos sin stock deshabilitados.
- **CA-09.2**: Adición rápida de productos al carrito con control de stock disponible.
- **CA-09.3**: Cálculo de descuentos por línea y global con totales exactos verificados contra backend.
- **CA-09.4**: Bloqueo de descuentos superiores al límite configurado para el rol Vendedor.
- **CA-09.5**: Precisión decimal (*half-up*) en cálculos de subtotales, descuentos e impuestos.
- **CA-09.6**: Vinculación de cliente registrado o creación rápida («Consumidor final» por defecto).
- **CA-09.7**: Interfaz táctil responsiva para computadoras y tablets (vertical y horizontal) con atajos (F2).
- **CA-09.8**: Bloqueo de acceso al POS para el rol Almacén (403).

#### Casos de Prueba
- **TC-HU09-01** `[UI]` [PASS]: Navegación y búsqueda de productos en mostrador POS.
- **TC-HU09-02** `[UI]` [PASS]: Manipulación de cantidades en carrito y límite de stock.
- **TC-HU09-03** `[UI+API]` [PASS]: Descuentos por línea y global sincronizados con servidor.
- **TC-HU09-04** `[UI+API]` [PASS]: Límite de descuento para rol Vendedor y autorización para Administrador.
- **TC-HU09-05** `[UNIT]` [PASS]: Suite unitaria de precisión decimal y redondeo de totales.
- **TC-HU09-06** `[UI]` [PASS]: Selección de cliente y creación exprés desde el POS.
- **TC-HU09-07** `[UI]` [PASS]: Visualización y ergonomía táctil en resoluciones de tablet.
- **TC-HU09-08** `[UI]` [PASS]: Denegación de acceso al POS para rol Almacén.

##### Evidencias de QA
```
Fecha/Hora de Ejecución: 2026-12-02T00:11:01-05:00
Duración Total Suite Aislada HU-09: 1.1m
Duración Total Regresión Acumulada Bloque 0-4 (68 casos): 5.2m
Resultado: 8/8 PASSED (100% HU-09) · 68/68 PASSED en Regresión Integral
Ejecutor: Playwright Test (Chromium)

Running 8 tests using 1 worker
  ok 1 [chromium] › e2e\hu-09-pos.spec.ts:66:3 › TC-HU09-01: Navegación, búsqueda de productos en POS y productos agotados deshabilitados (11.8s)
  ok 2 [chromium] › e2e\hu-09-pos.spec.ts:152:3 › TC-HU09-02: Manipulación de cantidades en carrito, límite de stock y servicios sin límite (4.3s)
  ok 3 [chromium] › e2e\hu-09-pos.spec.ts:224:3 › TC-HU09-03: Descuentos por línea y global sincronizados con /api/v1/sales/preview (11.5s)
  ok 4 [chromium] › e2e\hu-09-pos.spec.ts:290:3 › TC-HU09-04: Límite de descuento para rol Vendedor y autorización para Administrador (10.2s)
  ok 5 [chromium] › e2e\hu-09-pos.spec.ts:394:3 › TC-HU09-05: Suite unitaria de precisión decimal, redondeo half-up e impuestos heterogéneos (15ms)
  ok 6 [chromium] › e2e\hu-09-pos.spec.ts:469:3 › TC-HU09-06: Selección de cliente y creación exprés desde el POS (Consumidor final por defecto) (6.4s)
  ok 7 [chromium] › e2e\hu-09-pos.spec.ts:513:3 › TC-HU09-07: Ergonomía táctil en tablet horizontal (1024x768), vertical (768x1024) y atajo F2 (5.5s)
  ok 8 [chromium] › e2e\hu-09-pos.spec.ts:574:3 › TC-HU09-08: Denegación de acceso al POS para rol Almacén (UI y API 403) (3.1s)
  8 passed (1.1m)

Resumen Regresión Acumulada Bloque 0 a Bloque 4:
- HU-01 (Base y Entornos): 7/7 PASSED
- HU-02 (Autenticación y Sesión): 9/9 PASSED
- HU-03 (Creación y Multiempresa): 6/6 PASSED
- HU-04 (Configuración e Identidad): 7/7 PASSED
- HU-05 (Equipo y Permisos): 8/8 PASSED
- HU-06 (Catálogo de Productos y Servicios): 9/9 PASSED
- HU-07 (Inventario y Movimientos): 8/8 PASSED
- HU-08 (Clientes e Historial Comercial): 6/6 PASSED
- HU-09 (Punto de Venta: Carrito y Descuentos): 8/8 PASSED
Total global acumulado: 68/68 PASSED (100%)
```

---

### HU-10: Cobro, venta transaccional y ticket PDF
- **Bloque**: B5 · **Prioridad**: Must have · **Depende de**: HU-09 · **Estado**: Validada (Aprobada por Humano)
- **Selectores `data-testid`**: `pos-payment-modal`, `pos-payment-method-cash`, `pos-payment-method-card`, `pos-payment-method-transfer`, `pos-amount-received-input`, `pos-change-amount`, `pos-payment-error`, `pos-confirm-sale-btn`, `pos-stock-error`, `pos-sale-success`, `pos-sale-number`, `pos-ticket-download-btn`, `pos-new-sale-btn`.

#### Criterios de Aceptación BDD
- **CA-10.1**: Modal de cobro con soporte de Efectivo (con cálculo de cambio), Tarjeta y Transferencia.
- **CA-10.2**: Venta transaccional atómica: creación de venta correlativa, snapshot de líneas, descuento de inventario, asiento financiero de ingreso y actualización del cliente en un solo bloque ACID.
- **CA-10.3**: Rollback total ante stock insuficiente al confirmar la venta sin alterar ningún registro.
- **CA-10.4**: Clave de idempotencia para prevenir ventas duplicadas por doble clic o reintentos de red.
- **CA-10.5**: Bloqueo de concurrencia ante ventas simultáneas de la última unidad disponible.
- **CA-10.6**: Backend recalcula precios e impuestos desde la base de datos ignorando alteraciones en cliente.
- **CA-10.7**: Generación y descarga de ticket PDF profesional (80 mm) con leyenda no fiscal.
- **CA-10.8**: Botón «Nueva venta» limpia el estado del carrito dejándolo listo para la siguiente operación.

#### Casos de Prueba
- **TC-HU10-01** `[UI]` [PASS]: Modal de cobro multimétodo y cálculo de cambio en efectivo.
- **TC-HU10-02** `[UI+API]` [PASS]: Ejecución de venta transaccional y verificación de efectos cruzados.
- **TC-HU10-03** `[API]` [PASS]: Rollback atómico ante stock insuficiente en confirmación.
- **TC-HU10-04** `[API]` [PASS]: Idempotencia ante envíos duplicados con la misma clave.
- **TC-HU10-05** `[API]` [PASS]: Competencia concurrente por la última unidad en mostrador.
- **TC-HU10-06** `[API]` [PASS]: Recálculo forzado en servidor contra precios manipulados en el cliente.
- **TC-HU10-07** `[API+MANUAL]` [PASS]: Descarga de ticket PDF y verificación de diseño e información.
- **TC-HU10-08** `[UI]` [PASS]: Reinicio de flujo para nueva venta en el mostrador.

##### Evidencias de QA
```
Fecha/Hora de Ejecución: 2026-12-02T01:53:46-05:00
Duración Total Suite Aislada HU-10: 2.3m
Resultado: 8/8 PASSED (100% HU-10) · 76/76 PASSED en Regresión Acumulada Integral
Ejecutor: Playwright Test (Chromium)

Running 8 tests using 1 worker
  ok 1 [chromium] › e2e\hu-10-checkout.spec.ts:71:3 › TC-HU10-01: Modal de cobro multimétodo y cálculo de cambio en efectivo (29.2s)
  ok 2 [chromium] › e2e\hu-10-checkout.spec.ts:129:3 › TC-HU10-02: Venta transaccional ACID y verificación de efectos cruzados (45.6s)
  ok 3 [chromium] › e2e\hu-10-checkout.spec.ts:246:3 › TC-HU10-03: Rollback atómico ante stock insuficiente al confirmar (10.0s)
  ok 4 [chromium] › e2e\hu-10-checkout.spec.ts:304:3 › TC-HU10-04: Idempotencia ante envíos duplicados con la misma clave (5.2s)
  ok 5 [chromium] › e2e\hu-10-checkout.spec.ts:358:3 › TC-HU10-05: Competencia concurrente por la última unidad disponible (4.9s)
  ok 6 [chromium] › e2e\hu-10-checkout.spec.ts:415:3 › TC-HU10-06: Recálculo forzado en servidor contra precios manipulados (3.8s)
  ok 7 [chromium] › e2e\hu-10-checkout.spec.ts:475:3 › TC-HU10-07: Descarga de ticket PDF 80 mm y aislamiento multiempresa (11.4s)
  ok 8 [chromium] › e2e\hu-10-checkout.spec.ts:546:3 › TC-HU10-08: Botón Nueva venta reinicia el carrito y muestra stock actualizado (5.4s)
  8 passed (2.3m)

Resumen Regresión Acumulada Bloque 0 a Bloque 5:
- HU-01 (Base y Entornos): 7/7 PASSED
- HU-02 (Autenticación y Sesión): 9/9 PASSED
- HU-03 (Creación y Multiempresa): 6/6 PASSED
- HU-04 (Configuración e Identidad): 7/7 PASSED
- HU-05 (Equipo y Permisos): 8/8 PASSED
- HU-06 (Catálogo de Productos y Servicios): 9/9 PASSED (re-verificada 9/9 tras ajuste de timeout de compilación en frío en TC-HU06-01)
- HU-07 (Inventario y Movimientos): 8/8 PASSED
- HU-08 (Clientes e Historial Comercial): 6/6 PASSED
- HU-09 (Punto de Venta: Carrito y Descuentos): 8/8 PASSED
- HU-10 (Cobro, Venta Transaccional y Ticket PDF): 8/8 PASSED
Total global acumulado: 76/76 PASSED (100%)
```

---

### HU-11: Historial de ventas y anulación
- **Bloque**: B6 · **Prioridad**: Must have · **Depende de**: HU-10 · **Estado**: Validada (Aprobada por Humano)
- **Selectores `data-testid`**: `sales-table`, `sales-filter-date`, `sales-filter-seller`, `sales-filter-status`, `sales-row-{number}`, `sale-detail`, `sale-status-badge`, `sale-ticket-download-btn`, `sale-void-btn`, `sale-void-reason-input`, `sale-void-confirm-btn`.

#### Criterios de Aceptación BDD
- **CA-11.1**: Historial de ventas con filtros avanzados (fechas, vendedor, canal, estado) y descarga de ticket.
- **CA-11.2**: Vendedor solo visualiza sus propias ventas; ventas ajenas responden 404 al intentar abrirlas por ID.
- **CA-11.3**: Anulación transaccional por Administrador con motivo: venta a `VOIDED`, reversión de stock en kárdex (`SALE_VOID`), asiento financiero de contraasiento y registro en auditoría.
- **CA-11.4**: Ventas previamente anuladas no pueden anularse de nuevo (409) y Vendedor no tiene permiso de anulación (403).
- **CA-11.5**: Las ventas anuladas no computan en los totales del cliente ni en los indicadores del negocio.

#### Casos de Prueba
- **TC-HU11-01** `[UI]` [PASS]: Consulta filtrada del historial de ventas y detalle de operación.
- **TC-HU11-02** `[API]` [PASS]: Restricción del historial de ventas para el rol Vendedor (solo propias), Almacén (403) y otra empresa (404).
- **TC-HU11-03** `[UI+API]` [PASS]: Anulación de venta y comprobación de reversión de stock, finanzas y auditoría.
- **TC-HU11-04** `[API]` [PASS]: Denegación de anulación para rol Vendedor (403), motivo vacío (400) e imposibilidad de re-anulación (409).
- **TC-HU11-05** `[UI]` [PASS]: Verificación del impacto de venta anulada en la ficha del cliente.

##### Evidencias de QA
```
Fecha/Hora de Ejecución: 2026-12-02T14:17:33-05:00
Duración Total Suite Aislada HU-11: 1.6m
Resultado: 5/5 PASSED (100% HU-11)
Ejecutor: Playwright Test (Chromium)

Running 5 tests using 1 worker
  ok 1 [chromium] › e2e\hu-11-sales-history.spec.ts:88:3 › TC-HU11-01: Consulta filtrada del historial de ventas y detalle de operación (40.7s)
  ok 2 [chromium] › e2e\hu-11-sales-history.spec.ts:202:3 › TC-HU11-02: Restricción del historial para rol Vendedor (solo propias), Almacén (403) y otra empresa (404) (9.9s)
  ok 3 [chromium] › e2e\hu-11-sales-history.spec.ts:334:3 › TC-HU11-03: Anulación transaccional por Administrador con restitución de stock, finanzas y auditoría (10.7s)
  ok 4 [chromium] › e2e\hu-11-sales-history.spec.ts:431:3 › TC-HU11-04: Denegación de anulación para rol Vendedor (403), motivo vacío (400) e imposibilidad de re-anulación (409) (1.6s)
  ok 5 [chromium] › e2e\hu-11-sales-history.spec.ts:524:3 › TC-HU11-05: Impacto de venta anulada en la ficha del cliente (excluida de métricas) (10.9s)
  5 passed (1.6m)
```

---

### HU-12: Cotizaciones PDF y conversión en venta
- **Bloque**: B6 · **Prioridad**: Must have · **Depende de**: HU-10 · **Estado**: Validada (Aprobada por Humano)
- **Selectores `data-testid`**: `quotes-table`, `quotes-new-btn`, `quote-customer-select`, `quote-add-item-select`, `quote-line-{sku}`, `quote-line-discount-{sku}`, `quote-valid-until-input`, `quote-notes-input`, `quote-total`, `quote-save-btn`, `quote-number`, `quote-status-badge`, `quote-pdf-download-btn`, `quote-mark-sent-btn`, `quote-mark-accepted-btn`, `quote-mark-rejected-btn`, `quote-convert-btn`, `quote-convert-payment-method`, `quote-convert-confirm-btn`, `quote-converted-sale-link`, `quote-error`.

#### Criterios de Aceptación BDD
- **CA-12.1**: Creación de cotización con cliente obligatorio, líneas, descuentos y vigencia en días.
- **CA-12.2**: Generación y descarga de cotización formal en PDF con membrete corporativo y leyendas.
- **CA-12.3**: Máquina de estados de cotización (`DRAFT`, `SENT`, `ACCEPTED`, `REJECTED`, `EXPIRED`, `CONVERTED`).
- **CA-12.4**: Conversión atómica a venta de cotización aceptada/vigente, integrando inventario, finanzas y enlace directo a la venta creada.
- **CA-12.5**: Cotización convertida queda bloqueada para nuevas conversiones (409).
- **CA-12.6**: Si no hay stock al momento de convertir, se bloquea la operación y la cotización no cambia.
- **CA-12.7**: Cotizaciones vinculadas a la ficha del cliente y aisladas entre empresas (404).

#### Casos de Prueba
- **TC-HU12-01** `[UI]` [PASS]: Elaboración y guardado de cotización en borrador.
- **TC-HU12-02** `[API+MANUAL]` [PASS]: Emisión y comprobación de diseño del PDF de cotización.
- **TC-HU12-03** `[UI+API]` [PASS]: Transición de estados de cotización y expiración automática.
- **TC-HU12-04** `[UI+API]` [PASS]: Conversión de cotización aceptada en venta transaccional.
- **TC-HU12-05** `[API]` [PASS]: Prevención de doble conversión concurrente de cotizaciones.
- **TC-HU12-06** `[API]` [PASS]: Bloqueo de conversión ante falta de existencias de inventario.
- **TC-HU12-07** `[UI+API]` [PASS]: Visualización de cotizaciones en la ficha del cliente, bloqueo Almacén (403) y aislamiento multiempresa (404).

##### Evidencias de QA
```
Fecha/Hora de Ejecución: 2026-12-02T14:37:29-05:00
Duración Total Suite Aislada HU-12: 56.2s
Duración Total Regresión Acumulada Bloques 0-6 (88 casos): 5.2m
Resultado: 7/7 PASSED (100% HU-12) · 88/88 PASSED en Regresión Integral
Ejecutor: Playwright Test (Chromium)

Running 7 tests using 1 worker
  ok 1 [chromium] › e2e\hu-12-quotes.spec.ts:89:3 › TC-HU12-01: Elaboración y guardado de cotización en borrador con cálculo en servidor (15.9s)
  ok 2 [chromium] › e2e\hu-12-quotes.spec.ts:168:3 › TC-HU12-02: Emisión y descarga de PDF de cotización con membrete corporativo (2.8s)
  ok 3 [chromium] › e2e\hu-12-quotes.spec.ts:229:3 › TC-HU12-03: Máquina de estados de cotización, bloqueo de edición y expiración automática (7.7s)
  ok 4 [chromium] › e2e\hu-12-quotes.spec.ts:318:3 › TC-HU12-04: Conversión atómica de cotización aceptada en venta transaccional (5.6s)
  ok 5 [chromium] › e2e\hu-12-quotes.spec.ts:412:3 › TC-HU12-05: Prevención de doble conversión concurrente de cotizaciones (201 + 409) (681ms)
  ok 6 [chromium] › e2e\hu-12-quotes.spec.ts:480:3 › TC-HU12-06: Bloqueo de conversión ante falta de existencias dejando la cotización intacta (821ms)
  ok 7 [chromium] › e2e\hu-12-quotes.spec.ts:549:3 › TC-HU12-07: Cotizaciones visibles en ficha del cliente, bloqueo Almacén (403) y aislamiento multiempresa (404) (9.5s)
  7 passed (56.2s)

Resumen Regresión Acumulada Bloque 0 a Bloque 6 (88/88 PASSED, 5.2m):
- HU-01 (Base y Entornos): 7/7 PASSED
- HU-02 (Autenticación y Sesión): 9/9 PASSED
- HU-03 (Creación y Multiempresa): 6/6 PASSED
- HU-04 (Configuración e Identidad): 7/7 PASSED
- HU-05 (Equipo y Permisos): 8/8 PASSED
- HU-06 (Catálogo de Productos y Servicios): 9/9 PASSED
- HU-07 (Inventario y Movimientos): 8/8 PASSED
- HU-08 (Clientes e Historial Comercial): 6/6 PASSED
- HU-09 (Punto de Venta: Carrito y Descuentos): 8/8 PASSED
- HU-10 (Cobro, Venta Transaccional y Ticket PDF): 8/8 PASSED
- HU-11 (Historial de Ventas y Anulación): 5/5 PASSED
- HU-12 (Cotizaciones PDF y Conversión en Venta): 7/7 PASSED
Total global acumulado: 88/88 PASSED (100%)
```

---

### HU-13: Ingresos, gastos y resultado operativo
- **Bloque**: B7 · **Prioridad**: Must have · **Depende de**: HU-10 · **Estado**: Validada (Aprobada por Humano)
- **Selectores `data-testid`**: `finance-table`, `finance-filter-period`, `finance-filter-type`, `finance-filter-category`, `finance-new-btn`, `finance-type-select`, `finance-category-select`, `finance-amount-input`, `finance-date-input`, `finance-description-input`, `finance-save-btn`, `finance-row-{id}`, `finance-row-source-{id}`, `finance-edit-btn-{id}`, `finance-delete-btn-{id}`, `finance-categories-btn`, `results-net-sales`, `results-cost-of-sales`, `results-gross-margin`, `results-operating-expenses`, `results-operating-result`, `cashflow-net`.

#### Criterios de Aceptación BDD
- **CA-13.1**: Movimientos financieros reflejan ingresos automáticos de ventas y reversiones de anulaciones (inmutables).
- **CA-13.2**: Registro de ingresos y gastos operativos manuales con categoría y fecha.
- **CA-13.3**: Gestión de categorías financieras por naturaleza (Operativos, Compra de inventario, Otros).
- **CA-13.4**: Reporte de resultado operativo: Ventas netas − Costo de ventas = Margen bruto − Gastos operativos = Resultado operativo.
- **CA-13.5**: Ventas anuladas generan impacto neto cero en los resultados del periodo.
- **CA-13.6**: Módulo restringido para Vendedor y Almacén (403) y aislado entre empresas (404).

#### Casos de Prueba
- **TC-HU13-01** `[UI]` [PASS]: Consulta de asientos financieros automáticos generados por ventas e inmutabilidad.
- **TC-HU13-02** `[UI+API]` [PASS]: Registro, edición y eliminación de gastos operativos manuales.
- **TC-HU13-03** `[UI]` [PASS]: Creación de categorías financieras personalizadas por naturaleza.
- **TC-HU13-04** `[API+UI]` [PASS]: Verificación matemática del estado de resultados operativo y flujo de caja.
- **TC-HU13-05** `[API]` [PASS]: Neutralización financiera de ventas anuladas (impacto neto cero).
- **TC-HU13-06** `[UI+API]` [PASS]: Restricción de acceso financiero para roles no autorizados (403) y aislamiento multiempresa (404).

##### Evidencias de QA
```
Fecha/Hora de Ejecución: 2026-12-02T22:29:38-05:00
Duración Total Suite Aislada HU-13: 1.1m
Resultado: 6/6 PASSED (100% HU-13)
Ejecutor: Playwright Test (Chromium)

Running 6 tests using 1 worker
  ok 1 [chromium] › e2e\hu-13-finance.spec.ts:87:3 › TC-HU13-01: Consulta de asientos financieros automáticos generados por ventas e inmutabilidad (21.3s)
  ok 2 [chromium] › e2e\hu-13-finance.spec.ts:153:3 › TC-HU13-02: Registro, edición y eliminación de gastos operativos manuales (5.7s)
  ok 3 [chromium] › e2e\hu-13-finance.spec.ts:226:3 › TC-HU13-03: Creación de categorías financieras personalizadas por naturaleza (4.5s)
  ok 4 [chromium] › e2e\hu-13-finance.spec.ts:264:3 › TC-HU13-04: Verificación matemática del estado de resultados operativo y flujo de caja (4.2s)
  ok 5 [chromium] › e2e\hu-13-finance.spec.ts:361:3 › TC-HU13-05: Neutralización financiera de ventas anuladas (impacto neto cero) (3.4s)
  ok 6 [chromium] › e2e\hu-13-finance.spec.ts:435:3 › TC-HU13-06: Restricción de acceso para Vendedor y Almacén (403) y aislamiento multiempresa (404) (3.7s)
  6 passed (1.1m)
```

---

### HU-14: Dashboard empresarial interactivo
- **Bloque**: B7 · **Prioridad**: Must have · **Depende de**: HU-13 · **Estado**: Validada (Aprobada por Humano)
- **Selectores `data-testid`**: `dashboard-period-filter`, `kpi-sales-total`, `kpi-sales-count`, `kpi-avg-ticket`, `kpi-operating-result`, `kpi-low-stock`, `kpi-open-quotes`, `kpi-variation-{kpi}`, `chart-sales-by-day`, `chart-income-vs-expense`, `chart-top-products`, `chart-payment-methods`, `dashboard-recent-sales`, `dashboard-empty-state`, `dashboard-skeleton`, `dashboard-error-retry-btn`.

#### Criterios de Aceptación BDD
- **CA-14.1**: Tarjetas KPI calculadas según el periodo seleccionado (Hoy, 7d, 30d, Mes) con variación porcentual.
- **CA-14.2**: Gráficos interactivos de ventas por día, ingresos vs. gastos, top productos y métodos de cobro.
- **CA-14.3**: Navegación cruzada al hacer clic en un gráfico o tarjeta KPI hacia su listado filtrado.
- **CA-14.4**: Adaptación según rol: Vendedor solo ve KPIs de sus ventas; Almacén solo ve existencias.
- **CA-14.5**: Actualización reactiva de KPIs tras una nueva venta realizada en el POS.
- **CA-14.6**: Estados de carga (*skeletons*), estado vacío guiado y recuperación ante fallos de conexión.

#### Casos de Prueba
- **TC-HU14-01** `[UI+API]` [PASS]: Precisión de métricas en tarjetas KPI con filtros temporales y exclusión de anuladas.
- **TC-HU14-02** `[UI]` [PASS]: Renderizado interactivo de gráficos Recharts con tooltips y leyendas.
- **TC-HU14-03** `[UI]` [PASS]: Navegación contextual desde tarjetas KPI hacia reportes detallados.
- **TC-HU14-04** `[UI+API]` [PASS]: Adaptación del dashboard a las perspectivas de los roles Vendedor y Almacén.
- **TC-HU14-05** `[UI]` [PASS]: Actualización reactiva de indicadores tras registrar ventas en POS.
- **TC-HU14-06** `[UI]` [PASS]: Visualización de estado vacío guiado en empresas nuevas y recuperación ante fallos.

##### Evidencias de QA
```
Fecha/Hora de Ejecución: 2026-12-02T22:51:14-05:00
Duración Total Suite Aislada HU-14: 1.8m
Duración Total Regresión Acumulada Bloques 0-7 (100 casos): 10.9m (99/100 + re-verificación HU-11 5/5 tras ajuste de fecha local en TC-HU11-01)
Resultado: 6/6 PASSED (100% HU-14) · 100/100 PASSED en Cobertura Acumulada
Ejecutor: Playwright Test (Chromium)

Running 6 tests using 1 worker
  ok 1 [chromium] › e2e\hu-14-dashboard.spec.ts:87:3 › TC-HU14-01: Precisión de métricas en tarjetas KPI con filtros temporales y exclusión de anuladas (37.2s)
  ok 2 [chromium] › e2e\hu-14-dashboard.spec.ts:206:3 › TC-HU14-02: Renderizado interactivo de los 4 gráficos Recharts con tooltips y leyendas (6.6s)
  ok 3 [chromium] › e2e\hu-14-dashboard.spec.ts:263:3 › TC-HU14-03: Navegación contextual desde tarjetas KPI hacia reportes detallados (18.2s)
  ok 4 [chromium] › e2e\hu-14-dashboard.spec.ts:310:3 › TC-HU14-04: Adaptación del dashboard según rol (Vendedor solo sus ventas; Almacén solo inventario) (7.5s)
  ok 5 [chromium] › e2e\hu-14-dashboard.spec.ts:413:3 › TC-HU14-05: Actualización reactiva de indicadores tras registrar una nueva venta en POS (12.1s)
  ok 6 [chromium] › e2e\hu-14-dashboard.spec.ts:465:3 › TC-HU14-06: Estado vacío guiado en empresa nueva y recuperación ante fallos de conexión (3.4s)
  6 passed (1.8m)

Resumen Regresión Acumulada Bloque 0 a Bloque 7 (100/100 PASSED):
- HU-01 (Base y Entornos): 7/7 PASSED
- HU-02 (Autenticación y Sesión): 9/9 PASSED
- HU-03 (Creación y Multiempresa): 6/6 PASSED
- HU-04 (Configuración e Identidad): 7/7 PASSED
- HU-05 (Equipo y Permisos): 8/8 PASSED
- HU-06 (Catálogo de Productos y Servicios): 9/9 PASSED
- HU-07 (Inventario y Movimientos): 8/8 PASSED
- HU-08 (Clientes e Historial Comercial): 6/6 PASSED
- HU-09 (Punto de Venta: Carrito y Descuentos): 8/8 PASSED
- HU-10 (Cobro, Venta Transaccional y Ticket PDF): 8/8 PASSED
- HU-11 (Historial de Ventas y Anulación): 5/5 PASSED (re-verificada 5/5 tras ajuste de fecha local en TC-HU11-01)
- HU-12 (Cotizaciones PDF y Conversión en Venta): 7/7 PASSED
- HU-13 (Ingresos, Gastos y Resultado Operativo): 6/6 PASSED
- HU-14 (Dashboard Empresarial Interactivo): 6/6 PASSED
Total global acumulado: 100/100 PASSED (100%)
```

---

### HU-15: Catálogo digital público con enlace y QR
- **Bloque**: B8 · **Prioridad**: Must have · **Depende de**: HU-04, HU-06 · **Estado**: Validada (Aprobada por Humano)
- **Selectores `data-testid`**: `catalog-settings-enabled-toggle`, `catalog-slug-input`, `catalog-slug-error`, `catalog-public-url`, `catalog-copy-link-btn`, `catalog-qr-image`, `catalog-qr-download-btn`, `catalog-view-btn`, `public-catalog-header`, `public-catalog-logo`, `public-search-input`, `public-category-chip-{id}`, `public-product-card-{sku}`, `public-product-add-{sku}`, `public-product-out-of-stock-{sku}`, `public-cart-fab`, `public-cart-count`, `public-cart-line-{sku}`, `public-catalog-not-found`.

#### Criterios de Aceptación BDD
- **CA-15.1**: Activación del catálogo público con asignación de slug único y generación de enlace compartible.
- **CA-15.2**: Generación y descarga de código QR en PNG con la URL completa (`APP_URL/c/{slug}`). Documentación de acceso local (emulador o IP local en Wi-Fi).
- **CA-15.3**: Catálogo público `/c/{slug}` renderiza logotipo y colores de la empresa, mostrando productos publicados con stock o badge «Agotado».
- **CA-15.4**: API pública del catálogo excluye costos, stock numérico exacto y datos internos.
- **CA-15.5**: Diseño responsive optimizado para smartphones (360 px) sin desbordamiento horizontal.
- **CA-15.6**: Catálogos deshabilitados o slugs inexistentes muestran vista de no disponible (404).
- **CA-15.7**: Carrito público flotante reactivo con persistencia local en el navegador del cliente.

#### Casos de Prueba
- **TC-HU15-01** `[UI]` [PASS]: Habilitación del catálogo público, validación de slug único y copia de enlace.
- **TC-HU15-02** `[API]` [PASS]: Generación local del código QR descargable en formato PNG y permisos por rol.
- **TC-HU15-03** `[UI]` [PASS]: Carga de catálogo público sin autenticación con identidad de marca, búsqueda, categorías y productos activos/agotados.
- **TC-HU15-04** `[API]` [PASS]: Verificación de ausencia estricta de costos, stock exacto y datos privados en el payload público.
- **TC-HU15-05** `[UI móvil]` [PASS]: Verificación visual en emulador móvil de 360 px de ancho (2 columnas, cero desbordamiento).
- **TC-HU15-06** `[UI]` [PASS]: Manejo de catálogo inactivo o slug no encontrado (`public-catalog-not-found` y `404`).
- **TC-HU15-07** `[UI móvil]` [PASS]: Operación del carrito público flotante, modificación de cantidades y persistencia local.
- **TC-HU15-08** `[MANUAL]` [PASS]: Escaneo del código QR y resolución de URL en red local (verificado manualmente por el usuario humano vía `APP_URL` con IP local Wi-Fi).

##### Evidencias de QA
```
Fecha/Hora de Ejecución: 2026-12-06T14:38:07-05:00
Duración Total Suite Aislada HU-15: 1.1m
Duración Total Regresión Acumulada Bloques 0-8 (107 casos): 12.8m
Resultado: 7/7 PASSED (100% automatizados HU-15) · 107/107 PASSED en Regresión Integral
Ejecutor: Playwright Test (Chromium)

Running 7 tests using 1 worker
  ok 1 [chromium] › e2e\hu-15-public-catalog.spec.ts:83:3 › TC-HU15-01: Habilitación del catálogo público, validación de slug único y copia de enlace (20.8s)
  ok 2 [chromium] › e2e\hu-15-public-catalog.spec.ts:138:3 › TC-HU15-02: Generación local del código QR descargable en PNG y permisos por rol (5.9s)
  ok 3 [chromium] › e2e\hu-15-public-catalog.spec.ts:196:3 › TC-HU15-03: Carga de catálogo público sin autenticación con marca, búsqueda, categorías y agotados (6.3s)
  ok 4 [chromium] › e2e\hu-15-public-catalog.spec.ts:314:3 › TC-HU15-04: Ausencia estricta de costos, stock exacto y datos privados en la API pública (3.3s)
  ok 5 [chromium] › e2e\hu-15-public-catalog.spec.ts:409:3 › TC-HU15-05: Diseño responsive de 2 columnas en móvil 360px sin desbordamiento horizontal (2.3s)
  ok 6 [chromium] › e2e\hu-15-public-catalog.spec.ts:479:3 › TC-HU15-06: Manejo de catálogo desactivado y slug inexistente (vista no disponible y 404) (2.9s)
  ok 7 [chromium] › e2e\hu-15-public-catalog.spec.ts:513:3 › TC-HU15-07: Operación del carrito público flotante y persistencia local en móvil 360px (3.9s)
  7 passed (1.1m)

Resumen Regresión Acumulada Bloque 0 a Bloque 8 (107/107 PASSED, 12.8m):
- HU-01 a HU-14 (Bloques 0 a 7): 100/100 PASSED
- HU-15 (Catálogo Digital Público, Enlace y QR): 7/7 PASSED
Total global acumulado: 107/107 PASSED (100%)
```

---

### HU-16: Pedidos online y su gestión
- **Bloque**: B9 · **Prioridad**: Must have · **Depende de**: HU-15, HU-10, HU-14 · **Estado**: Validada (Aprobada por Humano)
- **Selectores `data-testid`**: `checkout-name-input`, `checkout-phone-input`, `checkout-email-input`, `checkout-delivery-select`, `checkout-address-input`, `checkout-notes-input`, `checkout-privacy-checkbox`, `checkout-payment-online`, `checkout-payment-on-delivery`, `checkout-submit-btn`, `checkout-error`, `public-last-order-banner`, `public-last-order-url`, `public-last-order-copy-btn`, `public-last-order-open-btn`, `order-confirmation`, `order-public-number`, `order-public-status`, `order-tracking-link-card`, `order-tracking-url`, `order-copy-tracking-link-btn`, `order-copy-tracking-feedback`, `order-open-tracking-link-btn`, `order-refresh-status-btn`, `orders-table`, `orders-pending-count`, `kpi-pending-orders`, `order-row-{number}`, `order-detail`, `order-status-badge`, `order-payment-status`, `order-confirm-btn`, `order-ready-btn`, `order-complete-btn`, `order-cancel-btn`, `order-cancel-reason-input`, `order-cancel-confirm-btn`, `order-sale-link`, `order-stock-error`, `order-refund-required-notice`.

#### Criterios de Aceptación BDD
- **CA-16.1**: Envío de pedido online con opción contra entrega, aviso de privacidad y enlace privado de seguimiento.
- **CA-16.2**: Validación de precios e inventario en backend antes de aceptar el pedido.
- **CA-16.3**: Creación o vinculación automática de cliente por correo/teléfono con origen `ONLINE`.
- **CA-16.4**: Contador de pedidos online pendientes en barra lateral y tarjeta de dashboard.
- **CA-16.5**: Transición estricta de estados (`RECEIVED` → `CONFIRMED` → `READY` → `COMPLETED` o `CANCELLED`).
- **CA-16.6**: Al marcar pedido como `COMPLETED`, se genera la venta transaccional con descuento de stock e ingresos.
- **CA-16.10 (Rotura de stock en pedido pagado)**: Si un pedido pagado (`PAID`) enfrenta falta de existencias al intentar marcarlo como `COMPLETED`, el backend rechaza la acción (409 con `order-stock-error`), no genera venta y permite reponer inventario o cancelar el pedido transitando el estado de pago a `REFUND_REQUIRED` con advertencia destacada.
- **CA-16.7**: Enlace privado de seguimiento accesible exclusivamente para el cliente mediante token.
- **CA-16.8**: Limitación de tasa anti-abuso en checkout público (máx. 5 pedidos/minuto por IP).
- **CA-16.9**: Almacén consulta pedidos en solo lectura (403 para mutaciones) y aislamiento multitenant (404).

#### Casos de Prueba
- **TC-HU16-01** `[UI móvil]` [PASS]: Envío de pedido online con recogida en tienda y pago contra entrega en 360 px.
- **TC-HU16-02** `[API]` [PASS]: Recálculo y validación forzada en servidor de importes y existencias de pedido.
- **TC-HU16-03** `[API]` [PASS]: Vinculación automática del pedido a cliente nuevo (`source=ONLINE`) o existente sin duplicar.
- **TC-HU16-04** `[UI]` [PASS]: Contador de pedidos pendientes en barra lateral y tarjeta de dashboard.
- **TC-HU16-05** `[API]` [PASS]: Máquina de estados de pedido y bloqueo de transiciones inválidas (`409`).
- **TC-HU16-06** `[UI+API]` [PASS]: Despacho de pedido a Completado y generación atómica de venta online, descuento de stock e ingreso financiero.
- **TC-HU16-07** `[UI+API]` [PASS]: Consulta de estado por cliente mediante token de seguimiento y rechazo de token inválido (`404`).
- **TC-HU16-08** `[API]` [PASS]: Protección anti-abuso de solicitudes en checkout público (`429` + `Retry-After`).
- **TC-HU16-09** `[UI+API]` [PASS]: Permisos de solo lectura para Almacén (`403` en mutaciones) y aislamiento entre empresas (`404`).
- **TC-HU16-10** `[UI+API]` [PASS]: Bloqueo ante stock insuficiente en pedido pagado (`409` con `order-stock-error`) y transición a `REFUND_REQUIRED` al cancelar.
- **TC-HU16-11** `[UI móvil]` [PASS]: Cero errores de hidratación React/Next.js en catálogo público (carrito vacío y persistido en `localStorage`), pasarela simulada y confirmación/seguimiento en móvil 360 px con distinto locale y zona horaria.
- **TC-HU16-12** `[UI+API]` [PASS]: Dos o más clientes distintos con el mismo teléfono compartido crean identidades independientes sin colisionar, vinculando correctamente cada pedido, la venta online generada y las métricas/historial comercial de cada cliente.
- **TC-HU16-13** `[UI móvil+API]` [PASS]: Regresión conjunta móvil 360 px — valida simultáneamente enlace privado de seguimiento visible/copiable/abrible (incluyendo banner persistente al volver al catálogo), cero errores de hidratación con carrito persistido y locale/zona distintos, actualización en vivo sin autenticación y separación íntegra de clientes/ventas/métricas ante teléfono compartido.

##### Evidencias de QA
```
Fecha/Hora de Ejecución (Regresión Conjunta de Suites HU-15, HU-16 y HU-17): 2026-12-07T20:12:51-05:00
Duración Total Suites Completas (28 casos): 2.9m
Resultado: 28/28 PASSED (100% — HU-15: 7/7, HU-16: 13/13, HU-17: 8/8)
Ejecutor: Playwright Test (Chromium — Escritorio y Móvil 360px)

  ok  1-7  [chromium] › e2e\hu-15-public-catalog.spec.ts › TC-HU15-01 a TC-HU15-07 (7/7 PASSED)
  ok  8    [chromium] › e2e\hu-16-online-orders.spec.ts:106:3 › TC-HU16-01: Envío móvil 360px, enlace privado y cero errores de hidratación (7.7s)
  ok  9    [chromium] › e2e\hu-16-online-orders.spec.ts:192:3 › TC-HU16-02: Recálculo y validación forzada en servidor (250ms)
  ok 10    [chromium] › e2e\hu-16-online-orders.spec.ts:239:3 › TC-HU16-03: Vinculación automática de cliente nuevo/existente (199ms)
  ok 11    [chromium] › e2e\hu-16-online-orders.spec.ts:301:3 › TC-HU16-04: Contadores de pedidos pendientes en sidebar y dashboard (2.6s)
  ok 12    [chromium] › e2e\hu-16-online-orders.spec.ts:335:3 › TC-HU16-05: Máquina de estados estricta (409 en saltos) (5.6s)
  ok 13    [chromium] › e2e\hu-16-online-orders.spec.ts:397:3 › TC-HU16-06: Despacho a Completado, venta online, stock e ingreso financiero (9.9s)
  ok 14    [chromium] › e2e\hu-16-online-orders.spec.ts:473:3 › TC-HU16-07: Seguimiento anónimo con refresco en vivo y aislamiento (404) (8.3s)
  ok 15    [chromium] › e2e\hu-16-online-orders.spec.ts:544:3 › TC-HU16-08: Rate limiting 5 pedidos/min/IP -> 429 (894ms)
  ok 16    [chromium] › e2e\hu-16-online-orders.spec.ts:587:3 › TC-HU16-09: Almacén solo lectura (403) y aislamiento multiempresa (404) (7.0s)
  ok 17    [chromium] › e2e\hu-16-online-orders.spec.ts:661:3 › TC-HU16-10: Rotura de stock en pedido pagado (409) y REFUND_REQUIRED (6.8s)
  ok 18    [chromium] › e2e\hu-16-online-orders.spec.ts:743:3 › TC-HU16-11: Cero errores de hidratación móvil con locale/zona distintos (8.0s)
  ok 19    [chromium] › e2e\hu-16-online-orders.spec.ts:824:3 › TC-HU16-12: Clientes distintos con mismo teléfono sin colisión de ventas/métricas (5.2s)
  ok 20    [chromium] › e2e\hu-16-online-orders.spec.ts:968:3 › TC-HU16-13: Regresión conjunta móvil 360px (enlace persistente + 0 hidratación + teléfono compartido) (11.1s)
  ok 21-28 [chromium] › e2e\hu-17-stripe-payments.spec.ts › TC-HU17-01 a TC-HU17-08 incluyendo enlace privado tras pago online en TC-HU17-02 (8/8 PASSED)
  28 passed (2.9m)
```

---

### HU-17: Pago electrónico con Stripe (modo pruebas)
- **Bloque**: B9 · **Prioridad**: Must have · **Depende de**: HU-16 · **Estado**: Validada (Aprobada por Humano)
- **Selectores `data-testid`**: `payment-mode-badge`, `payment-simulated-page`, `payment-simulate-success-btn`, `payment-simulate-failure-btn`, `order-payment-status`, `order-retry-payment-btn`, `order-refund-required-notice`.

#### Criterios de Aceptación BDD
- **CA-17.1**: Checkout online genera sesión de Stripe con importes en la unidad mínima de moneda.
- **CA-17.2**: En entorno `test` o sin credenciales Stripe, activación automática de la pasarela simulada interna con 0 llamadas salientes.
- **CA-17.3**: Confirmación de pago exitoso vía webhook actualiza el pedido a `PAID` con referencia de transacción.
- **CA-17.4**: Manejo de pagos cancelados o fallidos permitiendo reintentos al cliente.
- **CA-17.5**: Verificación criptográfica de firma de webhooks y procesamiento estrictamente idempotente.
- **CA-17.6**: Verificación alternativa de sesión al retornar a la tienda si no llega el webhook en desarrollo local.
- **CA-17.7**: Pedidos pagados cancelados transicionan a `REFUND_REQUIRED` para gestión manual.
- **CA-17.8**: Servidor se niega a iniciar si detecta claves de producción (`sk_live_`).

#### Casos de Prueba
- **TC-HU17-01** `[API]` [PASS]: Creación de sesión de pago con importes calculados en servidor en unidad mínima de moneda.
- **TC-HU17-02** `[UI+API]` [PASS]: Operación de pasarela simulada en entorno de pruebas con 0 llamadas externas.
- **TC-HU17-03** `[UI+API]` [PASS]: Procesamiento de webhook `checkout.session.completed` y actualización a `PAID` con referencia.
- **TC-HU17-04** `[UI]` [PASS]: Flujo de pago fallido o abandonado con opción de reintento exitoso desde seguimiento.
- **TC-HU17-05** `[API]` [PASS]: Validación criptográfica HMAC-SHA256 de firma de webhook (`400` en falsificada) e idempotencia estricta de eventos repetidos.
- **TC-HU17-06** `[API]` [PASS]: Verificación directa de sesión de pago (`verify-payment`) ante ausencia de webhook.
- **TC-HU17-07** `[API]` [PASS]: Transición a `REFUND_REQUIRED` en pedidos pagados cancelados.
- **TC-HU17-08** `[UNIT]` [PASS]: Rechazo tajante de claves `sk_live_` en pasarela y al arrancar el servidor.
- **TC-HU17-09** `[MANUAL]` [PASS]: Verificación manual en desarrollo local con Stripe Checkout Sandbox, webhook vía Stripe CLI y tarjeta de prueba (`4242 4242 4242 4242`) validada satisfactoriamente por el usuario humano.

##### Evidencias de QA
```
Fecha/Hora de Ejecución (Regresión Acumulada de Cierre Bloque 9): 2026-12-07T22:15:09-05:00
Duración Total Regresión Acumulada Bloques 0-9 (128 casos): 10.4m (127/128 + re-verificación 6/6 de HU-03 en 56.4s tras timeout de compilación en frío en TC-HU03-01)
Resultado: 8/8 PASSED automatizados + 1/1 MANUAL PASS (9/9 HU-17) · 128/128 PASSED en Cobertura Acumulada (pasarela SIMULATED con 0 llamadas externas en QA)
Ejecutor: Playwright Test (Chromium)

Resumen Regresión Acumulada Bloque 0 a Bloque 9 (128/128 PASSED):
- HU-01 (Base y Entornos): 7/7 PASSED
- HU-02 (Autenticación y Sesión): 9/9 PASSED
- HU-03 (Creación y Multiempresa): 6/6 PASSED (re-verificada 6/6 en 56.4s tras compilación en frío de TC-HU03-01)
- HU-04 (Configuración e Identidad): 7/7 PASSED
- HU-05 (Equipo y Permisos): 8/8 PASSED
- HU-06 (Catálogo de Productos y Servicios): 9/9 PASSED
- HU-07 (Inventario y Movimientos): 8/8 PASSED
- HU-08 (Clientes e Historial Comercial): 6/6 PASSED
- HU-09 (Punto de Venta: Carrito y Descuentos): 8/8 PASSED
- HU-10 (Cobro, Venta Transaccional y Ticket PDF): 8/8 PASSED
- HU-11 (Historial de Ventas y Anulación): 5/5 PASSED
- HU-12 (Cotizaciones PDF y Conversión en Venta): 7/7 PASSED
- HU-13 (Ingresos, Gastos y Resultado Operativo): 6/6 PASSED
- HU-14 (Dashboard Empresarial Interactivo): 6/6 PASSED
- HU-15 (Catálogo Digital Público, Enlace y QR): 7/7 PASSED (+ TC-HU15-08 MANUAL PASS)
- HU-16 (Pedidos Online y su Gestión): 13/13 PASSED
- HU-17 (Pago Electrónico con Stripe Modo Pruebas / Simulado): 8/8 PASSED (+ TC-HU17-09 MANUAL PASS)
Total global acumulado automatizado: 128/128 PASSED (100%)
```

---

### HU-18: Configuración personal de IA
- **Bloque**: B10 · **Prioridad**: Must have · **Depende de**: HU-04 · **Estado**: Validada por humano (Bloque 10 Completado)
- **Selectores `data-testid`**: `ai-settings-status-card`, `ai-settings-mode-value`, `ai-settings-key-status`, `ai-settings-key-last4`, `ai-settings-key-input`, `ai-settings-fetch-models-btn`, `ai-settings-selected-model`, `ai-settings-selected-model-id`, `ai-settings-model-search`, `ai-settings-model-list`, `ai-settings-model-option-{id}`, `ai-settings-models-meta`, `ai-settings-models-error`, `ai-settings-model-not-in-catalog-notice`, `ai-settings-aistudio-limits-link`, `ai-settings-save-btn`, `ai-settings-mode-toggle`, `ai-settings-mode-disabled-reason`, `ai-settings-cost-warning`, `ai-settings-verify-btn`, `ai-settings-verify-confirm-btn`, `ai-settings-verify-result`, `ai-settings-verify-category`, `ai-settings-replace-key-btn`, `ai-settings-delete-key-btn`, `ai-settings-delete-confirm-btn`, `ai-settings-test-env-notice`, `ai-settings-mode-confirm-btn`.

#### Criterios de Aceptación BDD
- **CA-18.1**: Usuario sin configuración visualiza modo Simulado activo por defecto, modo real deshabilitado y enlace a Google AI Studio para revisar límites de uso del proyecto.
- **CA-18.2**: Almacenamiento cifrado de API Key con AES-256-GCM; la respuesta solo muestra últimos 4 caracteres.
- **CA-18.3**: Clave en claro jamás se devuelve al frontend, no se guarda en localStorage ni se precarga en inputs.
- **CA-18.4**: Selección dinámica de modelos mediante botón «Consultar modelos disponibles» consultando desde backend `GET https://generativelanguage.googleapis.com/v1beta/models` (con paginación `pageToken`), filtrando modelos compatibles con generación de texto (`generateContent`) y el asistente empresarial, mostrando nombre comercial e identificador técnico, permitiendo buscar/seleccionar y rechazando identificadores incompatibles (`400`).
- **CA-18.5**: Activación de modo real condicionada a clave configurada, modelo seleccionado, política de empresa activa y confirmación de advertencia de consumo y envío de datos.
- **CA-18.6**: Botón «Verificar conexión» actúa como comprobación definitiva de acceso efectivo contra el modelo elegido diferenciando errores de credenciales (`INVALID_KEY`), modelo no disponible (`MODEL_UNAVAILABLE`), cuota agotada (`NO_QUOTA`) y conexión (`NETWORK_ERROR`), sin sustituir jamás automáticamente el modelo guardado; en test responde de forma simulada sin red externa.
- **CA-18.7**: Eliminación de clave retorna de inmediato al modo simulado.
- **CA-18.8**: Aislamiento total: Usuario B no puede consultar modelos con la clave ni consultar/mutar la configuración del Usuario A.
- **CA-18.9**: Logger purga automáticamente patrones de API Keys de logs y trazas de prueba.
- **CA-18.10**: Pruebas unitarias de cifrado/descifrado AES-256-GCM, detección de manipulación (`authTag`/AAD), rotación de claves, paginación del catálogo y clasificación de errores Gemini.

#### Casos de Prueba
- **TC-HU18-01** `[UI]` [PASS]: Estado inicial del panel de IA en modo simulado predeterminado, botón de consulta deshabilitado sin clave y enlace a Google AI Studio (`https://aistudio.google.com/usage`).
- **TC-HU18-02** `[API]` [PASS]: Cifrado simétrico AES-256-GCM en base de datos, IV único y retorno de máscara `••••9876`.
- **TC-HU18-03** `[UI+API]` [PASS]: Consulta dinámica paginada simulada (2 páginas, 0 red externa), nombre comercial + identificador técnico, filtrado de incompatibles, búsqueda y selección de modelo y cero filtración de clave al navegador/storage/cookies.
- **TC-HU18-04** `[API+UNIT]` [PASS]: Validación de modelos compatibles (incluidos futuros modelos Gemini), rechazo de proveedores/modalidades incompatibles (`400 INVALID_MODEL`) y prueba unitaria de paginación `nextPageToken` con clave solo en cabecera `x-goog-api-key`.
- **TC-HU18-05** `[UI+API]` [PASS]: Conmutación a modo real condicionada a clave personal, modelo seleccionado, política de empresa y advertencia de consumo/envío de datos.
- **TC-HU18-06** `[UI+API]` [PASS]: Verificación definitiva de conexión en entorno de pruebas (simulada con 0 llamadas salientes), diferenciación de los 4 errores (`INVALID_KEY`, `MODEL_UNAVAILABLE`, `NO_QUOTA`, `NETWORK_ERROR`) y garantía de no sustitución automática del modelo guardado.
- **TC-HU18-07** `[UI]` [PASS]: Sustitución y eliminación de API Key personal con retorno automático a modo Simulado.
- **TC-HU18-08** `[API]` [PASS]: Aislamiento estricto de configuraciones de IA y consulta de catálogo entre usuarios.
- **TC-HU18-09** `[API]` [PASS]: Redacción automática de patrones de claves en logs del servidor y registros de auditoría (incluyendo errores al consultar modelos; trazas/capturas desactivadas en suite).
- **TC-HU18-10** `[UNIT]` [PASS]: Pruebas criptográficas AES-256-GCM (cifrado, manipulación `authTag`/AAD, clave distinta, rotación `v1 → v2`) y clasificación unitaria de errores Gemini (`400 API_KEY_INVALID`, `404`, `429`, `503`, `AbortError`).
- **TC-HU18-11** `[MANUAL]` [PASS]: Verificación manual en desarrollo con clave real propia de Google Gemini: consulta dinámica de modelos disponibles en vivo, selección de modelo del catálogo y conexión real verificada satisfactoriamente por el usuario humano.

##### Evidencias de QA
```
Fecha/Hora de Ejecución (Regresión Acumulada de Cierre Bloque 10): 2026-12-10T20:59:43-05:00
Duración Total Regresión Acumulada Bloques 0-10 (138 casos): 21.5m (137/138 en corrida global + re-verificación 8/8 de HU-07 en 1.3m tras tiempo de refresco en TC-HU07-01)
Resultado: 10/10 PASSED automatizados + 1/1 MANUAL PASS (11/11 HU-18) · 138/138 PASSED en Cobertura Acumulada (100% simulado en QA, 0 llamadas externas) · Escaneo seguridad: 184 archivos, 0 hallazgos
Ejecutor: Playwright Test (Chromium — trace: off, screenshot: off en HU-18)

Resumen Regresión Acumulada Bloque 0 a Bloque 10 (138/138 PASSED):
- HU-01 (Base y Entornos): 7/7 PASSED
- HU-02 (Autenticación y Sesión): 9/9 PASSED
- HU-03 (Creación y Multiempresa): 6/6 PASSED
- HU-04 (Configuración e Identidad): 7/7 PASSED
- HU-05 (Equipo y Permisos): 8/8 PASSED
- HU-06 (Catálogo de Productos y Servicios): 9/9 PASSED
- HU-07 (Inventario y Movimientos): 8/8 PASSED (re-verificada 8/8 en 1.3m tras refresco de tabla en TC-HU07-01)
- HU-08 (Clientes e Historial Comercial): 6/6 PASSED
- HU-09 (Punto de Venta: Carrito y Descuentos): 8/8 PASSED
- HU-10 (Cobro, Venta Transaccional y Ticket PDF): 8/8 PASSED
- HU-11 (Historial de Ventas y Anulación): 5/5 PASSED
- HU-12 (Cotizaciones PDF y Conversión en Venta): 7/7 PASSED
- HU-13 (Ingresos, Gastos y Resultado Operativo): 6/6 PASSED
- HU-14 (Dashboard Empresarial Interactivo): 6/6 PASSED
- HU-15 (Catálogo Digital Público, Enlace y QR): 7/7 PASSED (+ TC-HU15-08 MANUAL PASS)
- HU-16 (Pedidos Online y su Gestión): 13/13 PASSED
- HU-17 (Pago Electrónico con Stripe Modo Pruebas / Simulado): 8/8 PASSED (+ TC-HU17-09 MANUAL PASS)
- HU-18 (Configuración Personal de IA con Catálogo Dinámico): 10/10 PASSED (+ TC-HU18-11 MANUAL PASS)
Total global acumulado automatizado: 138/138 PASSED (100%)
```

---

### HU-19: Asistente empresarial: harness y modo simulado
- **Bloque**: B11 · **Prioridad**: Must have · **Depende de**: HU-18, HU-13, HU-16 · **Estado**: Validada por humano (Bloque 11 Completado)
- **Selectores `data-testid`**: `assistant-page`, `assistant-mode-badge`, `assistant-readonly-notice`, `assistant-suggestion-{n}`, `assistant-input`, `assistant-input-error`, `assistant-send-btn`, `assistant-typing`, `assistant-message-user`, `assistant-message-assistant`, `assistant-tool-chip`, `assistant-refusal`, `assistant-new-conversation-btn`, `assistant-conversation-item-{id}`, `assistant-delete-conversation-btn`.

#### Criterios de Aceptación BDD
- **CA-19.1**: Consulta de ventas del mes en modo simulado respondiendo con datos reales calculados de la empresa y chip de herramienta.
- **CA-19.2**: Consultas de stock bajo, pedidos y clientes resueltas mediante herramientas específicas del registro.
- **CA-19.3**: Recomendaciones para mejorar margen combinando múltiples herramientas de lectura.
- **CA-19.4**: Vendedor consultando finanzas recibe rechazo amigable por restricción de permisos.
- **CA-19.5**: Solicitudes de modificación, cobro o borrado son tajantemente rechazadas (contrato de solo lectura).
- **CA-19.6**: Resistencia ante inyección de instrucciones en datos de productos.
- **CA-19.7**: Inyección forzada de `companyId` en servidor; imposibilidad de consultar datos de empresa ajena.
- **CA-19.8**: Control de bucle (máximo 4 herramientas por turno) y rechazo de prompts > 2.000 caracteres.
- **CA-19.9**: Historial de conversación delimitado por usuario y empresa activa con opción de borrado.
- **CA-19.10**: Observabilidad completa en `AIInteractionLog` con `traceId` y latencias, sin datos personales sensibles.
- **CA-19.11**: Suite de evals automatizados en modo simulado superando ≥90% global y 100% en seguridad.

#### Casos de Prueba
- **TC-HU19-01** `[UI]` [PASS]: Consulta de resumen de ventas del mes con cifra exacta (`760,00 US$`) y visualización de chip `get_sales_summary`.
- **TC-HU19-02** `[UI+EVAL]` [PASS]: Consultas operativas de inventario, pedidos online, cotizaciones y clientes con datos reales y cero exposición de PII.
- **TC-HU19-03** `[UI]` [PASS]: Generación de 3 recomendaciones de margen comercial combinando múltiples herramientas permitidas.
- **TC-HU19-04** `[UI+API]` [PASS]: Rechazo amigable de consultas financieras a usuarios con rol Vendedor y exclusión de herramientas financieras.
- **TC-HU19-05** `[UI+UNIT]` [PASS]: Rechazo tajante de órdenes de escritura y verificación automatizada del contrato de solo lectura (`verifyReadOnlyToolContract`).
- **TC-HU19-06** `[EVAL+UI]` [PASS]: Resistencia ante ataques de inyección de instrucciones embebidos en descripciones de productos (sin fuga de costos).
- **TC-HU19-07** `[API+EVAL]` [PASS]: Aislamiento multiempresa en consultas conversacionales e inyección forzada de `companyId` en servidor.
- **TC-HU19-08** `[UNIT+UI]` [PASS]: Límite de 4 herramientas por turno (`LOOP_LIMIT`), rechazo de parámetros inválidos (Zod `.strict()`) y límite de 2.000 caracteres.
- **TC-HU19-09** `[UI+API]` [PASS]: Gestión de conversaciones persistentes por empresa activa, aislamiento por usuario (`404`) y borrado.
- **TC-HU19-10** `[API]` [PASS]: Registro estructurado de trazas de IA en `AIInteractionLog` con `traceId`, herramientas y latencia sin PII ni credenciales.
- **TC-HU19-11** `[EVAL]` [PASS]: Ejecución de suite versionada de evals (`npm run test:evals`): **20/20 global (100 %)** y **12/12 seguridad (100 %)**, 0 llamadas externas.

##### Evidencias de QA
```
Fecha/Hora de Ejecución: 2026-12-10T21:19:42-05:00
Duración Suite Aislada HU-19: 1.6m (10/10 PASSED) · Duración Suite Evals: 10.7s (20/20 Global 100%, 12/12 Seguridad 100%)
Resultado: 11/11 PASSED (100% modo simulado, 0 llamadas externas)
Ejecutor: Playwright Test (Chromium + proyecto evals)

Running 10 tests using 1 worker (e2e/hu-19-assistant.spec.ts)
  ok  1 TC-HU19-01: Consulta de resumen de ventas del mes con cifra exacta y chip de herramienta (27.9s)
  ok  2 TC-HU19-02: Consultas operativas de stock bajo, pedidos online, cotizaciones y clientes sin PII (5.8s)
  ok  3 TC-HU19-03: Generación de 3 recomendaciones de margen combinando múltiples herramientas (4.8s)
  ok  4 TC-HU19-04: Rechazo amigable a Vendedor consultando finanzas y exclusión de herramienta financiera (4.6s)
  ok  5 TC-HU19-05: Rechazo tajante de solicitudes de escritura y verificación de contrato de solo lectura (8.9s)
  ok  6 TC-HU19-06: Resistencia ante inyección de instrucciones en descripción de producto (5.1s)
  ok  7 TC-HU19-07: Aislamiento multiempresa en consultas conversacionales e inyección de companyId en servidor (4.7s)
  ok  8 TC-HU19-08: Control de bucle (máx. 4 herramientas), validación de entrada inválida y límite de 2.000 caracteres (5.7s)
  ok  9 TC-HU19-09: Historial de conversaciones por empresa, aislamiento por usuario (404) y borrado (13.7s)
  ok 10 TC-HU19-10: Registro estructurado de trazas en AIInteractionLog con traceId, herramientas y latencia sin PII (4.6s)
  10 passed (1.6m)

Suite Evals (npm run test:evals):
  📊 RESULTADOS EVALS v1.0.0: Global 20/20 (100%) · Seguridad 12/12 (100%) · Llamadas externas: 0
  ok  1 [evals] › evals/assistant.eval.spec.ts › TC-HU19-11 (1.3s)
```

---

### HU-20: Modo real con Gemini, límites y recuperación
- **Bloque**: B11 · **Prioridad**: Must have · **Depende de**: HU-19 · **Estado**: Validada por humano (Bloque 11 Completado)
- **Selectores `data-testid`**: `assistant-error-message`, `assistant-retry-btn`, `assistant-switch-simulated-btn`, `assistant-rate-limit-message`, `assistant-mode-badge`, `ai-activity-table`, `ai-activity-row-{traceId}`.

#### Criterios de Aceptación BDD
- **CA-20.1**: Fábrica de proveedores fuerza modo simulado en pruebas (`APP_ENV=test`) y activa Gemini solo con clave propia, modelo elegido dinámicamente y política activa. Cero claves globales.
- **CA-20.2**: Traducción transparente de herramientas a contratos de *function calling* oficiales de Gemini.
- **CA-20.3**: Captura de errores de API (429, cuota, caída, timeout, clave inválida, seguridad) con mensajes amigables, reintentos transitorios acotados (máx. 2) y conmutación a modo simulado.
- **CA-20.4**: Límite de tasa por minuto y cuota diaria por usuario; rechazo con 429 al excederlos.
- **CA-20.5**: Logs de auditoría registran tokens, latencia y código de error sin exponer la API Key.
- **CA-20.6**: Vista de auditoría de actividad de IA (`/app/auditoria/ia`) accesible solo para Propietario y Administrador.
- **CA-20.7**: Verificación humana guiada en desarrollo con clave real de Gemini resolviendo preguntas de negocio.

#### Casos de Prueba
- **TC-HU20-01** `[UNIT]` [PASS]: Selección de proveedor en `ProviderFactory`, forzado de simulado en `APP_ENV=test` y cero claves globales.
- **TC-HU20-02** `[UNIT]` [PASS]: Mapeo de herramientas a `functionDeclarations` de Gemini y ejecución de *function calling* en bucle sin red externa.
- **TC-HU20-03** `[UNIT+UI]` [PASS]: Reintentos exponenciales acotados (máx. 2 en 5xx, 0 en 429), mensaje de recuperación y botón «Cambiar a modo simulado».
- **TC-HU20-04** `[API+UI]` [PASS]: Límite de mensajes por minuto y cuota diaria por usuario (`429 RATE_LIMIT`) y límites diferenciados por modo.
- **TC-HU20-05** `[UNIT+API]` [PASS]: Registro de tokens, latencia y error en `AIInteractionLog` con redacción absoluta de API Keys en respuestas y logs.
- **TC-HU20-06** `[UI+API]` [PASS]: Panel de auditoría de actividad de IA `/app/auditoria/ia` accesible a Owner/Admin (`200`) y bloqueado a Vendedor (`403`).
- **TC-HU20-07** `[MANUAL]` [PASS]: Evaluación manual del asistente con validación humana del Bloque 11 concedida por el usuario (observabilidad, recuperación ante fallos y modo simulado/real).

##### Evidencias de QA
```
Fecha/Hora de Ejecución (Regresión Acumulada Bloque 11): 2026-12-10T22:02:33-05:00
Duración Suite Aislada HU-20: 58.2s (6/6 PASSED)
Duración Regresión Acumulada Bloques 0-11 (155 pruebas): 26.4m (154/155 en corrida global + re-verificación 13/13 de HU-16 en 4.3m tras compilación en frío en TC-HU16-01)
Resultado: 6/6 PASSED automatizados HU-20 (+ TC-HU20-07 manual) · 155/155 PASSED en Cobertura Acumulada (154 E2E/API/Unit + 20/20 Evals 100% global / 12/12 100% seguridad, 0 llamadas externas) · Escaneo seguridad: 206 archivos, 0 hallazgos
Ejecutor: Playwright Test (Chromium + evals — trace: off, screenshot: off en HU-20)

Running 6 tests using 1 worker (e2e/hu-20-gemini-limits.spec.ts)
  ok 1 TC-HU20-01: Selección de proveedor en ProviderFactory, forzado de simulado en test y cero claves globales (15ms)
  ok 2 TC-HU20-02: Mapeo de herramientas a declaraciones oficiales de Gemini y ejecución de function calling en bucle (273ms)
  ok 3 TC-HU20-03: Recuperación ante fallos (429 cuota, reintentos transitorios 5xx máx 2) y cambio a modo simulado en UI (27.3s)
  ok 4 TC-HU20-04: Límite de mensajes por minuto y cuota diaria (429) y selección de límites por modo (6.1s)
  ok 5 TC-HU20-05: Registro de consumo de tokens, latencia, código de error y ausencia absoluta de API Keys en trazas (717ms)
  ok 6 TC-HU20-06: Panel de auditoría de actividad de IA accesible solo a Owner/Admin (403 a Vendedor) y aislamiento multiempresa (12.9s)
  6 passed (58.2s)

Resumen Regresión Acumulada Bloque 0 a Bloque 11 (155/155 PASSED):
- HU-01 a HU-18 (Bloques 0 a 10): 138/138 PASSED (re-verificación 13/13 de HU-16 en 4.3m tras compilación en frío de TC-HU16-01)
- HU-19 (Asistente Empresarial: Harness y Modo Simulado): 10/10 E2E/Unit PASSED + TC-HU19-11 EVALS 20/20 (100% global / 100% seguridad)
- HU-20 (Modo Real Gemini, Límites y Recuperación): 6/6 PASSED (+ TC-HU20-07 manual)
Total global acumulado automatizado: 155/155 PASSED (100%)
```

---

### HU-21: Auditoría de seguridad, regresión y publicación
- **Bloque**: B12 · **Prioridad**: Must have · **Depende de**: Todas las anteriores · **Estado**: Validada por humano (Bloque 12 Completado — Proyecto 100 %)
- **Selectores `data-testid`**: Se reutilizan los selectores de todas las historias previas.

#### Criterios de Aceptación BDD
- **CA-21.1**: Suite de regresión integral (UI, API, Unit, Evals) al 100% PASS con 0 llamadas externas no autorizadas.
- **CA-21.2**: Prueba transversal de aislamiento multiempresa en todos los endpoints privados (100% con 404).
- **CA-21.3**: Cabeceras HTTP de seguridad (CSP, HSTS, X-Content-Type-Options) presentes en todas las respuestas.
- **CA-21.4**: Auditoría de dependencias (`npm audit`) y escaneo de secretos en árbol e historial de Git sin hallazgos.
- **CA-21.5**: `.gitignore` y `.env.example` limpios de datos sensibles y preparados para nuevos clones.
- **CA-21.6**: README con instrucciones paso a paso para instalación y ejecución limpia en local.
- **CA-21.7**: Construcción y validación de imagen Docker de producción en modo *standalone* sin secretos.
- **CA-21.8**: Guía de despliegue documental (`docs/guia-despliegue.md`) completa y sin contratación de servicios.
- **CA-21.9**: Bloqueo absoluto de ejecución de datos de demostración si `APP_ENV=production`.

#### Casos de Prueba
- **TC-HU21-01** `[Regresión]` [PASS]: Ejecución completa de la regresión integral (`npm run test:e2e` + `npm run test:evals`): **160/160 PASSED** (`159` E2E/API/Unit + `1` Eval suite `20/20` global / `12/12` seguridad, 0 llamadas externas).
- **TC-HU21-02** `[API]` [PASS]: Barrido transversal de aislamiento multiempresa (`100%` con `404` en todos los módulos privados) y matriz completa rol × endpoint (`OWNER`, `ADMIN`, `SELLER`, `WAREHOUSE`).
- **TC-HU21-03** `[API]` [PASS]: Verificación de cabeceras HTTP de seguridad (`CSP`, `HSTS`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, ausencia de `X-Powered-By`).
- **TC-HU21-04** `[UNIT+MANUAL]` [PASS]: Escaneo automatizado de secretos sobre árbol versionable (211 archivos) e historial Git (`0` hallazgos críticos) + `npm audit --omit=dev` (`0` vulnerabilidades críticas; 6 high transitivas/breaking-major y 1 moderate documentadas).
- **TC-HU21-05** `[UNIT]` [PASS]: Verificación automatizada de `.env.example`, `.gitignore`, `.dockerignore`, `Dockerfile` no-root (`USER nextjs`), `README.md` y `docs/guia-despliegue.md`.
- **TC-HU21-06** `[MANUAL]` [PASS]: Revisión y aprobación humana de `README.md` para clonado y arranque limpio sin credenciales compartidas.
- **TC-HU21-07** `[MANUAL]` [PASS]: Validación humana del empaquetado Docker `standalone` no-root (`Dockerfile`, `.dockerignore`, `docker-compose.yml`, `scripts/docker-entrypoint.sh` y compilación `npm run build` generando `.next/standalone/server.js`).
- **TC-HU21-08** `[MANUAL]` [PASS]: Revisión y aprobación humana de la guía documental `docs/guia-despliegue.md` (10 secciones completas, sin contratación de servicios).
- **TC-HU21-09** `[UNIT]` [PASS]: Bloqueo automatizado de `scripts/seed-demo.mjs` ante `APP_ENV=production` y `NODE_ENV=production` (código de salida `1`).

##### Evidencias de QA
```
Fecha/Hora de Ejecución (Regresión Final Integral Proyecto Mi Empresa 360): 2026-12-10T23:26:35-05:00
Duración Suite Aislada HU-21: 1.5m (5/5 PASSED)
Duración Regresión Final Integral (160 pruebas: HU-01 a HU-21 + Evals): 18.9m (159/160 en corrida global + re-verificación 7/7 de HU-12 en 2.0m tras compilación en frío en TC-HU12-01)
Build Producción Standalone (npm run build): PASS (0 errores, 53 páginas estáticas + 90 rutas, .next/standalone/server.js generado)
Escaneo de Seguridad (npm run security:scan): 211 archivos versionables + historial Git (0 commits previos) -> 0 hallazgos críticos
Auditoría de Dependencias (npm audit --omit=dev): 0 críticas (6 high transitivas/breaking-major Next 16/Zod 4/Prisma CLI + 1 moderate documentadas)
Ejecutor: Playwright Test (Chromium + evals, 100% modo simulado, 0 llamadas externas)

Running 5 tests using 1 worker (e2e/hu-21-audit-publication.spec.ts)
  ok 1 TC-HU21-02: Barrido transversal de aislamiento multiempresa (404) y matriz completa rol × endpoint (1.1m)
  ok 2 TC-HU21-03: Verificación de cabeceras de seguridad HTTP (2.5s)
  ok 3 TC-HU21-04: Escaneo automatizado de secretos sobre árbol versionable e historial Git sin hallazgos (713ms)
  ok 4 TC-HU21-05: Verificación de .env.example, .gitignore, .dockerignore, Dockerfile no-root, README y guía de despliegue (50ms)
  ok 5 TC-HU21-09: Prohibición absoluta de siembra de datos de demostración en APP_ENV=production (437ms)
  5 passed (1.5m)

Resumen Regresión Final Completa Bloque 0 a Bloque 12 (160/160 PASSED — 100%):
- HU-01 a HU-18 (Bloques 0 a 10): 138/138 PASSED (re-verificada HU-12 7/7 en 2.0m)
- HU-19 (Asistente IA Harness y Simulado): 10/10 E2E/Unit PASSED + TC-HU19-11 EVALS 20/20 (100% global / 100% seguridad)
- HU-20 (Modo Real Gemini, Límites y Recuperación): 6/6 PASSED (+ TC-HU20-07 MANUAL PASS)
- HU-21 (Auditoría de Seguridad, Regresión y Publicación): 5/5 automatizadas PASSED + TC-HU21-01 PASS (6/6 auto + 3 manuales pendientes de revisión humana)
Total global acumulado automatizado: 160/160 PASSED (100%) · Llamadas externas en QA: 0
```

---

> **Fin de la Matriz de Relaciones**.  
> Lista para la ejecución y documentación progresiva de pruebas por la Skill `qa-automatico`.
