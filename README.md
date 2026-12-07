# Inventory Manager API

API backend multi-compañía para el control de inventario, sucursales y ventas, pensada inicialmente para negocios en **Guatemala** (como venta de baterías para vehículos con recepción de baterías usadas a cuenta), pero diseñada de forma genérica para soportar distintos rubros.

## Stack tecnológico

- **Framework:** NestJS 12 (TypeScript, ESM)
- **Base de datos:** MySQL 8.0.16+ (InnoDB, `utf8mb4`, `CHECK` constraints)
- **ORM:** Prisma 7 (`@prisma/adapter-mariadb`)
- **Tests:** Vitest + Supertest
- **Gestor de paquetes:** pnpm

---

## Arquitectura del proyecto

El código se organiza siguiendo **Package by Feature**, con módulos de negocio autocontenidos e infraestructura común centralizada en `src/shared/`:

```text
inventory_manager_api/
├── prisma/
│   ├── schema.prisma                     # Fuente de verdad del esquema MySQL
│   ├── migrations/                       # Migraciones SQL generadas y manuales (CHECKs, vistas)
│   └── seed/                             # Datos iniciales (SUPER_ADMIN, catálogos globales, GT)
├── src/
│   ├── config/                           # Configuración y validación de variables de entorno (Zod)
│   ├── shared/                           # Núcleo transversal reutilizable
│   │   ├── domain/ports/                 # Interfaces abstractas (Cipher, Hasher)
│   │   ├── infrastructure/               # PrismaService, Redis, seguridad, filtros globales
│   │   ├── guards/                       # AuthGuard, RolesGuard
│   │   ├── decorators/                   # @CurrentUser(), @Roles()
│   │   └── shared.module.ts
│   ├── modules/                          # Contextos de negocio
│   │   ├── auth/                         # Autenticación y sesiones
│   │   ├── companies/                    # Gestión de compañías (SUPER_ADMIN)
│   │   ├── invitations/                  # Invitaciones por correo (Brevo, 72 h)
│   │   ├── branches/                     # Sucursales y ubicación (Guatemala)
│   │   ├── users/                        # Empleados y owners de la compañía
│   │   ├── catalog/                      # Productos, categorías, unidades
│   │   ├── inventory/                    # Stock, unidades QR, kárdex y conteos físicos
│   │   ├── suppliers/                    # Proveedores
│   │   ├── purchases/                    # Compras y recepción de mercadería
│   │   ├── customers/                    # Clientes (NIT / CF)
│   │   ├── sales/                        # Ventas, pagos y artículos usados a cuenta
│   │   └── reports/                      # Reportes y conciliación
│   ├── app.module.ts
│   └── main.ts
└── test/                                 # Pruebas unitarias y E2E
```

---

## Contexto funcional y diseño

### 1. Modelo multi-compañía (multi-tenant)

- **Una sola base de datos** con columna `company_id` en todas las tablas de negocio.
- **Aislamiento en dos capas:**
  - **Base de datos:** `company_id` obligatorio, unicidad por compañía y llaves foráneas compuestas `(company_id, id)` para impedir cruces entre compañías.
  - **Aplicación:** el `companyId` siempre proviene de la sesión autenticada (nunca del body o la URL) y se inyecta automáticamente en las consultas.
- **Un usuario pertenece a una sola compañía**, salvo el `SUPER_ADMIN` que opera a nivel plataforma sin compañía asignada.

### 2. Roles y permisos

| Nivel | Columna en `users` | Valores | Alcance |
|---|---|---|---|
| Plataforma | `platform_role` | `SUPER_ADMIN` / `NULL` | Gestión de compañías (auditoría en `platform_audit_logs`) |
| Compañía | `company_role` | `OWNER` / `EMPLOYEE` | Operación dentro de su compañía |

- Puede haber **más de un OWNER** por compañía (la API impide desactivar o degradar al último OWNER activo).
- Cada **EMPLOYEE** pertenece a **una sola sucursal** (`branch_id` obligatorio). El **OWNER** gestiona todas las sucursales (`branch_id = NULL`).
- El alta de usuarios (primer OWNER desde `SUPER_ADMIN` y empleados/owners desde `OWNER`) se hace mediante **invitación por correo** (`company_invitations`, token hasheado, vigencia de **72 horas**).

| Recurso | SUPER_ADMIN | OWNER | EMPLOYEE |
|---|---|---|---|
| Compañías (crear, editar, suspender) | ✅ | ❌ | ❌ |
| Invitar primer OWNER | ✅ | — | ❌ |
| Datos de su compañía | 👁️ soporte | ✅ | 👁️ nombre/logo |
| Sucursales (crear, editar, desactivar) | ❌ | ✅ | ❌ |
| Empleados (invitar, desactivar, asignar sucursal) | ❌ | ✅ | ❌ |
| Productos, categorías, crédito por usado | — | ✅ | 👁️ consultar |
| Compras, proveedores, ajustes, transferencias | — | ✅ | ❌ |
| Stock | — | ✅ todas | 👁️ su sucursal |
| Etiquetas QR | — | ✅ imprimir/reimprimir | ➕ solo al recibir usados |
| Conteo físico | — | ✅ iniciar, revisar, cerrar | ➕ escanear (conteo ciego) |
| Clientes | — | ✅ | ➕ crear y consultar |
| Ventas | — | ✅ todas, cancelar | ➕ registrar en su sucursal; 👁️ propias |
| Recibir usado a cuenta | — | ✅ | ➕ crédito predefinido por OWNER |
| Reportes | — | ✅ | ❌ |

> La **única vía** por la que un `EMPLOYEE` ingresa artículos al inventario es recibiendo un artículo usado dentro de una venta. No puede crear productos, hacer ajustes ni modificar el monto de descuento.

### 3. Sucursales y ubicación (Guatemala)

- Catálogos globales precargados en seed: **22 departamentos** (`departments`) y **340 municipios** (`municipalities`, códigos INE).
- Cada sucursal (`branches`) guarda `name` (editable por el OWNER; prellenado como `"Sucursal Principal"` al crear la compañía), `municipality_id`, `zone` (opcional) y `address` (dirección exacta).
- La misma estructura se usa para el domicilio fiscal de `companies`.

### 4. Impuestos (Guatemala)

- **Moneda y zona horaria por defecto:** Quetzal (`GTQ`) y `America/Guatemala`.
- **IVA:** 12% (`default_tax_rate = 0.1200`), con **precios al público con IVA incluido** (`prices_include_tax = true`).
- **Regímenes soportados:** **`SMALL_TAXPAYER` (Pequeño Contribuyente, por defecto)** sin desglose de IVA en partidas, y `GENERAL` (desglosa base e IVA 12% por partida). El `OWNER` puede cambiar el régimen desde la configuración; `sales.tax_regime` guarda una copia por venta para no alterar el historial.
- **Identificación fiscal:** `NIT`, con cliente inicial `"Consumidor Final"` (`CF`).
- **FEL (Factura Electrónica en Línea, SAT):** contemplada para **Fase 2** (tabla `invoices`).
- **Métodos de pago iniciales:** `CASH` (Efectivo) y `CARD` (Tarjeta de Crédito/Débito).

### 5. Trazabilidad por unidad con QR y conteos físicos

Para resolver descuadres entre el inventario físico y lo reportado en ventas, se usa un **modelo híbrido por producto** (`products.tracking_mode`):

- **`SERIAL`** (ej. baterías nuevas y usadas): cada pieza física tiene un registro en `inventory_units` con un código único corto impreso en una **etiqueta QR** (recomendado: poliéster con transferencia térmica para resistir calor, grasa y ácido). Sin escanear el QR no se puede vender ni contar.
- **`QUANTITY`** (artículos de bajo valor, consumibles o granel): se controlan por cantidad y código de barras de producto.

Complementos de control:
- **Recepción de compras con QR (`PENDING_LABEL`):** al recibir una compra se generan los códigos QR en estado `PENDING_LABEL`, se imprimen y pegan las etiquetas, y al escanear cada unidad pasa a `IN_STOCK` sumando al stock (el escaneo es idempotente: escanear dos veces no duplica). El `OWNER` tiene un atajo para confirmar un lote completo sin escanear en caso de emergencia.
- **Transferencias entre sucursales** (`inventory_transfers`, `inventory_transfer_items`, `inventory_transfer_units`): el `OWNER` despacha unidades (`IN_TRANSIT`, `TRANSFER_OUT`) y la sucursal destino las escanea al llegar (`IN_STOCK`, `TRANSFER_IN`).
- Cada movimiento sobre una unidad `SERIAL` registra su `unit_id` en el kárdex (`inventory_movements`, cantidad ±1).
- `stock` mantiene el total por producto y sucursal, actualizado en la misma transacción.
- **Conteos físicos ciegos** (`inventory_counts`, `inventory_count_scans`, `inventory_count_items`): el OWNER abre un conteo, el empleado escanea sin ver la existencia esperada y el sistema reporta faltantes/sobrantes ligados al último movimiento de cada pieza.

### 6. Artículos usados a cuenta (baterías usadas)

Implementado de forma genérica (*trade-in*) para cualquier compañía:

- El **OWNER** crea productos con `condition = USED`, `tracking_mode = SERIAL` y define su `trade_in_value` (crédito por unidad).
- El crédito es **acumulativo** si el cliente entrega más de una batería (`Σ unidades × trade_in_value`), con un límite configurable por compañía (`companies.max_trade_ins_per_sale`, **5 por defecto**; `0` desactiva los usados). El `EMPLOYEE` no puede alterar el monto.
- Se aplica como **descuento** sobre la venta (`sale_items.discount` y `sales.trade_in_total`) para encajar con FEL y evitar tratarlo como permuta fiscal.
- En la misma transacción de la venta se crean las unidades usadas en `inventory_units` (`status = IN_STOCK`, `origin = TRADE_IN`), se registran en `sale_trade_ins` (ligadas por `unit_id`) y se insertan movimientos `TRADE_IN_IN` en el kárdex con costo igual al crédito otorgado.

---

## Resumen de tablas planificadas

| Grupo | Tablas |
|---|---|
| Plataforma | `companies`, `platform_audit_logs`, `company_sequences` |
| Ubicación (global) | `departments`, `municipalities` |
| Acceso | `users`, `company_invitations` |
| Organización | `branches` |
| Catálogo | `categories`, `products`, `units` (global) |
| Inventario | `stock`, `inventory_units`, `inventory_movements`, `inventory_counts`, `inventory_count_scans`, `inventory_count_items`, `inventory_transfers`, `inventory_transfer_items`, `inventory_transfer_units` |
| Compras | `suppliers`, `purchases`, `purchase_items` |
| Ventas | `customers`, `sales`, `sale_items`, `sale_item_units`, `sale_trade_ins`, `payments`, `payment_methods` (global) |

---

## Decisiones de Fase 1 (cerradas)

- [x] **Límite de artículos usados por venta:** `companies.max_trade_ins_per_sale` con valor por defecto **5**, editable por el `OWNER` (`0` desactiva usados).
- [x] **Etiquetado QR al recibir compras:** se generan códigos en estado `PENDING_LABEL`, se imprimen y pegan las etiquetas, y cada unidad se activa a `IN_STOCK` al escanearse (idempotente), con opción de confirmación por lote para el `OWNER`.
- [x] **Régimen fiscal por defecto:** `SMALL_TAXPAYER` (Pequeño Contribuyente), editable por el `OWNER` a `GENERAL` sin afectar ventas históricas *(validar con contador el tratamiento del usado como descuento antes de habilitar FEL)*.
- [x] **Transferencias entre sucursales:** incluidas en Fase 1 (`inventory_transfers`, `inventory_transfer_items`, `inventory_transfer_units`).

---

## Convenciones técnicas e infraestructura

- **Configuración (`src/config/`):** validación *fail-fast* con Zod (`env.validation.ts`) y namespaces tipados (`app`, `auth`, `redis`, `brevo`).
- **Autenticación y sesiones:** JWT (`@nestjs/jwt`) enviado por cookie HTTP-only (`access_token`) o cabecera `Authorization: Bearer`. Cada sesión (`sid`) se respalda en **Redis** (`ioredis`, configurable con `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD` y `REDIS_DB`) para permitir cierre de sesión inmediato, revocación masiva y bloqueo al suspender compañías o desactivar usuarios.
- **Autorización:** `AuthGuard` y `RolesGuard` registrados globalmente (`APP_GUARD`), usando `@Public()`, `@PlatformRoles('SUPER_ADMIN')`, `@CompanyRoles('OWNER', 'EMPLOYEE')` y `@CurrentUser()`.
- **Validación y errores:** `ValidationPipe` global (`whitelist`, `forbidNonWhitelisted`, `transform`) y `AllExceptionsFilter` (`APP_FILTER`) que normaliza excepciones HTTP, errores Prisma (`P2002`, `P2003`, `P2025`) y violaciones de `CHECK` en MySQL (`3819`).
- **Seguridad y mensajería:** `HasherPort` (`bcryptjs`, 12 rondas), `CipherPort` (AES-256-GCM) y `EmailPort` (API de Brevo).
- **Base de datos:** `PrismaService` sobre `@prisma/adapter-mariadb` apuntando al cliente generado en `src/generated/prisma` (ESM con extensión `.js` en imports).
- **Documentación OpenAPI (Swagger):** `@nestjs/swagger` con plugin CLI en `nest-cli.json`; disponible en `/docs` (JSON en `/docs-json`) cuando `SWAGGER_ENABLED=true` (activo por defecto en desarrollo, desactivado en producción).

---

## Hoja de ruta de implementación

- [x] **Bloque A — Núcleo (`src/config/`, `src/shared/`, `test/`):**
  - Validación de entorno con Zod (`REDIS_DB` incluido), `PrismaService`, `RedisService`, adaptadores de hashing/cifrado/Brevo, `AllExceptionsFilter`, `AuthGuard`, `RolesGuard`, decoradores, `ValidationPipe` + `cookie-parser`, mocks y tests unitarios base.
- [x] **Bloque B — Identidad, Compañías e Invitaciones:**
  - `auth`: login, logout, refresh de sesión, `GET /auth/me`, cambio de contraseña y **modo soporte** auditado para `SUPER_ADMIN`.
  - `profile`: consulta y edición del perfil propio.
  - `companies`: creación transaccional por `SUPER_ADMIN` (sucursal inicial, secuencias `SALE`/`PURCHASE`/`TRANSFER`, `"Consumidor Final"`, `"General"`, invitación `OWNER`), suspender/reactivar, `platform_audit_logs` y configuración de compañía por `OWNER` (`taxRegime`, `maxTradeInsPerSale`, etc.).
  - `invitations`: envío por Brevo (token SHA-256, vigencia 72 h), reenvío, revocación y aceptación (`POST /invitations/accept`).
- [x] **Bloque C — Organización y Catálogo:**
  - `locations`: consulta de departamentos y municipios de Guatemala.
  - `branches`: CRUD de sucursales (`OWNER` gestiona; `EMPLOYEE` consulta la asignada).
  - `users`: listado de miembros, asignación de sucursal y desactivación (protegiendo al último `OWNER` activo).
  - `catalog`: categorías en árbol, unidades globales y productos (`SERIAL`/`QUANTITY`, `NEW`/`USED`, `tradeInValue`).
- [x] **Bloque D — Inventario, Compras y Transferencias (QR):**
  - `suppliers`: CRUD de proveedores.
  - `purchases`: flujo `DRAFT` → `RECEIVED` (`PENDING_LABEL` para `SERIAL`) → escaneo idempotente de QR → `IN_STOCK` (+ confirmación por lote `OWNER`).
  - `inventory`: existencias, kárdex, ajustes (`OWNER`), conteos físicos ciegos y conciliación `stock` vs `inventory_units`.
  - `transfers`: despacho (`IN_TRANSIT`, `TRANSFER_OUT`), recepción por escaneo QR en destino (`IN_STOCK`, `TRANSFER_IN`) y cancelación.
- [x] **Bloque E — Ventas, Usados a cuenta y Reportes:**
  - `customers`: CRUD de clientes (`nit`, `CF`).
  - `sales`: venta transaccional con escaneo QR, descuento acumulativo por usados (`sale_trade_ins`, límite `max_trade_ins_per_sale`), generación de QR para usados (`origin = TRADE_IN`, `TRADE_IN_IN`), cálculo `SMALL_TAXPAYER`/`GENERAL`, pagos (`CASH`, `CARD`) y cancelación segura.
  - `reports`: ventas por periodo/sucursal/vendedor, stock bajo, kárdex, usados recibidos y margen de reventa.

---

## Configuración local y comandos

1. Copia `.env.example` a `.env` y configura tu conexión a MySQL 8.0.16+ en `DATABASE_URL` junto con las credenciales iniciales del seed.
2. Instala dependencias:

```bash
pnpm install
```

### Scripts principales

```bash
# Desarrollo y build
pnpm run start:dev
pnpm run build
pnpm run lint
pnpm run test
pnpm run test:e2e

# Base de datos (Prisma)
pnpm db:validate          # Valida prisma/schema.prisma
pnpm db:generate          # Genera Prisma Client en src/generated/prisma
pnpm db:migrate           # Crea/aplica migraciones en desarrollo
pnpm db:migrate:deploy    # Aplica migraciones en producción
pnpm db:seed              # Ejecuta prisma/seed/seed.ts
pnpm db:reset             # Borra la BD, reaplica migraciones y corre el seed
pnpm db:studio            # Abre Prisma Studio
pnpm db:sql               # Exporta el DDL completo a docs/database/schema.sql
```
