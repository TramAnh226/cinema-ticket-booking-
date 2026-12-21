import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, QrCode } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';

export function TicketQrCode({ payload, bookingCode }) {
  const [qrState, setQrState] = useState({ payload: '', dataUrl: '', error: false });
  const [copied, setCopied] = useState(false);
  const [isCopying, setIsCopying] = useState(false);
  const isMountedRef = useRef(true);
  const copyInFlightRef = useRef(false);
  const copyRequestIdRef = useRef(0);
  const copiedTimerRef = useRef(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!payload) {
      return undefined;
    }

    let active = true;
    QRCode.toString(String(payload), {
      type: 'svg',
      margin: 2,
      width: 192,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#09090b',
        light: '#ffffff',
      },
    })
      .then((svgMarkup) => {
        if (!active) return;
        setQrState({
          payload: String(payload),
          dataUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`,
          error: false,
        });
      })
      .catch(() => {
        if (!active) return;
        setQrState({
          payload: String(payload),
          dataUrl: '',
          error: true,
        });
      });

    return () => {
      active = false;
    };
  }, [payload]);

  const isCurrentPayload = qrState.payload === String(payload || '');
  const svgDataUrl = isCurrentPayload ? qrState.dataUrl : '';
  const qrError = isCurrentPayload ? qrState.error : false;

  const handleCopy = async () => {
    const textToCopy = bookingCode || payload;
    if (!textToCopy || copyInFlightRef.current) return;

    if (copiedTimerRef.current !== null) {
      window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = null;
    }

    if (typeof navigator?.clipboard?.writeText !== 'function') {
      setCopied(false);
      toast.error('Trình duyệt không hỗ trợ sao chép tự động. Vui lòng sao chép thủ công mã đặt chỗ.');
      return;
    }

    const requestId = copyRequestIdRef.current + 1;
    copyRequestIdRef.current = requestId;
    copyInFlightRef.current = true;
    setIsCopying(true);

    try {
      await navigator.clipboard.writeText(String(textToCopy));
      if (!isMountedRef.current || copyRequestIdRef.current !== requestId) return;
      setCopied(true);
      toast.success('Đã sao chép mã đặt chỗ');
      copiedTimerRef.current = window.setTimeout(() => {
        copiedTimerRef.current = null;
        if (isMountedRef.current && copyRequestIdRef.current === requestId) {
          setCopied(false);
        }
      }, 2000);
    } catch {
      if (!isMountedRef.current || copyRequestIdRef.current !== requestId) return;
      setCopied(false);
      toast.error('Không thể sao chép mã đặt chỗ');
    } finally {
      if (copyRequestIdRef.current === requestId) {
        copyInFlightRef.current = false;
        if (isMountedRef.current) {
          setIsCopying(false);
        }
      }
    }
  };

  if (!payload) return null;

  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-5 text-center">
      <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
        <QrCode className="size-4" aria-hidden="true" />
        <span>Vé điện tử QR soát vé tại rạp</span>
      </div>

      <div className="flex size-48 items-center justify-center rounded-xl border border-border bg-white p-2 shadow-xs">
        {svgDataUrl ? (
          <img
            src={svgDataUrl}
            alt={`Mã QR vé ${bookingCode || payload}`}
            className="size-full object-contain"
          />
        ) : qrError ? (
          <p className="px-3 text-xs text-zinc-700">
            Không thể tạo hình QR. Vui lòng đọc mã đặt chỗ bên dưới cho nhân viên soát vé.
          </p>
        ) : (
          <div className="size-40 animate-pulse rounded-lg bg-zinc-200" aria-label="Đang tạo mã QR" />
        )}
      </div>

      <div className="flex flex-col items-center gap-1.5">
        <p className="text-xs text-muted-foreground">Mã đặt chỗ / Nội dung QR</p>
        <div className="flex items-center gap-2">
          <code className="rounded-md bg-muted px-3 py-1 font-mono text-base font-bold tracking-widest text-foreground">
            {bookingCode || payload}
          </code>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCopy}
            disabled={isCopying}
            aria-label="Sao chép mã đặt chỗ"
          >
            {copied ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
            <span>{isCopying ? 'Đang chép...' : copied ? 'Đã chép' : 'Sao chép'}</span>
          </Button>
        </div>
        <p className="max-w-xs text-xs text-muted-foreground">
          Xuất trình mã QR này tại quầy soát vé trước giờ chiếu. Mã QR chỉ có hiệu lực cho một lần vào phòng chiếu.
        </p>
      </div>
    </div>
  );
}
