import { useEffect, useRef, useState } from 'react';
import { Check, MapPin, X } from '@phosphor-icons/react';
import {
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { Button } from '@/components/ui';
import { METRO_DAVAO_BOUNDS, type EventRecord } from '@/lib/events-schema';

setWorkerUrl(workerUrl);

const OPENFREEMAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

export interface AdminPinPickerModalProps {
  event: EventRecord;
  onSave: (lat: number, lng: number) => void;
  onClose: () => void;
}

/** Lazy-loaded MapLibre click-to-pin modal for one-off Metro Davao venues. */
export default function AdminPinPickerModal({
  event,
  onSave,
  onClose,
}: AdminPinPickerModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const mapBoxRef = useRef<HTMLDivElement | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const [coords, setCoords] = useState<{ lat: number; lng: number }>(() => ({
    lat: event.lat ?? METRO_DAVAO_BOUNDS.center[1],
    lng: event.lng ?? METRO_DAVAO_BOUNDS.center[0],
  }));

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();

    const handleClose = () => onClose();
    dialog.addEventListener('close', handleClose);

    const supportsClosedBy = 'closedBy' in HTMLDialogElement.prototype;
    const handleBackdrop = (e: MouseEvent) => {
      if (supportsClosedBy || e.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= e.clientY &&
        e.clientY <= rect.top + rect.height &&
        rect.left <= e.clientX &&
        e.clientX <= rect.left + rect.width;
      if (!inside) dialog.close();
    };
    dialog.addEventListener('click', handleBackdrop);

    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('click', handleBackdrop);
    };
  }, [onClose]);

  useEffect(() => {
    if (!mapBoxRef.current) return;

    const initialLng = event.lng ?? METRO_DAVAO_BOUNDS.center[0];
    const initialLat = event.lat ?? METRO_DAVAO_BOUNDS.center[1];

    const map = new MapLibreMap({
      container: mapBoxRef.current,
      style: OPENFREEMAP_STYLE,
      center: [initialLng, initialLat],
      zoom: event.lat !== null ? 15 : 12.5,
      minZoom: 10,
      maxZoom: 18,
      maxBounds: [
        [METRO_DAVAO_BOUNDS.minLng, METRO_DAVAO_BOUNDS.minLat],
        [METRO_DAVAO_BOUNDS.maxLng, METRO_DAVAO_BOUNDS.maxLat],
      ],
      attributionControl: { compact: true },
    });

    map.addControl(new NavigationControl({ showCompass: false }), 'top-right');

    const marker = new Marker({ draggable: true, color: '#22c55e' })
      .setLngLat([initialLng, initialLat])
      .addTo(map);
    markerRef.current = marker;

    const updateFromLngLat = (lng: number, lat: number) => {
      const clampedLat = Math.min(
        METRO_DAVAO_BOUNDS.maxLat,
        Math.max(METRO_DAVAO_BOUNDS.minLat, Number(lat.toFixed(5))),
      );
      const clampedLng = Math.min(
        METRO_DAVAO_BOUNDS.maxLng,
        Math.max(METRO_DAVAO_BOUNDS.minLng, Number(lng.toFixed(5))),
      );
      marker.setLngLat([clampedLng, clampedLat]);
      setCoords({ lat: clampedLat, lng: clampedLng });
    };

    marker.on('dragend', () => {
      const pos = marker.getLngLat();
      updateFromLngLat(pos.lng, pos.lat);
    });

    map.on('click', (e) => {
      updateFromLngLat(e.lngLat.lng, e.lngLat.lat);
    });

    const resizeObserver = new ResizeObserver(() => map.resize());
    resizeObserver.observe(mapBoxRef.current);

    return () => {
      resizeObserver.disconnect();
      marker.remove();
      markerRef.current = null;
      map.remove();
    };
  }, [event.lat, event.lng]);

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby="pin-picker-title"
      className="poster-dialog m-auto w-[min(94vw,44rem)] rounded-[24px] border-2 border-border-chunky bg-canvas p-0 shadow-2xl"
    >
      <div className="flex flex-col overflow-hidden rounded-[22px]">
        <div className="flex items-center justify-between gap-3 border-b-2 border-border-chunky px-4 py-3">
          <div className="min-w-0">
            <h2
              id="pin-picker-title"
              className="font-allo-round text-base font-extrabold text-ink truncate"
            >
              Pin: {event.venue_name}
            </h2>
            <p className="font-allo-friendly text-xs text-ink-secondary">
              Click anywhere on the map or drag the green pin to set exact
              Metro Davao coordinates.
            </p>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close pin picker"
            className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border-2 border-border-chunky bg-subtle text-ink"
          >
            <X size={18} weight="bold" aria-hidden="true" />
          </button>
        </div>

        <div className="relative h-[55dvh] min-h-[320px] w-full bg-subtle">
          <div ref={mapBoxRef} className="h-full w-full" />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-border-chunky bg-subtle px-4 py-3">
          <span className="inline-flex items-center gap-1.5 font-allo-crisp text-xs font-bold text-ink tabular-nums">
            <MapPin size={16} weight="duotone" className="text-brand-deep" aria-hidden="true" />
            {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
          </span>

          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => dialogRef.current?.close()}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                onSave(coords.lat, coords.lng);
                dialogRef.current?.close();
              }}
            >
              <Check size={16} weight="bold" aria-hidden="true" />
              Save Pin
            </Button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
