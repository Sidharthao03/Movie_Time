'use client';

import { useReducedMotion } from 'motion/react';

export const motionTokens = {
  duration: { instant: 0.08, fast: 0.18, normal: 0.35, slow: 0.6, crawl: 1 },
  easing: { smooth: [0.22, 1, 0.36, 1], sharp: [0.4, 0, 0.2, 1] },
  distance: { xs: 4, sm: 8, md: 16, lg: 24, xl: 48 },
  scale: { subtle: 0.98, press: 0.95, pop: 1.04 },
} as const;

const spring = (stiffness: number, damping: number) => ({type: 'spring' as const, stiffness, damping});
export const springs = {
  snappy: spring(300, 30), gentle: spring(120, 17), bouncy: spring(400, 14),
  instant: spring(600, 35), release: spring(200, 20),
};

export function shouldAnimate(reduce: boolean | null) {
  return !reduce && !(typeof navigator !== 'undefined' && navigator.hardwareConcurrency <= 4);
}

export function useCinemaMotion() {
  const reduce = useReducedMotion();
  const animated = shouldAnimate(reduce);
  const {duration, easing, distance, scale} = motionTokens;
  const transition = (speed: keyof typeof duration) => ({
    duration: animated ? duration[speed] : duration.instant, ease: easing.smooth,
  });

  return {
    animated, transition,
    offset: animated ? distance.md : 0,
    tap: animated ? {scale:scale.press} : undefined,
    enter: { opacity:0, y:animated ? distance.sm : 0 },
    shown: { opacity:1, y:0 },
    exit: { opacity:0, transition:transition('fast') },
  };
}
