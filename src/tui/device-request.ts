/** Playback that failed because no device was active, waiting on Devices for the listener to pick one. */
export interface DeviceRequest {
  /** What the device is for, such as "play Flow Podcast". */
  purpose: string;
  /** Repeats the playback; returns the confirmation to show, if any. */
  retry(): Promise<string | null>;
}
