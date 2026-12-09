/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      boxShadow: {
        xs: '0 1px 2px 0 rgb(0 0 0 / 0.05)',
      },
      backdropBlur: {
        xs: '2px',
      },
      borderWidth: {
        3: '3px',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
      },
      animation: {
        fadeIn: 'fadeIn 0.3s ease-out',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        // Paleta Corporativa BM Construcciones Nicaragua
        precision: {
          // Primary: #1D2B4E (BM Navy Corporativo)
          primary: '#1D2B4E',
          'primary-hover': '#14203C',
          'primary-light': '#EEF2F8',
          'primary-dark': '#0F182E',

          // Secondary: #4A5568 (BM Acero / Gris Industrial)
          secondary: '#4A5568',
          'secondary-hover': '#374151',
          'secondary-light': '#F1F5F9',
          'secondary-dark': '#1F2937',

          // Tertiary: #FDC62B (BM Dorado Construcción)
          tertiary: '#FDC62B',
          'tertiary-hover': '#E5A800',
          'tertiary-light': '#FFF8E1',
          'tertiary-dark': '#9A6F00',

          // Neutral: #6E6E6E (Gris Neutro BM)
          neutral: '#6E6E6E',
          'neutral-light': '#F4F6F9',
          'neutral-border': '#DCE2EC',
          'neutral-dark': '#1D2B4E',

          // Fondos del sistema
          canvas: '#F4F6F9',
          card: '#FFFFFF',
        }
      },
      // Tailwind 3.4 no trae el paso 4.5; los iconos del login usan w-4.5 / h-4.5 (1.125rem = 18px).
      spacing: {
        4.5: '1.125rem',
      },
    },
  },
  plugins: [],
}
