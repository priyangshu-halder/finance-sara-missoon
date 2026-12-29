"use client";

import React, { useState } from "react";
import {
  FileText,
  Eye,
  Download,
  ExternalLink,
  X,
  Lock,
  Image as ImageIcon,
  FolderOpen,
  CreditCard,
  PiggyBank,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";

export interface UnifiedCustomerDoc {
  id: string;
  category: "KYC" | "ONBOARDING" | "LOAN" | "SAVINGS";
  title: string;
  subtitle?: string;
  fileName: string;
  mimeType: string;
  fileSize?: number;
  uploadedAt?: string;
  viewUrl: string;
  downloadUrl: string;
}

interface Props {
  customerId: string;
  customerName: string;
  canViewKycDocs: boolean;
  canViewLoanDocs: boolean;
  canViewSavingsDocs: boolean;
  kycSlots: Array<{
    key: string;
    label: string;
    url: string | null;
    downloadUrl: string | null;
    mimeHint: "image" | "auto";
    uploaded: boolean;
  }>;
  extraCustomerDocs: UnifiedCustomerDoc[];
  loanDocs: UnifiedCustomerDoc[];
  savingsDocs: UnifiedCustomerDoc[];
}

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isImageMime(mimeType: string, fileName?: string): boolean {
  if (mimeType.startsWith("image/")) return true;
  if (!fileName) return false;
  return /\.(png|jpe?g|webp|gif|bmp)$/i.test(fileName);
}

function isPdfMime(mimeType: string, fileName?: string): boolean {
  if (mimeType === "application/pdf") return true;
  if (!fileName) return false;
  return /\.pdf$/i.test(fileName);
}

export function CustomerDocumentsGallery({
  customerName,
  canViewKycDocs,
  canViewLoanDocs,
  canViewSavingsDocs,
  kycSlots,
  extraCustomerDocs,
  loanDocs,
  savingsDocs,
}: Props) {
  const [previewDoc, setPreviewDoc] = useState<{
    title: string;
    fileName: string;
    viewUrl: string;
    downloadUrl: string;
    isImage: boolean;
    isPdf: boolean;
  } | null>(null);

  const uploadedKycCount = kycSlots.filter((s) => s.uploaded).length;
  const totalDocsCount = uploadedKycCount + extraCustomerDocs.length + loanDocs.length + savingsDocs.length;

  const renderDocCard = (doc: UnifiedCustomerDoc, allowed: boolean) => {
    const img = isImageMime(doc.mimeType, doc.fileName);
    const pdf = isPdfMime(doc.mimeType, doc.fileName);

    return (
      <div
        key={doc.id}
        className="border border-slate-200 rounded-xl p-3 bg-slate-50/60 flex flex-col justify-between gap-2.5"
      >
        <div>
          <div className="flex items-start justify-between gap-2 mb-2">
            <div className="min-w-0">
              <span className="text-xs font-bold text-slate-800 block truncate" title={doc.title}>
                {doc.title}
              </span>
              {doc.subtitle && (
                <span className="text-[10px] font-mono text-slate-500 block truncate" title={doc.subtitle}>
                  {doc.subtitle}
                </span>
              )}
            </div>
            <Badge variant="success" className="text-[9px] px-1.5 py-0.5 shrink-0">
              UPLOADED
            </Badge>
          </div>

          <div className="h-32 bg-white rounded-lg border border-slate-200 flex items-center justify-center overflow-hidden relative">
            {!allowed ? (
              <div className="text-center text-slate-400 p-2 flex flex-col items-center">
                <Lock className="h-6 w-6 mb-1" />
                <span className="text-[10px] font-semibold">Permission Required</span>
              </div>
            ) : img ? (
              <img
                src={doc.viewUrl}
                alt={doc.title}
                className="w-full h-full object-contain cursor-pointer hover:scale-105 transition-transform"
                onClick={() =>
                  setPreviewDoc({
                    title: doc.title,
                    fileName: doc.fileName,
                    viewUrl: doc.viewUrl,
                    downloadUrl: doc.downloadUrl,
                    isImage: true,
                    isPdf: false,
                  })
                }
              />
            ) : (
              <div
                className="text-center p-2 flex flex-col items-center cursor-pointer hover:text-blue-700 transition-colors"
                onClick={() =>
                  setPreviewDoc({
                    title: doc.title,
                    fileName: doc.fileName,
                    viewUrl: doc.viewUrl,
                    downloadUrl: doc.downloadUrl,
                    isImage: false,
                    isPdf: pdf,
                  })
                }
              >
                <FileText className={`h-8 w-8 mb-1 ${pdf ? "text-rose-500" : "text-emerald-600"}`} />
                <span className="text-[11px] font-semibold text-slate-700 truncate max-w-[160px]" title={doc.fileName}>
                  {doc.fileName}
                </span>
                <span className="text-[10px] text-slate-400">
                  {[formatFileSize(doc.fileSize), doc.uploadedAt ? new Date(doc.uploadedAt).toLocaleDateString("en-IN") : ""]
                    .filter(Boolean)
                    .join(" • ")}
                </span>
              </div>
            )}
          </div>
        </div>

        {allowed ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setPreviewDoc({
                  title: doc.title,
                  fileName: doc.fileName,
                  viewUrl: doc.viewUrl,
                  downloadUrl: doc.downloadUrl,
                  isImage: img,
                  isPdf: pdf,
                })
              }
              className="flex-1 bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 font-semibold text-[11px] py-1.5 px-2 rounded-md flex items-center justify-center gap-1 transition-colors"
            >
              <Eye className="h-3 w-3" /> View
            </button>
            <a
              href={doc.downloadUrl}
              target="_blank"
              rel="noreferrer"
              className="flex-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-semibold text-[11px] py-1.5 px-2 rounded-md flex items-center justify-center gap-1 transition-colors"
            >
              <Download className="h-3 w-3" /> Download
            </a>
          </div>
        ) : (
          <div className="text-[10px] text-slate-400 text-center py-1">
            Restricted access
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <FolderOpen className="h-4 w-4 text-emerald-600" />
                All Borrower Documents &amp; KYC Dossier
              </CardTitle>
              <CardDescription>
                View and download all identity proofs, onboarding forms, loan documents, and savings documents for {customerName}
              </CardDescription>
            </div>
            <Badge variant="info" className="text-xs self-start sm:self-center">
              {totalDocsCount} Document{totalDocsCount === 1 ? "" : "s"} On File
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Section 1: KYC Identity & Onboarding Documents */}
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <ImageIcon className="h-3.5 w-3.5 text-emerald-600" />
                Identity &amp; Onboarding KYC Documents
              </h4>
              {!canViewKycDocs && (
                <Badge variant="warning" className="text-[10px]">
                  <Lock className="h-3 w-3 mr-1" /> Requires customer.kyc.view
                </Badge>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
              {kycSlots.map((slot) => {
                if (!slot.uploaded || !slot.url || !slot.downloadUrl) {
                  return (
                    <div
                      key={slot.key}
                      className="border border-dashed border-slate-200 rounded-xl p-3 bg-slate-50/40 flex flex-col justify-between gap-2"
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-bold text-slate-600">{slot.label}</span>
                        <Badge variant="neutral" className="text-[9px] px-1.5 py-0.5">
                          MISSING
                        </Badge>
                      </div>
                      <div className="h-32 bg-white/70 rounded-lg border border-slate-100 flex flex-col items-center justify-center text-slate-400">
                        <FileText className="h-7 w-7 opacity-30 mb-1" />
                        <span className="text-[11px]">Not Uploaded</span>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={slot.key}
                    className="border border-slate-200 rounded-xl p-3 bg-slate-50/60 flex flex-col justify-between gap-2.5"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold text-slate-800">{slot.label}</span>
                        <Badge variant="success" className="text-[9px] px-1.5 py-0.5">
                          UPLOADED
                        </Badge>
                      </div>

                      <div className="h-32 bg-white rounded-lg border border-slate-200 flex items-center justify-center overflow-hidden relative">
                        {!canViewKycDocs ? (
                          <div className="text-center text-slate-400 p-2 flex flex-col items-center">
                            <Lock className="h-6 w-6 mb-1" />
                            <span className="text-[10px] font-semibold">Requires KYC View</span>
                          </div>
                        ) : (
                          <img
                            src={slot.url}
                            alt={slot.label}
                            className="w-full h-full object-contain cursor-pointer hover:scale-105 transition-transform"
                            onClick={() =>
                              setPreviewDoc({
                                title: slot.label,
                                fileName: slot.label,
                                viewUrl: slot.url!,
                                downloadUrl: slot.downloadUrl!,
                                isImage: true,
                                isPdf: false,
                              })
                            }
                          />
                        )}
                      </div>
                    </div>

                    {canViewKycDocs ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewDoc({
                              title: slot.label,
                              fileName: slot.label,
                              viewUrl: slot.url!,
                              downloadUrl: slot.downloadUrl!,
                              isImage: true,
                              isPdf: false,
                            })
                          }
                          className="flex-1 bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 font-semibold text-[11px] py-1.5 px-2 rounded-md flex items-center justify-center gap-1 transition-colors"
                        >
                          <Eye className="h-3 w-3" /> View
                        </button>
                        <a
                          href={slot.downloadUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="flex-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-semibold text-[11px] py-1.5 px-2 rounded-md flex items-center justify-center gap-1 transition-colors"
                        >
                          <Download className="h-3 w-3" /> Download
                        </a>
                      </div>
                    ) : (
                      <div className="text-[10px] text-slate-400 text-center py-1">
                        Restricted access
                      </div>
                    )}
                  </div>
                );
              })}

              {extraCustomerDocs.map((doc) => renderDocCard(doc, canViewKycDocs))}
            </div>
          </div>

          {/* Section 2: Loan Application Documents */}
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <CreditCard className="h-3.5 w-3.5 text-blue-600" />
                Loan Application Documents ({loanDocs.length})
              </h4>
              {!canViewLoanDocs && loanDocs.length > 0 && (
                <Badge variant="warning" className="text-[10px]">
                  <Lock className="h-3 w-3 mr-1" /> Requires loan.application.view
                </Badge>
              )}
            </div>
            {loanDocs.length === 0 ? (
              <p className="text-xs text-slate-400 italic">No loan application documents attached to this borrower.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                {loanDocs.map((doc) => renderDocCard(doc, canViewLoanDocs))}
              </div>
            )}
          </div>

          {/* Section 3: Savings Account Documents */}
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <PiggyBank className="h-3.5 w-3.5 text-purple-600" />
                Savings Account Documents ({savingsDocs.length})
              </h4>
              {!canViewSavingsDocs && savingsDocs.length > 0 && (
                <Badge variant="warning" className="text-[10px]">
                  <Lock className="h-3 w-3 mr-1" /> Requires savings.account.view
                </Badge>
              )}
            </div>
            {savingsDocs.length === 0 ? (
              <p className="text-xs text-slate-400 italic">No savings account documents attached to this borrower.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                {savingsDocs.map((doc) => renderDocCard(doc, canViewSavingsDocs))}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Inline Document Viewer Modal */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setPreviewDoc(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col p-4 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b pb-2.5">
              <div className="min-w-0">
                <h3 className="font-bold text-slate-900 text-sm truncate">{previewDoc.title}</h3>
                <p className="text-[11px] text-slate-500 truncate">{previewDoc.fileName}</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg"
                aria-label="Close document preview"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 min-h-[300px] max-h-[72vh] flex items-center justify-center overflow-auto bg-slate-100 rounded-xl p-2">
              {previewDoc.isImage ? (
                <img
                  src={previewDoc.viewUrl}
                  alt={previewDoc.title}
                  className="max-h-[68vh] w-auto object-contain rounded shadow-sm"
                />
              ) : previewDoc.isPdf ? (
                <iframe
                  src={previewDoc.viewUrl}
                  title={previewDoc.title}
                  className="w-full h-[68vh] rounded border border-slate-200 bg-white"
                />
              ) : (
                <div className="text-center p-8 space-y-3">
                  <FileText className="h-12 w-12 text-slate-400 mx-auto" />
                  <p className="text-xs text-slate-600">
                    Inline preview is not available for this file type ({previewDoc.fileName}).
                  </p>
                  <div className="flex items-center justify-center gap-2">
                    <a
                      href={previewDoc.viewUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Open in New Tab
                    </a>
                    <a
                      href={previewDoc.downloadUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                      <Download className="h-3.5 w-3.5" /> Download File
                    </a>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-2 border-t">
              <div className="flex items-center gap-2">
                <a
                  href={previewDoc.viewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> Open in New Tab
                </a>
                <a
                  href={previewDoc.downloadUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  <Download className="h-3.5 w-3.5" /> Download
                </a>
              </div>
              <Button size="sm" variant="outline" onClick={() => setPreviewDoc(null)} className="text-xs">
                Close Viewer
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
