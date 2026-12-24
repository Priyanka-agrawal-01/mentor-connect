// The site's colours and fonts. Load this right after the Tailwind script.
tailwind.config = {
    theme: {
        extend: {
            colors: {
                // Greens: page backgrounds (50), borders (200), quieter text (600), main colour (900), text (950)
                leaf: {
                    50: '#EEF5EC',
                    100: '#E1ECDD',
                    200: '#CFE6C9',
                    400: '#7A9682',
                    600: '#46604F',
                    800: '#1E5C40',
                    900: '#14452F',
                    950: '#14352A'
                },
                // Yellows: main buttons (400), progress bars (500), text on yellow (900)
                sun: {
                    200: '#FFE3A3',
                    300: '#FFD676',
                    400: '#FFC94D',
                    500: '#F0B429',
                    900: '#5A3B00'
                }
            },
            fontFamily: {
                sans: ['Figtree', 'system-ui', 'sans-serif'],
                display: ['"Bricolage Grotesque"', 'Figtree', 'system-ui', 'sans-serif']
            }
        }
    }
};
