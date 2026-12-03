/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: '#f6f0e1',
        'paper-deep': '#ece3cc',
        ink: '#1f1a14',
        rule: '#b9ad94',
        stamp: '#c0272d',
        midori: '#007a43',
        shinkansen: '#005bac',
      },
      fontFamily: {
        serif: ['"Noto Serif JP"', '"Hiragino Mincho ProN"', '"Yu Mincho"', '"MS PMincho"', 'Georgia', 'serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', '"Courier New"', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 0 rgba(255,255,255,0.7) inset, 0 1px 2px rgba(31,26,20,0.18), 0 6px 14px -6px rgba(31,26,20,0.28)',
      },
    },
  },
  plugins: [],
};
