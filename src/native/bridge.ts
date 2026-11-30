/**
 * Cross-Platform Native Bridge (Web PWA + Capacitor Android)
 * 1. Saves/shares exported `.m4b`, `.mp3`, and `.zip` files cleanly on both Web and Android.
 * 2. Connects `AudioPlayerController` to the custom Android `AudioSession` Capacitor plugin
 *    for Foreground Service wake-lock & lock-screen media notification controls.
 */

import { Capacitor, PluginListenerHandle, registerPlugin } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { AudioPlayerController } from '../core/audio/player';

export interface AudioSessionPluginInterface {
  updateSession(options: {
    title: string;
    chapter: string;
    author: string;
    isPlaying: boolean;
  }): Promise<void>;
  stopSession(): Promise<void>;
  addListener(
    eventName: 'mediaAction',
    listenerFunc: (data: { action: 'play' | 'pause' | 'next' | 'prev' }) => void
  ): Promise<PluginListenerHandle>;
}

const AudioSession = registerPlugin<AudioSessionPluginInterface>('AudioSession');

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.byteLength; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.byteLength));
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(''));
}

export async function saveOrShareExportedFile(
  fileName: string,
  mimeType: string,
  buffer: ArrayBuffer
): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const u8 = new Uint8Array(buffer);
    const b64 = uint8ToBase64(u8);
    const written = await Filesystem.writeFile({
      path: `exports/${fileName}`,
      data: b64,
      directory: Directory.Cache,
      recursive: true
    });
    await Share.share({
      title: fileName,
      url: written.uri,
      dialogTitle: `Save or Open ${fileName}`
    });
    return;
  }

  const blob = new Blob([buffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function attachNativeAudioSession(player: AudioPlayerController): void {
  if (!Capacitor.isNativePlatform()) return;

  player.setNativeBridge({
    async updateSession(opts) {
      try {
        await AudioSession.updateSession(opts);
      } catch {
        // Ignore if plugin unavailable
      }
    },
    async stopSession() {
      try {
        await AudioSession.stopSession();
      } catch {
        // Ignore
      }
    }
  });

  void AudioSession.addListener('mediaAction', ({ action }) => {
    if (action === 'play') void player.play();
    else if (action === 'pause') player.pause();
    else if (action === 'next') void player.nextChunk();
    else if (action === 'prev') void player.prevChunk();
  }).catch(() => {});
}
