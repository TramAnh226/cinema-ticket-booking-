import { useReleaseHold } from '@/components/booking/useReleaseHold';
import { ReleaseDialog } from '@/components/booking/ReleaseDialog';
import { Link } from 'react-router';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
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
import { ArrowRight, TimerOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { matchesHold } from '@/contexts/bookingReducer';
import { Skeleton } from '@/components/ui/skeleton';
import { ComboSelection } from '@/components/booking/ComboSelection';
import { CheckoutContact } from '@/components/booking/CheckoutContact';
import { CheckoutSteps } from '@/components/booking/CheckoutSteps';
import { HoldTimer } from '@/components/booking/HoldTimer';
import { CheckoutSummary } from '@/components/booking/CheckoutSummary';
import { useOptionalAuth } from '@/contexts/AuthContext';
import { useBooking } from '@/contexts/BookingContext';

const conflictMessages = {
  PRICE_CHANGED: 'Giá đã thay đổi. Vui lòng kiểm tra lại tổng tiền.',
  COMBO_UNAVAILABLE: 'Một số món không còn bán. Vui lòng chọn lại bắp nước.',
};

function firstValidationMessage(messages) {
  const list = Array.isArray(messages) ? messages : [messages];
  return list.find((text) => typeof text === 'string' && text.trim())?.trim();
}

export function CheckoutPage(props) {
  const auth = useOptionalAuth();
  const { state } = useBooking();
  const showtimeId = (props.showtime?.id ?? props.showtimeId)?.toLowerCase();
  if (
    !showtimeId ||
    showtimeId !== state.showtimeId?.toLowerCase() ||
    !state.selectedSeats.length
  ) {
    if (props.stopNotice || props.retryNotice) return props.stopNotice ?? props.retryNotice;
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
      key={showtimeId + ':' + (customer?.id ?? 'guest')}
      {...props}
      showtimeId={showtimeId}
      customer={customer}
    />
  );
}

function CheckoutFlow(props) {
  const {
    state: { customerInfo, hold, selectedSeats },
    dispatch,
  } = useBooking();
  const form = useForm({
    resolver: zodResolver(guestCheckoutInfoSchema),
    defaultValues: customerInfo ?? { fullName: '', email: '', phone: '' },
  });
  const [finished, setFinished] = useState(null);
  const holdId = hold?.holdId;
  const finishHold = useCallback(
    (reason) => {
      setFinished({ holdId, reason });
      dispatch({ type: 'CLEAR_HOLD', payload: { holdId } });
    },
    [dispatch, holdId],
  );
  const expire = useCallback(() => finishHold('expired'), [finishHold]);
  const outcome = !hold || holdId === finished?.holdId ? finished?.reason : null;
  if (outcome === 'created') return <p role="status">Đã tạo đơn vé. Đang chờ thanh toán.</p>;
  if (props.stopNotice && !hold) return props.stopNotice;
  if (!props.showtime && !outcome && !hold) return props.retryNotice;
  if (outcome || !matchesHold(hold, props.showtimeId, selectedSeats)) {
    return (
      <Card className="mx-auto max-w-lg items-center gap-4 p-6 text-center sm:p-8">
        <TimerOff aria-hidden="true" className="size-9 text-brand" />
        <h1 role="alert" className="text-xl font-bold">
          {outcome === 'expired' ? 'Đã hết thời gian giữ ghế' : 'Chưa có lượt giữ ghế phù hợp'}
        </h1>
        <p className="text-muted-foreground">Vui lòng chọn lại ghế còn trống để tiếp tục đặt vé.</p>
        <Button asChild>
          <Link replace to={'/showtimes/' + props.showtimeId + '/seats'}>
            Chọn lại ghế
          </Link>
        </Button>
      </Card>
    );
  }
  // The seat hold starts before the first valid quote. Never initialize prices from an incomplete response.
  if (!props.showtime)
    return (
      <>
        {props.stopNotice ?? props.retryNotice}
        <div hidden>
          <HoldTimer deadline={Date.parse(hold.expiresAt)} onExpire={expire} />
        </div>
      </>
    );
  // Keep the guest draft when a new hold replaces the current submission.
  return (
    <HoldCheckout
      key={holdId}
      {...props}
      hold={hold}
      onExpire={expire}
      onCreated={() => finishHold('created')}
      form={form}
    />
  );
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
function useComboQuotes(options, updatedAt, checks) {
  const [previous, setPrevious] = useState(() => new Map());
  let quotes = previous;
  const entries = new Map(options.map((item) => [item.id, [item, updatedAt]]));
  for (const { data, dataUpdatedAt } of checks) {
    if (data && (!entries.has(data.id) || dataUpdatedAt >= updatedAt || !data.isActive))
      entries.set(data.id, [data, dataUpdatedAt]);
  }
  for (const [{ id, price, isActive }, updatedAt] of entries.values()) {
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
  comboChecks = [],
  onReleased,
  comboList,
  customer,
  hold,
  onExpire,
  onCreated,
  onConfirm,
  stopNotice,
  retryNotice,
  form,
}) {
  const { state, dispatch } = useBooking();
  const { selectedSeats } = state;
  const { holdId } = hold;
  const change = useReleaseHold(holdId, onReleased);
  const deadline = Date.parse(hold.expiresAt);
  function canProceed() {
    if (stopNotice || retryNotice || change.busy) return false;
    if (Date.now() >= deadline) {
      onExpire();
      return false;
    }
    return Date.now() < Date.parse(showtime.startsAt);
  }
  const selected = Object.values(state.combos);
  const quotes = useComboQuotes(comboOptions, comboList?.updatedAt, comboChecks);
  const checkError = comboChecks.some((check) => check.isError);
  const checking = comboChecks.some((check) => check.isPending || check.isFetching);
  const rejection =
    state.order?.status === 'rejected' && state.order.holdId === holdId ? state.order : null;
  const [rejectedIds, setRejectedIds] = useState(
    () =>
      new Set(
        rejection?.code === 'COMBO_UNAVAILABLE' && Array.isArray(rejection.details?.comboIds)
          ? rejection.details.comboIds
          : [],
      ),
  );
  // Remember explicit rejections for this hold even after leaving the catalog page.
  const unavailableIds = new Set(rejectedIds);
  for (const { id } of selected) {
    if (quotes.get(id)?.isActive === false) unavailableIds.add(id);
  }
  if (unavailableIds.size > rejectedIds.size) setRejectedIds(unavailableIds);
  const unavailable = selected.filter((item) => unavailableIds.has(item.id));
  const combos = selected.filter((item) => !unavailableIds.has(item.id));
  const blocked = unavailable.length > 0 || checkError;
  const acceptedPricing = state.acceptedPricing ?? pricing;
  useEffect(() => {
    if (!state.acceptedPricing && pricing)
      dispatch({ type: 'ACCEPT_PRICING', payload: { holdId, pricing } });
  }, [state.acceptedPricing, dispatch, holdId, pricing]);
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

  const rejected = rejection?.rejectedQuote;
  const staleQuote =
    !checking &&
    !blocked &&
    latest &&
    rejected &&
    latest.totalAmount === rejected.expectedTotalAmount &&
    combos.length === rejected.combos.length &&
    combos.every(({ id, quantity }) =>
      rejected.combos.some((item) => item.comboId === id && item.quantity === quantity),
    );
  const newQuote = latest && priceChanged && !missingPrice;
  // Replace the action if prices change mid-press, even if the total stays the same.
  const actionKey = newQuote ? JSON.stringify([latest.seatSubtotal, ...changes]) : 'current';

  function acceptPrices() {
    if (!newQuote) return;
    dispatch({ type: 'ACCEPT_PRICING', payload: { holdId, pricing } });
    for (const combo of updatedCombos) {
      if (changes.has(combo.id)) dispatch({ type: 'SET_COMBO_QTY', payload: combo });
    }
  }

  // A refetch can update the next quote, but must not rewrite the order in flight.
  const [submitted, setSubmitted] = useState(null);
  const [uncertain, setUncertain] = useState(false);
  const pending = submitted !== null;
  const step = pending || (state.step === 'checkout' && !blocked) ? 'checkout' : 'combos';
  const contactTitle = customer ? 'Kiểm tra thông tin' : 'Thông tin nhận vé';
  const formId = useId();
  const [message, setMessage] = useState(() => {
    if (rejection?.code === 'PRICE_UNAVAILABLE') return 'Chưa có giá vé cho suất chiếu này.';

    return '';
  });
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

  function changeSeats() {
    if (!submitting.current && canProceed()) change.release();
  }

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
    if (
      staleQuote ||
      change.blocked() ||
      checking ||
      blocked ||
      missingPrice ||
      !latest ||
      !canProceed()
    )
      return;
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
    if (
      staleQuote ||
      change.blocked() ||
      checking ||
      submitting.current ||
      missingPrice ||
      blocked ||
      !onConfirm ||
      !holdId ||
      !latest ||
      !canProceed()
    )
      return;
    submitting.current = true;
    acceptPrices();
    setMessage('');
    setSubmitted({ showtime, seats: selectedSeats, combos: updatedCombos, totals: latest });
    try {
      const result = await onConfirm({
        holdId,
        ...(!customer && { guest }),
        combos: combos.map(({ id, quantity }) => ({ comboId: id, quantity })),
        expectedTotalAmount: latest.totalAmount,
      });
      // A created booking has consumed the hold, even if the payment URL is still null.
      if (submitting.current && result?.data?.bookingId) onCreated();
    } catch (error) {
      if (!submitting.current) return;
      // V22: a lost response is not proof that the hold was unused.
      // CheckoutBooking owns the replay above this form and the hold timer.
      if (
        !error?.status ||
        error.status >= 500 ||
        error.status === 408 ||
        error.code === 'REQUEST_IN_PROGRESS'
      ) {
        setUncertain(true);
        return;
      }
      if (error?.status === 409 && error.code === 'HOLD_EXPIRED') {
        onExpire();
        return;
      }
      if (error?.status === 409 && Object.hasOwn(conflictMessages, error.code)) {
        if (error.code === 'COMBO_UNAVAILABLE' && Array.isArray(error.details?.comboIds)) {
          setRejectedIds((ids) => new Set([...ids, ...error.details.comboIds]));
        }
        const text = typeof error.message === 'string' && error.message.trim();
        setMessage(text || conflictMessages[error.code]);
        return;
      }
      if (error?.status === 422) {
        const fields = customer ? undefined : error.details?.fieldErrors;
        let hasFieldError = false;
        for (const name of ['fullName', 'email', 'phone']) {
          const text = firstValidationMessage(fields?.['guest.' + name]);
          if (text) {
            form.setError(name, { type: 'server', message: text }, { shouldFocus: !hasFieldError });
            hasFieldError = true;
          }
        }
        if (hasFieldError) return;
        const validationMessage =
          firstValidationMessage(fields?.guest) ||
          firstValidationMessage(error.details?.formErrors);
        if (validationMessage) {
          setMessage(validationMessage);
          return;
        }
      }
      setMessage('Chưa thể xác nhận đơn vé. Vui lòng thử lại.');
    } finally {
      submitting.current = false;
      setSubmitted(null);
    }
  }

  if (uncertain)
    return (
      <p role="alert">
        Chưa xác định được kết quả đặt vé. Vui lòng không đặt lại để tránh trùng đơn.
      </p>
    );
  const notice = !pending && (stopNotice ?? retryNotice);
  const content = (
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
              onDraft={(values) => dispatch({ type: 'SET_CUSTOMER_INFO', payload: { ...values } })}
              onSubmit={payGuest}
              onBack={() => goTo('combos')}
            />
          )}
        </div>
        <CheckoutSummary
          changeSeats={
            change.available && (
              <ReleaseDialog
                compact
                label={change.busy ? 'Đang nhả ghế…' : 'Đổi ghế'}
                disabled={pending || change.disabled}
                title="Đổi ghế đã chọn?"
                onConfirm={changeSeats}
              >
                Bạn sẽ nhả ghế {selectedSeats.map((seat) => seat.label).join(', ')}. Người khác có
                thể chọn các ghế này ngay sau đó.
              </ReleaseDialog>
            )
          }
          holdTimer={<HoldTimer deadline={deadline} pending={pending} onExpire={onExpire} />}
          {...(submitted ?? { showtime, seats: selectedSeats, combos, totals })}
          priceUpdate={!pending && priceChanged ? { latest, changes, missingPrice } : null}
          onDecrementCombo={step === 'combos' ? decrementCombo : undefined}
        >
          {!pending && checking && <p role="status">Đang kiểm tra bắp nước…</p>}
          {!pending && checkError && !checking && (
            <div role="alert">
              <p>Chưa kiểm tra được bắp nước đã chọn. Hãy thử lại hoặc bỏ món để tiếp tục.</p>
              <Button
                variant="outline"
                onClick={() =>
                  comboChecks.filter((check) => check.isError).forEach((check) => check.refetch())
                }
              >
                Kiểm tra lại
              </Button>
            </div>
          )}
          {!pending && staleQuote && (
            <div role="alert" className="space-y-2">
              <p>Giá đã thay đổi. Vui lòng tải lại giá trước khi tiếp tục.</p>
              <Button
                type="button"
                variant="outline"
                onClick={() => dispatch({ type: 'RECHECK_PRICE' })}
              >
                Tải lại giá
              </Button>
            </div>
          )}
          {change.error && (
            <p role="alert" className="text-destructive">
              {change.error}
            </p>
          )}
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
              disabled={staleQuote || change.uncertain || checking || blocked || missingPrice}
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
              disabled={
                staleQuote ||
                change.uncertain ||
                checking ||
                pending ||
                missingPrice ||
                !holdId ||
                !onConfirm
              }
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
  // Keep the draft and countdown mounted behind recoverable showtime errors.
  return (
    <>
      {notice}
      <fieldset hidden={!!notice} disabled={!!notice || change.busy} className="min-w-0">
        {content}
      </fieldset>
    </>
  );
}
