import type { Metadata } from "next";
import {
  Rubik,
  Domine,
  Ribeye_Marrow,
  Homemade_Apple,
  Righteous,
  MuseoModerno,
} from "next/font/google";
import "./globals.css";
import Providers from "./providers";

const rubik = Rubik({
  subsets: ["latin"],
  variable: "--font-rubik",
});

const domine = Domine({
  subsets: ["latin"],
  variable: "--font-domine",
});

const ribeyeMarrow = Ribeye_Marrow({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-ribeye",
});

const homemadeApple = Homemade_Apple({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-homemade-apple",
});

const righteous = Righteous({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-righteous",
});

const museoModerno = MuseoModerno({
  subsets: ["latin"],
  variable: "--font-museo-moderno",
});

export const metadata: Metadata = {
  title: "pulseline",
  description: "connecting lifeline together — one connected healthcare highway for India",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${rubik.variable} ${domine.variable} ${ribeyeMarrow.variable} ${homemadeApple.variable} ${righteous.variable} ${museoModerno.variable}`}
    >
      <body className="font-sans antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
