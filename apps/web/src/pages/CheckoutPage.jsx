import { useEffect, useId, useRef, useState } from 'react';
import { calculateBookingTotal, guestCheckoutInfoSchema, ROLES, SEAT_TYPES } from '@cinema/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ComboSelection } from '@/components/booking/ComboSelection';
import { CheckoutContact } from '@/components/booking/CheckoutContact';
import { CheckoutReview } from '@/components/booking/CheckoutReview';
import { CheckoutSteps } from '@/components/booking/CheckoutSteps';
import { CheckoutSummary } from '@/components/booking/CheckoutSummary';
import { useOptionalAuth } from '@/contexts/AuthContext';
import { useBooking } from '@/contexts/BookingContext';

export function CheckoutPage(props) {
  const auth = useOptionalAuth();
  const { state } = useBooking();
  if (!props.showtime || props.showtime.id !== state.showtimeId || !state.selectedSeats.length) {
    return <p role="status">Vui lòng chọn suất chiếu và ghế trước khi tiếp tục.</p>;
  }
  if (auth?.isInitializing)
    return <Skeleton role="status" aria-label="Đang tải thông tin tài khoản" className="h-56" />;
  const customer = auth?.isAuthenticated ? auth.user : null;
  if (customer && customer.role !== ROLES.CUSTOMER) {
    return <p role="status">Vui lòng dùng tài khoản khách hàng để đặt vé.</p>;
  }
  return <CheckoutFlow key={customer?.id ?? 'guest'} {...props} customer={customer} />;
}

function CheckoutFlow({ showtime, pricing, comboOptions = [], customer, holdId, onConfirm }) {
  const { state, dispatch } = useBooking();
  const { selectedSeats, customerInfo } = state;
  const combos = Object.values(state.combos);
  const seatMultipliers = {
    [SEAT_TYPES.NORMAL]: 1,
    [SEAT_TYPES.VIP]: pricing?.vipMultiplier,
    [SEAT_TYPES.COUPLE]: pricing?.coupleMultiplier,
  };
  const hasPricing =
    Number.isFinite(pricing?.basePrice) &&
    Number.isFinite(pricing?.formatSurcharge ?? 0) &&
    selectedSeats.every(({ type }) => Number.isFinite(seatMultipliers[type]));
  const totals = hasPricing
    ? calculateBookingTotal({
        seats: selectedSeats,
        combos,
        basePrice: pricing.basePrice,
        formatSurcharge: pricing.formatSurcharge,
        seatMultipliers,
      })
    : null;
  const contact = customer || customerInfo;
  const step = state.step === 'confirmed' && !contact ? 'checkout' : state.step;
  const formId = useId();
  const form = useForm({
    resolver: zodResolver(guestCheckoutInfoSchema),
    defaultValues: customerInfo ?? { fullName: '', email: '', phone: '' },
  });
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const panel = useRef(null);
  const previousStep = useRef(step);
  const focusField = useRef(null);
  const { setFocus } = form;
  useEffect(() => {
    if (previousStep.current === step) return;
    previousStep.current = step;
    if (focusField.current) {
      setFocus(focusField.current);
      focusField.current = null;
    } else {
      panel.current?.focus();
    }
  }, [step, setFocus]);

  function goTo(next) {
    setMessage('');
    dispatch({ type: 'SET_STEP', payload: next });
  }

  const reviewGuest = form.handleSubmit((values) => {
    dispatch({ type: 'SET_CUSTOMER_INFO', payload: values });
    goTo('confirmed');
  });

  async function confirm() {
    if (pending || !onConfirm || !holdId || !totals) return;
    setMessage('');
    setPending(true);
    try {
      await onConfirm({
        holdId,
        ...(!customer && { guest: customerInfo }),
        combos: combos.map(({ id, quantity }) => ({ comboId: id, quantity })),
        expectedTotalAmount: totals.totalAmount,
      });
    } catch (error) {
      if (!customer && error.status === 422) {
        const fields = error.details?.fieldErrors;
        for (const name of ['fullName', 'email', 'phone']) {
          const messages = fields?.['guest.' + name];
          const text = Array.isArray(messages) ? messages[0] : messages;
          if (typeof text === 'string' && text) {
            form.setError(name, { type: 'server', message: text });
            focusField.current ??= name;
          }
        }
        if (focusField.current) {
          goTo('checkout');
          return;
        }
      }
      setMessage('Chưa thể xác nhận đơn vé. Vui lòng thử lại.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-7 pt-2 sm:space-y-10">
      <h1 className="text-center text-2xl font-bold tracking-tight sm:text-3xl">Hoàn tất đặt vé</h1>
      <CheckoutSteps step={step} />
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(22rem,35%)] lg:gap-8">
        <div
          ref={panel}
          tabIndex={-1}
          className="min-w-0 rounded-xl focus-visible:ring-2 focus-visible:ring-ring lg:col-start-1 lg:row-start-1"
        >
          {step === 'combos' && <ComboSelection options={comboOptions} />}
          {step === 'checkout' && (
            <CheckoutContact
              customer={customer}
              form={form}
              formId={formId}
              onReview={reviewGuest}
              onBack={() => goTo('combos')}
            />
          )}
          {step === 'confirmed' && (
            <CheckoutReview
              contact={contact}
              isGuest={!customer}
              combos={combos}
              pending={pending}
              onEdit={goTo}
            />
          )}
        </div>
        <CheckoutSummary showtime={showtime} seats={selectedSeats} combos={combos} totals={totals}>
          {message && (
            <p role="alert" className="text-destructive">
              {message}
            </p>
          )}
          {step === 'combos' && (
            <Button
              type="button"
              className="mt-2 h-auto min-h-11 w-full whitespace-normal"
              onClick={() => goTo('checkout')}
            >
              {combos.length ? 'Tiếp tục' : 'Tiếp tục không chọn bắp nước'}{' '}
              <ArrowRight aria-hidden="true" />
            </Button>
          )}
          {step === 'checkout' && (
            <Button
              type={customer ? 'button' : 'submit'}
              form={customer ? undefined : formId}
              onClick={customer ? () => goTo('confirmed') : undefined}
              className="mt-2 w-full"
            >
              Xem lại đơn vé <ArrowRight aria-hidden="true" />
            </Button>
          )}
          {step === 'confirmed' && (
            <Button
              type="button"
              onClick={confirm}
              disabled={pending || !holdId || !onConfirm}
              className="mt-2 w-full"
            >
              {pending ? 'Đang xử lý…' : 'Thanh toán'} <ArrowRight aria-hidden="true" />
            </Button>
          )}
        </CheckoutSummary>
      </div>
    </div>
  );
}
