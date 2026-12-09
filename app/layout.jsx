import "./globals.css";
import "./china-theme.css";
import "./imperial-tourmate.css";
import "./tourmate-polish.css";
import "./smart-trip-planner.css";
import "./editorial-tourmate.css";
import "./travel-toolkit.css";
import "./museum-experience.css";
import RecoveryRouter from "../components/RecoveryRouter.jsx";

export const metadata = {
  title: "Paeleap TourMate",
  description: "Plan memorable journeys across China with TourMate, your bilingual AI travel companion.",
  applicationName: "Paeleap TourMate"
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f5f0e6"
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body><RecoveryRouter />{children}</body>
    </html>
  );
}
