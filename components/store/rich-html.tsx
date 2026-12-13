import { sanitizeRichHtml } from "@/lib/html";
import { cn } from "@/lib/utils";

type RichHtmlProps = {
  html: string;
  className?: string;
};

export function RichHtml({ html, className }: RichHtmlProps) {
  const sanitizedHtml = html ? sanitizeRichHtml(html) : "";
  if (!sanitizedHtml) return null;

  return (
    <div
      className={cn(
        "space-y-3 text-sm leading-6 text-[#c7cad6] [&_a]:font-black [&_a]:text-cyan-pop [&_a]:underline-offset-2 hover:[&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-cyan-pop [&_blockquote]:pl-3 [&_code]:rounded [&_code]:bg-ink-950 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_h1]:text-lg [&_h1]:font-black [&_h1]:text-white [&_h2]:text-base [&_h2]:font-black [&_h2]:text-white [&_h3]:font-black [&_h3]:text-white [&_hr]:border-[#30364b] [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-white",
        className,
      )}
      dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
    />
  );
}
