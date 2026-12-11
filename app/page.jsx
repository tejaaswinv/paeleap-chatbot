import { redirect } from "next/navigation";
import ChatShell from "../components/ChatShell.jsx";
import GuideSelector from "../components/GuideSelector.jsx";
import { MUSEUM_GUIDE_ID } from "../lib/museum-guide.js";

export default async function Home({ searchParams }) {
  const { persona, artifact } = await searchParams;
  const requested = Array.isArray(persona) ? persona[0] : persona;
  if (requested === MUSEUM_GUIDE_ID || (requested === undefined && artifact !== undefined)) {
    const url = new URL("https://paeleap-chatbot-test.vercel.app/");
    url.searchParams.set("persona", MUSEUM_GUIDE_ID);
    const exhibit = Array.isArray(artifact) ? artifact[0] : artifact;
    if (exhibit) url.searchParams.set("artifact", exhibit);
    redirect(url.toString());
  }
  if (requested !== undefined) return <ChatShell />;
  return <GuideSelector />;
}
