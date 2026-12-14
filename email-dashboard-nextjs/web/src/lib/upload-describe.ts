// Turns the numbers of an upload into a plain-language headline. Shared by the upload result card
// (client) and the upload history (server), so both always say the same thing.

export type UploadFacts = {
  status: string;
  rows_valid: number | null;
  rows_rejected: number | null;
  rows_unfinished: number | null;
  dates_in_file: number | null;
  dates_changed: number | null;
  duplicate_of: number | null;
  message: string | null;
};

export type UploadTone = "success" | "info" | "error";
export type Described = { tone: UploadTone; label: string; title: string; detail: string };

const n = (count: number, word: string) => `${count.toLocaleString("en-US")} ${word}${count === 1 ? "" : "s"}`;

export function describeUpload(u: UploadFacts): Described {
  if (u.status === "processing") {
    return { tone: "info", label: "Processing", title: "Still processing", detail: "This upload has not finished yet." };
  }
  if (u.status === "failed") {
    return { tone: "error", label: "Failed", title: "This file could not be loaded", detail: u.message ?? "The file could not be read." };
  }
  if (u.status === "skipped") {
    return {
      tone: "info", label: "Already uploaded", title: "This exact file was uploaded before",
      detail: `Nothing to do${u.duplicate_of ? ` (same file as upload #${u.duplicate_of})` : ""}: the dashboards already show these numbers.`,
    };
  }
  const changed = u.dates_changed ?? 0;
  const dates = u.dates_in_file ?? 0;
  const rows = u.rows_valid ?? 0;
  if (changed === 0) {
    return {
      tone: "info", label: "Up to date", title: "Already up to date",
      detail: `The file has ${n(rows, "row")} for ${n(dates, "date")}, and none of the numbers changed since the last upload.`,
    };
  }
  return {
    tone: "success", label: "Updated", title: "Dashboards updated",
    detail: `${changed === dates ? `All ${n(dates, "date")}` : `${changed.toLocaleString("en-US")} of ${n(dates, "date")}`} in the file had new or corrected numbers · ${n(rows, "row")} loaded.`,
  };
}

export function rowsWord(count: number): string {
  return n(count, "row");
}
