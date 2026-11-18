import CustomerDetailsClient from "./CustomerDetailsClient";

export default async function CustomerDetailsPage({ params }: { params: Promise<{ publicId: string }> }) {
  const { publicId } = await params;
  return <CustomerDetailsClient key={publicId} publicId={publicId} />;
}
