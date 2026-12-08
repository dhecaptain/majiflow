import { AppHome } from "@/components/app/app-home";

export const metadata = {
  title: "Order water",
  description: "Find a refill station near you on the map and order water to your door.",
  alternates: { canonical: "/app" },
};

export default function AppHomePage() {
  return <AppHome />;
}
