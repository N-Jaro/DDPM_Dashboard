/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"IBM Plex Sans Thai"', '"Inter"', "system-ui", "sans-serif"],
        kanit: ['"IBM Plex Sans Thai"', '"Inter"', "system-ui", "sans-serif"],
      },
      boxShadow: {
        "card-soft":
          "0 1px 2px rgba(15, 41, 66, 0.04), 0 4px 16px rgba(15, 41, 66, 0.05)",
        "card-hover":
          "0 4px 12px rgba(15, 41, 66, 0.08), 0 12px 28px rgba(15, 41, 66, 0.08)",
      },
    },
  },
  plugins: [],
};
