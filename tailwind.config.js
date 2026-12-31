/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        /**
         * Thème unique SORAHNEX — celui de la landing :
         * violet #8B2BFF, magenta #E0248F, rose #FF5FA8, orange #FF8A3D en
         * accent ponctuel, fonds noirs profonds sans dominante bleue.
         * `brand` est le violet de marque ; `rose` et `magenta` les accents
         * chauds ; `gris` remplace l'ancien gris ardoise par un neutre chaud.
         */
        ink: '#04070b',
        panel: '#0a0f15',
        panel2: '#101820',
        line: 'rgba(165,205,226,0.13)',
        brand: {
          50: '#ecfeff',
          100: '#cffafe',
          200: '#a5f3fc',
          300: '#67e8f9',
          400: '#22d3ee',
          500: '#06b6d4',
          600: '#0891b2',
          700: '#0e7490',
          800: '#155e75',
          900: '#164e63',
          950: '#083344',
        },
        rose: {
          50: '#fff0f7',
          100: '#ffdcea',
          200: '#ffb9d5',
          300: '#ff8fc0',
          400: '#ff77b4',
          500: '#ff5fa8',
          600: '#e0248f',
          700: '#bc1a75',
          800: '#94125c',
          900: '#6c0b43',
          950: '#3d0626',
        },
        magenta: {
          300: '#ff8fc0',
          400: '#f5589f',
          500: '#e0248f',
          600: '#bc1a75',
          700: '#94125c',
        },
        gris: {
          50: '#f5f9fb',
          100: '#e9f1f5',
          200: '#d7e3eb',
          300: '#b8c9d6',
          400: '#94aabd',
          500: '#75899c',
          600: '#5a6d7f',
          700: '#435363',
          800: '#2e3b47',
          900: '#1b2631',
          950: '#0c141c',
        },
        accent: '#2dd4bf',
        // Les échelles `violet`/`indigo` héritées pointent sur le violet de
        // marque : un seul violet dans tout le SaaS, jamais le violet bleuté.
        violet: {
          50: '#f4ebff',
          100: '#e9d6ff',
          200: '#d3aeff',
          300: '#b57dff',
          400: '#9a4dff',
          500: '#8b2bff',
          600: '#7420d6',
          700: '#5c18ab',
          800: '#451280',
          900: '#2e0b55',
          950: '#1a0630',
        },
        indigo: {
          50: '#f4ebff',
          100: '#e9d6ff',
          200: '#d3aeff',
          300: '#b57dff',
          400: '#9a4dff',
          500: '#8b2bff',
          600: '#7420d6',
          700: '#5c18ab',
          800: '#451280',
          900: '#2e0b55',
          950: '#1a0630',
        },
      },
      fontFamily: {
        sans: ['DM Sans', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['Space Grotesk', 'DM Sans', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        glow: '0 18px 48px -22px rgba(34,211,238,0.5)',
        card: '0 12px 40px -18px rgba(0,0,0,0.8)',
      },
      keyframes: {
        float: { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-12px)' } },
        shimmer: { '100%': { transform: 'translateX(100%)' } },
        fadeUp: { '0%': { opacity: '0', transform: 'translateY(8px)' }, '100%': { opacity: '1', transform: 'translateY(0)' } },
        fadeRight: { '0%': { opacity: '0', transform: 'translateX(-14px)' }, '100%': { opacity: '1', transform: 'translateX(0)' } },
        aurora: {
          '0%,100%': { transform: 'translate3d(0,0,0) scale(1)', opacity: '0.55' },
          '50%': { transform: 'translate3d(3%, -4%, 0) scale(1.12)', opacity: '0.85' },
        },
        pulseGlow: {
          '0%,100%': { opacity: '0.35', transform: 'scale(0.96)' },
          '50%': { opacity: '0.7', transform: 'scale(1.04)' },
        },
        marquee: { '0%': { transform: 'translateX(0)' }, '100%': { transform: 'translateX(-50%)' } },
        riseIn: {
          '0%': { opacity: '0', transform: 'translateY(18px) scale(0.985)' },
          '100%': { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
      },
      animation: {
        float: 'float 6s ease-in-out infinite',
        shimmer: 'shimmer 1.6s infinite',
        fadeUp: 'fadeUp 0.35s ease-out both',
        fadeRight: 'fadeRight 0.5s ease-out both',
        aurora: 'aurora 16s ease-in-out infinite',
        pulseGlow: 'pulseGlow 7s ease-in-out infinite',
        marquee: 'marquee 32s linear infinite',
        riseIn: 'riseIn 0.7s cubic-bezier(0.22,1,0.36,1) both',
      },
    },
  },
  plugins: [],
};
