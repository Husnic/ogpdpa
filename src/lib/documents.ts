import { addMinutes, formatISO, parseISO } from "date-fns";
import { findUseGroup } from "./catalog";
import type { AppDocument, Application, EnforcementCase, Petition } from "./types";

/* Submitted documents — mocked.
   Only metadata is persisted. In this prototype the file bytes stay in the browser tab
   (object URLs) so a just-uploaded file can be previewed until the page is reloaded.
   A real deployment uploads to object storage and stores the key on AppDocument. */

export interface DocType {
  id: string;
  label: string;
  hint: string;
  required: (a: Pick<Application, "floors" | "useGroup" | "kind">) => boolean;
  file: string; // mock file-name stem
}

export const DOC_TYPES: DocType[] = [
  { id: "form", label: "Application form", hint: "Completed and signed OGPDPA form", required: () => true, file: "application-form" },
  { id: "survey", label: "Survey plan", hint: "Registered surveyor's plan of the plot", required: () => true, file: "survey-plan" },
  { id: "title", label: "Evidence of title", hint: "C of O, deed of assignment or receipt", required: () => true, file: "evidence-of-title" },
  { id: "arch", label: "Architectural drawings", hint: "Site plan, floor plans, sections, elevations", required: () => true, file: "architectural-drawings" },
  { id: "struct", label: "Structural drawings", hint: "Required for 2 floors and above", required: (a) => a.floors >= 2, file: "structural-drawings" },
  { id: "tax", label: "Tax clearance", hint: "Current 3-year tax clearance certificate", required: () => true, file: "tax-clearance" },
  { id: "eia", label: "Environmental impact assessment", hint: "Required for special uses", required: (a) => findUseGroup(a.useGroup).special, file: "eia-report" },
  { id: "prev", label: "Previous approval", hint: "Required for renovation and re-validation", required: (a) => a.kind !== "new", file: "previous-approval" },
];
export const docType = (id: string) => DOC_TYPES.find((d) => d.id === id);
export const requiredTypes = (a: Pick<Application, "floors" | "useGroup" | "kind">) => DOC_TYPES.filter((d) => d.required(a));

export const ACCEPT = ".pdf,.jpg,.jpeg,.png,.dwg,.doc,.docx";
export const MAX_BYTES = 20 * 1024 * 1024;

export const fsize = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
export const extOf = (name: string) => (name.split(".").pop() ?? "").toUpperCase();

/* ── In-session file registry (object URLs) ───────────────────────── */
const blobs = new Map<string, string>();
export const registerBlob = (docId: string, file: File) => blobs.set(docId, URL.createObjectURL(file));
export const blobUrl = (docId: string) => blobs.get(docId);

/* ── Deterministic mock for seeded applications ───────────────────── */
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const PAST_DESK = new Set(["okayed", "assessed", "registered", "recommended", "approved", "disapproved"]);

/** Documents on record for an application. Seeded records get a stable mock set derived from the id. */
export function documentsOf(a: Application): AppDocument[] {
  if (a.documents) return a.documents;
  const h = hash(a.id);
  const reviewed = PAST_DESK.has(a.status) || (a.status === "pended" && a.history.some((e) => e.status === "okayed"));
  const types = requiredTypes(a);
  // Not-yet-checked and pended files are sometimes incomplete: drop one optional-looking item.
  const missing = !reviewed && h % 3 === 0 ? types[types.length - 1 - (h % 2)]?.id : a.status === "pended" && h % 2 === 0 ? "survey" : undefined;
  const at = parseISO(a.receivedAt);
  const desk = a.history.find((e) => e.status === "okayed");
  const docs: AppDocument[] = types
    .filter((t) => t.id !== missing)
    .map((t, i) => {
      const k = hash(a.id + t.id);
      const pdf = t.id !== "arch" || k % 3 !== 0;
      return {
        id: `${a.id}-${t.id}`,
        type: t.id,
        label: t.label,
        fileName: `${t.file}${pdf ? ".pdf" : ".dwg"}`,
        size: 180_000 + (k % (t.id === "arch" || t.id === "struct" ? 9_000_000 : 1_800_000)),
        mime: pdf ? "application/pdf" : "application/acad",
        uploadedAt: formatISO(addMinutes(at, i * 2)),
        uploadedBy: a.history[0]?.by ?? a.officerId,
        status: reviewed ? "verified" : "pending",
        ...(reviewed && desk ? { reviewedBy: desk.by, reviewedAt: desk.at } : {}),
      };
    });
  if (h % 4 === 0)
    docs.push({ id: `${a.id}-site`, type: "other", label: "Site photographs", fileName: "site-photos.jpg", size: 2_400_000 + (h % 900_000), mime: "image/jpeg", uploadedAt: a.receivedAt, uploadedBy: a.history[0]?.by ?? a.officerId, status: reviewed ? "verified" : "pending" });
  return docs;
}

/** Required document types not yet on file (rejected ones count as missing). */
export function missingRequired(a: Application) {
  const have = new Set(documentsOf(a).filter((d) => d.status !== "rejected").map((d) => d.type));
  return requiredTypes(a).filter((t) => !have.has(t.id));
}

/** Readable label from a file name: "site_photos-02.jpg" → "Site photos 02". */
export const labelFromFile = (name: string) => {
  const t = name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim();
  return t ? t[0].toUpperCase() + t.slice(1) : name;
};

/* ── Optional attachments on enforcement cases and petitions ──────── */
type Mock = [label: string, file: string, mime: string, base: number];
const CASE_MOCKS: Mock[] = [
  ["Site inspection photos", "site-inspection.jpg", "image/jpeg", 2_100_000],
  ["Inspection report", "inspection-report.pdf", "application/pdf", 340_000],
];
const PETITION_MOCKS: Mock[] = [
  ["Petition letter", "petition-letter.pdf", "application/pdf", 210_000],
  ["Photographs of the site", "site-photos.jpg", "image/jpeg", 1_900_000],
  ["Survey plan (petitioner)", "survey-plan.pdf", "application/pdf", 1_200_000],
];

/** Attachments on a case or petition. Seeded records get a stable mock set; most petitions carry the letter. */
export function attachmentsOf(x: EnforcementCase | Petition): AppDocument[] {
  if (x.documents) return x.documents;
  const h = hash(x.id);
  const isCase = "caseNo" in x;
  const at = isCase ? x.openedAt : x.receivedAt;
  const by = isCase ? x.officerId : (x.assignedTo ?? "");
  const pool = isCase ? CASE_MOCKS : PETITION_MOCKS;
  const n = isCase ? h % 3 : h % 5 === 0 ? 0 : 1 + (h % 3);
  return pool.slice(0, n).map(([label, fileName, mime, base], i) => ({
    id: `${x.id}-att${i}`,
    type: "other",
    label,
    fileName,
    size: base + (hash(x.id + i) % 600_000),
    mime,
    uploadedAt: at,
    uploadedBy: by,
    status: "verified" as const,
  }));
}
