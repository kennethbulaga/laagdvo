import { useEffect, useRef, useState } from 'react';
import { ShieldCheck } from '@phosphor-icons/react';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          theme?: 'light' | 'dark' | 'auto';
          callback: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        },
      ) => string;
      remove?: (widgetId: string) => void;
    };
  }
}

const TURNSTILE_SCRIPT_ID = 'cf-turnstile-script';
const rawSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim() ?? '';

export const isTurnstileConfigured =
  rawSiteKey.length > 10 && !rawSiteKey.includes('replace_me');

export interface TurnstileWidgetProps {
  onToken: (token: string | null) => void;
}

/** Lightweight Cloudflare Turnstile mount with clean offline/demo-mode fallback. */
export function TurnstileWidget({ onToken }: TurnstileWidgetProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    if (!isTurnstileConfigured || !hostRef.current) return;

    let widgetId: string | null = null;
    let cancelled = false;

    const mountWidget = () => {
      if (cancelled || !hostRef.current || !window.turnstile) return;
      widgetId = window.turnstile.render(hostRef.current, {
        sitekey: rawSiteKey,
        theme: 'light',
        callback: (token) => onTokenRef.current(token),
        'expired-callback': () => onTokenRef.current(null),
        'error-callback': () => {
          onTokenRef.current(null);
          setLoadError(true);
        },
      });
    };

    if (window.turnstile) {
      mountWidget();
    } else {
      let script = document.getElementById(
        TURNSTILE_SCRIPT_ID,
      ) as HTMLScriptElement | null;
      if (!script) {
        script = document.createElement('script');
        script.id = TURNSTILE_SCRIPT_ID;
        script.src =
          'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.defer = true;
        document.head.appendChild(script);
      }
      script.addEventListener('load', mountWidget);
      script.addEventListener('error', () => setLoadError(true));

      return () => {
        cancelled = true;
        script?.removeEventListener('load', mountWidget);
        if (widgetId && window.turnstile?.remove) {
          window.turnstile.remove(widgetId);
        }
      };
    }

    return () => {
      cancelled = true;
      if (widgetId && window.turnstile?.remove) {
        window.turnstile.remove(widgetId);
      }
    };
  }, []);

  if (!isTurnstileConfigured) {
    return (
      <div className="flex items-center gap-2 rounded-2xl border-2 border-border-chunky bg-subtle px-3.5 py-2.5 text-xs font-bold text-ink-secondary">
        <ShieldCheck
          size={18}
          weight="duotone"
          className="shrink-0 text-brand-deep"
          aria-hidden="true"
        />
        <span>
          Cloudflare Turnstile anti-spam activates automatically once{' '}
          <code className="font-allo-crisp">VITE_TURNSTILE_SITE_KEY</code> is
          set.
        </span>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div ref={hostRef} className="min-h-[65px]" />
      {loadError ? (
        <p className="text-xs font-bold text-danger-deep">
          Anti-spam widget failed to load. Please refresh and try again.
        </p>
      ) : null}
    </div>
  );
}
