import React, { useEffect, useRef, useState, useCallback } from 'react';
import jsQR from 'jsqr';
import { Camera, CameraOff, RefreshCw } from 'lucide-react';
import { Button } from '../../components/ui/Button';

interface StaffCameraScannerProps {
  onScan: (decodedText: string) => void;
  isScanning: boolean;
  onClose?: () => void;
}

export const StaffCameraScanner: React.FC<StaffCameraScannerProps> = ({
  onScan,
  isScanning,
  onClose
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const scanLoopRef = useRef<() => void>(() => {});

  const [hasCamera, setHasCamera] = useState<boolean>(true);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');

  const stopStream = useCallback(() => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsStreaming(false);
  }, []);

  // Update scanner function ref to avoid self-referential initialization warning
  useEffect(() => {
    scanLoopRef.current = () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;

      if (!video || !canvas || video.readyState !== video.HAVE_ENOUGH_DATA) {
        animFrameRef.current = requestAnimationFrame(() => scanLoopRef.current());
        return;
      }

      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        animFrameRef.current = requestAnimationFrame(() => scanLoopRef.current());
        return;
      }

      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: 'dontInvert'
      });

      if (code && code.data) {
        // Successful QR scan detected
        onScan(code.data);
        // Pause briefly before scanning next frame
        setTimeout(() => {
          if (animFrameRef.current) {
            animFrameRef.current = requestAnimationFrame(() => scanLoopRef.current());
          }
        }, 1000);
        return;
      }

      animFrameRef.current = requestAnimationFrame(() => scanLoopRef.current());
    };
  }, [onScan]);

  const startStream = useCallback(async () => {
    stopStream();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setHasCamera(false);
      setCameraError('Camera API is not supported in this browser environment.');
      return;
    }

    try {
      const constraints: MediaStreamConstraints = {
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.setAttribute('playsinline', 'true'); // Required for iOS
        await videoRef.current.play();
        setCameraError(null);
        setIsStreaming(true);
        animFrameRef.current = requestAnimationFrame(() => scanLoopRef.current());
      }
    } catch (err: any) {
      console.warn('Failed to start camera:', err);
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setCameraError('Camera access was denied. Please grant camera permissions or use manual ticket entry.');
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        setHasCamera(false);
        setCameraError('No video camera detected on this device. Please use manual ticket entry.');
      } else {
        setCameraError(`Camera error: ${err.message || 'Unable to access video stream.'}`);
      }
      setIsStreaming(false);
    }
  }, [facingMode, stopStream]);

  useEffect(() => {
    let isCancelled = false;

    if (isScanning) {
      // Async initialization avoids synchronous setState in render phase
      const timer = setTimeout(() => {
        if (!isCancelled) {
          startStream();
        }
      }, 0);
      return () => {
        isCancelled = true;
        clearTimeout(timer);
        stopStream();
      };
    } else {
      const timer = setTimeout(() => {
        if (!isCancelled) {
          stopStream();
        }
      }, 0);
      return () => {
        isCancelled = true;
        clearTimeout(timer);
      };
    }
  }, [isScanning, startStream, stopStream]);

  const handleToggleFacingMode = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  return (
    <div className="relative overflow-hidden rounded-2xl bg-black border border-border/60 shadow-2xl">
      {/* Hidden processing canvas */}
      <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

      {/* Video Viewfinder */}
      <div className="relative aspect-video sm:aspect-square max-h-[380px] w-full flex items-center justify-center bg-zinc-950 overflow-hidden">
        {hasCamera && !cameraError && (
          <video
            ref={videoRef}
            className="w-full h-full object-cover"
            playsInline
            muted
            autoPlay
            aria-label="Staff scanner video feed"
          />
        )}

        {/* Reticle Target Overlay */}
        {isStreaming && (
          <div className="absolute inset-0 pointer-events-none flex items-center justify-center p-6">
            <div className="relative w-48 h-48 sm:w-56 sm:h-56 border-2 border-brand-cyan/80 rounded-2xl shadow-[0_0_20px_rgba(6,182,212,0.4)]">
              {/* Corner accents */}
              <div className="absolute -top-1 -left-1 w-5 h-5 border-t-4 border-l-4 border-brand-cyan rounded-tl" />
              <div className="absolute -top-1 -right-1 w-5 h-5 border-t-4 border-r-4 border-brand-cyan rounded-tr" />
              <div className="absolute -bottom-1 -left-1 w-5 h-5 border-b-4 border-l-4 border-brand-cyan rounded-bl" />
              <div className="absolute -bottom-1 -right-1 w-5 h-5 border-b-4 border-r-4 border-brand-cyan rounded-br" />

              {/* Scanning laser line animation */}
              <div className="absolute inset-x-2 h-0.5 bg-brand-cyan/90 shadow-[0_0_8px_#06b6d4] animate-pulse top-1/2 -translate-y-1/2" />
            </div>
          </div>
        )}

        {/* Camera Error or Not Supported State */}
        {cameraError && (
          <div className="p-6 text-center space-y-3 max-w-sm">
            <div className="w-12 h-12 rounded-full bg-status-error/10 border border-status-error/30 text-status-error flex items-center justify-center mx-auto">
              <CameraOff className="w-6 h-6" />
            </div>
            <div className="text-sm font-semibold text-foreground">Camera Unavailable</div>
            <p className="text-xs text-foreground-subtle leading-relaxed">{cameraError}</p>
            <div className="pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={startStream}
                className="text-xs gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry Camera</span>
              </Button>
            </div>
          </div>
        )}

        {/* Loading State when starting camera */}
        {!isStreaming && !cameraError && (
          <div className="flex flex-col items-center justify-center gap-2 p-6 text-foreground-subtle">
            <Camera className="w-8 h-8 animate-pulse text-brand-cyan" />
            <span className="text-xs font-mono">Initializing Camera...</span>
          </div>
        )}
      </div>

      {/* Control bar */}
      <div className="p-3 bg-surface border-t border-border/40 flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-foreground-subtle">
          <span className="w-2 h-2 rounded-full bg-status-success animate-ping" />
          <span className="font-mono text-[11px]">
            {isStreaming ? 'Scanning for ArenaOS QR Pass...' : 'Scanner Standby'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {isStreaming && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleToggleFacingMode}
              className="h-8 px-2 text-xs text-foreground-subtle hover:text-foreground"
              title="Flip Camera"
            >
              <RefreshCw className="w-3.5 h-3.5 mr-1" />
              <span>Flip</span>
            </Button>
          )}

          {onClose && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              className="h-8 px-2.5 text-xs"
            >
              Close
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
