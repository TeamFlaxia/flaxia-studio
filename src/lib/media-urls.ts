/**
 * Blob URL lifecycle for preview media.
 *
 * Create/revoke are injectable so the cache can be unit tested without a
 * browser. The preview view uses one instance for both stills and media
 * elements, and releases every URL when it is disposed.
 */
export class MediaUrlCache {
  private readonly urls = new Map<string, string>();
  private readonly pending = new Set<string>();
  private readonly missing = new Set<string>();
  private readonly create: (blob: Blob) => string;
  private readonly revoke: (url: string) => void;

  constructor(
    create: (blob: Blob) => string = (blob) => URL.createObjectURL(blob),
    revoke: (url: string) => void = (url) => URL.revokeObjectURL(url),
  ) {
    this.create = create;
    this.revoke = revoke;
  }

  get(path: string): string | undefined {
    return this.urls.get(path);
  }

  /** True while a load is in flight or a previous load found no blob. */
  isBusy(path: string): boolean {
    return this.pending.has(path) || this.missing.has(path);
  }

  /** Reserves a path for one load; false for cached, busy or missing paths. */
  begin(path: string): boolean {
    if (this.urls.has(path) || this.pending.has(path) || this.missing.has(path)) return false;
    this.pending.add(path);
    return true;
  }

  /** Completes a load: caches a URL, or records that the blob is missing. */
  resolve(path: string, blob: Blob | null): string | null {
    this.pending.delete(path);
    if (!blob) {
      this.missing.add(path);
      return null;
    }
    const url = this.create(blob);
    this.urls.set(path, url);
    return url;
  }

  /** Clears an in-flight reservation after a failed read. */
  abort(path: string): void {
    this.pending.delete(path);
  }

  /** Lets a new document retry sources that were previously missing. */
  clearMissing(): void {
    this.missing.clear();
  }

  /** Releases every URL. The cache can be reused afterwards. */
  revokeAll(): void {
    for (const url of this.urls.values()) this.revoke(url);
    this.urls.clear();
    this.pending.clear();
    this.missing.clear();
  }
}
