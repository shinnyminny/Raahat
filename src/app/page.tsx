import { redirect } from "next/navigation";
import CaseFlow from "@/components/CaseFlow";

export default function Home() {
  // Deploy the same repo a second time with SITE_MODE=portal to give the
  // sandbox insurer its own domain.
  if (process.env.SITE_MODE === "portal") redirect("/p");
  return <CaseFlow />;
}
