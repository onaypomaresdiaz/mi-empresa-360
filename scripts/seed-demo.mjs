import { PrismaClient } from "@prisma/client";
import { scryptSync, randomBytes } from "node:crypto";
import dotenv from "dotenv";

dotenv.config();

// CA-21.9: Bloqueo absoluto de ejecución de datos de demostración en producción
const currentAppEnv = (process.env.APP_ENV || "").trim().toLowerCase();
const currentNodeEnv = (process.env.NODE_ENV || "").trim().toLowerCase();
if (currentAppEnv === "production" || currentNodeEnv === "production") {
  console.error(
    "🚫 [SEGURIDAD CA-21.9] Prohibido cargar datos de demostración en entorno de producción (APP_ENV=production o NODE_ENV=production)."
  );
  process.exit(1);
}

const prisma = new PrismaClient();

function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = scryptSync(password, salt, 64);
  return `${salt}:${derivedKey.toString("hex")}`;
}

async function main() {
  console.log("🌱 Inicializando datos ficticios de demostración para desarrollo...");

  const demoEmail = "carlos@miempresa360.com";
  const demoPassword = "Password123!Empresa";
  const hashedPassword = hashPassword(demoPassword);

  // 1. Crear o actualizar usuario de demostración
  let user = await prisma.user.findUnique({
    where: { email: demoEmail },
  });

  if (!user) {
    user = await prisma.user.create({
      data: {
        name: "Carlos Mendoza",
        email: demoEmail,
        accounts: {
          create: {
            accountId: demoEmail,
            providerId: "credentials",
            password: hashedPassword,
          },
        },
      },
    });
    console.log(`✅ Usuario demo creado: ${demoEmail}`);
  } else {
    console.log(`ℹ️ Usuario demo existente: ${demoEmail}`);
  }

  // 2. Crear Empresa 1: Café Artesanal 360
  let company1 = await prisma.company.findUnique({
    where: { slug: "cafe-artesanal" },
  });

  if (!company1) {
    company1 = await prisma.company.create({
      data: {
        name: "Café Artesanal 360",
        slug: "cafe-artesanal",
        currency: "USD",
        timezone: "America/Bogota",
        primaryColor: "#2563eb",
        secondaryColor: "#1e293b",
      },
    });

    await prisma.membership.create({
      data: {
        userId: user.id,
        companyId: company1.id,
        role: "OWNER",
        status: "ACTIVE",
        jobTitle: "Fundador & Barista Principal",
      },
    });

    await prisma.financialCategory.createMany({
      data: [
        { companyId: company1.id, name: "Ventas de Café", type: "INCOME", nature: "OPERATING", isSystem: true },
        { companyId: company1.id, name: "Costo de Granos", type: "EXPENSE", nature: "OPERATING", isSystem: true },
        { companyId: company1.id, name: "Gastos de Local", type: "EXPENSE", nature: "OPERATING", isSystem: false },
        { companyId: company1.id, name: "Servicios Públicos", type: "EXPENSE", nature: "OPERATING", isSystem: false },
      ],
    });

    await prisma.auditLog.create({
      data: {
        companyId: company1.id,
        userId: user.id,
        action: "COMPANY_CREATED",
        entity: "Company",
        entityId: company1.id,
        metadata: { name: company1.name, slug: company1.slug },
      },
    });
    console.log(`✅ Empresa demo 1 creada: ${company1.name} (/c/${company1.slug})`);
  } else {
    console.log(`ℹ️ Empresa demo 1 ya existe: ${company1.name}`);
  }

  // 3. Crear Empresa 2: Tostaduría Urbana 360 (para alternancia)
  let company2 = await prisma.company.findUnique({
    where: { slug: "tostaduria-urbana" },
  });

  if (!company2) {
    company2 = await prisma.company.create({
      data: {
        name: "Tostaduría Urbana 360",
        slug: "tostaduria-urbana",
        currency: "USD",
        timezone: "America/Bogota",
        primaryColor: "#059669",
        secondaryColor: "#0f172a",
      },
    });

    await prisma.membership.create({
      data: {
        userId: user.id,
        companyId: company2.id,
        role: "OWNER",
        status: "ACTIVE",
        jobTitle: "Socio Director",
      },
    });

    await prisma.financialCategory.createMany({
      data: [
        { companyId: company2.id, name: "Ventas Mayoristas", type: "INCOME", nature: "OPERATING", isSystem: true },
        { companyId: company2.id, name: "Maquinaria y Tostado", type: "EXPENSE", nature: "OPERATING", isSystem: true },
        { companyId: company2.id, name: "Logística y Envíos", type: "EXPENSE", nature: "OPERATING", isSystem: false },
      ],
    });

    await prisma.auditLog.create({
      data: {
        companyId: company2.id,
        userId: user.id,
        action: "COMPANY_CREATED",
        entity: "Company",
        entityId: company2.id,
        metadata: { name: company2.name, slug: company2.slug },
      },
    });
    console.log(`✅ Empresa demo 2 creada: ${company2.name} (/c/${company2.slug})`);
  } else {
    console.log(`ℹ️ Empresa demo 2 ya existe: ${company2.name}`);
  }

  // 4. Agregar colaboradores para demostrar roles en Bloque 2 (HU-05)
  const teamMembers = [
    { name: "Elena Gómez", email: "elena.admin@miempresa360.com", role: "ADMIN", jobTitle: "Administradora de Operaciones" },
    { name: "Lucas Morales", email: "lucas.ventas@miempresa360.com", role: "SELLER", jobTitle: "Ejecutivo Comercial" },
    { name: "Marcos Díaz", email: "marcos.almacen@miempresa360.com", role: "WAREHOUSE", jobTitle: "Jefe de Bodega e Inventario" },
  ];

  for (const m of teamMembers) {
    let memberUser = await prisma.user.findUnique({ where: { email: m.email } });
    if (!memberUser) {
      memberUser = await prisma.user.create({
        data: {
          name: m.name,
          email: m.email,
          accounts: {
            create: {
              accountId: m.email,
              providerId: "credentials",
              password: hashedPassword,
            },
          },
        },
      });
    }

    const existingMem = await prisma.membership.findFirst({
      where: { userId: memberUser.id, companyId: company1.id },
    });

    if (!existingMem) {
      await prisma.membership.create({
        data: {
          userId: memberUser.id,
          companyId: company1.id,
          role: m.role,
          status: "ACTIVE",
          jobTitle: m.jobTitle,
        },
      });
      console.log(`👥 Miembro creado: ${m.name} (${m.role}) en ${company1.name}`);
    }
  }

  // Invitación pendiente de demostración
  const pendingEmail = "sofia.nueva@miempresa360.com";
  const existingInv = await prisma.invitation.findFirst({
    where: { companyId: company1.id, email: pendingEmail, status: "PENDING" },
  });

  if (!existingInv) {
    const rawToken = "demo_invite_token_bloque2";
    const cryptoModule = await import("node:crypto");
    const tokenHash = cryptoModule.createHash("sha256").update(rawToken).digest("hex");

    await prisma.invitation.create({
      data: {
        companyId: company1.id,
        email: pendingEmail,
        role: "SELLER",
        tokenHash,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        invitedById: user.id,
      },
    });
    console.log(`✉️ Invitación pendiente de demo creada para ${pendingEmail}`);
  }

  // 5. Catálogo de Productos, Servicios e Inventario Inicial (Bloque 3: HU-06 y HU-07)
  async function seedCatalogForCompany(company, ownerId, catalogSpec) {
    const categoryMap = new Map();
    for (const catName of catalogSpec.categories) {
      let cat = await prisma.productCategory.findFirst({
        where: { companyId: company.id, name: catName },
      });
      if (!cat) {
        cat = await prisma.productCategory.create({
          data: { companyId: company.id, name: catName, isActive: true },
        });
      }
      categoryMap.set(catName, cat.id);
    }

    for (const item of catalogSpec.items) {
      const existing = await prisma.product.findUnique({
        where: { companyId_sku: { companyId: company.id, sku: item.sku } },
      });
      if (existing) continue;

      const isService = item.type === "SERVICE";
      const created = await prisma.product.create({
        data: {
          companyId: company.id,
          categoryId: categoryMap.get(item.category) || null,
          type: item.type,
          name: item.name,
          sku: item.sku,
          description: item.description,
          price: item.price,
          cost: item.cost,
          taxRate: 0.16,
          trackStock: !isService,
          currentStock: 0,
          minStock: isService ? 0 : item.minStock,
          isPublished: item.isPublished ?? true,
          isActive: true,
        },
      });

      // Cargar existencias iniciales mediante movimientos del kárdex para mantener invariante
      if (!isService && item.initialStock > 0) {
        await prisma.$transaction(async (tx) => {
          await tx.product.update({
            where: { id: created.id },
            data: { currentStock: item.initialStock },
          });
          await tx.inventoryMovement.create({
            data: {
              companyId: company.id,
              productId: created.id,
              userId: ownerId,
              type: "ENTRY",
              quantity: item.initialStock,
              resultingStock: item.initialStock,
              unitCost: item.cost,
              reason: "Inventario inicial de apertura",
              referenceType: "ENTRY",
            },
          });
          if (item.initialAdjustmentOut && item.initialAdjustmentOut > 0) {
            const afterStock = item.initialStock - item.initialAdjustmentOut;
            await tx.product.update({
              where: { id: created.id },
              data: { currentStock: afterStock },
            });
            await tx.inventoryMovement.create({
              data: {
                companyId: company.id,
                productId: created.id,
                userId: ownerId,
                type: "ADJUSTMENT_OUT",
                quantity: -item.initialAdjustmentOut,
                resultingStock: afterStock,
                reason: "Degustación interna de calidad",
                referenceType: "ADJUSTMENT",
              },
            });
          }
        });
      }
      console.log(`📦 [${company.name}] ${item.type === "SERVICE" ? "Servicio" : "Producto"} creado: ${item.name} (${item.sku})`);
    }
  }

  await seedCatalogForCompany(company1, user.id, {
    categories: ["Café de Especialidad", "Accesorios Barista", "Experiencias y Talleres"],
    items: [
      {
        type: "PRODUCT",
        category: "Café de Especialidad",
        name: "Café Origen Huila 340g",
        sku: "CAF-HUI-340",
        description: "Notas de panela, frutos rojos y cacao. Tueste medio.",
        price: 16.5,
        cost: 7.2,
        minStock: 10,
        initialStock: 35,
        initialAdjustmentOut: 2,
      },
      {
        type: "PRODUCT",
        category: "Café de Especialidad",
        name: "Blend Espresso Intenso 500g",
        sku: "CAF-ESP-500",
        description: "Cuerpo cremoso ideal para máquinas de espresso.",
        price: 21.0,
        cost: 9.5,
        minStock: 8,
        initialStock: 24,
      },
      {
        type: "PRODUCT",
        category: "Café de Especialidad",
        name: "Micro-Lote Geisha Lavado 250g",
        sku: "CAF-GEI-250",
        description: "Edición limitada con aroma floral a jazmín y bergamota.",
        price: 34.0,
        cost: 16.0,
        minStock: 5,
        initialStock: 3, // Alerta de stock bajo intencional para demo
      },
      {
        type: "PRODUCT",
        category: "Accesorios Barista",
        name: "Cafetera Chemex 6 Tazas",
        sku: "ACC-CHX-006",
        description: "Vidrio borosilicato con collar de madera natural.",
        price: 49.0,
        cost: 26.5,
        minStock: 4,
        initialStock: 4, // En límite mínimo -> alerta de stock bajo
      },
      {
        type: "SERVICE",
        category: "Experiencias y Talleres",
        name: "Cata Guiada de Cafés de Origen",
        sku: "SRV-CATA-01",
        description: "Sesión presencial de 90 minutos para 2 personas.",
        price: 45.0,
        cost: 12.0,
      },
    ],
  });

  await seedCatalogForCompany(company2, user.id, {
    categories: ["Sacos Mayoristas", "Servicios de Maquila", "Insumos de Empaque"],
    items: [
      {
        type: "PRODUCT",
        category: "Sacos Mayoristas",
        name: "Café Tostado Mayorista 5kg",
        sku: "TOS-MAY-5KG",
        description: "Tueste perfil cafetería en bolsa con válvula desgasificadora.",
        price: 115.0,
        cost: 62.0,
        minStock: 6,
        initialStock: 18,
      },
      {
        type: "PRODUCT",
        category: "Sacos Mayoristas",
        name: "Grano Verde Excelso 10kg",
        sku: "TOS-VER-10K",
        description: "Café pergamino trillado listo para curva de tueste.",
        price: 165.0,
        cost: 105.0,
        minStock: 5,
        initialStock: 4, // Alerta de stock bajo intencional
      },
      {
        type: "PRODUCT",
        category: "Insumos de Empaque",
        name: "Bolsa Kraft con Válvula x100",
        sku: "EMP-KRF-100",
        description: "Empaque reciclable 250g con cierre hermético.",
        price: 28.0,
        cost: 13.5,
        minStock: 10,
        initialStock: 30,
      },
      {
        type: "SERVICE",
        category: "Servicios de Maquila",
        name: "Servicio de Tueste por Lote (15kg)",
        sku: "SRV-MAQ-15K",
        description: "Perfilamiento de curva, tueste y control de colorimetría.",
        price: 85.0,
        cost: 28.0,
      },
    ],
  });

  // 6. Clientes ficticios de demostración (Bloque 4: HU-08 y HU-09)
  async function seedCustomersForCompany(company, customersList) {
    for (const c of customersList) {
      const normalizedEmail = c.email ? c.email.toLowerCase().trim() : null;
      const existing = normalizedEmail
        ? await prisma.customer.findUnique({
            where: { companyId_email: { companyId: company.id, email: normalizedEmail } },
          })
        : await prisma.customer.findFirst({
            where: { companyId: company.id, name: c.name },
          });
      if (existing) continue;

      await prisma.customer.create({
        data: {
          companyId: company.id,
          name: c.name,
          email: normalizedEmail,
          phone: c.phone || null,
          taxId: c.taxId || null,
          address: c.address || null,
          notes: c.notes || null,
          isActive: true,
        },
      });
      console.log(`👤 [${company.name}] Cliente creado: ${c.name}`);
    }
  }

  await seedCustomersForCompany(company1, [
    {
      name: "Sofía Herrera",
      email: "sofia.herrera@correo.com",
      phone: "+57 310 421 8890",
      taxId: "CC 1020304050",
      address: "Calle 85 # 14-22, Bogotá",
      notes: "Clienta frecuente, prefiere Café Origen Huila molido para Chemex.",
    },
    {
      name: "Estudio Creativo Nube SAS",
      email: "compras@estudionube.co",
      phone: "+57 601 742 1100",
      taxId: "NIT 901234567-8",
      address: "Carrera 11 # 93-40, Of. 402",
      notes: "Pedido quincenal de Blend Espresso para oficina.",
    },
    {
      name: "Julián Ospina",
      email: "julian.ospina@baristas.org",
      phone: "+57 315 602 3341",
      taxId: "CC 79854123",
      address: "Av. 19 # 108-15",
      notes: "Interesado en micro-lotes Geisha y catas guiadas.",
    },
  ]);

  await seedCustomersForCompany(company2, [
    {
      name: "Cafetería La Estación",
      email: "abastecimiento@laestacion.cafe",
      phone: "+57 300 812 9045",
      taxId: "NIT 900654321-4",
      address: "Calle 45 # 8-19, Chapinero",
      notes: "Compra semanal de 3 sacos mayoristas 5kg.",
    },
    {
      name: "Hotel Mirador Andino",
      email: "proveedores@miradorandino.com",
      phone: "+57 601 555 2080",
      taxId: "NIT 800112233-5",
      address: "Carrera 7 # 116-50",
      notes: "Servicio mensual de maquila de tueste y bolsas kraft.",
    },
    {
      name: "Bistró Verde Ltda.",
      email: "contacto@bistroverde.co",
      phone: "+57 318 940 7721",
      taxId: "NIT 901887766-1",
      address: "Zona G, Calle 70 # 5-32",
      notes: "Despacho preferente los martes en la mañana.",
    },
  ]);

  // 7. Cotizaciones ficticias de demostración (Bloque 6: HU-12) — idempotente, preserva ventas y stock
  async function seedQuotesForCompany(company, authorId, quotesSpec) {
    const existingCount = await prisma.quote.count({ where: { companyId: company.id } });
    if (existingCount > 0) {
      console.log(`📄 [${company.name}] Ya existen ${existingCount} cotización(es); se preservan sin cambios.`);
      return;
    }

    let counter = company.quoteCounter || 0;
    for (const spec of quotesSpec) {
      const customer = await prisma.customer.findFirst({
        where: { companyId: company.id, email: spec.customerEmail.toLowerCase() },
      });
      if (!customer) continue;

      const itemsData = [];
      let subtotal = 0;
      let discountTotal = 0;
      let taxBaseTotal = 0;
      let taxTotal = 0;
      let total = 0;

      for (const line of spec.items) {
        const prod = await prisma.product.findUnique({
          where: { companyId_sku: { companyId: company.id, sku: line.sku } },
        });
        if (!prod) continue;
        const unitPrice = Number(prod.price);
        const gross = Math.round(unitPrice * line.quantity * 100) / 100;
        const discPct = line.discountPercent || 0;
        const discAmt = Math.round(gross * (discPct / 100) * 100) / 100;
        const net = Math.round((gross - discAmt) * 100) / 100;
        const rate = Number(prod.taxRate) || 0.16;
        const base = Math.round((net / (1 + rate)) * 100) / 100;
        const tax = Math.round((net - base) * 100) / 100;

        subtotal += gross;
        discountTotal += discAmt;
        taxBaseTotal += base;
        taxTotal += tax;
        total += net;

        itemsData.push({
          productId: prod.id,
          productName: prod.name,
          productSku: prod.sku,
          productType: prod.type,
          quantity: line.quantity,
          unitPrice,
          taxRate: rate,
          discountType: "PERCENT",
          discountValue: discPct,
          discountAmount: discAmt,
          grossTotal: gross,
          netTotal: net,
          taxBase: base,
          taxAmount: tax,
        });
      }

      if (itemsData.length === 0) continue;

      counter += 1;
      const quoteNumber = `COT-${String(counter).padStart(6, "0")}`;
      const validUntil = new Date();
      validUntil.setDate(validUntil.getDate() + (spec.validDays ?? 15));
      validUntil.setHours(23, 59, 59, 999);

      await prisma.quote.create({
        data: {
          companyId: company.id,
          customerId: customer.id,
          userId: authorId,
          quoteNumber,
          status: spec.status,
          validUntil,
          notes: spec.notes,
          subtotal: Math.round(subtotal * 100) / 100,
          discountTotal: Math.round(discountTotal * 100) / 100,
          globalDiscountType: "PERCENT",
          globalDiscountValue: 0,
          taxBaseTotal: Math.round(taxBaseTotal * 100) / 100,
          taxTotal: Math.round(taxTotal * 100) / 100,
          total: Math.round(total * 100) / 100,
          items: { create: itemsData },
        },
      });
      console.log(`📄 [${company.name}] Cotización creada: ${quoteNumber} (${spec.status}) para ${customer.name}`);
    }

    await prisma.company.update({
      where: { id: company.id },
      data: { quoteCounter: counter },
    });
  }

  await seedQuotesForCompany(company1, user.id, [
    {
      customerEmail: "compras@estudionube.co",
      status: "ACCEPTED",
      validDays: 15,
      notes: "Abastecimiento mensual de oficina con 5% de descuento por volumen y taller de inducción.",
      items: [
        { sku: "CAF-ESP-500", quantity: 4, discountPercent: 5 },
        { sku: "SRV-CATA-01", quantity: 1, discountPercent: 0 },
      ],
    },
    {
      customerEmail: "sofia.herrera@correo.com",
      status: "SENT",
      validDays: 12,
      notes: "Combo hogar Chemex + Café Origen Huila recién tostado. Entrega en 24h.",
      items: [
        { sku: "CAF-HUI-340", quantity: 2, discountPercent: 0 },
        { sku: "ACC-CHX-006", quantity: 1, discountPercent: 5 },
      ],
    },
    {
      customerEmail: "julian.ospina@baristas.org",
      status: "DRAFT",
      validDays: 10,
      notes: "Propuesta preliminar de degustación privada con Micro-Lote Geisha.",
      items: [
        { sku: "CAF-GEI-250", quantity: 1, discountPercent: 0 },
        { sku: "SRV-CATA-01", quantity: 1, discountPercent: 0 },
      ],
    },
  ]);

  await seedQuotesForCompany(company2, user.id, [
    {
      customerEmail: "abastecimiento@laestacion.cafe",
      status: "ACCEPTED",
      validDays: 20,
      notes: "Suministro mayorista semanal con empaques kraft reciclables incluidos.",
      items: [
        { sku: "TOS-MAY-5KG", quantity: 3, discountPercent: 5 },
        { sku: "EMP-KRF-100", quantity: 2, discountPercent: 0 },
      ],
    },
    {
      customerEmail: "proveedores@miradorandino.com",
      status: "SENT",
      validDays: 15,
      notes: "Servicio de tueste por lote con control colorimétrico y empaque personalizado.",
      items: [
        { sku: "SRV-MAQ-15K", quantity: 1, discountPercent: 0 },
        { sku: "EMP-KRF-100", quantity: 3, discountPercent: 5 },
      ],
    },
  ]);

  // 8. Categorías y movimientos financieros ficticios (Bloque 7: HU-13 y HU-14) — idempotente
  async function seedFinanceForCompany(company, authorId, manualTxSpec) {
    const defaultCats = [
      { name: "Ventas", type: "INCOME", nature: "OPERATING", isSystem: true },
      { name: "Otros ingresos", type: "INCOME", nature: "OTHER", isSystem: false },
      { name: "Alquiler y servicios", type: "EXPENSE", nature: "OPERATING", isSystem: false },
      { name: "Nómina y personal", type: "EXPENSE", nature: "OPERATING", isSystem: false },
      { name: "Marketing y publicidad", type: "EXPENSE", nature: "OPERATING", isSystem: false },
      { name: "Compra de inventario", type: "EXPENSE", nature: "INVENTORY_PURCHASE", isSystem: false },
      { name: "Otros gastos", type: "EXPENSE", nature: "OTHER", isSystem: false },
    ];

    const catByKey = new Map();
    for (const def of defaultCats) {
      let cat = await prisma.financialCategory.findFirst({
        where: { companyId: company.id, type: def.type, name: def.name },
      });
      if (!cat) {
        cat = await prisma.financialCategory.create({
          data: {
            companyId: company.id,
            name: def.name,
            type: def.type,
            nature: def.nature,
            isSystem: def.isSystem,
          },
        });
      }
      catByKey.set(`${def.type}:${def.name}`, cat);
    }

    const existingManual = await prisma.financialTransaction.count({
      where: { companyId: company.id, origin: "MANUAL" },
    });
    if (existingManual > 0) {
      console.log(`💰 [${company.name}] Ya existen ${existingManual} movimiento(s) manual(es); se preservan sin cambios.`);
      return;
    }

    for (const spec of manualTxSpec) {
      const cat = catByKey.get(`${spec.type}:${spec.categoryName}`);
      if (!cat) continue;
      const dt = new Date();
      dt.setDate(dt.getDate() - (spec.daysAgo || 0));
      dt.setHours(11, 30, 0, 0);

      await prisma.financialTransaction.create({
        data: {
          companyId: company.id,
          categoryId: cat.id,
          userId: authorId,
          type: spec.type,
          origin: "MANUAL",
          amount: spec.amount,
          description: spec.description,
          occurredAt: dt,
        },
      });
      console.log(`💰 [${company.name}] Movimiento manual creado: ${spec.type} $${spec.amount} (${spec.categoryName})`);
    }
  }

  await seedFinanceForCompany(company1, user.id, [
    {
      type: "EXPENSE",
      categoryName: "Alquiler y servicios",
      amount: 220.0,
      description: "Arriendo y servicios públicos del punto de venta",
      daysAgo: 5,
    },
    {
      type: "EXPENSE",
      categoryName: "Marketing y publicidad",
      amount: 65.0,
      description: "Campaña digital de lanzamientos de origen",
      daysAgo: 3,
    },
    {
      type: "EXPENSE",
      categoryName: "Compra de inventario",
      amount: 185.0,
      description: "Reposición de micro-lote Huila y filtros Chemex",
      daysAgo: 2,
    },
    {
      type: "INCOME",
      categoryName: "Otros ingresos",
      amount: 50.0,
      description: "Participación en feria local de barismo",
      daysAgo: 1,
    },
  ]);

  await seedFinanceForCompany(company2, user.id, [
    {
      type: "EXPENSE",
      categoryName: "Alquiler y servicios",
      amount: 310.0,
      description: "Energía eléctrica y gas para tostadora industrial",
      daysAgo: 4,
    },
    {
      type: "EXPENSE",
      categoryName: "Compra de inventario",
      amount: 420.0,
      description: "Compra de café verde excelso a cooperativa",
      daysAgo: 3,
    },
    {
      type: "EXPENSE",
      categoryName: "Nómina y personal",
      amount: 240.0,
      description: "Apoyo logístico y empaque de sacos mayoristas",
      daysAgo: 2,
    },
    {
      type: "INCOME",
      categoryName: "Otros ingresos",
      amount: 120.0,
      description: "Asesoría técnica en calibración de molinos",
      daysAgo: 1,
    },
  ]);

  // 9. Preparar catálogos digitales públicos de demostración (Bloque 8: HU-15) — idempotente
  const catalogMessages = [
    {
      company: company1,
      defaultMessage: "Café de especialidad recién tostado y accesorios barista · Compra local y asesoría personalizada.",
    },
    {
      company: company2,
      defaultMessage: "Tostaduría mayorista, sacos de origen y servicios de maquila para cafeterías y hoteles.",
    },
  ];
  for (const entry of catalogMessages) {
    const fresh = await prisma.company.findUnique({ where: { id: entry.company.id } });
    if (fresh && (!fresh.isCatalogActive || !fresh.catalogMessage)) {
      await prisma.company.update({
        where: { id: entry.company.id },
        data: {
          isCatalogActive: true,
          catalogMessage: fresh.catalogMessage || entry.defaultMessage,
        },
      });
      console.log(`🌐 [${fresh.name}] Catálogo público listo en /c/${fresh.slug}`);
    } else if (fresh) {
      console.log(`🌐 [${fresh.name}] Catálogo público ya configurado en /c/${fresh.slug}; se preserva sin cambios.`);
    }
  }

  // 10. Sembrar pedidos online ficticios de demostración (Bloque 9: HU-16 y HU-17) — idempotente
  async function seedOnlineOrdersForCompany(company, orderSpecs) {
    const existingOrders = await prisma.onlineOrder.count({ where: { companyId: company.id } });
    if (existingOrders > 0) {
      console.log(`🛒 [${company.name}] Ya existen ${existingOrders} pedido(s) online; se preservan sin cambios.`);
      return;
    }

    const activeProducts = await prisma.product.findMany({
      where: { companyId: company.id, isActive: true, isPublished: true, currentStock: { gt: 2 } },
      orderBy: { name: "asc" },
      take: 3,
    });
    if (activeProducts.length === 0) return;

    for (let idx = 0; idx < orderSpecs.length; idx++) {
      const spec = orderSpecs[idx];
      const prod = activeProducts[idx % activeProducts.length];
      const qty = spec.quantity || 1;
      const unitPrice = Number(prod.price);
      const taxRate = Number(prod.taxRate || 0);
      const netTotal = Math.round(unitPrice * qty * 100) / 100;
      const taxBase =
        taxRate > 0 ? Math.round((netTotal / (1 + taxRate / 100)) * 100) / 100 : netTotal;
      const taxAmount = Math.round((netTotal - taxBase) * 100) / 100;

      // Vincular o crear cliente con origen ONLINE
      let customer = await prisma.customer.findFirst({
        where: { companyId: company.id, email: spec.customerEmail },
      });
      if (!customer) {
        customer = await prisma.customer.create({
          data: {
            companyId: company.id,
            name: spec.customerName,
            phone: spec.customerPhone,
            email: spec.customerEmail,
            source: "ONLINE",
            notes: "Cliente registrado desde el catálogo digital público",
          },
        });
      }

      const updatedCompany = await prisma.company.update({
        where: { id: company.id },
        data: { orderCounter: { increment: 1 } },
        select: { orderCounter: true },
      });
      const orderNumber = `PED-${String(updatedCompany.orderCounter).padStart(6, "0")}`;
      const trackingToken = randomBytes(24).toString("hex");

      const created = await prisma.onlineOrder.create({
        data: {
          companyId: company.id,
          customerId: customer.id,
          orderNumber,
          trackingToken,
          status: spec.status,
          deliveryType: spec.deliveryType,
          customerName: spec.customerName,
          customerPhone: spec.customerPhone,
          customerEmail: spec.customerEmail,
          deliveryAddress: spec.deliveryAddress || null,
          notes: spec.notes || null,
          privacyAccepted: true,
          paymentMode: spec.paymentMode,
          paymentStatus: spec.paymentStatus,
          paymentProvider: spec.paymentMode === "ONLINE" ? "SIMULATED" : null,
          paymentSessionId:
            spec.paymentMode === "ONLINE"
              ? `cs_sim_demo_${randomBytes(6).toString("hex")}`
              : null,
          paymentReference:
            spec.paymentStatus === "PAID"
              ? `sim_pay_demo_${randomBytes(5).toString("hex")}`
              : null,
          paidAt: spec.paymentStatus === "PAID" ? new Date() : null,
          subtotal: netTotal,
          taxBaseTotal: taxBase,
          taxTotal: taxAmount,
          total: netTotal,
          items: {
            create: [
              {
                productId: prod.id,
                productName: prod.name,
                productSku: prod.sku,
                productType: prod.type,
                quantity: qty,
                unitPrice,
                taxRate,
                taxBase,
                taxAmount,
                netTotal,
              },
            ],
          },
        },
      });
      console.log(
        `🛒 [${company.name}] Pedido online demo creado: ${created.orderNumber} (${created.status} / ${created.paymentStatus})`
      );
    }
  }

  await seedOnlineOrdersForCompany(company1, [
    {
      customerName: "Valeria Mendoza",
      customerPhone: "+57 312 456 7890",
      customerEmail: "valeria.online@correo.com",
      deliveryType: "PICKUP",
      notes: "Molido fino para cafetera moka italiana",
      paymentMode: "ON_DELIVERY",
      paymentStatus: "PENDING",
      status: "RECEIVED",
      quantity: 2,
    },
    {
      customerName: "Sebastián Paredes",
      customerPhone: "+57 315 889 1122",
      customerEmail: "sebastian.online@correo.com",
      deliveryType: "DELIVERY",
      deliveryAddress: "Carrera 15 #82-40, Apto 502",
      notes: "Entregar en portería antes de las 5:00 p. m.",
      paymentMode: "ONLINE",
      paymentStatus: "PAID",
      status: "CONFIRMED",
      quantity: 1,
    },
  ]);

  await seedOnlineOrdersForCompany(company2, [
    {
      customerName: "Cafetería El Mirador",
      customerPhone: "+57 304 771 2233",
      customerEmail: "compras@elmiradorcafe.com",
      deliveryType: "DELIVERY",
      deliveryAddress: "Zona Rosa, Calle 85 #12-30",
      notes: "Tueste medio, factura interna a nombre de El Mirador",
      paymentMode: "ON_DELIVERY",
      paymentStatus: "PENDING",
      status: "RECEIVED",
      quantity: 2,
    },
  ]);

  console.log("\n✨ Credenciales de demostración listas:");
  console.log(`   - Propietario: ${demoEmail} / ${demoPassword}`);
  console.log(`   - Administradora: elena.admin@miempresa360.com / ${demoPassword}`);
  console.log(`   - Vendedor: lucas.ventas@miempresa360.com / ${demoPassword}`);
  console.log(`   - Almacén: marcos.almacen@miempresa360.com / ${demoPassword}`);
  console.log(`   - Empresas: ${company1.name} y ${company2.name}`);
}

main()
  .catch((e) => {
    console.error("Error al sembrar datos de demo:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
