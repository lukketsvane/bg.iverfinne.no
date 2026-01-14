import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Background Remover - Local AI",
  description: "Bulk background removal with local AI processing. Your images never leave your device.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body style={{ margin: 0 }}>
        {children}
      </body>
    </html>
  );
}
