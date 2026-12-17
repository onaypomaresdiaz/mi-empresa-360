# Mi Empresa 360

Plataforma SaaS multiempresa de gestión integral para pequeños y medianos negocios construida con **Next.js (App Router)**, **TypeScript estricto**, **Tailwind CSS**, **PostgreSQL 16**, **Prisma ORM**, **Playwright Test** y metodología **Harness Engineering** para Inteligencia Artificial.

> **Cero credenciales compartidas y cero costes obligatorios**: el proyecto funciona al 100 % en local con **pasarela de pagos simulada** y **Asistente IA en modo simulado determinista** sin llamadas externas. **Stripe Sandbox** y **Google Gemini** (con clave personal cifrada por usuario) son completamente opcionales.

---

## Características Principales

- **Autenticación y Multiempresa (HU-01 a HU-05)**: sesiones revocables en base de datos, aislamiento estricto por empresa activa (`404` anti-enumeración), identidad visual dinámica (logo y colores corporativos con contraste WCAG), invitaciones con token SHA-256 de un solo uso y 4 roles (`OWNER`, `ADMIN`, `SELLER`, `WAREHOUSE`).
- **Catálogo, Inventario y Clientes (HU-06 a HU-08)**: productos y servicios, protección de costos/márgenes para vendedores, kárdex inmutable con control de concurrencia, alertas de stock bajo y ficha comercial del cliente.
- **Punto de Venta, Ventas, Anulaciones y Cotizaciones (HU-09 a HU-12)**: carrito táctil con cálculo decimal exacto, cobro multimétodo transaccional ACID, tickets PDF 80 mm, historial con anulación transaccional y cotizaciones PDF A4 convertibles en venta.
- **Finanzas y Dashboard Empresarial (HU-13 a HU-14)**: ingresos automáticos de ventas y contraasientos de anulaciones, gastos operativos, estado de resultados y gráficos interactivos adaptados al rol.
- **Catálogo Digital Público, QR, Pedidos Online y Pagos (HU-15 a HU-17)**: vitrina móvil sin autenticación (`/c/[slug]`), código QR PNG descargable, carrito persistente, seguimiento privado sin sesión, protección anti-abuso (`429`), despacho atómico y pagos con pasarela simulada interna o Stripe Checkout en modo pruebas (`sk_test_`).
- **Configuración Personal de IA y Asistente Empresarial con Harness Engineering (HU-18 a HU-20)**:
  - API Key personal de Google Gemini cifrada con **AES-256-GCM** en servidor y **catálogo dinámico paginado** (`GET /v1beta/models`).
  - Seis capacidades de **Harness Engineering**: contratos de 8 herramientas de solo lectura por rol, **Evals versionados** (`npm run test:evals`), observabilidad (`AIInteractionLog` y panel `/app/auditoria/ia`), límites de autonomía (máx. 4 herramientas/turno, 2.000 caracteres, rate limit `429`), memoria aislada con defensa anti-inyección y recuperación ante fallos con cambio inmediato a modo simulado.

---

## Requisitos Previos

- **Node.js 22 LTS** (o superior) y **npm 10+**.
- **Git**.
- **Base de datos PostgreSQL 16**: elige cualquiera de estas dos opciones:
  - **Opción A (automática en Windows sin Docker)**: PostgreSQL 16 portable en espacio de usuario mediante `npm run db:start`.
  - **Opción B (Docker)**: Docker Desktop / Docker Engine con `docker compose`.

---

## Instalación y Arranque desde un Clon Limpio

### 1. Clonar e instalar dependencias

```bash
git clone https://github.com/onaypomaresdiaz/mi-empresa-360.git
cd mi-empresa-360
npm install
```

### 2. Configurar variables de entorno locales

Copia la plantilla oficial `.env.example` a `.env` (nunca subas `.env` ni `.env.test` a Git):

```bash
# Linux / macOS / Git Bash
cp .env.example .env

# Windows PowerShell
Copy-Item .env.example .env
```

Genera tus propios secretos locales ejecutando estos dos comandos y pégalos en `.env`:

```bash
# Secreto de sesiones (BETTER_AUTH_SECRET)
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Clave maestra AES-256-GCM de 32 bytes en base64 (AI_KEYS_ENCRYPTION_KEY)
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

### 3. Iniciar PostgreSQL, sincronizar esquema y cargar datos de demostración

**Opción A — PostgreSQL portable local:**
```bash
npm run db:start
npm run db:push
npm run db:generate
npm run db:seed:demo
```

**Opción B — PostgreSQL con Docker:**
```bash
docker compose up -d db
npm run db:push
npm run db:generate
npm run db:seed:demo
```

> **Seguridad (`CA-21.9`)**: `npm run db:seed:demo` se niega automáticamente a ejecutarse si `APP_ENV=production` o `NODE_ENV=production`.

### 4. Iniciar la aplicación en desarrollo

```bash
npm run dev
```

Abre `http://localhost:3000` en tu navegador.

**Credenciales de demostración (solo entorno `development`)**:
- **Usuario Propietario**: `carlos@miempresa360.com`
- **Contraseña**: `Password123!Empresa`
- **Empresas de demostración**: **Café Artesanal 360** (`/c/cafe-artesanal`) y **Tostaduría Urbana 360** (`/c/tostaduria-urbana`).

### 5. (Opcional) Escanear códigos QR desde un teléfono en tu red Wi-Fi local

1. Consulta la IP local de tu equipo (ej. `ipconfig` en Windows o `ifconfig` en macOS/Linux).
2. Edita `APP_URL` en tu archivo `.env` local:
   ```env
   APP_URL=http://192.168.X.Y:3000
   ```
3. Reinicia `npm run dev` (el servidor escucha en `0.0.0.0:3000`).
4. Conecta tu teléfono a la misma red Wi-Fi y escanea el código QR desde **Configuración → Empresa**.

---

## Integraciones Opcionales (Sin Cargos ni Claves Globales)

### Pagos Online con Stripe en Modo Pruebas (Opcional)
- Por defecto, con los valores de ejemplo en `.env`, la aplicación usa la **Pasarela Simulada Interna** con **0 llamadas externas**.
- Si deseas probar **Stripe Checkout Sandbox**, configura en tu `.env` local únicamente claves de pruebas (`sk_test_...` y `whsec_...`) obtenidas en el modo de pruebas de Stripe y utiliza la tarjeta de prueba `4242 4242 4242 4242`.
- **Protección activa**: el servidor se niega a arrancar si detecta cualquier clave de producción `sk_live_`.

### Asistente IA con Google Gemini en Modo Real (Opcional)
- Por defecto, el asistente opera en **Modo Simulado** determinista usando tus datos reales locales con **0 llamadas externas**.
- No existe ninguna API Key global en `.env`. Cada usuario que desee probar el modo real puede configurar su propia API Key personal en **Mi Cuenta → Configuración de IA** (`/app/cuenta/ia`), pulsar **«Consultar modelos disponibles»** (consulta paginada a `v1beta/models`), seleccionar un modelo compatible y activar el modo real si el Propietario lo autoriza en **Configuración → Empresa**.

---

## Pruebas Automatizadas, Evals y Seguridad

Crea tu archivo `.env.test` (excluido de Git) apuntando a la base aislada `mi_empresa_360_test` y `APP_ENV=test`, y sincroniza el esquema:

```bash
# Windows PowerShell
$env:DATABASE_URL="postgresql://postgres@localhost:5432/mi_empresa_360_test?schema=public"; npx prisma db push

# Linux / macOS
DATABASE_URL="postgresql://postgres@localhost:5432/mi_empresa_360_test?schema=public" npx prisma db push
```

Comandos oficiales de verificación (100 % en modo simulado, **0 llamadas salientes a internet**):

```bash
# Verificación de tipos TypeScript
npm run typecheck

# Escaneo de seguridad (árbol versionable, .gitignore e historial Git)
npm run security:scan

# Suite completa de pruebas E2E, API, Unit y Evals (Playwright)
npm run test:e2e

# Suite versionada de Evals de Harness Engineering (≥90% global, 100% seguridad)
npm run test:evals
```

---

## Ejecución con Docker (Modo Standalone)

La aplicación incluye `Dockerfile` multi-etapa con usuario no root (`nextjs`), `.dockerignore` estricto y comprobación `/api/health`:

```bash
# Asegúrate de tener BETTER_AUTH_SECRET y AI_KEYS_ENCRYPTION_KEY definidos en tu .env local
docker compose --profile app up --build
```

El contenedor sincroniza automáticamente el esquema Prisma al iniciar y expone `http://localhost:3000/api/health`.

---

## Documentación Técnica

- [Arquitectura Técnica Oficial](docs/arquitectura.md)
- [Matriz de Relaciones Historias y Pruebas](docs/relaciones-historias-pruebas.md)
- [Tablero de Control de Historias](docs/tablero-historias.md)
- [Guía de Despliegue en Producción](docs/guia-despliegue.md)
