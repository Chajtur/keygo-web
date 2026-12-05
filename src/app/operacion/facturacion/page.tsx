import { redirect } from "next/navigation";
import { getCurrentStaff } from "@/server/auth";
import FinalInvoicesClient from "./FinalInvoicesClient";

export default async function FinalInvoicesPage() {
  const staff = await getCurrentStaff();
  if (!staff?.permissionCodes.split(",").includes("invoices.finalize")) redirect("/operacion");
  return <FinalInvoicesClient />;
}
