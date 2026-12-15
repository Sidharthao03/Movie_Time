'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { motion, useIsPresent } from 'motion/react';
import { motionTokens, useCinemaMotion } from './motion';

type DialogProps = {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
};

export function CinemaDialog({title, onClose, wide, children}: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const present = useIsPresent();
  const { animated, transition, offset } = useCinemaMotion();

  useLayoutEffect(() => {
    const node = dialog.current!;
    const previous = document.activeElement;

    node.showModal();

    node.querySelector<HTMLElement>('[autofocus], input:not([type="hidden"])')?.focus();
    return () => {
      node.close();

      if (previous instanceof HTMLElement && !document.querySelector("dialog[open]")) previous.focus({preventScroll:true});
    };
  }, []);

  return <motion.dialog ref={dialog} aria-label={title} aria-modal="true"
    className={'cinema-dialog' + (wide ? ' cinema-dialog-wide' : '')}
    onCancel={event=>{event.preventDefault(); if(present) onClose();}}
    onClick={event=>{if(event.target===event.currentTarget && present) onClose();}}
    initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} transition={transition('fast')}>
    <motion.div className="cinema-dialog-body"
      initial={{scale: animated ? motionTokens.scale.press : 1, y:offset}}
      animate={{scale:1,y:0}} exit={{scale:animated ? motionTokens.scale.subtle : 1,y:offset}}
      transition={transition('normal')}>
      {children}
    </motion.div>
  </motion.dialog>;
}
