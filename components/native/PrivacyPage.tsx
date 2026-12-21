import type { Metadata } from "next";
import ProsePage from "./ProsePage";
import content from "@/content/privacy.json";

export const metadata: Metadata = {
  title: content.title,
  description: content.description,
};

export default function PrivacyPage() {
  return <ProsePage content={content} toolHref="/" toolVerb="Look up an HS code now" />;
}
