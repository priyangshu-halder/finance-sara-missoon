import { prisma } from "../src/lib/db/prisma";
import { saveCustomerApplicationForm } from "../src/lib/storage/storage-provider";
import { Decimal } from "decimal.js";

// Helper to produce a small valid JPEG data URI
function createDummyJpegDataUri(colorHex: string, label: string): string {
  // A compact 1x1 valid JPEG image data URI that satisfies mime-type regex checks
  // Base JPEG header with standard SOI, DQT, SOF0, DHT, SOS, EOI
  const minimalJpegBase64 =
    "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";
  return `data:image/jpeg;base64,${minimalJpegBase64}`;
}

// Sample minimal 1-page PDF buffer for application form
function createSampleApplicationFormPdf(customerCode: string, customerName: string): Buffer {
  const content = `%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>
endobj
4 0 obj
<< /Length 145 >>
stream
BT
/F1 18 Tf
50 720 Td
(RAYHAN MICROFINANCE OPERATIONS) Tj
/F1 12 Tf
0 -30 Td
(Official Customer Loan Application & KYC Dossier) Tj
0 -20 Td
(Customer Code: ${customerCode} - Name: ${customerName}) Tj
0 -20 Td
(Status: Verified & Approved) Tj
ET
endstream
endobj
5 0 obj
<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>
endobj
xref
0 6
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000224 00000 n 
0000000420 00000 n 
trailer
<< /Size 6 /Root 1 0 R >>
startxref
489
%%EOF`;
  return Buffer.from(content, "utf-8");
}

async function seedDummyCustomers() {
  console.log("🌱 Starting dummy data seeding for testing...");

  // 1. Get Organization
  const org = await prisma.organization.findFirst({
    where: { code: "RAYHAN-MFI" },
  });
  if (!org) {
    throw new Error("Organization RAYHAN-MFI not found. Run db:seed first.");
  }
  console.log(`✓ Using Organization: ${org.name} (${org.id})`);

  // 2. Get Branch
  const mainBranch = await prisma.branch.findFirst({
    where: { organizationId: org.id, code: "MAIN-001" },
  });
  if (!mainBranch) {
    throw new Error("Branch MAIN-001 not found.");
  }
  console.log(`✓ Using Branch: ${mainBranch.name} (${mainBranch.id})`);

  // 3. Get Admin User for audit / maker / checker
  const adminUser = await prisma.user.findFirst({
    where: { organizationId: org.id, username: "admin" },
  });
  if (!adminUser) {
    throw new Error("Admin user not found.");
  }

  // 4. Get Master Catalogs for Community and Education
  const hinduCommunity = await prisma.masterCatalogItem.findFirst({
    where: { organizationId: org.id, category: "COMMUNITY_RELIGION", code: "HINDU" },
  });
  const muslimCommunity = await prisma.masterCatalogItem.findFirst({
    where: { organizationId: org.id, category: "COMMUNITY_RELIGION", code: "MUSLIM" },
  });
  const christianCommunity = await prisma.masterCatalogItem.findFirst({
    where: { organizationId: org.id, category: "COMMUNITY_RELIGION", code: "CHRISTIAN" },
  });

  const higherSecondaryEducation = await prisma.masterCatalogItem.findFirst({
    where: { organizationId: org.id, category: "EDUCATION_LITERACY", code: "HIGHER_SECONDARY" },
  });
  const secondaryEducation = await prisma.masterCatalogItem.findFirst({
    where: { organizationId: org.id, category: "EDUCATION_LITERACY", code: "SECONDARY" },
  });
  const graduateEducation = await prisma.masterCatalogItem.findFirst({
    where: { organizationId: org.id, category: "EDUCATION_LITERACY", code: "GRADUATE" },
  });

  // 5. Ensure 3 Groups with Branch Linkage
  const group1 = await prisma.group.upsert({
    where: {
      organizationId_code: {
        organizationId: org.id,
        code: "GRP-0001",
      },
    },
    update: {
      branchId: mainBranch.id,
      meetingDay: "MONDAY",
      name: "Golap Self Help Group",
      status: "ACTIVE",
    },
    create: {
      organizationId: org.id,
      branchId: mainBranch.id,
      code: "GRP-0001",
      name: "Golap Self Help Group",
      meetingDay: "MONDAY",
      status: "ACTIVE",
    },
  });

  const group2 = await prisma.group.upsert({
    where: {
      organizationId_code: {
        organizationId: org.id,
        code: "GRP-8682",
      },
    },
    update: {
      branchId: mainBranch.id,
      meetingDay: "TUESDAY",
      name: "Jaba Women's Group",
      status: "ACTIVE",
    },
    create: {
      organizationId: org.id,
      branchId: mainBranch.id,
      code: "GRP-8682",
      name: "Jaba Women's Group",
      meetingDay: "TUESDAY",
      status: "ACTIVE",
    },
  });

  const group3 = await prisma.group.upsert({
    where: {
      organizationId_code: {
        organizationId: org.id,
        code: "S-1",
      },
    },
    update: {
      branchId: mainBranch.id,
      meetingDay: "FRIDAY",
      name: "Tuktuki Mahila Samiti",
      status: "ACTIVE",
    },
    create: {
      organizationId: org.id,
      branchId: mainBranch.id,
      code: "S-1",
      name: "Tuktuki Mahila Samiti",
      meetingDay: "FRIDAY",
      status: "ACTIVE",
    },
  });
  console.log(`✓ 3 Groups ready: ${group1.name}, ${group2.name}, ${group3.name}`);

  // Also make sure any existing customers have branchId set
  await prisma.customer.updateMany({
    where: { organizationId: org.id, branchId: null },
    data: { branchId: mainBranch.id },
  });

  // 6. Enter Dummy Customers with EVERY SINGLE FIELD POPULATED
  const dummyCustomersData = [
    // Group 1: Golap
    {
      customerCode: "CUST-100201",
      fullName: "Ruma Das",
      guardianName: "Subrata Das",
      phone: "9831123401",
      email: "ruma.das@kolkata-mfi.test",
      gender: "FEMALE",
      dateOfBirth: new Date("1989-07-14T00:00:00.000Z"),
      aadhaarNumber: "782344551101",
      panNumber: "RDASP1101K",
      occupation: "Dairy Farming & Milk Supply",
      primaryOccupation: "Dairy Farming & Livestock",
      residentialAddress: "Holding 42, Ward 5, Golap Pally, Barasat, North 24 Parganas 700124",
      nomineeName: "Subrata Das (Spouse)",
      guarantorName: "Tapan Kumar Das",
      maritalStatus: "MARRIED",
      familyMembers: 4,
      annualIncome: new Decimal("280000.0000"),
      communityId: hinduCommunity?.id ?? null,
      educationId: higherSecondaryEducation?.id ?? null,
      groupId: group1.id,
      groupRole: "LEADER",
    },
    {
      customerCode: "CUST-100202",
      fullName: "Amina Khatun",
      guardianName: "Mohammad Rafiq",
      phone: "9831123402",
      email: "amina.khatun@kolkata-mfi.test",
      gender: "FEMALE",
      dateOfBirth: new Date("1992-11-22T00:00:00.000Z"),
      aadhaarNumber: "782344551102",
      panNumber: "AKHTP1102L",
      occupation: "Apparel Stitching & Boutique",
      primaryOccupation: "Tailoring & Garments Retail",
      residentialAddress: "Vill: Kazipara, PO: Barasat, Dist: North 24 Parganas, PIN 700124",
      nomineeName: "Mohammad Rafiq (Spouse)",
      guarantorName: "Sultan Ahmed",
      maritalStatus: "MARRIED",
      familyMembers: 5,
      annualIncome: new Decimal("320000.0000"),
      communityId: muslimCommunity?.id ?? null,
      educationId: graduateEducation?.id ?? null,
      groupId: group1.id,
      groupRole: "MEMBER",
    },

    // Group 2: Jaba
    {
      customerCode: "CUST-100203",
      fullName: "Priyanka Mondal",
      guardianName: "Bishwanath Mondal",
      phone: "9831123403",
      email: "priyanka.mondal@kolkata-mfi.test",
      gender: "FEMALE",
      dateOfBirth: new Date("1995-03-10T00:00:00.000Z"),
      aadhaarNumber: "782344551103",
      panNumber: "PMNDP1103M",
      occupation: "Handicrafts & Jute Bag Making",
      primaryOccupation: "Cottage Industry & Artisan",
      residentialAddress: "Station Road, Jaba Para, Habra, North 24 Parganas 743263",
      nomineeName: "Bishwanath Mondal (Spouse)",
      guarantorName: "Sanjoy Ghosh",
      maritalStatus: "MARRIED",
      familyMembers: 3,
      annualIncome: new Decimal("240000.0000"),
      communityId: hinduCommunity?.id ?? null,
      educationId: secondaryEducation?.id ?? null,
      groupId: group2.id,
      groupRole: "SECRETARY",
    },
    {
      customerCode: "CUST-100204",
      fullName: "Mary D'Souza",
      guardianName: "Joseph D'Souza",
      phone: "9831123404",
      email: "mary.dsouza@kolkata-mfi.test",
      gender: "FEMALE",
      dateOfBirth: new Date("1986-09-05T00:00:00.000Z"),
      aadhaarNumber: "782344551104",
      panNumber: "MDSZP1104N",
      occupation: "Confectionery & Bakery",
      primaryOccupation: "Home Bakery & Catering",
      residentialAddress: "Church Lane, Ward 9, Barrackpore, Kolkata 700120",
      nomineeName: "David D'Souza (Son)",
      guarantorName: "Anthony Gomes",
      maritalStatus: "WIDOWED",
      familyMembers: 2,
      annualIncome: new Decimal("360000.0000"),
      communityId: christianCommunity?.id ?? null,
      educationId: graduateEducation?.id ?? null,
      groupId: group2.id,
      groupRole: "MEMBER",
    },

    // Group 3: Tuktuki
    {
      customerCode: "CUST-100205",
      fullName: "Kalyani Sen",
      guardianName: "Debasis Sen",
      phone: "9831123405",
      email: "kalyani.sen@kolkata-mfi.test",
      gender: "FEMALE",
      dateOfBirth: new Date("1984-12-18T00:00:00.000Z"),
      aadhaarNumber: "782344551105",
      panNumber: "KSENP1105P",
      occupation: "Grocery & Department Store",
      primaryOccupation: "Retail Grocery Trade",
      residentialAddress: "Main Market, Tuktuki Village, Madhyamgram, Kolkata 700129",
      nomineeName: "Debasis Sen (Spouse)",
      guarantorName: "Pranab Mukherjee",
      maritalStatus: "MARRIED",
      familyMembers: 4,
      annualIncome: new Decimal("420000.0000"),
      communityId: hinduCommunity?.id ?? null,
      educationId: higherSecondaryEducation?.id ?? null,
      groupId: group3.id,
      groupRole: "LEADER",
    },
    {
      customerCode: "CUST-100206",
      fullName: "Sabina Yasmin",
      guardianName: "Abdul Karim",
      phone: "9831123406",
      email: "sabina.yasmin@kolkata-mfi.test",
      gender: "FEMALE",
      dateOfBirth: new Date("1996-05-30T00:00:00.000Z"),
      aadhaarNumber: "782344551106",
      panNumber: "SYASP1106R",
      occupation: "Poultry Farming & Hatchery",
      primaryOccupation: "Broiler Farming & Egg Wholesale",
      residentialAddress: "Kutir Para, Tuktuki Gram, Madhyamgram, Kolkata 700129",
      nomineeName: "Abdul Karim (Spouse)",
      guarantorName: "Ziaur Rahman",
      maritalStatus: "MARRIED",
      familyMembers: 4,
      annualIncome: new Decimal("310000.0000"),
      communityId: muslimCommunity?.id ?? null,
      educationId: secondaryEducation?.id ?? null,
      groupId: group3.id,
      groupRole: "MEMBER",
    },
  ];

  const createdCustomers: any[] = [];

  for (const c of dummyCustomersData) {
    const passportPhoto = createDummyJpegDataUri("#2563eb", c.customerCode);
    const aadhaarFrontDoc = createDummyJpegDataUri("#0284c7", `${c.customerCode}-AADHAAR-F`);
    const aadhaarBackDoc = createDummyJpegDataUri("#0284c7", `${c.customerCode}-AADHAAR-B`);
    const panPhoto = createDummyJpegDataUri("#4f46e5", `${c.customerCode}-PAN`);

    const customer = await prisma.customer.upsert({
      where: {
        organizationId_customerCode: {
          organizationId: org.id,
          customerCode: c.customerCode,
        },
      },
      update: {
        fullName: c.fullName,
        guardianName: c.guardianName,
        phone: c.phone,
        email: c.email,
        branchId: mainBranch.id,
        groupId: c.groupId,
        status: "ACTIVE",
        gender: c.gender,
        dateOfBirth: c.dateOfBirth,
        aadhaarNumber: c.aadhaarNumber,
        panNumber: c.panNumber,
        occupation: c.occupation,
        primaryOccupation: c.primaryOccupation,
        residentialAddress: c.residentialAddress,
        nomineeName: c.nomineeName,
        guarantorName: c.guarantorName,
        maritalStatus: c.maritalStatus,
        familyMembers: c.familyMembers,
        annualIncome: c.annualIncome,
        communityId: c.communityId,
        educationId: c.educationId,
        passportPhoto,
        aadhaarFrontDoc,
        aadhaarBackDoc,
        panPhoto,
      },
      create: {
        organizationId: org.id,
        branchId: mainBranch.id,
        groupId: c.groupId,
        customerCode: c.customerCode,
        fullName: c.fullName,
        guardianName: c.guardianName,
        phone: c.phone,
        email: c.email,
        status: "ACTIVE",
        gender: c.gender,
        dateOfBirth: c.dateOfBirth,
        aadhaarNumber: c.aadhaarNumber,
        panNumber: c.panNumber,
        occupation: c.occupation,
        primaryOccupation: c.primaryOccupation,
        residentialAddress: c.residentialAddress,
        nomineeName: c.nomineeName,
        guarantorName: c.guarantorName,
        maritalStatus: c.maritalStatus,
        familyMembers: c.familyMembers,
        annualIncome: c.annualIncome,
        communityId: c.communityId,
        educationId: c.educationId,
        passportPhoto,
        aadhaarFrontDoc,
        aadhaarBackDoc,
        panPhoto,
      },
    });

    createdCustomers.push(customer);

    // Link in CustomerGroup
    await prisma.customerGroup.upsert({
      where: {
        organizationId_customerId_groupId: {
          organizationId: org.id,
          customerId: customer.id,
          groupId: c.groupId,
        },
      },
      update: {
        role: c.groupRole,
        status: "ACTIVE",
      },
      create: {
        organizationId: org.id,
        customerId: customer.id,
        groupId: c.groupId,
        role: c.groupRole,
        status: "ACTIVE",
      },
    });

    // Save actual Application Form PDF document and create CustomerDocument record
    const existingDoc = await prisma.customerDocument.findFirst({
      where: {
        organizationId: org.id,
        customerId: customer.id,
        documentType: "APPLICATION_FORM",
      },
    });

    if (!existingDoc) {
      const pdfBuffer = createSampleApplicationFormPdf(customer.customerCode, customer.fullName);
      const stored = await saveCustomerApplicationForm(org.id, customer.id, {
        fileName: `${customer.customerCode}_application_form.pdf`,
        mimeType: "application/pdf",
        buffer: pdfBuffer,
      });

      await prisma.customerDocument.create({
        data: {
          organizationId: org.id,
          customerId: customer.id,
          documentType: "APPLICATION_FORM",
          fileName: stored.fileName,
          storagePath: stored.storagePath,
          mimeType: stored.mimeType,
          fileSize: stored.fileSize,
        },
      });
    }

    console.log(`✓ Seeded full customer: ${customer.customerCode} - ${customer.fullName} (${c.groupRole})`);
  }

  // 7. Loan Scheme
  const scheme = await prisma.loanScheme.findFirst({
    where: { organizationId: org.id, status: "PUBLISHED" },
    include: { versions: { orderBy: { versionNumber: "desc" } } },
  });
  if (!scheme) {
    throw new Error("No published loan scheme found. Ensure SCH-3302 is published.");
  }
  console.log(`✓ Using Loan Scheme: ${scheme.name} (${scheme.code})`);

  // 8. Approve Existing Submitted Application if pending
  const pendingExistingApp = await prisma.loanApplication.findFirst({
    where: { organizationId: org.id, status: "SUBMITTED" },
  });
  if (pendingExistingApp) {
    await prisma.loanApplication.update({
      where: { id: pendingExistingApp.id },
      data: {
        status: "APPROVED",
        approvalReason: "Creditworthiness assessed and approved by credit committee.",
        approvedAt: new Date(),
        approvedById: adminUser.id,
      },
    });
    console.log(`✓ Approved existing submitted loan application: ${pendingExistingApp.id}`);
  }

  // 9. Create and Approve Loans for Dummy Customers
  // Loan 1 for Ruma Das (Golap)
  const ruma = createdCustomers[0];
  const existingApp1 = await prisma.loanApplication.findFirst({
    where: { organizationId: org.id, customerId: ruma.id },
  });
  if (!existingApp1) {
    const app1 = await prisma.loanApplication.create({
      data: {
        organizationId: org.id,
        customerId: ruma.id,
        schemeId: scheme.id,
        requestedPrincipal: "50000.0000",
        requestedTermMonths: 12,
        totalRepaymentAmount: "54000.0000",
        purpose: "Dairy business expansion and high-yield milch cow purchase",
        businessPurpose: "Expansion of dairy unit to meet daily cooperative quota in Barasat",
        status: "APPROVED",
        approvalReason: "Group co-guarantee validated and field cash flow verified.",
        submittedAt: new Date(Date.now() - 4 * 86400000),
        approvedAt: new Date(Date.now() - 2 * 86400000),
        createdById: adminUser.id,
        submittedById: adminUser.id,
        approvedById: adminUser.id,
      },
    });
    console.log(`✓ Created APPROVED loan application for ${ruma.fullName} (${app1.id})`);
  }

  // Loan 2 for Priyanka Mondal (Jaba)
  const priyanka = createdCustomers[2];
  const existingApp2 = await prisma.loanApplication.findFirst({
    where: { organizationId: org.id, customerId: priyanka.id },
  });
  if (!existingApp2) {
    const app2 = await prisma.loanApplication.create({
      data: {
        organizationId: org.id,
        customerId: priyanka.id,
        schemeId: scheme.id,
        requestedPrincipal: "50000.0000",
        requestedTermMonths: 12,
        totalRepaymentAmount: "54000.0000",
        purpose: "Jute handicraft manufacturing equipment and raw jute procurement",
        businessPurpose: "Procurement of specialized sewing loom and wholesale raw jute fibers for festive exhibition",
        status: "APPROVED",
        approvalReason: "Approved with full member guarantee in Jaba Women's Group.",
        submittedAt: new Date(Date.now() - 3 * 86400000),
        approvedAt: new Date(Date.now() - 1 * 86400000),
        createdById: adminUser.id,
        submittedById: adminUser.id,
        approvedById: adminUser.id,
      },
    });
    console.log(`✓ Created APPROVED loan application for ${priyanka.fullName} (${app2.id})`);
  }

  // Loan 3 for Kalyani Sen (Tuktuki)
  const kalyani = createdCustomers[4];
  const existingApp3 = await prisma.loanApplication.findFirst({
    where: { organizationId: org.id, customerId: kalyani.id },
  });
  if (!existingApp3) {
    const app3 = await prisma.loanApplication.create({
      data: {
        organizationId: org.id,
        customerId: kalyani.id,
        schemeId: scheme.id,
        requestedPrincipal: "50000.0000",
        requestedTermMonths: 12,
        totalRepaymentAmount: "54000.0000",
        purpose: "Departmental grocery store inventory and display rack expansion",
        businessPurpose: "Expansion of inventory with bulk procurement of staples and FMCG items",
        status: "APPROVED",
        approvalReason: "High monthly store turnover, verified trade license and clean credit history.",
        submittedAt: new Date(Date.now() - 2 * 86400000),
        approvedAt: new Date(),
        createdById: adminUser.id,
        submittedById: adminUser.id,
        approvedById: adminUser.id,
      },
    });
    console.log(`✓ Created APPROVED loan application for ${kalyani.fullName} (${app3.id})`);
  }

  console.log("\n✨ Seeding completed successfully!");
}

seedDummyCustomers()
  .catch((e) => {
    console.error("❌ Seeding failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
