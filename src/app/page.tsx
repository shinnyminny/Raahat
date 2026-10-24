import { redirect } from "next/navigation";

// "/" belongs to the landing page once it is merged in. Until then, send
// visitors to the app. SITE_MODE=portal makes a deployment serve only the
// sandbox insurer.
export default function Home() {
  redirect(process.env.SITE_MODE === "portal" ? "/p" : "/app");
}
