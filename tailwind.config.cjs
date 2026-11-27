/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'Segoe UI', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Cascadia Code', 'Consolas', 'monospace']
      },
      colors: {
        canvas: '#09090B',
        surface: '#111113',
        elevated: '#18181B',
        border: '#27272A'
      }
    }
  },
  plugins: []
};
