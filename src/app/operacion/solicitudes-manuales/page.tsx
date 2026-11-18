import ManualDispatchRequestClient from "./ManualDispatchRequestClient";
import { redirect } from "next/navigation";
import { getCurrentStaff } from "@/server/auth";

export default async function ManualDispatchRequestsPage() {
  const staff = await getCurrentStaff();
  if (!staff?.permissionCodes.split(",").includes("shipments.request_on_behalf")) redirect("/operacion");
  return <ManualDispatchRequestClient />;
}
