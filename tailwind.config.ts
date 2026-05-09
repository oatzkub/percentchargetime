import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        cyan: { neon: "#00d4ff" },
        green: { neon: "#00ff9d" },
        navy: {
          900: "#060912",
          800: "#0a0f1e",
          700: "#0f1628",
          600: "#151e35",
          500: "#1c2745",
        },
      },
      fontFamily: {
        oxanium: ["Oxanium", "monospace"],
        sarabun: ["Sarabun", "sans-serif"],
      },
    },
  },
  plugins: [],
};
export default config;
