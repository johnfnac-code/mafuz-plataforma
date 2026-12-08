import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: ["./pages/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
    container: {
      center: true,
      // Padding menor no mobile (16px por lado) escalando até 2rem no desktop
      padding: {
        DEFAULT: "1rem",
        sm: "1.5rem",
        lg: "2rem",
      },
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      fontFamily: {
        sans: ["Hanken Grotesk", "-apple-system", "BlinkMacSystemFont", "system-ui", "sans-serif"],
        display: ["Jost", "Futura", "Century Gothic", "system-ui", "sans-serif"],
        // A MAFUZ não usa serifa: o antigo "serif" passa a ser a geométrica fina da marca.
        serif: ["Jost", "Futura", "Century Gothic", "system-ui", "sans-serif"],
        // Itálico de acento (frases da abertura, assinaturas): Bodoni Moda, alto contraste de moda e joalheria.
        italico: ["\"Bodoni Moda\"", "\"Didot\"", "\"Bodoni 72\"", "Georgia", "serif"],
        // Serifada clássica (estilo Times), para frases e títulos editoriais.
        elegante: ["\"Cormorant Garamond\"", "\"Times New Roman\"", "Times", "serif"],
      },
      colors: {
        // Estados do painel (src/index.css): text-ok, bg-atencao/10, border-info/30...
        ok: "hsl(var(--estado-ok) / <alpha-value>)",
        atencao: "hsl(var(--estado-atencao) / <alpha-value>)",
        info: "hsl(var(--estado-info) / <alpha-value>)",
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
        "off-white": {
          DEFAULT: "hsl(var(--off-white))",
          muted: "hsl(var(--off-white-muted))",
          dark: "hsl(var(--off-white-dark))",
        },
        charcoal: {
          DEFAULT: "hsl(var(--charcoal))",
          light: "hsl(var(--charcoal-light))",
        },
        obsidian: "hsl(var(--obsidian))",
        ink: "hsl(var(--ink))",
        graphite: "hsl(var(--graphite))",
        stone: "hsl(var(--stone))",
        paper: "hsl(var(--paper))",
        line: "hsl(var(--line))",
      },
      borderRadius: {
        // Linguagem MAFUZ: cantos retos. Todas as escalas colapsam em 2px.
        sm: "1px",
        DEFAULT: "2px",
        md: "2px",
        lg: "var(--radius)",
        xl: "2px",
        "2xl": "2px",
        "3xl": "2px",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0", opacity: "0" },
          to: { height: "var(--radix-accordion-content-height)", opacity: "1" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)", opacity: "1" },
          to: { height: "0", opacity: "0" },
        },
        "fade-in": {
          "0%": { opacity: "0", transform: "translateY(20px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "fade-in-slow": {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        "slide-up": {
          "0%": { opacity: "0", transform: "translateY(40px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
        "pulse-glow": {
          "0%, 100%": { boxShadow: "0 0 20px hsla(0, 0%, 100%, 0.1)" },
          "50%": { boxShadow: "0 0 40px hsla(0, 0%, 100%, 0.2)" },
        },
        float: {
          "0%, 100%": { transform: "translateY(0px)" },
          "50%": { transform: "translateY(-10px)" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "fade-in": "fade-in 0.8s ease-out forwards",
        "fade-in-slow": "fade-in-slow 1.2s ease-out forwards",
        "slide-up": "slide-up 0.6s ease-out forwards",
        shimmer: "shimmer 3s infinite linear",
        "pulse-glow": "pulse-glow 3s infinite ease-in-out",
        float: "float 6s infinite ease-in-out",
      },
      backgroundImage: {
        "gradient-radial": "radial-gradient(var(--tw-gradient-stops))",
        "gradient-white": "linear-gradient(135deg, hsl(0 0% 95%), hsl(0 0% 85%))",
        "shimmer-white": "linear-gradient(90deg, transparent 0%, hsla(0, 0%, 100%, 0.05) 50%, transparent 100%)",
      },
    },
  },
  plugins: [require("tailwindcss-animate"), require("@tailwindcss/typography")],
} satisfies Config;
