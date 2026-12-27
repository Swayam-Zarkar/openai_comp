/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        // Existing Krikbuzz brand tokens
        pitch: {
          950: '#0A1210',
          900: '#0C1A14',
          800: '#111C19',
          700: '#182823',
        },
        line: '#1F352E',
        gold: '#FFC107',
        live: '#FF3B30',
        emeraldAccent: '#10B981',
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      fontFamily: {
        sans: ['"Geist Variable"', 'system-ui', '-apple-system', 'sans-serif'],
      },
      keyframes: {
        'sheet-in-bottom': {
          from: { transform: 'translateY(100%)', opacity: '0.6' },
          to: { transform: 'translateY(0)', opacity: '1' },
        },
        'sheet-in-right': {
          from: { transform: 'translateX(100%)', opacity: '0.6' },
          to: { transform: 'translateX(0)', opacity: '1' },
        },
        'backdrop-in': {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
      },
      animation: {
        'sheet-in-bottom': 'sheet-in-bottom 220ms cubic-bezier(0.2, 0, 0, 1)',
        'sheet-in-right': 'sheet-in-right 220ms cubic-bezier(0.2, 0, 0, 1)',
        'backdrop-in': 'backdrop-in 180ms ease-out',
      },
    },
  },
  plugins: [],
};
