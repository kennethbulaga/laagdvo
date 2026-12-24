import {
  useRef,
  useState,
  type CSSProperties,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import { Link } from 'react-router';
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarBlank,
  CheckCircle,
  CloudArrowUp,
  MapPin,
  PaperPlaneTilt,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import {
  BrandMascot,
  Button,
  Input,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
  TactileCard,
  Textarea,
  buttonVariants,
} from '@/components/ui';
import { submitEventForReview } from '@/lib/events-api';
import { compressPosterToWebP } from '@/lib/poster-compress';
import { usePageMeta } from '@/lib/seo';
import { playError, playSuccess, playTap } from '@/lib/sounds';
import {
  TurnstileWidget,
  isTurnstileConfigured,
} from './TurnstileWidget';
import {
  EVENT_AREA_LABELS,
  EVENT_CATEGORY_LABELS,
  EventAreaSchema,
  EventCategorySchema,
  HttpsUrlSchema,
  matchDavaoVenue,
  parseDavaoGoogleMapsCoords,
  type EventArea,
  type EventCategory,
} from '@/lib/events-schema';

function defaultManilaDateTime(offsetDays: number, hour: string): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hour}`;
}

export function SubmitPage() {
  usePageMeta({
    title: 'Submit an Event | LaagDVO',
    description:
      'Send a Davao City or Samal event to LaagDVO with a poster and link to the original post. Submissions go to moderation before publishing.',
  });
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [posterPreview, setPosterPreview] = useState<string | null>(null);
  const [posterMeta, setPosterMeta] = useState<string | null>(null);

  const [sourceUrl, setSourceUrl] = useState('');
  const [mapsUrl, setMapsUrl] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<EventCategory>('food');
  const [area, setArea] = useState<EventArea>('downtown-poblacion');
  const [venueName, setVenueName] = useState('');
  const [startLocal, setStartLocal] = useState(() =>
    defaultManilaDateTime(1, '17:00'),
  );
  const [endLocal, setEndLocal] = useState(() =>
    defaultManilaDateTime(1, '22:00'),
  );
  const [entryFee, setEntryFee] = useState('Free');
  const [description, setDescription] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const matchedVenue = matchDavaoVenue(venueName);
  const parsedMapsCoords = parseDavaoGoogleMapsCoords(mapsUrl);
  const resolvedCoords = parsedMapsCoords
    ? { lat: parsedMapsCoords.lat, lng: parsedMapsCoords.lng, source: 'Google Maps URL' }
    : matchedVenue
      ? { lat: matchedVenue.lat, lng: matchedVenue.lng, source: matchedVenue.name }
      : null;

  const handlePosterFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please upload a JPG, PNG, or WebP poster image.');
      return;
    }
    try {
      const { dataUrl, kb } = await compressPosterToWebP(file);
      setPosterPreview(dataUrl);
      setPosterMeta(`${file.name} · compressed to ${kb} KB WebP`);
      toast.success(`Poster ready (${kb} KB WebP)`);
    } catch {
      toast.error('Could not process that image file.');
    }
  };

  const onFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    void handlePosterFile(e.target.files?.[0]);
  };

  const onDrop = (e: DragEvent<HTMLButtonElement>) => {
    e.preventDefault();
    setDragging(false);
    void handlePosterFile(e.dataTransfer.files?.[0]);
  };

  const handleVenueChange = (val: string) => {
    setVenueName(val);
    const match = matchDavaoVenue(val);
    if (match) {
      setArea(match.area);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const urlResult = HttpsUrlSchema.safeParse(sourceUrl);
    if (!urlResult.success) {
      setFormError('Please enter a valid https:// Facebook or Instagram event link.');
      return;
    }
    if (title.trim().length < 3) {
      setFormError('Event title must be at least 3 characters.');
      return;
    }
    if (venueName.trim().length < 2) {
      setFormError('Please enter the Davao venue name.');
      return;
    }

    const startIso = `${startLocal}:00+08:00`;
    const endIso = `${endLocal}:00+08:00`;
    if (Date.parse(endIso) < Date.parse(startIso)) {
      setFormError('End date/time must be on or after the start date/time.');
      return;
    }
    if (isTurnstileConfigured && !turnstileToken) {
      setFormError('Please complete the human verification check first.');
      return;
    }

    setSubmitting(true);
    try {
      await submitEventForReview({
        title: title.trim(),
        description: description.trim() || undefined,
        category,
        area,
        venue_name: venueName.trim(),
        lat: resolvedCoords?.lat ?? null,
        lng: resolvedCoords?.lng ?? null,
        start_at: startIso,
        end_at: endIso,
        entry_fee: entryFee.trim() || 'Free',
        source_url: urlResult.data,
        posterPreviewUrl: posterPreview,
        turnstileToken: turnstileToken ?? undefined,
      });
      setSubmitted(true);
      playSuccess();
      toast.success('Event sent to the Davao review queue!');
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Submission failed. Please retry.';
      playError();
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-canvas lg:bg-subtle">
      <header className="sticky top-0 z-20 border-b-2 border-border-chunky bg-canvas px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top,0px))] lg:px-6">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-3 lg:max-w-5xl">
          <Link
            to="/"
            aria-label="Back to events"
            className={buttonVariants({ variant: 'secondary', size: 'icon' })}
          >
            <ArrowLeft size={20} weight="bold" aria-hidden="true" />
          </Link>

          <div className="flex items-center gap-2">
            <BrandMascot size="sm" />
            <h1 className="font-allo-round text-lg font-black text-ink">
              Submit Event
            </h1>
          </div>

          <div className="size-11" aria-hidden="true" />
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-5 px-4 py-5 pb-12 lg:max-w-5xl lg:px-6 lg:py-8">
        {submitted ? (
          <TactileCard
            padding="lg"
            className="mx-auto flex w-full max-w-md flex-col items-center gap-4 text-center"
          >
            <div className="relative inline-flex items-center justify-center">
              <span
                aria-hidden="true"
                className="spark-dot pointer-events-none absolute size-2.5 rounded-full bg-gold"
                style={{ '--spark-x': '-34px', '--spark-y': '-24px' } as CSSProperties}
              />
              <span
                aria-hidden="true"
                className="spark-dot pointer-events-none absolute size-2 rounded-full bg-brand"
                style={{ '--spark-x': '36px', '--spark-y': '-20px' } as CSSProperties}
              />
              <span
                aria-hidden="true"
                className="spark-dot pointer-events-none absolute size-2 rounded-full bg-gulf"
                style={{ '--spark-x': '-30px', '--spark-y': '26px' } as CSSProperties}
              />
              <span
                aria-hidden="true"
                className="spark-dot pointer-events-none absolute size-2.5 rounded-full bg-gold"
                style={{ '--spark-x': '32px', '--spark-y': '24px' } as CSSProperties}
              />
              <span className="choreo-pop inline-flex size-14 items-center justify-center rounded-2xl border-2 border-brand-deep shadow-[0_4px_0_var(--color-brand-deep)] bg-brand text-ink-deep">
                <CheckCircle size={32} weight="duotone" aria-hidden="true" />
              </span>
            </div>
            <div
              className="choreo-item flex flex-col gap-1"
              style={
                {
                  '--choreo-delay': '55ms',
                  '--choreo-dur': '220ms',
                  '--choreo-y': '6px',
                } as CSSProperties
              }
            >
              <h2 className="font-allo-round text-xl font-black text-ink">
                Sent for review
              </h2>
              <p className="text-sm text-ink-secondary">
                A local moderator will check the poster and map pin before
                publishing.
              </p>
            </div>
            <div
              className="choreo-item flex w-full flex-col gap-2.5 sm:flex-row"
              style={
                {
                  '--choreo-delay': '95ms',
                  '--choreo-dur': '200ms',
                  '--choreo-y': '4px',
                } as CSSProperties
              }
            >
              <Link to="/" className="flex-1">
                <Button variant="primary" fullWidth>
                  Back to Events
                </Button>
              </Link>
            </div>
          </TactileCard>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="flex flex-col gap-5 lg:grid lg:grid-cols-[360px_1fr] lg:items-start lg:gap-8"
          >
            {/* Left Column (sticky on desktop): Poster Dropzone */}
            <div className="flex flex-col gap-3 lg:sticky lg:top-24">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/webp,image/jpeg,image/png"
                onChange={onFileInputChange}
                className="sr-only"
                aria-label="Upload event poster"
              />
              <div className="rounded-[20px] border-2 border-border-chunky bg-canvas p-3 shadow-[0_4px_0_var(--color-border-chunky)]">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={onDrop}
                  className={`flex w-full cursor-pointer flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed p-6 text-center transition-colors lg:min-h-[320px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gulf ${
                    dragging
                      ? 'border-gulf bg-gulf-pale'
                      : 'border-brand-deep/70 bg-brand-pale/60 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-brand-pale'
                  }`}
                >
                  {posterPreview ? (
                    <div className="flex w-full flex-col items-center gap-2">
                      <img
                        src={posterPreview}
                        alt="Uploaded event poster preview"
                        className="max-h-64 rounded-2xl border-2 border-border-chunky bg-ink-deep object-contain"
                      />
                      <span className="font-allo-crisp text-xs font-bold text-brand-deep">
                        {posterMeta} · Tap to replace
                      </span>
                    </div>
                  ) : (
                    <>
                      <span className="inline-flex size-12 items-center justify-center rounded-2xl border-2 border-gold-deep bg-gold text-ink-deep shadow-[0_3px_0_var(--color-gold-deep)]">
                        <CloudArrowUp
                          size={26}
                          weight="duotone"
                          aria-hidden="true"
                        />
                      </span>
                      <span className="font-allo-round text-base font-extrabold text-ink">
                        Upload Event Poster
                      </span>
                      <span className="font-allo-friendly text-sm text-ink-secondary">
                        Drop a JPG, PNG, or WebP poster. Compresses to WebP in
                        your browser.
                      </span>
                      <span className="mt-1 inline-flex items-center rounded-xl border-2 border-border-chunky bg-canvas px-3.5 py-1.5 font-allo-round text-xs font-extrabold text-ink shadow-[0_2px_0_var(--color-border-chunky)]">
                        Choose poster
                      </span>
                    </>
                  )}
                </button>
              </div>
              <p className="hidden font-allo-friendly text-xs text-ink-secondary lg:block">
                Square (1:1) and portrait (4:5) posters display without cropping
                on event pages.
              </p>
            </div>

            {/* Right Column: Links, Details, Turnstile & Submit */}
            <div className="flex min-w-0 flex-col gap-5">
              {/* Source & Maps Links */}
              <div className="flex flex-col gap-3.5 rounded-[20px] lg:border-2 lg:border-border-chunky lg:bg-canvas lg:p-5 lg:shadow-[0_4px_0_var(--color-border-chunky)]">
              <label className="flex flex-col gap-1.5">
                <span className="font-allo-round text-sm font-extrabold text-ink">
                  FB / IG Post Link *
                </span>
                <Input
                  type="url"
                  required
                  autoCapitalize="none"
                  autoCorrect="off"
                  enterKeyHint="next"
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  placeholder="https://www.facebook.com/events/..."
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="font-allo-round text-sm font-extrabold text-ink">
                  Google Maps Link (optional)
                </span>
                <Input
                  type="url"
                  autoCapitalize="none"
                  autoCorrect="off"
                  enterKeyHint="next"
                  value={mapsUrl}
                  onChange={(e) => setMapsUrl(e.target.value)}
                  placeholder="https://www.google.com/maps/place/.../@7.0718,125.6123,17z"
                />
              </label>
            </div>

            {/* Editable Event Details Panel */}
            <section className="flex flex-col gap-3.5 rounded-[20px] border-2 border-border-chunky bg-subtle p-4 shadow-[0_4px_0_var(--color-border-chunky)] lg:bg-canvas lg:p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <CalendarBlank
                    size={18}
                    weight="duotone"
                    className="text-brand-deep"
                    aria-hidden="true"
                  />
                  <span className="font-allo-round text-sm font-extrabold text-ink">
                    Event Details
                  </span>
                </div>
              </div>

              <label className="flex flex-col gap-1">
                <span className="font-allo-round text-xs font-extrabold text-ink-secondary">
                  Event Title *
                </span>
                <Input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Matina Night Food Crawl"
                />
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1">
                  <span className="font-allo-round text-xs font-extrabold text-ink-secondary">
                    Category
                  </span>
                  <Select
                    value={category}
                    onValueChange={(v) => setCategory(v as EventCategory)}
                  >
                    <SelectTrigger aria-label="Event Category" className="min-h-12">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {EventCategorySchema.options.map((cat) => (
                          <SelectItem key={cat} value={cat}>
                            {EVENT_CATEGORY_LABELS[cat]}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-col gap-1">
                  <span className="font-allo-round text-xs font-extrabold text-ink-secondary">
                    Davao Area
                  </span>
                  <Select
                    value={area}
                    onValueChange={(v) => setArea(v as EventArea)}
                  >
                    <SelectTrigger aria-label="Davao Area" className="min-h-12">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {EventAreaSchema.options.map((slug) => (
                          <SelectItem key={slug} value={slug}>
                            {EVENT_AREA_LABELS[slug]}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <label className="flex flex-col gap-1">
                <span className="font-allo-round text-xs font-extrabold text-ink-secondary">
                  Venue *
                </span>
                <Input
                  type="text"
                  required
                  value={venueName}
                  onChange={(e) => handleVenueChange(e.target.value)}
                  placeholder="e.g. Azuela Cove, Three Yards, Rizal Park"
                />
                {resolvedCoords ? (
                  <span className="mt-1 inline-flex items-center gap-1 font-allo-crisp text-xs font-bold text-brand-deep">
                    <MapPin size={14} weight="duotone" aria-hidden="true" />
                    Auto-pinned via {resolvedCoords.source} (
                    {resolvedCoords.lat.toFixed(4)}, {resolvedCoords.lng.toFixed(4)})
                  </span>
                ) : null}
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1">
                  <span className="font-allo-round text-xs font-extrabold text-ink-secondary">
                    Starts
                  </span>
                  <Input
                    type="datetime-local"
                    required
                    value={startLocal}
                    onChange={(e) => setStartLocal(e.target.value)}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-allo-round text-xs font-extrabold text-ink-secondary">
                    Ends
                  </span>
                  <Input
                    type="datetime-local"
                    required
                    value={endLocal}
                    onChange={(e) => setEndLocal(e.target.value)}
                  />
                </label>
              </div>
              <p className="-mt-1.5 font-allo-friendly text-xs text-ink-secondary">
                Davao time (PHT). Multi-day event? Pick the first and last day.
                Listings hide automatically once they end.
              </p>

              <div className="flex flex-col gap-1.5">
                <label className="flex flex-col gap-1">
                  <span className="font-allo-round text-xs font-extrabold text-ink-secondary">
                    Entrance Fee
                  </span>
                  <Input
                    type="text"
                    value={entryFee}
                    onChange={(e) => setEntryFee(e.target.value)}
                    placeholder="Free, ₱150, or Ticketed"
                  />
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['Free', '₱100', '₱250', 'Ticketed'] as const).map(
                    (preset) => {
                      const active =
                        entryFee.trim().toLowerCase() === preset.toLowerCase();
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            playTap();
                            setEntryFee(preset);
                          }}
                          className={
                            active
                              ? 'min-h-8 cursor-pointer rounded-full border-2 border-brand-deep bg-brand px-3 font-allo-round text-xs font-extrabold text-ink-deep shadow-[0_2px_0_var(--color-brand-deep)] active:translate-y-[1px] active:shadow-none'
                              : 'min-h-8 cursor-pointer rounded-full border-2 border-border-chunky bg-canvas px-3 font-allo-round text-xs font-extrabold text-ink-secondary shadow-[0_2px_0_var(--color-border-chunky)] [@media(hover:hover)_and_(pointer:fine)]:hover:text-ink active:translate-y-[1px] active:shadow-none'
                          }
                        >
                          {preset}
                        </button>
                      );
                    },
                  )}
                </div>
              </div>

              <label className="flex flex-col gap-1">
                <span className="font-allo-round text-xs font-extrabold text-ink-secondary">
                  Caption or Showtimes (optional)
                </span>
                <Textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={400}
                  placeholder="Paste your FB/IG caption or key details (e.g. Tue–Fri 8 PM, Weekends 4:30 & 8 PM). We'll tidy it up before publishing."
                />
              </label>
            </section>

            <TurnstileWidget onToken={setTurnstileToken} />

            {formError ? (
              <p
                role="alert"
                className="rounded-2xl border-2 border-danger bg-danger-pale px-4 py-2.5 text-sm font-bold text-danger-deep"
              >
                {formError}
              </p>
            ) : null}

            <div className="flex flex-col gap-2">
              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                disabled={submitting}
              >
                <PaperPlaneTilt size={20} weight="bold" aria-hidden="true" />
                <span>
                  {submitting ? 'Submitting…' : 'Submit for Review'}
                </span>
              </Button>
              <p className="text-center font-allo-friendly text-xs text-ink-secondary">
                Reviewed by a local moderator before going live.
              </p>
            </div>
            </div>
          </form>
        )}

        <footer className="mt-auto pt-4 text-center font-allo-friendly text-xs text-ink-muted">
          Developed by{' '}
          <a
            href="https://kennethbulaga.co/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-0.5 font-semibold text-ink-secondary underline decoration-border-hover underline-offset-2 transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gulf rounded-sm"
          >
            <span>Kenneth Bulaga</span>
            <ArrowUpRight size={12} weight="bold" aria-hidden="true" />
          </a>
        </footer>
      </main>
    </div>
  );
}
