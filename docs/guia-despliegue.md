# Guía Documental de Despliegue en Producción — Mi Empresa 360

> **Alcance**: Esta guía describe el procedimiento técnico recomendado para desplegar **Mi Empresa 360** en un entorno productivo propio, seguro y reproducible. Es estrictamente documental: no requiere contratar servicios ni activar infraestructura durante el curso.

---

## 1. Selección de Infraestructura

**Mi Empresa 360** es un monolito modular full-stack (Next.js App Router en modo `standalone` + PostgreSQL 16 + almacenamiento local de archivos). Esto permite desplegarlo de forma sencilla y económica en una única instancia o separando base de datos y aplicación:

| Escenario | Infraestructura Recomendada | Recursos Mínimos | Ideal para |
| :--- | :--- | :--- | :--- |
| **Despliegue compacto (Recomendado PYME)** | VPS Linux (Ubuntu 24.04 LTS) con Docker Compose (App + PostgreSQL 16 + Caddy/Nginx) | 2 vCPU, 2 GB RAM, 40 GB SSD | Coste predecible, control total de datos y backups locales/externos. |
| **Despliegue separado (Escalado medio)** | Contenedor Docker para Next.js + PostgreSQL gestionado + volumen persistente para `storage/` | 2 vCPU / 4 GB RAM + DB gestionada | Alta disponibilidad y copias automáticas gestionadas. |

---

## 2. Configuración Base del Servidor Linux

Antes de desplegar contenedores en un VPS nuevo:

1. **Crear usuario no root con permisos `sudo`** y deshabilitar el acceso SSH directo como `root` y la autenticación por contraseña (usar únicamente llaves SSH Ed25519).
2. **Activar firewall (UFW)** permitiendo solo SSH (`22`), HTTP (`80`) y HTTPS (`443`):
   ```bash
   sudo ufw default deny incoming
   sudo ufw default allow outgoing
   sudo ufw allow 22/tcp
   sudo ufw allow 80/tcp
   sudo ufw allow 443/tcp
   sudo ufw enable
   ```
   > **Importante**: Nunca expongas públicamente los puertos `5432` (PostgreSQL) ni `3000` (Next.js) hacia Internet. Solo deben escucharse en `127.0.0.1` o en la red interna privada de Docker.
3. **Instalar Docker Engine, Docker Compose plugin y actualizaciones automáticas de seguridad** (`unattended-upgrades`, `fail2ban`).

---

## 3. PostgreSQL 16 en Producción

- **Aislamiento de red**: En `docker-compose.yml` de producción, elimina el mapeo público `ports: ["5432:5432"]` del servicio `db` para que PostgreSQL solo sea accesible desde el contenedor `app` dentro de la red interna de Docker.
- **Credenciales dedicadas**: Utiliza un usuario y contraseña generados aleatoriamente (mínimo 24 caracteres) exclusivamente para la base de datos de producción (`mi_empresa_360_prod`).
- **Integridad y mantenimiento**:
  - Activa el autovacuum estándar de PostgreSQL 16.
  - Configura `shared_buffers` (~25 % de la RAM dedicada a DB) y `work_mem` moderado si el volumen de ventas y movimientos de kárdex crece.
  - Monitorea espacio en disco y conexiones activas (`pg_stat_activity`).

---

## 4. Construcción y Arranque con Docker (`standalone`)

El proyecto incluye:
- `Dockerfile` multi-etapa (`deps` → `builder` → `runner`) basado en `node:22-alpine`.
- Usuario no root dedicado `nextjs` (`UID 1001`, `GID 1001`).
- `.dockerignore` que excluye `.env`, `.git`, `.postgres`, `storage`, `node_modules` y reportes de prueba para impedir que secretos entren en las capas de la imagen.
- `scripts/docker-entrypoint.sh` que sincroniza el esquema Prisma antes de arrancar `node server.js`.
- `HEALTHCHECK` integrado contra `http://127.0.0.1:3000/api/health`.

### Procedimiento de arranque

```bash
# 1. Clonar la versión etiquetada del repositorio
git clone <URL_DEL_REPOSITORIO> /opt/mi-empresa-360
cd /opt/mi-empresa-360

# 2. Crear archivo .env de producción (permisos estrictos)
cp .env.example .env
chmod 600 .env
# Editar .env con valores reales de producción (ver Sección 5)

# 3. Construir e iniciar en segundo plano
docker compose --profile app up -d --build

# 4. Verificar estado de salud y usuario no root
docker compose --profile app ps
docker exec mi_empresa_360_app id
curl -i http://127.0.0.1:3000/api/health
```

---

## 5. Variables de Entorno en Producción

Configura tu archivo `.env` únicamente en el servidor destino (nunca en Git ni dentro del `Dockerfile`):

| Variable | Obligatoria | Recomendación en Producción |
| :--- | :---: | :--- |
| `APP_ENV` | Sí | `production` (bloquea endpoints de diagnóstico y la carga de datos demo `seed-demo.mjs`). |
| `APP_URL` | Sí | `https://app.tudominio.com` (usada para enlaces privados de seguimiento, invitaciones y códigos QR). |
| `DATABASE_URL` | Sí | Cadena PostgreSQL apuntando a la red privada (`@db:5432/...`) con contraseña robusta y SSL si es externa. |
| `BETTER_AUTH_SECRET` | Sí | Aleatorio de ≥ 32 bytes (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`). |
| `AI_KEYS_ENCRYPTION_KEY` | Sí | Exactamente 32 bytes en base64 (`node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`). Guárdala en un gestor de secretos; sin ella no pueden descifrarse las API Keys de los usuarios. |
| `AI_KEYS_ENCRYPTION_KEY_VERSION` | Sí | `v1` (incrementar a `v2` al rotar la clave maestra). |
| `AI_REAL_RPM_LIMIT` / `AI_REAL_DAILY_LIMIT` | No | Por defecto `10` msg/min y `100` msg/día por usuario. |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | Opcional | **Nota de seguridad**: la versión del curso bloquea deliberadamente `sk_live_` por diseño (`DC-07`). Mantener modo pruebas/simulado o auditar formalmente cumplimiento PCI y reglas fiscales antes de habilitar cobros reales en una evolución futura. |
| `STORAGE_DIR` | Sí | `/app/storage/prod` respaldado en volumen persistente Docker (`appdata`). |

> **Bloqueo de datos de demostración (`CA-21.9`)**: `scripts/seed-demo.mjs` aborta con código de salida `1` si `APP_ENV=production` o `NODE_ENV=production`.

---

## 6. Dominio, DNS y HTTPS

Configura un registro DNS `A` (y `AAAA` si usas IPv6) apuntando tu dominio (`app.tudominio.com`) a la IP pública del VPS, y coloca un proxy inverso TLS delante del puerto local `127.0.0.1:3000`.

### Ejemplo con Caddy (certificados Let's Encrypt automáticos)

```caddyfile
app.tudominio.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:3000
}
```

### Ejemplo con Nginx + Certbot

```nginx
server {
    listen 443 ssl http2;
    server_name app.tudominio.com;

    ssl_certificate     /etc/letsencrypt/live/app.tudominio.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/app.tudominio.com/privkey.pem;

    client_max_body_size 5M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

---

## 7. Seguridad y Endurecimiento

La aplicación incluye de fábrica:
- **Cabeceras de seguridad HTTP (`next.config.ts`)**: `Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` y supresión de `X-Powered-By`.
- **Cookies de sesión**: `httpOnly`, `SameSite=Lax` y `Secure` en producción.
- **Aislamiento multiempresa**: filtrado obligatorio por `companyId` en servidor con respuestas `404` anti-enumeración en todos los módulos privados.
- **Cifrado de credenciales IA**: AES-256-GCM con IV único y AAD por versión de clave; redacción automática de patrones secretos en logs (`src/server/logger.ts`).
- **Archivos subidos**: validados por *magic bytes*, tamaño máximo y almacenados fuera de la raíz web pública (`STORAGE_DIR`).

---

## 8. Copias de Seguridad y Recuperación

Un plan mínimo de respaldo debe proteger **PostgreSQL** y el volumen de archivos **`storage/`** (logotipos e imágenes de productos):

```bash
# Ejemplo de script diario (cron 03:00 UTC)
BACKUP_DIR="/var/backups/mi-empresa-360"
STAMP="$(date +%Y%m%d_%H%M%S)"
mkdir -p "$BACKUP_DIR"

# 1. Respaldo lógico consistente de PostgreSQL
docker exec mi_empresa_360_db pg_dump -U postgres -Fc mi_empresa_360_dev > "$BACKUP_DIR/db_${STAMP}.dump"

# 2. Respaldo de archivos subidos (volumen appdata)
docker run --rm -v mi_empresa_360_appdata:/data:ro -v "$BACKUP_DIR":/backup alpine \
  tar czf "/backup/storage_${STAMP}.tar.gz" -C /data .

# 3. Retención: conservar últimos 14 días locales y sincronizar copia cifrada fuera del servidor
find "$BACKUP_DIR" -type f -mtime +14 -delete
```

**Regla de oro**: realiza al menos una prueba mensual de restauración (`pg_restore`) en un entorno temporal para validar que las copias son legibles y completas.

---

## 9. Actualizaciones y Mantenimiento

1. **Antes de actualizar**: ejecuta una copia de seguridad manual de PostgreSQL y revisa las notas de cambios/migraciones.
2. **Proceso controlado**:
   ```bash
   git pull origin main
   npm run security:scan
   docker compose --profile app build
   docker compose --profile app up -d
   curl -fsS http://127.0.0.1:3000/api/health
   ```
3. **Auditoría periódica**:
   - Revisa vulnerabilidades de dependencias con `npm audit`.
   - Consulta el panel **Auditoría IA** (`/app/auditoria/ia`) para supervisar latencias, consumo de tokens, errores y bloqueos de guardrails.
   - Rota periódicamente `BETTER_AUTH_SECRET` y planifica la rotación versionada (`v1 → v2`) de `AI_KEYS_ENCRYPTION_KEY`.

---

## 10. Consideraciones de Costes

| Concepto | Estimación Referencial | Notas |
| :--- | :--- | :--- |
| **VPS Linux (2 vCPU / 2–4 GB RAM)** | ~5 a 15 USD / mes | Incluye aplicación Next.js + PostgreSQL 16 + proxy Caddy/Nginx. |
| **Dominio propio (.com / .es)** | ~10 a 15 USD / año | Certificados HTTPS gratuitos con Let's Encrypt. |
| **Backups externos (S3 / Backblaze B2)** | ~0 a 2 USD / mes | Para bases PYME y archivos comprimidos de pocos GB. |
| **Inteligencia Artificial (Google Gemini)** | **0 USD para la plataforma** | Arquitectura *Bring Your Own Key* (BYOK): modo simulado gratuito por defecto y modo real opcional con la cuota personal de cada usuario en Google AI Studio. |
| **Pagos Electrónicos (Stripe)** | **0 USD en modo pruebas / simulado** | Si se evolucionara a cobros reales en el futuro, aplican únicamente las comisiones estándar por transacción de Stripe. |
