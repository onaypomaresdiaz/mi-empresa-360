# 01 - Núcleo de la Aplicación y Definición del MVP

> **Proyecto**: Mi Empresa 360
> **Fase**: 1 de 5 — Núcleo, MVP y métricas de éxito
> **Estado**: Aprobado formalmente por el usuario  
> **Fecha de aprobación**: 2026-11-29  

> [!NOTE]
> **Aprobación de la Planificación**: La planificación integral de cinco fases y el documento maestro han sido revisados y aprobados formalmente por el usuario, autorizando la transición a la fase de desarrollo guiado por historias de usuario y QA automatizado.

---

## 1. Resumen de la Idea

**Mi Empresa 360** es una plataforma web de gestión empresarial "todo en uno" para emprendedores, profesionales independientes y pequeñas empresas. Desde una sola aplicación permite vender en mostrador (punto de venta), cotizar, controlar el inventario, registrar ingresos y gastos, conocer a los clientes, publicar un catálogo digital con pedidos y pagos en línea (Stripe en modo de pruebas) y consultar la información del negocio mediante un asistente con inteligencia artificial (Gemini) que solo puede **consultar**, nunca modificar.

Cada empresa es un espacio independiente (arquitectura **multiempresa** o *multi-tenant*: varias empresas comparten la aplicación, pero cada una solo ve sus propios datos), con su propio equipo de trabajo, roles y permisos, e identidad visual personalizada.

Este proyecto integra y amplía los cuatro proyectos anteriores del curso:

| Proyecto anterior | Conocimiento reutilizado en Mi Empresa 360 |
| :--- | :--- |
| Mi Finanzas IA | Registro de ingresos y gastos, categorías, indicadores y gráficos, IA aplicada a finanzas |
| DocuSmart | Generación y gestión segura de documentos (tickets y cotizaciones PDF, imágenes) |
| Mi Negocio Digital | Catálogo de productos, pedidos, flujo de historias + QA automático con `data-testid` |
| Mi Asistente Autónomo | Harness Engineering: contratos de herramientas, evals, observabilidad, límites de autonomía, memoria y recuperación ante fallos |

---

## 2. Problema a Resolver

- **Problema actual**: los pequeños negocios gestionan sus operaciones con herramientas dispersas (cuadernos, hojas de cálculo, WhatsApp, apps de cobro sueltas). Las ventas no descuentan el inventario, los ingresos no se reflejan en las finanzas, el historial de cada cliente no existe y los indicadores se calculan "a mano" (o no se calculan).
- **Impacto**:
  - Pérdida de ventas por falta de stock no detectada a tiempo.
  - Decisiones sin datos: no se conoce el margen real ni el resultado operativo del mes.
  - Información duplicada e inconsistente entre herramientas.
  - Dificultad para vender en línea sin contratar plataformas costosas.
  - Riesgos de seguridad al compartir cuentas y archivos entre empleados sin control de permisos.

---

## 3. Público Objetivo

- **Usuarios primarios**:
  - **Propietarios** de pequeños negocios (tiendas, cafeterías, ferreterías, estudios profesionales) que necesitan control total.
  - **Profesionales independientes** que venden servicios y productos y necesitan cotizar y cobrar.
  - **Empleados** con funciones específicas: vendedores/cajeros y encargados de almacén.
- **Beneficiarios secundarios**:
  - **Clientes finales** del negocio, que consultan el catálogo público desde el móvil, hacen pedidos y pagan en línea.
  - **Estudiantes del curso**, que aprenden a construir una aplicación compleja con una metodología verificable.

---

## 4. Propuesta de Valor

1. **Una sola fuente de verdad**: una venta confirmada actualiza automáticamente inventario, finanzas, historial del cliente e indicadores, sin dobles registros.
2. **Multiempresa segura desde el diseño**: cada empresa está aislada; los permisos se validan siempre en el servidor.
3. **Del mostrador a Internet**: el mismo catálogo sirve al punto de venta y a un catálogo público con enlace y código QR.
4. **IA útil y segura**: un asistente que responde preguntas de negocio con datos reales de la empresa, respetando permisos, sin capacidad de modificar nada, y que funciona en **modo simulado** sin necesidad de ninguna API Key.
5. **Coste cero para aprender**: funciona en local con datos ficticios; Stripe solo en modo de pruebas; cada usuario usa (si lo desea) su propia API Key de Gemini.
6. **Calidad verificable**: cada historia se acompaña de pruebas automatizadas Playwright, trazabilidad y aprobación humana.

---

## 5. Alcance del MVP (Producto Mínimo Viable)

*Funcionalidades estrictamente necesarias para la primera versión. Cada una recibe un identificador de requisito funcional (RF) usado para la trazabilidad con historias y pruebas.*

| ID | Módulo | Funcionalidad esencial del MVP |
| :--- | :--- | :--- |
| **RF-01** | Acceso y cuentas | Registro, inicio y cierre de sesión seguros; perfil básico del usuario. |
| **RF-02** | Multiempresa | Creación de empresas independientes; un usuario puede pertenecer a varias y cambiar la empresa activa; aislamiento total de datos. |
| **RF-03** | Configuración de empresa | Datos generales, moneda, zona horaria, impuesto por defecto, logotipo, colores corporativos, textos de ticket/cotización y parámetros operativos (descuento máximo de vendedores, vigencia de cotizaciones). |
| **RF-04** | Equipo, roles y permisos | Invitación de empleados mediante enlace de un solo uso, asignación de uno de cuatro roles fijos (Propietario, Administrador, Vendedor, Almacén), activación/desactivación de miembros; validación de permisos en el backend. |
| **RF-05** | Clientes | Alta, edición y búsqueda de clientes; ficha con historial comercial consolidado (ventas, cotizaciones, pedidos online, total comprado). |
| **RF-06** | Catálogo de productos y servicios | Productos (con control de stock) y servicios (sin stock), categorías, SKU, precio, costo, impuesto, imagen y publicación en el catálogo público. |
| **RF-07** | Inventario | Existencias actuales, entradas, ajustes positivos/negativos con motivo, registro inmutable de movimientos (kárdex) y alertas de stock mínimo. Un único almacén. |
| **RF-08** | Punto de venta (POS) | Carrito, búsqueda rápida, descuentos por línea y globales (con límite por rol), cobro en efectivo/tarjeta (terminal externa)/transferencia, cálculo de cambio, confirmación transaccional y ticket PDF. Historial de ventas y anulación con reversión. |
| **RF-09** | Cotizaciones | Creación de cotizaciones con vigencia, PDF profesional, estados y conversión en venta (una sola vez). |
| **RF-10** | Finanzas | Ingresos automáticos por ventas, ingresos y gastos manuales categorizados, flujo de caja y estado de resultados operativo simplificado. |
| **RF-11** | Dashboard empresarial | Indicadores clave (KPI) y gráficos interactivos filtrables por periodo, adaptados al rol del usuario. |
| **RF-12** | Catálogo digital público | Página pública por empresa (`/c/{slug}`), optimizada para móviles, con identidad visual propia, enlace compartible y código QR descargable. |
| **RF-13** | Pedidos online | Carrito público, formulario de pedido, recepción y gestión de pedidos en el panel (estados), conversión del pedido completado en venta. |
| **RF-14** | Pagos electrónicos | Pago en línea de pedidos mediante Stripe Checkout **exclusivamente en modo de pruebas**, confirmación por webhook verificado e idempotente; proveedor simulado cuando no hay claves y obligatoriamente en el entorno de pruebas. |
| **RF-15** | Asistente empresarial IA | Chat que consulta datos autorizados de la empresa mediante herramientas de **solo lectura** y genera recomendaciones; Gemini desde el backend; modo simulado por defecto. |
| **RF-16** | Configuración personal de IA | API Key propia cifrada, selección de modelo Gemini, modo simulado/real, estado, verificación voluntaria de conexión, sustitución y eliminación de la clave. |
| **RF-17** | Publicación y despliegue (documental) | Repositorio publicable sin credenciales, `.env.example`, README de instalación, Docker, auditoría de secretos y guía de despliegue documental. |

### 5.1 Regla de integración central (fuente única de verdad)

> [!IMPORTANT]
> Toda venta, venga del **punto de venta**, de una **cotización convertida** o de un **pedido online completado**, se registra a través de un único servicio de ventas que, dentro de **una sola transacción de base de datos**:
> 1. Crea la venta y sus líneas con una "fotografía" de precios y costos (*snapshot*).
> 2. Descuenta el inventario y registra los movimientos de existencias (solo productos con control de stock).
> 3. Registra el pago y el ingreso correspondiente en finanzas.
> 4. Vincula la venta al cliente (el historial comercial se deriva de esta relación, sin duplicar datos).
> 5. Asigna un número de venta correlativo por empresa.
>
> Si cualquier paso falla (por ejemplo, stock insuficiente), **no se guarda nada** (todo o nada). Los indicadores del dashboard se calculan a partir de estos registros, por lo que siempre son coherentes.

### 5.2 Módulos y relaciones

```mermaid
flowchart LR
    CFG[Configuración de empresa] --> CAT[Catálogo productos/servicios]
    EQ[Equipo, roles y permisos] -.controla acceso.-> ALL((Todos los módulos))
    CAT --> INV[Inventario]
    CAT --> POS[Punto de venta]
    CAT --> COT[Cotizaciones]
    CAT --> PUB[Catálogo público + QR]
    PUB --> PED[Pedidos online]
    PED --> PAY[Pagos Stripe test]
    CLI[Clientes] --> POS
    CLI --> COT
    PED --> CLI
    COT -- convertir --> VS[[Servicio único de ventas]]
    POS -- confirmar --> VS
    PED -- completar --> VS
    VS --> INV
    VS --> FIN[Finanzas]
    VS --> CLI
    FIN --> DASH[Dashboard KPI]
    VS --> DASH
    INV --> DASH
    DASH -.consulta.-> IA[Asistente IA solo lectura]
    VS -.consulta.-> IA
    FIN -.consulta.-> IA
    INV -.consulta.-> IA
    CFGIA[Configuración personal IA] --> IA
```

---

## 6. Funcionalidades para Versiones Futuras (Fuera del MVP)

*Ideas valiosas postergadas conscientemente para evitar sobrecomplejidad inicial:*

**Excluidas por indicación expresa del equipo:**
- Facturación electrónica fiscal oficial (los tickets y cotizaciones llevarán la leyenda *«Documento no válido como factura fiscal»*).
- Contabilidad fiscal avanzada (libros contables, declaraciones).
- Gestión de nóminas.
- Integraciones bancarias.
- Gestión avanzada de múltiples almacenes.
- Aplicaciones móviles nativas.
- Pagos electrónicos reales (solo Stripe en modo de pruebas).
- Integración efectiva con múltiples proveedores de IA (la arquitectura queda preparada mediante una interfaz de proveedor).
- Despliegue real en servidores de Internet, contratación de dominios y alojamiento.

**Postergadas por decisión de análisis (propuestas):**
- Roles personalizables y permisos granulares editables (el MVP usa cuatro roles fijos).
- Apertura y cierre de caja (arqueo) y pagos mixtos en una misma venta.
- Reserva de stock para pedidos online y devoluciones parciales.
- Reembolsos automáticos en Stripe y Stripe Connect (cuentas de cobro por empresa).
- Proveedores y órdenes de compra.
- Cantidades fraccionarias (venta por peso/volumen) y variantes de producto (tallas/colores).
- Envío de correos electrónicos (invitaciones, confirmaciones de pedido); en el MVP las invitaciones se comparten con un enlace copiado manualmente.
- Asistente IA con capacidad de escritura (por ejemplo, crear borradores de cotización) con confirmación humana.
- Seguridad a nivel de filas en PostgreSQL (*Row Level Security*) como segunda barrera de aislamiento.
- Modo oscuro, exportaciones a Excel/CSV, notificaciones en tiempo real.

---

## 7. Métricas de Éxito del MVP

| Dimensión | Métrica | Objetivo |
| :--- | :--- | :--- |
| Alcance funcional | Historias *Must have* en estado `Validada` (aprobación humana) | 100 % |
| Calidad | Suite de regresión Playwright completa al cierre | 100 % PASS, 0 pruebas omitidas sin justificación |
| Aislamiento | Pruebas de acceso cruzado entre empresas que obtienen datos ajenos | 0 |
| Permisos | Endpoints protegidos con prueba de rol no autorizado (403/404) | 100 % de los endpoints de escritura |
| Integridad | Ventas confirmadas con inventario, finanzas y cliente consistentes (verificado por pruebas transaccionales) | 100 % |
| Seguridad de credenciales | Secretos detectados en el repositorio y su historial (escáner de secretos) | 0 |
| Seguridad de credenciales | API Keys devueltas al frontend o presentes en logs/trazas/resultados de pruebas | 0 |
| QA sin costes | Llamadas reales a APIs externas (Gemini, Stripe) durante la ejecución de pruebas | 0 |
| IA | Evals del asistente en modo simulado superadas | ≥ 90 % globales y 100 % en casos de seguridad (rechazo de escrituras, aislamiento, permisos) |
| Rendimiento | Confirmación de una venta en entorno local | < 1 s (p95) |
| Usabilidad | Venta de 3 productos con cobro en efectivo en el POS | ≤ 30 s y ≤ 8 interacciones |
| Experiencia pública | Catálogo público usable en un móvil de 360 px de ancho | Sin desplazamiento horizontal; pedido completo en ≤ 2 min |
| Portabilidad | Un estudiante clona, configura su `.env` y ejecuta la app siguiendo el README | Sin credenciales del equipo y en ≤ 15 min |
| Formativo | Lecciones necesarias para completar el MVP | Objetivo orientativo 10–15 (propuesta: 13 bloques) |

---

## 8. Supuestos de Partida

1. La aplicación se ejecuta en local durante todo el curso; no hay despliegue real.
2. Todos los datos de demostración son ficticios (empresas, clientes, productos).
3. Una empresa opera en una única moneda y zona horaria, configurables.
4. Los precios de venta se registran como **precio final al público (impuestos incluidos)**; el desglose de impuestos es informativo.
5. Las cantidades de producto son números enteros (unidades).
6. Ningún servicio externo de pago se contrata: Stripe se usa solo en modo de pruebas con una cuenta gratuita creada voluntariamente por cada estudiante, y la aplicación funciona sin ella mediante el proveedor de pagos simulado.
