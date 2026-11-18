import ConsolidationLabelClient from "./ConsolidationLabelClient";

export default async function ConsolidationLabelPage({ params }: { params: Promise<{ publicId: string }> }) {
  const { publicId } = await params;
  return <ConsolidationLabelClient publicId={publicId} />;
}
