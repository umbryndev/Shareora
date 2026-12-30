import React, { useEffect, useState } from 'react';
import {
  X,
  Download,
  ExternalLink,
  ZoomIn,
  ZoomOut,
  RotateCw,
  FileText,
  Copy,
  Check
} from 'lucide-react';
import { formatBytes } from '../../utils/crypto';

interface FilePreviewModalProps {
  fileName: string;
  blob: Blob | null;
  onClose: () => void;
  onDownload: () => void;
}

export const FilePreviewModal: React.FC<FilePreviewModalProps> = ({
  fileName,
  blob,
  onClose,
  onDownload,
}) => {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [url, setUrl] = useState<string>('');

  useEffect(() => {
    if (!blob) {
      setUrl('');
      return;
    }
    const objectUrl = URL.createObjectURL(blob);
    setUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [blob]);

  if (!blob) return null;

  const ext = fileName.split('.').pop()?.toLowerCase();
  const isImage = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext || '');
  const isVideo = ['mp4', 'webm', 'mov'].includes(ext || '');
  const isAudio = ['mp3', 'wav', 'ogg'].includes(ext || '');
  const isPdf = ext === 'pdf';
  const isText = ['txt', 'json', 'js', 'ts', 'jsx', 'tsx', 'html', 'css', 'py', 'md', 'csv', 'yaml', 'yml'].includes(ext || '');

  // Read text preview if applicable
  if (isText && textContent === null) {
    blob.text().then((text) => setTextContent(text)).catch(() => setTextContent('Could not load text preview'));
  }

  const handleCopyText = () => {
    if (textContent) {
      navigator.clipboard.writeText(textContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
      <div className="relative w-full max-w-4xl h-[85vh] liquid-glass-modal rounded-2xl border border-white/10 flex flex-col shadow-2xl overflow-hidden">
        {/* Header Bar */}
        <div className="h-14 px-6 border-b border-white/10 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center space-x-3">
            <FileText className="w-5 h-5 text-blue-400" />
            <div>
              <h3 className="text-sm font-bold text-white truncate max-w-sm">{fileName}</h3>
              <p className="text-[11px] text-slate-400">{formatBytes(blob.size)}</p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            {isImage && (
              <>
                <button
                  onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5"
                  title="Zoom Out"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setZoom((z) => Math.min(3, z + 0.25))}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5"
                  title="Zoom In"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5"
                  title="Rotate"
                >
                  <RotateCw className="w-4 h-4" />
                </button>
              </>
            )}

            {isText && (
              <button
                onClick={handleCopyText}
                className="flex items-center space-x-1 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-300 font-medium"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            )}

            <button
              onClick={onDownload}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 text-blue-400 border border-blue-500/30 text-xs font-semibold"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </button>

            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 bg-slate-950/60 p-4 flex items-center justify-center overflow-auto">
          {isImage && (
            <img
              src={url}
              alt={fileName}
              style={{
                transform: `scale(${zoom}) rotate(${rotation}deg)`,
                transition: 'transform 0.2s ease-out',
              }}
              className="max-h-full max-w-full object-contain rounded-lg shadow-lg"
            />
          )}

          {isVideo && (
            <video
              src={url}
              controls
              autoPlay
              className="max-h-full max-w-full rounded-lg shadow-lg"
            />
          )}

          {isAudio && (
            <div className="w-full max-w-md p-6 rounded-2xl liquid-glass border border-white/10 flex flex-col items-center">
              <audio src={url} controls className="w-full mt-4" />
            </div>
          )}

          {isPdf && url && (
            <iframe
              src={url}
              title={fileName}
              sandbox=""
              className="w-full h-full rounded-lg border border-white/10"
            />
          )}

          {isText && (
            <pre className="w-full h-full p-4 rounded-xl bg-slate-900/80 border border-white/10 text-xs font-mono text-slate-200 overflow-auto whitespace-pre-wrap">
              {textContent || 'Loading...'}
            </pre>
          )}

          {!isImage && !isVideo && !isAudio && !isPdf && !isText && (
            <div className="text-center space-y-3">
              <FileText className="w-16 h-16 text-slate-600 mx-auto" />
              <p className="text-sm font-semibold text-slate-300">
                Direct inline preview not supported for this file format.
              </p>
              <p className="text-xs text-slate-500">
                You can download the file to inspect it on your local device.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
