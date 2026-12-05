import { redirect } from "next/navigation";
import { getCurrentStaff } from "@/server/auth";
import NewDeliveryClient from "./NewDeliveryClient";

export default async function NewDeliveryPage() {
  const staff = await getCurrentStaff();
  if (!staff?.permissionCodes.split(",").includes("deliveries.confirm")) redirect("/operacion");
  return <NewDeliveryClient canAttachEvidence={staff.permissionCodes.split(",").includes("deliveries.record_evidence")} />;
}
