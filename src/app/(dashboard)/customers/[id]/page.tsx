import React from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getCurrentUser, hasPermission } from "@/lib/permissions/auth-guard";
import { getCustomerById } from "@/modules/customers/customer-service";
import { CustomerDocumentsGallery, type UnifiedCustomerDoc } from "./CustomerDocumentsGallery";
import {
  ArrowLeft,
  Edit,
  User,
  ShieldCheck,
  Landmark,
  FileText,
  Users,
  CreditCard,
  Building,
  CheckCircle2,
  Clock,
  AlertCircle,
  Calendar,
  Phone,
  Mail,
  Home,
  Briefcase,
  IndianRupee,
  GraduationCap,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";

interface Props {
  params: { id: string } | Promise<{ id: string }>;
}

export default async function CustomerDetailPage({ params }: Props) {
  const user = await getCurrentUser();
  if (!user) return null;

  const { id } = await Promise.resolve(params);

  let customer;
  try {
    customer = await getCustomerById(user, id);
  } catch {
    notFound();
  }

  const primaryGroup = customer.group || customer.customerGroups?.[0]?.group;
  const isKycVerified = Boolean(customer.aadhaarNumber);
  const applicationFormDoc = customer.documents?.find(
    (d: { documentType: string }) => d.documentType === "APPLICATION_FORM"
  );

  const canViewKycDocs = hasPermission(user, "customer.kyc.view");
  const canViewLoanDocs =
    user.isSuperAdmin ||
    hasPermission(user, "loan.application.view") ||
    hasPermission(user, "loan.application.create") ||
    hasPermission(user, "loan.application.approve") ||
    hasPermission(user, "loan.application.verify") ||
    hasPermission(user, "loan.account.read");
  const canViewSavingsDocs =
    user.isSuperAdmin ||
    hasPermission(user, "savings.account.view") ||
    hasPermission(user, "savings.account.create") ||
    hasPermission(user, "savings.account.manage");

  const kycSlots = [
    {
      key: "passport",
      label: "Passport Photo",
      uploaded: Boolean(customer.passportPhoto),
      url: customer.passportPhoto ? `/api/customers/${customer.id}/documents/passport` : null,
      downloadUrl: customer.passportPhoto
        ? `/api/customers/${customer.id}/documents/passport?download=true`
        : null,
      mimeHint: "image" as const,
    },
    {
      key: "aadhaar-front",
      label: "Aadhaar (Front)",
      uploaded: Boolean(customer.aadhaarFrontDoc),
      url: customer.aadhaarFrontDoc ? `/api/customers/${customer.id}/documents/aadhaar-front` : null,
      downloadUrl: customer.aadhaarFrontDoc
        ? `/api/customers/${customer.id}/documents/aadhaar-front?download=true`
        : null,
      mimeHint: "image" as const,
    },
    {
      key: "aadhaar-back",
      label: "Aadhaar (Back)",
      uploaded: Boolean(customer.aadhaarBackDoc),
      url: customer.aadhaarBackDoc ? `/api/customers/${customer.id}/documents/aadhaar-back` : null,
      downloadUrl: customer.aadhaarBackDoc
        ? `/api/customers/${customer.id}/documents/aadhaar-back?download=true`
        : null,
      mimeHint: "image" as const,
    },
    {
      key: "pan",
      label: "PAN Document",
      uploaded: Boolean(customer.panPhoto),
      url: customer.panPhoto ? `/api/customers/${customer.id}/documents/pan` : null,
      downloadUrl: customer.panPhoto
        ? `/api/customers/${customer.id}/documents/pan?download=true`
        : null,
      mimeHint: "image" as const,
    },
  ];

  const extraCustomerDocs: UnifiedCustomerDoc[] = (customer.documents || []).map((doc) => ({
    id: `cust-doc-${doc.id}`,
    category: doc.documentType === "APPLICATION_FORM" ? "ONBOARDING" : "KYC",
    title: doc.documentType === "APPLICATION_FORM" ? "Application Form" : doc.documentType.replace(/_/g, " "),
    subtitle: doc.documentType,
    fileName: doc.fileName,
    mimeType: doc.mimeType,
    fileSize: doc.fileSize,
    uploadedAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt),
    viewUrl:
      doc.documentType === "APPLICATION_FORM"
        ? `/api/customers/${customer.id}/documents/application-form`
        : `/api/customers/${customer.id}/documents/${doc.id}`,
    downloadUrl:
      doc.documentType === "APPLICATION_FORM"
        ? `/api/customers/${customer.id}/documents/application-form?download=true`
        : `/api/customers/${customer.id}/documents/${doc.id}?download=true`,
  }));

  const loanDocs: UnifiedCustomerDoc[] = (customer.loanApplications || []).flatMap((app) =>
    (app.documents || []).map((doc) => ({
      id: `loan-doc-${doc.id}`,
      category: "LOAN" as const,
      title: doc.fileName,
      subtitle: `APP-${app.id.slice(0, 8).toUpperCase()} • ${app.scheme?.name || "Loan"} (${app.status})`,
      fileName: doc.fileName,
      mimeType: doc.mimeType,
      fileSize: doc.fileSize,
      uploadedAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt),
      viewUrl: `/api/loans/applications/${app.id}/documents/${doc.id}`,
      downloadUrl: `/api/loans/applications/${app.id}/documents/${doc.id}?download=true`,
    }))
  );

  const savingsDocs: UnifiedCustomerDoc[] = (customer.savingsAccounts || []).flatMap((acc) =>
    (acc.documents || []).map((doc) => ({
      id: `sav-doc-${doc.id}`,
      category: "SAVINGS" as const,
      title: doc.fileName,
      subtitle: `${acc.accountNumber} • ${acc.productName || "Savings"} (${acc.status})`,
      fileName: doc.fileName,
      mimeType: doc.mimeType,
      fileSize: doc.fileSize,
      uploadedAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt),
      viewUrl: `/api/savings/accounts/${acc.id}/documents/${doc.id}`,
      downloadUrl: `/api/savings/accounts/${acc.id}/documents/${doc.id}?download=true`,
    }))
  );

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-12">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href="/customers">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4 mr-1" />
              Back to Customers
            </Button>
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-slate-900">
                {customer.fullName}
              </h1>
              <Badge variant="neutral" className="font-mono text-xs">
                {customer.customerCode}
              </Badge>
              <Badge
                variant={customer.status === "ACTIVE" ? "success" : "neutral"}
                className="text-xs"
              >
                {customer.status}
              </Badge>
            </div>
            <p className="text-xs text-slate-500">
              Registered on {new Date(customer.createdAt).toLocaleDateString("en-IN")}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link href={`/customers/${customer.id}/edit`}>
            <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold">
              <Edit className="h-3.5 w-3.5 mr-1.5" />
              Edit Profile
            </Button>
          </Link>
        </div>
      </div>

      {/* Grid: 2 Columns */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Card 1: Personal & KYC Identification */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <User className="h-4 w-4 text-emerald-600" />
              Profile & Contact Information
            </CardTitle>
            <CardDescription>Primary borrower identity and contact points</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3.5 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Guardian / Spouse</span>
                <span className="font-semibold text-slate-800">{customer.guardianName || "N/A"}</span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Contact Phone</span>
                <span className="font-semibold text-slate-800 font-mono flex items-center gap-1">
                  <Phone className="h-3 w-3 text-slate-400" />
                  {customer.phone}
                </span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Email</span>
                <span className="font-semibold text-slate-800">{customer.email || "Not Provided"}</span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Gender / DOB</span>
                <span className="font-semibold text-slate-800">
                  {customer.gender || "N/A"}{" "}
                  {customer.dateOfBirth
                    ? `• ${new Date(customer.dateOfBirth).toLocaleDateString("en-IN")}`
                    : ""}
                </span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Aadhaar (UID)</span>
                <span className="font-semibold text-slate-800 font-mono">
                  {customer.aadhaarNumber ? customer.aadhaarNumber : "Pending"}
                </span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase block">PAN Number</span>
                <span className="font-semibold text-slate-800 font-mono">
                  {customer.panNumber || "NOT PROVIDED"}
                </span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Center / Group</span>
                <span className="font-semibold text-slate-800">
                  {primaryGroup ? `${primaryGroup.code} - ${primaryGroup.name}` : "Assigned Group"}
                </span>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100">
              <span className="text-[10px] font-bold text-slate-400 uppercase block">Residential Address</span>
              <p className="font-medium text-slate-700 mt-0.5">
                {customer.residentialAddress || "No physical address specified"}
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Card 2: Application Form & Onboarding Dossier */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <FileText className="h-4 w-4 text-emerald-600" />
              Application Form & Verification
            </CardTitle>
            <CardDescription>Customer onboarding document and compliance dossier</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Application Form</span>
                <span className="font-semibold text-slate-800">
                  {applicationFormDoc ? applicationFormDoc.fileName : "Not Provided"}
                </span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase block">File Size</span>
                <span className="font-semibold text-slate-800 font-mono">
                  {applicationFormDoc ? `${Math.round(applicationFormDoc.fileSize / 1024)} KB` : "N/A"}
                </span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Uploaded Date</span>
                <span className="font-semibold text-slate-800">
                  {applicationFormDoc
                    ? new Date(applicationFormDoc.createdAt).toLocaleDateString("en-IN")
                    : "N/A"}
                </span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase block">KYC Verification</span>
                {isKycVerified ? (
                  <Badge variant="success" className="text-xs">
                    <CheckCircle2 className="h-3 w-3 mr-1" />
                    Verified
                  </Badge>
                ) : (
                  <Badge variant="warning" className="text-xs">
                    <Clock className="h-3 w-3 mr-1" />
                    Pending
                  </Badge>
                )}
              </div>
            </div>

            {applicationFormDoc ? (
              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold text-slate-800 block">Signed Application Form</span>
                  <span className="text-[11px] text-slate-400">Stored physical onboarding document copy</span>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={`/api/customers/${customer.id}/documents/application-form`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 transition-colors"
                    target="_blank"
                    rel="noreferrer"
                  >
                    <FileText className="h-3.5 w-3.5" /> View Form
                  </a>
                  <a
                    href={`/api/customers/${customer.id}/documents/application-form?download=true`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 shadow-sm transition-colors"
                    target="_blank"
                    rel="noreferrer"
                  >
                    <FileText className="h-3.5 w-3.5" /> Download
                  </a>
                </div>
              </div>
            ) : (
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                <span className="text-xs text-slate-500 italic">No application form document attached.</span>
                <Link href={`/customers/${customer.id}/edit`}>
                  <Button variant="outline" size="sm" className="text-xs">
                    Upload Form
                  </Button>
                </Link>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Card 3: Personal & Family Details */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Users className="h-4 w-4 text-emerald-600" />
              Personal & Family Details
            </CardTitle>
            <CardDescription>Household demographics and family size</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Marital Status</span>
                <span className="font-semibold text-slate-800">{customer.maritalStatus || "Not Specified"}</span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Family Members</span>
                <span className="font-semibold text-slate-800">
                  {customer.familyMembers !== null && customer.familyMembers !== undefined
                    ? `${customer.familyMembers} members`
                    : "Not Specified"}
                </span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Nominee Full Name</span>
                <span className="font-semibold text-slate-800">{customer.nomineeName || "N/A"}</span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Guarantor Name</span>
                <span className="font-semibold text-slate-800">{customer.guarantorName || "N/A"}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Card 4: Occupation & Financial Details */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <IndianRupee className="h-4 w-4 text-emerald-600" />
              Occupation & Financial Details
            </CardTitle>
            <CardDescription>Livelihood, education, and household earnings</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Primary Occupation</span>
                <span className="font-semibold text-slate-800 uppercase">
                  {customer.primaryOccupation || customer.occupation || "N/A"}
                </span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Annual Income (₹)</span>
                <span className="font-semibold text-emerald-700 font-mono text-sm">
                  {customer.annualIncome
                    ? `₹${parseFloat(String(customer.annualIncome)).toLocaleString("en-IN")}`
                    : "Not Specified"}
                </span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Community / Religion</span>
                <span className="font-semibold text-slate-800">
                  {customer.community?.name || "Not Specified"}
                </span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Education / Literacy</span>
                <span className="font-semibold text-slate-800">
                  {customer.education?.name || "Not Specified"}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* All Borrower Documents & KYC Gallery */}
      <CustomerDocumentsGallery
        customerId={customer.id}
        customerName={customer.fullName}
        canViewKycDocs={canViewKycDocs}
        canViewLoanDocs={canViewLoanDocs}
        canViewSavingsDocs={canViewSavingsDocs}
        kycSlots={kycSlots}
        extraCustomerDocs={extraCustomerDocs}
        loanDocs={loanDocs}
        savingsDocs={savingsDocs}
      />
    </div>
  );
}
