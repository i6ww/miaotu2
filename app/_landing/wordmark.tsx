import styles from './home.module.css';

// Brush guides use the original lettering scaled to a 870-unit canvas.
const strokes = [
  'M122 23 Q100 50 49 71',
  'M37 134 Q113 87 151 94 L152 125',
  'M101 66 L104 260',
  'M106 111 Q62 189 1 230',
  'M105 139 L145 165',
  'M206 20 L201 137',
  'M251 78 L292 108',
  'M248 115 Q193 234 102 263',
  'M396 47 L381 225',
  'M418 20 Q503 -3 551 19 L560 224 Q553 282 504 239',
  'M466 18 L410 95',
  'M448 39 L498 53 Q457 114 405 137',
  'M445 76 L523 107',
  'M459 125 L485 141',
  'M456 165 L485 180',
  'M418 222 L523 205',
];

export default function Wordmark({ brand, subtitle }: { brand: string; subtitle?: string }) {
  return (
    <div className={styles.wordmark}>
      <h1>
        <svg viewBox="0 0 870 282" role="img" aria-label={brand}>
          <defs>
            <mask id="brush">
              <g fill="none" stroke="white" strokeWidth="46" strokeLinecap="round">
                {strokes.map((d, i) => (
                  <path key={d} d={d} pathLength="1" style={{ animationDelay: (200 + i * 57) + 'ms' }} />
                ))}
              </g>
              <rect width="596" height="282" fill="white" />
              <rect x="596" width="274" height="282" fill="white" />
            </mask>
          </defs>
          <image href="/landing/wordmark.svg" width="870" height="282" mask="url(#brush)" />
        </svg>
      </h1>
      {subtitle && <p>{subtitle}</p>}
    </div>
  );
}
