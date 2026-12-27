import "leaflet/dist/leaflet.css";
import "@fontsource-variable/dm-sans/index.css";
import "@fontsource-variable/manrope/index.css";
import "./style.css";
import "./future.css";
export const metadata = {
  title: "Twiggy Genie • Food ordering",
  description:
    "Find food, review your cart and track your simulated order with Genie.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
