export type WatchPreview = (invalidate: () => void) => void;
export interface RenderSource {
  pending: string;
  finished: string;
  claim(
    signal: AbortSignal,
  ): Promise<((watch: WatchPreview) => Promise<void>) | undefined>;
}
