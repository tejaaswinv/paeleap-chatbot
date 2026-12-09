import ChatShell from "../components/ChatShell.jsx";
import MuseumChatShell from "../components/MuseumChatShell.jsx";
import { MUSEUM_GUIDE_ID } from "../lib/museum-guide.js";

export default async function Home({ searchParams }) {
  const { persona, artifact } = await searchParams;
  const requested = Array.isArray(persona) ? persona[0] : persona;
  if (requested === MUSEUM_GUIDE_ID || (requested === undefined && artifact !== undefined)) {
    return <div className="museum-experience"><MuseumChatShell initialPersonaId={MUSEUM_GUIDE_ID} /></div>;
  }
  return <ChatShell />;
}
