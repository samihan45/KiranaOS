import "./style.css";
export const metadata = {
  title: "KiranaOS • Neighbourhood retail",
  description: "Groceries, checkout and stock in one place",
  manifest: "/manifest.webmanifest",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
