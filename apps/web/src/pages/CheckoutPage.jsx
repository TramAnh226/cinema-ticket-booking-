import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import {
  calculateBookingTotal,
  createPricingRuleSchema,
  formatVND,
  guestCheckoutInfoSchema,
  ROLES,
  SEAT_TYPES,
} from '@cinema/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ComboSelection } from '@/components/booking/ComboSelection';
import { CheckoutContact } from '@/components/booking/CheckoutContact';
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

const { basePrice, formatSurcharge } = createPricingRuleSchema.shape;
const ticketMultiplier = createPricingRuleSchema.shape.vipMultiplier.removeDefault();

function checkoutTotals(selectedSeats, combos, pricing) {
  const seatMultipliers = {
    [SEAT_TYPES.NORMAL]: 1,
    [SEAT_TYPES.VIP]: pricing?.vipMultiplier,
    [SEAT_TYPES.COUPLE]: pricing?.coupleMultiplier,
  };
  const hasPricing =
    basePrice.safeParse(pricing?.basePrice).success &&
    formatSurcharge.safeParse(pricing.formatSurcharge).success &&
    selectedSeats.every(({ type }) => ticketMultiplier.safeParse(seatMultipliers[type]).success);
  return hasPricing
    ? calculateBookingTotal({
        seats: selectedSeats,
        combos,
        basePrice: pricing.basePrice,
        formatSurcharge: pricing.formatSurcharge,
        seatMultipliers,
      })
    : null;
}

// Keep only price and availability for this checkout. A cached page can still
// list an item that has since moved to a newer page, even after removal/reselection.
function useComboQuotes(options, updatedAt) {
  const [previous, setPrevious] = useState(() => new Map());
  let quotes = previous;
  for (const { id, price, isActive } of options) {
    const known = previous.get(id);
    if (known && updatedAt < known.updatedAt) continue;
    if (
      known &&
      updatedAt === known.updatedAt &&
      Object.is(price, known.price) &&
      isActive === known.isActive
    )
      continue;
    if (quotes === previous) quotes = new Map(previous);
    quotes.set(id, { price, isActive, updatedAt });
  }
  if (quotes !== previous) setPrevious(quotes);
  return quotes;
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
  const { selectedSeats } = state;
  const selected = Object.values(state.combos);
  const quotes = useComboQuotes(comboOptions, comboList?.updatedAt);
  const [rejectedIds, setRejectedIds] = useState(() => new Set());
  // Remember explicit rejections for this hold even after leaving the catalog page.
  const unavailableIds = new Set(rejectedIds);
  for (const { id } of selected) {
    if (quotes.get(id)?.isActive === false) unavailableIds.add(id);
  }
  if (unavailableIds.size > rejectedIds.size) setRejectedIds(unavailableIds);
  const unavailable = selected.filter((item) => unavailableIds.has(item.id));
  const combos = selected.filter((item) => !unavailableIds.has(item.id));
  const blocked = unavailable.length > 0;
  const [acceptedPricing, setAcceptedPricing] = useState(pricing);
  const changes = new Map();
  for (const { id, unitPrice } of combos) {
    const price = quotes.get(id)?.price;
    if (price !== undefined && price !== unitPrice) changes.set(id, price);
  }
  const missingPrice = [...changes.values()].some((price) => !Number.isFinite(price));
  const updatedCombos = combos.map((combo) =>
    changes.has(combo.id) ? { ...combo, unitPrice: changes.get(combo.id) } : combo,
  );
  const latest = checkoutTotals(selectedSeats, missingPrice ? combos : updatedCombos, pricing);
  const totals = latest && (checkoutTotals(selectedSeats, combos, acceptedPricing) ?? latest);
  const priceChanged = changes.size > 0 || latest?.seatSubtotal !== totals?.seatSubtotal;

  const newQuote = latest && priceChanged && !missingPrice;
  // Replace the action if prices change mid-press, even if the total stays the same.
  const actionKey = newQuote ? JSON.stringify([latest.seatSubtotal, ...changes]) : 'current';

  function acceptPrices() {
    if (!newQuote) return;
    setAcceptedPricing(pricing);
    for (const combo of updatedCombos) {
      if (changes.has(combo.id)) dispatch({ type: 'SET_COMBO_QTY', payload: combo });
    }
  }

  // A refetch can update the next quote, but must not rewrite the order in flight.
  const [submitted, setSubmitted] = useState(null);
  const pending = submitted !== null;
  const step = pending || (state.step === 'checkout' && !blocked) ? 'checkout' : 'combos';
  const contactTitle = customer ? 'Kiểm tra thông tin' : 'Thông tin nhận vé';
  const formId = useId();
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
  useEffect(() => {
    if (previousStep.current !== step) panel.current?.focus();
    previousStep.current = step;
  }, [step]);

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

  function continueToContact() {
    if (blocked || missingPrice || !latest) return;
    acceptPrices();
    goTo('checkout');
  }

  const payGuest = form.handleSubmit((values, event) => {
    // Validation can finish after a different quote has replaced the submit button.
    const submitter = event?.nativeEvent.submitter;
    if (missingPrice || !latest || (submitter && !submitter.isConnected)) return;
    return confirm(values);
  });

  async function confirm(guest) {
    if (submitting.current || missingPrice || blocked || !onConfirm || !holdId || !latest) return;
    submitting.current = true;
    acceptPrices();
    setMessage('');
    setSubmitted({ showtime, seats: selectedSeats, combos: updatedCombos, totals: latest });
    try {
      await onConfirm({
        holdId,
        ...(!customer && { guest }),
        combos: combos.map(({ id, quantity }) => ({ comboId: id, quantity })),
        expectedTotalAmount: latest.totalAmount,
      });
    } catch (error) {
      if (!submitting.current) return;
      if (error?.status === 409 && Object.hasOwn(conflictMessages, error.code)) {
        if (error.code === 'COMBO_UNAVAILABLE' && Array.isArray(error.details?.comboIds)) {
          setRejectedIds((ids) => new Set([...ids, ...error.details.comboIds]));
        }
        const text = typeof error.message === 'string' && error.message.trim();
        setMessage(text || conflictMessages[error.code]);
        return;
      }
      if (!customer && error?.status === 422) {
        const fields = error.details?.fieldErrors;
        let hasFieldError = false;
        for (const name of ['fullName', 'email', 'phone']) {
          const messages = fields?.['guest.' + name];
          const text = Array.isArray(messages) ? messages[0] : messages;
          if (typeof text === 'string' && text) {
            form.setError(name, { type: 'server', message: text }, { shouldFocus: !hasFieldError });
            hasFieldError = true;
          }
        }
        if (hasFieldError) return;
      }
      setMessage('Chưa thể xác nhận đơn vé. Vui lòng thử lại.');
    } finally {
      submitting.current = false;
      setSubmitted(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-7 pt-2 sm:space-y-10">
      <h1 className="text-center text-2xl font-bold tracking-tight sm:text-3xl">Hoàn tất đặt vé</h1>
      <CheckoutSteps step={step} contactTitle={contactTitle} />
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(22rem,35%)] lg:gap-8">
        <div
          ref={panel}
          tabIndex={-1}
          className="min-w-0 rounded-xl focus-visible:ring-2 focus-visible:ring-ring lg:col-start-1 lg:row-start-1"
        >
          {step === 'combos' && (
            <ComboSelection
              options={comboOptions
                .filter((item) => !unavailableIds.has(item.id))
                .map((item) => {
                  const known = quotes.get(item.id);
                  return { ...item, price: known.price, isActive: known.isActive };
                })}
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
              title={contactTitle}
              pending={pending}
              onSubmit={payGuest}
              onBack={() => goTo('combos')}
            />
          )}
        </div>
        <CheckoutSummary
          {...(submitted ?? { showtime, seats: selectedSeats, combos, totals })}
          priceUpdate={!pending && priceChanged ? { latest, changes, missingPrice } : null}
          onDecrementCombo={step === 'combos' ? decrementCombo : undefined}
        >
          {message && (
            <p role="alert" className="text-destructive">
              {message}
            </p>
          )}
          {step === 'combos' && (
            <Button
              key={step + ':' + actionKey}
              type="button"
              className="mt-2 h-auto min-h-11 w-full whitespace-normal"
              disabled={blocked || missingPrice}
              onClick={continueToContact}
            >
              {newQuote
                ? 'Tiếp tục với giá mới'
                : combos.length || blocked
                  ? 'Tiếp tục'
                  : 'Tiếp tục không chọn bắp nước'}{' '}
              <ArrowRight aria-hidden="true" />
            </Button>
          )}
          {step === 'checkout' && (pending || latest) && (
            <Button
              key={step + ':' + actionKey}
              type={customer ? 'button' : 'submit'}
              form={customer ? undefined : formId}
              onClick={customer ? () => confirm() : undefined}
              disabled={pending || missingPrice || !holdId || !onConfirm}
              className="mt-2 h-auto min-h-11 w-full whitespace-normal"
            >
              {pending ? 'Đang xử lý…' : 'Thanh toán ' + formatVND(latest.totalAmount)}{' '}
              <ArrowRight aria-hidden="true" />
            </Button>
          )}
        </CheckoutSummary>
      </div>
    </div>
  );
}
