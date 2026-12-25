import type { Metadata } from "next";
import ProsePage from "./ProsePage";
import content from "@/content/hts-updates.json";

export const metadata: Metadata = {
  title: content.title,
  description: content.description,
};

export default function HtsUpdatesPage() {
  return (
    <ProsePage
      content={content}
      toolHref="/hts-code-lookup/"
      toolVerb="Run the check in the HTS lookup"
      related={[
        {
          href: "/hts-code-lookup/",
          label: "HTS code lookup",
        },
        {
          href: "/hts-chapter-notes/",
          label: "How to read HTS chapter notes",
        },
      ]}
    />
  );
}
