import ChatShell from "../components/ChatShell.jsx";
import MuseumChatShell from "../components/MuseumChatShell.jsx";
import GuideSelector from "../components/GuideSelector.jsx";
import { MUSEUM_GUIDE_ID } from "../lib/museum-guide.js";
import { CHINA_TRAVEL_SLUG, DEFAULT_PERSONA_ID } from "../lib/client/personas.js";

export async function generateMetadata({ searchParams }) {
  const { persona, artifact } = await searchParams;
  const requested = Array.isArray(persona) ? persona[0] : persona;
  if (requested === MUSEUM_GUIDE_ID || (requested === undefined && artifact !== undefined)) {
    return { title: "Tourmate · 小德兔 Museum Guide", description: "Explore Deshou Palace with Little De Rabbit." };
  }
  if ([CHINA_TRAVEL_SLUG, DEFAULT_PERSONA_ID].includes(requested)) {
    return { title: "TourMate · China Travel Assistant", description: "Plan a trip in China with TourMate." };
  }
  return { title: "TourMate · Travel & Museum Guides", description: "Choose TourMate for travel in China or Little De Rabbit for the Deshou Palace museum." };
}

export default async function Home({ searchParams }) {
  const { persona, artifact } = await searchParams;
  const requested = Array.isArray(persona) ? persona[0] : persona;
  if (requested === MUSEUM_GUIDE_ID || (requested === undefined && artifact !== undefined)) {
    return <div className="museum-experience"><MuseumChatShell /></div>;
  }
  if (requested !== undefined) return <ChatShell />;
  return <GuideSelector />;
}
