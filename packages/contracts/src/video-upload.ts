import {z} from 'zod';
export const EPISODE_VIDEO_EXTENSIONS=['mp4','mov','wmv','mkv','m4v'] as const;
export const EPISODE_VIDEO_FORMAT_LABEL=EPISODE_VIDEO_EXTENSIONS.map(value=>value.toUpperCase()).join('、');
export const EPISODE_VIDEO_ACCEPT=EPISODE_VIDEO_EXTENSIONS.map(value=>'.'+value).join(',');
export const EPISODE_VIDEO_SUFFIX=/\.(mp4|mov|wmv|mkv|m4v)$/i;
export const EpisodeVideoFilenameSchema=z.string().min(1).max(190).regex(EPISODE_VIDEO_SUFFIX,`仅支持${EPISODE_VIDEO_FORMAT_LABEL}视频`);
