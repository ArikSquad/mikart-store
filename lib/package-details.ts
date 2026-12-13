import { sanitizeRichHtml, stripHtml } from "@/lib/html";
import type { PackageDetails } from "@/lib/types";

const TABLE_PATTERN = /<table[\s\S]*?<\/table>/gi;
const TABLE_ROW_PATTERN = /<tr[\s\S]*?<\/tr>/gi;
const TABLE_CELL_PATTERN = /<td[\s\S]*?>([\s\S]*?)<\/td>/gi;
const POSITIVE_FLAGS = new Set(["yes", "y", "true", "1", "check", "✓"]);

export function getPackageDetails(description: string): PackageDetails {
  const tables = Array.from(description.matchAll(TABLE_PATTERN), ([table]) => table);
  const features = tables.flatMap((table) =>
    Array.from(table.matchAll(TABLE_ROW_PATTERN))
      .map(([rowHtml]) =>
        Array.from(rowHtml.matchAll(TABLE_CELL_PATTERN)).map((match) => stripHtml(match[1] ?? "")),
      )
      .filter((cells): cells is [string, string, ...string[]] => cells.length >= 2)
      .map(([flag, ...rest]) => ({
        positive: POSITIVE_FLAGS.has(flag.toLowerCase()),
        text: rest.join(" ").trim(),
      }))
      .filter((feature) => feature.text.length > 0),
  );

  return {
    detailsHtml: sanitizeRichHtml(description.replace(TABLE_PATTERN, "")),
    features,
  };
}
