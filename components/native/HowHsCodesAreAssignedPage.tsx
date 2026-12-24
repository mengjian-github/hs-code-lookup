import ProsePage from "./ProsePage";
import content from "@/content/how-hs-codes-are-assigned.json";

/**
 * Renders the approved guide copy in content/how-hs-codes-are-assigned.json
 * verbatim through the same reading-page components as /how-to-find-hs-code/.
 */
export default function HowHsCodesAreAssignedPage() {
  return (
    <ProsePage
      content={content}
      toolHref="/hts-code-lookup/"
      toolVerb="Try the HTS code lookup"
      related={{
        href: "/hts-chapter-notes/",
        label: "How to read HTS chapter notes (and verify them on real codes)",
      }}
    />
  );
}
