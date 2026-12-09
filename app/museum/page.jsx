import MuseumChatShell from "../../components/MuseumChatShell.jsx";
import { MUSEUM_GUIDE_ID } from "../../lib/museum-guide.js";

export const metadata = {
  title: "Little De Rabbit · Deshou Palace Museum",
  description: "Explore Deshou Palace with the bilingual museum guide."
};

export default function MuseumPage() {
  return <div className="museum-experience"><MuseumChatShell initialPersonaId={MUSEUM_GUIDE_ID} /></div>;
}
