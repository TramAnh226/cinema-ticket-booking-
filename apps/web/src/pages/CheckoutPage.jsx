import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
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

const conflictMessages = {
  HOLD_EXPIRED: 'Đã hết thời gian giữ ghế. Vui lòng chọn lại ghế.',
  PRICE_CHANGED: 'Giá đã thay đổi. Vui lòng kiểm tra lại tổng tiền.',
  COMBO_UNAVAILABLE: 'Một số món không còn bán. Vui lòng chọn lại bắp nước.',
};

export function CheckoutPage(props) {
  const auth = useOptionalAuth();
  const { state } = useBooking();
  if (
    !props.showtime ||
    props.showtime.id.toLowerCase() !== state.showtimeId?.toLowerCase() ||
    !state.selectedSeats.length
  ) {
    return <p role="status">Vui lòng chọn suất chiếu và ghế trước khi tiếp tục.</p>;
  }
  if (auth?.isInitializing)
    return <Skeleton role="status" aria-label="Đang tải thông tin tài khoản" className="h-56" />;
  const customer = auth?.isAuthenticated ? auth.user : null;
  if (customer && customer.role !== ROLES.CUSTOMER) {
    return <p role="status">Vui lòng dùng tài khoản khách hàng để đặt vé.</p>;
  }
  return (
    <CheckoutFlow
      key={props.showtime.id + ':' + (customer?.id ?? 'guest')}
      {...props}
      customer={customer}
    />
  );
}

function CheckoutFlow(props) {
  const {
    state: { customerInfo },
  } = useBooking();
  const form = useForm({
    resolver: zodResolver(guestCheckoutInfoSchema),
    defaultValues: customerInfo ?? { fullName: '', email: '', phone: '' },
  });
  // Keep the guest draft when a new hold replaces the current submission.
  return <HoldCheckout key={props.holdId} {...props} form={form} />;
}

function HoldCheckout({
  showtime,
  pricing,
  comboOptions = [],
  comboList,
  customer,
  holdId,
  onConfirm,
  form,
}) {
  const { state, dispatch } = useBooking();
  const { selectedSeats, customerInfo } = state;
  const [rejectedIds, setRejectedIds] = useState([]);
  // Options may be paginated. Only explicit rejections invalidate a selection.
  const unavailableIds = new Set(rejectedIds);
  for (const item of comboOptions) {
    if (item.isActive === false) unavailableIds.add(item.id);
  }
  const selected = Object.values(state.combos);
  const unavailable = selected.filter((item) => unavailableIds.has(item.id));
  const combos = selected.filter((item) => !unavailableIds.has(item.id));
  const blocked = unavailable.length > 0;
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
  let step = state.step;
  if (step === 'seats' || blocked) step = 'combos';
  else if (step === 'confirmed' && !contact) step = 'checkout';
  const formId = useId();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const submitting = useRef(false);
  // A late 422 must not update the shared form or navigate the next hold.
  useLayoutEffect(
    () => () => {
      submitting.current = false;
    },
    [],
  );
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

  function decrementCombo(id) {
    const combo = state.combos[id];
    dispatch({ type: 'SET_COMBO_QTY', payload: { ...combo, quantity: combo.quantity - 1 } });
  }

  function removeCombo(id) {
    dispatch({ type: 'SET_COMBO_QTY', payload: { id, quantity: 0 } });
    goTo('combos');
  }

  const reviewGuest = form.handleSubmit((values) => {
    dispatch({ type: 'SET_CUSTOMER_INFO', payload: values });
    goTo('confirmed');
  });

  async function confirm() {
    if (submitting.current || blocked || !onConfirm || !holdId || !totals) return;
    submitting.current = true;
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
      if (!submitting.current) return;
      if (error?.status === 409 && Object.hasOwn(conflictMessages, error.code)) {
        if (error.code === 'COMBO_UNAVAILABLE' && Array.isArray(error.details?.comboIds)) {
          setRejectedIds((ids) => [...ids, ...error.details.comboIds]);
        }
        const text = typeof error.message === 'string' && error.message.trim();
        setMessage(text || conflictMessages[error.code]);
        return;
      }
      if (!customer && error?.status === 422) {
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
      submitting.current = false;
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
          {step === 'combos' && (
            <ComboSelection
              options={comboOptions.filter((item) => !unavailableIds.has(item.id))}
              list={comboList}
              unavailable={unavailable}
              onRemove={removeCombo}
            />
          )}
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
        <CheckoutSummary
          showtime={showtime}
          seats={selectedSeats}
          combos={combos}
          totals={totals}
          onDecrementCombo={step === 'combos' ? decrementCombo : undefined}
        >
          {message && (
            <p role="alert" className="text-destructive">
              {message}
            </p>
          )}
          {step === 'combos' && (
            <Button
              type="button"
              className="mt-2 h-auto min-h-11 w-full whitespace-normal"
              disabled={blocked}
              onClick={() => goTo('checkout')}
            >
              {combos.length || blocked ? 'Tiếp tục' : 'Tiếp tục không chọn bắp nước'}{' '}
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
