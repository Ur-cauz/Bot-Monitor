import Dashboard from "@/components/Dashboard";
import SignIn from "@/components/SignIn";
import { isConfigured, isSignedIn } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function Home() {
  return (await isSignedIn()) ? <Dashboard /> : <SignIn ready={isConfigured()} />;
}
