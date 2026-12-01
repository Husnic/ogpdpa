"use client";

import { AlertTriangle, Check, Eye, FileImage, FileText, Paperclip, Trash2, Upload, X } from "lucide-react";
import { useRef, useState } from "react";
import { Badge, Button, Card, CardHeader, Field, Input, Modal, Select, Textarea } from "@/components/ui";
import { ACCEPT, DOC_TYPES, MAX_BYTES, blobUrl, docType, documentsOf, extOf, fsize, labelFromFile, missingRequired, registerBlob, requiredTypes } from "@/lib/documents";
import { cx, fdate, fdt } from "@/lib/format";
import { can } from "@/lib/rbac";
import { useMe, useStaffMap, useStore } from "@/lib/store";
import type { AppDocument, Application, DocStatus } from "@/lib/types";

const STATUS: Record<DocStatus, { label: string; tone: "neutral" | "good" | "critical" }> = {
  pending: { label: "Awaiting check", tone: "neutral" },
  verified: { label: "Verified", tone: "good" },
  rejected: { label: "Rejected", tone: "critical" },
};

export const newDocId = () => `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** Turn a picked File into document metadata, keeping the bytes in-session for preview. */
export function fileToDoc(file: File, type: string, label?: string) {
  const id = newDocId();
  registerBlob(id, file);
  return { id, type, label: label || docType(type)?.label || labelFromFile(file.name), fileName: file.name, size: file.size, mime: file.type || "application/octet-stream" };
}

function DocIcon({ name, mime, muted }: { name: string; mime?: string; muted?: boolean }) {
  const img = mime?.startsWith("image/");
  const Icon = img ? FileImage : FileText;
  return (
    <span className={cx("relative grid size-10 shrink-0 place-items-center rounded-xl", muted ? "border border-dashed border-line-strong text-ink-3" : img ? "bg-info-soft text-info" : "bg-brand-soft text-brand-strong")}>
      <Icon className="size-[18px]" />
      {!muted && name && <span className="absolute -bottom-1 -right-1 rounded bg-surface px-1 text-[8.5px] font-bold text-ink-2 ring-1 ring-line">{extOf(name).slice(0, 4)}</span>}
    </span>
  );
}

/* ── Application detail: submitted documents ──────────────────────── */

export function DocumentsCard({ app }: { app: Application }) {
  const me = useMe()!;
  const staff = useStaffMap();
  const add = useStore((s) => s.addDocuments);
  const review = useStore((s) => s.reviewDocument);
  const docs = documentsOf(app);
  const missing = missingRequired(app);
  const req = requiredTypes(app);
  const verified = docs.filter((d) => d.status === "verified").length;
  const canUpload = can(me, "app.create") && !["approved", "disapproved"].includes(app.status);
  const canReview = can(me, "app.assess");
  const [preview, setPreview] = useState<AppDocument | null>(null);
  const [rejecting, setRejecting] = useState<AppDocument | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [note, setNote] = useState("");
  const pick = useRef<HTMLInputElement>(null);
  const [pickType, setPickType] = useState("");

  const uploadFor = (type: string) => {
    setPickType(type);
    pick.current?.click();
  };

  return (
    <Card>
      <CardHeader
        title="Submitted documents"
        sub={`${req.length - missing.length} of ${req.length} required received · ${verified} verified`}
        right={
          canUpload && (
            <Button size="sm" onClick={() => setUploadOpen(true)}>
              <Upload className="size-4" /> Upload
            </Button>
          )
        }
      />
      <input
        ref={pick}
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f && f.size <= MAX_BYTES) add(app.id, [fileToDoc(f, pickType)]);
        }}
      />
      <div className="px-5 pt-3 pb-5">
        {missing.length > 0 && (
          <div className="mb-3 flex items-start gap-2.5 rounded-xl bg-warn-soft px-3.5 py-2.5 text-[12.5px] text-warn">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>
              <b>Missing:</b> {missing.map((m) => m.label).join(", ")}. The desk check can’t be completed until these are on file.
            </span>
          </div>
        )}
        <ul className="divide-y divide-line rounded-2xl border border-line">
          {docs.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <DocIcon name={d.fileName} mime={d.mime} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13.5px] font-semibold">{d.label}</span>
                  <Badge tone={STATUS[d.status].tone}>{STATUS[d.status].label}</Badge>
                </div>
                <div className="truncate text-[12px] text-ink-3">
                  {d.fileName} · {fsize(d.size)} · uploaded {fdate(d.uploadedAt)}
                  {d.reviewedBy && d.status !== "pending" && ` · ${d.status} by ${staff[d.reviewedBy]?.firstName ?? "—"}`}
                </div>
                {d.status === "rejected" && d.note && <div className="mt-1 text-[12.5px] text-crit">{d.note}</div>}
              </div>
              <div className="flex items-center gap-1.5">
                <Button size="sm" variant="ghost" onClick={() => setPreview(d)}>
                  <Eye className="size-4" /> View
                </Button>
                {canReview && d.status === "pending" && (
                  <>
                    <Button size="sm" onClick={() => review(app.id, d.id, "verified")}>
                      <Check className="size-4" /> Verify
                    </Button>
                    <Button size="sm" variant="ghost" className="text-crit" onClick={() => setRejecting(d)}>
                      <X className="size-4" /> Reject
                    </Button>
                  </>
                )}
                {canUpload && d.status === "rejected" && d.type !== "other" && (
                  <Button size="sm" onClick={() => uploadFor(d.type)}>
                    <Upload className="size-4" /> Replace
                  </Button>
                )}
              </div>
            </li>
          ))}
          {missing
            .filter((m) => !docs.some((d) => d.type === m.id))
            .map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <DocIcon name="" muted />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13.5px] font-semibold text-ink-2">{m.label}</span>
                    <Badge tone="warning">Not submitted</Badge>
                  </div>
                  <div className="text-[12px] text-ink-3">{m.hint}</div>
                </div>
                {canUpload && (
                  <Button size="sm" onClick={() => uploadFor(m.id)}>
                    <Upload className="size-4" /> Upload
                  </Button>
                )}
              </li>
            ))}
        </ul>
      </div>

      <PreviewModal doc={preview} title={app.applicant} sub={app.location} onClose={() => setPreview(null)} />
      <UploadModal open={uploadOpen} onClose={() => setUploadOpen(false)} app={app} />
      <Modal open={!!rejecting} onClose={() => setRejecting(null)} title={`Reject ${rejecting?.label.toLowerCase() ?? "document"}`}>
        <Field label="Reason (shared with applicant)">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Survey plan not signed by a registered surveyor" />
        </Field>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setRejecting(null)}>
            Cancel
          </Button>
          <Button
            variant="dark"
            disabled={!note.trim()}
            onClick={() => {
              review(app.id, rejecting!.id, "rejected", note.trim());
              setRejecting(null);
              setNote("");
            }}
          >
            Reject document
          </Button>
        </div>
      </Modal>
    </Card>
  );
}

function UploadModal({ open, onClose, app }: { open: boolean; onClose: () => void; app: Application }) {
  const add = useStore((s) => s.addDocuments);
  const missing = missingRequired(app);
  const [type, setType] = useState("");
  const [label, setLabel] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const t = type || missing[0]?.id || "other";
  const tooBig = files.some((f) => f.size > MAX_BYTES);
  const close = () => {
    setFiles([]);
    setLabel("");
    setType("");
    onClose();
  };
  return (
    <Modal open={open} onClose={close} title="Upload documents">
      <div className="space-y-4">
        <Field label="Document type">
          <Select value={t} onChange={(e) => setType(e.target.value)} options={[...DOC_TYPES.filter((d) => d.required(app)).map((d) => ({ value: d.id, label: `${d.label}${missing.some((m) => m.id === d.id) ? " · missing" : ""}` })), { value: "other", label: "Other supporting document" }]} />
        </Field>
        {t === "other" && (
          <Field label="Description">
            <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Site photographs, soil test report" />
          </Field>
        )}
        <DropZone multiple={t === "other"} onFiles={(fs) => setFiles(t === "other" ? (x) => [...x, ...fs] : fs.slice(0, 1))} />
        <FileList files={files} onRemove={(i) => setFiles((x) => x.filter((_, j) => j !== i))} />
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={close}>
          Cancel
        </Button>
        <Button
          variant="primary"
          disabled={!files.length || tooBig}
          onClick={() => {
            add(app.id, files.map((f) => fileToDoc(f, t, t === "other" ? label.trim() : undefined)));
            close();
          }}
        >
          Upload {files.length > 1 ? `${files.length} files` : ""}
        </Button>
      </div>
    </Modal>
  );
}

function PreviewModal({ doc, title, sub, onClose }: { doc: AppDocument | null; title: string; sub?: string; onClose: () => void }) {
  const url = doc ? blobUrl(doc.id) : undefined;
  return (
    <Modal open={!!doc} onClose={onClose} title={doc?.label ?? ""} wide>
      {doc && (
        <>
          <div className="mb-3 text-[12.5px] text-ink-3">
            {doc.fileName} · {fsize(doc.size)} · uploaded {fdt(doc.uploadedAt)}
          </div>
          {url && doc.mime.startsWith("image/") ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt={doc.label} className="max-h-[60vh] w-full rounded-2xl bg-surface-2 object-contain" />
          ) : url && doc.mime === "application/pdf" ? (
            <iframe src={url} title={doc.label} className="h-[60vh] w-full rounded-2xl border border-line" />
          ) : (
            <MockPage doc={doc} title={title} sub={sub} />
          )}
        </>
      )}
    </Modal>
  );
}

/** Placeholder page for documents whose file isn't in this browser session. */
function MockPage({ doc, title, sub }: { doc: AppDocument; title: string; sub?: string }) {
  return (
    <div className="rounded-2xl bg-surface-2 p-6">
      <div className="mx-auto aspect-[1/1.3] max-w-sm rounded-md bg-surface p-7 shadow-sm ring-1 ring-line">
        <div className="mb-5 flex items-center justify-between">
          <span className="text-[10px] font-bold tracking-[0.14em] text-bronze">{doc.label.toUpperCase()}</span>
          <span className="rounded bg-surface-3 px-1.5 py-0.5 text-[9px] font-bold text-ink-3">{extOf(doc.fileName)}</span>
        </div>
        <div className="text-[13px] font-bold">{title}</div>
        <div className="mb-5 text-[11px] text-ink-3">{sub}</div>
        <div className="space-y-2">
          {[92, 100, 84, 96, 70, 100, 88, 60].map((w, i) => (
            <div key={i} className="h-1.5 rounded-full bg-surface-3" style={{ width: `${w}%` }} />
          ))}
        </div>
        <div className="mt-6 h-24 rounded-md border border-dashed border-line-strong" />
      </div>
      <p className="mt-4 text-center text-[12px] text-ink-3">Prototype preview. The original file opens here once document storage is connected.</p>
    </div>
  );
}

/* ── Optional attachments (enforcement cases, petitions) ───────────── */

export function AttachmentsCard({ docs, title = "Attachments", sub, context, canEdit, onAdd, onRemove }: { docs: AppDocument[]; title?: string; sub: string; context: { title: string; sub?: string }; canEdit: boolean; onAdd: (docs: ReturnType<typeof fileToDoc>[]) => void; onRemove: (id: string) => void }) {
  const staff = useStaffMap();
  const [preview, setPreview] = useState<AppDocument | null>(null);
  const [adding, setAdding] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const tooBig = files.some((f) => f.size > MAX_BYTES);
  const close = () => {
    setAdding(false);
    setFiles([]);
  };
  return (
    <Card>
      <CardHeader
        title={title}
        sub={docs.length ? `${docs.length} file${docs.length === 1 ? "" : "s"} attached` : `Optional · ${sub}`}
        right={
          canEdit && (
            <Button size="sm" onClick={() => setAdding(true)}>
              <Paperclip className="size-4" /> Attach
            </Button>
          )
        }
      />
      <div className="px-5 pt-3 pb-5">
        {docs.length ? (
          <ul className="divide-y divide-line rounded-2xl border border-line">
            {docs.map((d) => (
              <li key={d.id} className="flex items-center gap-3 px-4 py-3">
                <DocIcon name={d.fileName} mime={d.mime} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px] font-semibold">{d.label}</div>
                  <div className="truncate text-[12px] text-ink-3">
                    {d.fileName} · {fsize(d.size)} · {fdate(d.uploadedAt)}
                    {staff[d.uploadedBy] && ` · ${staff[d.uploadedBy].firstName} ${staff[d.uploadedBy].lastName}`}
                  </div>
                </div>
                <Button size="sm" variant="ghost" onClick={() => setPreview(d)}>
                  <Eye className="size-4" /> View
                </Button>
                {canEdit && (
                  <button type="button" onClick={() => onRemove(d.id)} className="grid size-8 place-items-center rounded-full text-ink-3 hover:bg-crit-soft hover:text-crit" aria-label={`Remove ${d.label}`}>
                    <Trash2 className="size-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : canEdit ? (
          <DropZone multiple onFiles={(fs) => onAdd(fs.filter((f) => f.size <= MAX_BYTES).map((f) => fileToDoc(f, "other")))} />
        ) : (
          <p className="rounded-2xl bg-surface-2 px-4 py-5 text-center text-[13px] text-ink-3">No files attached.</p>
        )}
      </div>
      <PreviewModal doc={preview} title={context.title} sub={context.sub} onClose={() => setPreview(null)} />
      <Modal open={adding} onClose={close} title="Attach files">
        <div className="space-y-3">
          <DropZone multiple onFiles={(fs) => setFiles((x) => [...x, ...fs])} />
          <FileList files={files} onRemove={(i) => setFiles((x) => x.filter((_, j) => j !== i))} />
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!files.length || tooBig}
            onClick={() => {
              onAdd(files.map((f) => fileToDoc(f, "other")));
              close();
            }}
          >
            Attach {files.length > 1 ? `${files.length} files` : ""}
          </Button>
        </div>
      </Modal>
    </Card>
  );
}

/** Optional-attachment picker for create forms. */
export function AttachmentPicker({ files, onChange, hint }: { files: File[]; onChange: (f: File[]) => void; hint?: string }) {
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[12.5px] font-semibold text-ink-2">Attachments (optional)</span>
        {hint && <span className="text-[11.5px] text-ink-3">{hint}</span>}
      </div>
      <DropZone multiple onFiles={(fs) => onChange([...files, ...fs])} />
      <FileList files={files} onRemove={(i) => onChange(files.filter((_, j) => j !== i))} />
    </div>
  );
}

/* ── Shared upload pieces ─────────────────────────────────────────── */

export function DropZone({ onFiles, multiple, compact, label }: { onFiles: (f: File[]) => void; multiple?: boolean; compact?: boolean; label?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => ref.current?.click()}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && ref.current?.click()}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const fs = [...e.dataTransfer.files];
        if (fs.length) onFiles(multiple ? fs : fs.slice(0, 1));
      }}
      className={cx(
        "flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed text-[12.5px] transition-colors",
        compact ? "h-9 px-3" : "flex-col px-4 py-6 text-center",
        over ? "border-brand bg-brand-tint text-brand-strong" : "border-line-strong text-ink-2 hover:border-brand hover:bg-brand-tint",
      )}
    >
      <Upload className={compact ? "size-3.5" : "size-5 text-ink-3"} />
      <span>{label ?? (compact ? "Upload" : <><b className="text-ink">Click to upload</b> or drag files here</>)}</span>
      {!compact && <span className="text-[11px] text-ink-3">PDF, JPG, PNG, DWG or Word · up to {fsize(MAX_BYTES)} each</span>}
      <input
        ref={ref}
        type="file"
        accept={ACCEPT}
        multiple={multiple}
        className="hidden"
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          const fs = [...(e.target.files ?? [])];
          e.target.value = "";
          if (fs.length) onFiles(fs);
        }}
      />
    </div>
  );
}

export function FileList({ files, onRemove }: { files: File[]; onRemove: (i: number) => void }) {
  if (!files.length) return null;
  return (
    <ul className="space-y-1.5">
      {files.map((f, i) => (
        <FileRow key={`${f.name}-${i}`} file={f} onRemove={() => onRemove(i)} />
      ))}
    </ul>
  );
}

export function FileRow({ file, onRemove }: { file: File; onRemove: () => void }) {
  const big = file.size > MAX_BYTES;
  return (
    <li className={cx("flex items-center gap-2.5 rounded-xl px-3 py-2 text-[12.5px]", big ? "bg-crit-soft text-crit" : "bg-surface-2")}>
      <Paperclip className="size-3.5 shrink-0 text-ink-3" />
      <span className="min-w-0 flex-1 truncate font-medium">{file.name}</span>
      <span className="tnum text-ink-3">{big ? `Too large (max ${fsize(MAX_BYTES)})` : fsize(file.size)}</span>
      <button type="button" onClick={onRemove} className="grid size-6 place-items-center rounded-full text-ink-3 hover:bg-surface-3 hover:text-ink" aria-label={`Remove ${file.name}`}>
        <X className="size-3.5" />
      </button>
    </li>
  );
}
