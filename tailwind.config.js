/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Semantic palette — values live in src/index.css as raw RGB triplets
        // so Tailwind's /opacity modifier works: `bg-gold/10`.
        obsidian: 'rgb(var(--c-obsidian) / <alpha-value>)', // page background #0b0d12
        surface: 'rgb(var(--c-surface) / <alpha-value>)', // raised panel     #12151d
        surface2: 'rgb(var(--c-surface-2) / <alpha-value>)', // hover surface  #1a1f2c
        line: 'rgb(var(--c-line) / <alpha-value>)', // hairline border   #232834
        line2: 'rgb(var(--c-line-2) / <alpha-value>)', // stronger border  #333a4b
        ink: 'rgb(var(--c-ink) / <alpha-value>)', // primary text     #f3f2ee
        mute: 'rgb(var(--c-mute) / <alpha-value>)', // secondary text   #9199a6
        dim: 'rgb(var(--c-dim) / <alpha-value>)', // tertiary text    #5c6470
        gold: 'rgb(var(--c-gold) / <alpha-value>)', // brand bronze     #d99b38
        gold2: 'rgb(var(--c-gold-2) / <alpha-value>)', // brand highlight #f0b043
        ok: 'rgb(var(--c-emerald) / <alpha-value>)',
        warn: 'rgb(var(--c-amber) / <alpha-value>)',
        bad: 'rgb(var(--c-red) / <alpha-value>)',
        info: 'rgb(var(--c-sky) / <alpha-value>)',

        // Legacy shadcn-style aliases (kept so older class names still resolve)
        border: 'rgb(var(--c-line) / <alpha-value>)',
        input: 'rgb(var(--c-line) / <alpha-value>)',
        ring: 'rgb(var(--c-gold) / <alpha-value>)',
        background: 'rgb(var(--c-obsidian) / <alpha-value>)',
        foreground: 'rgb(var(--c-ink) / <alpha-value>)',
        primary: {
          DEFAULT: 'rgb(var(--c-gold) / <alpha-value>)',
          foreground: 'rgb(var(--c-obsidian) / <alpha-value>)',
        },
        secondary: {
          DEFAULT: 'rgb(var(--c-surface-2) / <alpha-value>)',
          foreground: 'rgb(var(--c-ink) / <alpha-value>)',
        },
        destructive: {
          DEFAULT: 'rgb(var(--c-red) / <alpha-value>)',
          foreground: 'rgb(var(--c-obsidian) / <alpha-value>)',
        },
        muted: {
          DEFAULT: 'rgb(var(--c-surface-2) / <alpha-value>)',
          foreground: 'rgb(var(--c-mute) / <alpha-value>)',
        },
        accent: {
          DEFAULT: 'rgb(var(--c-surface-2) / <alpha-value>)',
          foreground: 'rgb(var(--c-ink) / <alpha-value>)',
        },
        card: {
          DEFAULT: 'rgb(var(--c-surface) / <alpha-value>)',
          foreground: 'rgb(var(--c-ink) / <alpha-value>)',
        },
      },

      borderRadius: {
        xs: '0.375rem',
        sm: '0.5rem',
        DEFAULT: '0.75rem',
        md: '0.875rem',
        lg: '1rem',
        xl: '1.25rem',
        '2xl': '1.5rem',
        '3xl': '2rem',
      },

      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
      },

      boxShadow: {
        soft: '0 1px 2px rgba(0,0,0,.4), 0 8px 24px -12px rgba(0,0,0,.6)',
        lift: '0 2px 4px rgba(0,0,0,.35), 0 18px 40px -18px rgba(0,0,0,.75)',
        glow: '0 0 0 1px rgb(var(--c-gold) / .25), 0 8px 30px -10px rgb(var(--c-gold) / .45)',
        'inner-fade': 'inset 0 -40px 40px -30px rgba(0,0,0,.85)',
      },

      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translate3d(0,14px,0)' },
          '100%': { opacity: '1', transform: 'translate3d(0,0,0)' },
        },
        'fade-in': { '0%': { opacity: '0' }, '100%': { opacity: '1' } },
        'scale-in': {
          '0%': { opacity: '0', transform: 'scale(.96) translate3d(0,10px,0)' },
          '100%': { opacity: '1', transform: 'scale(1) translate3d(0,0,0)' },
        },
        'sheet-up': {
          '0%': { transform: 'translate3d(0,100%,0)' },
          '100%': { transform: 'translate3d(0,0,0)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-400px 0' },
          '100%': { backgroundPosition: '400px 0' },
        },
        'pulse-soft': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '.55' },
        },
        'spin-slow': { to: { transform: 'rotate(360deg)' } },
        'draw-in': {
          '0%': { strokeDashoffset: 'var(--dash, 1200)' },
          '100%': { strokeDashoffset: '0' },
        },
        float: {
          '0%, 100%': { transform: 'translate3d(0,0,0)' },
          '50%': { transform: 'translate3d(0,-8px,0)' },
        },
      },

      animation: {
        'fade-up': 'fade-up .55s cubic-bezier(.22,1,.36,1) both',
        'fade-in': 'fade-in .35s ease both',
        'scale-in': 'scale-in .32s cubic-bezier(.22,1,.36,1) both',
        'sheet-up': 'sheet-up .38s cubic-bezier(.22,1,.36,1) both',
        shimmer: 'shimmer 1.6s linear infinite',
        'pulse-soft': 'pulse-soft 2s ease-in-out infinite',
        'spin-slow': 'spin-slow 14s linear infinite',
        float: 'float 6s ease-in-out infinite',
      },

      transitionTimingFunction: {
        out: 'cubic-bezier(.22,1,.36,1)',
        spring: 'cubic-bezier(.34,1.56,.64,1)',
      },
    },
  },
  plugins: [],
};
