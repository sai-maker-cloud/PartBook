/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif']
      },
      colors: {
        pb: {
          white: '#FFFFFF',
          surface: '#F8F9FA',
          black: '#000000',
          charcoal: '#1A1A1A',
          border: '#E5E5E5',
          muted: '#A3A3A3',
          secondary: '#525252'
        }
      }
    }
  },
  plugins: []
};
