import { createServerFn } from "@tanstack/react-start";
import renderHtml from "dom-serializer";
import { DomUtils, parseDocument } from "htmlparser2";
import sanitizeHtml from "sanitize-html";
import { z } from "zod";

export const getTebexPolicyServer = createServerFn({ method: "GET" })
  .validator(z.enum(["terms", "privacy"]))
  .handler(async ({ data }) => {
    const url = new URL(data, "https://checkout.tebex.io/");
    const response = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new Error("Tebex could not load this policy.");

    const document = parseDocument(await response.text());
    const main = DomUtils.findOne((element) => element.name === "main", document.children);
    const policy =
      main &&
      DomUtils.findOne(
        (element) => element.attribs.class?.split(/\s+/).includes("text-left") ?? false,
        main.children,
      );
    const heading = policy && DomUtils.findOne((element) => element.name === "h1", policy.children);
    if (!policy || !heading) throw new Error("Tebex returned an unexpected policy page.");

    DomUtils.removeElement(heading);
    return sanitizeHtml(renderHtml(policy.children), {
      allowedTags: [...sanitizeHtml.defaults.allowedTags, "u"],
      allowedAttributes: {
        "*": ["id"],
        a: ["href", "name"],
        ol: ["start", "type"],
        li: ["value"],
        td: ["colspan", "rowspan"],
        th: ["colspan", "rowspan", "scope"],
      },
      allowedSchemes: ["https", "http", "mailto", "tel"],
      transformTags: {
        a: (tagName, attribs) => {
          const href = attribs.href?.trim();
          if (!href || href.startsWith("#")) return { tagName, attribs };

          const destination = URL.parse(href, url);
          if (!destination) return { tagName, attribs: { ...attribs, href: "" } };
          if (
            destination.origin === url.origin &&
            ["/terms", "/privacy"].includes(destination.pathname)
          ) {
            const path = destination.pathname === "/privacy" ? "/terms/privacy" : "/terms";
            return {
              tagName,
              attribs: { ...attribs, href: path + destination.search + destination.hash },
            };
          }
          return { tagName, attribs: { ...attribs, href: destination.href } };
        },
      },
    });
  });
