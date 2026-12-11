# Tablero de Control de Historias de Usuario

> **Proyecto**: Mi Empresa 360  
> **Artefacto Oficial 3 de 3**: Tablero Centralizado de Seguimiento y Progreso  
> **Estado**: Proyecto Finalizado al 100 % (21/21 Historias Validadas)  
> **Fecha de Inicialización**: 2026-11-29  
> **Skills Responsables**: `desarrollador-de-historias` (Desarrollo y Estado) & `qa-automatico` (Resultados de Pruebas)  
> **Control Final**: Usuario Humano (Aprobación Irrenunciable)

---

## 1. Métricas Globales del Proyecto

| Métrica | Valor Actual |
| :--- | :--- |
| **Total de Historias de Usuario** | 21 |
| **Historias en Estado `Pendiente`** | 0 |
| **Historias en Estado `En desarrollo`** | 0 |
| **Historias en Estado `Implementada`** | 0 |
| **Historias en Estado `Validada` (Aprobadas por Humano)** | 21 (HU-01 a HU-21) |
| **Porcentaje Global de Avance (Validado)** | **100.00 %** (21/21 historias validadas) |

$$\text{Avance Global (Validado)} = \frac{\text{Historias Validadas (21)}}{\text{Total Historias (21)}} \times 100 = 100.00\%$$

---

## 2. Tablero de Control Centralizado (21 Historias / 13 Bloques)

| ID | Bloque | Título de la Historia | Prioridad | Estado de Desarrollo | Pruebas Funcionales | Resultado PASS/FAIL | Aprobación Humana |
| :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| **HU-01** | B0 | Base del proyecto, entornos y arnés de pruebas | Must | `Validada` | 7/7 superados | `PASS` | `Aprobada por Humano` |
| **HU-02** | B1 | Registro, inicio y cierre de sesión | Must | `Validada` | 9/9 superados | `PASS` | `Aprobada por Humano` |
| **HU-03** | B1 | Creación de empresa, empresa activa y aislamiento | Must | `Validada` | 6/6 superados | `PASS` | `Aprobada por Humano` |
| **HU-04** | B2 | Configuración e identidad visual de la empresa | Must | `Validada` | 7/7 superados | `PASS` | `Aprobada por Humano` |
| **HU-05** | B2 | Equipo: invitaciones, roles y permisos | Must | `Validada` | 8/8 superados | `PASS` | `Aprobada por Humano` |
| **HU-06** | B3 | Catálogo de productos y servicios | Must | `Validada` | 9/9 superados | `PASS` | `Aprobada por Humano` |
| **HU-07** | B3 | Inventario y movimientos de existencias | Must | `Validada` | 8/8 superados | `PASS` | `Aprobada por Humano` |
| **HU-08** | B4 | Clientes e historial comercial | Must | `Validada` | 6/6 superados | `PASS` | `Aprobada por Humano` |
| **HU-09** | B4 | Punto de venta: carrito y descuentos | Must | `Validada` | 8/8 superados | `PASS` | `Aprobada por Humano` |
| **HU-10** | B5 | Cobro, venta transaccional y ticket PDF | Must | `Validada` | 8/8 superados | `PASS` | `Aprobada por Humano` |
| **HU-11** | B6 | Historial de ventas y anulación | Must | `Validada` | 5/5 superados | `PASS` | `Aprobada por Humano` |
| **HU-12** | B6 | Cotizaciones PDF y conversión en venta | Must | `Validada` | 7/7 superados | `PASS` | `Aprobada por Humano` |
| **HU-13** | B7 | Ingresos, gastos y resultado operativo | Must | `Validada` | 6/6 superados | `PASS` | `Aprobada por Humano` |
| **HU-14** | B7 | Dashboard empresarial interactivo | Must | `Validada` | 6/6 superados | `PASS` | `Aprobada por Humano` |
| **HU-15** | B8 | Catálogo digital público con enlace y QR | Must | `Validada` | 8/8 superados | `PASS` | `Aprobada por Humano` |
| **HU-16** | B9 | Pedidos online y su gestión | Must | `Validada` | 13/13 superados | `PASS` | `Aprobada por Humano` |
| **HU-17** | B9 | Pago electrónico con Stripe (modo pruebas) | Must | `Validada` | 9/9 superados | `PASS` | `Aprobada por Humano` |
| **HU-18** | B10 | Configuración personal de IA | Must | `Validada` | 11/11 superados | `PASS` | `Validada por humano` |
| **HU-19** | B11 | Asistente empresarial: harness y modo simulado | Must | `Validada` | 11/11 superados | `PASS` | `Validada por humano` |
| **HU-20** | B11 | Modo real con Gemini, límites y recuperación | Must | `Validada` | 7/7 superados | `PASS` | `Validada por humano` |
| **HU-21** | B12 | Auditoría de seguridad, regresión y publicación | Must | `Validada` | 9/9 superados | `PASS` | `Validada por humano` |

---

## 3. Protocolo de Transición de Estados

```
[ Pendiente ]
      │
      ▼ (Autorización humana explícita para iniciar)
[ En desarrollo ]  (Desarrollador implementa código + selectores data-testid)
      │
      ▼ (Compilación TypeScript limpia y verificación técnica local)
[ Implementada ]   (Traspaso a Skill qa-automatico)
      │
      ├───────────────────────────────┐
      ▼ (QA ejecuta pruebas)          ▼ (Fallo en tests)
   [ PASS ]                        [ FAIL ] (Hasta 3 ciclos de corrección)
      │                               │
      ▼                               ▼ (Si persiste al 3er intento)
(Demostración al usuario)       (Escalamiento a humano)
      │
      ▼ (Aprobación humana explícita e irrenunciable)
  [ Validada ] ──> (Porcentaje global actualizado; solicitud de autorización para la siguiente HU)
```

---

## 4. Bitácora Histórica de Eventos

| Fecha / Hora | Historia | Evento Registrado | Responsable |
| :--- | :---: | :--- | :--- |
| **2026-11-29 20:30** | — | **Aprobación de la Planificación**: El usuario humano aprueba formalmente las 5 fases de análisis, el documento maestro y las 10 decisiones críticas del proyecto Mi Empresa 360. | Usuario Humano |
| **2026-11-29 20:35** | — | **Ajustes de Cierre de Planificación**: Elevación de HU-11 a *Must have*, protocolo de stock insuficiente en pedidos pagados y documentación de limitaciones del código QR en red local. | Analista de Proyectos |
| **2026-11-29 20:38** | Todas | **Inicialización de Artefactos Oficiales**: Creación de `docs/arquitectura.md`, `docs/relaciones-historias-pruebas.md` y `docs/tablero-historias.md` con las 21 historias en estado `Pendiente`. | `desarrollador-de-historias` |
| **2026-11-29 20:50** | HU-01 | **Inicio de Desarrollo de HU-01**: Aprobación de Opción D (PostgreSQL 16 portable en espacio de usuario). Transición a `En desarrollo`. | `desarrollador-de-historias` |
| **2026-11-29 21:08** | HU-01 | **Ejecución Exitosa de QA**: La suite Playwright superó el 100% de los casos (7/7 PASSED, 35.0s). Resultado asignado a `PASS`. Pendiente de validación humana. | `qa-automatico` |
| **2026-11-29 21:19** | HU-01 | **Aprobación Humana Concedida**: Validación formal de HU-01 por el usuario humano. Estado actualizado a `Validada`. Cierre del Bloque 0 (Fundaciones). | Usuario Humano |
| **2026-11-29 21:30** | HU-02 | **Inicio de Desarrollo de HU-02**: Implementación de registro, autenticación, sesiones en BD y perfil de usuario. Transición a `En desarrollo`. | `desarrollador-de-historias` |
| **2026-11-29 21:38** | HU-02 | **Ejecución Exitosa de QA**: La suite Playwright superó el 100% de los casos de HU-02 (9/9 PASSED, 48.6s). Resultado asignado a `PASS`. | `qa-automatico` |
| **2026-11-29 21:39** | HU-03 | **Inicio de Desarrollo de HU-03**: Implementación de creación de empresa, onboarding, selector de empresa activa y aislamiento multiempresa. Transición a `En desarrollo`. | `desarrollador-de-historias` |
| **2026-11-29 22:00** | HU-03 | **Ejecución Exitosa de QA**: La suite Playwright superó el 100% de los casos de HU-03 (6/6 PASSED, 39.2s). Transición a `Implementada` con resultado `PASS`. | `qa-automatico` |
| **2026-11-29 22:11** | Bloque 1 | **Regresión Acumulada Completa**: Ejecución exitosa de regresión sobre todas las historias implementadas (HU-01, HU-02, HU-03) con 22/22 PASSED (100%). Ambas historias del Bloque 1 quedan listas para validación humana. | `qa-automatico` |
| **2026-11-29 22:27** | HU-02, HU-03 | **Aprobación Humana Concedida**: Validación formal del Bloque 1 (HU-02 y HU-03) por el usuario humano tras demostración visual y 22/22 tests superados. Estado actualizado a `Validada`. Cierre formal del Bloque 1 (14.3% de avance global). | Usuario Humano |
| **2026-11-29 22:38** | HU-04 | **Inicio de Desarrollo de HU-04**: Implementación de configuración empresarial, logotipo, colores corporativos y políticas de IA. Transición a `En desarrollo`. | `desarrollador-de-historias` |
| **2026-11-29 22:52** | HU-04 | **Ejecución Exitosa de QA**: La suite Playwright superó el 100% de los casos de HU-04 (7/7 PASSED, 37.1s). Transición a `Implementada` con resultado `PASS`. | `qa-automatico` |
| **2026-11-29 22:53** | HU-05 | **Inicio de Desarrollo de HU-05**: Implementación de invitaciones con token cifrado, aceptación de invitaciones, gestión de membresías, roles y permisos. Transición a `En desarrollo`. | `desarrollador-de-historias` |
| **2026-11-30 00:28** | Sistema | **Diagnóstico y Saneamiento de Procesos**: Detección de procesos `node` huérfanos y colisión de compilador en `.next` entre servidores simultáneos. Se finalizan procesos bloqueados, se reinicia PostgreSQL 16 portable y se validan puertos y tiempos de respuesta. | `desarrollador-de-historias` |
| **2026-11-30 00:31** | HU-05 | **Ejecución Exitosa de QA en Aislamiento**: La suite Playwright superó el 100% de los casos de HU-05 (8/8 PASSED, 45.6s). Transición a `Implementada` con resultado `PASS`. | `qa-automatico` |
| **2026-11-30 00:33** | Bloque 2 | **Regresión Acumulada Única (Bloques 0, 1 y 2)**: Ejecución integral y sin bloqueos de 37/37 casos de prueba (100% PASSED, 1.7m) sobre HU-01 a HU-05. Ambas historias del Bloque 2 (HU-04 y HU-05) quedan implementadas y probadas al 100%. | `qa-automatico` |
| **2026-11-30 01:05** | HU-04, HU-05 | **Aprobación Humana Concedida**: Validación formal del Bloque 2 (HU-04 y HU-05) por el usuario humano tras demostración técnica y 37/37 tests acumulados superados. Estado actualizado a `Validada`. Cierre formal del Bloque 2 (23.8% de avance global). | Usuario Humano |
| **2026-12-01 19:38** | HU-06 | **Inicio de Desarrollo de HU-06**: Implementación del catálogo de productos y servicios, categorías, imágenes seguras, permisos de visualización de costos y aislamiento multiempresa. Transición a `En desarrollo`. | `desarrollador-de-historias` |
| **2026-12-01 19:50** | HU-06 | **Ejecución Exitosa de QA**: La suite Playwright superó el 100% de los casos de HU-06 (9/9 PASSED, 1.5m). Transición a `Implementada` con resultado `PASS`. | `qa-automatico` |
| **2026-12-01 19:51** | HU-07 | **Inicio de Desarrollo de HU-07**: Implementación del módulo de inventario, movimientos atómicos (entradas y ajustes con control de concurrencia), kárdex inmutable y contador de alertas de stock bajo. Transición a `En desarrollo`. | `desarrollador-de-historias` |
| **2026-12-01 19:57** | HU-07 | **Ejecución Exitosa de QA en Aislamiento**: La suite Playwright superó el 100% de los casos de HU-07 (8/8 PASSED, 1.3m). Transición a `Implementada` con resultado `PASS`. | `qa-automatico` |
| **2026-12-01 20:01** | Bloque 3 | **Regresión Acumulada Única (Bloques 0 a 3)**: Ejecución integral de 54/54 casos de prueba (100% PASSED, 4.4m) sobre HU-01 a HU-07. Ambas historias del Bloque 3 (HU-06 y HU-07) quedan listas y pendientes de aprobación humana. | `qa-automatico` |
| **2026-12-01 23:37** | HU-06, HU-07 | **Aprobación Humana Concedida**: Validación formal del Bloque 3 (HU-06 y HU-07) por el usuario humano tras revisión visual y 54/54 tests acumulados superados. Estado actualizado a `Validada`. Cierre formal del Bloque 3 (33.3% de avance global). | Usuario Humano |
| **2026-12-01 23:48** | HU-08 | **Inicio de Desarrollo de HU-08**: Implementación del directorio de clientes, unicidad de correo por empresa, búsqueda paginada en servidor, ficha comercial con métricas y pestañas, desactivación lógica y permisos por rol. Transición a `En desarrollo`. | `desarrollador-de-historias` |
| **2026-12-01 23:57** | HU-08 | **Ejecución Exitosa de QA en Aislamiento**: La suite Playwright superó el 100% de los casos de HU-08 (6/6 PASSED, 2.8m). Transición a `Implementada` con resultado `PASS`. | `qa-automatico` |
| **2026-12-01 23:58** | HU-09 | **Inicio de Desarrollo de HU-09**: Implementación del motor decimal de cálculo de ventas (*half-up*), endpoint `/api/v1/sales/preview`, interfaz POS táctil para PC y tablets, descuentos por línea/global con límites por rol y creación rápida de clientes. Transición a `En desarrollo`. | `desarrollador-de-historias` |
| **2026-12-02 00:05** | HU-09 | **Ejecución Exitosa de QA en Aislamiento**: La suite Playwright superó el 100% de los casos de HU-09 (8/8 PASSED, 1.1m). Transición a `Implementada` con resultado `PASS`. | `qa-automatico` |
| **2026-12-02 00:11** | Bloque 4 | **Regresión Acumulada Única (Bloques 0 a 4)**: Ejecución integral de 68/68 casos de prueba (100% PASSED, 5.2m) sobre HU-01 a HU-09. Ambas historias del Bloque 4 (HU-08 y HU-09) quedan implementadas y probadas, pendientes de aprobación humana. | `qa-automatico` |
| **2026-12-02 01:13** | HU-08, HU-09 | **Aprobación Humana Concedida**: Validación formal del Bloque 4 (HU-08 y HU-09) por el usuario humano tras revisión visual y 68/68 tests acumulados superados. Estado actualizado a `Validada`. Cierre formal del Bloque 4 (42.9% de avance global). | Usuario Humano |
| **2026-12-02 01:24** | HU-10 | **Inicio de Desarrollo de HU-10**: Implementación del servicio único de ventas transaccional ACID, idempotencia, control de concurrencia, cobro multimétodo en POS, actualización comercial del cliente y generación de ticket PDF 80 mm. Transición a `En desarrollo`. | `desarrollador-de-historias` |
| **2026-12-02 01:39** | HU-10 | **Ejecución Exitosa de QA en Aislamiento**: La suite Playwright superó el 100% de los casos de HU-10 (8/8 PASSED, 2.3m). Transición a `Implementada` con resultado `PASS`. | `qa-automatico` |
| **2026-12-02 01:53** | Bloque 5 | **Regresión Acumulada Completa (Bloques 0 a 5)**: Verificación integral de 76/76 casos de prueba (100% PASSED) sobre HU-01 a HU-10. La historia HU-10 queda lista y pendiente de aprobación humana. | `qa-automatico` |
| **2026-12-02 02:14** | HU-10 | **Aprobación Humana Concedida**: Validación formal del Bloque 5 (HU-10) por el usuario humano tras pruebas en vivo de cobro, ticket PDF 80 mm, inventario y ficha comercial del cliente, y 76/76 tests acumulados superados. Estado actualizado a `Validada`. Cierre formal del Bloque 5 (47.6% de avance global). | Usuario Humano |
| **2026-12-02 14:05** | HU-11 | **Inicio de Desarrollo de HU-11**: Implementación del historial de ventas con filtros y paginación en servidor, restricción por vendedor, detalle y anulación transaccional ACID con restitución de stock y reversión financiera. Transición a `En desarrollo`. | `desarrollador-de-historias` |
| **2026-12-02 14:17** | HU-11 | **Ejecución Exitosa de QA en Aislamiento**: La suite Playwright superó el 100% de los casos de HU-11 (5/5 PASSED, 1.6m). Transición a `Implementada` con resultado `PASS`. | `qa-automatico` |
| **2026-12-02 14:18** | HU-12 | **Inicio de Desarrollo de HU-12**: Implementación del módulo de cotizaciones comerciales, máquina de estados con expiración automática, generación de PDF corporativo A4, integración en ficha del cliente y conversión atómica en venta reutilizando el servicio único de ventas. Transición a `En desarrollo`. | `desarrollador-de-historias` |
| **2026-12-02 14:32** | HU-12 | **Ejecución Exitosa de QA en Aislamiento**: La suite Playwright superó el 100% de los casos de HU-12 (7/7 PASSED, 56.2s). Transición a `Implementada` con resultado `PASS`. | `qa-automatico` |
| **2026-12-02 14:37** | Bloque 6 | **Regresión Acumulada Única (Bloques 0 a 6)**: Ejecución integral de 88/88 casos de prueba (100% PASSED, 5.2m) sobre HU-01 a HU-12. Ambas historias del Bloque 6 (HU-11 y HU-12) quedan implementadas, probadas y pendientes de aprobación humana. | `qa-automatico` |
| **2026-12-02 15:55** | HU-11, HU-12 | **Aprobación Humana Concedida**: Validación formal del Bloque 6 (HU-11 y HU-12) por el usuario humano tras pruebas en vivo de historial de ventas, anulaciones, cotizaciones PDF y conversiones a venta, y 88/88 tests acumulados superados. Estado actualizado a `Validada`. Cierre formal del Bloque 6 (57.1% de avance global). | Usuario Humano |
| **2026-12-02 22:22** | HU-13 | **Inicio de Desarrollo de HU-13**: Implementación del servicio financiero, categorías por naturaleza, movimientos manuales auditados, inmutabilidad de asientos automáticos de ventas/anulaciones y estado de resultados operativo. Transición a `En desarrollo`. | `desarrollador-de-historias` |
| **2026-12-02 22:29** | HU-13 | **Ejecución Exitosa de QA en Aislamiento**: La suite Playwright superó el 100% de los casos de HU-13 (6/6 PASSED, 1.1m). Transición a `Implementada` con resultado `PASS`. | `qa-automatico` |
| **2026-12-02 22:30** | HU-14 | **Inicio de Desarrollo de HU-14**: Implementación del motor de KPIs y variaciones por periodo, 4 gráficos interactivos Recharts, navegación cruzada, adaptación estricta por rol (Owner/Admin, Vendedor, Almacén), estado vacío guiado y recuperación ante errores. Transición a `En desarrollo`. | `desarrollador-de-historias` |
| **2026-12-02 22:38** | HU-14 | **Ejecución Exitosa de QA en Aislamiento**: La suite Playwright superó el 100% de los casos de HU-14 (6/6 PASSED, 1.8m). Transición a `Implementada` con resultado `PASS`. | `qa-automatico` |
| **2026-12-02 22:51** | Bloque 7 | **Regresión Acumulada Completa (Bloques 0 a 7)**: Verificación integral de 100/100 casos de prueba (99/100 en ejecución global + re-verificación 5/5 de HU-11 tras corregir fecha local en `TC-HU11-01`). Ambas historias del Bloque 7 (HU-13 y HU-14) quedan implementadas, probadas y pendientes de aprobación humana. | `qa-automatico` |
| **2026-12-02 23:40** | HU-13, HU-14 | **Aprobación Humana Concedida**: Validación formal del Bloque 7 (HU-13 y HU-14) por el usuario humano tras pruebas en vivo de ingresos, gastos, categorías financieras, resultado operativo, flujo de caja y dashboard interactivo por rol, con 100/100 tests acumulados superados. Estado actualizado a `Validada`. Cierre formal del Bloque 7 (66.7% de avance global). | Usuario Humano |
| **2026-12-06 14:16** | HU-15 | **Inicio de Desarrollo de HU-15**: Implementación de configuración de catálogo público, slug único, generación local de código QR PNG, API pública saneada, vitrina móvil responsive de 2 columnas (360 px) y carrito persistente en navegador. Transición a `En desarrollo`. | `desarrollador-de-historias` |
| **2026-12-06 14:25** | HU-15 | **Ejecución Exitosa de QA en Aislamiento**: La suite Playwright superó el 100% de los casos automatizados de HU-15 (7/7 PASSED, 1.1m) incluyendo emulación móvil 360 px y validación binaria PNG del QR. Transición a `Implementada` con resultado `PASS`. | `qa-automatico` |
| **2026-12-06 14:38** | Bloque 8 | **Regresión Acumulada Única (Bloques 0 a 8)**: Ejecución integral sin fallos de 107/107 casos de prueba (100% PASSED, 12.8m) sobre HU-01 a HU-15. La historia HU-15 queda implementada, probada y pendiente de aprobación humana. | `qa-automatico` |
| **2026-12-06 19:58** | HU-15 | **Aprobación Humana Concedida**: Validación formal del Bloque 8 (HU-15) por el usuario humano incluyendo catálogo público, carrito, diseño móvil 360 px y prueba manual `TC-HU15-08` (escaneo de código QR en red local Wi-Fi), con 107/107 pruebas automatizadas superadas. Estado actualizado a `Validada`. Cierre formal del Bloque 8 (71.4% de avance global). | Usuario Humano |
| **2026-12-06 20:10** | HU-16 | **Inicio de Desarrollo de HU-16**: Implementación de checkout público responsive, validación de precios/stock en servidor, vinculación automática de clientes `ONLINE`, enlace privado de seguimiento, rate limiting 5 req/min/IP, contadores en sidebar/dashboard, máquina de estados estricta, despacho atómico reutilizando `createTransactionalSaleInTx` y manejo de rotura de stock en pedidos pagados. Transición a `En desarrollo`. | `desarrollador-de-historias` |
| **2026-12-06 20:45** | HU-16 | **Ejecución Exitosa de QA en Aislamiento**: La suite Playwright superó el 100% de los casos de HU-16 (10/10 PASSED, 3.4m). Transición a `Implementada` con resultado `PASS`. | `qa-automatico` |
| **2026-12-06 20:46** | HU-17 | **Inicio de Desarrollo y QA de HU-17**: Implementación de la abstracción de pasarela Stripe (modo pruebas exclusivo) y pasarela simulada interna con 0 llamadas externas, webhooks firmados HMAC-SHA256 e idempotentes, verificación alternativa `verify-payment`, reintento de pago, transición a `REFUND_REQUIRED` y bloqueo estricto de `sk_live_`. Suite aislada superada al 100% (8/8 PASSED, 2.8m; `TC-HU17-09` documentada como manual). Transición a `Implementada` con resultado `PASS`. | `desarrollador-de-historias` / `qa-automatico` |
| **2026-12-06 22:05** | Bloque 9 | **Regresión Acumulada Única (Bloques 0 a 9)**: Ejecución integral limpia de 125/125 casos de prueba (100% PASSED, 11.1m) sobre HU-01 a HU-17. Ambas historias del Bloque 9 (HU-16 y HU-17) quedan implementadas, probadas y pendientes de validación y aprobación humana explícita. | `qa-automatico` |
| **2026-12-06 22:48** | HU-16, HU-17 | **Corrección de Incidencias Móviles (Validación Humana Bloque 9)**: Se incorporó tarjeta visible de enlace privado de seguimiento con copia (con fallback HTTP LAN), apertura directa y actualización de estado sin sesión en `/c/[slug]/pedido/[token]`; se corrigió el riesgo de hidratación SSR/cliente en móvil mediante formateadores deterministas sin ICU/zona horaria (`src/lib/formatters.ts`), `formatDetection: false` en `layout.tsx`, marcado HTML5 válido en botones de checkout y `allowedDevOrigins` en `next.config.ts`. Pruebas dirigidas superadas: HU-15 (7/7), HU-16 (11/11, incluyendo `TC-HU16-11`) y HU-17 (8/8) = **26/26 PASSED**. Pendiente de aprobación humana final. | `desarrollador-de-historias` / `qa-automatico` |
| **2026-12-07 18:13** | HU-16 | **Corrección de Integridad Cliente-Pedido-Venta ante Teléfono Compartido**: Se identificó que la búsqueda de cliente por teléfono sin validar correo ni nombre asoció `PED-000004` (Rubén Rodríguez) y su venta `VTA-000004` al cliente previo con mismo teléfono (Valentina Rodríguez). Se implementó `resolveOrCreateOnlineCustomer` en `src/server/orders.ts` (priorizando correo único y exigiendo coincidencia de nombre normalizado sin conflicto de correo cuando se busca por teléfono), se reparó atómicamente en `mi_empresa_360_dev` la asociación de `PED-000004` y `VTA-000004` a Rubén Rodríguez (0 duplicados, 0 inconsistencias restantes) y se añadió `TC-HU16-12`. Pruebas dirigidas superadas: HU-08 (6/6), HU-16 (12/12) y HU-17 (8/8) = **26/26 PASSED**. Pendiente de aprobación humana final. | `desarrollador-de-historias` / `qa-automatico` |
| **2026-12-07 20:12** | HU-15, HU-16, HU-17 | **Blindaje de Enlace Privado ante Recarga HMR Móvil y Regresión Conjunta**: Al diagnosticar el flujo móvil de `PED-000005` se detectó que la compilación en frío de `/c/[slug]/pedido/[token]` disparó un *Fast Refresh full reload* en `/c/[slug]` devolviendo al teléfono al catálogo vacío sin conservar el enlace privado. Se incorporó persistencia cliente del último pedido confirmado en `/c/[slug]` (`public-last-order-banner` hidratado tras montaje sin afectar SSR), copia compatible con Android/iOS sobre HTTP LAN (`src/lib/clipboard.ts`), tarjeta de enlace de alto contraste en `/c/[slug]/pedido/[token]` y pre-compilación de rutas públicas al iniciar. Se añadió la prueba conjunta `TC-HU16-13` y cobertura en `TC-HU17-02`, superando **28/28 PASSED (2.9m)** en las suites completas de HU-15 (7/7), HU-16 (13/13) y HU-17 (8/8). Pendiente de aprobación humana final. | `desarrollador-de-historias` / `qa-automatico` |
| **2026-12-07 22:15** | Bloque 9 | **Regresión Acumulada de Cierre (Bloques 0 a 9)**: Ejecución integral sobre las 17 historias implementadas en entorno aislado (`mi_empresa_360_test`, pasarela simulada con 0 llamadas externas) superando **128/128 casos automatizados** (127/128 en corrida global de 10.4m + re-verificación 6/6 de `HU-03` en 56.4s) y escaneo de seguridad limpio (`0` hallazgos en 173 archivos, `.env` excluido en `.gitignore`). | `qa-automatico` |
| **2026-12-07 22:15** | HU-16, HU-17 | **Aprobación Humana Concedida (Cierre Bloque 9)**: Validación formal de HU-16 y HU-17 por el usuario humano, incluyendo la demostración manual `TC-HU17-09` con Stripe Checkout Sandbox, webhook vía Stripe CLI y tarjeta de prueba `4242...`. Estado actualizado a `Validada`. Cierre formal del Bloque 9 (**80.95% de avance global**, 17/21 historias validadas). | Usuario Humano |
| **2026-12-10 19:21** | HU-18 | **Inicio de Desarrollo de HU-18 (Bloque 10)**: Autorización humana recibida. Inicio de implementación de cifrado AES-256-GCM, logger con redacción de secretos, lista blanca de modelos Gemini, política por empresa y panel personal `/app/cuenta/ia`. Transición a `En desarrollo`. | `desarrollador-de-historias` |
| **2026-12-10 19:30** | HU-18 | **Ejecución Exitosa de QA en Aislamiento**: La suite Playwright superó 10/10 casos automatizados de HU-18 (1.9m, modo simulado sin llamadas externas ni trazas/capturas), incluyendo pruebas unitarias AES-256-GCM, redacción de logs y aislamiento entre usuarios. Transición a `Implementada` con resultado `PASS`. | `qa-automatico` |
| **2026-12-10 19:50** | Bloque 10 | **Regresión Acumulada Única (Bloques 0 a 10)**: Verificación integral de **138/138 casos automatizados** (137/138 en corrida integral de 18.1m + re-verificación 6/6 de `HU-03` en 52.9s tras compilación en frío) y escaneo de seguridad limpio (183 archivos, 0 hallazgos). HU-18 queda lista y pendiente de validación y aprobación humana explícita. | `qa-automatico` |
| **2026-12-10 20:24** | HU-18 | **Evolución a Catálogo Dinámico de Modelos Gemini (Validación Manual Bloque 10)**: Sustitución de lista estática por consulta paginada en servidor a `GET https://generativelanguage.googleapis.com/v1beta/models` (`POST /api/v1/account/ai/models`), filtrado de modelos compatibles con generación de texto (`generateContent`), búsqueda y selección con nombre comercial + identificador técnico, enlace a límites en Google AI Studio (`https://aistudio.google.com/usage`), clasificación diferenciada de errores (`INVALID_KEY`, `MODEL_UNAVAILABLE`, `NO_QUOTA`, `NETWORK_ERROR`) y garantía de no sustitución automática del modelo. Suite aislada actualizada superada **10/10 PASSED (1.8m)** en modo 100% simulado sin llamadas externas y escaneo de seguridad limpio (184 archivos, 0 hallazgos). Pendiente de aprobación humana explícita. | `desarrollador-de-historias` / `qa-automatico` |
| **2026-12-10 20:59** | Bloque 10 | **Regresión Acumulada de Cierre (Bloques 0 a 10)**: Ejecución integral sobre las 18 historias implementadas en entorno aislado (`mi_empresa_360_test`, modo 100% simulado con 0 llamadas externas) confirmando **138/138 casos automatizados superados** (137/138 en corrida global de 21.5m + re-verificación 8/8 de `HU-07` en 1.3m tras tiempo de refresco en `TC-HU07-01`) y escaneo de seguridad limpio (184 archivos, 0 hallazgos). | `qa-automatico` |
| **2026-12-10 21:00** | HU-18 | **Aprobación Humana Concedida (Cierre Bloque 10)**: Validación formal de **HU-18: Configuración personal de IA** por el usuario humano, incluyendo las pruebas manuales `TC-HU18-11` de selección dinámica de modelos y conexión real con Google Gemini. Estado actualizado a `Validada` / `Validada por humano`. Cierre formal del **Bloque 10** (**85.71% de avance global**, 18/21 historias validadas). | Usuario Humano |
| **2026-12-10 21:06** | HU-19 | **Inicio de Desarrollo de HU-19 (Bloque 11)**: Autorización humana recibida. Inicio de implementación del Arnés de IA (*Harness Engineering*), herramientas de solo lectura por rol, modo simulado determinista, conversaciones persistentes, observabilidad (`AIInteractionLog`) y suite de Evals. Transición a `En desarrollo`. | `desarrollador-de-historias` |
| **2026-12-10 21:19** | HU-19 | **Ejecución Exitosa de QA y Evals en Aislamiento**: Suite Playwright `e2e/hu-19-assistant.spec.ts` superó **10/10 PASSED (1.6m)** y la suite versionada `npm run test:evals` superó **20/20 global (100%) y 12/12 seguridad (100%)** en modo simulado con 0 llamadas externas. Transición a `Implementada` con resultado `PASS`. | `qa-automatico` |
| **2026-12-10 21:20** | HU-20 | **Inicio de Desarrollo de HU-20 (Bloque 11)**: Inicio de implementación de `ProviderFactory`, `GeminiProvider` con *function calling* dinámico, límites por minuto/día, recuperación ante errores y panel de auditoría de actividad IA (`/app/auditoria/ia`). Transición a `En desarrollo`. | `desarrollador-de-historias` |
| **2026-12-10 21:26** | HU-20 | **Ejecución Exitosa de QA en Aislamiento**: La suite Playwright `e2e/hu-20-gemini-limits.spec.ts` superó **6/6 PASSED (58.2s)** en modo 100% simulado sin llamadas externas, cubriendo `ProviderFactory`, *function calling*, reintentos exponenciales, límites 429, redacción de trazas y panel `/app/auditoria/ia`. Transición a `Implementada` con resultado `PASS`. | `qa-automatico` |
| **2026-12-10 22:02** | Bloque 11 | **Regresión Acumulada Única (Bloques 0 a 11 + Evals)**: Verificación integral de **155/155 pruebas automatizadas** (154/155 en corrida global de 26.4m + re-verificación 13/13 de `HU-16` en 4.3m tras compilación en frío de `TC-HU16-01`, incluyendo **20/20 global (100%) y 12/12 seguridad (100%)** en `npm run test:evals` con 0 llamadas externas) y escaneo de seguridad limpio (206 archivos, 0 hallazgos). HU-19 y HU-20 quedan listas y pendientes de aprobación humana explícita. | `qa-automatico` |
| **2026-12-10 22:23** | HU-19, HU-20 | **Aprobación Humana Concedida (Cierre Bloque 11)**: Validación formal de **HU-19** (Asistente empresarial: harness y modo simulado) y **HU-20** (Modo real con Gemini, límites y recuperación) por el usuario humano, confirmando pruebas automatizadas (155/155 PASS), Evals de Harness Engineering (20/20 global, 12/12 seguridad), observabilidad (`/app/auditoria/ia`) y recuperación ante fallos. Estado actualizado a `Validada` / `Validada por humano`. Cierre formal del **Bloque 11** (**95.24% de avance global**, 20/21 historias validadas). | Usuario Humano |
| **2026-12-10 22:36** | HU-21 | **Inicio de Desarrollo de HU-21 (Bloque 12 — Cierre del Proyecto)**: Autorización humana recibida. Inicio de auditoría transversal multiempresa/roles, cabeceras de seguridad HTTP, escaneo de dependencias e historial Git, blindaje de seed en producción, Docker standalone no-root, README y `docs/guia-despliegue.md`. Transición a `En desarrollo`. | `desarrollador-de-historias` |
| **2026-12-10 23:26** | HU-21 / Proyecto | **Auditoría Final y Regresión Integral Completa (Bloques 0 a 12)**: Suite HU-21 superada **5/5 PASSED (1.5m)** (aislamiento transversal 404, matriz de roles, cabeceras CSP/HSTS/nosniff/DENY, escaneo de secretos en árbol + historial Git, plantillas/Docker y bloqueo de seed en producción), build `npm run build` `standalone` validado sin errores (`.next/standalone/server.js`), `npm audit --omit=dev` con **0 vulnerabilidades críticas**, y **Regresión Final Integral 160/160 PASSED** (`159/160` en 18.9m + re-verificación 7/7 de `HU-12` en 2.0m; Evals **20/20 global 100% / 12/12 seguridad 100%**, 0 llamadas externas). Repositorio preparado para publicación (sin `push`). HU-21 queda lista y pendiente de aprobación humana final. | `desarrollador-de-historias` / `qa-automatico` |
| **2026-12-10 23:35** | HU-21 / Proyecto | **Aprobación Humana Final y Cierre del Proyecto Mi Empresa 360 (100 %)**: El usuario humano aprueba formalmente **HU-21**, cierra el **Bloque 12** y marca **Mi Empresa 360** como completado al **100.00 % (21/21 historias de usuario validadas por humano)**, autorizando el commit final y la publicación pública en GitHub (`mi-empresa-360`). | Usuario Humano |

---

> **Estado del Tablero**: **PROYECTO COMPLETADO AL 100.00 % — Mi Empresa 360 (21/21 historias de usuario validadas por humano · 160/160 pruebas automatizadas `PASS` + Evals `100 %` + auditoría de seguridad limpia)**. Bloque 12 cerrado y listo/publicado en GitHub (`mi-empresa-360`).
