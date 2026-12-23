'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import styles from './home.module.css';

export const scenes = [
  {
    poster: '/landing/silk.webp', video: '/landing/silk.mp4', water: .824, seconds: 8.5,
    hints: ['\u7ea2\u88d9\u63a0\u8fc7\u6e56\u9762\uff0c\u98ce\u5439\u8d77\u7ef8\u7f0e\uff0c\u8fdc\u5904\u662f\u96fe\u4e2d\u7684\u57ce\u5e02\u2026', '\u955c\u5934\u6cbf\u6c34\u9762\u5411\u524d\u63a8\u8fdb\uff0c\u7ea2\u7ef8\u5728\u5929\u9645\u7f13\u7f13\u5c55\u5f00\u2026'],
  },
  {
    poster: '/landing/tide.webp', water: .79, seconds: 12,
    hints: ['\u4e00\u53f6\u7ea2\u5e06\u9a76\u5165\u66ae\u8272\uff0c\u7fa4\u5c71\u5728\u8584\u96fe\u4e2d\u5c42\u5c42\u9690\u53bb\u2026', '\u843d\u65e5\u6620\u7ea2\u6c5f\u9762\uff0c\u98de\u9e1f\u63a0\u8fc7\u8fdc\u5c71\uff0c\u6c34\u58a8\u957f\u5377\u2026'],
  },
];

const Motion = createContext({
  index: 0, paused: false, running: false, reduced: false,
  select: (_index: number) => {}, pause: (_paused: boolean) => {},
});

export const useMotion = () => useContext(Motion);

export function LandingMotion({ children }: { children: ReactNode }) {
  const [index, select] = useState(0);
  const [paused, pause] = useState(false);
  const [visible, setVisible] = useState(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      setReduced(preference.matches);
      if (preference.matches) pause(true);
    };
    const visibility = () => setVisible(!document.hidden);
    update();
    visibility();
    preference.addEventListener('change', update);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      preference.removeEventListener('change', update);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, []);

  const running = visible && !paused;
  return (
    <Motion.Provider value={{ index, select, paused, pause, running, reduced }}>
      <div className={styles.home} data-still={!running}>{children}</div>
    </Motion.Provider>
  );
}
