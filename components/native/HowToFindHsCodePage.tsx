import type { Metadata } from "next";
import ProsePage from "./ProsePage";
import content from "@/content/how-to-find-hs-code.json";

export const metadata: Metadata = {
  title: content.title,
  description: content.description,
};

export default function HowToFindHsCodePage() {
  return (
    <ProsePage
      content={content}
      toolHref="/hts-code-lookup/"
      toolVerb="Try the lookup as you read"
      related={[
        {
          href: "/how-hs-codes-are-assigned/",
          label: "How HS codes are assigned and classified",
        },
        {
          href: "/hts-chapter-notes/",
          label: "How to read HTS chapter notes",
        },
      ]}
    />
  );
}
