import type { Config } from "tailwindcss";
export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.ts"],
  theme: { extend: {
    colors: { obsidian: "#090A0F", card: "#11131A", card2: "#161924" },
    fontFamily: { sans: ["'Plus Jakarta Sans'", "Inter", "sans-serif"], mono: ["'JetBrains Mono'", "monospace"] },
    keyframes: { wave: { "0%,100%": { transform: "scaleY(.35)" }, "50%": { transform: "scaleY(1)" } } },
    animation: { wave: "wave 1.1s ease-in-out infinite" },
  } },
} satisfies Config;
