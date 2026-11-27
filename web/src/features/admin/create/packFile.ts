// A modpack zip picked in the upload popover or dropped on the Create server dialog, read into the wizard's model:
// only the zip's file names are read (core packZip), to preselect the loader and Minecraft version.
import { detectPack, readZipNames } from '@h0/core/packZip';
import type { PackUpload } from './model';

export async function readPack(file: File): Promise<PackUpload> {
  if (!/\.zip$/i.test(file.name)) throw new Error('Pick a .zip file.');
  const guess = detectPack(await readZipNames(file));
  return { file, software: guess.software ?? '', version: guess.version ?? '', guess };
}

/** Whether a drag carries files (not text or a link dragged from the page). */
export const dragsFiles = (e: { dataTransfer: DataTransfer | null }) =>
  !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
