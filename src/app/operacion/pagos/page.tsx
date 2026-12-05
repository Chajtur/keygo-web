import { redirect } from "next/navigation";
import { getCurrentStaff } from "@/server/auth";
import PaymentReviewClient from "./PaymentReviewClient";

export default async function PaymentReviewPage() {
  const staff = await getCurrentStaff();
  if (!staff?.permissionCodes.split(",").includes("payments.review")) redirect("/operacion");
  return <PaymentReviewClient />;
}
