import type { Metadata } from "next";
import ProsePage from "./ProsePage";
import content from "@/content/cookies.json";

export const metadata: Metadata = {
  title: content.title,
  description: content.description,
};

export default function CookiesPage() {
  return <ProsePage content={content} toolHref="/" toolVerb="Look up an HS code now" />;
}
