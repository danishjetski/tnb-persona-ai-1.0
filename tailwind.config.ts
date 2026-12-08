import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        navy: "#0F172A",
        crimson: "#DC2626",
      },
    },
  },
  plugins: [],
};

export default config;
