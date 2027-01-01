/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './journey/index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { tcg: ['EssentiarumTCG'] },
      colors: { ink: '#080a0f', surface: '#0b0e14' },
    },
  },
  plugins: [],
};
