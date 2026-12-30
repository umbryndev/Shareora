import React from 'react';
import {
  FileText,
  Image as ImageIcon,
  Film,
  Music,
  Code,
  Archive,
  Folder,
  File as FileGeneric,
} from 'lucide-react';

export function getFileIcon(fileName: string, isDirectory: boolean, className = 'w-5 h-5') {
  if (isDirectory) {
    return <Folder className={`${className} text-blue-400`} />;
  }

  const ext = fileName.split('.').pop()?.toLowerCase();
  switch (ext) {
    case 'pdf':
      return <FileText className={`${className} text-rose-400`} />;
    case 'jpg':
    case 'jpeg':
    case 'png':
    case 'gif':
    case 'webp':
    case 'svg':
      return <ImageIcon className={`${className} text-emerald-400`} />;
    case 'mp4':
    case 'mov':
    case 'webm':
    case 'mkv':
      return <Film className={`${className} text-amber-400`} />;
    case 'mp3':
    case 'wav':
    case 'ogg':
    case 'flac':
      return <Music className={`${className} text-violet-400`} />;
    case 'js':
    case 'ts':
    case 'jsx':
    case 'tsx':
    case 'json':
    case 'html':
    case 'css':
    case 'py':
    case 'rs':
    case 'go':
      return <Code className={`${className} text-cyan-400`} />;
    case 'zip':
    case 'rar':
    case '7z':
    case 'tar':
    case 'gz':
      return <Archive className={`${className} text-orange-400`} />;
    default:
      return <FileGeneric className={`${className} text-slate-400`} />;
  }
}
