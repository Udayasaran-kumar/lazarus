import React, { useRef, useState } from 'react'
import { extractLinks } from '../lib/extract'
import type { ExtractedLink } from '../lib/types'

interface InputPanelProps {
  onLinks: (links: ExtractedLink[], rawText: string) => void
  disabled?: boolean
}

export function InputPanel({ onLinks, disabled = false }: InputPanelProps): React.ReactElement {
  const [text, setText] = useState('')
  const [fileName, setFileName] = useState<string | null>(null)
  const [inlineError, setInlineError] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const fileReaderAvailable = typeof FileReader !== 'undefined'

  function handleTextChange(e: React.ChangeEvent<HTMLTextAreaElement>): void {
    setText(e.target.value)
    setInlineError(null)
    setFileName(null)
  }

  function loadFile(file: File): void {
    if (!fileReaderAvailable) return
    const reader = new FileReader()
    reader.onload = (e) => {
      const content = e.target?.result
      if (typeof content === 'string') {
        setText(content)
        setFileName(file.name)
        setInlineError(null)
      }
    }
    reader.onerror = () => {
      setInlineError('Could not read the file. Please paste its contents instead.')
    }
    reader.readAsText(file)
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>): void {
    const file = e.target.files?.[0]
    if (file) loadFile(file)
    // reset so same file can be re-selected
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>): void {
    e.preventDefault()
    setIsDragging(false)
    const file = e.dataTransfer.files[0]
    if (file) loadFile(file)
  }

  function handleDragOver(e: React.DragEvent<HTMLDivElement>): void {
    e.preventDefault()
    setIsDragging(true)
  }

  function handleDragLeave(): void {
    setIsDragging(false)
  }

  function handleSubmit(e: React.FormEvent): void {
    e.preventDefault()
    const trimmed = text.trim()
    if (!trimmed) {
      setInlineError('Please paste some text or drop a bookmarks file first.')
      return
    }
    const links = extractLinks(trimmed)
    if (links.length === 0) {
      setInlineError('No links found in your input.')
      return
    }
    setInlineError(null)
    onLinks(links, trimmed)
  }

  return (
    <section className="input-panel" aria-label="Link input">
      <form onSubmit={handleSubmit} noValidate>
        <div className="input-panel__textarea-wrap">
          <label htmlFor="lazarus-input" className="input-panel__label">
            Paste Markdown, HTML, or plain text
          </label>
          <textarea
            id="lazarus-input"
            className="input-panel__textarea"
            value={text}
            onChange={handleTextChange}
            placeholder="Paste your text with links here…"
            rows={12}
            disabled={disabled}
            aria-describedby={inlineError ? 'lazarus-input-error' : undefined}
            aria-invalid={inlineError !== null ? 'true' : undefined}
            spellCheck={false}
            maxLength={1_000_000}
          />
          {inlineError && (
            <p
              id="lazarus-input-error"
              className="input-panel__inline-error"
              role="alert"
              aria-live="assertive"
            >
              <span className="input-panel__error-icon" aria-hidden="true">✗</span>
              {inlineError}
            </p>
          )}
        </div>

        {fileReaderAvailable ? (
          <div
            className={`input-panel__dropzone${isDragging ? ' input-panel__dropzone--active' : ''}`}
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            aria-label="Drop zone for bookmarks.html"
          >
            <input
              ref={fileInputRef}
              type="file"
              id="lazarus-file"
              className="input-panel__file-input"
              accept=".html,.htm"
              onChange={handleFileChange}
              disabled={disabled}
              aria-label="Upload a bookmarks.html file"
            />
            <label htmlFor="lazarus-file" className="input-panel__file-label">
              <svg
                className="input-panel__upload-icon"
                width="20"
                height="20"
                viewBox="0 0 20 20"
                fill="none"
                aria-hidden="true"
                focusable="false"
              >
                <path
                  d="M10 2L5 8h4v8h2V8h4L10 2z"
                  fill="currentColor"
                />
                <path d="M3 16h14v2H3v-2z" fill="currentColor" opacity="0.6" />
              </svg>
              {fileName ? (
                <span>
                  <strong>{fileName}</strong> loaded
                </span>
              ) : (
                <span>
                  Drop a <strong>bookmarks.html</strong> file here, or{' '}
                  <span className="input-panel__file-cta">browse</span>
                </span>
              )}
            </label>
          </div>
        ) : (
          <p className="input-panel__no-filereader">
            File reading is not available in this browser. Please paste your bookmarks file contents
            directly into the text area above.
          </p>
        )}

        <div className="input-panel__actions">
          <button
            type="submit"
            className="btn btn--primary"
            disabled={disabled || !text.trim()}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
              focusable="false"
            >
              <circle cx="8" cy="4" r="3" fill="currentColor" opacity="0.9" />
              <path d="M4 14c0-2.2 1.8-4 4-4s4 1.8 4 4" stroke="currentColor" strokeWidth="1.5" fill="none" />
              <path d="M8 10v4M6 12l2 2 2-2" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" />
            </svg>
            Summon the Dead
          </button>
          {text && (
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => {
                setText('')
                setFileName(null)
                setInlineError(null)
              }}
              disabled={disabled}
            >
              Clear
            </button>
          )}
        </div>
      </form>
    </section>
  )
}
