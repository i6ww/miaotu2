'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { scenes, useMotion } from './motion';
import { attachWater } from './water';
import styles from './home.module.css';

function Scene({ id }: { id: number }) {
  const { index, reduced, running } = useMotion();
  const scene = scenes[id];
  const active = id === index;
  const player = useRef<HTMLVideoElement>(null);
  const poster = useRef<HTMLImageElement>(null);
  const water = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const video = player.current;
    if (!video || failed) return;
    if (!active) {
      const timer = window.setTimeout(() => {
        video.pause();
        if (video.currentTime) video.currentTime = 0;
      }, running && !reduced ? 1500 : 0);
      return () => window.clearTimeout(timer);
    }
    if (!running) {
      video.pause();
      return;
    }
    let cancelled = false;
    void video.play().catch(() => {
      if (!cancelled) setFailed(true);
    });
    return () => { cancelled = true; };
  }, [active, running, failed, reduced]);

  useEffect(() => {
    if (!active || !running || reduced || !water.current || !poster.current) return;
    return attachWater(water.current, player.current ?? poster.current, scene.water);
  }, [active, running, reduced, scene, failed]);

  return (
    <div className={styles.scene} data-active={active}>
      <div className={styles.plate} data-zoom={!scene.video}>
        <Image ref={poster} src={scene.poster} alt="" fill unoptimized priority={id === 0} loading={id ? 'eager' : undefined} />
        {scene.video && !failed && (
          <video ref={player} src={scene.video} poster={scene.poster} preload="none"
            muted playsInline onError={() => setFailed(true)} />
        )}
        <canvas ref={water} className={styles.water} hidden />
      </div>
    </div>
  );
}

export default function BackgroundVideo() {
  const { index, select, paused, pause, running, reduced } = useMotion();
  const stage = useRef<HTMLDivElement>(null);
  const total = scenes.length;
  const previous = () => select((index + total - 1) % total);
  const next = () => select((index + 1) % total);

  useEffect(() => {
    const element = stage.current;
    if (!element || !running || reduced) return;
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const x = (e.clientX / innerWidth - .5) * -12;
      const y = (e.clientY / innerHeight - .5) * -8;
      element.style.transform = 'translate(' + x + 'px,' + y + 'px)';
    };
    window.addEventListener('pointermove', move);
    return () => window.removeEventListener('pointermove', move);
  }, [running, reduced]);

  return (
    <>
      <div className={styles.scenery} aria-hidden>
        <div ref={stage} className={styles.stage}>
          {scenes.map((scene, id) => <Scene key={scene.poster} id={id} />)}
          <div className={styles.mist} />
          <div className={styles.sparks}>
            {Array.from({ length: 14 }, (_, i) => (
              <i key={i} style={{ left: (i * 37 % 96) + '%', top: (18 + i * 13 % 62) + '%',
                animationDelay: -i * .85 + 's', animationDuration: (9 + i % 6) + 's' }} />
            ))}
          </div>
        </div>
      </div>
      <div className={styles.playback} role="group" aria-label={'\u80cc\u666f\u8f6e\u64ad'}>
        <span className={styles.number}>{String(index + 1).padStart(2, '0')} <span>/ {String(total).padStart(2, '0')}</span></span>
        <span className={styles.track}>
          <span key={index} style={{ animationDuration: scenes[index].seconds + 's' }}
            onAnimationEnd={() => { if (running) next(); }} />
        </span>
        <button type="button" aria-label={'\u4e0a\u4e00\u5e55'} onClick={previous}><ChevronLeft size={17} /></button>
        <button type="button" aria-label={paused ? '\u64ad\u653e\u80cc\u666f' : '\u6682\u505c\u80cc\u666f'} onClick={() => pause(!paused)}>
          {paused ? <Play size={14} fill="currentColor" /> : <Pause size={14} fill="currentColor" />}
        </button>
        <button type="button" aria-label={'\u4e0b\u4e00\u5e55'} onClick={next}><ChevronRight size={17} /></button>
      </div>
    </>
  );
}
