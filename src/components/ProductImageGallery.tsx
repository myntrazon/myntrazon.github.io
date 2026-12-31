import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from 'lucide-react';
import { SafeImage, resolveAssetUrl } from './SafeImage';

interface ProductImageGalleryProps {
  productId: string;
  title: string;
  images: string[];
}

const SWIPE_THRESHOLD_PX = 48;
const CLICK_TOLERANCE_PX = 8;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.5;

export const ProductImageGallery: React.FC<ProductImageGalleryProps> = ({
  productId,
  title,
  images,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [viewerOpen, setViewerOpen] = useState(false);

  // Main gallery swipe/drag state
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartXRef = useRef<number | null>(null);
  const dragStartYRef = useRef<number | null>(null);
  const dragMovedRef = useRef(false);
  const mainContainerRef = useRef<HTMLDivElement | null>(null);
  const thumbRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Fullscreen viewer state
  const [zoomScale, setZoomScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [fsDragOffset, setFsDragOffset] = useState(0);
  const [fsDragging, setFsDragging] = useState(false);
  const fsStartXRef = useRef<number | null>(null);
  const fsStartYRef = useRef<number | null>(null);
  const fsStartPanRef = useRef({ x: 0, y: 0 });
  const fsMovedRef = useRef(false);
  const fsContainerRef = useRef<HTMLDivElement | null>(null);

  const count = images.length;
  const hasMultiple = count > 1;
  const safeIndex = count > 0 ? Math.min(activeIndex, count - 1) : 0;

  // Reset gallery cleanly whenever switching products
  useEffect(() => {
    setActiveIndex(0);
    setViewerOpen(false);
    setDragOffset(0);
    setIsDragging(false);
    setZoomScale(1);
    setPan({ x: 0, y: 0 });
    setFsDragOffset(0);
    setFsDragging(false);
  }, [productId]);

  // Keep active index bounded if image list changes
  useEffect(() => {
    if (count > 0 && activeIndex >= count) {
      setActiveIndex(count - 1);
    }
  }, [count, activeIndex]);

  // Preload adjacent images for fast, lag-free switching
  useEffect(() => {
    if (!hasMultiple) return;
    const prevIdx = (safeIndex - 1 + count) % count;
    const nextIdx = (safeIndex + 1) % count;
    [prevIdx, nextIdx].forEach((idx) => {
      const url = resolveAssetUrl(images[idx]);
      if (url) {
        const preloader = new Image();
        preloader.decoding = 'async';
        preloader.src = url;
      }
    });
  }, [safeIndex, count, hasMultiple, images]);

  // Auto-scroll active thumbnail into view when swiping/navigating
  useEffect(() => {
    const el = thumbRefs.current[safeIndex];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
    }
  }, [safeIndex]);

  const resetZoom = useCallback(() => {
    setZoomScale(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const goTo = useCallback(
    (index: number) => {
      if (count <= 0) return;
      const wrapped = ((index % count) + count) % count;
      setActiveIndex(wrapped);
      resetZoom();
    },
    [count, resetZoom]
  );

  const goPrev = useCallback(() => {
    if (!hasMultiple) return;
    setActiveIndex((prev) => (prev - 1 + count) % count);
    resetZoom();
  }, [hasMultiple, count, resetZoom]);

  const goNext = useCallback(() => {
    if (!hasMultiple) return;
    setActiveIndex((prev) => (prev + 1) % count);
    resetZoom();
  }, [hasMultiple, count, resetZoom]);

  const handleZoomIn = useCallback(() => {
    setZoomScale((prev) => Math.min(MAX_ZOOM, Number((prev + ZOOM_STEP).toFixed(2))));
  }, []);

  const handleZoomOut = useCallback(() => {
    setZoomScale((prev) => {
      const next = Math.max(MIN_ZOOM, Number((prev - ZOOM_STEP).toFixed(2)));
      if (next <= MIN_ZOOM) {
        setPan({ x: 0, y: 0 });
      }
      return next;
    });
  }, []);

  const openViewer = useCallback(() => {
    resetZoom();
    setViewerOpen(true);
  }, [resetZoom]);

  const closeViewer = useCallback(() => {
    setViewerOpen(false);
    resetZoom();
    setFsDragOffset(0);
    setFsDragging(false);
  }, [resetZoom]);

  // Body scroll lock & keyboard shortcuts when Full Screen Viewer is open
  useEffect(() => {
    if (!viewerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeViewer();
      } else if (e.key === 'ArrowLeft' && hasMultiple) {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'ArrowRight' && hasMultiple) {
        e.preventDefault();
        goNext();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        handleZoomIn();
      } else if (e.key === '-') {
        e.preventDefault();
        handleZoomOut();
      } else if (e.key === '0') {
        e.preventDefault();
        resetZoom();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [viewerOpen, hasMultiple, goPrev, goNext, closeViewer, handleZoomIn, handleZoomOut, resetZoom]);

  // Main gallery pointer handlers (touch swipe + mouse drag)
  const handleMainPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button[data-gallery-control="true"]')) return;
    dragStartXRef.current = e.clientX;
    dragStartYRef.current = e.clientY;
    dragMovedRef.current = false;
    if (hasMultiple) {
      setIsDragging(true);
      setDragOffset(0);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture isn't supported
      }
    }
  };

  const handleMainPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!hasMultiple || dragStartXRef.current === null || dragStartYRef.current === null) return;
    const dx = e.clientX - dragStartXRef.current;
    const dy = e.clientY - dragStartYRef.current;
    if (Math.abs(dx) > CLICK_TOLERANCE_PX) {
      dragMovedRef.current = true;
    }
    // Only visually drag horizontally when horizontal gesture dominates
    if (Math.abs(dx) > Math.abs(dy) * 0.7 || Math.abs(dragOffset) > 0) {
      setDragOffset(dx);
    }
  };

  const finishMainPointer = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    if (dragStartXRef.current === null) return;
    const dx = e.clientX - dragStartXRef.current;
    const width = mainContainerRef.current?.clientWidth || 400;
    const threshold = Math.min(SWIPE_THRESHOLD_PX, width * 0.16);
    const wasMoved = dragMovedRef.current;

    dragStartXRef.current = null;
    dragStartYRef.current = null;
    setIsDragging(false);
    setDragOffset(0);

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }

    if (cancelled) return;

    if (hasMultiple && Math.abs(dx) >= threshold) {
      if (dx < 0) goNext();
      else goPrev();
      return;
    }

    // Short tap/click opens Full Screen Viewer
    if (!wasMoved && Math.abs(dx) <= CLICK_TOLERANCE_PX) {
      openViewer();
    }
  };

  // Fullscreen pointer handlers (swipe photos at 1x, pan when zoomed in)
  const handleFsPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button[data-gallery-control="true"]')) return;
    fsStartXRef.current = e.clientX;
    fsStartYRef.current = e.clientY;
    fsStartPanRef.current = pan;
    fsMovedRef.current = false;
    setFsDragging(true);
    setFsDragOffset(0);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const handleFsPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (fsStartXRef.current === null || fsStartYRef.current === null) return;
    const dx = e.clientX - fsStartXRef.current;
    const dy = e.clientY - fsStartYRef.current;
    if (Math.abs(dx) > CLICK_TOLERANCE_PX || Math.abs(dy) > CLICK_TOLERANCE_PX) {
      fsMovedRef.current = true;
    }
    if (zoomScale > 1) {
      const container = fsContainerRef.current;
      const maxPanX = container ? (container.clientWidth * (zoomScale - 1)) / 2 : 300;
      const maxPanY = container ? (container.clientHeight * (zoomScale - 1)) / 2 : 300;
      setPan({
        x: Math.max(-maxPanX, Math.min(maxPanX, fsStartPanRef.current.x + dx)),
        y: Math.max(-maxPanY, Math.min(maxPanY, fsStartPanRef.current.y + dy)),
      });
    } else if (hasMultiple) {
      setFsDragOffset(dx);
    }
  };

  const finishFsPointer = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    if (fsStartXRef.current === null) return;
    const dx = e.clientX - fsStartXRef.current;
    const width = fsContainerRef.current?.clientWidth || window.innerWidth || 400;
    const threshold = Math.min(60, width * 0.14);

    fsStartXRef.current = null;
    fsStartYRef.current = null;
    setFsDragging(false);
    setFsDragOffset(0);

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }

    if (cancelled || zoomScale > 1 || !hasMultiple) return;
    if (Math.abs(dx) >= threshold) {
      if (dx < 0) goNext();
      else goPrev();
    }
  };

  const handleFsDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button[data-gallery-control="true"]')) return;
    if (zoomScale > 1) {
      resetZoom();
    } else {
      setZoomScale(2);
    }
  };

  const displayImages = count > 0 ? images : [''];

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Main Product Image Frame with Touch Swipe & Mouse Drag */}
      <div
        ref={mainContainerRef}
        onPointerDown={handleMainPointerDown}
        onPointerMove={handleMainPointerMove}
        onPointerUp={(e) => finishMainPointer(e, false)}
        onPointerCancel={(e) => finishMainPointer(e, true)}
        role="region"
        aria-label={`${title} image gallery`}
        style={{ touchAction: hasMultiple ? 'pan-y' : 'auto' }}
        className={`relative aspect-[3/4] w-full overflow-hidden bg-zinc-100 border border-zinc-200 select-none group ${
          hasMultiple
            ? isDragging
              ? 'cursor-grabbing'
              : 'cursor-grab'
            : 'cursor-zoom-in'
        }`}
      >
        <div
          className={`flex h-full w-full will-change-transform ${
            isDragging ? '' : 'transition-transform duration-300 ease-out'
          }`}
          style={{
            transform: hasMultiple
              ? `translate3d(calc(-${safeIndex * 100}% + ${dragOffset}px), 0, 0)`
              : 'translate3d(0, 0, 0)',
          }}
        >
          {displayImages.map((img, idx) => (
            <div key={`${productId}-slide-${idx}`} className="w-full h-full shrink-0">
              <SafeImage
                src={img}
                alt={`${title}${count > 1 ? ` - Photo ${idx + 1} of ${count}` : ''}`}
                loading={idx === safeIndex || Math.abs(idx - safeIndex) <= 1 ? 'eager' : 'lazy'}
                draggable={false}
                className="w-full h-full object-cover object-top pointer-events-none select-none"
                fallbackLabel={title}
              />
            </div>
          ))}
        </div>

        {/* Left & Right Navigation Arrows (hidden when single photo) */}
        {hasMultiple && (
          <>
            <button
              type="button"
              data-gallery-control="true"
              onClick={(e) => {
                e.stopPropagation();
                goPrev();
              }}
              aria-label="Previous photo"
              className="absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 w-9 h-9 sm:w-10 sm:h-10 bg-white/90 hover:bg-white border border-zinc-200 text-zinc-900 shadow-sm flex items-center justify-center transition-opacity cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              data-gallery-control="true"
              onClick={(e) => {
                e.stopPropagation();
                goNext();
              }}
              aria-label="Next photo"
              className="absolute right-2.5 sm:right-3 top-1/2 -translate-y-1/2 w-9 h-9 sm:w-10 sm:h-10 bg-white/90 hover:bg-white border border-zinc-200 text-zinc-900 shadow-sm flex items-center justify-center transition-opacity cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}

        {/* Image Counter (e.g., 1 / 6) - shown when multiple photos exist */}
        {hasMultiple && (
          <div
            aria-live="polite"
            className="absolute bottom-3 left-3 px-2.5 py-1 bg-zinc-900/80 text-white text-xs font-semibold tabular-nums tracking-wide pointer-events-none"
          >
            {safeIndex + 1} / {count}
          </div>
        )}

        {/* Full Screen Zoom Button */}
        <button
          type="button"
          data-gallery-control="true"
          onClick={(e) => {
            e.stopPropagation();
            openViewer();
          }}
          aria-label="Open full screen image viewer"
          className="absolute bottom-3 right-3 px-3 py-1.5 bg-white/95 hover:bg-white border border-zinc-200 text-xs font-medium text-zinc-800 inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
        >
          <ZoomIn className="w-3.5 h-3.5" />
          Zoom
        </button>
      </div>

      {/* Thumbnail Selection Strip (hidden when single photo) */}
      {hasMultiple && (
        <div className="flex gap-2.5 sm:gap-3 overflow-x-auto pb-1 scrollbar-thin" role="tablist" aria-label="Product thumbnails">
          {images.map((img, idx) => {
            const isActive = idx === safeIndex;
            return (
              <button
                key={`${productId}-thumb-${idx}`}
                ref={(el) => {
                  thumbRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={`View photo ${idx + 1} of ${count}`}
                onClick={() => goTo(idx)}
                className={`relative shrink-0 w-16 sm:w-20 aspect-[3/4] overflow-hidden border-2 transition-all cursor-pointer bg-zinc-100 ${
                  isActive
                    ? 'border-zinc-900 ring-1 ring-zinc-900/20 opacity-100'
                    : 'border-zinc-200 hover:border-zinc-400 opacity-75 hover:opacity-100'
                }`}
              >
                <SafeImage
                  src={img}
                  alt={`${title} thumbnail ${idx + 1}`}
                  loading="eager"
                  draggable={false}
                  className="w-full h-full object-cover object-top pointer-events-none"
                />
              </button>
            );
          })}
        </div>
      )}

      {/* Full Screen Image Viewer Modal */}
      {viewerOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/95 flex flex-col select-none"
          role="dialog"
          aria-modal="true"
          aria-label={`${title} full screen viewer`}
        >
          {/* Top Bar: Counter + Zoom Controls + Close */}
          <div className="relative z-10 flex items-center justify-between px-4 sm:px-6 py-3 bg-black/60 border-b border-white/10">
            <div className="flex items-center gap-3 min-w-0">
              {hasMultiple && (
                <span className="px-2.5 py-1 bg-white/15 text-white text-xs font-semibold tabular-nums shrink-0">
                  {safeIndex + 1} / {count}
                </span>
              )}
              <span className="text-xs sm:text-sm text-zinc-200 truncate font-medium hidden sm:inline">
                {title}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                data-gallery-control="true"
                onClick={handleZoomOut}
                disabled={zoomScale <= MIN_ZOOM}
                aria-label="Zoom out"
                className="w-9 h-9 bg-white/10 hover:bg-white/20 disabled:opacity-35 disabled:cursor-not-allowed text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                type="button"
                data-gallery-control="true"
                onClick={resetZoom}
                aria-label="Reset zoom"
                className="min-w-[54px] h-9 px-2 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold tabular-nums cursor-pointer transition-colors"
              >
                {Math.round(zoomScale * 100)}%
              </button>
              <button
                type="button"
                data-gallery-control="true"
                onClick={handleZoomIn}
                disabled={zoomScale >= MAX_ZOOM}
                aria-label="Zoom in"
                className="w-9 h-9 bg-white/10 hover:bg-white/20 disabled:opacity-35 disabled:cursor-not-allowed text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                data-gallery-control="true"
                onClick={closeViewer}
                aria-label="Close full screen viewer"
                className="ml-2 w-9 h-9 bg-white hover:bg-zinc-200 text-zinc-900 flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Interactive Full-Screen Stage */}
          <div
            ref={fsContainerRef}
            onPointerDown={handleFsPointerDown}
            onPointerMove={handleFsPointerMove}
            onPointerUp={(e) => finishFsPointer(e, false)}
            onPointerCancel={(e) => finishFsPointer(e, true)}
            onDoubleClick={handleFsDoubleClick}
            style={{ touchAction: 'none' }}
            className={`relative flex-1 overflow-hidden flex items-center justify-center ${
              zoomScale > 1
                ? fsDragging
                  ? 'cursor-grabbing'
                  : 'cursor-grab'
                : hasMultiple
                ? fsDragging
                  ? 'cursor-grabbing'
                  : 'cursor-grab'
                : 'cursor-zoom-in'
            }`}
          >
            <div
              className={`flex h-full w-full items-center will-change-transform ${
                fsDragging || zoomScale > 1 ? '' : 'transition-transform duration-300 ease-out'
              }`}
              style={{
                transform: hasMultiple
                  ? `translate3d(calc(-${safeIndex * 100}% + ${zoomScale > 1 ? 0 : fsDragOffset}px), 0, 0)`
                  : 'translate3d(0, 0, 0)',
              }}
            >
              {displayImages.map((img, idx) => {
                const isCurrent = idx === safeIndex;
                return (
                  <div
                    key={`${productId}-fs-${idx}`}
                    className="w-full h-full shrink-0 flex items-center justify-center p-2 sm:p-6 overflow-hidden"
                  >
                    <img
                      src={resolveAssetUrl(img)}
                      alt={`${title}${count > 1 ? ` - Photo ${idx + 1} of ${count}` : ''}`}
                      draggable={false}
                      decoding="async"
                      referrerPolicy="no-referrer"
                      style={
                        isCurrent
                          ? {
                              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoomScale})`,
                              transition: fsDragging ? 'none' : 'transform 200ms ease-out',
                            }
                          : undefined
                      }
                      className="max-w-full max-h-full object-contain pointer-events-none select-none will-change-transform"
                    />
                  </div>
                );
              })}
            </div>

            {/* Full Screen Prev / Next Arrows */}
            {hasMultiple && (
              <>
                <button
                  type="button"
                  data-gallery-control="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    goPrev();
                  }}
                  aria-label="Previous photo"
                  className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 w-10 h-10 sm:w-12 sm:h-12 bg-white/90 hover:bg-white text-zinc-900 shadow-lg flex items-center justify-center cursor-pointer transition-colors"
                >
                  <ChevronLeft className="w-6 h-6" />
                </button>
                <button
                  type="button"
                  data-gallery-control="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    goNext();
                  }}
                  aria-label="Next photo"
                  className="absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 w-10 h-10 sm:w-12 sm:h-12 bg-white/90 hover:bg-white text-zinc-900 shadow-lg flex items-center justify-center cursor-pointer transition-colors"
                >
                  <ChevronRight className="w-6 h-6" />
                </button>
              </>
            )}
          </div>

          {/* Bottom Thumbnails Strip in Full Screen Viewer */}
          {hasMultiple && (
            <div className="relative z-10 px-4 py-3 bg-black/70 border-t border-white/10 flex items-center justify-center gap-2 overflow-x-auto">
              {images.map((img, idx) => {
                const isActive = idx === safeIndex;
                return (
                  <button
                    key={`${productId}-fs-thumb-${idx}`}
                    type="button"
                    data-gallery-control="true"
                    onClick={() => goTo(idx)}
                    aria-label={`Select photo ${idx + 1} of ${count}`}
                    className={`shrink-0 w-12 sm:w-14 aspect-[3/4] overflow-hidden border-2 transition-all cursor-pointer ${
                      isActive
                        ? 'border-white opacity-100 scale-105'
                        : 'border-white/25 opacity-55 hover:opacity-90'
                    }`}
                  >
                    <SafeImage
                      src={img}
                      alt={`${title} thumbnail ${idx + 1}`}
                      loading="eager"
                      draggable={false}
                      className="w-full h-full object-cover object-top pointer-events-none"
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
