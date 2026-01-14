'use client';

import React, { useState, useCallback, useRef } from 'react';
import { removeBackground, type Config } from '@imgly/background-removal';
import JSZip from 'jszip';

// Aesthetic: Industrial tool design - dark, precise, functional
// Think professional darkroom software meets modern design tool

const STATUS = {
  PENDING: 'pending',
  PROCESSING: 'processing',
  COMPLETE: 'complete',
  ERROR: 'error'
};

const MODEL_OPTIONS = [
  { value: 'isnet_fp16', label: 'ISNet FP16', desc: 'Best quality (default)', size: '~176MB' },
  { value: 'isnet_quint8', label: 'ISNet Quint8', desc: 'Good quality, smaller', size: '~88MB' },
  { value: 'isnet', label: 'ISNet', desc: 'Standard quality', size: '~176MB' },
];

interface ImageItem {
  id: string;
  file: File;
  name: string;
  originalUrl: string;
  resultUrl: string | null;
  status: string;
  progress: number;
  error: string | null;
}

export default function BulkBackgroundRemover() {
  const [images, setImages] = useState<ImageItem[]>([]);
  const [selectedModel, setSelectedModel] = useState('isnet_fp16');
  const [isProcessing, setIsProcessing] = useState(false);
  const [modelLoaded, setModelLoaded] = useState(false);
  const [modelProgress, setModelProgress] = useState(0);
  const [selectedPreview, setSelectedPreview] = useState<string | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dropZoneRef = useRef<HTMLDivElement>(null);

  const handleFiles = useCallback((files: FileList | null) => {
    if (!files) return;
    const imageFiles = Array.from(files).filter(f => f.type.startsWith('image/'));
    const newImages: ImageItem[] = imageFiles.map((file, idx) => ({
      id: `${Date.now()}-${idx}-${Math.random().toString(36).substr(2,9)}`,
      file,
      name: file.name,
      originalUrl: URL.createObjectURL(file),
      resultUrl: null,
      status: STATUS.PENDING,
      progress: 0,
      error: null
    }));
    setImages(prev => [...prev, ...newImages]);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dropZoneRef.current?.classList.remove('drag-over');
    handleFiles(e.dataTransfer.files);
  }, [handleFiles]);

  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dropZoneRef.current?.classList.add('drag-over');
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dropZoneRef.current?.classList.remove('drag-over');
  }, []);

  const processImage = async (image: ImageItem) => {
    try {
      setImages(prev => prev.map(img => 
        img.id === image.id ? { ...img, status: STATUS.PROCESSING, progress: 0 } : img
      ));

      const config: Config = {
        model: selectedModel as "isnet" | "isnet_fp16" | "isnet_quint8",
        progress: (key: string, current: number, total: number) => {
          if (key === 'compute:inference') {
            const pct = Math.round((current / total) * 100);
            setImages(prev => prev.map(img => 
              img.id === image.id ? { ...img, progress: pct } : img
            ));
          }
          if (key.includes('fetch')) {
            setModelProgress(Math.round((current / total) * 100));
          }
        },
        output: {
          format: 'image/png',
          quality: 1.0
        }
      };

      const blob = await removeBackground(image.file, config);

      const resultUrl = URL.createObjectURL(blob);
      setImages(prev => prev.map(img => 
        img.id === image.id ? { ...img, status: STATUS.COMPLETE, resultUrl, progress: 100 } : img
      ));
      setModelLoaded(true);
    } catch (error) {
      console.error('Error processing:', image.name, error);
      setImages(prev => prev.map(img => 
        img.id === image.id ? { ...img, status: STATUS.ERROR, error: error instanceof Error ? error.message : 'Unknown error' } : img
      ));
    }
  };

  const processAll = async () => {
    if (isProcessing) return;
    setIsProcessing(true);
    
    const pending = images.filter(img => img.status === STATUS.PENDING || img.status === STATUS.ERROR);
    
    for (const image of pending) {
      await processImage(image);
    }
    
    setIsProcessing(false);
  };

  const downloadAll = async () => {
    const completed = images.filter(img => img.status === STATUS.COMPLETE && img.resultUrl);
    if (completed.length === 0) return;

    const zip = new JSZip();
    
    for (const img of completed) {
      if (!img.resultUrl) continue;
      const response = await fetch(img.resultUrl);
      const blob = await response.blob();
      const baseName = img.name.replace(/\.[^/.]+$/, '');
      zip.file(`${baseName}_no_bg.png`, blob);
    }

    const content = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(content);
    const a = document.createElement('a');
    a.href = url;
    a.download = `background-removed-${Date.now()}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadSingle = (img: ImageItem) => {
    if (!img.resultUrl) return;
    const a = document.createElement('a');
    a.href = img.resultUrl;
    const baseName = img.name.replace(/\.[^/.]+$/, '');
    a.download = `${baseName}_no_bg.png`;
    a.click();
  };

  const removeImage = (id: string) => {
    setImages(prev => {
      const img = prev.find(i => i.id === id);
      if (img) {
        if (img.originalUrl) URL.revokeObjectURL(img.originalUrl);
        if (img.resultUrl) URL.revokeObjectURL(img.resultUrl);
      }
      return prev.filter(i => i.id !== id);
    });
    if (selectedPreview === id) setSelectedPreview(null);
  };

  const clearAll = () => {
    images.forEach(img => {
      if (img.originalUrl) URL.revokeObjectURL(img.originalUrl);
      if (img.resultUrl) URL.revokeObjectURL(img.resultUrl);
    });
    setImages([]);
    setSelectedPreview(null);
  };

  const completedCount = images.filter(img => img.status === STATUS.COMPLETE).length;
  const pendingCount = images.filter(img => img.status === STATUS.PENDING).length;
  const previewImage = selectedPreview ? images.find(img => img.id === selectedPreview) : null;

  return (
    <div style={styles.container}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&family=Space+Grotesk:wght@400;500;600;700&display=swap');
        
        * { box-sizing: border-box; }
        
        .drag-over { 
          border-color: #00ff88 !important; 
          background: rgba(0, 255, 136, 0.05) !important;
        }
        
        .drop-zone:hover { border-color: #555; }
        
        .img-card:hover { 
          transform: translateY(-2px);
          box-shadow: 0 8px 32px rgba(0,0,0,0.4);
        }
        
        .btn:hover:not(:disabled) { 
          transform: translateY(-1px);
          filter: brightness(1.1);
        }
        
        .btn:active:not(:disabled) { transform: translateY(0); }
        
        .btn:disabled { opacity: 0.4; cursor: not-allowed; }
        
        .preview-toggle:hover { background: rgba(255,255,255,0.15); }
        
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.5; }
        }
        
        @keyframes shimmer {
          0% { background-position: -200% 0; }
          100% { background-position: 200% 0; }
        }
        
        .processing-indicator {
          animation: pulse 1.5s ease-in-out infinite;
        }
        
        .progress-bar {
          background: linear-gradient(90deg, #00ff88, #00cc6a, #00ff88);
          background-size: 200% 100%;
          animation: shimmer 2s linear infinite;
        }

        ::-webkit-scrollbar { width: 8px; height: 8px; }
        ::-webkit-scrollbar-track { background: #1a1a1a; }
        ::-webkit-scrollbar-thumb { background: #333; border-radius: 4px; }
        ::-webkit-scrollbar-thumb:hover { background: #444; }
      `}</style>

      {/* Header */}
      <header style={styles.header}>
        <div style={styles.logoSection}>
          <div style={styles.logo}>
            <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
              <rect x="2" y="2" width="28" height="28" rx="4" stroke="#00ff88" strokeWidth="2" strokeDasharray="4 2"/>
              <circle cx="16" cy="16" r="8" fill="#00ff88" fillOpacity="0.2" stroke="#00ff88" strokeWidth="2"/>
              <path d="M12 16l3 3 5-6" stroke="#00ff88" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </div>
          <div>
            <h1 style={styles.title}>Background Remover</h1>
            <p style={styles.subtitle}>Local AI • No Upload • Free</p>
          </div>
        </div>

        <div style={styles.modelSelector}>
          <label style={styles.modelLabel}>AI Model</label>
          <select 
            value={selectedModel} 
            onChange={(e) => setSelectedModel(e.target.value)}
            style={styles.select}
            disabled={isProcessing}
          >
            {MODEL_OPTIONS.map(opt => (
              <option key={opt.value} value={opt.value}>
                {opt.label} — {opt.desc}
              </option>
            ))}
          </select>
        </div>
      </header>

      {/* Model loading indicator */}
      {!modelLoaded && isProcessing && modelProgress > 0 && modelProgress < 100 && (
        <div style={styles.modelLoading}>
          <div style={styles.modelLoadingText}>
            <span className="processing-indicator">⬇</span> Loading AI model... {modelProgress}%
          </div>
          <div style={styles.modelProgressBar}>
            <div className="progress-bar" style={{ ...styles.modelProgressFill, width: `${modelProgress}%` }} />
          </div>
          <p style={styles.modelNote}>First run downloads ~40-176MB model (cached for future use)</p>
        </div>
      )}

      <div style={styles.mainContent}>
        {/* Left Panel - Drop Zone & Queue */}
        <div style={styles.leftPanel}>
          {/* Drop Zone */}
          <div
            ref={dropZoneRef}
            className="drop-zone"
            style={styles.dropZone}
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onClick={() => fileInputRef.current?.click()}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*"
              onChange={(e) => handleFiles(e.target.files)}
              style={{ display: 'none' }}
            />
            <div style={styles.dropContent}>
              <div style={styles.dropIcon}>
                <svg width="48" height="48" viewBox="0 0 48 48" fill="none">
                  <path d="M24 4v28M12 20l12 12 12-12" stroke="#666" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
                  <path d="M8 36v4a4 4 0 004 4h24a4 4 0 004-4v-4" stroke="#666" strokeWidth="3" strokeLinecap="round"/>
                </svg>
              </div>
              <p style={styles.dropText}>Drop images here</p>
              <p style={styles.dropSubtext}>or click to browse • PNG, JPG, WebP</p>
            </div>
          </div>

          {/* Stats & Actions */}
          {images.length > 0 && (
            <div style={styles.statsBar}>
              <div style={styles.stats}>
                <span style={styles.statItem}>
                  <span style={styles.statNumber}>{images.length}</span> total
                </span>
                <span style={styles.statDivider}>•</span>
                <span style={styles.statItem}>
                  <span style={{ ...styles.statNumber, color: '#00ff88' }}>{completedCount}</span> done
                </span>
                {pendingCount > 0 && (
                  <>
                    <span style={styles.statDivider}>•</span>
                    <span style={styles.statItem}>
                      <span style={{ ...styles.statNumber, color: '#ffaa00' }}>{pendingCount}</span> pending
                    </span>
                  </>
                )}
              </div>
              <div style={styles.actions}>
                <button 
                  className="btn"
                  style={{ ...styles.btn, ...styles.btnDanger }}
                  onClick={clearAll}
                  disabled={isProcessing}
                >
                  Clear All
                </button>
                <button 
                  className="btn"
                  style={{ ...styles.btn, ...styles.btnSecondary }}
                  onClick={downloadAll}
                  disabled={completedCount === 0}
                >
                  ⬇ ZIP ({completedCount})
                </button>
                <button 
                  className="btn"
                  style={{ ...styles.btn, ...styles.btnPrimary }}
                  onClick={processAll}
                  disabled={isProcessing || pendingCount === 0}
                >
                  {isProcessing ? (
                    <><span className="processing-indicator">◉</span> Processing...</>
                  ) : (
                    `▶ Process ${pendingCount > 0 ? `(${pendingCount})` : 'All'}`
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Image Queue */}
          <div style={styles.imageGrid}>
            {images.map(img => (
              <div 
                key={img.id} 
                className="img-card"
                style={{
                  ...styles.imageCard,
                  ...(img.status === STATUS.PROCESSING ? styles.imageCardProcessing : {}),
                  ...(selectedPreview === img.id ? styles.imageCardSelected : {})
                }}
                onClick={() => setSelectedPreview(img.id)}
              >
                <div style={styles.imageThumb}>
                  <img 
                    src={img.resultUrl || img.originalUrl} 
                    alt={img.name}
                    style={styles.thumbImg}
                  />
                  {img.status === STATUS.PROCESSING && (
                    <div style={styles.processingOverlay}>
                      <div style={styles.processingSpinner}>
                        <svg width="32" height="32" viewBox="0 0 32 32">
                          <circle cx="16" cy="16" r="12" fill="none" stroke="#333" strokeWidth="3"/>
                          <circle 
                            cx="16" cy="16" r="12" fill="none" stroke="#00ff88" strokeWidth="3"
                            strokeDasharray={`${img.progress * 0.75} 100`}
                            strokeLinecap="round"
                            transform="rotate(-90 16 16)"
                          />
                        </svg>
                        <span style={styles.processingPercent}>{img.progress}%</span>
                      </div>
                    </div>
                  )}
                  {img.status === STATUS.COMPLETE && (
                    <div style={styles.completeBadge}>✓</div>
                  )}
                  {img.status === STATUS.ERROR && (
                    <div style={styles.errorBadge}>✕</div>
                  )}
                </div>
                <div style={styles.imageInfo}>
                  <p style={styles.imageName}>{img.name}</p>
                  <div style={styles.imageActions}>
                    {img.status === STATUS.COMPLETE && (
                      <button 
                        className="btn"
                        style={styles.smallBtn}
                        onClick={(e) => { e.stopPropagation(); downloadSingle(img); }}
                      >
                        ⬇
                      </button>
                    )}
                    <button 
                      className="btn"
                      style={{ ...styles.smallBtn, ...styles.smallBtnDanger }}
                      onClick={(e) => { e.stopPropagation(); removeImage(img.id); }}
                      disabled={img.status === STATUS.PROCESSING}
                    >
                      ✕
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Panel - Preview */}
        <div style={styles.rightPanel}>
          {previewImage ? (
            <div style={styles.previewContainer}>
              <div style={styles.previewHeader}>
                <h3 style={styles.previewTitle}>{previewImage.name}</h3>
                {previewImage.status === STATUS.COMPLETE && (
                  <div style={styles.previewToggle}>
                    <button
                      className="preview-toggle"
                      style={{
                        ...styles.toggleBtn,
                        ...(showOriginal ? {} : styles.toggleBtnActive)
                      }}
                      onClick={() => setShowOriginal(false)}
                    >
                      Result
                    </button>
                    <button
                      className="preview-toggle"
                      style={{
                        ...styles.toggleBtn,
                        ...(showOriginal ? styles.toggleBtnActive : {})
                      }}
                      onClick={() => setShowOriginal(true)}
                    >
                      Original
                    </button>
                  </div>
                )}
              </div>
              <div style={styles.previewImageWrap}>
                <div style={styles.checkerboard}>
                  <img
                    src={
                      showOriginal || previewImage.status !== STATUS.COMPLETE
                        ? previewImage.originalUrl
                        : (previewImage.resultUrl || previewImage.originalUrl)
                    }
                    alt="Preview"
                    style={styles.previewImage}
                  />
                </div>
              </div>
              {previewImage.status === STATUS.COMPLETE && (
                <button
                  className="btn"
                  style={{ ...styles.btn, ...styles.btnPrimary, width: '100%', marginTop: '16px' }}
                  onClick={() => downloadSingle(previewImage)}
                >
                  ⬇ Download PNG
                </button>
              )}
              {previewImage.status === STATUS.ERROR && (
                <div style={styles.errorMessage}>
                  Error: {previewImage.error}
                </div>
              )}
            </div>
          ) : (
            <div style={styles.emptyPreview}>
              <div style={styles.emptyIcon}>
                <svg width="64" height="64" viewBox="0 0 64 64" fill="none">
                  <rect x="8" y="8" width="48" height="48" rx="8" stroke="#333" strokeWidth="2" strokeDasharray="4 4"/>
                  <circle cx="24" cy="24" r="6" stroke="#333" strokeWidth="2"/>
                  <path d="M8 48l16-16 12 12 12-16 8 8" stroke="#333" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </div>
              <p style={styles.emptyText}>Select an image to preview</p>
              <p style={styles.emptySubtext}>Click any thumbnail from the queue</p>
            </div>
          )}
        </div>
      </div>

      {/* Footer */}
      <footer style={styles.footer}>
        <p>Powered by <strong>@imgly/background-removal</strong> • ISNet/U²-Net AI models</p>
        <p style={styles.footerNote}>100% local processing • Your images never leave your device</p>
      </footer>
    </div>
  );
}

const styles: { [key: string]: React.CSSProperties } = {
  container: {
    minHeight: '100vh',
    background: 'linear-gradient(180deg, #0d0d0d 0%, #1a1a1a 100%)',
    color: '#fff',
    fontFamily: "'Space Grotesk', sans-serif",
    display: 'flex',
    flexDirection: 'column',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '20px 32px',
    borderBottom: '1px solid #222',
    background: 'rgba(0,0,0,0.3)',
  },
  logoSection: {
    display: 'flex',
    alignItems: 'center',
    gap: '16px',
  },
  logo: {
    width: '48px',
    height: '48px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'rgba(0, 255, 136, 0.1)',
    borderRadius: '12px',
    border: '1px solid rgba(0, 255, 136, 0.2)',
  },
  title: {
    fontSize: '24px',
    fontWeight: '700',
    margin: 0,
    letterSpacing: '-0.5px',
  },
  subtitle: {
    fontSize: '13px',
    color: '#666',
    margin: 0,
    fontFamily: "'JetBrains Mono', monospace",
  },
  modelSelector: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
  },
  modelLabel: {
    fontSize: '13px',
    color: '#888',
    fontFamily: "'JetBrains Mono', monospace",
  },
  select: {
    background: '#1a1a1a',
    border: '1px solid #333',
    borderRadius: '8px',
    padding: '10px 16px',
    color: '#fff',
    fontSize: '14px',
    fontFamily: "'JetBrains Mono', monospace",
    cursor: 'pointer',
    outline: 'none',
  },
  modelLoading: {
    padding: '16px 32px',
    background: 'rgba(0, 255, 136, 0.05)',
    borderBottom: '1px solid rgba(0, 255, 136, 0.1)',
  },
  modelLoadingText: {
    fontSize: '14px',
    fontFamily: "'JetBrains Mono', monospace",
    color: '#00ff88',
    marginBottom: '8px',
  },
  modelProgressBar: {
    height: '4px',
    background: '#222',
    borderRadius: '2px',
    overflow: 'hidden',
  },
  modelProgressFill: {
    height: '100%',
    borderRadius: '2px',
    transition: 'width 0.3s ease',
  },
  modelNote: {
    fontSize: '12px',
    color: '#666',
    marginTop: '8px',
    marginBottom: 0,
  },
  mainContent: {
    flex: 1,
    display: 'flex',
    gap: '0',
    overflow: 'hidden',
  },
  leftPanel: {
    flex: '1 1 60%',
    display: 'flex',
    flexDirection: 'column',
    borderRight: '1px solid #222',
    overflow: 'hidden',
  },
  dropZone: {
    margin: '24px',
    marginBottom: '16px',
    padding: '40px',
    border: '2px dashed #333',
    borderRadius: '16px',
    cursor: 'pointer',
    transition: 'all 0.2s ease',
    background: 'rgba(255,255,255,0.02)',
  },
  dropContent: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '12px',
  },
  dropIcon: {
    opacity: 0.5,
  },
  dropText: {
    fontSize: '18px',
    fontWeight: '600',
    color: '#888',
    margin: 0,
  },
  dropSubtext: {
    fontSize: '14px',
    color: '#555',
    margin: 0,
  },
  statsBar: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '12px 24px',
    background: 'rgba(255,255,255,0.02)',
    borderTop: '1px solid #222',
    borderBottom: '1px solid #222',
  },
  stats: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    fontSize: '14px',
    fontFamily: "'JetBrains Mono', monospace",
  },
  statItem: {
    color: '#888',
  },
  statNumber: {
    color: '#fff',
    fontWeight: '600',
  },
  statDivider: {
    color: '#444',
  },
  actions: {
    display: 'flex',
    gap: '8px',
  },
  btn: {
    padding: '10px 20px',
    borderRadius: '8px',
    border: 'none',
    fontSize: '14px',
    fontWeight: '600',
    cursor: 'pointer',
    transition: 'all 0.15s ease',
    fontFamily: "'Space Grotesk', sans-serif",
  },
  btnPrimary: {
    background: '#00ff88',
    color: '#000',
  },
  btnSecondary: {
    background: '#2a2a2a',
    color: '#fff',
    border: '1px solid #333',
  },
  btnDanger: {
    background: 'transparent',
    color: '#ff4444',
    border: '1px solid #442222',
  },
  imageGrid: {
    flex: 1,
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
    gap: '12px',
    padding: '16px 24px',
    overflowY: 'auto',
    alignContent: 'start',
  },
  imageCard: {
    background: '#1a1a1a',
    borderRadius: '12px',
    overflow: 'hidden',
    cursor: 'pointer',
    transition: 'all 0.2s ease',
    border: '2px solid transparent',
  },
  imageCardProcessing: {
    border: '2px solid rgba(0, 255, 136, 0.3)',
  },
  imageCardSelected: {
    border: '2px solid #00ff88',
  },
  imageThumb: {
    position: 'relative',
    aspectRatio: '1',
    background: `
      linear-gradient(45deg, #222 25%, transparent 25%),
      linear-gradient(-45deg, #222 25%, transparent 25%),
      linear-gradient(45deg, transparent 75%, #222 75%),
      linear-gradient(-45deg, transparent 75%, #222 75%)
    `,
    backgroundSize: '16px 16px',
    backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
    overflow: 'hidden',
  },
  thumbImg: {
    width: '100%',
    height: '100%',
    objectFit: 'contain',
  },
  processingOverlay: {
    position: 'absolute',
    inset: 0,
    background: 'rgba(0,0,0,0.7)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  processingSpinner: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  processingPercent: {
    position: 'absolute',
    fontSize: '10px',
    fontWeight: '700',
    fontFamily: "'JetBrains Mono', monospace",
    color: '#00ff88',
  },
  completeBadge: {
    position: 'absolute',
    top: '8px',
    right: '8px',
    width: '24px',
    height: '24px',
    background: '#00ff88',
    color: '#000',
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '14px',
    fontWeight: '700',
  },
  errorBadge: {
    position: 'absolute',
    top: '8px',
    right: '8px',
    width: '24px',
    height: '24px',
    background: '#ff4444',
    color: '#fff',
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '14px',
    fontWeight: '700',
  },
  imageInfo: {
    padding: '10px 12px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '8px',
  },
  imageName: {
    margin: 0,
    fontSize: '12px',
    fontFamily: "'JetBrains Mono', monospace",
    color: '#888',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    flex: 1,
  },
  imageActions: {
    display: 'flex',
    gap: '4px',
  },
  smallBtn: {
    width: '28px',
    height: '28px',
    padding: 0,
    background: '#2a2a2a',
    border: 'none',
    borderRadius: '6px',
    color: '#888',
    fontSize: '12px',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    transition: 'all 0.15s ease',
  },
  smallBtnDanger: {
    color: '#ff6666',
  },
  rightPanel: {
    flex: '1 1 40%',
    minWidth: '300px',
    display: 'flex',
    flexDirection: 'column',
    background: 'rgba(0,0,0,0.2)',
  },
  previewContainer: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    padding: '24px',
  },
  previewHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '16px',
  },
  previewTitle: {
    margin: 0,
    fontSize: '14px',
    fontFamily: "'JetBrains Mono', monospace",
    color: '#888',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  previewToggle: {
    display: 'flex',
    background: '#1a1a1a',
    borderRadius: '8px',
    padding: '4px',
    border: '1px solid #333',
  },
  toggleBtn: {
    padding: '8px 16px',
    background: 'transparent',
    border: 'none',
    borderRadius: '6px',
    color: '#666',
    fontSize: '13px',
    fontWeight: '500',
    cursor: 'pointer',
    transition: 'all 0.15s ease',
  },
  toggleBtnActive: {
    background: '#00ff88',
    color: '#000',
  },
  previewImageWrap: {
    flex: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 0,
  },
  checkerboard: {
    maxWidth: '100%',
    maxHeight: '100%',
    background: `
      linear-gradient(45deg, #1a1a1a 25%, transparent 25%),
      linear-gradient(-45deg, #1a1a1a 25%, transparent 25%),
      linear-gradient(45deg, transparent 75%, #1a1a1a 75%),
      linear-gradient(-45deg, transparent 75%, #1a1a1a 75%)
    `,
    backgroundSize: '24px 24px',
    backgroundPosition: '0 0, 0 12px, 12px -12px, -12px 0px',
    backgroundColor: '#252525',
    borderRadius: '12px',
    overflow: 'hidden',
    border: '1px solid #333',
  },
  previewImage: {
    display: 'block',
    maxWidth: '100%',
    maxHeight: 'calc(100vh - 350px)',
    objectFit: 'contain',
  },
  errorMessage: {
    marginTop: '16px',
    padding: '12px',
    background: 'rgba(255, 68, 68, 0.1)',
    border: '1px solid rgba(255, 68, 68, 0.3)',
    borderRadius: '8px',
    color: '#ff6666',
    fontSize: '13px',
    fontFamily: "'JetBrains Mono', monospace",
  },
  emptyPreview: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '16px',
    padding: '24px',
  },
  emptyIcon: {
    opacity: 0.3,
  },
  emptyText: {
    fontSize: '16px',
    color: '#555',
    margin: 0,
  },
  emptySubtext: {
    fontSize: '14px',
    color: '#444',
    margin: 0,
  },
  footer: {
    padding: '16px 32px',
    borderTop: '1px solid #222',
    textAlign: 'center',
    fontSize: '13px',
    color: '#555',
  },
  footerNote: {
    margin: '4px 0 0',
    fontSize: '12px',
    color: '#00ff88',
    opacity: 0.6,
  },
};
