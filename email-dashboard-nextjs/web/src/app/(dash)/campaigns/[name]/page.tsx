import type { Metadata } from "next";
import { DetailView } from "@/components/detail";
import type { SearchParams } from "@/lib/filters";
import { loadPage, safeDecode } from "@/lib/page";

type Props = { params: Promise<{ name: string }>; searchParams: Promise<SearchParams> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: safeDecode((await params).name) };
}

export default async function CampaignPage({ params, searchParams }: Props) {
  const name = safeDecode((await params).name);
  const ctx = await loadPage(searchParams, { campaign: [name] });
  return <DetailView ctx={ctx} dim="campaign" name={name} backHref="/campaigns" breakdowns={["domain", "segment", "subject", "sender", "client"]} />;
}
