export type TargetOs = 'mac' | 'windows' | 'linux';
export type LocalOutputCodec = 'prores' | 'compact-alpha' | 'burn-attached';

export interface LocalCommandParams {
  os: TargetOs;
  codec: LocalOutputCodec;
  width: number;
  height: number;
  fps: number;
  ratioSlug: string;
  zipFilename: string;
  mediaName: string | null;
  mediaKind: 'audio' | 'video' | null;
  /** Where the exported frames start in the source media (trim In / chunk start). */
  mediaStartSec: number;
  durationSec: number;
}

export interface OsCommandOutput {
  os: TargetOs;
  osLabel: string;
  shellLabel: string;
  prereqLabel: string;
  prereqCommand: string;
  prereqHint: string;
  renderTitle: string;
  outputFilename: string;
  allInOneCommand: string;
  compatibilityNote: string;
}

function escapePosixDoubleQuoted(value: string): string {
  return value.replace(/(["\\$`])/g, '\\$1');
}

function escapePowerShellDoubleQuoted(value: string): string {
  return value.replace(/(`|"|\$)/g, '`$1');
}

function getFileStem(filename: string): string {
  const idx = filename.lastIndexOf('.');
  if (idx <= 0) return filename;
  return filename.slice(0, idx);
}

export function detectDefaultOs(): TargetOs {
  if (typeof navigator === 'undefined') return 'mac';
  const ua = (navigator.userAgent || '').toLowerCase();
  if (ua.includes('win')) return 'windows';
  if (ua.includes('linux') && !ua.includes('android')) return 'linux';
  return 'mac';
}

export function buildLocalOsCommand(params: LocalCommandParams): OsCommandOutput {
  const { os, codec, width, height, fps, ratioSlug, zipFilename, mediaName, mediaKind, mediaStartSec, durationSec } =
    params;
  // Input-side seek keeps the source media aligned with frame_00001.
  const mediaSeek = `-ss ${mediaStartSec.toFixed(3)} -t ${durationSec.toFixed(3)} `;
  const targetMedia = mediaName ?? 'your_video.mp4';
  const stem = getFileStem(targetMedia);
  const tmpDir = `_cap_frames_${ratioSlug}_${fps}fps`;

  const osMeta: Record<
    TargetOs,
    { osLabel: string; shellLabel: string; prereqLabel: string; prereqCommand: string; prereqHint: string }
  > = {
    mac: {
      osLabel: 'macOS',
      shellLabel: 'Terminal (Zsh / Bash)',
      prereqLabel: 'Install FFmpeg once (Homebrew)',
      prereqCommand: 'brew install ffmpeg',
      prereqHint: 'Built-in macOS unzip is already installed. Run "cd ~/Downloads" first if your zip is in Downloads.',
    },
    windows: {
      osLabel: 'Windows',
      shellLabel: 'PowerShell',
      prereqLabel: 'Install FFmpeg once (Winget)',
      prereqCommand: 'winget install --id Gyan.FFmpeg -e',
      prereqHint: 'Close and reopen PowerShell once after installing. Run "cd $HOME\\Downloads" first if your zip is in Downloads.',
    },
    linux: {
      osLabel: 'Linux',
      shellLabel: 'Bash Terminal',
      prereqLabel: 'Install FFmpeg & unzip once',
      prereqCommand: 'sudo apt update && sudo apt install -y ffmpeg unzip',
      prereqHint: 'Fedora: "sudo dnf install ffmpeg unzip" · Arch: "sudo pacman -S ffmpeg unzip".',
    },
  };

  const meta = osMeta[os];
  const isWin = os === 'windows';
  const esc = isWin ? escapePowerShellDoubleQuoted : escapePosixDoubleQuoted;

  const escZip = esc(zipFilename);
  const escMedia = esc(targetMedia);
  const escStem = esc(stem);
  const escTmp = esc(tmpDir);
  const framePattern = isWin ? `.\\${escTmp}\\frame_%05d.png` : `${escTmp}/frame_%05d.png`;

  let outputFilename = '';
  let renderTitle = '';
  let compatibilityNote = '';
  let ffmpegArgs = '';

  if (codec === 'prores') {
    outputFilename = `captions_${ratioSlug}_${fps}fps_prores4444.mov`;
    renderTitle = 'All-in-one command → Transparent ProRes 4444 (.mov)';
    compatibilityNote =
      'Works with transparency in DaVinci Resolve, Adobe Premiere Pro, Final Cut Pro, and CapCut across macOS, Windows, and Linux.';
    const outRef = isWin ? `.\\${esc(outputFilename)}` : esc(outputFilename);
    ffmpegArgs = `ffmpeg -y -framerate ${fps} -i "${framePattern}" -c:v prores_ks -profile:v 4444 -pix_fmt yuva444p10le "${outRef}"`;
  } else if (codec === 'compact-alpha') {
    if (os === 'mac') {
      outputFilename = `captions_${ratioSlug}_${fps}fps_h265_alpha.mov`;
      renderTitle = 'All-in-one command → Compact H.265 Alpha (.mov)';
      compatibilityNote =
        'Uses Apple VideoToolbox hardware H.265 alpha for much smaller files. Supported on macOS in Premiere Pro, DaVinci Resolve, Final Cut Pro, and CapCut.';
      ffmpegArgs = `ffmpeg -y -framerate ${fps} -i "${framePattern}" -c:v hevc_videotoolbox -allow_sw 1 -alpha_quality 0.85 -pix_fmt yuva420p -tag:v hvc1 "${esc(
        outputFilename
      )}"`;
    } else {
      outputFilename = `captions_${ratioSlug}_${fps}fps_vp9_alpha.webm`;
      renderTitle = 'All-in-one command → Compact VP9 Alpha (.webm)';
      compatibilityNote =
        'Standard FFmpeg libx265 on Windows/Linux cannot store transparency, so this creates a compact VP9 Alpha (.webm) for CapCut, OBS, and Web. For DaVinci Resolve or Premiere on Windows/Linux, pick ProRes 4444 Alpha.';
      const outRef = isWin ? `.\\${esc(outputFilename)}` : esc(outputFilename);
      ffmpegArgs = `ffmpeg -y -framerate ${fps} -i "${framePattern}" -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 4M -auto-alt-ref 0 "${outRef}"`;
    }
  } else {
    outputFilename = `${stem}_captioned.mp4`;
    const outRef = isWin ? `.\\${escStem}_captioned.mp4` : `${escStem}_captioned.mp4`;
    const mediaRef = isWin ? `.\\${escMedia}` : escMedia;
    if (mediaKind === 'audio') {
      renderTitle = `All-in-one command → MP4 with ${targetMedia}`;
      compatibilityNote = `Combines a ${width}×${height} dark backdrop, your animated captions, and audio track "${targetMedia}" into a ready-to-share H.264 MP4.`;
      ffmpegArgs = `ffmpeg -y -f lavfi -i "color=c=#0A0B0E:s=${width}x${height}:r=${fps}" -framerate ${fps} -i "${framePattern}" ${mediaSeek}-i "${mediaRef}" -filter_complex "[0:v][1:v]overlay=0:0:shortest=1[v]" -map "[v]" -map 2:a -c:v libx264 -pix_fmt yuv420p -crf 18 -c:a aac -b:a 192k -shortest "${outRef}"`;
    } else {
      renderTitle = `All-in-one command → Burn onto ${targetMedia}`;
      compatibilityNote = `Crops/scales "${targetMedia}" to ${width}×${height}, overlays the captions frame-by-frame, and keeps original audio in a social-ready H.264 MP4.`;
      ffmpegArgs = `ffmpeg -y ${mediaSeek}-i "${mediaRef}" -framerate ${fps} -i "${framePattern}" -filter_complex "[0:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}[bg];[bg][1:v]overlay=0:0:shortest=1[v]" -map "[v]" -map 0:a? -c:v libx264 -pix_fmt yuv420p -crf 18 -c:a aac -b:a 192k "${outRef}"`;
    }
  }

  const allInOneCommand = isWin
    ? `Expand-Archive -Path ".\\${escZip}" -DestinationPath ".\\${escTmp}" -Force; ${ffmpegArgs}; if ($?) { Remove-Item ".\\${escTmp}" -Recurse -Force }`
    : `mkdir -p "${escTmp}" && unzip -oq "${escZip}" -d "${escTmp}" && ${ffmpegArgs} && rm -rf "${escTmp}"`;

  return {
    os,
    osLabel: meta.osLabel,
    shellLabel: meta.shellLabel,
    prereqLabel: meta.prereqLabel,
    prereqCommand: meta.prereqCommand,
    prereqHint: meta.prereqHint,
    renderTitle,
    outputFilename,
    allInOneCommand,
    compatibilityNote,
  };
}
