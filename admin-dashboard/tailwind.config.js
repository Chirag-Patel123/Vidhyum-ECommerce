/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', "system-ui", "-apple-system", "sans-serif"],
      },
      colors: {
        modernize: {
          primary: "#5D87FF",
          primaryDark: "#4570EA",
          primaryLight: "#ECF2FF",
          secondary: "#49BEFF",
          secondaryLight: "#E8F7FF",
          success: "#13DEB9",
          successLight: "#E6FFFA",
          warning: "#FFAE1F",
          warningLight: "#FEF5E5",
          error: "#FA896B",
          errorLight: "#FDEDE8",
          navy: "#001644",
          ink: "#2A3547",
          muted: "#5A6A85",
          border: "#E5EAEF",
          canvas: "#F5F7FA",
        },
      },
      boxShadow: {
        card: "0 0 24px 0 rgba(76, 87, 125, 0.06)",
      },
    },
  },
  plugins: [],
};
