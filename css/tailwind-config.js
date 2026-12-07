// Shared Google Stitch Tailwind Configuration for SKILLNEST
// Preserves exact color tokens, spacing, typography, and border-radius values.
tailwind.config = {
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        "on-primary-fixed-variant": "#00513c",
        "surface-bright": "#f2fcf2",
        "surface-variant": "#dbe5dc",
        "surface-container-highest": "#dbe5dc",
        "surface-container-low": "#ecf6ed",
        "on-secondary-fixed-variant": "#274e43",
        "error-container": "#ffdad6",
        "inverse-primary": "#8ad6b7",
        "on-secondary-container": "#456c60",
        "tertiary-fixed-dim": "#f1be6f",
        "inverse-surface": "#29332c",
        "primary-fixed": "#a6f2d3",
        "surface-dim": "#d3ddd3",
        "primary": "#005b44",
        "surface-container-high": "#e1ebe1",
        "secondary-fixed": "#c1ecdd",
        "on-primary": "#ffffff",
        "error": "#ba1a1a",
        "secondary": "#3f665a",
        "surface-tint": "#196b52",
        "on-tertiary-container": "#ffe3be",
        "on-primary-container": "#aaf7d7",
        "on-surface-variant": "#3f4944",
        "primary-fixed-dim": "#8ad6b7",
        "on-secondary": "#ffffff",
        "tertiary": "#6c4800",
        "tertiary-container": "#886019",
        "on-surface": "#151e18",
        "surface-container-lowest": "#ffffff",
        "background": "#f2fcf2",
        "primary-container": "#26745b",
        "outline-variant": "#bec9c2",
        "on-tertiary-fixed": "#281800",
        "secondary-container": "#c1ecdd",
        "tertiary-fixed": "#ffddaf",
        "on-tertiary-fixed-variant": "#614000",
        "inverse-on-surface": "#e9f3ea",
        "outline": "#6f7974",
        "on-error-container": "#93000a",
        "on-tertiary": "#ffffff",
        "surface": "#f2fcf2",
        "surface-container": "#e6f1e7",
        "on-error": "#ffffff",
        "on-primary-fixed": "#002116",
        "on-background": "#151e18",
        "on-secondary-fixed": "#002019",
        "secondary-fixed-dim": "#a6cfc1"
      },
      borderRadius: {
        DEFAULT: "0.25rem",
        lg: "0.5rem",
        xl: "0.75rem",
        full: "9999px"
      },
      spacing: {
        "space-xl": "2.5rem",
        "gutter": "1.5rem",
        "space-lg": "1.5rem",
        "space-md": "1rem",
        "space-xs": "0.25rem",
        "margin": "2rem",
        "space-sm": "0.5rem",
        "margin-mobile": "1rem",
        "gutter-mobile": "1rem"
      },
      fontFamily: {
        "headline-md": ["Plus Jakarta Sans", "sans-serif"],
        "display-lg": ["Plus Jakarta Sans", "sans-serif"],
        "label-sm": ["Plus Jakarta Sans", "sans-serif"],
        "label-md": ["Plus Jakarta Sans", "sans-serif"],
        "headline-sm": ["Plus Jakarta Sans", "sans-serif"],
        "body-sm": ["Inter", "sans-serif"],
        "display-lg-mobile": ["Plus Jakarta Sans", "sans-serif"],
        "headline-lg": ["Plus Jakarta Sans", "sans-serif"],
        "headline-lg-mobile": ["Plus Jakarta Sans", "sans-serif"],
        "body-lg": ["Inter", "sans-serif"],
        "body-md": ["Inter", "sans-serif"]
      },
      fontSize: {
        "headline-md": ["clamp(1.15rem, 1.4vw + 0.75rem, 1.5rem)", { lineHeight: "1.3", letterSpacing: "-0.01em", fontWeight: "600" }],
        "display-lg": ["clamp(1.625rem, 3.8vw + 0.65rem, 3rem)", { lineHeight: "1.16", letterSpacing: "-0.03em", fontWeight: "700" }],
        "label-sm": ["11px", { lineHeight: "14px", letterSpacing: "0.04em", fontWeight: "700" }],
        "label-md": ["13px", { lineHeight: "16px", letterSpacing: "0.01em", fontWeight: "600" }],
        "headline-sm": ["clamp(1rem, 0.8vw + 0.8rem, 1.125rem)", { lineHeight: "1.38", letterSpacing: "0em", fontWeight: "600" }],
        "body-sm": ["12px", { lineHeight: "18px", letterSpacing: "0em", fontWeight: "400" }],
        "display-lg-mobile": ["clamp(1.5rem, 3vw + 0.5rem, 2rem)", { lineHeight: "1.22", letterSpacing: "-0.02em", fontWeight: "700" }],
        "headline-lg": ["clamp(1.375rem, 2.2vw + 0.7rem, 2rem)", { lineHeight: "1.24", letterSpacing: "-0.02em", fontWeight: "600" }],
        "headline-lg-mobile": ["clamp(1.2rem, 1.8vw + 0.65rem, 1.5rem)", { lineHeight: "1.3", letterSpacing: "-0.01em", fontWeight: "600" }],
        "body-lg": ["clamp(0.95rem, 0.5vw + 0.82rem, 1rem)", { lineHeight: "1.6", letterSpacing: "-0.01em", fontWeight: "400" }],
        "body-md": ["14px", { lineHeight: "22px", letterSpacing: "0em", fontWeight: "400" }]
      }
    }
  }
};

