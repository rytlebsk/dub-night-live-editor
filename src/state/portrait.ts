import type { Character } from '../core/core.js';
import CropDialog from '../components/dialogs/CropDialog.vue';
import { api, messageOf } from '../lib/api';
import { pickFile } from '../lib/files';
import { openDialog } from './dialogs';
import { commit, project, state } from './editor';
import { stop } from './playback';
import { toast } from './toasts';
import { t } from '../i18n';

async function crop(source: CanvasImageSource, width: number, height: number, character: Character) {
  const png = await openDialog<Blob>(CropDialog, { source, width, height, name: character.name });
  if (!png || !state.id) return;
  try {
    const { file } = await api.portrait(state.id, png);
    const c = project.value.characters.find((x) => x.id === character.id);
    if (c) { c.portrait = file; commit(); }
  } catch (e) { toast(t('cast.portraitFailed', { reason: messageOf(e) })); }
}

export async function grabPortrait(character: Character) {
  stop();
  const video = document.querySelector<HTMLVideoElement>('#video')!;
  if (video.seeking) await new Promise((r) => video.addEventListener('seeked', r, { once: true }));
  if (!video.videoWidth) return toast(t('cast.videoNotReady'));
  void crop(video, video.videoWidth, video.videoHeight, character);
}

export const uploadPortrait = (character: Character) => pickFile('image/*', async (file) => {
  try { const image = await createImageBitmap(file); void crop(image, image.width, image.height, character); }
  catch { toast(t('cast.badImage')); }
});
