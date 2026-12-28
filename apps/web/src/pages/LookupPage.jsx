import { zodResolver } from '@hookform/resolvers/zod';
import { ROLES } from '@cinema/shared';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router';
import { z } from 'zod';
import { Search, Ticket } from 'lucide-react';
import { BookingTicketDetail } from '@/components/booking/BookingTicketDetail';
import { formatBookingError } from '@/components/booking/bookingStatus';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useOptionalAuth } from '@/contexts/AuthContext';
import { lookupBooking } from '@/lib/bookingApi';

function buildLookupFormSchema(requireContact) {
  return z.object({
    bookingCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{8,16}$/, 'Mã đặt chỗ gồm 8–16 ký tự chữ và số (không dấu)'),
    contact: requireContact
      ? z
          .string()
          .trim()
          .min(4, 'Vui lòng nhập email hoặc số điện thoại dùng khi đặt vé')
          .max(255, 'Email hoặc số điện thoại tối đa 255 ký tự')
      : z
          .string()
          .trim()
          .max(255, 'Email hoặc số điện thoại tối đa 255 ký tự')
          .refine((val) => val === '' || val.length >= 4, 'Email hoặc số điện thoại tối thiểu 4 ký tự'),
  });
}

export default function LookupPage({ onRedirectToPayment }) {
  const auth = useOptionalAuth();
  const isCustomerSignedIn = Boolean(auth?.isAuthenticated && auth.user?.role === ROLES.CUSTOMER);
  const omitAuth = Boolean(auth?.isAuthenticated && !isCustomerSignedIn);
  const isAuthInitializing = Boolean(auth?.isInitializing);
  const authIdentity = auth?.isAuthenticated
    ? `${auth.user?.id ?? ''}:${auth.user?.role ?? ''}`
    : 'guest';

  const [searchParams, setSearchParams] = useSearchParams();
  const initialBookingCode = (searchParams.get('bookingCode') || '').trim().toUpperCase();

  const [lookupState, setLookupState] = useState({
    authIdentity,
    booking: null,
    activeQuery: null,
    handledQueryCode: '',
    serverError: '',
  });
  const [isRefreshing, setIsRefreshing] = useState(false);

  const isSameAuthSession = lookupState.authIdentity === authIdentity;
  const booking = isSameAuthSession ? lookupState.booking : null;
  const activeQuery = isSameAuthSession ? lookupState.activeQuery : null;
  const handledQueryCode = isSameAuthSession ? lookupState.handledQueryCode : '';
  const serverError = isSameAuthSession ? lookupState.serverError : '';

  const autoLookedUpCodeRef = useRef('');
  const lookupRequestIdRef = useRef(0);
  const lookupAbortControllerRef = useRef(null);
  const prevAuthIdentityRef = useRef(authIdentity);

  useEffect(() => () => {
    lookupAbortControllerRef.current?.abort();
  }, []);

  useEffect(() => {
    if (prevAuthIdentityRef.current === authIdentity) {
      return;
    }
    prevAuthIdentityRef.current = authIdentity;
    lookupAbortControllerRef.current?.abort();
    lookupAbortControllerRef.current = null;
    lookupRequestIdRef.current += 1;
    autoLookedUpCodeRef.current = '';
  }, [authIdentity]);

  const codeId = useId();
  const contactId = useId();

  const schema = useMemo(() => buildLookupFormSchema(!isCustomerSignedIn), [isCustomerSignedIn]);

  const {
    register,
    handleSubmit,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      bookingCode: initialBookingCode,
      contact: '',
    },
  });

  useEffect(() => {
    if (initialBookingCode) {
      setValue('bookingCode', initialBookingCode);
    }
  }, [initialBookingCode, setValue]);

  const executeLookup = useCallback(
    async ({ bookingCode, contact, silent = false }) => {
      const normalizedCode = String(bookingCode || '').trim().toUpperCase();
      const normalizedContact = typeof contact === 'string' ? contact.trim() : '';

      lookupAbortControllerRef.current?.abort();
      const controller = new AbortController();
      lookupAbortControllerRef.current = controller;
      const requestId = lookupRequestIdRef.current + 1;
      lookupRequestIdRef.current = requestId;

      if (!silent) {
        setLookupState((prev) => ({
          ...(prev.authIdentity === authIdentity
            ? prev
            : {
                authIdentity,
                booking: null,
                activeQuery: null,
                handledQueryCode: '',
              }),
          serverError: '',
        }));
      }

      try {
        const result = await lookupBooking({
          bookingCode: normalizedCode,
          contact: normalizedContact || undefined,
          signal: controller.signal,
          omitAuth,
        });
        if (controller.signal.aborted || lookupRequestIdRef.current !== requestId) {
          return;
        }
        setLookupState({
          authIdentity,
          booking: result,
          activeQuery: {
            bookingCode: normalizedCode,
            contact: normalizedContact || undefined,
          },
          handledQueryCode: normalizedCode,
          serverError: '',
        });

        if (searchParams.get('bookingCode') !== normalizedCode) {
          setSearchParams({ bookingCode: normalizedCode }, { replace: true });
        }
      } catch (err) {
        if (
          controller.signal.aborted ||
          err?.name === 'AbortError' ||
          lookupRequestIdRef.current !== requestId
        ) {
          return;
        }
        if (err?.status === 422 && err?.details?.fieldErrors) {
          const { fieldErrors } = err.details;
          if (fieldErrors.bookingCode?.[0]) {
            setError('bookingCode', { type: 'server', message: fieldErrors.bookingCode[0] });
          }
          if (fieldErrors.contact?.[0]) {
            setError('contact', { type: 'server', message: fieldErrors.contact[0] });
          }
        }
        const message = formatBookingError(err);
        setLookupState((prev) => {
          const base =
            prev.authIdentity === authIdentity
              ? prev
              : {
                  authIdentity,
                  booking: null,
                  activeQuery: null,
                  handledQueryCode: '',
                };
          return {
            ...base,
            booking: silent ? base.booking : null,
            serverError: message,
          };
        });
      } finally {
        if (lookupAbortControllerRef.current === controller) {
          lookupAbortControllerRef.current = null;
        }
      }
    },
    [authIdentity, omitAuth, searchParams, setError, setSearchParams],
  );

  // Khi redirect từ Payment về /lookup?bookingCode=..., tự động tra cứu nếu là Customer đã đăng nhập
  useEffect(() => {
    if (
      !initialBookingCode ||
      !/^[A-Z0-9]{8,16}$/.test(initialBookingCode) ||
      isAuthInitializing ||
      !isCustomerSignedIn
    ) {
      return;
    }
    if (
      autoLookedUpCodeRef.current === initialBookingCode ||
      handledQueryCode === initialBookingCode
    ) {
      autoLookedUpCodeRef.current = initialBookingCode;
      return;
    }
    autoLookedUpCodeRef.current = initialBookingCode;
    executeLookup({ bookingCode: initialBookingCode });
  }, [initialBookingCode, handledQueryCode, isAuthInitializing, isCustomerSignedIn, executeLookup]);

  const onSubmit = async (values) => {
    await executeLookup({
      bookingCode: values.bookingCode,
      contact: values.contact,
    });
  };

  const handleRefresh = async () => {
    if (!activeQuery) return;
    setIsRefreshing(true);
    try {
      await executeLookup({
        bookingCode: activeQuery.bookingCode,
        contact: activeQuery.contact,
        silent: true,
      });
    } finally {
      setIsRefreshing(false);
    }
  };

  return (
    <section className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-1">
        <h1 className="flex items-center gap-2.5 text-2xl font-extrabold tracking-tight text-foreground">
          <Ticket className="size-6 text-brand" aria-hidden="true" />
          <span>Tra cứu &amp; Hủy vé</span>
        </h1>
        <p className="text-sm text-muted-foreground">
          Nhập mã đặt chỗ để kiểm tra trạng thái thanh toán, xem vé điện tử QR hoặc hủy vé theo chính sách.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Thông tin tra cứu đơn đặt vé</CardTitle>
          <CardDescription>
            {isCustomerSignedIn
              ? 'Bạn đang đăng nhập tài khoản khách hàng: có thể bỏ trống Email / SĐT để tra cứu nhanh đơn của chính mình, hoặc nhập Email / SĐT để tra cứu đơn khách vãng lai.'
              : 'Khách vãng lai cần nhập mã đặt chỗ kèm Email hoặc Số điện thoại đã dùng khi đặt vé.'}
          </CardDescription>
        </CardHeader>

        <CardContent>
          {initialBookingCode && !isCustomerSignedIn && !booking && !serverError && (
            <div
              role="status"
              className="mb-4 rounded-lg border border-sky-500/35 bg-sky-500/10 px-3.5 py-2.5 text-sm text-sky-900 dark:text-sky-200"
            >
              Mã đặt chỗ <strong className="font-mono">{initialBookingCode}</strong> đã được điền sẵn.
              Vui lòng nhập email hoặc số điện thoại bạn đã dùng khi đặt vé để xem trạng thái thanh toán mới nhất.
            </div>
          )}

          <form
            className="space-y-4"
            onSubmit={(event) => handleSubmit(onSubmit)(event)}
            noValidate
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor={codeId}>Mã đặt chỗ</Label>
                <Input
                  id={codeId}
                  type="text"
                  placeholder="VD: K7M4Q9XT2P"
                  autoComplete="off"
                  className="font-mono uppercase"
                  aria-invalid={Boolean(errors.bookingCode)}
                  aria-describedby={errors.bookingCode ? `${codeId}-error` : undefined}
                  {...register('bookingCode')}
                />
                {errors.bookingCode && (
                  <p id={`${codeId}-error`} className="text-xs text-destructive">
                    {errors.bookingCode.message}
                  </p>
                )}
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor={contactId}>
                  Email hoặc Số điện thoại{' '}
                  {isCustomerSignedIn ? (
                    <span className="font-normal text-muted-foreground">(không bắt buộc)</span>
                  ) : null}
                </Label>
                <Input
                  id={contactId}
                  type="text"
                  placeholder="an@example.com hoặc 0901234567"
                  autoComplete="email"
                  aria-invalid={Boolean(errors.contact)}
                  aria-describedby={errors.contact ? `${contactId}-error` : undefined}
                  {...register('contact')}
                />
                {errors.contact && (
                  <p id={`${contactId}-error`} className="text-xs text-destructive">
                    {errors.contact.message}
                  </p>
                )}
              </div>
            </div>

            {serverError && (
              <div
                role="alert"
                className="rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
              >
                {serverError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button type="submit" disabled={isSubmitting}>
                <Search className="size-4" aria-hidden="true" />
                <span>{isSubmitting ? 'Đang tra cứu...' : 'Tra cứu vé'}</span>
              </Button>

              {isCustomerSignedIn && (
                <Link
                  to="/my-bookings"
                  className="text-sm font-medium text-brand hover:underline"
                >
                  Xem toàn bộ lịch sử đặt vé của tôi →
                </Link>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {booking && (
        <BookingTicketDetail
          booking={booking}
          contact={activeQuery?.contact}
          omitAuth={omitAuth}
          onBookingUpdated={(updated) =>
            setLookupState((prev) =>
              prev.authIdentity === authIdentity ? { ...prev, booking: updated } : prev,
            )
          }
          onRefresh={handleRefresh}
          isRefreshing={isRefreshing}
          onRedirectToPayment={onRedirectToPayment}
        />
      )}
    </section>
  );
}
