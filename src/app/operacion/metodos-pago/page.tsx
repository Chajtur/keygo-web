import { redirect } from "next/navigation";
import { getCurrentStaff } from "@/server/auth";
import PaymentMethodsClient from "./PaymentMethodsClient";

export default async function PaymentMethodsPage() {
  const staff = await getCurrentStaff();
  if (!staff?.permissionCodes.split(",").includes("payments.methods_manage")) redirect("/operacion");
  return <PaymentMethodsClient />;
}
