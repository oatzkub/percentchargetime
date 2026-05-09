import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BYD Dolphin Extended — คำนวณเวลาชาร์จ",
  description:
    "คำนวณเวลาชาร์จ DC Fast Charging สำหรับ BYD Dolphin Extended 60.48 kWh",
  icons: { icon: "/favicon.ico" },
  openGraph: {
    title: "BYD Dolphin Extended Charging Calculator",
    description: "คำนวณเวลาชาร์จ DC Fast Charging",
    type: "website",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#060912",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="th">
      <body>{children}</body>
    </html>
  );
}
