import React, { useRef, useState } from 'react';
import { Check, FileAudio, FileVideo, Upload, X, FlaskConical, TriangleAlert, Pencil } from 'lucide-react';
import { ACCEPT_ATTRIBUTE, SUPPORTED_AUDIO_EXTENSIONS, SUPPORTED_VIDEO_EXTENSIONS } from '../engines/engineRegistry';
import { formatBytes } from '../engines/cache';
import { SampleShowcase } from './SampleShowcase';
import type { MediaFileInfo } from '../types/media';

interface DropZoneProps {
  media: MediaFileInfo | null;
  disabled?: boolean;
  errorMessage?: string | null;
  onFileSelected: (file: File) => void;
  onRenameMedia: (newName: string) => void;
  onGenerateTestClip: () => void;
  onClearMedia: () => void;
  onDemoPlayingChange?: (playing: boolean) => void;
}

function formatDuration(seconds: number): string {
  if (!seconds || !Number.isFinite(seconds)) return '0:00';
  const total = Math.max(0, Math.round(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const DropZone: React.FC<DropZoneProps> = ({
  media,
  disabled = false,
  errorMessage = null,
  onFileSelected,
  onRenameMedia,
  onGenerateTestClip,
  onClearMedia,
  onDemoPlayingChange,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0 || disabled) return;
    onFileSelected(files[0]);
  };

  const beginRename = () => {
    if (!media || disabled) return;
    setDraftName(media.name);
    setEditingName(true);
    window.requestAnimationFrame(() => {
      const el = renameInputRef.current;
      if (el) {
        el.focus();
        const dot = media.name.lastIndexOf('.');
        el.setSelectionRange(0, dot > 0 ? dot : media.name.length);
      }
    });
  };

  const commitRename = () => {
    if (!media) return;
    const cleaned = draftName.trim();
    setEditingName(false);
    if (!cleaned || cleaned === media.name) return;
    const hasDot = cleaned.includes('.');
    const finalName = hasDot ? cleaned : `${cleaned}.${media.extension}`;
    onRenameMedia(finalName);
  };

  if (media) {
    return (
      <section className="media-strip" aria-label="Loaded media file">
        <div className="media-strip-main">
          <div className="media-icon" aria-hidden="true">
            {media.isVideo ? <FileVideo size={20} strokeWidth={1.5} /> : <FileAudio size={20} strokeWidth={1.5} />}
          </div>
          <div className="media-meta">
            <div className="media-filename-row">
              {editingName ? (
                <form
                  className="media-rename-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    commitRename();
                  }}
                >
                  <input
                    ref={renameInputRef}
                    type="text"
                    className="media-rename-input"
                    value={draftName}
                    aria-label="Project file name"
                    onChange={(e) => setDraftName(e.target.value)}
                    onBlur={commitRename}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setEditingName(false);
                      }
                    }}
                  />
                  <button
                    type="submit"
                    className="media-rename-btn"
                    aria-label="Save name"
                    title="Save name"
                    onMouseDown={(e) => e.preventDefault()}
                  >
                    <Check size={14} strokeWidth={2} aria-hidden="true" />
                  </button>
                </form>
              ) : (
                <>
                  <h2 className="media-filename">{media.name}</h2>
                  <button
                    type="button"
                    className="media-rename-btn"
                    onClick={beginRename}
                    disabled={disabled}
                    aria-label="Rename project"
                    title="Rename project"
                  >
                    <Pencil size={13} strokeWidth={1.7} aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
            <dl className="media-facts">
              <div>
                <dt>Format</dt>
                <dd>{media.extension.toUpperCase()}</dd>
              </div>
              <div>
                <dt>Type</dt>
                <dd>{media.isVideo ? 'Video with audio' : 'Audio'}</dd>
              </div>
              <div>
                <dt>Duration</dt>
                <dd className="num">{formatDuration(media.durationSeconds)}</dd>
              </div>
              <div>
                <dt>Size</dt>
                <dd className="num">{formatBytes(media.sizeBytes)}</dd>
              </div>
              <div>
                <dt>Sample rate</dt>
                <dd className="num">{(media.sampleRate / 1000).toFixed(media.sampleRate % 1000 === 0 ? 0 : 1)} kHz</dd>
              </div>
            </dl>
          </div>
        </div>
        <div className="media-strip-actions">
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT_ATTRIBUTE}
            className="visually-hidden"
            onChange={(e) => {
              handleFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            className="btn btn--secondary"
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
          >
            Replace file
          </button>
          <button
            type="button"
            className="btn btn--ghost btn--icon"
            disabled={disabled}
            onClick={onClearMedia}
            aria-label="Remove loaded file"
            title="Remove file"
          >
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="hero-split">
      <section
        className={`dropzone${dragging ? ' is-dragging' : ''}`}
        onDragEnter={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
      >
        <div className="grain-layer" aria-hidden="true" />
        <input
          ref={inputRef}
          id="hushmux-file-input"
          type="file"
          accept={ACCEPT_ATTRIBUTE}
          className="visually-hidden"
          disabled={disabled}
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <div className="dropzone-inner">
          <div className="dropzone-icon" aria-hidden="true">
            <Upload size={26} strokeWidth={1.4} />
          </div>
          <h1 className="dropzone-title">Remove background noise in seconds.</h1>
          <p className="dropzone-copy">
            Drop any video or audio file to make your voice clear and crisp. Works right on your device with no uploads and zero quality loss.
          </p>
          <div className="dropzone-actions">
            <button
              type="button"
              className="btn btn--primary"
              disabled={disabled}
              onClick={() => inputRef.current?.click()}
            >
              Choose audio or video
            </button>
            <button
              type="button"
              className="btn btn--secondary btn--sample"
              disabled={disabled}
              onClick={onGenerateTestClip}
            >
              <FlaskConical size={14} strokeWidth={1.6} aria-hidden="true" />
              Try sample
            </button>
          </div>
          {errorMessage && (
            <div className="inline-alert is-error dropzone-alert" role="alert">
              <TriangleAlert size={15} strokeWidth={1.6} aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}
          <div className="format-block">
            <span className="format-heading">Supported formats</span>
            <div className="format-rows">
              <div className="format-row">
                <span className="format-kind">Audio</span>
                <ul className="format-chips" aria-label="Supported audio formats">
                  {SUPPORTED_AUDIO_EXTENSIONS.map((ext) => (
                    <li key={ext} className="format-chip">{ext}</li>
                  ))}
                </ul>
              </div>
              <div className="format-row">
                <span className="format-kind">Video</span>
                <ul className="format-chips" aria-label="Supported video formats">
                  {SUPPORTED_VIDEO_EXTENSIONS.map((ext) => (
                    <li key={ext} className="format-chip">{ext}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>

      <SampleShowcase onPlayingChange={onDemoPlayingChange} />
    </div>
  );
};
