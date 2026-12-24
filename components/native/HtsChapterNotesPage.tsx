import type { Metadata } from "next";
import ProsePage from "./ProsePage";
import content from "@/content/hts-chapter-notes.json";

export const metadata: Metadata = {
  title: content.title,
  description: content.description,
};

/**
 * Renders the approved guide copy in content/hts-chapter-notes.json verbatim
 * through the same reading-page components as /how-to-find-hs-code/.
 */
export default function HtsChapterNotesPage() {
  return (
    <ProsePage
      content={content}
      toolHref="/hts-code-lookup/"
      toolVerb="Verify the notes on a real code"
      related={[
        {
          href: "/how-to-find-hs-code/",
          label: "How to find an HS code for your product",
        },
        {
          href: "/how-hs-codes-are-assigned/",
          label: "How HS codes are assigned and classified",
        },
      ]}
    />
  );
}
