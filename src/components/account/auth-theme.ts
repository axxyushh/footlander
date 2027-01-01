/** Clerk's forms in Footlander's colours, type and corners. Values match the tokens in globals.css. */
export const authTheme = {
  options: { logoImageUrl: "/brand/mark.svg", logoPlacement: "inside", socialButtonsVariant: "blockButton", socialButtonsPlacement: "bottom" },
  variables: {
    colorPrimary: "#c8f031", colorPrimaryForeground: "#1a2200", colorBackground: "#171b19", colorForeground: "#f1f4ef", colorMutedForeground: "#c3ccc6", colorNeutral: "#f1f4ef", colorInput: "#101312", colorInputForeground: "#f1f4ef", colorDanger: "#f4645c", colorSuccess: "#3aa364", colorWarning: "#f5b740",
    fontFamily: '"Figtree Variable", "Avenir Next", system-ui, sans-serif', borderRadius: "5px", fontSize: "1rem",
  },
  elements: {
    cardBox: { boxShadow: "none", border: "1px solid #2d3531", borderRadius: "8px" },
    card: { boxShadow: "none" },
    headerTitle: { fontFamily: '"Jost Variable", "Futura", sans-serif', fontSize: "1.625rem", fontWeight: 600 },
    logoImage: { height: "2.75rem" },
    formButtonPrimary: { minHeight: "2.75rem", fontWeight: 700, boxShadow: "none", textTransform: "none" },
    formFieldInput: { minHeight: "2.75rem", border: "1px solid #47524c" },
    socialButtonsBlockButton: { minHeight: "2.75rem", border: "1px solid #47524c" },
    footerActionLink: { color: "#c8f031" },
  },
} as const;
