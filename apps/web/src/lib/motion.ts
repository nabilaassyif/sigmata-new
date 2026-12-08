import type { Transition, Variants } from 'motion/react';

export const MOTION_DURATION = {
  micro: 0.12,
  component: 0.2,
  page: 0.24,
  chart: 0.52,
} as const;

export const MOTION_EASE = {
  standard: [0.22, 1, 0.36, 1] as const,
  exit: [0.4, 0, 1, 1] as const,
} as const;

export const MOTION_SPRING = {
  snappy: { type: 'spring' as const, stiffness: 520, damping: 38, mass: 0.8 },
  panel: { type: 'spring' as const, stiffness: 420, damping: 36, mass: 0.9 },
} satisfies Record<string, Transition>;

export const pageVariants: Variants = {
  initial: { opacity: 0, y: 5 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: MOTION_DURATION.page, ease: MOTION_EASE.standard },
  },
  exit: {
    opacity: 0,
    transition: { duration: 0.12, ease: MOTION_EASE.exit },
  },
};

export const staggerContainerVariants: Variants = {
  initial: {},
  animate: {
    transition: {
      staggerChildren: 0.035,
    },
  },
};

export const staggerItemVariants: Variants = {
  initial: { opacity: 0, y: 4 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: MOTION_DURATION.component, ease: MOTION_EASE.standard },
  },
};

export const popoverVariants: Variants = {
  initial: { opacity: 0, y: -4, scale: 0.98 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.14, ease: MOTION_EASE.standard },
  },
  exit: {
    opacity: 0,
    y: -3,
    scale: 0.98,
    transition: { duration: 0.1, ease: MOTION_EASE.exit },
  },
};

export const modalVariants: Variants = {
  initial: { opacity: 0, y: -8, scale: 0.985 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.18, ease: MOTION_EASE.standard },
  },
  exit: {
    opacity: 0,
    y: -6,
    scale: 0.985,
    transition: { duration: 0.12, ease: MOTION_EASE.exit },
  },
};

export const sheetSlideVariants: Variants = {
  initial: { x: 24, opacity: 0 },
  animate: {
    x: 0,
    opacity: 1,
    transition: MOTION_SPRING.panel,
  },
  exit: {
    x: 20,
    opacity: 0,
    transition: { duration: 0.14, ease: MOTION_EASE.exit },
  },
};

export const collapseVariants: Variants = {
  initial: { height: 0, opacity: 0 },
  animate: {
    height: 'auto',
    opacity: 1,
    transition: { duration: 0.18, ease: MOTION_EASE.standard },
  },
  exit: {
    height: 0,
    opacity: 0,
    transition: { duration: 0.13, ease: MOTION_EASE.exit },
  },
};
