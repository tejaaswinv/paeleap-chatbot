import { redirect } from "next/navigation";
export default async function MuseumPage({ searchParams }) {
  const { artifact } = await searchParams;
  const url = new URL("https://paeleap-chatbot-test.vercel.app/?persona=little-de-rabbit");
  const exhibit = Array.isArray(artifact) ? artifact[0] : artifact;
  if (exhibit) url.searchParams.set("artifact", exhibit);
  redirect(url.toString());
}
