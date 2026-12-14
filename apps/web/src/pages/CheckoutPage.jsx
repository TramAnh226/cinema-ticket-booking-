import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ComboSelection } from '@/components/booking/ComboSelection';
import { CheckoutSteps } from '@/components/booking/CheckoutSteps';
import { CheckoutSummary } from '@/components/booking/CheckoutSummary';
import { useBooking } from '@/contexts/BookingContext';

export function CheckoutPage({ showtime, pricing, comboOptions = [], children }) {
  const { state, dispatch } = useBooking();
  const { selectedSeats, combos, step, showtimeId } = state;

  if (!showtime || showtime.id !== showtimeId || !selectedSeats.length) {
    return <p role="status">Vui lòng chọn suất chiếu và ghế trước khi tiếp tục.</p>;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-7 pt-2 sm:space-y-10">
      <h1 className="text-center text-2xl font-bold tracking-tight sm:text-3xl">Hoàn tất đặt vé</h1>
      <CheckoutSteps step={step} />
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(22rem,35%)] lg:gap-8">
        <div className="min-w-0 lg:col-start-1 lg:row-start-1">
          {step === 'combos' ? <ComboSelection options={comboOptions} /> : children}
        </div>
        <CheckoutSummary
          showtime={showtime}
          seats={selectedSeats}
          combos={Object.values(combos)}
          pricing={pricing}
        >
          {step === 'combos' && (
            <Button
              type="button"
              className="mt-2 h-auto min-h-11 w-full whitespace-normal"
              onClick={() => dispatch({ type: 'SET_STEP', payload: 'checkout' })}
            >
              {Object.keys(combos).length ? 'Tiếp tục' : 'Tiếp tục không chọn bắp nước'}
              <ArrowRight aria-hidden="true" />
            </Button>
          )}
        </CheckoutSummary>
      </div>
    </div>
  );
}
