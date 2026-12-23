import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { defaultCampaign, defaultPopup, parseCampaign, parsePopup, type Campaign, type CampaignPopup } from './campaign';

const directory = path.join(process.env.DATA_DIR || './data', 'campaign');
const filename = path.join(directory, 'banner.json');

export async function readCampaign(): Promise<Campaign> {
  try {
    return parseCampaign(JSON.parse(await readFile(filename, 'utf8')));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return defaultCampaign(process.env.LANDING_CAMPAIGN_END);
    }
    throw error;
  }
}

export async function publicCampaign() {
  try {
    return await readCampaign();
  } catch (error) {
    console.error('Campaign unavailable', error);
    return { ...defaultCampaign(), enabled: false };
  }
}

const popupFile = path.join(directory, 'popup.json');

export async function readPopup(): Promise<CampaignPopup> {
  try {
    return parsePopup(JSON.parse(await readFile(popupFile, 'utf8')));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { ...defaultPopup };
    throw error;
  }
}

export async function publicPopup() {
  try {
    const popup = await readPopup();
    return popup.enabled ? popup : null;
  } catch (error) {
    console.error('Popup unavailable', error);
    return null;
  }
}

export function writePopup(value: CampaignPopup) {
  return writeSettings(popupFile, parsePopup(value));
}

export function writeCampaign(value: Campaign) {
  return writeSettings(filename, value);
}

async function writeSettings(destination: string, value: Campaign | CampaignPopup) {
  await mkdir(directory, { recursive: true });
  const temporary = path.join(directory, randomUUID() + '.tmp');
  try {
    await writeFile(temporary, JSON.stringify(value), { flag: 'wx' });
    await rename(temporary, destination);
  } finally {
    await unlink(temporary).catch(() => {});
  }
}

export async function saveBackground(bytes: Uint8Array) {
  const id = createHash('sha256').update(bytes).digest('hex');
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, id + '.webp'), bytes);
  return '/api/campaign-background?id=' + id;
}

export function readBackground(id: string) {
  return readFile(path.join(directory, id + '.webp'));
}
