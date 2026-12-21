import { useEffect, useRef } from 'react';
import { Dialog, useTheme } from '@mui/material';
import {
  animateSpringWAAPI,
  prefersReducedMotion,
  project,
  rubberband,
} from '../util/fluidPhysics';
import { triggerHaptic } from '../util/haptics';
import { useVisualViewportIme } from '../util/viewportStage';
import { useSheetDrag } from '../hooks/useSheetDrag';

/**
 * Shared modal/sheet surface primitive combining:
 * - `useVisualViewportIme` for smooth compositor IME clearance on mobile keyboards
 * - `useSheetDrag` for optional swipe-down-to-dismiss with rubberband & WAAPI spring-back
 * - Ciel frosted glass surface tokens and safe-area container framing
 */
const CielSheet = ({
  open,
  onClose,
  children,
  paperRef: externalPaperRef,
  imeSafe = false,
  imeResetKey = null,
  dismissible = false,
  maxWidth = 'xs',
  fullWidth = true,
  paperTestId,
  paperSx,
  containerSx,
  transitionDuration,
}) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const ease = tok.motion.easing;

  const internalPaperRef = useRef(null);
  const paperRef = externalPaperRef || internalPaperRef;
  const cancelSpringRef = useRef(null);
  const dismissAnimRef = useRef(null);
  const dismissTimerRef = useRef(null);
  const closingDragRef = useRef(false);
  const currentYRef = useRef(0);

  useVisualViewportIme(paperRef, { enabled: Boolean(open && imeSafe), resetKey: imeResetKey });

  useEffect(() => {
    if (!open) {
      closingDragRef.current = false;
      currentYRef.current = 0;
    }
  }, [open]);

  useEffect(
    () => () => {
      cancelSpringRef.current?.();
      dismissAnimRef.current?.cancel();
      clearTimeout(dismissTimerRef.current);
    },
    [],
  );

  const { dragHandlers } = useSheetDrag({
    enabled: Boolean(open && dismissible),
    containerRef: paperRef,
    onDragStart: () => {
      if (closingDragRef.current) return false;
      cancelSpringRef.current?.();
      currentYRef.current = 0;
      return true;
    },
    onDragLock: () => {
      if (paperRef.current) {
        paperRef.current.style.willChange = 'transform';
      }
    },
    onDragMove: ({ dy }) => {
      const offsetY = dy >= 0 ? dy : -rubberband(-dy, 140, 0.45);
      currentYRef.current = offsetY;
      if (paperRef.current) {
        paperRef.current.style.transform = `translate3d(0, ${offsetY.toFixed(1)}px, 0)`;
      }
    },
    onDragEnd: ({ vyPxPerSec, wasLocked }) => {
      const paper = paperRef.current;
      if (!wasLocked || !paper) return;
      const currentY = currentYRef.current;
      const projectedY = currentY + project(vyPxPerSec, 0.996);
      if (projectedY > 70 || vyPxPerSec > 420) {
        triggerHaptic('snap');
        closingDragRef.current = true;
        const offscreenY = (paper.offsetHeight || 260) + 48;
        const dismissMs = tok.motion.duration.dismiss;
        let finished = false;
        const finalize = () => {
          if (finished) return;
          finished = true;
          clearTimeout(dismissTimerRef.current);
          dismissTimerRef.current = null;
          onClose?.();
        };
        if (typeof paper.animate === 'function' && !prefersReducedMotion()) {
          const anim = paper.animate(
            [
              { transform: `translate3d(0, ${currentY.toFixed(1)}px, 0)` },
              { transform: `translate3d(0, ${offscreenY}px, 0)` },
            ],
            { duration: dismissMs, easing: ease, fill: 'forwards' },
          );
          dismissAnimRef.current = anim;
          Promise.resolve(anim?.finished).then(finalize, finalize);
          dismissTimerRef.current = setTimeout(finalize, dismissMs + 24);
        } else {
          paper.style.transform = `translate3d(0, ${offscreenY}px, 0)`;
          finalize();
        }
        return;
      }

      cancelSpringRef.current = animateSpringWAAPI(paper, {
        from: currentY,
        to: 0,
        velocity: vyPxPerSec,
        dampingRatio: 0.88,
        response: 0.19,
        buildTransform: (y) => `translate3d(0, ${y}px, 0)`,
        onComplete: () => {
          if (paperRef.current) {
            paperRef.current.style.transform = '';
            paperRef.current.style.willChange = 'auto';
          }
        },
      });
    },
    onDragCancel: ({ wasLocked }) => {
      if (!wasLocked || !paperRef.current) return;
      cancelSpringRef.current = animateSpringWAAPI(paperRef.current, {
        from: currentYRef.current,
        to: 0,
        velocity: 0,
        dampingRatio: 0.88,
        response: 0.19,
        buildTransform: (y) => `translate3d(0, ${y}px, 0)`,
        onComplete: () => {
          if (paperRef.current) {
            paperRef.current.style.transform = '';
            paperRef.current.style.willChange = 'auto';
          }
        },
      });
    },
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth={fullWidth}
      maxWidth={maxWidth}
      transitionDuration={
        transitionDuration || { enter: tok.motion.duration.modal, exit: tok.motion.duration.exit }
      }
      slotProps={{
        container: {
          sx: {
            ...containerSx,
          },
        },
        paper: {
          ref: paperRef,
          ...(paperTestId ? { 'data-testid': paperTestId } : {}),
          ...(dismissible ? dragHandlers : {}),
          sx: {
            borderRadius: '20px',
            backgroundColor: tok.surface.sheetGlass,
            backgroundImage: tok.surface.glassSheen,
            backdropFilter: tok.glass.sheetFilter,
            WebkitBackdropFilter: tok.glass.sheetFilter,
            '@media (prefers-reduced-transparency: reduce)': {
              backgroundColor: tok.surface.deck,
              backgroundImage: 'none',
              backdropFilter: 'none',
              WebkitBackdropFilter: 'none',
            },
            '@media (prefers-contrast: more)': {
              backgroundColor: tok.surface.deck,
              backgroundImage: 'none',
              backdropFilter: 'none',
              WebkitBackdropFilter: 'none',
              border: tok.glass.contrastBorder,
            },
            boxShadow: tok.shadow.modal,
            border: 'none',
            ...paperSx,
          },
        },
      }}
    >
      {children}
    </Dialog>
  );
};

export default CielSheet;
