/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./web/index.html', './web/js/**/*.js'],
  theme: {
    extend: {
      fontFamily: { sans: ['-apple-system', 'BlinkMacSystemFont', '"SF Pro Text"', '"Segoe UI"', 'Roboto', 'sans-serif'] },
      colors: {
        ios: { bg: '#F2F2F7', card: '#FFFFFF', blue: '#007AFF', green: '#34C759', orange: '#FF9500', red: '#FF3B30', purple: '#AF52DE', gray: '#8E8E93', sep: '#E5E5EA' },
      },
    },
  },
  plugins: [],
};
