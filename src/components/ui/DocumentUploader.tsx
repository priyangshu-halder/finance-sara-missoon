/* eslint-disable @next/next/no-img-element */
"use client";

import React, { useRef, useState } from "react";
import { UploadCloud, FileText, Image as ImageIcon, X, AlertCircle } from "lucide-react";
import { Button } from "./Button";

export const ALLOWED_DOC_EXTENSIONS = [
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".pdf",
  ".doc",
  ".docx",
] as const;

export const ALLOWED_DOC_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
] as const;

export const MAX_DOC_FILE_SIZE_BYTES = 400 * 1024; // 400KB

export function formatDocFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

interface DocumentUploaderProps {
  files: File[];
  onChange: (files: File[]) => void;
  label?: string;
  helperText?: string;
  maxFiles?: number;
  disabled?: boolean;
}

export function DocumentUploader({
  files,
  onChange,
  label = "Attach Application & Supporting Documents",
  helperText = "Accepted formats: Images (JPG, PNG, WEBP), PDF, DOC, DOCX. Max 400kb per document.",
  maxFiles = 10,
  disabled = false,
}: DocumentUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedList = e.target.files;
    if (!selectedList || selectedList.length === 0) return;

    setErrorMessage(null);
    const newFiles: File[] = [];
    const errors: string[] = [];

    for (let i = 0; i < selectedList.length; i++) {
      const file = selectedList[i];
      const ext = "." + file.name.split(".").pop()?.toLowerCase();
      const isAllowedExt = (ALLOWED_DOC_EXTENSIONS as readonly string[]).includes(ext);
      const isAllowedMime = file.type
        ? (ALLOWED_DOC_MIME_TYPES as readonly string[]).includes(file.type.toLowerCase())
        : isAllowedExt;

      if (!isAllowedExt || !isAllowedMime) {
        errors.push(`"${file.name}": Unsupported format. Only Images, PDF, DOC, DOCX allowed.`);
        continue;
      }

      if (file.size > MAX_DOC_FILE_SIZE_BYTES) {
        errors.push(`"${file.name}" (${formatDocFileSize(file.size)}): Exceeds max 400kb limit.`);
        continue;
      }

      if (file.size <= 0) {
        errors.push(`"${file.name}": File is empty.`);
        continue;
      }

      // Check duplicate
      const isDuplicate = files.some((existing) => existing.name === file.name && existing.size === file.size);
      if (!isDuplicate) {
        newFiles.push(file);
      }
    }

    if (errors.length > 0) {
      setErrorMessage(errors.join(" "));
    }

    if (newFiles.length > 0) {
      if (files.length + newFiles.length > maxFiles) {
        setErrorMessage(`You can upload up to ${maxFiles} documents in total.`);
        const allowedSlice = newFiles.slice(0, maxFiles - files.length);
        onChange([...files, ...allowedSlice]);
      } else {
        onChange([...files, ...newFiles]);
      }
    }

    if (inputRef.current) {
      inputRef.current.value = "";
    }
  };

  const handleRemoveFile = (indexToRemove: number) => {
    setErrorMessage(null);
    const updated = files.filter((_, idx) => idx !== indexToRemove);
    onChange(updated);
  };

  const getFileIcon = (file: File) => {
    if (file.type.startsWith("image/")) {
      return <ImageIcon className="h-4 w-4 text-emerald-600 shrink-0" />;
    }
    return <FileText className="h-4 w-4 text-blue-600 shrink-0" />;
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <div>
          <label className="block text-xs font-semibold text-slate-800">{label}</label>
          {helperText && <p className="text-[11px] text-slate-500 mt-0.5">{helperText}</p>}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || files.length >= maxFiles}
          onClick={() => inputRef.current?.click()}
          className="text-xs h-7 px-2.5"
        >
          <UploadCloud className="h-3.5 w-3.5 mr-1 text-blue-600" />
          Browse Files
        </Button>
      </div>

      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        onChange={handleFilesSelected}
        className="hidden"
        disabled={disabled}
      />

      {errorMessage && (
        <div className="p-2 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-1.5">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      {files.length > 0 ? (
        <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
          {files.map((file, idx) => (
            <div
              key={`${file.name}-${idx}`}
              className="flex items-center justify-between p-2 rounded-lg border border-slate-200 bg-slate-50 text-xs hover:bg-slate-100 transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0 pr-2">
                {getFileIcon(file)}
                <span className="font-medium text-slate-800 truncate" title={file.name}>
                  {file.name}
                </span>
                <span className="text-[11px] text-slate-400 font-mono shrink-0">
                  ({formatDocFileSize(file.size)})
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleRemoveFile(idx)}
                className="text-slate-400 hover:text-red-600 p-1 rounded transition-colors"
                title="Remove file"
                disabled={disabled}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div
          onClick={() => !disabled && inputRef.current?.click()}
          className={`border border-dashed border-slate-300 rounded-lg p-3 text-center cursor-pointer hover:border-blue-400 transition-colors ${
            disabled ? "opacity-50 cursor-not-allowed" : ""
          }`}
        >
          <UploadCloud className="h-5 w-5 text-slate-400 mx-auto mb-1" />
          <p className="text-xs text-slate-600 font-medium">Click to select files or drag & drop</p>
          <p className="text-[10px] text-slate-400">Multiple files supported (Max 400kb each)</p>
        </div>
      )}
    </div>
  );
}
